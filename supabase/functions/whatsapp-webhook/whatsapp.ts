// עטיפה דקה מעל Meta WhatsApp Cloud API (Graph API).
// כל הקריאות היוצאות לוואטסאפ עוברות דרך כאן.

import { encodeNavId, parseNavId, withClick, withClickUrl } from "../_shared/agent-deep-link.ts";
import { noLongDash } from "../_shared/marketing-copy.ts";
import { paceRecipient } from "../_shared/wa-pair-pace.ts";
import {
  countBeforeFollowups,
  ctaPayload,
  logDroppedWaLinks,
  logWaUrlGuard,
  deliverWaPayloads,
  payloadsForText,
  planWaText,
  selectBurstFollowups,
  textPayload,
  videoPayload,
  WA_EMPTY_BODY,
  WA_NO_BUTTON,
  type WaPlannedLink,
} from "../_shared/wa-url-guard.ts";

const GRAPH_VERSION = Deno.env.get("WHATSAPP_GRAPH_VERSION") || "v23.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const TOKEN = Deno.env.get("WHATSAPP_TOKEN") || "";
const PHONE_NUMBER_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") || "";

/* ---------------------------------------------------------------------------
   שני מספרים ב-WABA אחד (10.11.2026)
   ---------------------------------------------------------------------------
   המספר של הסוכנים הוא ברירת המחדל: כל הודעה יזומה (התראות, תזכורות,
   מיניסייט, cron) יוצאת ממנו, כמו תמיד. המספר הציבורי של גבריאלה לגולשים
   הוא `WHATSAPP_PUBLIC_PHONE_NUMBER_ID`. הוובהוק אחד לשניהם, ו-Meta אומרת
   בכל הודעה לאיזה מספר היא הגיעה (`value.metadata.phone_number_id`).

   **התשובה יוצאת מאותו מספר שההודעה הגיעה אליו.** אחרת גולש/ת שכתב/ה למספר
   הציבורי היה/הייתה מקבל/ת את התשובה מהמספר של הסוכנים - בשיחה אחרת, ממספר
   שלא שמר/ה. ‏index.ts עוטף כל הודעה נכנסת ב-`withSender`, וכל יציאה כאן
   (`postMessage`, ‏`markReadAndTyping`) קוראת את המספר מההקשר. שום חתימה של
   פונקציית שליחה לא השתנתה, ולכן גם הקוראים האחרים (csm, property-offers,
   showing-coord) ממשיכים לשלוח מהמספר של הסוכנים.

   ‏AsyncLocalStorage ולא משתנה גלובלי: ה-isolate מטפל בכמה הודעות במקביל,
   ומשתנה אחד היה שולח תשובה של גולש/ת מהמספר של הודעת סוכן/ת שנכנסה שנייה
   אחריה. ואם המודול אינו זמין בסביבת הריצה - הכול יוצא מברירת המחדל, בקול
   (שורת שגיאה ביומן), ולא נשבר. בלי `WHATSAPP_PUBLIC_PHONE_NUMBER_ID` אין
   מספר ציבורי וההתנהגות זהה לזו של לפני. ‏docs/whatsapp-public-bot.md,
   "שני מספרים". */
const PUBLIC_PHONE_NUMBER_ID = (Deno.env.get("WHATSAPP_PUBLIC_PHONE_NUMBER_ID") || "").trim();

type SenderStore = { run<T>(id: string, fn: () => T): T; getStore(): string | undefined };
let senderStore: SenderStore | null = null;
try {
  const mod = await import("node:async_hooks");
  senderStore = new mod.AsyncLocalStorage<string>();
} catch (err) {
  console.error("AsyncLocalStorage unavailable - every reply goes out from the default number", err);
}

/** מריצה את `fn` כך שכל שליחה בתוכה יוצאת מהמספר `phoneNumberId` (מזהה של Meta, לא המספר עצמו). */
export function withSender<T>(phoneNumberId: unknown, fn: () => Promise<T>): Promise<T> {
  const id = String(phoneNumberId || "").trim();
  if (!id || !senderStore) return fn();
  // גם המספר של הסוכנים נכנס להקשר, ולא "בלי הקשר": הקשר חיצוני (קריאה
  // מקוננת, עטיפה עתידית של מנה שלמה) לא יזלוג פנימה.
  return senderStore.run(id, fn);
}

