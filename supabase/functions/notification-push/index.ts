import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { mapPool } from "../_shared/pool.ts";
import {
  LEAD_CTA, type LeadInfo, leadListTitle, leadTemplateLine, leadText, loadLeadInfo,
} from "./lead-alert.ts";
import { finishDigest, messageId } from "./digest-finish.ts";
import { clipWhatsappBody, showingCloseNotifyButton } from "../whatsapp-webhook/showing-match.ts";
import { negotiationCheckButtons, unpublishedNudgeButtons } from "../whatsapp-webhook/listing-actions.ts";
import { matchDigestButtons, type MatchRow } from "../whatsapp-webhook/match-feedback.ts";
import { paceRecipient, setPairReserve } from "../_shared/wa-pair-pace.ts";
import { isLessKeptType, LESS_TITLE, parseLessButton, topicBreak } from "./notif-digest.ts";
import { digestSummary, planTemplateSlots, templateTier } from "./template-priority.ts";
import { burstText, collapseForSend, BURST_DIGEST_TYPE, guardEnabled } from "./burst-guard.ts";
import {
  isShareOnlyBatch, separateShareEntries, shareDigestItems, textBodyHead, textBodyItemLine,
  type ShareDigestLine,
} from "../_shared/share-digest.ts";
import { boardListingMessage, ctaPayload, logWaUrlGuard, planWaText, WA_NO_BUTTON } from "../_shared/wa-url-guard.ts";
import {
  absoluteUrl,
  categoryPath,
  clickRecords,
  containsHttpUrl,
  actionTemplateMessage,
  ctaMessage,
  listMessage,
  NOTIFY_ACTION_ENV,
  NOTIFY_ACTION_LANG_ENV,
  NOTIFY_UTILITY_ENV,
  NOTIFY_UTILITY_LANG_ENV,
  TXN_UTILITY_ENV,
  TXN_UTILITY_LANG_ENV,
  notificationPath,
  OPT_OUT_BARE,
  replyButtonsMessage,
  resendInteractiveAsText,
  screenBundle,
  txnUtilityEligible,
  txnUtilityGreeting,
  txnUtilitySummary,
  withShowcaseOnReminders,
  type ClickRecord,
  type NotifTarget,
  utilityTemplateMessage,
  clipUtf16,
  encodeNavId,
  navIdOrBare,
  parseNavId,
  OPEN_LEADS_PATH,
  withClick,
  withClickUrl,
} from "../_shared/agent-deep-link.ts";
import {
  CADENCE_BUTTON_TITLE,
  cadenceGroupOf,
  cadenceOpenId,
  digestChannel,
  digestIntroFor,
  parseOutside,
} from "../_shared/notif-cadence.ts";

// ============================================================================
// דחיפת התראות הפעמון לוואטסאפ.
//
// ‏נקראת מ-pg_cron כל חמש דקות, ורק כשיש מה לשלוח
// (‏`notification_push_ready()` במיגרציה 20261029090000).
//
// ## מה זה לא
//
// זו **אינה** `agent-reminders`. שם המקור הוא מצב שמחושב בכל קריאה (נכסים
// בלי תמונה, שבוע בלי מודעה) והקצב הוא שבועי; כאן המקור הוא טבלת
// ‏`notifications` — אירועים שקרו ברגע מסוים, שהערך שלהם נשחק בשעות. שתי
// הפונקציות חולקות את התבנית (‏claim→שליחה→mark) ואת שעות השקט של הסוכן/ת,
// ולא את התוכן ולא את הקצב.
//
// ## מה הפונקציה הזו לא מחליטה
//
// מי מקבל/ת, אילו סוגים, מתי מותר וכמה — הכול במסד:
//
//   ‏· `notification_push_due_agents` — ערוץ דלוק עם מספר, שעות שקט, תקרה, מרווח
//   ‏· `notification_push_claim`      — רושמת את שורת היומן ומחזירה מה לשלוח
//
// כאן רק מרכיבים הודעה משורה שהגיעה מוכנה, שולחים, ומדווחים.
//
// ## טקסט חופשי או תבנית — וההבדל שאינו קוסמטי
//
// ‏Meta מרשה לעסק לשלוח טקסט חופשי רק בתוך 24 שעות מההודעה האחרונה שהנמען/ת
// שלח/ה. סוכן/ת שכתב/ה לבוט בשעה האחרונה נמצא/ת בתוך החלון, ולכן מקבל/ת
// הודעה מלאה עם קישורים אמיתיים — וגם בחינם. מחוץ לחלון נדרשת תבנית מאושרת
// (`WHATSAPP_NOTIFY_TEMPLATE`), שמוגבלת בפרמטרים ועולה כסף.
//
// ההחלטה הזו נלקחת **במסד** (‏`channel_mode` שחוזר מה-claim, מחושב מ-
// ‏`whatsapp_conversations.last_message_at`) ולא כאן, כדי שהיא תישמר ביומן:
// כשל של "מחוץ לחלון" נראה אחרת בכל אחד מהמצבים, ובלי הרישום אין דרך לדעת
// איזה משלוח היה איזה.
//
// בלי תבנית מוגדרת נשלח טקסט חופשי גם מחוץ לחלון. זה נכשל אצל Meta — בכוונה:
// עדיף כשל שנרשם ב-`last_error` על הודעה שנעלמת בשקט, וזה גם המצב שמתאים
// לבדיקה מול מספר ששלח לנו הודעה עכשיו.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const GRAPH_VERSION = Deno.env.get("WHATSAPP_GRAPH_VERSION") || "v23.0";
const WA_TOKEN = Deno.env.get("WHATSAPP_TOKEN") || "";
const WA_PHONE_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") || "";
const WA_TEMPLATE = Deno.env.get("WHATSAPP_NOTIFY_TEMPLATE") || "";
const WA_TEMPLATE_LANG = Deno.env.get("WHATSAPP_NOTIFY_TEMPLATE_LANG") || "he";
// תבנית UTILITY עם כפתור ליעד המדויק. ריק = התבנית המאושרת למעלה, בלי שינוי.
const WA_ACTION = Deno.env.get(NOTIFY_ACTION_ENV) || "";
const WA_ACTION_LANG = Deno.env.get(NOTIFY_ACTION_LANG_ENV) || "he";
const WA_UTILITY = Deno.env.get(NOTIFY_UTILITY_ENV) || "";
const WA_UTILITY_LANG = Deno.env.get(NOTIFY_UTILITY_LANG_ENV) || "he";
// תבנית UTILITY לליד חדש ולתזכורת שאינה סיור (WHATSAPP_TXN_UTILITY_TEMPLATE).
// ריק = התבנית המאושרת. סיור והודעה מעורבת לא נכנסים לכאן.
const WA_TXN = Deno.env.get(TXN_UTILITY_ENV) || "";
const WA_TXN_LANG = Deno.env.get(TXN_UTILITY_LANG_ENV) || "he";

const SITE_BASE = (Deno.env.get("SITE_BASE_URL") || "https://shuknadlan.co.il")
  .replace(/\/+$/, "");

// הקטגוריה שבה מכבים את הערוץ. מופיעה בכל הודעה: ערוץ יוצא שאין ממנו דרך
// לצאת הוא ערוץ שמסתיים בחסימה של המספר — וחסימה אחת מייקרת אותנו אצל כל
// הנמענים העתידיים דרך דירוג האיכות של Meta.
const MANAGE_ACC = "accNotifPrefs";

const BATCH = 40;

// כמה נמענים במקביל. לולאה בטור על ארבעים הודעות הייתה מגיעה לעשרות שניות,
// ו-pg_net מנתק — זה בדיוק מה שקרה ב-agent-reminders (ראו
// ‏20261030090000_cron_http_timeout.sql). מצד שני ארבעים קריאות בבת אחת
// ל-Graph API הן הדרך לקבל הגבלת קצב מ-Meta. ראו `_shared/pool.ts`.
const SEND_CONCURRENCY = 4;

// ‏131050 — הנמען/ת ביקש/ה מ-Meta להפסיק לקבל הודעות מהעסק.
const WA_OPTED_OUT = 131050;

