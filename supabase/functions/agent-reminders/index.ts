import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { sendPlatformEmail } from "../_shared/platform-mail-client.ts";
import { WA_NO_BUTTON } from "../_shared/wa-url-guard.ts";
import { mapPool } from "../_shared/pool.ts";
import {
  absoluteUrl,
  containsHttpUrl,
  ctaMessage,
  listMessage,
  replyButtonsMessage,
  reminderFindingPath,
  REMINDER_FILTER_QUERY,
  REMINDER_UTILITY_ENV,
  REMINDER_UTILITY_LANG_ENV,
  screenBundle,
  stripHttpUrls,
  utilityTemplateMessage,
  withClick,
} from "../_shared/agent-deep-link.ts";
import { type Failure, HOLD_LOOKBACK_MS, inServiceWindow, pickRoute, type Template, templatesHeld } from "./route.ts";

// ============================================================================
// שרת התזכורות לסוכנים — מוציא את הודעת התזכורת המקובצת במייל ובוואטסאפ.
//
// ‏נקרא מ-pg_cron פעם בשעה ב-:15, ורק כשיש למי לשלוח (‏`agent_reminders_ready()`
// במיגרציה 20261026090000). למה שעתי ולא יומי בשעה קבועה: שעות השקט הן פר
// סוכן/ת, ולכן החלון הראשון שמותר לשלוח בו שונה מאחד/ת לאחר/ת.
//
// ## מה הפונקציה הזו *לא* מחליטה
//
// מי מקבל/ת, מה כתוב, מתי מותר, וכמה. כל אלה יושבים במסד:
//
//   ‏· `agent_reminder_findings`  — מה יש להזכיר (מחושב מהמצב, לא מתור)
//   ‏· `agent_reminder_due_agents` — למי מותר עכשיו (קצב, תקרה, שעות שקט)
//   ‏· `agent_reminders_claim`     — רושם/ת את שורת היומן ומחזיר/ה מה לשלוח
//
// כאן רק מרכיבים את ההודעה משורה שהגיעה מוכנה, שולחים, ומדווחים. ההפרדה
// הזו היא מה שמאפשר לשנות סף או נוסח בלי לפרוס פונקציה מחדש.
//
// ## שני ערוצים, שני סטטוסים נפרדים
//
// סוכן/ת שביקש/ה גם מייל וגם וואטסאפ, וקיבל/ה את המייל בזמן שהוואטסאפ נכשל,
// צריך/ה שהניסיון החוזר יהיה על הוואטסאפ בלבד — ולא שהמייל יישלח פעמיים
// ולא שההודעה כולה תיחשב "נשלחה".
//
// ## על תבנית הוואטסאפ
//
// ‏Meta מרשה לעסק לפתוח שיחה מחוץ לחלון 24 השעות **רק** דרך תבנית מאושרת
// מראש. בתוך החלון יוצאת הודעה רגילה עם כפתור לפריט, ומחוצה לו תבנית:
// תבנית התזכורות אם הוגדרה, ואחרת תבנית ההתראות. כשאין תבנית, או כש-Meta
// חוסמת תבניות לסוכן/ת, התזכורת יוצאת במייל. ההחלטה ב-route.ts.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const GRAPH_VERSION = Deno.env.get("WHATSAPP_GRAPH_VERSION") || "v23.0";
const WA_TOKEN = Deno.env.get("WHATSAPP_TOKEN") || "";
const WA_PHONE_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") || "";
const env = (name: string) => Deno.env.get(name) || "";
const WA_UTILITY = env(REMINDER_UTILITY_ENV);
// לפי סדר העדיפות. לכולן אותו מבנה: שם פרטי, תקציר, וכפתור כתובת אחד
// שהבסיס שלו https://shuknadlan.co.il/.
const WA_TEMPLATES: Template[] = [
  { name: WA_UTILITY, lang: env(REMINDER_UTILITY_LANG_ENV) || "he" },
  { name: env("WHATSAPP_REMINDER_TEMPLATE"), lang: env("WHATSAPP_REMINDER_TEMPLATE_LANG") || "he" },
  { name: env("WHATSAPP_NOTIFY_TEMPLATE"), lang: env("WHATSAPP_NOTIFY_TEMPLATE_LANG") || "he" },
];

const SITE_BASE = (Deno.env.get("SITE_BASE_URL") || "https://shuknadlan.co.il")
  .replace(/\/+$/, "");