/** המספר שההודעה היוצאת תצא ממנו: זה של ההודעה הנכנסת בתור הזה, ואחרת של הסוכנים. */
function senderId(): string {
  return senderStore?.getStore() || PHONE_NUMBER_ID;
}

/** המספר שההקשר הנוכחי שולח ממנו - לבדיקה (index.ts מאמת בתחילת התור, והבדיקה). */
export function currentSenderId(): string {
  return senderId();
}

/**
 * השדה שכל שורה ב-`whatsapp_messages` שהוובהוק כותב נושאת: לאיזה מספר
 * ההודעה הגיעה (נכנסת) או מאיזה יצאה (יוצאת). נפרש לתוך ה-`insert`
 * (`...senderStamp()`), כדי שהיומן יאמר את זה בעצמו ולא יסיק מהתוכן של
 * התשובה. מחוץ ל-`withSender` (cron, משימה) זה המספר של הסוכנים, וזה נכון:
 * הודעות יזומות יוצאות ממנו. המיגרציה: 20271117170000. בלי שום מזהה
 * (סביבה בלי WHATSAPP_PHONE_NUMBER_ID) - `null`, לא מחרוזת ריקה: `null` הוא
 * הערך שהעמודה מגדירה, ומחרוזת ריקה הייתה נכנסת לאינדקס כמספר אמיתי.
 */
export function senderStamp(): { phone_number_id: string | null } {
  return { phone_number_id: senderId() || null };
}

/** האם ההודעה הגיעה למספר הציבורי של גבריאלה. ‏false כשאין מספר ציבורי מוגדר. */
export function isPublicNumber(phoneNumberId: unknown): boolean {
  const id = String(phoneNumberId || "").trim();
  return !!PUBLIC_PHONE_NUMBER_ID && id === PUBLIC_PHONE_NUMBER_ID;
}

/** האם מוגדר מספר ציבורי נפרד (הסוד קיים), בלי קשר להודעה הנוכחית. */
export function publicNumberConfigured(): boolean {
  return !!PUBLIC_PHONE_NUMBER_ID;
}

if (PUBLIC_PHONE_NUMBER_ID && !senderStore) {
  // המצב הגרוע: הניתוב ישלח גולשים לבוט הציבורי, והתשובה תצא מהמספר של
  // הסוכנים. שורה שנייה, מפורשת, כדי שזה ייראה ביומן ליד השגיאה למעלה.
  console.error("WHATSAPP_PUBLIC_PHONE_NUMBER_ID is set but AsyncLocalStorage is unavailable: replies to the public number will leave from the agents' number");
}

// מגבלת גוף הודעת טקסט ב-Cloud API. גזירה עדיפה על 400 מ-Meta ואפס תשובה לסוכן/ת.
const MAX_TEXT_LEN = 4096;

/**
 * הטקסט כפי שהוא יוצא לוואטסאפ: בלי מקף ארוך, ועם הדגשה בתחביר של וואטסאפ.
 *
 * ‏**שתי בעיות שנמדדו ביומן, לא הנחות.** ב-30 הימים שעד 26.9.2026 הבוטים
 * שלחו 436 תשובות: 198 מהן עם מקף ארוך - מה שהמודל מייצר כברירת מחדל,
 * ומה שהכלל ב-CLAUDE.md אוסר בכל טקסט שהאתר מציג - ו-45 עם `**מודגש**`.
 * וואטסאפ מדגיש בכוכבית **אחת** (`*מודגש*`); שתיים מוצגות כמו שהן.
 *
 * ‏**למה כאן ולא רק בפרומפט:** אותה סיבה של `noLongDash` בתיאור השיווקי.
 * הנחיה היא בקשה, והמקף חוזר בדיוק כשהניסוח נעשה יפה יותר. כאן עוברת כל
 * הודעה של שני הבוטים, ולכן זה המקום שהופך את הבקשה לערובה.
 *
 * ‏**מה לא נוגעים בו:** כותרות, קישורי Markdown וקוד - לא הופיעו אף פעם
 * ביומן, ומה שלא נמדד לא מתוקן. ‏`**` בלי זוג באותה שורה נשאר כמו שהוא:
 * להחליף אותו היה מדביק כוכבית בודדת באמצע משפט.
 *
 * אידמפוטנטית: הרצה שנייה אינה משנה דבר, ולכן `reply` רושמת ביומן את מה
 * שיצא בפועל, ו-`sendText` מריצה אותה שוב בלי נזק.
 */