// הקטגוריה בדשבורד שבה מטפלים בכל סוג התראה. אותו מיפוי שב-NOTIF_TYPES
// ב-assets/crm.js, ו-scripts/check_notif_links.py חוסם ב-CI כל פער. סוג שאינו
// כאן נופל ל-MANAGE_ACC - הגדרות ההתראות - וזה לעולם לא היעד הנכון.
const ACC_BY_TYPE: Record<string, string> = {
  improvement_suggestion: "accSuggestions",
  new_lead: "accLeads",
  // ליד בלי מענה: שעתיים לסוכן/ת, ארבע שעות למנהל/ת. אותו כרטיס.
  lead_response_reminder: "accLeads",
  lead_response_escalation: "accLeads",
  // סיכום לידים פתוחים. הרשימה, לא ליד אחד. digest הוא אותו יעד.
  leads_digest: "accLeads",
  digest: "accLeads",
  client_match: "accAlerts",
  listing_match: "accProperties",
  // ‏הסיכום שמחליף את שתיהן (20270426090000) - לרשימת "התראות התאמה"
  match_digest: "accAlerts",
  agreement_signed: "accAgreements",
  review_new: "accReviews",
  review_request: "accLeads",
  deal_closed: "accTeam",
  marketing_copy: "accProperties",
  // נכס שגבריאלה שאלה עליו ולא נענתה (20271029186000). הקישור הוא הכרטיס.
  publish_ask_nudge: "accProperties",
  // מנהל/ת המשרד מחק/ה שיחה (twilio-voice?task=delete) - השיחות והמספרים
  call_deleted_by_manager: "accLines",
  // "שותפו איתי" הוא לשונית ב"נכסים" מאז שלב 5 (docs/properties-unified.md);
  // נכס מסוים עדיין נפתח ב-goto=accSharedWithMe (itemPath), כינוי ב-CRM
  system: "accProperties",
  share_digest: "accProperties",
  // מייל שהועבר ולא טופל. הרשימה, לא לקוח/ה אחד/ת.
  email_intake: "accClients",
  lead_entered: "accLeads",
  // מכשיר חדש הופעל לכניסה בטביעת אצבע (20280703090000)
  passkey_added: "accSecurity",
  platform_signup: "accSubscriptions",
  // ‏פריט בתיבת המשימות של מנהל/ת הפלטפורמה שחרג מזמן היעד (docs/admin-inbox.md)
  admin_overdue: "accAdminInbox",
  // ‏הודעה לכל הסוכנים מהפלטפורמה (admin_broadcast) - לרשימת ההודעות
  platform_broadcast: "accPlatformNews",
  // ‏"דף האזור קרוב לפתיחה" (20270725090000) - להעלאת נכס
  market_nudge: "accProperties",
  platform_upgrade: "accSubscriptions",
  agenda_reminder: "accAgenda",
  // סדר היום בבוקר (20280122100000): היומן, לא פריט אחד
  agenda_daily: "accAgenda",
  // ירידת מחיר במודעת לוח שמתאימה ללקוח/ה. עם לקוח/ה אחד/ת action_path
  // פותח את ההתאמות שלו/ה; עם כמה, רשימת הלקוחות.
  board_price_drop: "accClients",
  showcase_activity: "accClients",
  showcase_meeting: "accClients",
  // ‏כרטיס שיימחק בעוד שבוע לפי מדיניות השמירה (docs/data-retention.md)
  retention_warning: "accClients",
  // ‏העדפות לידים שהמערכת הגדירה לסוכן/ת שעוסק/ת במסחרי (20270807090000).
  // ‏itemPath מוסיף focus=lead_prefs, שפותח את החלק המקופל
  lead_prefs_default: "accPrefs",
  // ‏סיכום של הרצת "עדכן עסקאות" - למנהל/ת הפלטפורמה (docs/settlement-deals.md)
  deal_sync_summary: "accDealSettlements",
  // ‏ממצא אבטחה חמור - למנהל/ת הפלטפורמה. היעד הוא פאנל "בריאות המערכת",
  // שאינו קטגוריה; ‏handleGotoParam ב-crm.js מכיר את adminOps.
  // מיגרציה 20270421100000, docs/ops-agent.md.
  security_alert: "adminOps",
  // ‏ממצא חמור שאינו אבטחה (20270720090000) - לאותו פאנל
  ops_alert: "adminOps",
  // ‏שוק שמתקרב לסף, עובר אותו או יורד מתחתיו (20270705090000) - לפאנל
  // "שווקים מקומיים", שה-goto ב-crm.js פותח בתצוגת הניהול.
  market_alert: "dashPanelMarkets",
  // ‏עלויות מול תקציב, 80% ו-100% (20270727090000) - לפאנל העלויות
  budget_alert: "dashPanelCosts",
  // ‏סקירת הרשאות חצי-שנתית (docs/access-review.md)
  access_review: "accSecurityAudit",
  // ‏שבעת אלה חסרו עד 10.2026 ונפלו ל-MANAGE_ACC - כלומר הקישור בוואטסאפ על
  // ביקורת ממתינה או ליד בלי יעד הוביל להגדרות ההתראות ולא לפריט.
  // ‏scripts/check_notif_links.py מצליב מעכשיו את המפה הזו מול NOTIF_TYPES.
  review_alert: "accReviews",
  lead_unrouted: "accUnroutedLeads",
  deal_data_gap: "accDealsImport",
  onboarding_property: "accProperties",
  onboarding_client: "accClients",
  onboarding_lead: "accLeadShelf",
  onboarding_agreement: "accAgreements",
  // ‏תזכורת אימות רישיון (20270723090000) - לכרטיס הרישיון בראש הדשבורד,
  // שאינו קטגוריה; ‏handleGotoParam ב-crm.js מכיר את license.
  onboarding_license: "license",
  // ‏הסיכום היומי של המנטור (office-coach) - לכרטיס שלו ב"הדשבורד שלי"
  coach_daily: "accMyDashboard",
  // ‏המנטור של מנהל/ת הפלטפורמה (20270730090000) - לכרטיס בראש מרכז הפיקוד,
  // שאינו קטגוריה; ‏handleGotoParam ב-crm.js מכיר את adminHome.
  platform_coach: "adminHome",
  // ‏ביקוש פתוח מפוסט בפייסבוק (20270812090000) - ללשונית "ביקוש פתוח" ב"הלידים
  // שלי"; ‏itemPath מוסיף tab=demand, ולכן גם כמה ביקושים בהודעה אחת הם כפתור
  open_demand: "accLeads",
  // סיכום יומי של לידים מ-scraped_leads. אותו יעד כמו ביקוש פתוח.
  scraped_lead_digest: "accLeads",
  // תזכורת שבועית על נכסים שלא באוויר (20271029190000). נכס אחד נפתח
  // בכרטיס; כמה נכסים נפתחים לרשימה המסוננת.
  unpublished_nudge: "accProperties",
  negotiation_check: "accProperties",
  // שת״פ שנפתח אחרי בקשת הבעלים. הנכס של משרד אחר נפתח ב"שותפו איתי".
  collab_offer: "accProperties",
  // תוצאת בדיקת בלעדיות שהועלתה (agreement-upload). הכרטיס נפתח לנכס עצמו דרך related_property_id.
  external_exclusivity: "accProperties",
};

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Item = {
  type: string;
  title: string;
  body: string | null;
  // ‏notification_push_claim מחזירה אותם מ-20270320093000. התראה ישנה, או כזו
  // שמכסה כמה נכסים/לקוחות, מגיעה בלעדיהם ומקבלת את קישור הקטגוריה.
  property_id?: string | null;
  client_id?: string | null;
  lead_id?: string | null;
  // ‏20270321093000: נכס של משרד אחר (שיתוף), תזכורת, הסכם וביקורת
  property_mine?: boolean | null;
  agenda_item_id?: string | null;
  agreement_id?: string | null;
  review_id?: string | null;
  review_agent_slug?: string | null;
  // ‏new_lead בלבד: נטען ב-loadLeadInfo (lead-alert.ts). חסר - הנוסח הגנרי.
  lead?: LeadInfo | null;
  // ‏סגירת מיניסייט (20271029121000). חסר - אין כפתור scn:.
  meeting_id?: string | null;
  // סיור ממיניסייט (related_showcase_id). חסר או null = לא סיור.
  showcase_id?: string | null;
  // ‏תקציר התפרצות (20271029140000). חסר בהודעה רגילה.
  count?: number | null;
  // מזהה ההתראה, כדי לפצל שורה מעורבת בלי לסמן את כולה כדחויה.
  id?: string | null;
  // שורה מקופלת (כמה שיתופים או כמה נרשמים) שומרת את כל המזהים.
  ids?: string[] | null;
  // מקור הליד. photo_request אינו מוגן גם כשהסוג הוא new_lead.
  source?: string | null;
  // notifications.action_path. חסר עד שהמיגרציה עלתה, ואז גובר על המיפוי.
  action_path?: string | null;
  // קישור למודעת מדלן/יד2. חסר עד שהעמודה עלתה, ואז כפתור נפרד מהיעד ב-CRM.
  action_url?: string | null;
};

/** הודעה שכולה ליד חדש אחד עם פרטים - מקבלת את הנוסח המלא (lead-alert.ts). */
function richLead(items: Item[]): LeadInfo | null {
  if (items.length !== 1) return null;
  const it = items[0];
  return it.type === "new_lead" && it.lead && itemPath(it) ? it.lead : null;
}

/** בהודעה מרוכזת: שם הפונה והערוץ במקום "ליד חדש: התעניינות בנכס". */
function withLeadLines(items: Item[]): Item[] {
  if (items.length < 2) return items;
  return items.map((it) =>
    it.type === "new_lead" && it.lead
      ? { ...it, title: leadListTitle(it.lead), body: it.lead.what || it.body }
      : it
  );
}

class WhatsappError extends Error {
  constructor(message: string, readonly code: number | null) {
    super(message);
  }
}

function firstName(name: string | null): string {
  return String(name || "").trim().split(/\s+/)[0] || "";
}