// הקטגוריה בדשבורד שבה מנהלים את התזכורות עצמן. מופיעה בכל הודעה, בשני
// הערוצים: הודעה שאין ממנה דרך להנמיך את הקצב היא הודעה שמובילה לחסימה.
// מאז 10.2026 ההגדרות ב"התראות והודעות" ולא ב"תזכורות וטיפים", שנשארה רשימה.
const MANAGE_ACC = "accNotifPrefs";

const BATCH = 40;

// כמה נמענים במקביל. ‏SMTP של Gmail הוא הצוואר כאן (~1.5 שניות למייל), אבל
// ארבעים חיבורים בבת אחת הם הדרך לקבל חסימה זמנית מהספק במקום סבב מהיר —
// וחסימה פוגעת בכל הנמענים הבאים. ראו `_shared/pool.ts`.
const SEND_CONCURRENCY = 4;

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// ---------------------------------------------------------------------------
// הרכבת ההודעה
//
// ‏items הגיע מהמסד כמערך של ‎{kind,title,body,action,count}‎ כבר בסדר הנכון
// (‏sort_order ב-findings), ולכן כאן אין מיון ואין חיתוך של תוכן — רק עטיפה.
// ---------------------------------------------------------------------------

type Item = {
  kind: string;
  title: string;
  body: string;
  action: string | null;
  count: number | null;
};

/** הקישור שמנחית את הסוכן/ת בקטגוריה שבה באמת מטפלים בממצא. */
function actionUrl(acc: string | null): string {
  const safe = /^acc[A-Za-z0-9]+$/.test(acc || "") ? acc : MANAGE_ACC;
  return `${SITE_BASE}/crm?goto=${encodeURIComponent(safe!)}`;
}

/**
 * מה שמוסיפים לקישור כדי שיפתח **את הנכסים שהממצא סופר**, ולא את כל הרשימה:
 * "3 נכסים באוויר בלי תמונה" נפתח מסונן לשלושה, ונכס אחד - נפתח ישר.
 * הערכים הם האופציות של #propExtraFilter ב-crm.html, וההגדרה של כל סינון
 * זהה לממצא ב-agent_reminder_findings (ראו propertyHasImage וחבריה ב-crm.js).
 * "לא נכנס נכס חדש" פותח את טופס הנכס החדש.
 */
// הסינון עצמו: REMINDER_FILTER_QUERY, זהה ל-REMINDER_FILTERS ב-crm.js.
function itemPath(it: Item): string {
  return reminderFindingPath(it.kind, it.action);
}

function itemUrl(it: Item): string {
  return absoluteUrl(SITE_BASE, itemPath(it));
}

const manageUrl = () => actionUrl(MANAGE_ACC);

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

function greeting(name: string | null): string {
  const first = String(name || "").trim().split(/\s+/)[0];
  return first ? `${first},` : "שלום,";
}

/** כותרת ההודעה. הממצא הראשון הוא הדחוף ביותר, ולכן הוא זה שנכנס לשורת הנושא. */
function subjectLine(items: Item[]): string {
  const head = items[0];
  const rest = items.length - 1;
  const base = head ? head.title : "תזכורת משוק נדל״ן";
  return rest > 0 ? `${base} · ועוד ${rest}` : base;
}

function textBody(name: string | null, items: Item[], withUrls = true): string {
  const lines = [
    greeting(name),
    "כמה דברים שכדאי לדעת על המודעות שלך:",
    "",
    ...items.map((it) => withUrls
      ? `• ${it.title}\n  ${it.body}\n  ${itemUrl(it)}`
      : `• ${it.title}\n  ${it.body}`),
    "",
    withUrls
      ? `לשינוי כמות ההודעות, הערוצים והסוגים: ${manageUrl()}`
      : "לשינוי כמות ההודעות: מסך התראות והודעות.",
  ];
  // ‏4000 ולא 4096: הגוף נשלח גם כ-preview בוואטסאפ, ועדיף חיתוך שלנו על 400
  // מ-Meta ואפס הודעה.
  return lines.join("\n").slice(0, 4000);
}