export function formatForWhatsapp(text: string): string {
  return noLongDash(text).replace(/\*\*([^*\n]+?)\*\*/g, "*$1*");
}

function authHeaders(extra: Record<string, string> = {}) {
  return { Authorization: `Bearer ${TOKEN}`, ...extra };
}

/**
 * מחלצת את מזהה ההודעה שמטא מחזירה (`messages[0].id`, בפורמט `wamid.…`).
 *
 * **זה המפתח היחיד שמחבר בין מה ששלחנו לבין אירועי המסירה שיחזרו.** בלעדיו
 * ‏`status` של ההודעה נשאר לנצח "לא ידוע", ואי אפשר להבדיל בין הודעה שלא
 * הגיעה לבין הודעה שהגיעה ומישהו פספס אותה.
 *
 * ‏null אינו כישלון שליחה: מטא כבר החזירה 200, ורק הגוף לא נפרס כצפוי.
 * ההודעה תישלח, פשוט בלי מעקב — ולכן היא לא זורקת.
 */
async function messageIdFrom(res: Response): Promise<string | null> {
  try {
    const data = await res.json();
    const id = data?.messages?.[0]?.id;
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}

/**
 * כל הודעה לנמען עוברת במרווח (‏131056). קריאת סטטוס והורדת מדיה לא.
 * השרשרת חיה ב-`wa-pair-pace`, משותפת גם ל-notification-push.
 */
function postMessage(to: string, payload: unknown, failLabel: string): Promise<string | null> {
  return paceRecipient(to, async () => {
    const res = await fetch(`${GRAPH_BASE}/${senderId()}/messages`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`${failLabel} ${res.status}: ${await res.text()}`);
    }
    return await messageIdFrom(res);
  });
}

/**
 * שולחת הודעת טקסט. זורקת אם Meta החזירה שגיאה, ומחזירה את מזהה ההודעה
 * שלה למעקב מסירה.
 */
export type WaSent = { id: string | null; kind: "text" | "interactive" | "video" | "image"; body: string };

function describeSent(payload: Record<string, unknown>, id: string | null): WaSent {
  const type = String(payload.type || "text");
  let body = "";
  if (type === "text") body = String((payload.text as { body?: string } | undefined)?.body || "");
  else if (type === "interactive") {
    const interactive = payload.interactive as { body?: { text?: string } } | undefined;
    body = String(interactive?.body?.text || "");
  }
  const kind = type === "video" ? "video" : type === "interactive" ? "interactive" : "text";
  return { id, kind, body };
}

function ctaUrlOf(payload: Record<string, unknown>): string {
  const interactive = payload.interactive as { action?: { parameters?: { url?: string } } } | undefined;
  return String(interactive?.action?.parameters?.url || "");
}

/** "הפרטים בכפתור." אינו גוף. בלי כפתור אסור להשאיר אותו. */
function plainBody(visible: string): string {
  const base = (visible || "").trim();
  return !base || base === WA_EMPTY_BODY ? "" : base;
}

export const WA_CUSTOMER_NOTE = "פרטים נוספים באתר שוק נדל״ן.";

/** המשך בתוך מכסת שלוש ההודעות. קודם וידאו, אחר כך כפתורי קישור. */
async function postGuardedFollowups(
  to: string,
  links: WaPlannedLink[],
  skipUrl: string | undefined,
  alreadySent: number,
): Promise<void> {
  const plan = selectBurstFollowups(alreadySent, links, skipUrl);
  if (plan.dropped.length) logDroppedWaLinks(to, plan.dropped);
  if (plan.video) {
    try {
      await postMessage(to, videoPayload(to, plan.video.url), "whatsapp video send failed");
    } catch (err) {
      console.error("wa-url-guard follow-up failed", err);
    }
  }
  for (const link of plan.ctas) {
    try {
      await postMessage(
        to,
        ctaPayload(to, link.label, link.label, withClickUrl(link.url, "cta")),
        "whatsapp cta_url send failed",
      );
    } catch (err) {
      console.error("wa-url-guard follow-up failed", err);
    }
  }
}

