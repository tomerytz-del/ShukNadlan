import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { anthropicRow, logAiUsage } from "../_shared/ai-usage.ts";
import { withClick } from "../_shared/agent-deep-link.ts";
import { noLongDash } from "../_shared/marketing-copy.ts";
import { ctaPayload, logWaUrlGuard, planWaText, WA_NO_BUTTON } from "../_shared/wa-url-guard.ts";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { agentPlaces, transcribe, WHISPER_DOMAIN } from "../_shared/whisper.ts";
import { processAndReviewCsmCall } from "../_shared/csm-review.ts";
import { reviewAgentCall } from "../_shared/call-review.ts";

// ============================================================================
// ‏twilio-voice — יומן שיחות: ניתוב, הקלטה, תמלול, סיכום (פיילוט)
//
// לקוח/ה מתקשר/ת למספר של Twilio שמשויך לסוכן/ת (`agent_phone_lines`).
// Twilio שואלת את הפונקציה מה לעשות, ואנחנו עונים ב-TwiML: הודעה שהשיחה
// מוקלטת, וניתוב לנייד של הסוכן/ת עם הקלטה. בסוף השיחה מגיעים שני דיווחים:
//
//   ?event=incoming   — שיחה נכנסת. יוצרת שורה ב-agent_calls ומחזירה TwiML.
//   ?event=dial       — ה-action של <Dial>: נענתה או לא. שיחה שלא נענתה
//                       מקבלת הודעה ללקוח/ה ("אפשר לנסות שוב מאוחר יותר") והתראה לסוכן/ת.
//   ?event=recording  — ההקלטה מוכנה. עוברת אלינו (דלי call-recordings),
//                       נמחקת מ-Twilio, מתומללת ב-Whisper ומסוכמת ב-Claude,
//                       והסוכן/ת מקבל/ת בוואטסאפ את הסיכום ואת ההקלטה.
//   ?event=voicemail  — הודעה קולית משיחה שלא נענתה (<Record>). אותו צינור
//                       של ההקלטה, בכותרת "הודעה קולית".
//   ?event=voicemail-done — ה-action של <Record>: תודה וניתוק.
//   ?task=cleanup     — cron יומי: מחיקת הקלטות בנות 90 יום.
//   ?task=review      — CRM (JWT): ניתוח המנטור לשיחה שאין לה ניתוח או שנכשל (call-review.ts).
//   ?event=csm-*      — מספר של אשת צוות ההטמעה (csm_phone_lines): ניתוב לנייד
//                       שלה, הקלטה, ו-processCsmCall במקום הסיכום של הסוכנים.
//                       ‏?task=csm-line-order / csm-line-release - מנהל/ת הפלטפורמה.
//                       הסעיף "צוות ההטמעה" למטה, ו-docs/csm-adoption.md.
//
// ‏verify_jwt = false: את הפונקציה קוראת Twilio, בלי JWT. האימות הוא חתימת
// ‏X-Twilio-Signature מול TWILIO_AUTH_TOKEN, ובלעדיה כל מי שיודע את הכתובת
// היה יכול לייצר שיחות מדומות ביומן של סוכן/ת. ה-cron מאומת בנפרד.
//
// הכול כבוי עד שמוגדרים הסודות ומשויך מספר: מספר בלי שורה פעילה עונה
// בהודעה ומנתק. docs/call-tracking.md.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// ‏trim: סוד שהודבק עם רווח או שורה חדשה בסוף נראה זהה במסך ומפיל כל חתימה
// (4.10.2026: השיחות הראשונות למספר האמיתי נדחו כולן ב-403).
const TWILIO_SID = (Deno.env.get("TWILIO_ACCOUNT_SID") || "").trim();
const TWILIO_TOKEN = (Deno.env.get("TWILIO_AUTH_TOKEN") || "").trim();
const OPENAI_KEY = Deno.env.get("OPENAI_API_KEY") || "";
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") || "";
const CLAUDE_MODEL = Deno.env.get("CALL_SUMMARY_MODEL") || Deno.env.get("CLAUDE_MODEL") ||
  "claude-sonnet-5";

const GRAPH_VERSION = Deno.env.get("WHATSAPP_GRAPH_VERSION") || "v23.0";
const WA_TOKEN = Deno.env.get("WHATSAPP_TOKEN") || "";
const WA_PHONE_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") || "";
const WA_TEMPLATE = Deno.env.get("WHATSAPP_NOTIFY_TEMPLATE") || "";
const WA_TEMPLATE_LANG = Deno.env.get("WHATSAPP_NOTIFY_TEMPLATE_LANG") || "he";

// הכתובת שאליה Twilio פונה, כפי שהיא רואה אותה. ‏req.url בתוך ה-Edge Runtime
// אינו בהכרח זהה (סכימה ונתיב פנימיים), והחתימה מחושבת על הכתובת החיצונית.
const PUBLIC_BASE = `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/twilio-voice`;

const BUCKET = "call-recordings";
const RETENTION_DAYS = 90;
const DIAL_TIMEOUT_SEC = 25;
// ‏Whisper מקבל עד 25MB. מעבר לזה אין תמלול, וההקלטה עדיין נשמרת ונשלחת.
const WHISPER_MAX_BYTES = 25 * 1024 * 1024;
// ‏WhatsApp מקבל קובץ שמע עד 16MB. מעבר לזה - קישור להאזנה ב-CRM.
const WA_AUDIO_MAX_BYTES = 16 * 1024 * 1024;

const VOICE = 'voice="Google.he-IL-Standard-A" language="he-IL"';
const MSG_RECORDED = "שלום, הגעתם לשוק נדל״ן. השיחה מוקלטת לשיפור השירות.";
const MSG_MISSED = "לא הצלחנו לענות כרגע. אפשר לנסות שוב מאוחר יותר. תודה.";
const MSG_VOICEMAIL = "לא הצלחנו לענות כרגע. אפשר להשאיר הודעה אחרי הצליל. תודה.";
const MSG_VOICEMAIL_DONE = "תודה, ההודעה נשמרה.";
// ‏הודעה קולית: עד שתי דקות, וחמש שניות של שקט מסיימות אותה. הודעה קצרה
// מ-VOICEMAIL_MIN_SEC היא ניתוק אחרי הצליל ולא הודעה - נמחקת בלי תמלול.
const VOICEMAIL_MAX_SEC = 120;
const VOICEMAIL_MIN_SEC = 2;
const MSG_UNASSIGNED = "המספר אינו פעיל כרגע. תודה.";
// שיחות צוות ההטמעה (נכנסות למספר שלה וחיוג יוצא) - **בלי** הודעת "השיחה מוקלטת" (החלטת תומר,
// 2.12.2026): אשת הצוות אחראית לומר לסוכן/ת שהשיחה מוקלטת. הקווים של הסוכנים נשארים עם MSG_RECORDED.
const MSG_C2C_FAILED = "לא הצלחנו לחבר את השיחה. אפשר לנסות שוב מהאזור.";
const MSG_C2C_NO_ANSWER = "הסוכן לא ענה. אפשר לנסות שוב מאוחר יותר.";

const SITE = (Deno.env.get("SITE_BASE_URL") || "https://shuknadlan.co.il").replace(/\/+$/, "");

const supabase = createClient(supabaseUrl, serviceRoleKey);

// ‏waitUntil של ה-Edge Runtime: עונים ל-Twilio מיד וממשיכים לעבד ברקע.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

// ---------------------------------------------------------------------------
// עזרים
// ---------------------------------------------------------------------------