function gotoUrl(acc: string): string {
  return `${SITE_BASE}/crm?goto=${encodeURIComponent(acc)}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOr = (v: unknown): string | null =>
  typeof v === "string" && UUID_RE.test(v) ? v : null;

/**
 * הקישור הישיר של התראה - **הדבר שעליו היא מדברת**, ולא הקטגוריה שלו.
 * "נכתב תיאור לנכס" מוביל לכרטיס של אותו נכס ב-CRM, "נכס מתאים לדנה" לכרטיס
 * של דנה עם רשימת ההתאמות פתוחה. ‏null כשאין יעד יחיד - ואז הקטגוריה.
 *
 * הסדר חשוב רק ב-client_match: היא נושאת גם את הנכס וגם את הלקוח/ה, והפעולה
 * הבאה היא אצל הלקוח/ה (להתקשר, לשלוח), כי הנכס בדרך כלל של מישהו אחר.
 * עסקה שנסגרה מגיעה למנהל/ת, והנכס של סוכן/ת אחר/ת - אין לו כרטיס אצלו/ה.
 * נכס של משרד אחר (‏property_mine = false, "נכס חדש שותף איתך") נפתח ב"שותפו
 * איתי". ביקורת ממתינה מגיעה עם review_id רק למי שמאשר/ת אותה, ומפורסמת -
 * עם הסלאג של הסוכן/ת, לדף הציבורי.
 * הפרמטרים נקראים ב-handleGotoParam ב-crm.js.
 */
function itemPath(it: Item): string | null {
  // הסדר ב-notificationPath (_shared/agent-deep-link.ts), וזהה לפעמון.
  return notificationPath(it as NotifTarget);
}

// ‏notification_push_priority_types() במסד (20270420090000): מה שעוקף את
// התקרה היומית. lead_response_reminder ו-lead_response_escalation אינם
// כאן: הם נספרים בתקרה, וכשהיא מלאה נשארים בפעמון.
const PRIORITY_TYPES = ["agenda_reminder", "showcase_meeting", "new_lead"];

// רקע: שיתוף נכס ממשרד אחר ונרשם/ת חדש/ה לפלטפורמה (ובמסד, מ-20271109130000,
// גם open_demand - הוא רק לא מתקפל כאן לשורה אחת). במסד הם לא מעירים שליחה
// לבד (notification_push_is_ambient), וכאן הם מתקפלים לשורה אחת לכל סוג - ב-
// 11.10.2026 נכתבו 678 התראות "נכס חדש שותף איתך" ביום אחד.
const isShare = (it: Item) => it.type === "system" && it.property_id != null && it.property_mine === false;

/** כשל בקריאת שורות הסיכום. לא שולחים את מציין המקום, ומסמנים failed כדי שהסבב הבא ינסה שוב פעם אחת. */
class ShareDigestLinesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareDigestLinesError";
  }
}

/** סיכום שיתופים: שורה לכל נכס, לפני arrange, כדי שלא יתקפל ל"N נכסים". */
async function expandShareDigest(sb: { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }> }, logId: string, items: Item[]): Promise<Item[]> {
  if (!items.some((it) => it.type === "share_digest")) return items;
  const { data, error } = await sb.rpc("share_digest_lines_for_log", { p_log_id: logId });
  if (error) {
    console.error("share_digest_lines_for_log failed", logId, error.message || error.code || "");
    throw new ShareDigestLinesError(error.message || "share_digest_lines_for_log failed");
  }
  if (!Array.isArray(data) || data.length === 0) {
    console.error("share_digest_lines_for_log empty", logId);
    throw new ShareDigestLinesError("share_digest_lines_for_log returned no lines");
  }
  const lines = shareDigestItems(data as ShareDigestLine[]);
  if (!lines.length) {
    console.error("share_digest_lines_for_log unusable", logId);
    throw new ShareDigestLinesError("share_digest lines had no property");
  }
  return items.filter((it) => it.type !== "share_digest").concat(lines);
}
const isSignup = (it: Item) => it.type === "platform_signup";

function notifIds(it: Item): string[] {
  const out: string[] = [];
  const push = (id: string | null | undefined) => {
    if (id && !out.includes(id)) out.push(id);
  };
  push(it.id);
  for (const id of it.ids || []) push(id);
  return out;
}

function notifIdList(items: Item[]): string[] {
  const out: string[] = [];
  for (const it of items) {
    for (const id of notifIds(it)) if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * הסדר וקיפול הרקע. התראות בעדיפות קודם, אחריהן שאר ההתראות, ובסוף שורה אחת
 * לשיתופים ושורה אחת לנרשמים כשיש יותר מאחד/ת. שורה מקופלת היא בלי פריט ולכן
 * מקבלת את קישור הקטגוריה ("שותפו איתי", "מנויים ובקשות שדרוג"), ונושאת את
 * מזהי המקור ב-ids כדי שאפשר לפצל אותה מתקרת התבנית.
 */
function arrange(items: Item[]): Item[] {
  const shares = items.filter(isShare);
  const signups = items.filter(isSignup);
  const rest = items.filter((it) => !isShare(it) && !isSignup(it));
  const prio = (it: Item) => (PRIORITY_TYPES.includes(it.type) ? 0 : 1);
  const out = [...rest].sort((a, b) => prio(a) - prio(b));
  if (shares.length === 1) out.push(shares[0]);
  else if (shares.length > 1) {
    out.push({
      type: "system",
      title: `${shares.length} נכסים חדשים שותפו איתך`,
      body: null,
      ids: notifIdList(shares),
    });
  }
  if (signups.length === 1) out.push(signups[0]);
  else if (signups.length > 1) {
    out.push({
      type: "platform_signup",
      title: `${signups.length} נרשמים חדשים לפלטפורמה`,
      body: signups.map((it) => it.title).join(" · ").slice(0, 300),
      ids: notifIdList(signups),
      // כולם בעלי מקצוע - למסך שלהם, ולא ל"מנויים"
      action_path: signups.every((it) => it.action_path?.startsWith("/crm?goto=accProfessionals"))
        ? "/crm?goto=accProfessionals"
        : null,
    });
  }
  return out;
}

/**
 * גוף ההודעה בטקסט חופשי.
 *
 * שורה לכל התראה, ומתחתיה הקישור הישיר שלה כשיש לה יעד יחיד (ראו itemPath).
 * התראות בלי יעד כזה חולקות קישור אחד לכל **קטגוריה**: שלוש התאמות שמובילות
 * לאותו מסך לא צריכות שלושה קישורים זהים ברצף.
 */
function textBody(
  name: string | null,
  items: Item[],
  noLinks = false,
  topics = false,
  withOptOutUrl = true,
  cadenceOn = false,
  stamp?: (path: string) => string,
): string {
  // כפתור הקצב מחליף את שורת הכיבוי. דגל כבוי: השורה נשארת.
  const opt = cadenceOn
    ? ""
    : withOptOutUrl
    ? `להפסקת ההתראות בוואטסאפ: ${gotoUrl(MANAGE_ACC)}`
    : OPT_OUT_BARE;
  const burst = items.find((it) => it.type === BURST_DIGEST_TYPE);
  if (burst) {
    if (noLinks && !withOptOutUrl) {
      const count = burst.count ?? items.length;
      const line = `יש לך ${count} התראות חדשות באתר.`;
      const who = firstName(name);
      return [who ? `${who}, ${line}` : line, "", opt].join("\n").slice(0, 4000);
    }
    return burstText(name, burst.count ?? items.length).slice(0, 4000);
  }
  const first = firstName(name);
  const li = richLead(items);
  if (li) {
    const link = noLinks ? null : `${SITE_BASE}${itemPath(items[0])}`;
    return leadText(first, li, link, opt).slice(0, 4000);
  }
  const accs = noLinks ? [] : [...new Set(
    items.filter((it) => !itemPath(it)).map((it) => ACC_BY_TYPE[it.type] || MANAGE_ACC),
  )];

  // תזכורת מהיומן אינה "מה שחדש" אלא "מה שקורה עכשיו". סיכום שיתופים
  // בלבד אומר מה קרה ("נכס חדש שותף איתך"), כי "אביה · גג/פנטהאוז"
  // נקרא כמקום. באצווה מעורבת אותו משפט עם הקדמה.
  const onlyShares = isShareOnlyBatch(items);
  const headLine = textBodyHead(first, items);
  let prevType: string | null = null;
  const itemLines: string[] = [];
  for (const it of items) {
    if (topics) {
      const section = topicBreak(prevType, it.type);
      if (section) itemLines.push(section);
    }
    prevType = it.type;
    const raw = itemPath(it);
    const path = raw && stamp ? stamp(raw) : raw;
    itemLines.push(textBodyItemLine(it, {
      onlyShares,
      link: path && !noLinks ? `${SITE_BASE}${path}` : null,
    }));
  }
  const lines = [
    headLine,
    "",
    ...(onlyShares ? separateShareEntries(itemLines) : itemLines),
    "",
    ...accs.map((acc) => gotoUrl(acc)),
    ...(accs.length ? [""] : []),
    opt,
  ];
  // ‏4000 ולא 4096: חיתוך שלנו עדיף על 400 מ-Meta ואפס הודעה.
  return lines.join("\n").slice(0, 4000);
}

/** כפתורי לפרסם / שת״פ / לא עכשיו רק על תזכורת של נכס אחד, בתוך החלון. */
function nudgeReplyButtons(items: Item[]): { id: string; title: string }[] | null {
  if (items.length !== 1) return null;
  const type = items[0].type;
  if (type !== "unpublished_nudge" && type !== "negotiation_check") return null;
  const property = uuidOr(items[0].property_id);
  if (!property) return null;
  return type === "negotiation_check"
    ? negotiationCheckButtons(property)
    : unpublishedNudgeButtons(property);
}

function screensOf(items: Item[]) {
  return items.map((it) => ({
    type: it.type,
    path: itemPath(it),
    title: it.title,
    body: it.body,
  }));
}

function categoryFor(type: string): string | null {
  if (type === BURST_DIGEST_TYPE) return "/crm?goto=bell";
  const acc = ACC_BY_TYPE[type];
  return acc ? categoryPath(acc) : null;
}

/**
 * רשימת ההתראות כפרמטר לתבנית — **שורה אחת, בלי תווי שורה חדשה.**
 *
 * ‏Meta דוחה פרמטר של תבנית שמכיל `\n`, טאב או יותר מארבעה רווחים רצופים.
 * הגרסה הראשונה כאן חיברה ב-`\n` כדי שהרשימה תיראה כמו רשימה, וזה היה נדחה
 * בשליחה הראשונה מחוץ לחלון 24 השעות — כלומר בדיוק במצב שהתבנית קיימת בשבילו.
 *
 * ה-`•` שבראש כל פריט הוא גם המפריד, ולכן החיבור הוא ברווח בודד ולא בתו
 * הפרדה נוסף: גופי ההתראות מכילים פסיקים ונקודות משל עצמם, ו-`•` הוא הגבול
 * היחיד שנשאר חד. התבנית עצמה עדיין שמה את `{{2}}` בשורה נפרדת — המגבלה היא
 * על הפרמטר, לא על הנוסח.
 *
 * בלי WHATSAPP_NOTIFY_ACTION_TEMPLATE הקישור נשאר בסוף הפריט: הכפתור
 * היחיד בתבנית המאושרת הוא כיבוי הערוץ. כשהסוד מוגדר, withUrls הוא false
 * והכפתור הוא הנתיב של היעד.
 */
/** מודעת יד2 או מדלן. הכתובת שלה לא נכנסת לטקסט של התבנית. */
function boardActionUrl(it: Item): boolean {
  const raw = String(it.action_url || "").trim();
  return /^https:\/\/([a-z0-9-]+\.)*(?:madlan\.co\.il|yad2\.co\.il)\//i.test(raw)
    && !/[\s@]/.test(raw);
}

function templateSummary(items: Item[], withUrls = true): string {
  const note = withUrls ? "" : " פרטים ב-CRM.";
  const cap = 900 - note.length;
  const burst = items.find((it) => it.type === BURST_DIGEST_TYPE);
  if (burst) {
    const count = burst.count ?? items.length;
    const link = withUrls ? ` ${SITE_BASE}/crm` : "";
    return `יש לך ${count} התראות חדשות באתר.${link}${note}`.slice(0, 900);
  }
  const raw = items
    .map((it) => {
      const board = boardActionUrl(it);
      const path = itemPath(it);
      // action_url של מודעת לוח לא מועבר לכאן. גם נתיב ה-CRM לא מודבק
      // לטקסט של מודעה כזו: הכפתור הוא המקום היחיד של הכתובת.
      const url = !board && withUrls && path ? `${SITE_BASE}${path}` : null;
      if (it.type === "new_lead" && it.lead) {
        return `• ${leadTemplateLine(it.lead, url, items.length === 1)}`;
      }
      let text = `${it.title}${it.body ? `: ${it.body}` : ""}`;
      if (board) text = text.replace(/https?:\/\/\S+/g, "").replace(/ {2,}/g, " ").trim();
      return `• ${text}${url ? ` ${url}` : ""}`;
    })
    .join(" ")
    // ‏replace לפני החיתוך: גוף התראה נכתב במסד ועשוי להכיל שורה חדשה בעצמו
    // (למשל ציטוט מביקורת), ולכן לא די בהחלפת המפריד.
    .replace(/\s*[\r\n\t]+\s*/g, " ")
    .replace(/ {4,}/g, "   ");
  if (withUrls) return raw.slice(0, 900);
  return raw.replace(/ פרטים ב-CRM\./g, "").slice(0, cap) + note;
}

async function loadDigestFlags(
  sb: { from: (table: string) => any },
): Promise<{ less: boolean; topics: boolean; guardOn: boolean; matchFeedback: boolean }> {
  const off = { less: false, topics: false, guardOn: false, matchFeedback: false };
  try {
    const { data, error } = await sb.from("pricing_config")
      .select("key, value")
      .in("key", [
        "notif_digest_enabled", "notif_topic_group", "notification_burst_guard_enabled",
        "match_feedback_buttons_enabled",
      ]);
    if (error || !Array.isArray(data)) return off;
    const on = (key: string) => data.some((row: { key?: string; value?: unknown }) =>
      row.key === key && Number(row.value) === 1);
    const digest = on("notif_digest_enabled");
    const guardRow = data.find((row: { key?: string }) => row.key === "notification_burst_guard_enabled");
    return {
      less: digest,
      topics: digest && on("notif_topic_group"),
      guardOn: guardRow ? guardEnabled(guardRow.value) : false,
      matchFeedback: on("match_feedback_buttons_enabled"),
    };
  } catch {
    return off;
  }
}

/**
 * כפתורי משוב על ריכוז ההתאמות (match-feedback.ts), רק על סיכום שיוצא לבד
 * ובתוך החלון. סיכום שכולו "נכס שלך מתאים ללקוח/ה של..." - בלי כפתורים.
 * הכפתור השלישי פותח את הסיכום ב-CRM, כי כפתורי תשובה אינם מתערבבים עם cta_url.
 * כל כשל - null, וההודעה יוצאת כמו קודם.
 */
async function matchFeedbackButtonsFor(
  sb: { rpc: (fn: string, args: Record<string, unknown>) => any },
  agentId: string,
  items: Item[],
): Promise<{ id: string; title: string }[] | null> {
  if (items.length !== 1 || items[0].type !== "match_digest") return null;
  const notificationId = String(items[0].id || "");
  if (!notificationId) return null;
  try {
    const { data, error } = await sb.rpc("match_digest_alerts", {
      p_agent: agentId, p_notification: notificationId, p_limit: 1,
    });
    if (error || !Array.isArray(data)) return null;
    const buttons = matchDigestButtons(notificationId, data as MatchRow[]);
    if (!buttons) return null;
    // בלי כפתור ל-CRM אין להודעה דרך לפתוח את רשימת ההתאמות (כפתורי תשובה
    // לא מתערבבים עם cta_url), ולכן בלי nav ההודעה יוצאת כמו קודם.
    const path = itemPath(items[0]);
    const nav = path ? navIdOrBare(path, "match_digest").id : null;
    return nav ? [...buttons, { id: nav, title: MATCH_CRM_TITLE }] : null;
  } catch {
    return null;
  }
}

const MATCH_CRM_TITLE = "📋 פתיחה ב-CRM";

async function sendWhatsapp(
  to: string,
  name: string | null,
  items: Item[],
  mode: string,
  lessType: string | null,
  topics = false,
  cadenceOn = false,
  ownBtns: { id: string; title: string }[] | null = null,
): Promise<{ id: string | null; tokens: ClickRecord[] }> {
  if (!WA_TOKEN || !WA_PHONE_ID) throw new WhatsappError("whatsapp not configured", null);
  let tokens: ClickRecord[] = [];

  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${WA_PHONE_ID}/messages`;
  const headers = {
    Authorization: `Bearer ${WA_TOKEN}`,
    "Content-Type": "application/json",
  };

  let payload: Record<string, unknown>;
  let soleBoard = false;

  const embedded: { label: string; url: string }[] = [];
  const withoutUrls = (text: string) => {
    const plan = planWaText(text);
    if (plan.stripped) {
      logWaUrlGuard("notification-push", plan);
      embedded.splice(0, embedded.length, ...plan.links.filter((link) => link.kind === "cta"));
    }
    return plan.text;
  };
  const bare = () => clipWhatsappBody(withoutUrls(textBody(name, items, true, topics, false, cadenceOn)) || WA_NO_BUTTON, 1024);
  const fullBody = () => (withoutUrls(textBody(name, items, true, topics, false, cadenceOn)) || WA_NO_BUTTON).slice(0, 4000);
  const known = items.find((it) => cadenceGroupOf(it.type)) || items[0];
  const cadenceButton = { id: cadenceOpenId(known?.type), title: CADENCE_BUTTON_TITLE };
  let splitCta: Record<string, unknown> | null = null;
  const linked = () => {
    const full = fullBody();
    const plan = screenBundle(screensOf(items), categoryFor);
    // גוף ארוך מ-1024 לא נכנס לכפתור. הטקסט יוצא במלואו, והיעד בכפתור נפרד.
    if (full.length > 1024 && plan.kind === "single" && !containsHttpUrl(full)) {
      tokens = clickRecords(plan);
      splitCta = ctaMessage(
        to,
        "הפרטים בכפתור.",
        richLead(items) ? LEAD_CTA : plan.label,
        absoluteUrl(SITE_BASE, plan.path),
      );
    }
    return {
      messaging_product: "whatsapp",
      recipient_type: "individual" as const,
      to,
      type: "text" as const,
      text: { preview_url: false, body: full },
    };
  };
  // הודעה אחת. יעד אחד = cta_url. כמה יעדים = רשימה, והלחיצה (nav:) מחזירה
  // cta_url אחד. בלי כתובת בגוף. כשל של האינטראקטיב נופל לטקסט בלי הכתובת.
  const inWindow = (): Record<string, unknown> | null => {
    const plan = screenBundle(screensOf(items), categoryFor);
    const full = fullBody();
    // יעד אחד וגוף ארוך: linked שולח את הטקסט ואז כפתור. בלי לחתוך בשקט.
    if (plan.kind === "single" && full.length > 1024) return null;
    const body = full.length > 1024 ? bare() : full;
    if (!body || containsHttpUrl(body) || body.length > 1024) return null;
    if (plan.kind === "single") {
      tokens = clickRecords(plan);
      return ctaMessage(
        to,
        body,
        richLead(items) ? LEAD_CTA : plan.label,
        absoluteUrl(SITE_BASE, plan.path),
      );
    }
    if (plan.kind === "buttons") {
      tokens = clickRecords(plan);
      const rows = cadenceOn && plan.rows.length < 3 ? [...plan.rows, cadenceButton] : plan.rows;
      return replyButtonsMessage(to, body, rows);
    }
    if (plan.kind === "list") {
      tokens = clickRecords(plan);
      const rows = cadenceOn && plan.rows.length < 10
        ? [...plan.rows, { ...cadenceButton, description: "בחירה לפי סוג התראה" }]
        : plan.rows;
      return listMessage(to, body, plan.button, plan.section, rows);
    }
    return null;
  };

  if (mode === "template" && WA_TXN && txnUtilityEligible(items)) {
    const plan = screenBundle(screensOf(items), categoryFor);
    const path = plan.kind === "single" ? plan.path
      : plan.kind === "list" || plan.kind === "buttons" ? plan.allPath
      : withClick("/crm?goto=bell", "bell");
    tokens = clickRecords({ kind: "single", path, label: "" });
    // {{2}} הוא פעולה אחת, לא סיכום. הכפתור הוא https://shuknadlan.co.il{{1}}.
    payload = actionTemplateMessage({
      to,
      templateName: WA_TXN,
      lang: WA_TXN_LANG,
      name: txnUtilityGreeting(name),
      summary: txnUtilitySummary(items),
      path,
    });
  } else if (mode === "template" && WA_ACTION) {
    const plan = screenBundle(screensOf(items), categoryFor);
    const path = plan.kind === "single" ? plan.path
      : plan.kind === "list" || plan.kind === "buttons" ? plan.allPath
      : withClick("/crm?goto=bell", "bell");
    tokens = clickRecords({ kind: "single", path, label: "" });
    payload = actionTemplateMessage({
      to,
      templateName: WA_ACTION,
      lang: WA_ACTION_LANG,
      name: firstName(name) || "שלום",
      summary: templateSummary(items, false),
      path,
    });
  } else if (mode === "template" && WA_UTILITY) {
    const plan = screenBundle(screensOf(items), categoryFor);
    const path = plan.kind === "single" ? plan.path
      : plan.kind === "list" || plan.kind === "buttons" ? plan.allPath
      : withClick("/crm?goto=bell", "bell");
    tokens = clickRecords({ kind: "single", path, label: "" });
    payload = utilityTemplateMessage({
      to,
      templateName: WA_UTILITY,
      lang: WA_UTILITY_LANG,
      name: firstName(name) || "שלום",
      summary: templateSummary(items, false),
      path,
    });
  } else if (mode === "template" && WA_TEMPLATE) {
    const prefsPath = withClick(`/crm?goto=${MANAGE_ACC}`, "notif_prefs");
    tokens = clickRecords({ kind: "single", path: prefsPath, label: "" });
    // שני פרמטרים בגוף התבנית: ‏{{1}} השם הפרטי · {{2}} רשימת ההתראות.
    // וכפתור URL דינמי אחד שמוביל לניהול ההתראות; הפרמטר הוא **סיומת
    // הכתובת בלבד**, כך Meta מגדירה כפתור דינמי, ולכן הקידומת נקבעת בתבנית.
    // הבסיס המתועד של התבנית הזו הוא https://shuknadlan.co.il/ (לוכסן בסוף),
    // ולכן הסיומת בלי לוכסן מוביל - כמו תקציר הלידים וכמו NOTIFY_BUTTON.
    // בלי WHATSAPP_NOTIFY_UTILITY_TEMPLATE הגוף והיעד נשארים.
    // על הכפתור מתווסף רק wc, בלי לשנות את התבנית המאושרת.
    payload = {
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: WA_TEMPLATE,
        language: { code: WA_TEMPLATE_LANG },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: (firstName(name) || "שלום").slice(0, 60) },
              { type: "text", text: withoutUrls(templateSummary(items, false)) || WA_NO_BUTTON },
            ],
          },
          {
            type: "button",
            sub_type: "url",
            index: "0",
            parameters: [{ type: "text", text: prefsPath.replace(/^\//, "") }],
          },
        ],
      },
    };
  } else if (ownBtns) {
    // כפתורי תשובה שהפריט מביא בעצמו (תזכורת לנכס, משוב על התאמות). אי אפשר
    // לערבב אותם עם cta_url, ולכן קישור ל-CRM הוא כפתור nav: בתוכם. הם גוברים
    // על "פחות כאלה" ועל כפתור הקצב: ל-Meta יש שלושה.
    const body = clipWhatsappBody(withoutUrls(textBody(name, items, true, topics, false)) || WA_NO_BUTTON, 1024);
    const nav = ownBtns.map((b) => parseNavId(b.id)).find(Boolean);
    if (nav) tokens = clickRecords({ kind: "single", path: nav, label: "" });
    payload = replyButtonsMessage(to, body, ownBtns);
  } else if (mode !== "template" && (showingCloseNotifyButton(items) || lessType)) {
    const scn = showingCloseNotifyButton(items);
    // כפתור תשובה אחד. אי אפשר לערבב אותו עם cta_url, והקישור נשאר בגוף.
    // ביטול סיור קודם ל"פחות כאלה": שם הסוכן/ת צריך/ה להחליט אם לעדכן
    // את מי שכבר קיבל בקשה, ולא נשלח דבר ללקוח/ה עד הלחיצה.
    // החיתוך נעצר לפני כתובת שנקטעת, לא באמצע הקישור.
    const body = clipWhatsappBody(withoutUrls(textBody(name, items, true, topics, false, cadenceOn)) || WA_NO_BUTTON, 1024);
    const button = scn
      ? { type: "reply", reply: { id: scn.id, title: scn.title } }
      : { type: "reply", reply: { id: `nless:${lessType}`, title: LESS_TITLE } };
    const buttons = cadenceOn
      ? [button, { type: "reply", reply: cadenceButton }]
      : [button];
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: body },
        action: { buttons },
      },
    };
  } else {
    // מודעת לוח אחת בתוך החלון: הודעה אחת, והכפתור הוא המודעה.
    // מחוץ לחלון boardListingMessage מחזיר null והתבנית נשארת.
    const text = fullBody();
    const boardMsg = boardListingMessage(to, text.length > 1024 ? bare() : text, items, mode);
    if (boardMsg) {
      soleBoard = true;
      tokens = [];
      payload = boardMsg;
    } else {
      payload = inWindow() || linked();
    }
  }

  return paceRecipient(to, async () => {
  let res = await fetch(url, { method: "POST", headers, body: JSON.stringify(payload) });
  // כפתור שנדחה (לא ביטול של הנמען/ת) - אותה הודעה כטקסט עם הקישור, כדי
  // שההתראה לא תיפול בגלל הצורה שלה.
  if (!res.ok && payload.type === "interactive") {
    const raw = await res.text();
    if (resendInteractiveAsText(String(payload.type), false, raw, WA_OPTED_OUT)) {
      console.error("cta_url rejected, sending as text without url", raw.slice(0, 300));
      // הכפתור נדחה. הגוף בלי כתובת. טוקן לחיצה שלא נכנס להודעה לא נספר.
      const body = `${withoutUrls(textBody(name, items, true, topics, false))}\n${WA_NO_BUTTON}`.slice(0, 4000);
      tokens = tokens.filter((t) => body.includes(`wc=${t.wc}`));
      res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          messaging_product: "whatsapp", recipient_type: "individual", to, type: "text",
          text: { preview_url: false, body },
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
  // ‏wamid: דרכו record_whatsapp_status (ה-webhook) מוצאת את השורה כש-Meta
  // מדווחת delivered / read / failed. בלעדיו "sent" הוא כל מה שנדע - וחסימה
  // של הודעות שיווק (131050) מגיעה רק שם, לא בתשובה הזו.
  let id: string | null = null;
  try {
    id = (await res.json())?.messages?.[0]?.id ?? null;
  } catch { /* בלי wamid השורה נשארת sent */ }
  if (mode !== "template" && !soleBoard) {
    const follow = splitCta
      || (embedded.length === 1
        ? ctaPayload(to, embedded[0].label, embedded[0].label, withClickUrl(embedded[0].url, "cta"))
        : embedded.length > 1
          ? ctaPayload(to, "לאתר", "לאתר", `${SITE_BASE}/`)
          : null);
    const dropped = splitCta ? embedded.length : Math.max(0, embedded.length - 1);
    if (dropped > 0) console.warn("wa-url-guard notification capped", dropped);
    if (follow) {
      try {
        const followRes = await fetch(url, { method: "POST", headers, body: JSON.stringify(follow) });
        if (!followRes.ok) {
          const raw = await followRes.text();
          console.error("wa-url-guard notification follow-up failed", followRes.status, raw.slice(0, 300));
        }
      } catch (err) {
        console.error("wa-url-guard notification follow-up failed", err);
      }
    }
  }
  return { id, tokens };
  });
}

type CadenceSb = {
  from: (table: string) => any;
  rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{
    data: any;
    error: { message?: string } | null;
  }>;
};

async function cadenceFlagOn(sb: CadenceSb): Promise<boolean> {
  try {
    const { data, error } = await sb.from("app_config")
      .select("value")
      .eq("key", "notif_cadence_button_enabled")
      .maybeSingle();
    if (error || !data) return false;
    return ["1", "true", "on", "yes"].includes(String(data.value || "").trim().toLowerCase());
  } catch {
    return false;
  }
}

async function prepareLeadCadence(sb: CadenceSb, logId: string): Promise<string> {
  const { data, error } = await sb.rpc("notification_push_prepare_lead_cadence", { p_log_id: logId });
  if (error) return "send";
  return typeof data === "string" ? data : "send";
}

function digestLeadRows(leads: { lead_id?: string | null; title?: string | null; id?: string }[]) {
  const rows = leads.slice(0, 9).map((lead) => {
    const path = lead.lead_id
      ? withClick(`/crm?goto=accLeads&lead=${lead.lead_id}`, "lead_digest")
      : withClick(OPEN_LEADS_PATH, "lead_digest");
    const id = encodeNavId(path);
    return id
      ? { id, title: clipUtf16(String(lead.title || "ליד חדש"), 24), path }
      : null;
  }).filter((row): row is { id: string; title: string; path: string } => !!row);
  if (leads.length > rows.length || leads.length > 1) {
    const all = encodeNavId(withClick(OPEN_LEADS_PATH, "lead_digest"));
    if (all && rows.length < 10 && !rows.some((row) => row.title === "כל הלידים")) {
      rows.push({ id: all, title: "כל הלידים", path: OPEN_LEADS_PATH });
    }
  }
  return rows;
}

async function postGraph(payload: Record<string, unknown>): Promise<string | null> {
  if (!WA_TOKEN || !WA_PHONE_ID) return null;
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${WA_PHONE_ID}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${WA_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await res.text());
  return await messageId(res);
}

async function sendLeadDigests(sb: CadenceSb): Promise<void> {
  const { data, error } = await sb.rpc("lead_wa_digest_claim");
  if (error || !Array.isArray(data)) return;
  for (const row of data as Record<string, any>[]) {
    const leads = Array.isArray(row.leads) ? row.leads : [];
    const ids = leads
      .map((lead: { id?: string }) => lead.id)
      .filter((id): id is string => typeof id === "string" && id.length > 0);
    const ordinalChannel = digestChannel(
      !!row.in_window,
      parseOutside(row.outside_mode),
      row.cap_allows === true,
      Number(row.digest_ordinal) || 1,
    );
    const channel = row.allow_template === false
      ? (row.in_window ? "text" : "bell")
      : ordinalChannel;
    const finish = (outcome: "sent" | "bell", mode: string, waId: string | null = null) => finishDigest(sb, {
      p_agent: row.agent_id,
      p_slot: row.slot_key,
      p_outcome: outcome,
      p_ids: outcome === "sent" ? ids : [],
      p_mode: mode,
    }, waId);
    if (channel === "bell" || (channel === "template" && !WA_TEMPLATE && !WA_UTILITY && !WA_ACTION && !WA_TXN)) {
      await finish("bell", "text");
      continue;
    }
    const intro = digestIntroFor(String(row.notif_type || "new_lead"), Number(row.slot_dow) || 0, Number(row.slot_hour) || 9);
    const digestHome = row.notif_type === "open_demand"
      ? "/crm?goto=accLeads&tab=demand"
      : row.notif_type === "matches"
      ? "/crm?goto=accAlerts"
      : row.notif_type === "system_mentor"
      ? "/crm?goto=bell"
      : row.notif_type === "new_leads" || row.notif_type === "new_lead" || !row.notif_type
      ? OPEN_LEADS_PATH
      : `/crm?goto=${ACC_BY_TYPE[row.notif_type] || "accNotifPrefs"}`;
    try {
      let waId: string | null = null;
      if (channel === "text") {
        const nav = digestLeadRows(leads);
        const body = clipWhatsappBody(intro, 1024);
        if (row.notif_type && row.notif_type !== "new_lead" && row.notif_type !== "new_leads") {
          waId = await postGraph(ctaMessage(
            row.phone_e164,
            body,
            "לרשימה",
            absoluteUrl(SITE_BASE, withClick(digestHome, "lead_digest")),
          ));
        } else if (nav.length <= 1 && nav[0]) {
          waId = await postGraph(ctaMessage(row.phone_e164, body, "לליד", absoluteUrl(SITE_BASE, nav[0].path)));
        } else if (nav.length > 1 && nav.length <= 3) {
          waId = await postGraph(replyButtonsMessage(row.phone_e164, body, nav));
        } else if (nav.length > 3) {
          waId = await postGraph(listMessage(row.phone_e164, body, "הלידים", "לידים חדשים", nav));
        } else {
          waId = await postGraph({
            messaging_product: "whatsapp",
            to: row.phone_e164,
            type: "text",
            text: { preview_url: false, body },
          });
        }
      } else {
        const path = withClick(digestHome, "lead_digest");
        const summary = leads.map((lead: { title?: string }) => lead.title || "ליד חדש").join(" · ").slice(0, 900);
        const name = firstName(row.display_name) || "שלום";
        const payload = WA_TXN
          ? actionTemplateMessage({ to: row.phone_e164, templateName: WA_TXN, lang: WA_TXN_LANG, name, summary, path })
          : WA_ACTION
          ? actionTemplateMessage({ to: row.phone_e164, templateName: WA_ACTION, lang: WA_ACTION_LANG, name, summary, path })
          : WA_UTILITY
          ? utilityTemplateMessage({ to: row.phone_e164, templateName: WA_UTILITY, lang: WA_UTILITY_LANG, name, summary, path })
          : {
            messaging_product: "whatsapp",
            to: row.phone_e164,
            type: "template",
            template: {
              name: WA_TEMPLATE,
              language: { code: WA_TEMPLATE_LANG },
              components: [
                { type: "body", parameters: [
                  { type: "text", text: name.slice(0, 60) },
                  { type: "text", text: summary.replace(/\s*[\r\n\t]+\s*/g, " ").slice(0, 900) || "-" },
                ] },
                { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: path.replace(/^\//, "") }] },
              ],
            },
          };
        waId = await postGraph(payload);
      }
      await finish("sent", channel, waId);
    } catch (err) {
      console.error("lead digest failed", err instanceof Error ? err.message : String(err));
      await sb.from("notif_cadence_digest").delete()
        .eq("agent_id", row.agent_id)
        .eq("slot_key", row.slot_key)
        .eq("outcome", "pending");
    }
  }
}

/** action_url של מודעת לוח. עמודה חסרה, או שגיאה, משאירות את ההודעה בלי הכפתור השני. */
async function attachBoardActionUrls(
  sb: { from: (table: string) => any },
  items: Item[],
): Promise<Item[]> {
  const ids = items.map((it) => it.id).filter((id): id is string => !!id && UUID_RE.test(id));
  if (!ids.length) return items;
  const { data, error } = await sb.from("notifications").select("id, action_url").in("id", ids);
  if (error || !Array.isArray(data)) return items;
  const byId = new Map<string, string>();
  for (const row of data as { id?: string; action_url?: string | null }[]) {
    if (row.id && row.action_url) byId.set(row.id, row.action_url);
  }
  if (!byId.size) return items;
  return items.map((it) => (it.id && byId.has(it.id) ? { ...it, action_url: byId.get(it.id) } : it));
}

/** מזהי מיניסייט על ההתראות שכבר נתפסו ביומן. null = לא הצלחנו לקרוא. */
async function reminderShowcaseIds(
  sb: { from: (table: string) => any },
  logId: string,
): Promise<string[] | null> {
  const { data: log, error } = await sb.from("notification_push_log")
    .select("notification_ids")
    .eq("id", logId)
    .maybeSingle();
  if (error || !log || !Array.isArray(log.notification_ids)) return null;
  if (log.notification_ids.length === 0) return [];
  const { data, error: noteErr } = await sb.from("notifications")
    .select("related_showcase_id")
    .in("id", log.notification_ids)
    .not("related_showcase_id", "is", null);
  if (noteErr) return null;
  return (data || [])
    .map((row: { related_showcase_id?: string | null }) => row.related_showcase_id || "")
    .filter((id: string) => id.length > 0);
}

// ---------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  const auth = authorizeInternalCaller(req);
  if (!auth.ok) return json({ error: auth.error, detail: auth.detail }, auth.status);

  const sb = createClient(supabaseUrl, serviceRoleKey);
  setPairReserve(async (phone, gapMs) => {
    const { data, error: slotErr } = await sb.rpc("whatsapp_pair_reserve", {
      p_phone: phone, p_gap_ms: gapMs,
    });
    if (slotErr) return 0;
    const n = Number(data);
    return Number.isFinite(n) ? n : 0;
  });

  const cadenceOn = await cadenceFlagOn(sb);
  if (cadenceOn) await sendLeadDigests(sb);

  // ‏claim רושמת את שורות היומן **לפני** השליחה. נפילה מכאן והלאה משאירה
  // שורה עם status='pending' — "יצא, לא ידוע אם הגיע" — ולא אותן התראות
  // בסבב הבא.
  //
  // ‏זמן הקריאה נרשם תמיד: ב-pg_stat_statements הממוצע שלה 2.5 שניות, ובהרצה
  // בודדת במסד היא לוקחת 115-170ms (20.11.2026). הפער הוא הקשר הקריאה
  // (נעילה מייעצת מול שלושת ה-cron-ים, או שורות בפועל לשליחה), ורק מדידה
  // כאן מבדילה ביניהם. מחפשים `notif_claim_ms` ביומני הפונקציה.
  // ‏זו השהיית הקריאה כולה (PostgREST ורשת, לא רק ה-SQL): להשוות ל-
  // ‏pg_stat_statements לפני שמאשימים נעילה. סבבים ריקים נרשמים בכוונה, כי
  // ‏`rows: 0` עם `ms` גבוה הוא ההמתנה עצמה.
  // ‏TODO(20.12.2026): להסיר כשנקבעה הסיבה (docs/notifications-center.md).
  const claimT0 = Date.now();
  const { data: batch, error } = await sb.rpc("notification_push_claim", { p_limit: BATCH });
  console.log("notif_claim_ms", JSON.stringify({
    ms: Date.now() - claimT0,
    rows: Array.isArray(batch) ? batch.length : 0,
    ok: !error,
  }));
  if (error) return json({ error: "db_error", detail: error.message }, 500);
  if (!batch || batch.length === 0) return json({ sent: 0, failed: 0, empty: true });

  let sent = 0, failed = 0, skipped = 0;

  // ‏new_lead: שם הפונה, הערוץ והנכס (lead-alert.ts). כשל - מפה ריקה, נוסח ישן.
  const leadInfo = await loadLeadInfo(sb, batch as Record<string, any>[]);
  const digest = await loadDigestFlags(sb);

  await mapPool(batch as Record<string, any>[], SEND_CONCURRENCY, async (row) => {
    // תקרת התבניות. הדגל כבוי, או שהפונקציה עוד לא במיגרציה: שולחים כרגיל.
    // false: השורה כבר skipped_template_cap, ולא מסמנים אותה failed.
    if (row.channel_mode === "template" && !(await templateCapAllows(sb, row.log_id))) {
      skipped++;
      return;
    }
    const base = ((row.items || []) as Item[]).map((it) =>
      it.type === "new_lead" && it.lead_id && leadInfo.has(it.lead_id)
        ? { ...it, lead: leadInfo.get(it.lead_id) }
        : it
    );
    let expanded: Item[];
    try {
      expanded = await expandShareDigest(sb, row.log_id, base);
    } catch (err) {
      if (!(err instanceof ShareDigestLinesError)) throw err;
      // לא נשלח כלום. failed לא חוסם, אז הסבב הבא תופס את אותה התראה פעם אחת.
      const msg = err.message.slice(0, 500);
      console.error("share digest lines failed, retry next cycle", row.log_id, msg);
      const { error: markErr } = await sb.rpc("notification_push_mark", {
        p_log_id: row.log_id,
        p_status: "failed",
        p_error: msg,
      });
      if (markErr) console.error("mark failed", row.log_id, markErr.message);
      failed++;
      return;
    }
    // מחוץ לחלון ה-claim מסמן template. תוכן "שותף איתך" אינו יוצא כתבנית.
    if (row.channel_mode === "template" && expanded.some((it) => it.type === "share_digest")) {
      const rest = expanded.filter((it) => it.type !== "share_digest");
      if (rest.length === 0) {
        console.error("share digest bell only, never a utility template", row.log_id);
        const { error: skipErr } = await sb.from("notification_push_log").update({
          whatsapp_status: "skipped",
          last_error: "share_digest bell only; never a utility template",
        }).eq("id", row.log_id);
        if (skipErr) {
          console.error("skip share digest template failed", row.log_id, skipErr.message);
          const { error: markErr } = await sb.rpc("notification_push_mark", {
            p_log_id: row.log_id,
            p_status: "failed",
            p_error: "share_digest bell only; never a utility template",
          });
          if (markErr) console.error("mark failed", row.log_id, markErr.message);
          failed++;
          return;
        }
        skipped++;
        return;
      }
      expanded = rest;
    }
    let items = collapseForSend(withLeadLines(arrange(expanded)), undefined, digest.guardOn);
    if (items.some((it) => it.type === "agenda_reminder" && !it.meeting_id && !it.showcase_id)) {
      const showcaseIds = await reminderShowcaseIds(sb, row.log_id);
      if (showcaseIds == null) {
        // בלי הוכחה שזו לא סיור, לא שולחים על תבנית העסקה.
        console.error("showcase reminder lookup failed", row.log_id);
        items = items.map((it) =>
          it.type === "agenda_reminder" && !it.meeting_id && !it.showcase_id
            ? { ...it, showcase_id: "unknown" }
            : it
        );
      } else {
        items = withShowcaseOnReminders(items, showcaseIds);
      }
    }
    const onlyType = items.length > 0 && new Set(items.map((it) => it.type)).size === 1
      ? items[0].type
      : null;
    const lessType = digest.less && onlyType && onlyType !== BURST_DIGEST_TYPE && !isLessKeptType(onlyType)
      ? parseLessButton(`nless:${onlyType}`)
      : null;
    let status = "failed";
    let lastError: string | null = null;
    let waId: string | null = null;
    let tokens: ClickRecord[] = [];

    if (cadenceOn) {
      const prepared = await prepareLeadCadence(sb, row.log_id);
      if (prepared === "drop") return;
      if (prepared.startsWith("strip:")) {
        const dropTypes = new Set(prepared.slice("strip:".length).split(",").filter(Boolean));
        items = items.filter((it) => !dropTypes.has(it.type));
      }
      if (items.length === 0) return;
      items = items.filter((it) => cadenceGroupOf(it.type) !== "system_mentor");
      if (items.length === 0) {
        await sb.from("notification_push_log").update({
          notification_ids: [],
          whatsapp_status: "skipped",
          last_error: "group_digest",
        }).eq("id", row.log_id).eq("whatsapp_status", "pending");
        return;
      }
    }

    // ליד חדש, תזכורת וסיור יוצאים גם כשהתקרה מלאה. שאר הפריטים באותה שורה
    // נדחים ל-skipped_template_cap של היום, וה-claim לא תופס אותם שוב כל עוד
    // התקרה עדיין חוסמת. בלי הפיצול השורה כולה חוזרת כל עשר דקות.
    const cadenceCapExempt = new Set(["new_lead", "agenda_reminder", "showcase_meeting"]);
    if (cadenceOn && row.channel_mode === "template"
        && items.some((it) => !cadenceCapExempt.has(it.type))) {
      const { data: allow, error: capErr } = await sb.rpc("lead_wa_digest_cap_allows", {
        p_agent: row.agent_id,
        p_except: row.log_id,
      });
      if (!capErr && allow === false) {
        const keep = items.filter((it) => cadenceCapExempt.has(it.type));
        const defer = items.filter((it) => !cadenceCapExempt.has(it.type));
        const deferIds = notifIdList(defer);
        const keepIds = notifIdList(keep);
        const covered = (list: Item[]) => list.every((it) => notifIds(it).length > 0);
        const holdRow = async () => {
          const { error: holdErr } = await sb.from("notification_push_log").update({
            whatsapp_status: "skipped_template_cap",
            last_error: "template_cap",
          }).eq("id", row.log_id).eq("whatsapp_status", "pending");
          if (holdErr) console.error("template cap hold failed", row.log_id, holdErr.message);
        };
        // פטור בלי מזהה אי אפשר להוציא מהשורה בלי לסמן גם את השאר כנשלח.
        // פריט דחוי בלי מזהה לא עוצר את הפטורים: הם יוצאים, והוא יחזור בסבב הבא.
        if (keep.length === 0 || !covered(keep) || keepIds.length === 0) {
          await holdRow();
          skipped++;
          return;
        }
        const { error: splitErr } = await sb.from("notification_push_log").update({
          notification_ids: keepIds,
          types: [...new Set(keep.map((it) => it.type))],
        }).eq("id", row.log_id).eq("whatsapp_status", "pending");
        if (splitErr) {
          // עדכון שנכשל משאיר את מזהי הדחויים על השורה. שליחה עכשיו
          // הייתה מסמנת גם אותם כנשלחים.
          console.error("template cap split failed", row.log_id, splitErr.message);
          await holdRow();
          skipped++;
          return;
        }
        if (deferIds.length) {
          const { error: parkErr } = await sb.from("notification_push_log").insert({
            agent_id: row.agent_id,
            notification_ids: deferIds,
            types: [...new Set(defer.map((it) => it.type))],
            channel_mode: "template",
            whatsapp_status: "skipped_template_cap",
            last_error: "template_cap",
          });
          if (parkErr) console.error("template cap park failed", row.log_id, parkErr.message);
        }
        items = keep;
      }
    }

    // משבצת תבנית אחת. שורה 1 יוצאת לבד. ביקוש פתוח קודם לסיכום.
    // מה שנדחה נרשם skipped_template_cap ונשאר לפעמון ולתקציר.
    if (row.channel_mode === "template" && items.length) {
      const ids = notifIdList(items);
      const reclaim = !items.some((it) => templateTier(it.type) === 1)
        && await templateIdsHeld(sb, row.agent_id, ids);
      const plan = planTemplateSlots(items, { template: true, reclaim });
      const tierRow = { log_id: String(row.log_id), agent_id: String(row.agent_id) };
      if (!plan.send.length) {
        await deferTemplateTier(sb, tierRow, [], items);
        skipped++;
        return;
      }
      if (plan.defer.length) {
        const ok = await deferTemplateTier(sb, tierRow, plan.send, plan.defer);
        if (!ok) {
          skipped++;
          return;
        }
        items = plan.send;
      }
      if (plan.digest) items = digestBellItems(items);
    }

    if (items.some((it) => it.type === "open_demand" && it.id)) {
      items = await attachBoardActionUrls(sb, items);
    }

    try {
      // כפתורי תשובה שהפריט מביא בעצמו: תזכורת לנכס שלא פורסם, או משוב על התאמות.
      // משוב ההתאמות יושב על ההודעה הזו בלבד. סיבה נשאלת אחרי הלחיצה, לא
      // בהודעה לכל התאמה. בתבנית (מחוץ לחלון) אין כפתורי תשובה ואין הודעה שנייה.
      const ownBtns = row.channel_mode === "template" ? null : nudgeReplyButtons(items) ??
        (digest.matchFeedback ? await matchFeedbackButtonsFor(sb, String(row.agent_id), items) : null);
      const sent = await sendWhatsapp(
        row.phone_e164, row.display_name, items, row.channel_mode, lessType, digest.topics, cadenceOn, ownBtns,
      );
      waId = sent.id;
      tokens = sent.tokens;
      status = "sent";
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);

      // ביטול מול Meta הוא ביטול, גם אם לא נעשה דרך הדשבורד שלנו. מכבים את
      // הערוץ מיד, אחרת נמשיך לשלוח לאותו מספר בכל סבב ולצבור דחיות. הפעמון
      // בדשבורד ו-`muted_types` אינם נוגעים בזה — זה כיבוי של ערוץ, לא של
      // ההתראות עצמן.
      if (err instanceof WhatsappError && err.code === WA_OPTED_OUT) {
        const { error: offErr } = await sb.rpc("notification_push_opt_out", {
          p_agent_id: row.agent_id,
        });
        if (offErr) console.error("opt-out failed", offErr.message);
        else console.log("whatsapp alerts disabled after Meta opt-out", row.agent_id);
      }
    }

    const { error: markErr } = await sb.rpc("notification_push_mark", {
      p_log_id: row.log_id,
      p_status: status,
      p_error: lastError ? lastError.slice(0, 500) : null,
    });
    if (markErr) console.error("mark failed", row.log_id, markErr.message);
    if (waId || (status === "sent" && tokens.length)) {
      // לא קריטי: בלי המזהה ההודעה כבר יצאה, רק המסירה שלה לא תירשם.
      // click_tokens חסר עד שהמיגרציה עלתה: שומרים את wa_message_id לבד.
      const patch: Record<string, unknown> = {};
      if (waId) patch.wa_message_id = waId;
      if (status === "sent" && tokens.length) patch.click_tokens = tokens;
      const { error: idErr } = await sb.from("notification_push_log")
        .update(patch).eq("id", row.log_id);
      const missingCol = !!idErr && (
        idErr.code === "PGRST204" || idErr.code === "42703" || /click_tokens/.test(idErr.message || "")
      );
      if (missingCol && waId) {
        const { error: again } = await sb.from("notification_push_log")
          .update({ wa_message_id: waId }).eq("id", row.log_id);
        if (again) console.error("wa_message_id not saved", row.log_id, again.message);
      } else if (idErr) console.error("wa_message_id not saved", row.log_id, idErr.message);
    }

    if (status === "sent") sent++;
    else failed++;
  });

  return json({ sent, failed, skipped, processed: batch.length });
});