export async function sendText(
  to: string,
  body: string,
  sent?: WaSent[],
  contactName?: string,
  keepUrls = false,
  customer = false,
): Promise<string | null> {
  if (keepUrls) {
    const payload = textPayload(to, formatForWhatsapp(body).slice(0, MAX_TEXT_LEN));
    const id = await postMessage(to, payload, "whatsapp send failed");
    sent?.push(describeSent(payload, id));
    return id;
  }
  const clean = formatForWhatsapp(body);
  const plan = planWaText(clean);
  if (plan.stripped) logWaUrlGuard("sendText", plan);
  const planned = payloadsForText(to, clean);
  if (!planned.payloads.length) {
    const payload = textPayload(to, clean.slice(0, MAX_TEXT_LEN));
    const id = await postMessage(to, payload, "whatsapp send failed");
    sent?.push(describeSent(payload, id));
    return id;
  }
  const emptyNote = customer ? WA_CUSTOMER_NOTE : WA_NO_BUTTON;
  return deliverWaPayloads(planned.payloads, async (payload) => {
    const id = await postMessage(to, payload, "whatsapp send failed");
    sent?.push(describeSent(payload, id));
    return id;
  }, () => {
    const failedUrl = ctaUrlOf(planned.payloads[0] || {});
    const note = `אפשר גם לכתוב ישירות ל${contactName || "צוות התיווך"} בווטסאפ.`;
    const base = plainBody(planned.visibleText);
    const fallback = (failedUrl.includes("wa.me")
      ? (base && base !== note ? `${base}\n${note}` : note)
      : (base || emptyNote)).slice(0, MAX_TEXT_LEN);
    return textPayload(to, fallback);
  }, planned.visibleText);
}

// כיתוב של הודעת תמונה מוגבל ל-1024 תווים, ולא ל-4096 כמו טקסט. הודעה
// שחורגת נדחית כולה, כלומר גם התמונה אינה נשלחת.
const MAX_CAPTION_LEN = 1024;

/**
 * שולחת תמונה עם כיתוב. ‏WhatsApp מושכת את הקובץ מהכתובת בעצמה, ולכן היא
 * חייבת להיות ציבורית — תמונות הנכסים ב-Storage הן.
 */
export async function sendImage(
  to: string,
  imageUrl: string,
  caption: string,
): Promise<string | null> {
  const plan = planWaText(formatForWhatsapp(caption));
  if (plan.stripped) logWaUrlGuard("sendImage", plan);
  const full = plan.text || "";
  let textId: string | null = null;
  let imageCaption = full;
  if (full.length > MAX_CAPTION_LEN) {
    textId = await postMessage(to, textPayload(to, full.slice(0, MAX_TEXT_LEN)), "whatsapp send failed");
    imageCaption = "";
  }

  try {
    const id = await postMessage(to, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "image",
      image: { link: imageUrl, caption: imageCaption },
    }, "whatsapp image send failed");
    if (plan.links.length) await postGuardedFollowups(to, plan.links, undefined, countBeforeFollowups(full));
    return id;
  } catch (err) {
    if (!textId) throw err;
    console.error("wa-url-guard image failed after text", err);
    return textId;
  }
}

/** סרטון לפי קישור (קובץ אחסון). הכתובת לא נכתבת בגוף. */
export async function sendVideo(to: string, videoUrl: string): Promise<string | null> {
  return postMessage(to, videoPayload(to, videoUrl), "whatsapp video send failed");
}

/**
 * כרטיס: תמונה בכותרת וכפתור קישור אחד. אם Meta דוחה את הכותרת, תמונה
 * ואחריה כפתור נפרד. הגוף בלי כתובת.
 */