function xml(body: string): Response {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, {
    status: 200,
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function escXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/** ‏+972521234567 → 0521234567 (לתצוגה). */
function localPhone(e164: string): string {
  const d = String(e164 || "").replace(/\D/g, "");
  return d.startsWith("972") ? "0" + d.slice(3) : d;
}

function phoneKey(raw: unknown): string {
  return String(raw ?? "").replace(/\D/g, "").slice(-9);
}

function e164(raw: string): string {
  const d = String(raw || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("972")) return "+" + d;
  if (d.startsWith("0")) return "+972" + d.slice(1);
  return "+" + d;
}

function secretsMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * חתימת Twilio: ‏HMAC-SHA1 של הכתובת המלאה ואחריה כל הפרמטרים, ממוינים לפי
 * שם, כל אחד כ-שם+ערך בלי מפריד. ‏base64. ‏
 * https://www.twilio.com/docs/usage/security#validating-requests
 */
async function validSignature(url: string, params: URLSearchParams, signature: string): Promise<boolean> {
  if (!TWILIO_TOKEN || !signature) return false;
  const keys = [...new Set([...params.keys()])].sort();
  let data = url;
  for (const k of keys) for (const v of params.getAll(k)) data += k + v;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(TWILIO_TOKEN), { name: "HMAC", hash: "SHA-1" }, false, ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  const expected = btoa(String.fromCharCode(...mac));
  return secretsMatch(expected, signature);
}

function twilioAuth(): string {
  return "Basic " + btoa(`${TWILIO_SID}:${TWILIO_TOKEN}`);
}

async function findClient(agentId: string, fromNumber: string) {
  const key = phoneKey(fromNumber);
  if (key.length !== 9) return null;
  const { data } = await supabase
    .from("agent_clients")
    .select("id, full_name, phone, status, client_kind, deal_type, cities, min_rooms, max_price")
    .eq("agent_id", agentId)
    .not("phone", "is", null)
    .limit(2000);
  return (data || []).find((c) => phoneKey(c.phone) === key) || null;
}

// ---------------------------------------------------------------------------
// וואטסאפ לסוכן/ת
//
// בתוך חלון 24 השעות (הסוכן/ת כתב/ה לעוזר לאחרונה): טקסט חופשי וקובץ שמע.
// מחוצה לו: התבנית של ההתראות (שם + שורת תקציר + כפתור ל-CRM), כי Meta
// אינה מתירה הודעה חופשית - ותבנית אינה יכולה לשאת שמע, ולכן ההקלטה
// מחכה בכרטיס. אותה החלטה כמו ב-notification-push.
// ---------------------------------------------------------------------------

async function inWindow(agentId: string): Promise<boolean> {
  const { data } = await supabase
    .from("whatsapp_conversations")
    .select("last_message_at")
    .eq("agent_id", agentId)
    .maybeSingle();
  const at = data?.last_message_at ? Date.parse(data.last_message_at) : 0;
  return at > Date.now() - 23.5 * 60 * 60 * 1000;
}

async function waSend(payload: Record<string, unknown>): Promise<void> {
  if (!WA_TOKEN || !WA_PHONE_ID) throw new Error("whatsapp not configured");
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${WA_PHONE_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WA_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
  });
  if (!res.ok) throw new Error(`whatsapp ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/** שאלה עם כפתורי תשובה מהירה, אחרי הסיכום וההקלטה - כדי שתהיה הדבר האחרון
 *  במסך. הלחיצה חוזרת לבוט ככותרת הכפתור, כאילו נכתבה ביד (ראו sendButtons
 *  ב-whatsapp-webhook/whatsapp.ts), ולכן הכותרת היא ההוראה עצמה. */
export type CallAction = { body: string; buttons: string[] };

function waBody(s: string): string {
  return noLongDash(s).replace(/\*\*([^*\n]+?)\*\*/g, "*$1*");
}

async function notifyAgent(
  agent: { id: string; display_name: string | null; phone_e164: string | null },
  text: string,
  oneLine: string,
  audioUrl: string | null,
  opts: { action?: CallAction | null; urlSuffix?: string; cta?: { label: string } } = {},
): Promise<void> {
  const to = agent.phone_e164;
  if (!to) return;
  const spoken = planWaText(waBody(text).slice(0, 4000));
  if (spoken.stripped) logWaUrlGuard("twilio-voice", spoken);
  const body = spoken.text || WA_NO_BUTTON;
  const action = opts.action && opts.action.body ? opts.action : null;
  const suffix = opts.urlSuffix
    ? withClick(opts.urlSuffix.startsWith("/") ? opts.urlSuffix : `/${opts.urlSuffix}`, "call")
    : "";

  if (await inWindow(agent.id) || !WA_TEMPLATE) {
    // הקישור לכרטיס - כפתור ולא שורה בטקסט (12.10.2026, "פחות קישורים"). ל-
    // ‏cta_url יש גוף עד 1024 תווים: ארוך מזה - הטקסט, ואחריו הכפתור לבד.
    // נדחה - טקסט בלי הכתובת.
    const ctaUrl = opts.cta && suffix ? `${SITE}${suffix}` : null;
    const ctaMsg = (b: string) => ({
      recipient_type: "individual", to, type: "interactive",
      interactive: {
        type: "cta_url",
        body: { text: b },
        action: { name: "cta_url", parameters: { display_text: opts.cta!.label, url: ctaUrl } },
      },
    });
    let ctaSent = false;
    if (ctaUrl) {
      try {
        if (body.length <= 1024) {
          await waSend(ctaMsg(body));
          ctaSent = true;
        } else {
          await waSend({ recipient_type: "individual", to, type: "text", text: { preview_url: false, body } });
          ctaSent = true;
          await waSend(ctaMsg("👇"));
        }
      } catch (err) {
        console.error("cta_url failed, falling back to text without url", err);
        await waSend({
          recipient_type: "individual",
          to,
          type: "text",
          text: { preview_url: false, body: `${ctaSent ? "" : body + "\n"}${WA_NO_BUTTON}`.slice(0, 4000) },
        });
      }
    } else {
      await waSend({ recipient_type: "individual", to, type: "text", text: { preview_url: false, body } });
    }
    if (audioUrl) await waSend({ recipient_type: "individual", to, type: "audio", audio: { link: audioUrl } });
    const extra = spoken.links.filter((item) => item.kind === "cta");
    const follow = extra.length === 1
      ? ctaPayload(to, extra[0].label, extra[0].label, extra[0].url)
      : extra.length > 1
        ? ctaPayload(to, "לאתר", "לאתר", `${SITE}/`)
        : null;
    if (follow) {
      try {
        await waSend(follow);
      } catch (err) {
        console.error("wa-url-guard call follow-up failed", err);
      }
    }
    if (action) {
      const buttons = action.buttons.slice(0, 3);
      try {
        if (!buttons.length) throw new Error("no buttons");
        await waSend({
          recipient_type: "individual",
          to,
          type: "interactive",
          interactive: {
            type: "button",
            body: { text: planWaText(waBody(action.body)).text.slice(0, 1000) || WA_NO_BUTTON },
            action: {
              buttons: buttons.map((t, i) => ({
                type: "reply",
                // ‏Array.from: אימוג'י הוא שתי יחידות UTF-16, וחיתוך באמצעו נדחה
                reply: { id: `call_${i}`, title: Array.from(t).slice(0, 20).join("") },
              })),
            },
          },
        });
      } catch (err) {
        if (buttons.length) console.error("call action buttons failed", err);
        await waSend({ recipient_type: "individual", to, type: "text", text: { preview_url: false, body: planWaText(waBody(action.body)).text || WA_NO_BUTTON } });
      }
    }
    return;
  }

  const first = String(agent.display_name || "").trim().split(/\s+/)[0] || "שלום";
  await waSend({
    to,
    type: "template",
    template: {
      name: WA_TEMPLATE,
      language: { code: WA_TEMPLATE_LANG },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: first.slice(0, 60) },
            // ‏Meta דוחה פרמטר עם שורה חדשה, טאב או ארבעה רווחים רצופים
            {
              type: "text",
              text: noLongDash(oneLine).replace(/\s*[\r\n\t]+\s*/g, " ").replace(/ {4,}/g, "   ").slice(0, 900),
            },
          ],
        },
        {
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [{ type: "text", text: (suffix || withClick("/crm?goto=accClients", "call")).replace(/^\//, "") }],
        },
      ],
    },
  });
}

async function loadAgent(agentId: string) {
  const { data } = await supabase
    .from("agency_members")
    .select("id, display_name, phone, phone_e164")
    .eq("id", agentId)
    .maybeSingle();
  return data as { id: string; display_name: string | null; phone: string | null; phone_e164: string | null } | null;
}

/**
 * ההודעות האלה יוצאות מכאן ולא מהבוט, ולכן גבריאלה לא ראתה אותן: "כן" או
 * לחיצה על "קבע פגישה" היו מגיעים אליה בלי הקשר. הן נכנסות להיסטוריה של
 * השיחה כזוג user/assistant (כדי שהסדר יישאר תקין), בלי לגעת ב-
 * last_message_at - הוא מודד את חלון 24 השעות לפי מה שהסוכן/ת כתב/ה.
 */
async function rememberForBot(agentId: string, text: string): Promise<void> {
  try {
    const entries = [
      { role: "user", content: "[הודעת מערכת, לא נכתבה בידי הסוכן/ת: נשלחה לסוכן/ת הודעה על שיחת טלפון]" },
      { role: "assistant", content: noLongDash(text).slice(0, 3000) },
    ];
    const { error } = await supabase.rpc("whatsapp_history_append", {
      p_agent_id: agentId,
      p_entries: entries,
    });
    if (error) console.error("remember for bot append failed", error.message);
  } catch (err) {
    console.error("remember for bot failed", err);
  }
}

// ---------------------------------------------------------------------------
// שיחה נכנסת
// ---------------------------------------------------------------------------

async function onIncoming(p: URLSearchParams): Promise<Response> {
  const callSid = p.get("CallSid") || "";
  const from = p.get("From") || "";
  const to = p.get("To") || "";

  // מספר של צוות ההטמעה קודם: מספר של הפלטפורמה שהועבר אליה נשאר גם שורה
  // (כבויה) אצל הסוכנים
  const csmLine = await csmLineFor(to);
  if (csmLine) return await csmIncoming(p, csmLine);

  const { data: line } = await supabase
    .from("agent_phone_lines")
    .select("id, agent_id, forward_to, active, label, ring_mode")
    .eq("twilio_number", to)
    .maybeSingle();
  if (!line || !line.active) {
    return xml(`<Say ${VOICE}>${escXml(MSG_UNASSIGNED)}</Say><Hangup/>`);
  }

  const { error } = await supabase.from("agent_calls").upsert({
    agent_id: line.agent_id,
    line_id: line.id,
    twilio_call_sid: callSid,
    direction: "inbound",
    from_number: from,
    to_number: to,
    status: "ringing",
  }, { onConflict: "twilio_call_sid" });
  if (error) console.error("call insert failed", error);

  // חלוקה בסבב: הבא/ה בתור (phone_line_ring_next), ובלי אף אחד זמין - הבעלים
  const ring = line.ring_mode === "round_robin" ? await ringNext(callSid, line.id) : null;
  const ringAgentId = ring?.agent_id || line.agent_id;
  const agent = await loadAgent(ringAgentId);
  const target = ring ? e164(ring.phone) : e164(line.forward_to || agent?.phone || "");
  if (!target) {
    console.error("no forward target", line.id);
    return xml(`<Say ${VOICE}>${escXml(MSG_MISSED)}</Say><Hangup/>`);
  }

  await ringingClient(callSid, ringAgentId, agent, from, line.label || "");
  const record = await recordingAllowed(line.id);
  // ‏answerOnBridge: הלקוח/ה שומע/ת צלצול עד שהסוכן/ת עונה, ולא שקט.
  return xml(
    (record ? `<Say ${VOICE}>${escXml(MSG_RECORDED)}</Say>` : "") +
      dialXml(target, from, to, record, ring ? RING_TIMEOUT_SEC : DIAL_TIMEOUT_SEC),
  );
}

// בסבב כל סוכן/ת מצלצל/ת פחות זמן: ארבעה ניסיונות של 25 שניות הם כמעט שתי דקות
const RING_TIMEOUT_SEC = 18;

/** ה-<Dial> לנייד. ‏callerId = המתקשר/ת, כדי שהסוכן/ת יראה בנייד מי מתקשר.
 *  מתקשר/ת מחו"ל או חסוי/ה: callerId = המספר שלנו. Twilio מתמחרת את הרגל לנייד
 *  לפי ה-caller ID - ‏$0.0646 לדקה ממספר ישראלי מול $0.1868 מכל מספר אחר, פי
 *  שלושה על אותה שיחה. המתקשר/ת עדיין מופיע/ה בסיכום בוואטסאפ. */
function dialXml(target: string, from: string, to: string, record: boolean, timeout: number): string {
  const dialAction = escXml(`${PUBLIC_BASE}?event=dial`);
  const recCb = escXml(`${PUBLIC_BASE}?event=recording`);
  const callerId = from.startsWith("+972") ? from : to;
  const recAttrs = record
    ? `record="record-from-answer-dual" recordingStatusCallback="${recCb}" recordingStatusCallbackEvent="completed" `
    : "";
  return `<Dial callerId="${escXml(callerId)}" timeout="${timeout}" answerOnBridge="true" ` +
    recAttrs + `action="${dialAction}" method="POST">` +
    `<Number>${escXml(target)}</Number></Dial>`;
}

/** מעבר ל-150 הדקות של החודש ובלי יתרה לדקה נוספת: השיחה עוברת, בלי הקלטה
 *  (ובלי ההודעה שהיא מוקלטת). לקוח/ה שלא נענה/תה עולה יותר מכל דקה. */
async function recordingAllowed(lineId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("phone_line_recording_allowed", { p_line_id: lineId });
  if (error) console.error("recording allowed check failed", error);
  return error ? true : data !== false;
}

async function ringNext(callSid: string, lineId: string): Promise<{ agent_id: string; phone: string } | null> {
  const { data, error } = await supabase.rpc("phone_line_ring_next", { p_call_sid: callSid, p_line_id: lineId });
  if (error) console.error("ring next failed", error);
  return data?.agent_id ? { agent_id: data.agent_id, phone: data.phone } : null;
}

/** הלקוח/ה מהקובץ של מי שהנייד שלו/ה מצלצל עכשיו - בסבב זה משתנה בכל ניסיון,
 *  כי לכל סוכן/ת קובץ משלו/ה. הכרטיס מגיע לוואטסאפ בזמן הצלצול. */
async function ringingClient(
  callSid: string,
  agentId: string,
  agent: Awaited<ReturnType<typeof loadAgent>>,
  from: string,
  label: string,
): Promise<void> {
  const client = await findClient(agentId, from);
  await supabase.from("agent_calls").update({ client_id: client?.id ?? null }).eq("twilio_call_sid", callSid);
  if (client && agent) EdgeRuntime.waitUntil(notifyRinging(agent, client, from, label));
}

// ---------------------------------------------------------------------------
// סוף הניתוב
// ---------------------------------------------------------------------------

async function onDial(p: URLSearchParams): Promise<Response> {
  const callSid = p.get("CallSid") || "";
  const dialStatus = p.get("DialCallStatus") || "";
  const duration = Number(p.get("DialCallDuration") || 0) || null;
  const answered = dialStatus === "completed" || dialStatus === "answered";
  const status = answered ? "answered" : dialStatus === "busy" ? "busy" : dialStatus === "failed" ? "failed" : "missed";

  if (!answered) {
    // בסבב: אין מענה - הבא/ה בתור, עד ארבעה. השיחה נשארת "מצלצלת" בינתיים.
    const { data: cur } = await supabase.from("agent_calls")
      .select("id, line_id, ring_attempts, agent_phone_lines(ring_mode, label)")
      .eq("twilio_call_sid", callSid).maybeSingle();
    const lineInfo = (cur as any)?.agent_phone_lines;
    if (cur?.line_id && lineInfo?.ring_mode === "round_robin") {
      const next = await ringNext(callSid, cur.line_id);
      const target = next ? e164(next.phone) : "";
      if (next && target) {
        const from = p.get("From") || "";
        const to = p.get("To") || "";
        await ringingClient(callSid, next.agent_id, await loadAgent(next.agent_id), from, lineInfo.label || "");
        return xml(dialXml(target, from, to, await recordingAllowed(cur.line_id), RING_TIMEOUT_SEC));
      }
      // אף אחד לא ענה: השיחה נרשמת אצל מי שהתור היה שלו/ה - הוא/היא חוזר/ת
      // (והלקוח/ה מהקובץ שלו/ה, לא של מי שצלצל אחרון)
      const first = (cur.ring_attempts || [])[0];
      if (first) {
        const firstClient = await findClient(first, p.get("From") || "");
        await supabase.from("agent_calls").update({ agent_id: first, client_id: firstClient?.id ?? null }).eq("id", cur.id);
      }
    }
  }

  const { data: call } = await supabase
    .from("agent_calls")
    .update({ status, duration_sec: duration })
    .eq("twilio_call_sid", callSid)
    .select("id, agent_id, from_number, client_id, line_id")
    .maybeSingle();

  if (!answered && call) EdgeRuntime.waitUntil(notifyMissed(call));
  if (call) EdgeRuntime.waitUntil(chargeMinutes(call.id));

  if (answered) return xml("<Hangup/>");
  return xml(await voicemailXml(call?.line_id ?? null));
}

/** ‏**תא קולי** במקום ניתוק מיד. ההודעה עוברת את צינור ההקלטה
 *  (‏event=voicemail): אחסון, תמלול, סיכום ווואטסאפ לסוכן/ת.
 *
 *  ‏**אותו תנאי של הקלטת שיחה** (‏phone_line_recording_allowed): מספר שעבר את
 *  150 הדקות ואין לו יתרה ממשיך לקבל שיחות בלי הקלטה, ולכן גם בלי תא קולי.
 *  ההודעה עצמה אינה נספרת בדקות (‏charge_call_minutes סופר שיחות שנענו):
 *  היא עולה לנו קבלה + הקלטה + Whisper, כאגורה לשנייה עשרים. */
async function voicemailXml(lineId: string | null): Promise<string> {
  if (!lineId || !(await recordingAllowed(lineId))) {
    return `<Say ${VOICE}>${escXml(MSG_MISSED)}</Say><Hangup/>`;
  }
  const cb = escXml(`${PUBLIC_BASE}?event=voicemail`);
  const done = escXml(`${PUBLIC_BASE}?event=voicemail-done`);
  return `<Say ${VOICE}>${escXml(MSG_VOICEMAIL)}</Say>` +
    `<Record maxLength="${VOICEMAIL_MAX_SEC}" timeout="5" playBeep="true" trim="trim-silence" ` +
    `action="${done}" method="POST" recordingStatusCallback="${cb}" ` +
    `recordingStatusCallbackEvent="completed"/>` +
    `<Say ${VOICE}>${escXml(MSG_VOICEMAIL_DONE)}</Say><Hangup/>`;
}

/** 150 דקות בחודש למספר, ומעבר לזה 0.5 ₪ לדקה מהארנק (charge_call_minutes).
 *  ההתראות בפעמון - ומשם בוואטסאפ למי שמסלולו כולל את זה: 80%, הגעה לתקרה,
 *  ודקות שלא כוסו (פעם ביום למספר). */
async function chargeMinutes(callId: string): Promise<void> {
  try {
    const { data: r, error } = await supabase.rpc("charge_call_minutes", { p_call_id: callId });
    if (error) throw error;
    if (!r?.limited) return;
    const name = `${localPhone(r.number)}${r.label ? ` (${r.label})` : ""}`;
    const rate = Number(r.rate).toFixed(2).replace(/\.?0+$/, "");
    const notes: Array<Record<string, unknown>> = [];
    if (r.crossed_80) {
      notes.push({
        agent_id: r.agent_id, type: "system",
        title: `נוצלו ${r.used} מתוך ${r.cap} הדקות החודש`,
        body: `המספר ${name}. מעבר ל-${r.cap} דקות, כל דקה נוספת ${rate} ₪ מהארנק. המכסה מתאפסת ב-1 לחודש.`,
      });
    }
    if (r.crossed_cap) {
      notes.push({
        agent_id: r.agent_id, type: "system",
        title: `המספר הגיע ל-${r.cap} הדקות של החודש`,
        body: `המספר ${name}. מעכשיו ועד סוף החודש כל דקה נוספת ${rate} ₪ מהארנק.`,
      });
    }
    if (r.unpaid) {
      const title = "אין יתרה לדקות נוספות - ההקלטה והסיכום הופסקו";
      const since = new Date(Date.now() - 86400000).toISOString();
      const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true })
        .eq("agent_id", r.agent_id).eq("title", title).gte("created_at", since);
      if (!count) {
        notes.push({
          agent_id: r.agent_id, type: "system", title,
          body: `המספר ${name} ממשיך לקבל שיחות, אבל בלי הקלטה, תמלול וסיכום - עד טעינת הארנק ` +
            `או עד ה-1 לחודש. כל דקה מעבר ל-${r.cap} היא ${rate} ₪.`,
        });
      }
    }
    if (notes.length) {
      const { error: nErr } = await supabase.from("notifications").insert(notes);
      if (nErr) console.error("minutes notifications failed", nErr);
    }
  } catch (err) {
    console.error("charge minutes failed", callId, err);
  }
}

/** "מי מתקשר/ת עכשיו" - שם, מה מחפש/ת, ומה דובר בשיחה הקודמת, עם קישור
 *  שפותח את הכרטיס ב-CRM. דפדפן אינו יכול להקפיץ חלון על מסך השיחה בנייד,
 *  ולכן ההתראה של וואטסאפ היא ה"קפיצה". */
async function notifyRinging(
  agent: { id: string; display_name: string | null; phone_e164: string | null },
  client: Record<string, any>,
  from: string,
  label = "",
): Promise<void> {
  try {
    const { data: last } = await supabase.from("agent_calls")
      .select("summary, created_at").eq("client_id", client.id).not("summary", "is", null)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    const link = `/crm?goto=accClients&client=${client.id}`;
    const lines = [`📞 *${client.full_name} מתקשר/ת עכשיו* (${localPhone(from)})`];
    if (label) lines.push(`דרך: ${label}`);
    const needs = needsLine(client).replace(/^:\s*/, "");
    if (needs) lines.push(client.client_kind === "owner" ? `בעל/ת נכס: ${needs}` : `מחפש/ת: ${needs}`);
    if (last?.summary) {
      const when = new Date(last.created_at).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric" });
      lines.push(`בשיחה הקודמת (${when}): ${last.summary}`);
    }
    await notifyAgent(agent, lines.join("\n"), `${client.full_name} מתקשר/ת עכשיו`, null, {
      urlSuffix: link,
      cta: { label: "👤 כרטיס הלקוח" },
    });
    await supabase.from("whatsapp_conversations")
      .update({ last_client_id: client.id }).eq("agent_id", agent.id);
  } catch (err) {
    console.error("ringing notify failed", err);
  }
}

async function notifyMissed(call: { id: string; agent_id: string; from_number: string | null; client_id: string | null }) {
  try {
    const agent = await loadAgent(call.agent_id);
    if (!agent) return;
    const phone = localPhone(call.from_number || "");
    let who = phone || "מספר חסוי";
    let extra = "";
    let action: CallAction | null = phone ? { body: NOT_IN_LIST, buttons: ["כן, תוסיף"] } : null;
    if (call.client_id) {
      const { data: c } = await supabase.from("agent_clients")
        .select("full_name, client_kind, deal_type, cities, min_rooms, max_price").eq("id", call.client_id).maybeSingle();
      if (c) {
        who = `${c.full_name} (${phone})`;
        extra = "לקוח/ה מהקובץ" + needsLine(c);
        action = { body: `לחזור ל${c.full_name}? אקבע לך תזכורת.`, buttons: ["תזכורת לחזור"] };
        await supabase.from("whatsapp_conversations")
          .update({ last_client_id: call.client_id }).eq("agent_id", call.agent_id);
      }
    }
    const label = await lineLabelForCall(call.id);
    const text = `📞 *שיחה שלא נענתה* מ-${who}${label ? `\nדרך: ${label}` : ""}${extra ? "\n" + extra : ""}\nלחיוג חוזר: ${phone}`;
    await notifyAgent(agent, text, `שיחה שלא נענתה מ-${who}`, null, { action });
    await rememberForBot(call.agent_id, action ? `${text}\n\n${action.body}` : text);
    await supabase.from("agent_calls").update({ notified_at: new Date().toISOString() }).eq("id", call.id);
  } catch (err) {
    console.error("missed notify failed", err);
    await supabase.from("agent_calls").update({ error: String((err as Error)?.message || err).slice(0, 500) })
      .eq("id", call.id);
  }
}

/** הכינוי של המספר שדרכו הגיעה השיחה ("השלט באורנים 13") - כדי שהסוכן/ת
 *  יידע/תדע מאיזה ערוץ הגיעה הפנייה. ריק כשאין כינוי או כשהשיחה מסימולציה. */
async function lineLabelForCall(callId: string): Promise<string> {
  const { data: c } = await supabase.from("agent_calls").select("line_id").eq("id", callId).maybeSingle();
  if (!c?.line_id) return "";
  const { data: l } = await supabase.from("agent_phone_lines").select("label").eq("id", c.line_id).maybeSingle();
  return String(l?.label || "").trim();
}

const NOT_IN_LIST = "הלקוח לא ברשימת הלקוחות שלך, תרצה להוסיף אותו עכשיו?";

function needsLine(c: Record<string, any>): string {
  const parts: string[] = [];
  // בעל/ת נכס (client_kind owner) אינו/ה מחפש/ת - שדות החיפוש לא אומרים עליו/ה דבר
  if (c.client_kind === "owner") {
    if (c.deal_type === "rent") return ": משכיר/ה";
    if (c.deal_type === "sale") return ": מוכר/ת";
    return ": בעל/ת נכס";
  }
  if (c.deal_type) parts.push(c.deal_type === "rent" ? "שכירות" : "קנייה");
  if (Array.isArray(c.cities) && c.cities.length) parts.push(c.cities.join(", "));
  if (c.min_rooms) parts.push(`${c.min_rooms}+ חדרים`);
  if (c.max_price) parts.push(`עד ${Number(c.max_price).toLocaleString("he-IL")} ₪`);
  return parts.length ? `: ${parts.join(" · ")}` : "";
}

// ---------------------------------------------------------------------------
// ההקלטה: אחסון, תמלול, סיכום, התראה
// ---------------------------------------------------------------------------

async function onRecording(p: URLSearchParams, voicemail = false): Promise<Response> {
  if ((p.get("RecordingStatus") || "completed") !== "completed") return json({ ok: true, skipped: true });
  // עונים מיד: Twilio מנסה שוב אחרי 15 שניות, והעיבוד לוקח יותר.
  EdgeRuntime.waitUntil(processRecording({
    callSid: p.get("CallSid") || "",
    recordingSid: p.get("RecordingSid") || "",
    recordingUrl: p.get("RecordingUrl") || "",
    duration: Number(p.get("RecordingDuration") || 0) || null,
    voicemail,
  }));
  return json({ ok: true });
}

async function findCallForRecording(callSid: string) {
  const sel = "id, agent_id, from_number, client_id, recording_path, duration_sec";
  const { data } = await supabase.from("agent_calls").select(sel).eq("twilio_call_sid", callSid).maybeSingle();
  if (data) return data;
  // הקלטה של <Dial> עשויה לשאת את ה-SID של הרגל היוצאת. אז שואלים את Twilio
  // מי השיחה-האם שלה.
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Calls/${encodeURIComponent(callSid)}.json`,
    { headers: { Authorization: twilioAuth() } },
  );
  if (!res.ok) return null;
  const parent = (await res.json())?.parent_call_sid;
  if (!parent) return null;
  const { data: byParent } = await supabase.from("agent_calls").select(sel).eq("twilio_call_sid", parent).maybeSingle();
  return byParent;
}

async function processRecording(
  r: { callSid: string; recordingSid: string; recordingUrl: string; duration: number | null; voicemail?: boolean },
) {
  const call = await findCallForRecording(r.callSid);
  if (!call) {
    console.error("recording for unknown call", r.callSid, r.recordingSid);
    return;
  }
  if (call.recording_path) return; // משלוח חוזר של Twilio

  // ניתוק אחרי הצליל: אין הודעה. נמחקת מ-Twilio ולא מגיעה לסוכן/ת - ההתראה
  // על השיחה שלא נענתה כבר יצאה.
  if (r.voicemail && (r.duration ?? 0) < VOICEMAIL_MIN_SEC) {
    deleteTwilioRecording(r.recordingSid);
    return;
  }

  try {
    // הורדה מ-Twilio
    const audioRes = await fetch(`${r.recordingUrl}.mp3`, { headers: { Authorization: twilioAuth() } });
    if (!audioRes.ok) throw new Error(`recording download ${audioRes.status}`);
    const bytes = new Uint8Array(await audioRes.arrayBuffer());
    await analyzeCall(call, bytes, "audio/mpeg", r.duration, r.recordingSid, !!r.voicemail);

    // מחיקה מ-Twilio: העותק היחיד נשאר אצלנו, עם תאריך תפוגה אחד.
    deleteTwilioRecording(r.recordingSid);
    // המנטור עובר על השיחה - אחרי שהסוכן/ת כבר קיבל/ה את הסיכום. הודעה קולית היא חד-צדדית.
    if (!r.voicemail) await kickCallReview(call.id);
  } catch (err) {
    console.error("recording processing failed", err);
    await supabase.from("agent_calls").update({ error: String((err as Error)?.message || err).slice(0, 500) })
      .eq("id", call.id);
  }
}

function deleteTwilioRecording(recordingSid: string): void {
  fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Recordings/${encodeURIComponent(recordingSid)}.json`,
    { method: "DELETE", headers: { Authorization: twilioAuth() } },
  ).catch((e) => console.warn("twilio recording delete failed", e));
}

const AUDIO_EXT: Record<string, string> = {
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
  "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/webm": "webm", "audio/aac": "aac",
};

/**
 * הצינור המשותף לשיחה אמיתית ולסימולציה: אחסון, תמלול, סיכום, התראה.
 * זורקת בכשל - הקורא רושם את השגיאה בשורה.
 */
async function analyzeCall(
  call: { id: string; agent_id: string; from_number: string | null; client_id: string | null },
  bytes: Uint8Array<ArrayBuffer>,
  mime: string,
  duration: number | null,
  recordingSid: string | null,
  voicemail = false,
) {
  // 1. אלינו
  const ext = AUDIO_EXT[mime] || "mp3";
  const path = `${call.agent_id}/${call.id}.${ext}`;
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, bytes, {
    contentType: mime,
    upsert: true,
  });
  if (upErr) throw new Error(`upload: ${upErr.message}`);
  await supabase.from("agent_calls").update({
    recording_sid: recordingSid,
    recording_path: path,
    recording_duration: duration,
  }).eq("id", call.id);

  // 2. תמלול
  const places = await agentPlaces(supabase, call.agent_id);
  const hint = places ? `${WHISPER_DOMAIN} מקומות: ${places}.` : WHISPER_DOMAIN;
  const transcript = bytes.byteLength <= WHISPER_MAX_BYTES ? await transcribe(OPENAI_KEY, bytes, mime, ext, hint) : null;

  // 3. סיכום
  const client = call.client_id
    ? (await supabase.from("agent_clients").select("full_name, client_kind, deal_type, cities, min_rooms, max_price")
      .eq("id", call.client_id).maybeSingle()).data
    : null;
  const summary = transcript ? await summarize(transcript, client?.full_name ?? null, places) : null;

  await supabase.from("agent_calls").update({
    transcript,
    summary: summary?.summary ?? null,
    extracted: summary ?? null,
    processed_at: new Date().toISOString(),
    error: transcript ? null : (OPENAI_KEY ? "transcription_failed" : "transcription_not_configured"),
  }).eq("id", call.id);

  // 4. לסוכן/ת
  const agent = await loadAgent(call.agent_id);
  if (!agent) return;
  const phone = localPhone(call.from_number || "");
  const who = client?.full_name ? `${client.full_name} (${phone})` : (summary?.caller_name
    ? `${summary.caller_name}${phone ? ` (${phone})` : ""}`
    : phone || "מספר חסוי");
  const mins = duration ? `${Math.max(1, Math.round(duration / 60))} דק׳` : "";
  const hasNeeds = !!summary?.needs && Object.keys(summary.needs).length > 0;

  // הודעה קולית: אותו סיכום ואותם כפתורים, בכותרת אחרת - הסוכן/ת לא דיבר/ה
  // עם אף אחד, ו"סיכום שיחה" היה מטעה.
  const secs = duration ? `${Math.round(duration)} שנ׳` : "";
  const lines = [voicemail
    ? `🎙️ *הודעה קולית* מ-${who}${secs ? ` · ${secs}` : ""}`
    : `📞 *סיכום שיחה* עם ${who}${mins ? ` · ${mins}` : ""}`];
  const viaLabel = await lineLabelForCall(call.id);
  if (viaLabel) lines.push(`דרך: ${viaLabel}`);
  if (summary?.summary) lines.push("", summary.summary);
  else lines.push("", transcript ? "לא הצלחתי לסכם את השיחה." : "לא הצלחתי לתמלל את השיחה.");
  const ownerCall = summary?.needs?.client_kind === "owner";
  if (summary?.needs_text) lines.push("", `${ownerCall ? "*הנכס:*" : "*מחפש/ת:*"} ${summary.needs_text}`);
  if (summary?.next_step) lines.push(`*להמשך:* ${summary.next_step}`);
  // הודעה קולית היא מטבעה חד-צדדית - "נקטעה" שם אינו אומר כלום
  if (!voicemail && summary?.call_status === "cut_off") lines.push("", "⚠️ *השיחה לא הסתיימה* - כדאי לחזור.");
  // השאלות והכפתורים - הודעה נפרדת אחרי ההקלטה, כדי שיהיו הדבר האחרון במסך
  const asks: string[] = [];
  const buttons: string[] = [];
  if (!client) {
    if (phone) {
      asks.push(NOT_IN_LIST + (ownerCall ? " הוא/היא ייכנס/תיכנס כבעל/ת נכס, בלי התאמות."
        : hasNeeds ? " הדרישות מהשיחה ייכנסו לכרטיס." : ""));
      buttons.push("כן, תוסיף");
    }
  } else {
    if (hasNeeds) {
      asks.push(ownerCall && client.client_kind !== "owner"
        ? `לסמן את ${client.full_name} כבעל/ת נכס? הוא/היא יצא/תצא מההתאמות.`
        : `לעדכן את הכרטיס של ${client.full_name} בדרישות מהשיחה?`);
      buttons.push("כן, תעדכן");
    }
    await supabase.from("whatsapp_conversations")
      .update({ last_client_id: call.client_id }).eq("agent_id", call.agent_id);
  }
  const tasks = summary?.tasks || [];
  if (tasks.length) {
    asks.push("", "*משימות מהשיחה - אשמח לעזור:*", ...tasks.map((t) => `• ${t.text}`));
    for (const t of tasks) {
      const b = TASK_BUTTON[t.kind];
      if (b && !buttons.includes(b)) buttons.push(b);
    }
  }
  lines.push("", "התמלול וההקלטה בכרטיס 👇");

  let audioUrl: string | null = null;
  if (bytes.byteLength <= WA_AUDIO_MAX_BYTES) {
    const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
    audioUrl = signed?.signedUrl ?? null;
  }
  const text = lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
  const action = asks.length ? { body: asks.join("\n").trim(), buttons } : null;
  await notifyAgent(agent, text, `${voicemail ? "הודעה קולית מ" : "סיכום שיחה עם "}${who}: ${summary?.summary || ""}`, audioUrl, {
    action,
    urlSuffix: `/crm?goto=accClients${call.client_id ? `&client=${call.client_id}` : ""}`,
    cta: { label: call.client_id ? "👤 כרטיס הלקוח" : "📞 ללקוחות ולשיחות" },
  });
  await rememberForBot(call.agent_id, action ? `${text}\n\n${action.body}` : text);
  await supabase.from("agent_calls").update({ notified_at: new Date().toISOString() }).eq("id", call.id);
}

/** הדרישות בשדות של agent_clients - רק מה שנאמר. ‏מפתח חסר = לא עלה.
 *  ‏client_kind owner = המתקשר/ת מוכר/ת או משכיר/ה נכס. בלעדיו, "כן, תוסיף"
 *  יצר כרטיס קונה בלי דרישות - שמתאים לכל נכס במאגר. */
export type CallNeeds = {
  client_kind?: "owner";
  deal_type?: "sale" | "rent";
  cities?: string[];
  min_rooms?: number;
  min_price?: number;
  max_price?: number;
};

type CallTask = { kind: "meeting" | "send_material" | "call_back" | "other"; text: string };

/** ‏facts - תגיות קצרות למה שזוהה בשיחה ("קנייה", "עפולה", "4 חדרים"), שהכרטיס
 *  ב-CRM מציג כצ'יפים. ‏call_status - האם השיחה הגיעה לסיום, או נקטעה באמצע
 *  (ניתוק, "אחזור אליך עוד רגע" ולא חזר) - ואז "כדאי לחזור". שניהם יושבים
 *  ב-agent_calls.extracted, כמו שאר השדות. docs/call-tracking.md */
export type CallStatus = "completed" | "cut_off";

type CallSummary = {
  summary: string;
  caller_name: string | null;
  needs_text: string | null;
  next_step: string | null;
  needs: CallNeeds;
  tasks: CallTask[];
  facts: string[];
  call_status: CallStatus;
};

/** כפתור לכל סוג משימה. הכותרת היא מה שגבריאלה מקבלת כשלוחצים, ולכן היא
 *  ההוראה עצמה (ראו "יומן שיחות" ב-SYSTEM_STATIC של agent.ts). ‏other בלי
 *  כפתור - היא מוצגת ברשימה, והסוכן/ת כותב/ת מה לעשות. */
const TASK_BUTTON: Record<CallTask["kind"], string | null> = {
  meeting: "קבע פגישה",
  send_material: "שלח חומר ללקוח",
  call_back: "תזכורת לחזור",
  other: null,
};

function cleanTasks(raw: unknown): CallTask[] {
  if (!Array.isArray(raw)) return [];
  const kinds = new Set(["meeting", "send_material", "call_back", "other"]);
  return raw
    .filter((t) => t && typeof t === "object" && kinds.has((t as any).kind) && String((t as any).text || "").trim())
    .map((t) => ({ kind: (t as any).kind, text: noLongDash(String((t as any).text).trim()).slice(0, 200) }))
    .slice(0, 4) as CallTask[];
}

/** עד שש תגיות, קצרות, בלי כפילויות - תגית ארוכה היא משפט ולא צ'יפ */
export function cleanFacts(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const f of raw) {
    const t = noLongDash(String(f ?? "").trim()).replace(/\s+/g, " ");
    if (!t || t.length > 30 || out.includes(t)) continue;
    out.push(t);
    if (out.length === 6) break;
  }
  return out;
}

function cleanNeeds(raw: unknown): CallNeeds {
  const n = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: CallNeeds = {};
  if (n.deal_type === "sale" || n.deal_type === "rent") out.deal_type = n.deal_type;
  // בעל/ת נכס: רק הצד וסוג העסקה. ערים, חדרים ומחיר שנאמרו הם של הנכס שלו/ה
  // ולא דרישות - הם יושבים ב-needs_text, ולא ייכנסו לשדות החיפוש של הכרטיס.
  if (n.client_kind === "owner") {
    out.client_kind = "owner";
    return out;
  }
  if (Array.isArray(n.cities)) {
    const cities = n.cities.map((c) => String(c ?? "").trim()).filter(Boolean).slice(0, 6);
    if (cities.length) out.cities = cities;
  }
  const num = (v: unknown, min: number, max: number) => {
    const x = Number(v);
    return Number.isFinite(x) && x >= min && x <= max ? x : undefined;
  };
  const rooms = num(n.min_rooms, 1, 12);
  if (rooms !== undefined) out.min_rooms = Math.round(rooms * 2) / 2;
  const lo = num(n.min_price, 500, 100_000_000);
  const hi = num(n.max_price, 500, 100_000_000);
  if (lo !== undefined) out.min_price = Math.round(lo);
  if (hi !== undefined) out.max_price = Math.round(hi);
  if (out.min_price !== undefined && out.max_price !== undefined && out.min_price > out.max_price) {
    delete out.min_price;
  }
  return out;
}

const SUMMARY_PROMPT = [
  "את/ה מסכם/ת שיחת טלפון בין מתווך/ת נדל\"ן ללקוח/ה, מתוך תמלול אוטומטי בעברית.",
  "התמלול עשוי להכיל שגיאות. אל תמציא/י פרטים שלא נאמרו.",
  "החזר/י JSON בלבד, בלי טקסט נוסף, בשדות:",
  "summary - שניים עד ארבעה משפטים קצרים: מה הלקוח/ה רצה ומה סוכם.",
  "caller_name - שם הלקוח/ה אם נאמר בשיחה, אחרת null.",
  "needs_text - מה הלקוח/ה מחפש/ת בשורה אחת (קנייה או שכירות, עיר, חדרים, תקציב, מועד כניסה), או null אם לא עלה.",
  "  לקוח/ה שמוכר/ת או משכיר/ה נכס - כאן תיאור הנכס שלו/ה בשורה אחת (סוג, חדרים, כתובת, מחיר מבוקש).",
  "next_step - הצעד הבא שסוכם או שכדאי לעשות, במשפט אחד, או null.",
  "needs - אובייקט עם מה שהלקוח/ה מחפש/ת, **רק שדות שנאמרו במפורש** (שדה שלא נאמר - לא לכלול):",
  "  deal_type: \"sale\" (קנייה) או \"rent\" (שכירות); cities: מערך שמות ערים בעברית -",
  "  ערים בלבד, לא שכונות ולא רחובות (שכונה או רחוב שנאמרו נכנסים ל-needs_text);",
  "  min_rooms: מספר החדרים המינימלי (\"4 חדרים\" = 4); min_price / max_price: בשקלים",
  "  (\"עד 2 מליון\" = max_price 2000000; בשכירות - מחיר חודשי). אם לא עלה כלום - {}.",
  "  client_kind: \"owner\" אם הלקוח/ה מוכר/ת או משכיר/ה נכס ואינו/ה מחפש/ת - ואז deal_type",
  "  \"sale\" למוכר/ת ו-\"rent\" למשכיר/ה, ושאר השדות null. מי שמוכר/ת וגם מחפש/ת לקנות - null,",
  "  והדרישות של הקנייה כרגיל.",
  "tasks - משימות לסוכן/ת שעלו בשיחה: מה שהסוכן/ת הבטיח/ה (\"אשלח לך\", \"נקבע סיור\", \"אחזור אלייך\")",
  "  או מה שהלקוח/ה ביקש/ה. kind: meeting = לקבוע פגישה, סיור או צפייה בנכס; send_material = לשלוח",
  "  נכסים, פרטים, תמונות או מסמכים; call_back = לחזור ללקוח/ה; other = כל משימה אחרת. text - משפט",
  "  קצר בעברית, עם שם הלקוח/ה ומועד אם נאמר (\"לקבוע עם אריאל סיור ביום ג׳\"). אין משימות - [].",
  "facts - עד שש תגיות קצרות (מילה עד ארבע מילים) למה שנאמר במפורש: סוג העסקה, עיר או שכונה,",
  "  חדרים, תקציב, מועד כניסה, דרישה בולטת. למשל [\"קנייה\", \"עפולה\", \"4 חדרים\", \"1.1-1.5 מיליון ₪\"].",
  "  בלי משפטים ובלי מה שלא נאמר. לא עלה כלום - [].",
  "call_status - \"completed\" אם השיחה הגיעה לסיום טבעי (נפרדו, סוכם משהו או שהלקוח/ה סיים/ה),",
  "  \"cut_off\" אם היא נקטעה באמצע: ניתוק, משפט שנחתך, \"אחזור אליך עוד רגע\", או שיחה שנגמרה",
  "  לפני שהלקוח/ה אמר/ה מה רצה. בספק - completed.",
  "כתוב/כתבי בעברית, עם מקף רגיל (-) ולא מקף ארוך.",
  // ‏structured outputs: מירכאה רגילה בתוך ערך סוגרת את המחרוזת, וכך יצא
  // "4,500 ש" בשיחה של 4.10.2026. סכום נכתב עם ₪, וראשי תיבות עם ״ העברי.
  "סכומים - במספר ואחריו ₪ (\"4,500 ₪\"), לא ש\"ח. אל תשתמש/י במירכאות רגילות בתוך הטקסט;",
  "ראשי תיבות נכתבים עם ״ (גרשיים עבריים), למשל ממ״ד.",
].join("\n");

/** ‏structured outputs: בשיחה האמיתית הראשונה (4.10.2026) המודל הוסיף טקסט
 *  אחרי ה-JSON, ו-JSON.parse נפל - הסוכן קיבל "לא הצלחתי לסכם" על שיחה תקינה.
 *  כמו ב-generateMarketingCopy (‏#529): הסכימה מחייבת JSON תקין, וכל שדה
 *  נוכח - null כשלא נאמר, ו-cleanNeeds מסנן אותו. */
const NULLABLE_STR = { anyOf: [{ type: "string" }, { type: "null" }] };
const NULLABLE_NUM = { anyOf: [{ type: "number" }, { type: "null" }] };
const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    caller_name: NULLABLE_STR,
    needs_text: NULLABLE_STR,
    next_step: NULLABLE_STR,
    needs: {
      type: "object",
      properties: {
        client_kind: { anyOf: [{ type: "string", enum: ["owner"] }, { type: "null" }] },
        deal_type: { anyOf: [{ type: "string", enum: ["sale", "rent"] }, { type: "null" }] },
        cities: { anyOf: [{ type: "array", items: { type: "string" } }, { type: "null" }] },
        min_rooms: NULLABLE_NUM,
        min_price: NULLABLE_NUM,
        max_price: NULLABLE_NUM,
      },
      required: ["client_kind", "deal_type", "cities", "min_rooms", "min_price", "max_price"],
      additionalProperties: false,
    },
    facts: { type: "array", items: { type: "string" } },
    call_status: { type: "string", enum: ["completed", "cut_off"] },
    tasks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["meeting", "send_material", "call_back", "other"] },
          text: { type: "string" },
        },
        required: ["kind", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["summary", "caller_name", "needs_text", "next_step", "needs", "tasks", "facts", "call_status"],
  additionalProperties: false,
};

/** האובייקט המאוזן הראשון בטקסט - גיבוי למקרה שהתשובה לא הגיעה דרך הסכימה.
 *  ‏regex חמדני (`\{[\s\S]*\}`) תופס גם טקסט שבא אחרי ה-JSON ומכיל "}". */
function firstJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

async function summarize(transcript: string, knownName: string | null, places = ""): Promise<CallSummary | null> {
  if (!ANTHROPIC_KEY) return null;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: CLAUDE_MODEL,
        // ‏8000: max_tokens כולל גם את החשיבה הנסתרת של המודל, ובתקרה נמוכה
        // התשובה חוזרת ריקה (ראו generateMarketingCopy, 1.10.2026).
        max_tokens: 8000,
        system: SUMMARY_PROMPT,
        output_config: { format: { type: "json_schema", schema: SUMMARY_SCHEMA } },
        messages: [{
          role: "user",
          content: (knownName ? `הלקוח/ה המוכר/ת: ${knownName}\n\n` : "") +
            // התמלול משבש שמות מקומות ("ברוב הישראל" במקום "רובע יזרעאל")
            (places
              ? `המקומות שהסוכן/ת עובד/ת בהם: ${places}. אם מילה בתמלול נשמעת כמו אחד מהם, ` +
                `כנראה שזה הוא; מקום שאינו דומה לאף אחד - לא לנחש.\n\n`
              : "") +
            `תמלול השיחה:\n${transcript.slice(0, 60000)}`,
        }],
      }),
    });
    if (!res.ok) {
      console.error("claude failed", res.status, (await res.text()).slice(0, 300));
      return null;
    }
    const data = await res.json();
    logAiUsage(anthropicRow("call_summary", data?.model || CLAUDE_MODEL, data?.usage));
    // deno-lint-ignore no-explicit-any
    const text = (data?.content ?? []).filter((b: any) => b?.type === "text").map((b: any) => b.text).join("")
      .trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    const obj = firstJsonObject(text);
    if (!obj) {
      console.error("summary: no JSON in response", data?.stop_reason, text.slice(0, 200));
      return null;
    }
    const parsed = JSON.parse(obj);
    const clean = (v: unknown) => (typeof v === "string" && v.trim() ? noLongDash(v.trim()) : null);
    const summary = clean(parsed?.summary);
    if (!summary) return null;
    return {
      summary,
      caller_name: clean(parsed?.caller_name),
      needs_text: clean(parsed?.needs_text),
      next_step: clean(parsed?.next_step),
      needs: cleanNeeds(parsed?.needs),
      tasks: cleanTasks(parsed?.tasks),
      facts: cleanFacts(parsed?.facts),
      call_status: parsed?.call_status === "cut_off" ? "cut_off" : "completed",
    };
  } catch (err) {
    console.error("summary failed", err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// מחיקה אחרי 90 יום
// ---------------------------------------------------------------------------

async function cleanup(sb: SupabaseClient): Promise<Response> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await sb
    .from("agent_calls")
    .select("id, recording_path")
    .not("recording_path", "is", null)
    .lt("created_at", cutoff)
    .limit(500);
  if (error) return json({ error: error.message }, 500);
  const rows = data || [];
  if (!rows.length) return json({ removed: 0 });

  const { error: rmErr } = await sb.storage.from(BUCKET).remove(rows.map((r) => r.recording_path as string));
  if (rmErr) return json({ error: rmErr.message }, 500);
  const { error: upErr } = await sb.from("agent_calls")
    .update({ recording_path: null })
    .in("id", rows.map((r) => r.id));
  if (upErr) return json({ error: upErr.message }, 500);
  return json({ removed: rows.length });
}

// ---------------------------------------------------------------------------
// סימולציה - כל הצינור על הקלטה שמעלים, בלי Twilio
//
// מנהל/ת הפלטפורמה בלבד, מה-CRM. נועדה לבדוק את התמלול, הסיכום וההודעה
// בוואטסאפ עוד לפני שיש מספר, ולהפריד אחר כך בין תקלה אצלנו לתקלה בטלפוניה.
// השורה נרשמת ב-agent_calls של מי שהעלה/תה, עם `twilio_call_sid` שמתחיל
// ב-SIM-, ונמחקת אחרי 90 יום כמו כל שיחה.
// ---------------------------------------------------------------------------

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SIM_MAX_BYTES = 25 * 1024 * 1024;

function corsJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

/**
 * מחיקת שיחות - ההקלטה מהדלי והשורה מ-agent_calls. מהכפתור ב-CRM (‏JWT), או
 * בקריאה פנימית (‏service_role / סוד ה-cron) לניקוי חד-פעמי, כמו שיחות
 * הניסיון של הפיילוט. ההקלטה נמחקת דרך ה-Storage API ולא ב-SQL, כי מחיקת
 * שורה מ-storage.objects משאירה את הקובץ יתום.
 *
 * ‏**מ-CRM - רק מנהל/ת המשרד** (החלטה של תומר, 20.10.2026; docs/call-tracking.md):
 * ‏role = 'manager', ורק שיחות של סוכני אותו משרד. סוכן/ת מקבל/ת 403
 * ‏not_manager - הכפתור מוסתר בדפדפן, וזו הבדיקה שבאמת חוסמת. סוכן/ת שהשיחה
 * שלו/ה נמחקה בידי מנהל/ת אחר/ת מקבל/ת התראה (call_deleted_by_manager).
 */
/** "ניתוח חוזר" / "ניתוח המנטור" מה-CRM: הסוכן/ת של השיחה או מנהל/ת המשרד שלו/ה. רק לשיחה שאין לה
 *  ניתוח, או שהניתוח שלה נכשל - כדי שלחיצה חוזרת לא תשלם שוב על אותה שיחה. */
async function reviewCallTask(req: Request): Promise<Response> {
  const body = await req.json().catch(() => ({}));
  const id = String(body?.call_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return corsJson({ error: "no_id" }, 400);
  // מהצינור עצמו (kickCallReview): הניתוח רץ ברקע של הקריאה הזו, עם זמן ריצה משלה
  if (authorizeInternalCaller(req).ok) {
    EdgeRuntime.waitUntil(reviewAgentCall(supabase, id));
    return corsJson({ ok: true, started: true }, 202);
  }
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const { data: userData } = token ? await supabase.auth.getUser(token) : { data: null };
  const uid = userData?.user?.id;
  if (!uid) return corsJson({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(token);
  if (mfa) return corsJson({ error: mfa.error }, mfa.status);
  const { data: me } = await supabase.from("agency_members")
    .select("id, role, agency_id").eq("user_id", uid).eq("active", true).maybeSingle();
  if (!me) return corsJson({ error: "forbidden" }, 403);
  const { data: call } = await supabase.from("agent_calls")
    .select("id, agent_id, transcript, reviewed_at, review_error").eq("id", id).maybeSingle();
  if (!call) return corsJson({ error: "not_found" }, 404);
  if (call.agent_id !== me.id) {
    const { data: owner } = me.role === "manager" && me.agency_id
      ? await supabase.from("agency_members").select("id").eq("id", call.agent_id).eq("agency_id", me.agency_id).maybeSingle()
      : { data: null };
    if (!owner) return corsJson({ error: "forbidden" }, 403);
  }
  if (call.reviewed_at && !call.review_error) return corsJson({ error: "already_reviewed" }, 409);
  const res = await reviewAgentCall(supabase, id);
  if (res.ok) return corsJson({ ok: true, review: res.review });
  return corsJson({ error: res.busy ? "review_busy" : "review_failed", message: res.error }, res.busy ? 409 : 502);
}

/** הניתוח האוטומטי כקריאה נפרדת לפונקציה: הסיכום, ההורדה והתמלול כבר אכלו מזמן הריצה של
 *  הקריאה הנוכחית, וניתוח של שיחה ארוכה היה נקטע בשקט. מחכים רק ל-202. */
async function kickCallReview(callId: string): Promise<void> {
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/twilio-voice?task=review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceRoleKey}` },
      body: JSON.stringify({ call_id: callId }),
    });
    if (!res.ok) console.error("call review kick failed", res.status);
  } catch (err) {
    console.error("call review kick threw", err);
  }
}