function digestBellItems(items: Item[]): Item[] {
  return [{
    type: "system",
    title: digestSummary(items),
    body: null,
    action_path: "/crm?goto=bell",
    ids: notifIdList(items),
  }];
}

/** true כשכל המזהים כבר נעצרו בתקרה ב-72 השעות האחרונות. זו שליחת התקציר. */
async function templateIdsHeld(
  sb: { from: (table: string) => any },
  agentId: string,
  ids: string[],
): Promise<boolean> {
  if (!ids.length) return false;
  const since = new Date(Date.now() - 72 * 3600 * 1000).toISOString();
  const { data, error } = await sb.from("notification_push_log")
    .select("notification_ids")
    .eq("agent_id", agentId)
    .eq("whatsapp_status", "skipped_template_cap")
    .gt("created_at", since)
    .order("created_at", { ascending: false })
    .limit(80);
  if (error || !Array.isArray(data)) return false;
  const held = new Set<string>();
  for (const row of data) {
    const list = row?.notification_ids;
    if (!Array.isArray(list)) continue;
    for (const id of list) if (typeof id === "string") held.add(id);
  }
  return ids.every((id) => held.has(id));
}

/**
 * מפצל שורת יומן: הגבוהה נשארת pending, הנמוכה נרשמת skipped_template_cap.
 * false: אי אפשר להפריד, ולא שולחים כדי שלא לסמן גם את הנדחה כנשלח.
 */