export async function sendImageCta(
  to: string,
  imageUrl: string,
  body: string,
  label: string,
  url: string,
  parts?: WaSent[],
): Promise<string | null> {
  const plan = planWaText(formatForWhatsapp(body));
  if (plan.stripped) logWaUrlGuard("sendImageCta", plan);
  const full = plan.text || "";
  let leadId: string | null = null;
  let text = full || label || WA_EMPTY_BODY;
  if (full.length > MAX_BUTTON_BODY) {
    const prelude = textPayload(to, full.slice(0, MAX_TEXT_LEN));
    leadId = await postMessage(to, prelude, "whatsapp send failed");
    parts?.push(describeSent(prelude, leadId));
    text = label || "לפתיחה";
  }
  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "cta_url",
      header: { type: "image", image: { link: imageUrl } },
      body: { text },
      action: {
        name: "cta_url",
        parameters: {
          display_text: Array.from(formatForWhatsapp(label)).slice(0, MAX_BUTTON_TITLE).join(""),
          url: withClickUrl(url, "cta"),
        },
      },
    },
  };
  try {
    const id = await postMessage(to, payload, "whatsapp image cta send failed");
    parts?.push({ id, kind: "interactive", body: text });
    if (plan.links.length) await postGuardedFollowups(to, plan.links, url, countBeforeFollowups(full));
    return id ?? leadId;
  } catch (err) {
    console.error("wa-url-guard image cta failed, image then button", err);
    const dropped = plan.links.filter((link) => link.url !== url);
    if (dropped.length) logDroppedWaLinks(to, dropped);
    const caption = leadId ? "" : (plan.text || "");
    let imageId: string | null = null;
    try {
      imageId = await sendImage(to, imageUrl, caption);
      parts?.push({ id: imageId, kind: "image", body: caption });
    } catch (imgErr) {
      console.error("wa-url-guard image retry failed", imgErr);
    }
    try {
      const id = await sendCtaUrl(to, label, label, url, parts);
      return imageId ?? id ?? leadId;
    } catch (ctaErr) {
      console.error("wa-url-guard image button retry failed", ctaErr);
      if (!/\/crm(?:\/|\?|$)/.test(url)) return null;
      try {
        return await sendText(to, "פרטים ב-CRM.");
      } catch (textErr) {
        console.error("wa-url-guard image text fallback failed", textErr);
        return null;
      }
    }
  }
}

/** קובץ שמע לפי קישור (עד 16MB). הקישור חייב להיות נגיש ל-Meta - כתובת חתומה
 *  של Storage עובדת. משמש את ההקלטות של צוות ההטמעה (csm-notify.ts). */
export async function sendAudio(to: string, audioUrl: string): Promise<string | null> {
  return postMessage(to, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "audio",
    audio: { link: audioUrl },
  }, "whatsapp audio send failed");
}

/**
 * העלאת קובץ ל-Meta מהמספר שההודעה הנוכחית יוצאת ממנו, ומזהה המדיה שלו.
 * לא דרך paceRecipient: זו אינה הודעה לנמען.
 */
export async function uploadMedia(bytes: Uint8Array<ArrayBuffer>, mime: string, fileName: string): Promise<string> {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mime);
  form.append("file", new Blob([bytes], { type: mime }), fileName);
  const res = await fetch(`${GRAPH_BASE}/${senderId()}/media`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  if (!res.ok) throw new WaMediaError("upload", res.status, await res.text().catch(() => ""));
  const data = await res.json().catch(() => null);
  const id = data?.id;
  if (typeof id !== "string" || !id) throw new WaMediaError("upload", res.status, "no media id");
  return id;
}

/** שגיאת מדיה עם השלב והסטטוס, ליומן (voice-reply.ts). */
export class WaMediaError extends Error {
  stage: "upload" | "send";
  status: number | null;
  constructor(stage: "upload" | "send", status: number | null, detail: string) {
    super(`whatsapp ${stage} failed ${status ?? ""}: ${detail.slice(0, 200)}`);
    this.stage = stage;
    this.status = status;
  }
}

/**
 * הודעה קולית (סמל מיקרופון, הורדה אוטומטית) לפי מזהה מדיה. ‏sendAudio שולחת
 * קובץ שמע לפי קישור, לצוות ההטמעה - לא משנים אותה.
 */
export async function sendVoiceNote(to: string, mediaId: string): Promise<string | null> {
  try {
    return await postMessage(to, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "audio",
      audio: { id: mediaId, voice: true },
    }, "whatsapp voice send failed");
  } catch (err) {
    const m = /failed (\d{3})/.exec(String((err as Error)?.message || ""));
    throw new WaMediaError("send", m ? Number(m[1]) : null, String((err as Error)?.message || err));
  }
}

