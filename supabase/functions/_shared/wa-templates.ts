// ============================================================================
// תבניות הוואטסאפ שהקוד שולח, והשוואה שלהן למה שמאושר ב-Meta.
//
// תבנית שחסרה או נדחתה נכשלת בשקט: ההזמנות לצוות נכשלו כך חודשיים (#132001), והודעות
// הפגישה ללקוחות מאז שנבנו. הבדיקה היומית (wa-template-check) קוראת מכאן.
//
// שולח חדש עם סוד WHATSAPP_*_TEMPLATE נרשם כאן, ו-scripts/wa_templates_test.ts חוסם ב-CI
// סוד שלא נרשם. docs/whatsapp-setup.md, "הבדיקה היומית של התבניות".
// ============================================================================

export type TemplateSpec = { env: string; label: string; langEnv?: string; lang?: string };

/** ‏langEnv רק כשהוא אינו `<env>_LANG`; lang כשהשולח קובע שפה בקוד. */
export const WA_TEMPLATES: TemplateSpec[] = [
  { env: "WHATSAPP_NOTIFY_TEMPLATE", label: "התראות לסוכנים" },
  { env: "WHATSAPP_NOTIFY_UTILITY_TEMPLATE", label: "התראות לסוכנים (Utility)" },
  { env: "WHATSAPP_NOTIFY_ACTION_TEMPLATE", label: "התראות לסוכנים עם כפתור לפריט" },
  { env: "WHATSAPP_TXN_UTILITY_TEMPLATE", label: "ליד חדש ותזכורת לסוכן/ת" },
  { env: "WHATSAPP_REMINDER_TEMPLATE", label: "תזכורות לסוכנים" },
  { env: "WHATSAPP_REMINDER_UTILITY_TEMPLATE", label: "תזכורות לסוכנים (Utility)" },
  { env: "WHATSAPP_LEAD_ALERT_TEMPLATE", label: "התראת ליד מקמפיין", lang: "he" },
  { env: "WHATSAPP_INVITE_TEMPLATE", label: "הזמנת סוכן/ת לצוות" },
  { env: "WHATSAPP_OTP_TEMPLATE", label: "קוד אימות" },
  { env: "WHATSAPP_ALERT_TEMPLATE", label: "חיפוש שמור לגולשים" },
  { env: "WHATSAPP_MEETING_TEMPLATE", label: "אישור פגישה ללקוח/ה" },
  { env: "WHATSAPP_MEETING_REMINDER_TEMPLATE", label: "תזכורת פגישה ללקוח/ה", langEnv: "WHATSAPP_MEETING_TEMPLATE_LANG" },
  { env: "WHATSAPP_MEETING_FEEDBACK_TEMPLATE", label: "משוב אחרי סיור", langEnv: "WHATSAPP_MEETING_TEMPLATE_LANG" },
  { env: "WHATSAPP_SHOWCASE_TEMPLATE", label: "מיניסייט ללקוח/ה" },
  { env: "WHATSAPP_SHOWING_COORD_TEMPLATE", label: "תיאום ביקור בנכס" },
];

export type MetaTemplate = { name: string; status: string; language: string };
/** ‏problem ריק = תקין. ‏unset = הסוד לא מוגדר; המסד מחליט אם זו בעיה, לפי הודעות שנכשלו. */
export type TemplateResult = { key: string; label: string; problem: string | null; detail: string };

const STATUS_TEXT: Record<string, string> = {
  PENDING: "עוד ממתינה לאישור של Meta",
  IN_APPEAL: "בערעור ב-Meta",
  REJECTED: "נדחתה ב-Meta",
  PAUSED: "הושהתה ב-Meta בגלל דירוג איכות נמוך",
  DISABLED: "נחסמה ב-Meta",
};

export function evaluateTemplates(
  getEnv: (name: string) => string | undefined,
  live: MetaTemplate[],
): TemplateResult[] {
  return WA_TEMPLATES.map((spec) => {
    const name = getEnv(spec.env) || "";
    const row = (problem: string | null, detail: string): TemplateResult => ({
      key: spec.env,
      label: name ? `${spec.label} (${name})` : spec.label,
      problem,
      detail,
    });
    if (!name) return row("unset", `הסוד ${spec.env} לא מוגדר`);
    const lang = spec.lang ?? (getEnv(spec.langEnv ?? `${spec.env}_LANG`) || "he");
    const same = live.filter((t) => t.name === name);
    if (!same.length) return row("missing", "לא קיימת ב-Meta");
    const hit = same.find((t) => t.language === lang);
    if (!hit) {
      return row("language", `קיימת ב-Meta רק בשפה ${same.map((t) => t.language).join(", ")}, והקוד שולח ${lang}`);
    }
    if (hit.status === "APPROVED") return row(null, "פעילה");
    return row(hit.status.toLowerCase(), STATUS_TEXT[hit.status] ?? `בסטטוס ${hit.status} ב-Meta`);
  });
}

/** כל התבניות בחשבון. זורקת בכל כשל: "לא הצלחנו לבדוק" אינו "אין תבניות".
 *  לא MetaClient (meta-graph.ts): הוא של חשבון המודעות, וחותך רשימה ארוכה בשקט. */
export async function fetchTemplates(
  o: { token: string; wabaId: string; version: string; fetchFn?: typeof fetch },
): Promise<MetaTemplate[]> {
  if (!o.token) throw new Error("WHATSAPP_TOKEN לא מוגדר");
  const out: MetaTemplate[] = [];
  let after = "";
  for (let page = 0; page < 10; page++) {
    const url = new URL(`https://graph.facebook.com/${o.version}/${o.wabaId}/message_templates`);
    url.searchParams.set("fields", "name,status,language");
    url.searchParams.set("limit", "100");
    if (after) url.searchParams.set("after", after);
    const res = await (o.fetchFn ?? fetch)(url.toString(), {
      headers: { Authorization: `Bearer ${o.token}` },
      signal: AbortSignal.timeout(10_000),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(body?.data)) {
      const e = body?.error;
      throw new Error(`Meta ${res.status}${e?.code ? ` (#${e.code})` : ""}: ${String(e?.message ?? "תשובה לא צפויה").slice(0, 160)}`);
    }
    out.push(...body.data);
    after = body.paging?.next ? body.paging?.cursors?.after ?? "" : "";
    if (!after) {
      // חשבון בלי אף תבנית הוא מזהה או הרשאה שגויים, ולא 15 תבניות שנמחקו
      if (!out.length) throw new Error("Meta לא החזירה אף תבנית (מזהה חשבון או הרשאה)");
      return out;
    }
  }
  throw new Error("Meta החזירה יותר מדי דפים");
}