async function deferTemplateTier(
  sb: { from: (table: string) => any },
  row: { log_id: string; agent_id: string },
  send: Item[],
  defer: Item[],
): Promise<boolean> {
  const sendIds = notifIdList(send);
  const deferIds = notifIdList(defer);
  const holdRow = async () => {
    const { error } = await sb.from("notification_push_log").update({
      whatsapp_status: "skipped_template_cap",
      last_error: "skipped_template_cap",
    }).eq("id", row.log_id).eq("whatsapp_status", "pending");
    if (error) console.error("template tier hold failed", row.log_id, error.message);
  };
  if (!deferIds.length) return true;
  if (!sendIds.length) {
    await holdRow();
    return false;
  }
  const { error: splitErr } = await sb.from("notification_push_log").update({
    notification_ids: sendIds,
    types: [...new Set(send.map((it) => it.type))],
  }).eq("id", row.log_id).eq("whatsapp_status", "pending");
  if (splitErr) {
    console.error("template tier split failed", row.log_id, splitErr.message);
    await holdRow();
    return false;
  }
  const { error: parkErr } = await sb.from("notification_push_log").insert({
    agent_id: row.agent_id,
    notification_ids: deferIds,
    types: [...new Set(defer.map((it) => it.type))],
    channel_mode: "template",
    whatsapp_status: "skipped_template_cap",
    last_error: "skipped_template_cap",
  });
  if (parkErr) {
    console.error("template tier park failed", row.log_id, parkErr.message);
    await recordParkMiss(sb, row.log_id, parkErr.message || "park failed");
  }
  return true;
}