// מגבלות של הודעת כפתורים ב-Cloud API: עד שלושה כפתורים, כותרת של עד 20
// תווים לכל אחד, וגוף של עד 1024. חריגה באחת מהן דוחה את ההודעה כולה.
const MAX_BUTTONS = 3;
const MAX_BUTTON_TITLE = 20;
const MAX_BUTTON_BODY = 1024;

export interface ReplyButton {
  id: string;
  title: string;
}

/**
 * הודעה עם כפתורי תשובה מהירה (interactive · button). ‏הלחיצה חוזרת לוובהוק
 * כהודעה מסוג `interactive`, ו-`index.ts` מעביר את **כותרת** הכפתור לבוט
 * כאילו נכתבה ביד — ולכן הכותרת היא מה שהמודל קורא, וצריכה להיות ברורה
 * גם בלי ההקשר של המסך.
 */
export async function sendButtons(
  to: string,
  body: string,
  buttons: ReplyButton[],
  parts?: WaSent[],
): Promise<string | null> {
  const plan = planWaText(formatForWhatsapp(body));
  if (plan.stripped) logWaUrlGuard("sendButtons", plan);
  const clean = plan.text || "";
  let textId: string | null = null;
  let text = clean || WA_EMPTY_BODY;
  if (clean.length > MAX_BUTTON_BODY) {
    const prelude = textPayload(to, clean.slice(0, MAX_TEXT_LEN));
    textId = await postMessage(to, prelude, "whatsapp send failed");
    parts?.push(describeSent(prelude, textId));
    text = WA_EMPTY_BODY;
  }

  let id: string | null;
  try {
    id = await postMessage(to, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text },
      action: {
        buttons: buttons.slice(0, MAX_BUTTONS).map((b) => ({
          type: "reply",
          reply: {
            id: b.id.slice(0, 256),
            // ‏Array.from ולא slice: אימוג'י הוא שתי יחידות UTF-16, וחיתוך
            // באמצע שלו משאיר תו שבור שמטא דוחה.
            title: Array.from(formatForWhatsapp(b.title)).slice(0, MAX_BUTTON_TITLE).join(""),
          },
        })),
      },
    },
  }, "whatsapp buttons send failed");
    parts?.push({ id, kind: "interactive", body: text });
  } catch (err) {
    if (!textId) throw err;
    console.error("wa-url-guard buttons failed after text", err);
    return textId;
  }
  // כפתורי תשובה וכפתור קישור אינם באותה הודעה. קודם וידאו, אחר כך קישור.
  if (plan.links.length) await postGuardedFollowups(to, plan.links, undefined, countBeforeFollowups(clean));
  return id ?? textId;
}

const MAX_LIST_ROWS = 10;
const MAX_LIST_TITLE = 24;
const MAX_LIST_BUTTON = 20;
const MAX_LIST_DESC = 72;
const MAX_LIST_SECTION = 24;

/**
 * רשימת בחירה אחת (interactive · list). הלחיצה חוזרת כ-list_reply.id.
 * כפתור הפתיחה עד 20, כותרת שורה עד 24, תיאור עד 72, מזהה עד 200, עד 10 שורות.
 */