function emailHtml(name: string | null, items: Item[]): string {
  const rows = items.map((it) => `
      <div style="border:1px solid #E4DFD6;border-radius:12px;padding:14px 16px;margin:0 0 10px;background:#fff">
        <p style="margin:0 0 6px;font-size:15px;font-weight:bold;color:#1B2A41">${esc(it.title)}</p>
        <p style="margin:0 0 12px;font-size:13.5px;line-height:1.65;color:#5A6675">${esc(it.body)}</p>
        <a href="${esc(itemUrl(it))}"
           style="display:inline-block;background:#1B2A41;color:#fff;text-decoration:none;padding:9px 18px;border-radius:8px;font-size:13.5px">
          לטיפול בדשבורד
        </a>
      </div>`).join("");

  return `<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8">
<body style="margin:0;background:#F5F3EF;font-family:Arial,Helvetica,sans-serif;color:#1B2A41">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <p style="margin:0 0 4px;font-size:15px;font-weight:bold">${esc(greeting(name))}</p>
    <p style="margin:0 0 16px;font-size:13px;color:#7A8899">כמה דברים שכדאי לדעת על המודעות שלך.</p>
    ${rows}
    <p style="font-size:12px;color:#98A2B0;margin:18px 0 0;text-align:center;line-height:1.7">
      קיבלת את ההודעה כי התזכורות מופעלות בחשבון שלך בשוק נדל״ן.<br>
      <a href="${esc(manageUrl())}" style="color:#98A2B0">שינוי כמות ההודעות, הערוצים והסוגים</a>
    </p>
  </div>
</body></html>`;
}

/* ‏sendPlatformEmail אינה זורקת — היא מחזירה ‎{sent,error}‎ — ולכן הכישלון
   מומר כאן לחריגה, כדי שהלולאה למטה תסמן failed בענף אחד ולא בשני. */
async function sendEmail(to: string, name: string | null, items: Item[]): Promise<void> {
  const result = await sendPlatformEmail({
    to: [to],
    subject: `🔔 ${subjectLine(items)}`,
    html: emailHtml(name, items),
    text: textBody(name, items),
  });
  if (!result.sent) throw new Error(result.error || "email failed");
}

// ---------------------------------------------------------------------------
// וואטסאפ
// ---------------------------------------------------------------------------

/** שגיאה שנושאת את קוד השגיאה של Meta, כדי שהלולאה תוכל לפעול לפיו. */
class WhatsappError extends Error {
  constructor(message: string, readonly code: number | null) {
    super(message);
  }
}

// ‏131050 — הנמען/ת ביקש/ה מ-Meta להפסיק לקבל הודעות מהעסק. זהו ביטול לכל
// דבר, גם אם לא נעשה דרך הדשבורד שלנו, ולכן הוא מכבה את ערוץ הוואטסאפ אצלנו.
// בלעדיו היינו ממשיכים לשלוח לאותו מספר בכל סבב ולצבור דחיות מול Meta.
const WA_OPTED_OUT = 131050;

/**
 * רשימת הממצאים כפרמטר לתבנית — **שורה אחת, בלי תווי שורה חדשה.**
 *
 * ‏Meta דוחה פרמטר של תבנית שמכיל `\n`, טאב או יותר מארבעה רווחים רצופים,
 * ולכן החיבור ב-`\n` שהיה כאן היה נדחה בשליחה הראשונה מחוץ לחלון 24 השעות.
 * אותו תיקון בדיוק ב-`notification-push`, שם יש גם ההסבר המלא.
 *
 * גופי הממצאים נבנים במסד ועשויים להכיל רווחים כפולים, ולכן הניקוי הוא על
 * המחרוזת כולה ולא רק על המפריד.
 */
function waSummary(items: Item[], withUrls = true): string {
  // בתבנית המאושרת הקישור בסוף הפריט: הכפתור היחיד הוא ניהול התזכורות.
  // בתבנית UTILITY החדשה (כשהסוד מוגדר) הקישור יורד לכפתור והגוף בלי כתובת.
  const note = withUrls ? "" : " פרטים ב-CRM.";
  return items
    .map((it) => `• ${it.title}: ${it.body}${withUrls ? ` ${itemUrl(it)}` : ""}`)
    .join(" ")
    .replace(/\s*[\r\n\t]+\s*/g, " ")
    .replace(/ {4,}/g, "   ")
    .slice(0, 900 - note.length) + note;
}