/** נראה בפאנל הבריאות. כשל הרישום לא עוצר את השורה הגבוהה. */
async function recordParkMiss(
  sb: { from: (table: string) => any },
  logId: string,
  message: string,
): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await sb.from("ops_findings").upsert({
    key: "wa_template_tier_park",
    area: "health",
    code: "wa_template_tier_park",
    severity: "low",
    title: "פיצול תבנית וואטסאפ לא נרשם",
    detail: `log ${logId}: ${message}`.slice(0, 500),
    suggestion: "השורה הגבוהה יצאה. הנמוכה תחזור בסבב הבא אם לא נרשמה.",
    metric: 1,
    metric_unit: "count",
    last_seen: now,
    resolved_at: null,
  }, { onConflict: "key" });
  if (error) console.error("ops finding for template park failed", error.message);
}

// true: לשלוח. שגיאה או פונקציה חסרה לא בולעות את ההתראה.
async function templateCapAllows(
  sb: { rpc: (fn: string, args?: Record<string, unknown>) => any },
  logId: string,
): Promise<boolean> {
  const { data, error } = await sb.rpc("whatsapp_template_cap_allow", { p_log_id: logId });
  if (error) {
    const missing = error.code === "PGRST202" || error.code === "42883"
      || /whatsapp_template_cap_allow/.test(error.message || "") && /does not exist|schema cache/i.test(error.message || "");
    if (!missing) console.error("template cap check failed", error.message);
    return true;
  }
  return data !== false;
}