export async function sendList(
  to: string,
  body: string,
  button: string,
  section: string,
  rows: { id: string; title: string; description?: string }[],
  parts?: WaSent[],
): Promise<string | null> {
  const plan = planWaText(formatForWhatsapp(body));
  if (plan.stripped) logWaUrlGuard("sendList", plan);
  const clean = plan.text || "";
  let textId: string | null = null;
  let text = clean || WA_EMPTY_BODY;
  if (clean.length > MAX_BUTTON_BODY) {
    const prelude = textPayload(to, clean.slice(0, MAX_TEXT_LEN));
    textId = await postMessage(to, prelude, "whatsapp send failed");
    parts?.push(describeSent(prelude, textId));
    text = WA_EMPTY_BODY;
  }
  const sliced = rows.slice(0, MAX_LIST_ROWS).map((row) => {
    const description = row.description
      ? Array.from(formatForWhatsapp(row.description)).slice(0, MAX_LIST_DESC).join("")
      : "";
    const path = parseNavId(row.id);
    const id = path ? (encodeNavId(withClick(path, "list")) || row.id) : row.id;
    return {
      id: id.slice(0, 200),
      title: Array.from(formatForWhatsapp(row.title)).slice(0, MAX_LIST_TITLE).join(""),
      ...(description ? { description } : {}),
    };
  });
  let sent: string | null;
  try {
    sent = await postMessage(to, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text },
      action: {
        button: Array.from(formatForWhatsapp(button)).slice(0, MAX_LIST_BUTTON).join(""),
        sections: [{
          title: Array.from(formatForWhatsapp(section)).slice(0, MAX_LIST_SECTION).join(""),
          rows: sliced,
        }],
      },
    },
  }, "whatsapp list send failed");
    parts?.push({ id: sent, kind: "interactive", body: text });
  } catch (err) {
    if (!textId) throw err;
    console.error("wa-url-guard list failed after text", err);
    return textId;
  }
  if (plan.links.length) await postGuardedFollowups(to, plan.links, undefined, countBeforeFollowups(clean));
  return sent ?? textId;
}

/**
 * הודעה עם כפתור אחד שפותח קישור (interactive · cta_url). ‏**כפתור אחד בלבד**
 * להודעה - זו המגבלה של Meta, ולכן פעולה שנייה שפותחת קישור היא הודעה נפרדת
 * או כפתור תשובה שמחזיר הודעה כזו. כותרת הכפתור עד 20 תווים, כמו ב-
 * `sendButtons`. בתוך חלון 24 השעות בלבד, כמו כל הודעה שאינה תבנית.
 */
export async function sendCtaUrl(
  to: string,
  body: string,
  label: string,
  url: string,
  parts?: WaSent[],
): Promise<string | null> {
  const plan = planWaText(formatForWhatsapp(body));
  if (plan.stripped) logWaUrlGuard("sendCtaUrl", plan);
  const clean = plan.text || "";
  let textId: string | null = null;
  let text = clean || label || WA_EMPTY_BODY;
  if (clean.length > MAX_BUTTON_BODY) {
    const prelude = textPayload(to, clean.slice(0, MAX_TEXT_LEN));
    textId = await postMessage(to, prelude, "whatsapp send failed");
    parts?.push(describeSent(prelude, textId));
    text = label || WA_EMPTY_BODY;
  }
  const stamped = withClickUrl(url, "cta");
  let id: string | null;
  try {
    id = await postMessage(to, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "interactive",
    interactive: {
      type: "cta_url",
      body: { text },
      action: {
        name: "cta_url",
        parameters: {
          display_text: Array.from(formatForWhatsapp(label)).slice(0, MAX_BUTTON_TITLE).join(""),
          url: stamped,
        },
      },
    },
  }, "whatsapp cta_url send failed");
    parts?.push({ id, kind: "interactive", body: text });
  } catch (err) {
    if (!textId) throw err;
    console.error("wa-url-guard cta failed after text", err);
    return textId;
  }
  if (plan.links.length) await postGuardedFollowups(to, plan.links, url, countBeforeFollowups(clean));
  return id ?? textId;
}

/**
 * כרטיס איש קשר (type `contacts`). בוואטסאפ הוא מוצג עם כפתור "שמירה",
 * כלומר מי שמקבל/ת אותו שומר/ת בלחיצה אחת, בלי להקליד מספר.
 */
export async function sendContactCard(
  to: string,
  contact: { name: string; company: string; phoneDigits: string; url?: string },
): Promise<string | null> {
  return postMessage(to, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "contacts",
    contacts: [{
        name: {
          formatted_name: `${contact.name} - ${contact.company}`,
          first_name: contact.name,
        },
        org: { company: contact.company },
        phones: [{
          phone: `+${contact.phoneDigits}`,
          type: "WORK",
          // ‏wa_id הוא מה שמוסיף לכרטיס את הכפתור "שליחת הודעה" ישר לצ'אט.
          wa_id: contact.phoneDigits,
        }],
        ...(contact.url ? { urls: [{ url: contact.url, type: "WORK" }] } : {}),
      }],
  }, "whatsapp contact send failed");
}