async function deleteCalls(req: Request): Promise<Response> {
  const body = await req.json().catch(() => ({}));
  const ids = (Array.isArray(body?.call_ids) ? body.call_ids : [])
    .map((x: unknown) => String(x)).filter((x: string) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
  if (!ids.length) return corsJson({ error: "no_ids" }, 400);

  const q = supabase.from("agent_calls").select("id, recording_path, agent_id, from_number, created_at").in("id", ids);
  let manager: { id: string; agency_id: string } | null = null;
  if (!authorizeInternalCaller(req).ok) {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    const { data: userData } = token ? await supabase.auth.getUser(token) : { data: null };
    const uid = userData?.user?.id;
    if (!uid) return corsJson({ error: "unauthorized" }, 401);
    const mfa = await mfaGate(token);
    if (mfa) return corsJson({ error: mfa.error }, mfa.status);
    const { data: me } = await supabase.from("agency_members")
      .select("id, role, agency_id").eq("user_id", uid).eq("active", true).maybeSingle();
    if (!me) return corsJson({ error: "forbidden" }, 403);
    if (me.role !== "manager" || !me.agency_id) return corsJson({ error: "not_manager" }, 403);
    manager = { id: me.id, agency_id: me.agency_id };
  }
  const { data: all, error } = await q;
  if (error) return corsJson({ error: error.message }, 500);
  let rows = all || [];
  if (manager) {
    // רק שיחות של סוכני המשרד שלי
    const agentIds = [...new Set(rows.map((r) => r.agent_id).filter(Boolean))];
    const { data: members } = agentIds.length
      ? await supabase.from("agency_members").select("id").in("id", agentIds).eq("agency_id", manager.agency_id)
      : { data: [] };
    const mine = new Set((members || []).map((m) => m.id));
    rows = rows.filter((r) => mine.has(r.agent_id));
  }
  const paths = (rows || []).map((r) => r.recording_path).filter(Boolean) as string[];
  if (paths.length) {
    const { error: rmErr } = await supabase.storage.from(BUCKET).remove(paths);
    if (rmErr) return corsJson({ error: rmErr.message }, 500);
  }
  const found = (rows || []).map((r) => r.id);
  if (found.length) {
    const { error: delErr } = await supabase.from("agent_calls").delete().in("id", found);
    if (delErr) return corsJson({ error: delErr.message }, 500);
  }
  // הסוכן/ת שהשיחה שלו/ה נמחקה יודע/ת על זה. בלי מזהה פריט - השיחה כבר איננה
  if (manager) {
    const notes = rows.filter((r) => r.agent_id && r.agent_id !== manager!.id).map((r) => {
      const when = new Date(r.created_at).toLocaleString("he-IL",
        { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
      const from = String(r.from_number || "").replace(/^\+972/, "0") || "מספר חסוי";
      return {
        agent_id: r.agent_id, type: "call_deleted_by_manager",
        title: "מנהל/ת המשרד מחק/ה שיחה",
        body: `השיחה מ-${from} (${when}) נמחקה מהמספר שלך, יחד עם ההקלטה והתמלול.`,
      };
    });
    if (notes.length) {
      const { error: nErr } = await supabase.from("notifications").insert(notes);
      if (nErr) console.error("call delete notify:", nErr.message);
    }
  }
  return corsJson({ deleted: found.length, recordings: paths.length });
}

// ---------------------------------------------------------------------------
// מספרי מעקב: הזמנה מהארנק, ביטול וחידוש
//
// הסדר בהזמנה הוא החלק החשוב: קודם מוצאים מספר פנוי (בלי לחייב), אחר כך
// order_phone_line מנכה ופותחת שורה pending, ורק אז קונים ב-Twilio. קנייה
// שנכשלה - phone_line_order_failed מחזירה את הכסף. ההפך (לקנות ואז לחייב)
// היה משאיר אצלנו מספרים קנויים של מי שאין לו/ה יתרה.
// ---------------------------------------------------------------------------

const TW_API = () => `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}`;
const LINE_SOURCES = new Set(["sign", "yad2", "facebook", "instagram", "google", "website", "newspaper", "flyer", "other"]);
// קידומות קוויות שאפשר להזמין. נייד בכוונה לא: ללקוחות שרואים מספר נייד יש
// נטייה לשלוח וואטסאפ, וההודעה לא מגיעה לאף אחד (docs/call-tracking.md).
const LINE_AREAS = new Set(["2", "3", "4", "8", "9", "72", "73", "74", "76", "77"]);

/** מספר ישראלי (ניתוב או מספר קיים) - אותו כלל של phone_line_set_details במסד.
 *  ניתוב לחו"ל היה עולה לנו כסף בלי תקרה. */
function ilPhone(raw: unknown): string | null | false {
  const v = String(raw ?? "").replace(/[^0-9+]/g, "");
  if (!v) return null;
  return /^(\+?972[1-9]\d{7,8}|0[1-9]\d{7,8})$/.test(v) ? v : false;
}

async function agentFromJwt(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data: userData } = await supabase.auth.getUser(token);
  const uid = userData?.user?.id;
  if (!uid) return null;
  const mfa = await mfaGate(token);
  if (mfa) return mfa;
  const { data: me } = await supabase.from("agency_members")
    .select("id, credit_balance").eq("user_id", uid).eq("active", true).maybeSingle();
  return me;
}

async function findAvailableNumber(area: string): Promise<string | null> {
  const res = await fetch(`${TW_API()}/AvailablePhoneNumbers/IL/Local.json?VoiceEnabled=true&PageSize=50`, {
    headers: { Authorization: twilioAuth() },
  });
  if (!res.ok) {
    console.error("twilio available numbers failed", res.status, (await res.text()).slice(0, 300));
    return null;
  }
  const list = ((await res.json())?.available_phone_numbers || []) as Array<{ phone_number: string }>;
  const hit = list.find((n) => n.phone_number.startsWith(`+972${area}`));
  return hit?.phone_number ?? null;
}

async function linesAgentTask(req: Request, task: string): Promise<Response> {
  const me = await agentFromJwt(req);
  if (!me) return corsJson({ error: "unauthorized" }, 401);
  if ("error" in me) return corsJson({ error: me.error }, me.status);
  if (!TWILIO_SID || !TWILIO_TOKEN) return corsJson({ error: "not_configured" }, 503);
  const body = await req.json().catch(() => ({}));

  if (task === "lines-available") {
    const area = String(body?.area || "4");
    if (!LINE_AREAS.has(area)) return corsJson({ error: "bad_area" }, 400);
    // המסלול לפני Twilio: מי שאינו/ה רשאי/ת להזמין לא מחפש/ת מספר בכלל
    const { data: quota } = await supabase.rpc("phone_line_quota", { p_agent_id: me.id });
    if (quota && !quota.can_order) {
      return corsJson({ error: "tier_required", required_tier: "premium", quota }, 403);
    }
    const number = await findAvailableNumber(area);
    return corsJson({
      number,
      price: Number(quota?.next_price ?? 89),
      monthly_price: Number(quota?.price ?? 89),
      included: Number(quota?.next_price) === 0,
      balance: Number(me.credit_balance || 0),
    });
  }

  if (task === "lines-release") {
    const { data: line } = await supabase.from("agent_phone_lines")
      .select("id, twilio_sid, status, twilio_number").eq("id", String(body?.line_id || "")).eq("agent_id", me.id).maybeSingle();
    if (!line || line.status === "released") return corsJson({ error: "not_found" }, 404);
    // מספר בלי twilio_sid ניתן בידי הפלטפורמה (כמו מספר הפיילוט) - לא משתחרר מכאן
    if (!line.twilio_sid) return corsJson({ error: "managed_by_platform" }, 409);
    const del = await fetch(`${TW_API()}/IncomingPhoneNumbers/${line.twilio_sid}.json`, {
      method: "DELETE",
      headers: { Authorization: twilioAuth() },
    });
    if (!del.ok && del.status !== 404) {
      return corsJson({ error: "twilio_release_failed", status: del.status }, 502);
    }
    // הסיומת מפנה את ה-unique: Twilio עשויה למכור את המספר שוב, גם לסוכן/ת אחר/ת אצלנו
    await supabase.from("agent_phone_lines").update({
      status: "released",
      active: false,
      released_at: new Date().toISOString(),
      twilio_number: `${line.twilio_number}#released-${line.id.slice(0, 8)}`,
    }).eq("id", line.id);
    return corsJson({ released: true });
  }

  // lines-order
  const area = String(body?.area || "4");
  const source = body?.source_type ? String(body.source_type) : null;
  const label = String(body?.label || "").trim().slice(0, 80);
  const propertyId = body?.property_id ? String(body.property_id) : null;
  if (!LINE_AREAS.has(area)) return corsJson({ error: "bad_area" }, 400);
  if (source && !LINE_SOURCES.has(source)) return corsJson({ error: "bad_source" }, 400);
  if (!label) return corsJson({ error: "label_required" }, 400);
  const forwardTo = ilPhone(body?.forward_to);
  const externalNumber = ilPhone(body?.external_number);
  if (forwardTo === false) return corsJson({ error: "bad_forward_to" }, 400);
  if (externalNumber === false) return corsJson({ error: "bad_external_number" }, 400);
  if (propertyId) {
    const { data: prop } = await supabase.from("properties")
      .select("id").eq("id", propertyId).eq("agent_id", me.id).maybeSingle();
    if (!prop) return corsJson({ error: "property_not_yours" }, 403);
  }

  const number = await findAvailableNumber(area);
  if (!number) return corsJson({ error: "no_number_available" }, 409);

  const { data: order, error: orderErr } = await supabase.rpc("order_phone_line", {
    p_agent_id: me.id, p_number: number, p_label: label, p_source: source, p_property_id: propertyId,
  });
  if (orderErr) return corsJson({ error: orderErr.message }, 500);
  if (order?.error) {
    const status = order.error === "insufficient_balance" ? 402 : order.error === "tier_required" ? 403 : 400;
    return corsJson(order, status);
  }

  const form = new URLSearchParams({
    PhoneNumber: number,
    FriendlyName: `${label} (${me.id.slice(0, 8)})`.slice(0, 64),
    VoiceUrl: `${PUBLIC_BASE}?event=incoming`,
    VoiceMethod: "POST",
  });
  const buy = await fetch(`${TW_API()}/IncomingPhoneNumbers.json`, {
    method: "POST",
    headers: { Authorization: twilioAuth(), "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!buy.ok) {
    const detail = (await buy.text()).slice(0, 300);
    console.error("twilio buy failed", buy.status, detail);
    await supabase.rpc("phone_line_order_failed", { p_line_id: order.line_id });
    return corsJson({ error: "purchase_failed", detail, refunded: true }, 502);
  }
  const bought = await buy.json();
  await supabase.from("agent_phone_lines").update({
    twilio_sid: bought?.sid ?? null,
    status: "active",
    active: true,
    forward_to: forwardTo,
    external_number: externalNumber,
  }).eq("id", order.line_id);
  return corsJson({
    success: true, line_id: order.line_id, number, balance: order.balance,
    price: order.price_charged, included: !!order.included,
  });
}

/** התראות הסבב היומי (phone_line_tier_sweep). מ-9.11.2026 המספר אינו כלול
 *  באף מסלול ואין תקרה למסלול, ולכן הסבב מחזיר מערכים ריקים והנוסחים כאן
 *  אינם יוצאים; הם נשארים כדי שחתימת התשובה לא תשתנה (docs/call-tracking.md). */
function tierSweepNotes(sweep: Record<string, any> | null) {
  const ils = (d: string) => new Date(d).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" });
  const name = (r: Record<string, any>) => `${localPhone(r.number)}${r.label ? ` (${r.label})` : ""}`;
  const rows = (k: string) => (sweep?.[k] || []) as Array<Record<string, any>>;
  return [
    ...rows("warn").map((r) => ({
      agent_id: r.agent_id,
      type: "system",
      title: "מסלול Elite מסתיים בקרוב - מה קורה למספרים הווירטואליים",
      body: `המסלול מסתיים ב-${ils(r.ends_at)}. אם לא יחודש, יישאר לך מספר וירטואלי אחד לבחירתך ` +
        "ב-89 ₪ לחודש, והשאר ישוחררו 7 ימים אחרי הירידה. חידוש המנוי שומר את כל המספרים.",
    })),
    ...rows("included").map((r) => ({
      agent_id: r.agent_id,
      type: "system",
      title: "המספר הווירטואלי שלך כלול עכשיו ב-Elite",
      body: `המספר ${name(r)} מתחדש מעכשיו בלי חיוב, כל עוד המסלול Elite.`,
    })),
    ...rows("choose").map((r) => ({
      agent_id: r.agent_id,
      type: "system",
      title: "בחרו איזה מספר וירטואלי נשאר",
      body: `המסלול כבר אינו Elite, ובו אפשר להחזיק מספר וירטואלי אחד. יש לך ${r.count} מספרים: ` +
        `עד ${ils(r.deadline)} בחרו ב-CRM איזה נשאר (89 ₪ לחודש), או שדרגו חזרה ל-Elite. ` +
        "בלי בחירה יישאר המספר שקיבל הכי הרבה שיחות.",
    })),
    ...rows("converted").map((r) => ({
      agent_id: r.agent_id,
      type: "system",
      title: "המספר הווירטואלי עובר לתשלום",
      body: `המספר ${name(r)} נשאר שלך, ב-${r.price} ₪ לחודש מהארנק החל מ-${ils(r.paid_until)}.`,
    })),
    ...rows("released").map((r) => ({
      agent_id: r.agent_id,
      type: "system",
      title: "המספר שוחרר",
      body: `המספר ${name(r)} שוחרר עם הירידה מ-Elite. השיחות וההקלטות שלו נשארות ביומן.`,
    })),
  ];
}

async function renewLines(): Promise<Response> {
  const { data: sweep, error: sweepErr } = await supabase.rpc("phone_line_tier_sweep");
  if (sweepErr) console.error("phone line tier sweep failed", sweepErr);
  const { data, error } = await supabase.rpc("claim_due_phone_line_renewals");
  if (error) return json({ error: error.message }, 500);
  const failed = (data?.payment_failed || []) as Array<Record<string, any>>;
  const released = (data?.released || []) as Array<Record<string, any>>;
  const tierReleased = (sweep?.released || []) as Array<Record<string, any>>;

  for (const r of [...released, ...tierReleased]) {
    if (r.twilio_sid) {
      const del = await fetch(`${TW_API()}/IncomingPhoneNumbers/${r.twilio_sid}.json`, {
        method: "DELETE",
        headers: { Authorization: twilioAuth() },
      }).catch(() => null);
      if (del && !del.ok && del.status !== 404) console.error("twilio release failed", r.line_id, del.status);
    }
  }
  const notes = [
    ...failed.map((r) => ({
      agent_id: r.agent_id,
      type: "system",
      title: "המספר לא חודש - אין מספיק יתרה בארנק",
      body: `המספר ${localPhone(r.number)}${r.label ? ` (${r.label})` : ""} ממשיך לעבוד עוד 7 ימים. ` +
        `טעינת ${r.price} ₪ לארנק תחדש אותו אוטומטית.`,
    })),
    ...released.map((r) => ({
      agent_id: r.agent_id,
      type: "system",
      title: "המספר שוחרר",
      body: `המספר ${localPhone(r.number)}${r.label ? ` (${r.label})` : ""} שוחרר אחרי 7 ימים בלי תשלום. ` +
        "השיחות וההקלטות שלו נשארות ביומן.",
    })),
    ...tierSweepNotes(sweep),
  ];
  if (notes.length) {
    const { error: nErr } = await supabase.from("notifications").insert(notes);
    if (nErr) console.error("renewal notifications failed", nErr);
  }
  return json({
    renewed: (data?.renewed || []).length,
    payment_failed: failed.length,
    released: released.length,
    tier: sweep ? Object.fromEntries(Object.entries(sweep).map(([k, v]) => [k, (v as unknown[]).length])) : null,
  });
}

async function simulate(req: Request): Promise<Response> {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return corsJson({ error: "unauthorized" }, 401);
  const { data: userData } = await supabase.auth.getUser(token);
  const uid = userData?.user?.id;
  if (!uid) return corsJson({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(token);
  if (mfa) return corsJson({ error: mfa.error }, mfa.status);
  const { data: me } = await supabase.from("agency_members")
    .select("id, is_platform_admin").eq("user_id", uid).eq("active", true).maybeSingle();
  if (!me?.is_platform_admin) return corsJson({ error: "forbidden" }, 403);

  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  if (!(file instanceof File) || !file.size) return corsJson({ error: "no_audio" }, 400);
  if (file.size > SIM_MAX_BYTES) return corsJson({ error: "too_large" }, 413);
  // הודעה קולית של וואטסאפ יורדת לפעמים כ-.opus בלי סוג, או כ-audio/opus.
  // שם הסוג נגזר אז מהסיומת - Whisper ו-Storage מכירים אותה כ-ogg.
  const byExt: Record<string, string> = {
    opus: "audio/ogg", ogg: "audio/ogg", oga: "audio/ogg", mp3: "audio/mpeg", m4a: "audio/mp4",
    mp4: "audio/mp4", wav: "audio/wav", webm: "audio/webm", aac: "audio/aac",
  };
  let mime = (file.type || "").split(";")[0].trim().toLowerCase();
  if (mime === "audio/opus" || mime === "video/ogg") mime = "audio/ogg";
  if (!AUDIO_EXT[mime]) mime = byExt[(file.name.split(".").pop() || "").toLowerCase()] || mime;
  if (!AUDIO_EXT[mime]) return corsJson({ error: "unsupported_type", detail: mime || file.name }, 415);

  const from = e164(String(form?.get("from") || ""));
  const client = from ? await findClient(me.id, from) : null;
  const { data: call, error } = await supabase.from("agent_calls").insert({
    agent_id: me.id,
    twilio_call_sid: `SIM-${crypto.randomUUID()}`,
    direction: "inbound",
    from_number: from || null,
    to_number: "simulation",
    client_id: client?.id ?? null,
    status: "answered",
  }).select("id, agent_id, from_number, client_id").single();
  if (error || !call) return corsJson({ error: "db_error", detail: error?.message }, 500);

  const bytes = new Uint8Array(await file.arrayBuffer());
  EdgeRuntime.waitUntil(analyzeCall(call, bytes, mime, null, null).then(() => kickCallReview(call.id)).catch(async (err) => {
    console.error("simulation failed", err);
    await supabase.from("agent_calls").update({ error: String((err as Error)?.message || err).slice(0, 500) })
      .eq("id", call.id);
  }));
  return corsJson({ ok: true, call_id: call.id });
}

// ---------------------------------------------------------------------------
// צוות ההטמעה: מספר וירטואלי של אשת צוות (csm_phone_lines)
//
// סוכן/ת מתקשר/ת → הנייד שלה (מוקלט) → ההקלטה עוברת לדלי csm-calls, נמחקת
// מ-Twilio, ו-processCsmCall מתמללת ומנתחת לפי CSM_PLAYBOOK - אותו ניתוח של
// "הקלטות" באזור. ההתראה (csm_calls_notify → csm-notify.ts) מביאה לה בוואטסאפ
// את הסיכום ואת ההקלטה.
//
// **מה לא חל כאן מהסוכנים:** מסלול, ארנק, 150 הדקות והחידוש - המספר של
// הפלטפורמה. ו-agent_calls לא נכתבת: שיחה עם אשת צוות אינה ליד של אף סוכן/ת.
// ‏line ו-from עוברים בכתובות ה-callback: Twilio חותמת את הכתובת המלאה, ולכן
// הם מאומתים יחד עם השאר.
// ---------------------------------------------------------------------------
type CsmLine = { id: string; staff_id: string; forward_to: string | null };

async function csmLineFor(to: string): Promise<CsmLine | null> {
  if (!to) return null;
  const { data } = await supabase.from("csm_phone_lines")
    .select("id, staff_id, forward_to").eq("twilio_number", to).eq("active", true).maybeSingle();
  return (data as CsmLine | null) ?? null;
}

/** הסוכן/ת לפי הטלפון של המתקשר/ת - אותו מפתח של גבריאלה (phone_e164) */
async function csmAgentByPhone(from: string): Promise<{ id: string; display_name: string | null } | null> {
  const digits = from.replace(/\D/g, "");
  if (!digits.startsWith("972")) return null;
  const { data } = await supabase.from("agency_members")
    .select("id, display_name").eq("phone_e164", digits).eq("active", true).maybeSingle();
  return data ?? null;
}

/** ליד של ההטמעה לפי הטלפון של המתקשר/ת - כשאינו/ה סוכן/ת */
async function csmProspectByPhone(from: string): Promise<{ id: string; name: string | null; phone_e164: string | null } | null> {
  const digits = from.replace(/\D/g, "");
  if (!digits.startsWith("972")) return null;
  const { data } = await supabase.from("csm_prospects").select("id, name, phone_e164").eq("phone_e164", digits).maybeSingle();
  return data ?? null;
}

/**
 * מי בצד השני של השיחה: ביוצאת - לפי המזהה מכתובת ה-callback, בנכנסת - לפי הטלפון
 * (סוכן/ת קודם, ואז ליד). ‏`who` הוא השם לכותרת, או הטלפון כשאין שם.
 */
async function csmCounterparty(from: string, agentId: string, prospectId: string, rawId = "") {
  // מספר מהמאגר הגולמי (חיוג יוצא בלבד): לא סוכן/ת ולא ליד, ולכן רק השם לכותרת
  if (rawId) {
    const { data: raw } = await supabase.from("csm_raw_contacts").select("id, name, phone_e164").eq("id", rawId).maybeSingle();
    return { agent: null, prospect: null, raw, who: raw?.name || (raw?.phone_e164 ? localPhone(raw.phone_e164) : "") };
  }
  const agent = agentId
    ? (await supabase.from("agency_members").select("id, display_name").eq("id", agentId).maybeSingle()).data
    : await csmAgentByPhone(from);
  const prospect = agent ? null : prospectId
    ? (await supabase.from("csm_prospects").select("id, name, phone_e164").eq("id", prospectId).maybeSingle()).data
    : await csmProspectByPhone(from);
  const who = agent?.display_name || prospect?.name
    || (prospect?.phone_e164 ? localPhone(prospect.phone_e164) : "") || localPhone(from);
  return { agent, prospect, raw: null, who };
}

/** היעד של חיוג יוצא בכתובת ה-callback: סוכן/ת, ליד של ההטמעה, או מספר מהמאגר הגולמי */
function csmTargetQs(agentId: string, prospectId: string, rawId = ""): string {
  return agentId ? `&agent=${encodeURIComponent(agentId)}`
    : rawId ? `&raw=${encodeURIComponent(rawId)}` : `&prospect=${encodeURIComponent(prospectId)}`;
}

/** "לא לפנות" (csm_suppression): נבדק לפני כל חיוג שאינו לסוכן/ת */
async function csmSuppressed(e164Plus: string): Promise<boolean> {
  const { data } = await supabase.from("csm_suppression").select("phone_e164").eq("phone_e164", e164Plus.replace("+", "")).maybeSingle();
  return !!data;
}

const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

function csmCb(event: string, line: string, from: string, extra = ""): string {
  return `${PUBLIC_BASE}?event=${event}&line=${encodeURIComponent(line)}&from=${encodeURIComponent(from)}${extra}`;
}

async function csmIncoming(p: URLSearchParams, line: CsmLine): Promise<Response> {
  const from = p.get("From") || "";
  const to = p.get("To") || "";
  const { data: staff } = await supabase.from("csm_staff")
    .select("phone, active").eq("id", line.staff_id).maybeSingle();
  const target = e164(line.forward_to || (staff?.active ? staff.phone : "") || "");
  if (!target) {
    console.error("csm line without target", line.id);
    // גם שיחה שלא היה לאן לנתב נרשמת ביומן, כדי שיהיה למי לחזור
    EdgeRuntime.waitUntil(csmCounterparty(from, "", "").then(({ agent, prospect, who }) => csmLogCall({
      staffId: line.staff_id, lineId: line.id, callSid: p.get("CallSid") || "", direction: "inbound", callStatus: "no_answer", from,
      agentId: agent?.id ?? null, prospectId: prospect?.id ?? null, title: "שיחה שלא נענתה מ-" + (who || "מספר חסוי"),
    })).catch((err) => console.error("csm log failed", err)));
    return xml(`<Say ${VOICE}>${escXml(MSG_MISSED)}</Say><Hangup/>`);
  }
  // השורה ביומן נפתחת עם הגעת השיחה, במצב abandoned: מתקשר/ת שמנתק/ת לפני שה-<Dial> מתחיל
  // לא מגיע/ה אליו, ואין אחריו שום אירוע. ה-<Dial> מעביר אותה ל-ringing (csmLeg), וממנו
  // לנענתה (csmLeg) או לא נענתה (csmDial); ההקלטה ממלאת את אותה שורה (csmProcessRecording).
  EdgeRuntime.waitUntil(csmCounterparty(from, "", "").then(({ agent, prospect, who }) => csmLogCall({
    staffId: line.staff_id, lineId: line.id, callSid: p.get("CallSid") || "", direction: "inbound", callStatus: "abandoned", from,
    agentId: agent?.id ?? null, prospectId: prospect?.id ?? null, title: (agent ? "שיחה עם " : "שיחה מ-") + (who || "מספר חסוי"),
  })).catch((err) => console.error("csm log failed", err)));
  // אותו כלל caller ID של הסוכנים (dialXml): מתקשר/ת מחו"ל או חסוי/ה - המספר שלנו
  const callerId = from.startsWith("+972") ? from : to;
  const action = escXml(csmCb("csm-dial", line.id, from));
  const recCb = escXml(csmCb("csm-recording", line.id, from));
  const legCb = escXml(`${PUBLIC_BASE}?event=csm-leg`);
  // בלי הודעת הקלטה (ראו למעלה, ליד MSG_RECORDED): אשת הצוות אומרת לסוכן/ת בעצמה
  return xml(
    `<Dial callerId="${escXml(callerId)}" timeout="${DIAL_TIMEOUT_SEC}" answerOnBridge="true" ` +
      `record="record-from-answer-dual" recordingStatusCallback="${recCb}" recordingStatusCallbackEvent="completed" ` +
      `action="${action}" method="POST"><Number statusCallback="${legCb}" statusCallbackEvent="initiated answered" ` +
      `statusCallbackMethod="POST">${escXml(target)}</Number></Dial>`,
  );
}

/** מה קרה לשיחה שלא חוברה, במונחי csm_calls.call_status. */
function csmCallStatus(dialStatus: string): "busy" | "failed" | "no_answer" {
  return dialStatus === "busy" ? "busy" : dialStatus === "failed" ? "failed" : "no_answer";
}

/**
 * שורה ביומן השיחות בלי הקלטה (status = 'logged': אין מה לתמלל, ואינה כותבת התראה).
 * נכנסת נפתחת כבר עם הגעתה (csmIncoming), ולכן כאן קודם מעדכנים את השורה של ה-CallSid
 * (כל עוד אין לה הקלטה) ורק אם אין כזו - יוצרים. ‏unique על twilio_call_sid עוצר כפילות.
 */
async function csmLogCall(r: {
  staffId: string; lineId: string; callSid: string; direction: "inbound" | "outbound"; callStatus: string;
  from: string; agentId: string | null; prospectId: string | null; title: string; rawId?: string | null;
}): Promise<void> {
  if (!r.callSid) return;
  const title = r.title.slice(0, 200);
  const { data: hit } = await supabase.from("csm_calls").update({ call_status: r.callStatus, title })
    .eq("twilio_call_sid", r.callSid).is("audio_path", null).select("id");
  if (hit?.length) return;
  const { error } = await supabase.from("csm_calls").insert({
    staff_id: r.staffId, agent_id: r.agentId, prospect_id: r.agentId ? null : r.prospectId, source: "phone",
    ...(r.rawId ? { raw_id: r.rawId } : {}),
    status: "logged", direction: r.direction, call_status: r.callStatus, title,
    twilio_call_sid: r.callSid, from_number: r.from || null, line_id: r.lineId,
  });
  if (error) console.warn("csm call log skipped", error.message);
}

/**
 * הרגל אליה ב-<Dial> של שיחה נכנסת (statusCallback של <Number>): initiated - ההודעה נגמרה והחיוג
 * התחיל (לא abandoned); answered - ענתה. השורה לפי ParentCallSid, ורק קדימה: לא דורסים מצב
 * סופי שכבר נכתב (csmDial או ההקלטה).
 */
function csmLeg(p: URLSearchParams): Response {
  const sid = p.get("ParentCallSid") || "";
  const st = p.get("CallStatus") || "";
  const next = st === "in-progress" || st === "answered" ? "answered" : st === "initiated" || st === "ringing" ? "ringing" : "";
  if (sid && next) {
    EdgeRuntime.waitUntil((async () => {
      const { error } = await supabase.from("csm_calls").update({ call_status: next })
        .eq("twilio_call_sid", sid).in("call_status", next === "answered" ? ["abandoned", "ringing"] : ["abandoned"]);
      if (error) console.warn("csm leg update skipped", error.message);
    })());
  }
  return json({ ok: true });
}

async function csmDial(p: URLSearchParams, q: URLSearchParams): Promise<Response> {
  const dialStatus = p.get("DialCallStatus") || "";
  if (dialStatus === "completed" || dialStatus === "answered") return xml("<Hangup/>");
  const lineId = q.get("line") || "";
  const from = q.get("from") || p.get("From") || "";
  // שיחה שלא נענתה: התראה מיד, ותא קולי - ההודעה עוברת את אותו ניתוח
  EdgeRuntime.waitUntil((async () => {
    const [{ data: line }, { agent, prospect, who }] = await Promise.all([
      supabase.from("csm_phone_lines").select("staff_id").eq("id", lineId).maybeSingle(),
      csmCounterparty(from, "", ""),
    ]);
    if (!line) return;
    // השורה ביומן השיחות (נפתחה ב-csmIncoming); תא קולי שיגיע אחריה ממלא אותה (csmProcessRecording)
    await csmLogCall({
      staffId: line.staff_id, lineId, callSid: p.get("CallSid") || "", direction: "inbound", callStatus: csmCallStatus(dialStatus), from,
      agentId: agent?.id ?? null, prospectId: prospect?.id ?? null,
      title: "שיחה שלא נענתה מ-" + (who || "מספר חסוי"),
    });
    const { error } = await supabase.rpc("_csm_notify", {
      p_staff: line.staff_id, p_kind: "call_ready",
      p_title: `שיחה שלא נענתה מ${agent?.display_name ? "-" + agent.display_name : "-" + localPhone(from)}`,
      p_body: `טלפון: ${localPhone(from)}. אם יושאר תא קולי - הסיכום שלו יגיע בנפרד.`,
      // בלי call_id: csm_notifications.call_id הוא on delete cascade, ומחיקת השיחה מהיומן הייתה מוחקת גם את ההתראה
      p_agent: agent?.id ?? null, p_call: null, p_event: null, p_dedupe: "missed:" + (p.get("CallSid") || from),
    });
    if (error) console.error("csm missed notify failed", error.message);
  })());
  const cb = escXml(csmCb("csm-recording", lineId, from, "&vm=1"));
  const done = escXml(`${PUBLIC_BASE}?event=csm-voicemail-done`);
  return xml(
    `<Say ${VOICE}>${escXml(MSG_VOICEMAIL)}</Say>` +
      `<Record maxLength="${VOICEMAIL_MAX_SEC}" timeout="5" playBeep="true" trim="trim-silence" ` +
      `action="${done}" method="POST" recordingStatusCallback="${cb}" recordingStatusCallbackEvent="completed"/>` +
      `<Say ${VOICE}>${escXml(MSG_VOICEMAIL_DONE)}</Say><Hangup/>`,
  );
}

function csmRecording(p: URLSearchParams, q: URLSearchParams): Response {
  if ((p.get("RecordingStatus") || "completed") !== "completed") return json({ ok: true, skipped: true });
  EdgeRuntime.waitUntil(csmProcessRecording({
    lineId: q.get("line") || "",
    from: q.get("from") || "",
    agentId: q.get("agent") || "",   // רק בחיוג יוצא (csmC2cBridge): יש מזהה סוכן/ת ואין מספר מתקשר
    prospectId: q.get("prospect") || "",   // חיוג יוצא לליד של ההטמעה
    rawId: q.get("raw") || "",   // חיוג יוצא למספר מהמאגר הגולמי
    voicemail: q.get("vm") === "1",
    callSid: p.get("CallSid") || "",
    recordingSid: p.get("RecordingSid") || "",
    recordingUrl: p.get("RecordingUrl") || "",
    duration: Number(p.get("RecordingDuration") || 0) || null,
  }).catch((err) => console.error("csm recording failed", err)));
  return json({ ok: true });
}

async function csmProcessRecording(r: {
  lineId: string; from: string; agentId: string; prospectId: string; rawId?: string; voicemail: boolean; callSid: string;
  recordingSid: string; recordingUrl: string; duration: number | null;
}) {
  if (r.voicemail && (r.duration ?? 0) < VOICEMAIL_MIN_SEC) {
    deleteTwilioRecording(r.recordingSid);
    return;
  }
  const { data: line } = await supabase.from("csm_phone_lines").select("id, staff_id").eq("id", r.lineId).maybeSingle();
  if (!line) {
    console.error("csm recording for unknown line", r.lineId);
    return;
  }
  // משלוח חוזר של Twilio - אותו SID כבר נקלט
  // שורה בלי הקלטה נפתחה עם הגעת השיחה או כשלא נענתה (csmLogCall): ההקלטה או התא הקולי ממלאים אותה
  const seen = await csmCallForRecording(r.callSid);
  if (seen?.audio_path) return;

  const audioRes = await fetch(`${r.recordingUrl}.mp3`, { headers: { Authorization: twilioAuth() } });
  if (!audioRes.ok) throw new Error(`csm recording download ${audioRes.status}`);
  const bytes = new Uint8Array(await audioRes.arrayBuffer());
  const path = `phone/${line.staff_id}/${r.callSid}.mp3`;
  const { error: upErr } = await supabase.storage.from("csm-calls")
    .upload(path, bytes, { contentType: "audio/mpeg", upsert: true });
  if (upErr) throw new Error(`csm recording upload: ${upErr.message}`);

  // חיוג יוצא: הסוכן/ת מגיע/ה במזהה (אין מספר מתקשר); נכנסת: לפי הטלפון
  const cp = await csmCounterparty(r.from, r.agentId, r.prospectId, r.rawId || "");
  const { agent, prospect, raw } = cp;
  const who = cp.who || "מספר חסוי";
  // "שיחה יוצאת ל-" בכותרת נשאר הגיבוי של הכיוון לשורות ישנות (assets/crm-csm.js: csmCallDirection)
  const outbound = !!(r.agentId || r.prospectId || r.rawId);
  const row = {
    staff_id: line.staff_id, agent_id: agent?.id ?? null, prospect_id: prospect?.id ?? null, source: "phone", audio_path: path,
    ...(raw ? { raw_id: raw.id } : {}),
    title: (r.voicemail ? "הודעה קולית מ-" : outbound ? "שיחה יוצאת ל-" : agent ? "שיחה עם " : "שיחה מ-") + who,
    twilio_call_sid: r.callSid, from_number: r.from || null, duration_sec: r.duration,
    voicemail: r.voicemail, line_id: line.id,
  };
  const log = { direction: outbound ? "outbound" : "inbound", call_status: r.voicemail ? "voicemail" : "answered" };
  let call: { id: string } | null = null;
  let error: { message: string } | null = null;
  if (seen) {
    // ה-SID של השורה נשאר של השיחה-האם (אליו csmLeg ו-csmDial כותבים), גם כשההקלטה נשאה את הרגל
    const { twilio_call_sid: _sid, ...fill } = row;
    ({ data: call, error } = await supabase.from("csm_calls")
      .update({ ...fill, ...log, status: "pending" }).eq("id", seen.id).is("audio_path", null).select("id").maybeSingle());
  } else {
    ({ data: call, error } = await supabase.from("csm_calls").insert({ ...row, ...log }).select("id").maybeSingle());
    // הפונקציה עלתה לפני המיגרציה של יומן השיחות: ההקלטה נשמרת בלי העמודות החדשות ולא אובדת
    if (error && /direction|call_status/.test(error.message)) {
      ({ data: call, error } = await supabase.from("csm_calls").insert(row).select("id").maybeSingle());
    }
  }
  if (error || !call) {
    // ‏unique על twilio_call_sid: שני משלוחים במקביל - השני נעצר כאן
    console.warn("csm call insert skipped", error?.message);
    return;
  }
  // העותק היחיד נשאר אצלנו
  deleteTwilioRecording(r.recordingSid);
  // התמלול והניתוח; בסופם csm_calls_notify כותבת את ההתראה עם הסיכום
  // ואז המנטור עובר על השיחה (התנגדויות, שאלות, תסריט). כשל כאן אינו משנה את השיחה
  await processAndReviewCsmCall(supabase, call.id as string);
}

/**
 * השורה של ההקלטה ביומן. הקלטה של <Dial> עשויה לשאת את ה-SID של הרגל אליה ולא של השיחה-האם,
 * שתחתיו נפתחה השורה (csmIncoming) - אז שואלים את Twilio מי האם, כמו findCallForRecording.
 * בלי זה השיחה הייתה נרשמת פעמיים: שורת "נענתה" בלי הקלטה, ושורה נוספת עם ההקלטה.
 */
async function csmCallForRecording(callSid: string): Promise<{ id: string; audio_path: string | null } | null> {
  const bySid = (sid: string) => supabase.from("csm_calls").select("id, audio_path").eq("twilio_call_sid", sid).maybeSingle()
    .then(({ data }) => data as { id: string; audio_path: string | null } | null);
  const direct = await bySid(callSid);
  if (direct) return direct;
  const res = await fetch(`${TW_API()}/Calls/${encodeURIComponent(callSid)}.json`, { headers: { Authorization: twilioAuth() } });
  if (!res.ok) return null;
  const parent = (await res.json())?.parent_call_sid;
  return parent ? await bySid(parent) : null;
}

/** קנייה ושחרור של מספר לאשת צוות - מנהל/ת הפלטפורמה בלבד (JWT). */
async function csmLineTask(req: Request, task: string): Promise<Response> {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const { data: userData } = token ? await supabase.auth.getUser(token) : { data: null };
  const uid = userData?.user?.id;
  if (!uid) return corsJson({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(token);
  if (mfa) return corsJson({ error: mfa.error }, mfa.status);
  const { data: admin } = await supabase.from("agency_members")
    .select("id").eq("user_id", uid).eq("active", true).eq("is_platform_admin", true).maybeSingle();
  if (!admin) return corsJson({ error: "not_allowed" }, 403);
  if (!TWILIO_SID || !TWILIO_TOKEN) return corsJson({ error: "not_configured" }, 503);
  const body = await req.json().catch(() => ({}));

  if (task === "csm-line-release") {
    const { data: line } = await supabase.from("csm_phone_lines")
      .select("id, twilio_sid, moved_from_line").eq("id", String(body?.line_id || "")).maybeSingle();
    if (!line) return corsJson({ error: "not_found" }, 404);
    if (line.twilio_sid) {
      const del = await fetch(`${TW_API()}/IncomingPhoneNumbers/${line.twilio_sid}.json`, {
        method: "DELETE", headers: { Authorization: twilioAuth() },
      });
      if (!del.ok && del.status !== 404) return corsJson({ error: "twilio_release_failed", status: del.status }, 502);
      await supabase.from("csm_phone_lines").delete().eq("id", line.id);
      return corsJson({ released: true });
    }
    // מספר שהועבר מהפלטפורמה: לא נמכר חזרה ל-Twilio - חוזר לשורה של הסוכנים
    await supabase.from("csm_phone_lines").update({ active: false }).eq("id", line.id);
    if (line.moved_from_line) await supabase.from("agent_phone_lines").update({ active: true }).eq("id", line.moved_from_line);
    return corsJson({ released: true, returned_to_agent_line: !!line.moved_from_line });
  }

  // csm-line-order: קודם בודקים שאפשר לשייך (אשת צוות פעילה עם נייד), אחר כך קונים
  const staffId = String(body?.staff_id || "");
  const area = String(body?.area || "4");
  if (!LINE_AREAS.has(area)) return corsJson({ error: "bad_area" }, 400);
  const { data: staff } = await supabase.from("csm_staff")
    .select("id, display_name, phone_e164, active").eq("id", staffId).maybeSingle();
  if (!staff?.active) return corsJson({ error: "staff_not_found" }, 404);
  if (!staff.phone_e164) return corsJson({ error: "no_phone" }, 400);
  const number = await findAvailableNumber(area);
  if (!number) return corsJson({ error: "no_number_available" }, 409);
  const buy = await fetch(`${TW_API()}/IncomingPhoneNumbers.json`, {
    method: "POST",
    headers: { Authorization: twilioAuth(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      PhoneNumber: number,
      FriendlyName: `הטמעה - ${staff.display_name || staffId.slice(0, 8)}`.slice(0, 64),
      VoiceUrl: `${PUBLIC_BASE}?event=incoming`,
      VoiceMethod: "POST",
    }),
  });
  if (!buy.ok) {
    const detail = (await buy.text()).slice(0, 300);
    console.error("twilio csm buy failed", buy.status, detail);
    return corsJson({ error: "purchase_failed", detail }, 502);
  }
  const bought = await buy.json();
  const { data: res, error } = await supabase.rpc("_csm_phone_line_assign", {
    p_staff_id: staffId, p_number: number, p_forward_to: null, p_twilio_sid: bought?.sid ?? null,
  });
  if (error || res?.error) {
    // נקנה ולא נרשם: משחררים, אחרת הוא נשאר בתשלום בלי שאיש יודע עליו
    await fetch(`${TW_API()}/IncomingPhoneNumbers/${bought?.sid}.json`, { method: "DELETE", headers: { Authorization: twilioAuth() } })
      .catch(() => {});
    return corsJson({ error: res?.error || "assign_failed" }, 500);
  }
  return corsJson({ success: true, number, line_id: res.id });
}

// ---------------------------------------------------------------------------
// חיוג יוצא של אשת צוות ההטמעה (Click2Call): חיוג אחורה - Twilio מצלצלת אליה מהקו
// שלה ואז מחברת לסוכן/ת בשיחה מוקלטת. הפירוט, הסינון והסיבות: docs/csm-adoption.md,
// "חיוג יוצא". הטלפון של הסוכן/ת לא יוצא מהשרת, וההקלטה עוברת את צינור השיחה הנכנסת.
// ---------------------------------------------------------------------------
const csmC2cLast = new Map<string, number>();   // מרווח בין חיוגים, לכל אשת צוות (מאמץ סביר, לא נשמר בין מופעים)
const CSM_C2C_GAP_MS = 15_000;
const CSM_C2C_RING_SEC = 30;

async function csmClick2Call(req: Request): Promise<Response> {
  // שני קוראים: האזור (JWT של אשת הצוות, ואימות כניסה), וגבריאלה של ההטמעה בוואטסאפ
  // (service_role עם staff_id - היא כבר זוהתה לפי הנייד שלה ב-csm_staff). רק service_role,
  // לא סוד ה-cron: זה לא job מתוזמן.
  const internal = authorizeInternalCaller(req);
  const fromBot = internal.ok && internal.via === "service_role";
  let staffKey: ["id" | "user_id", string];
  if (!fromBot) {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    const { data: userData } = token ? await supabase.auth.getUser(token) : { data: null };
    const jwtUid = userData?.user?.id;
    if (!jwtUid) return corsJson({ error: "unauthorized" }, 401);
    const mfa = await mfaGate(token);
    if (mfa) return corsJson({ error: mfa.error }, mfa.status);
    staffKey = ["user_id", jwtUid];
  }
  const body = await req.json().catch(() => ({}));
  if (fromBot) {
    if (!isUuid(String(body?.staff_id || ""))) return corsJson({ error: "not_allowed" }, 403);
    staffKey = ["id", String(body.staff_id)];
  }
  if (!TWILIO_SID || !TWILIO_TOKEN) return corsJson({ error: "not_configured" }, 503);

  // היעד: סוכן/ת במערכת (agent_id), ליד של ההטמעה (prospect_id) או מספר חופשי (phone, ושם לא חובה).
  // מספר חופשי נקלט כליד כדי שלהקלטה יהיה בית; ומספר של סוכן/ת קיים/ת משויך לסוכן/ת.
  let agentId = String(body?.agent_id || "");
  let prospectId = String(body?.prospect_id || "");
  const rawId = String(body?.raw_id || "");
  const { data: staff } = await supabase.from("csm_staff")
    .select("id, phone_e164, active, user_id").eq(staffKey![0], staffKey![1]).maybeSingle();
  if (!staff?.active) return corsJson({ error: "not_allowed" }, 403);
  const uid = (staff.user_id as string | null) ?? null;

  // השורה של אשת הצוות לא תלויה ביעד: רצה במקביל לפענוח שלו
  const linePromise = supabase.from("csm_phone_lines").select("id, twilio_number")
    .eq("staff_id", staff.id).eq("active", true).maybeSingle();

  let targetPhone = "";
  let freePhone = "";   // מספר חופשי שעוד אינו ליד: נקלט רק אחרי שכל הבדיקות עברו
  if (agentId) {
    if (!isUuid(agentId)) return corsJson({ error: "agent_not_found" }, 404);
    const { data } = await supabase.from("agency_members").select("id, phone_e164, phone").eq("id", agentId)
      .eq("active", true).is("closed_at", null).eq("is_platform_admin", false).maybeSingle();
    if (!data) return corsJson({ error: "agent_not_found" }, 404);
    targetPhone = e164(data.phone_e164 || data.phone || "");
    if (!targetPhone) return corsJson({ error: "agent_no_phone" }, 400);
  } else if (rawId) {
    // מספר מהמאגר הגולמי: נשאר במאגר (csm_calls.raw_id), לא הופך לליד מעצם החיוג
    if (!isUuid(rawId)) return corsJson({ error: "raw_not_found" }, 404);
    const { data } = await supabase.from("csm_raw_contacts").select("id, phone_e164, status").eq("id", rawId).maybeSingle();
    if (!data) return corsJson({ error: "raw_not_found" }, 404);
    if (data.status === "do_not_contact") return corsJson({ error: "do_not_contact" }, 400);
    targetPhone = e164(data.phone_e164 || "");
  } else if (prospectId) {
    if (!isUuid(prospectId)) return corsJson({ error: "prospect_not_found" }, 404);
    const { data } = await supabase.from("csm_prospects").select("id, phone_e164").eq("id", prospectId).maybeSingle();
    if (!data) return corsJson({ error: "prospect_not_found" }, 404);
    targetPhone = e164(data.phone_e164 || "");
    if (!targetPhone) return corsJson({ error: "prospect_no_phone" }, 400);
  } else {
    // מספר חופשי: ישראלי בלבד, בלי מספרי 1-700/1-800/1-900 (אותה בדיקה במסד: csm_dialable_msisdn)
    const { data: ok } = await supabase.rpc("csm_dialable_msisdn", { p_phone: String(body?.phone || "") });
    if (!ok) return corsJson({ error: "invalid_phone" }, 400);
    const { data: member } = await supabase.from("agency_members").select("id")
      .eq("phone_e164", ok as string).eq("active", true).is("closed_at", null).eq("is_platform_admin", false).maybeSingle();
    if (member) agentId = member.id;
    else {
      // אותן בדיקות של csm_prospect_save: לא צוות, ולא סוכן/ת שאינו/ה פעיל/ה (המפתח הייחודי חל גם עליהם)
      const [{ data: st }, { data: gone }] = await Promise.all([
        supabase.from("csm_staff").select("id").eq("phone_e164", ok as string).maybeSingle(),
        supabase.from("agency_members").select("id").eq("phone_e164", ok as string).maybeSingle(),
      ]);
      if (st) return corsJson({ error: "phone_is_staff" }, 400);
      if (gone) return corsJson({ error: "phone_is_agent" }, 400);
      freePhone = String(body?.phone || "");
    }
    targetPhone = e164(ok as string);
  }

  // "לא לפנות" גובר על הכל, חוץ מסוכן/ת קיים/ת (לקוח/ה שלנו)
  if (!agentId && targetPhone && await csmSuppressed(targetPhone)) return corsJson({ error: "do_not_contact" }, 400);

  const { data: line } = await linePromise;
  const staffPhone = e164(staff.phone_e164 || "");
  if (!line) return corsJson({ error: "no_line" }, 409);
  if (!staffPhone) return corsJson({ error: "no_phone" }, 400);
  if (targetPhone === staffPhone) return corsJson({ error: "same_number" }, 400);

  const now = Date.now();
  if (now - (csmC2cLast.get(staff.id) ?? 0) < CSM_C2C_GAP_MS) return corsJson({ error: "rate_limited" }, 429);
  csmC2cLast.set(staff.id, now);

  // ליד חדש נוצר רק כאן, ונמחק אם Twilio לא יצרה שיחה (מספר שגוי היה מצטבר בצנרת)
  let createdProspect = false;
  if (freePhone) {
    const { data: known } = await supabase.from("csm_prospects").select("id").eq("phone_e164", targetPhone.replace("+", "")).maybeSingle();
    const { data: pid } = known
      ? { data: known.id as string }
      : await supabase.rpc("_csm_prospect_for_phone", { p_phone: freePhone, p_name: String(body?.name || ""), p_uid: uid });
    if (!pid) { csmC2cLast.delete(staff.id); return corsJson({ error: "invalid_phone" }, 400); }
    prospectId = pid as string;
    createdProspect = !known;
  }

  const bridge = csmCb("csm-c2c", line.id, "", csmTargetQs(agentId, prospectId, rawId));
  const res = await fetch(`${TW_API()}/Calls.json`, {
    method: "POST",
    headers: { Authorization: twilioAuth(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      To: staffPhone, From: line.twilio_number, Url: bridge, Method: "POST", Timeout: String(CSM_C2C_RING_SEC),
    }),
  });
  if (!res.ok) {
    csmC2cLast.delete(staff.id);
    if (createdProspect) await supabase.from("csm_prospects").delete().eq("id", prospectId);
    const detail = await res.text();
    console.error("csm click2call failed", res.status, detail.slice(0, 300));
    // ‏21211 / 21214 / 21217: ‏To אינו מספר תקין, כלומר הנייד שהיא שמרה בהגדרות - והיא מתקנת לבד
    if (/"code"\s*:\s*2121[147]\b/.test(detail)) return corsJson({ error: "staff_phone_invalid" }, 400);
    // ‏To, From ו-Url הם תמיד שלנו (הנייד של אשת הצוות והקו), ולא היעד. לכן סירוב 4xx (21216 - חשד
    // להונאה, חשבון מושעה, טוקן שגוי) חוזר בכל חיוג; רק עומס או תקלה ב-Twilio שווים ניסיון חוזר
    const retryable = res.status === 429 || res.status >= 500;
    return corsJson({ error: retryable ? "twilio_failed" : "line_blocked" }, 502);
  }
  const call = await res.json().catch(() => ({}));
  return corsJson({ success: true, call_sid: call?.sid ?? null, prospect_id: prospectId || null });
}

/** הרגל הראשונה נענתה (אשת הצוות): מחברים אותה לסוכן/ת, בהקלטה. */
async function csmC2cBridge(q: URLSearchParams): Promise<Response> {
  const lineId = q.get("line") || "";
  const agentId = q.get("agent") || "";
  const prospectId = q.get("prospect") || "";
  const rawId = q.get("raw") || "";
  // הקו והיעד לא תלויים זה בזה: הצוות שענתה מחכה בשקט עד שה-TwiML חוזר
  const [{ data: line }, who] = await Promise.all([
    supabase.from("csm_phone_lines").select("id, twilio_number, active").eq("id", lineId).maybeSingle(),
    agentId
      ? supabase.from("agency_members").select("display_name, phone_e164, phone, active").eq("id", agentId).maybeSingle()
        .then(({ data }) => ({ name: data?.display_name || "", phone: data?.phone_e164 || data?.phone || "", ok: !!data?.active }))
      : rawId
      ? supabase.from("csm_raw_contacts").select("name, phone_e164, status").eq("id", rawId).maybeSingle()
        .then(({ data }) => ({ name: data?.name || "", phone: data?.phone_e164 || "", ok: !!data && data.status !== "do_not_contact" }))
      : supabase.from("csm_prospects").select("name, phone_e164").eq("id", prospectId).maybeSingle()
        .then(({ data }) => ({ name: data?.name || "", phone: data?.phone_e164 || "", ok: !!data })),
  ]);
  const { name, phone, ok } = who;
  const target = e164(phone);
  if (!line?.active || !ok || !target) {
    return xml(`<Say ${VOICE}>${escXml(MSG_C2C_FAILED)}</Say><Hangup/>`);
  }
  const recCb = escXml(csmCb("csm-recording", line.id, "", csmTargetQs(agentId, prospectId, rawId)));
  const action = escXml(csmCb("csm-c2c-done", line.id, "", csmTargetQs(agentId, prospectId, rawId)));
  return xml(
    `<Say ${VOICE}>${escXml(name ? "מחברים אותך אל " + name : "מחברים אותך")}</Say>` +
      `<Dial callerId="${escXml(line.twilio_number)}" timeout="${DIAL_TIMEOUT_SEC}" answerOnBridge="true" ` +
      `record="record-from-answer-dual" recordingStatusCallback="${recCb}" recordingStatusCallbackEvent="completed" ` +
      `action="${action}" method="POST"><Number>${escXml(target)}</Number></Dial>`,
  );
}

/** הרגל השנייה נגמרה: הסוכן/ת לא ענה/תה - אומרים לה ומנתקים (בלי תא קולי והתראה: זו שיחה יוצאת), ורושמים ביומן השיחות. */
function csmC2cDone(p: URLSearchParams, q: URLSearchParams): Response {
  const st = p.get("DialCallStatus") || "";
  if (st === "completed" || st === "answered") return xml("<Hangup/>");
  EdgeRuntime.waitUntil((async () => {
    const lineId = q.get("line") || "";
    const agentId = q.get("agent") || "";
    const prospectId = q.get("prospect") || "";
    const rawId = q.get("raw") || "";
    const [{ data: line }, { who }] = await Promise.all([
      supabase.from("csm_phone_lines").select("staff_id").eq("id", lineId).maybeSingle(),
      csmCounterparty("", agentId, prospectId, rawId),
    ]);
    if (!line) return;
    await csmLogCall({
      staffId: line.staff_id, lineId, callSid: p.get("CallSid") || "", direction: "outbound", callStatus: csmCallStatus(st), from: "",
      agentId: agentId || null, prospectId: prospectId || null, rawId: rawId || null,
      title: "שיחה יוצאת ל-" + (who || "מספר שלא במערכת"),
    });
  })().catch((err) => console.error("csm c2c log failed", err)));
  return xml(`<Say ${VOICE}>${escXml(MSG_C2C_NO_ANSWER)}</Say><Hangup/>`);
}

// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  const url = new URL(req.url);

  if (url.searchParams.get("task") === "simulate") {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return corsJson({ error: "method_not_allowed" }, 405);
    return await simulate(req);
  }

  const linesTask = url.searchParams.get("task") || "";
  if (linesTask === "lines-order" || linesTask === "lines-release" || linesTask === "lines-available") {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return corsJson({ error: "method_not_allowed" }, 405);
    return await linesAgentTask(req, linesTask);
  }
  if (linesTask === "lines-renew") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) return json({ error: auth.error, detail: auth.detail }, auth.status);
    return await renewLines();
  }

  if (url.searchParams.get("task") === "review") {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return corsJson({ error: "method_not_allowed" }, 405);
    return await reviewCallTask(req);
  }

  if (url.searchParams.get("task") === "delete") {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return corsJson({ error: "method_not_allowed" }, 405);
    return await deleteCalls(req);
  }

  if (linesTask === "csm-line-order" || linesTask === "csm-line-release") {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return corsJson({ error: "method_not_allowed" }, 405);
    return await csmLineTask(req, linesTask);
  }

  if (linesTask === "csm-click2call") {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return corsJson({ error: "method_not_allowed" }, 405);
    return await csmClick2Call(req);
  }

  if (url.searchParams.get("task") === "cleanup") {
    const auth = authorizeInternalCaller(req);
    if (!auth.ok) return json({ error: auth.error, detail: auth.detail }, auth.status);
    return await cleanup(supabase);
  }

  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  if (!TWILIO_SID || !TWILIO_TOKEN) {
    console.error("TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN not configured");
    return new Response("not configured", { status: 503 });
  }

  const params = new URLSearchParams(await req.text());
  const publicUrl = PUBLIC_BASE + url.search;
  const signature = req.headers.get("x-twilio-signature") || "";
  if (!(await validSignature(publicUrl, params, signature))) {
    // בלי הסוד עצמו: רק מה שמבחין בין טוקן של חשבון אחר לבין כתובת שאינה זהה
    console.error("twilio webhook rejected: invalid signature", JSON.stringify({
      url: publicUrl,
      account_sid_matches: params.get("AccountSid") === TWILIO_SID,
      matches_req_url: await validSignature(req.url, params, signature),
      has_signature: !!signature,
    }));
    return new Response("invalid signature", { status: 403 });
  }
  if (params.get("AccountSid") && params.get("AccountSid") !== TWILIO_SID) {
    console.error("twilio webhook rejected: wrong account", params.get("AccountSid")?.slice(0, 8));
    return new Response("wrong account", { status: 403 });
  }

  switch (url.searchParams.get("event")) {
    case "incoming":
      return await onIncoming(params);
    case "dial":
      return await onDial(params);
    case "recording":
      return await onRecording(params);
    case "voicemail":
      return await onRecording(params, true);
    case "voicemail-done":
    case "csm-voicemail-done":
      return xml(`<Say ${VOICE}>${escXml(MSG_VOICEMAIL_DONE)}</Say><Hangup/>`);
    case "csm-dial":
      return await csmDial(params, url.searchParams);
    case "csm-leg":
      return csmLeg(params);
    case "csm-recording":
      return csmRecording(params, url.searchParams);
    case "csm-c2c":
      return await csmC2cBridge(url.searchParams);
    case "csm-c2c-done":
      return csmC2cDone(params, url.searchParams);
    default:
      return new Response("unknown event", { status: 400 });
  }
});