/** מחזירה את מזהה ההודעה של Meta, שמחבר אליה את דיווחי המסירה. null = יצאה בלי מזהה. */
async function sendWhatsapp(to: string, name: string | null, items: Item[], template: Template | null): Promise<string | null> {
  if (!WA_TOKEN || !WA_PHONE_ID) throw new WhatsappError("whatsapp not configured", null);

  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${WA_PHONE_ID}/messages`;
  const headers = {
    Authorization: `Bearer ${WA_TOKEN}`,
    "Content-Type": "application/json",
  };

  let payload: Record<string, unknown>;

  const reminderScreens = () => items.map((it) => ({
    type: it.kind,
    path: itemPath(it),
    title: it.title,
    body: it.body,
  }));
  const bareBody = () => stripHttpUrls(textBody(name, items, false)).slice(0, 1024);

  if (template) {
    // תבנית ה-UTILITY נפתחת על היעד. באחרות הכפתור הוא "ניהול ההתראות", ובלי
    // דרך להנמיך את הקצב Meta פוסלת את התבנית. docs/whatsapp-deep-links.md
    let path = withClick(`/crm?goto=${MANAGE_ACC}`, "notif_prefs");
    if (template.name === WA_UTILITY) {
      const plan = screenBundle(reminderScreens(), () => null);
      path = plan.kind === "single" ? plan.path
        : plan.kind === "list" || plan.kind === "buttons" ? plan.allPath
        : `/crm?goto=${MANAGE_ACC}`;
    }
    payload = utilityTemplateMessage({
      to,
      templateName: template.name,
      lang: template.lang,
      name: String(name || "").trim().split(/\s+/)[0] || "שלום",
      summary: waSummary(items, false),
      path,
    });
  } else {
    const plan = screenBundle(reminderScreens(), () => null);
    const body = bareBody();
    const interactive = !containsHttpUrl(body) && plan.kind === "single"
      ? ctaMessage(to, body, plan.label, absoluteUrl(SITE_BASE, plan.path))
      // שני ממצאים = `buttons` (עד שלושה כפתורי תשובה). בלי הענף הזה התזכורת
      // יצאה כטקסט עם "פרטים ב-CRM" ובלי שום קישור (22.11.2026).
      : !containsHttpUrl(body) && plan.kind === "buttons"
      ? replyButtonsMessage(to, body, plan.rows)
      : !containsHttpUrl(body) && plan.kind === "list"
      ? listMessage(to, body, plan.button, plan.section, plan.rows)
      : null;
    payload = interactive || {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { preview_url: false, body: `${textBody(name, items, false)}\n${WA_NO_BUTTON}`.slice(0, 4000) },
    };
  }

  let res = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload) });
  if (!res.ok && payload.type === "interactive") {
    const raw = await res.text();
    if (!raw.includes(String(WA_OPTED_OUT))) {
      console.error("reminder interactive rejected, sending as text without url", raw.slice(0, 300));
      res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "text",
          text: { preview_url: false, body: `${textBody(name, items, false)}\n${WA_NO_BUTTON}`.slice(0, 4000) },
        }),
      });
    } else {
      res = new Response(raw, { status: res.status });
    }
  }
  if (!res.ok) {
    const raw = await res.text();
    let code: number | null = null;
    try {
      code = JSON.parse(raw)?.error?.code ?? null;
    } catch { /* גוף שאינו JSON — נשמר כטקסט ב-last_error */ }
    throw new WhatsappError(`whatsapp ${res.status}: ${raw.slice(0, 300)}`, code);
  }
  // ההודעה כבר יצאה: תשובה שאינה נקראת אינה הופכת אותה לכישלון
  const out = await res.json().catch(() => null);
  return out?.messages?.[0]?.id ?? null;
}

// תזכורת אחת לסוכן/ת לשבוע, דרך הפעמון. הדגל כבוי סופר ולא כותב.
// הפונקציה עולה לפני המיגרציה: חוסר ה-RPC אינו מפיל את שאר התזכורות.
async function enqueueUnpublishedNudges(sb: SupabaseClient) {
  try {
    const { data, error } = await sb.rpc("unpublished_nudge_enqueue", { p_limit: 25 });
    if (error) {
      const code = String(error.code || "");
      const msg = String(error.message || "");
      if (code === "42883" || code === "PGRST202" || code === "42P01" || code === "PGRST205"
        || /unpublished_nudge_enqueue|does not exist|schema cache/i.test(msg)) {
        console.log("unpublished nudge not installed yet", code);
        return;
      }
      console.error("unpublished nudge enqueue failed", code, msg.slice(0, 300));
      return;
    }
    const row = data as { dry_run?: boolean; agents?: number; properties?: number; sent?: number } | null;
    if (row && ((row.agents || 0) > 0 || (row.sent || 0) > 0)) {
      console.log("unpublished nudge", JSON.stringify({
        dry_run: row.dry_run, agents: row.agents, properties: row.properties, sent: row.sent,
      }));
    }
  } catch (err) {
    console.error("unpublished nudge enqueue threw", err instanceof Error ? err.message : String(err));
  }
}

/**
 * לכל סוכן/ת בסבב: האם בחלון 24 השעות, והאם Meta חוסמת אליו/ה תבניות.
 * קריאה שנכשלה = תבנית: היא מגיעה גם בתוך החלון, וטקסט חופשי מחוצה לו לא.
 */
async function loadRoutes(sb: SupabaseClient, agentIds: string[]) {
  const now = Date.now();
  const failures = (table: string) =>
    sb.from(table).select("agent_id, created_at, last_error, delivery_detail")
      .in("agent_id", agentIds)
      .gt("created_at", new Date(now - HOLD_LOOKBACK_MS).toISOString())
      .or(["last_error", "delivery_detail"]
        .flatMap((c) => [`${c}.like.*131049*`, `${c}.like.*131050*`]).join(","));
  const [conv, push, own] = await Promise.all([
    sb.from("whatsapp_conversations").select("agent_id, last_message_at").in("agent_id", agentIds),
    failures("notification_push_log"),
    failures("agent_reminder_log"),
  ]);
  for (const q of [conv, push, own]) if (q.error) console.error("route lookup failed", q.error.message);

  const lastAt = new Map((conv.data ?? []).map((c) => [c.agent_id, c.last_message_at as string | null]));
  const failed = [...(push.data ?? []), ...(own.data ?? [])] as (Failure & { agent_id: string })[];
  return (agentId: string) =>
    pickRoute({
      inWindow: inServiceWindow(lastAt.get(agentId), now),
      held: templatesHeld(failed.filter((f) => f.agent_id === agentId), now),
      templates: WA_TEMPLATES,
    });
}

// ---------------------------------------------------------------------------
// הלולאה
// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  const auth = authorizeInternalCaller(req);
  if (!auth.ok) return json({ error: auth.error, detail: auth.detail }, auth.status);

  // מפתח service_role: ב-agent_reminders_claim ‏auth.role() הוא service_role
  // ו-current_agent_id() ריק. הפונקציה פתוחה רק לתפקיד הזה, לא ל-anon.
  const sb = createClient(supabaseUrl, serviceRoleKey);
  await enqueueUnpublishedNudges(sb);

  // תזכורת 24 השעות רצה רק כששאלת הפרסום דלוקה. הדגל נולד 0,
  // ואז אין שורות ב-gabriela_publish_asks ואין מה לשלוח.
  const askFlag = await sb.from("pricing_config").select("value").eq("key", "gabriela_ask_before_publish").maybeSingle();
  if (!askFlag.error && Number(askFlag.data?.value) === 1) {
    const nudge = await sb.rpc("gabriela_publish_ask_nudge_claim", { p_limit: 25 });
    if (nudge.error) {
      const code = String(nudge.error.code || "");
      if (code !== "42883" && code !== "PGRST202") console.error("publish ask nudge failed", code);
    }
  }

  // ‏claim רושם/ת את שורות היומן **לפני** שאנחנו שולחים. נפילה מכאן והלאה
  // משאירה שורה עם status='pending' — כלומר "יצא, לא ידוע אם הגיע" — ולא
  // סוכן/ת שבשל/ה לסבב נוסף בעוד שעה.
  const { data: batch, error } = await sb.rpc("agent_reminders_claim", { p_limit: BATCH });
  if (error) return json({ error: "db_error", detail: error.message }, 500);
  if (!batch || batch.length === 0) return json({ sent: 0, failed: 0, empty: true });

  const routeFor = await loadRoutes(sb, (batch as any[]).map((row) => row.agent_id));
  let sent = 0, failed = 0;

  // ‏mapPool ולא לולאה: עד התיקון הסבב עבר על הנמענים בטור, ומשכו גדל
  // ליניארית עם מספר הסוכנים (~1.5 שניות למייל). שלושה סוכנים הגיעו לכמעט
  // חמש שניות — בדיוק ברירת המחדל של pg_net, שניתקה את החיבור וייצרה 500
  // בלוג בלי ששום דבר נכשל באמת. ראו 20261030090000_cron_http_timeout.sql.
  //
  // ‏`sent`/`failed` נצברים כאן ולא מוחזרים מהפונקציה, כי ההרצות חופפות;
  // ‏++ על מספר ב-JS הוא אטומי מספיק — אין כאן threads, רק תורות באותו
  // event loop.
  await mapPool(batch as any[], SEND_CONCURRENCY, async (row) => {
    const items = (row.items || []) as Item[];
    const channels: string[] = row.channels || [];

    const asksWhatsapp = channels.includes("whatsapp") && !!row.phone_e164;
    const route = asksWhatsapp ? routeFor(row.agent_id) : null;
    // וואטסאפ שלא יגיע יוצא במייל, גם למי שבחר/ה רק וואטסאפ
    const byEmail = route?.mode === "email";
    const wantWhatsapp = asksWhatsapp && !byEmail;
    const wantEmail = (byEmail || channels.includes("email")) && !!row.email;

    let emStatus = wantEmail ? "pending" : "not_requested";
    let waStatus = wantWhatsapp ? "pending" : "not_requested";
    let waId: string | null = null;
    const errors: string[] = [];
    if (route?.mode === "email") errors.push(`whatsapp not sent: ${route.reason}`);

    if (wantEmail) {
      try {
        await sendEmail(row.email, row.display_name, items);
        emStatus = "sent";
      } catch (err) {
        emStatus = "failed";
        errors.push(`email: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (wantWhatsapp) {
      try {
        waId = await sendWhatsapp(
          row.phone_e164, row.display_name, items, route?.mode === "template" ? route.template : null,
        );
        waStatus = "sent";
      } catch (err) {
        waStatus = "failed";
        errors.push(`whatsapp: ${err instanceof Error ? err.message : String(err)}`);

        // ביטול שנעשה מול Meta הוא ביטול. מורידים את הערוץ מההעדפות כאן,
        // אחרת נמשיך לשלוח לאותו מספר בכל סבב. שאר ההעדפות — הקצב, התקרה
        // והסוגים — לא נגענו בהן, וגם המייל נשאר אם הוא היה מסומן.
        //
        // ‏upsert ולא update: מאז 20270303090000 ברירת המחדל היא `{whatsapp}`,
        // כלומר הערוץ דלוק גם אצל מי שאין לו/ה שורת העדפות בכלל - ו-update
        // היה מעדכן אפס שורות וממשיך לשלוח לאותו מספר בכל סבב. ומי שנשאר/ה
        // בלי ערוץ עובר/ת למייל: ביטול מול Meta הוא ביטול של הוואטסאפ, לא
        // של התזכורות.
        if (err instanceof WhatsappError && err.code === WA_OPTED_OUT) {
          const rest = channels.filter((c) => c !== "whatsapp");
          const { error: offErr } = await sb
            .from("agent_reminder_preferences")
            .upsert({
              agent_id: row.agent_id,
              channels: rest.length ? rest : (row.email ? ["email"] : []),
              updated_at: new Date().toISOString(),
            }, { onConflict: "agent_id" });
          if (offErr) console.error("opt-out channel removal failed", offErr.message);
          else console.log("whatsapp channel removed after Meta opt-out", row.agent_id);
        }
      }
    }

    if (waId) {
      // לפני mark, מיד אחרי השליחה: דיווח של Meta שמגיע לפני המזהה אובד. לא
      // קריטי, ונפרד מ-mark: הפונקציה עולה לפני המיגרציה.
      const { error: idErr } = await sb.from("agent_reminder_log")
        .update({ wa_message_id: waId }).eq("id", row.log_id);
      if (idErr) console.error("wa_message_id not saved", row.log_id, idErr.message);
    }

    const { error: markErr } = await sb.rpc("agent_reminders_mark", {
      p_log_id: row.log_id,
      p_email_status: emStatus,
      p_whatsapp_status: waStatus,
      p_error: errors.length ? errors.join(" | ").slice(0, 500) : null,
    });
    if (markErr) console.error("mark failed", row.log_id, markErr.message);

    if (emStatus === "sent" || waStatus === "sent") sent++;
    else failed++;
  });

  return json({ sent, failed, processed: batch.length });
});