const NOTIFY_TEMPLATE = Deno.env.get("WHATSAPP_NOTIFY_TEMPLATE") || "";
const NOTIFY_TEMPLATE_LANG = Deno.env.get("WHATSAPP_NOTIFY_TEMPLATE_LANG") || "he";

export function notifyTemplateConfigured(): boolean {
  return !!NOTIFY_TEMPLATE;
}

/**
 * הודעה יזומה מחוץ לחלון 24 השעות — דרך אותה תבנית של `notification-push`
 * (‏{{1}} שם פרטי · {{2}} שורת תוכן · כפתור URL עם סיומת כתובת).
 *
 * ‏**שורה אחת.** ‏Meta דוחה פרמטר של תבנית שמכיל שורה חדשה, טאב או יותר
 * מארבעה רווחים רצופים — ההסבר המלא ב-`templateSummary` שם.
 */
export async function sendNotifyTemplate(
  to: string,
  firstName: string,
  summary: string,
  urlSuffix: string,
): Promise<string | null> {
  if (!NOTIFY_TEMPLATE) throw new Error("WHATSAPP_NOTIFY_TEMPLATE is not configured");
  const planned = planWaText(formatForWhatsapp(summary));
  if (planned.stripped) logWaUrlGuard("sendNotifyTemplate", planned);
  const line = (planned.text || WA_NO_BUTTON)
    .replace(/\s*[\r\n\t]+\s*/g, " ")
    .replace(/ {4,}/g, "   ")
    .slice(0, 900);

  return postMessage(to, {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
        name: NOTIFY_TEMPLATE,
        language: { code: NOTIFY_TEMPLATE_LANG },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: (firstName || "שלום").slice(0, 60) },
              { type: "text", text: line },
            ],
          },
          {
            type: "button",
            sub_type: "url",
            index: "0",
            parameters: [{ type: "text", text: urlSuffix }],
          },
        ],
      },
  }, "whatsapp template send failed");
}

/**
 * מסמנת את ההודעה כנקראה (הסימון הכחול) ומדליקה חיווי "מקליד…".
 * נכשלת בשקט: זה קישוט UX, לא חלק מהזרימה.
 */
export async function markReadAndTyping(messageId: string): Promise<void> {
  try {
    await fetch(`${GRAPH_BASE}/${senderId()}/messages`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
        typing_indicator: { type: "text" },
      }),
    });
  } catch (err) {
    console.warn("mark read failed", err);
  }
}

/**
 * מורידה מדיה (תמונה/אודיו) בשני שלבים כפי שה-Cloud API מחייב:
 * ‏GET על ה-media id מחזיר URL זמני, וההורדה ממנו דורשת שוב את ה-Bearer token.
 */
export async function downloadMedia(
  mediaId: string,
): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const metaRes = await fetch(`${GRAPH_BASE}/${mediaId}`, {
    headers: authHeaders(),
  });
  if (!metaRes.ok) {
    throw new Error(
      `media lookup failed ${metaRes.status}: ${await metaRes.text()}`,
    );
  }
  const meta = await metaRes.json();

  const fileRes = await fetch(meta.url, { headers: authHeaders() });
  if (!fileRes.ok) {
    throw new Error(`media download failed ${fileRes.status}`);
  }

  return {
    bytes: new Uint8Array(await fileRes.arrayBuffer()),
    mimeType: (meta.mime_type || "application/octet-stream").split(";")[0],
  };
}

/**
 * אימות חתימת הוובהוק (X-Hub-Signature-256) מול ה-App Secret.
 * בלי זה כל אחד שיודע את כתובת הפונקציה יכול להתחזות ל-Meta ולהפעיל
 * פעולות בשם סוכן/ת — הפונקציה חשופה בלי JWT, אז זו שכבת האימות היחידה.
 */
export async function verifySignature(
  rawBody: string,
  header: string | null,
  appSecret: string,
): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(rawBody),
  );
  const expected = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const received = header.slice("sha256=".length);
  if (received.length !== expected.length) return false;

  // השוואה בזמן קבוע — השוואת מחרוזות רגילה מדליפה כמה תווים התאימו
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  }
  return diff === 0;
}
