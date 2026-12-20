// ניתוב מודל לגבריאלה של הסוכנים. ברירת המחדל כבויה: כל תור נשאר על המודל
// שבסוד (WHATSAPP_BOT_MODEL). דולק - תור פשוט על Sonnet 5.5, וכל השאר על
// המודל שבסוד. docs/platform-costs.md, "מעבר מודל".

export const GABRIELA_ROUTE_FLAG = "gabriela_sonnet_simple";
export const GABRIELA_SONNET = "claude-sonnet-5-5";

export type RouteReason =
  | "flag_off"
  | "simple"
  | "agreement_or_paid"
  | "write"
  | "multi_step"
  | "continuation"
  | "opus_required"
  | "sonnet_failure";

const AGREEMENT_OR_PAID =
  /הסכם|בלעדיות|חתימ|חוזה|ייפוי|סרטון|רילס|ארנק|חיוב|תשלום|זיכוי|עמלה|קטלוג|\bcma\b|דוח שוק|השוואת שוק/i;
// ף/פ ו-ן/נ: הציווי בזכר נגמר באות סופית ("תוסיף", "תעדכן"), ובנקבה לא ("תוסיפי").
const WRITE =
  /תוסיף|תוסיפ|תעדכן|תעדכנ|עדכן|עדכנ|תמחק|תמח|תכין|תכינ|הכן|הכינ|תפתח|תשלח|תפרסם|תפרסמ|תחייב|תבטל|תסגור|תוריד|תעביר|תשנה|תשני|תכניס|תרשו?מ|תקבע|תסמן|תיצור|תערוך|תערכ|תקים|תקימ|תעלה|תעלי|תתקנ|תתקן|תצרפ|תצרף|(^|\s)(צור|צרי|פתח|פתחי)([\s,.:!]|$)/;
// מודעה שהועברה כמו שהיא ("✍️למכירה דירה...") היא בקשה לפתוח נכס, גם בלי פועל.
const LISTING = /(^|[^\u05D0-\u05EA])(למכירה|להשכרה)/;
// "תזכיר לי..." נשאר פשוט בכוונה (ראו הבדיקה): ב-6-13.12 Sonnet קבע תזכורות נכון.
// הפעלים שנוספו ב-13.12 (‏תעבירי, תכניסי, תרשמי, תקבעי, צרי) וב-20.12 (‏תערכי, תקימי, תעלי,
// תתקני, תצרפי, פתחי) - מהודעות אמיתיות של סוכנים שהיו מגיעות ל-Sonnet ומשנות נתונים.
const MULTI = /וגם|ואז|אחר כך|בנוסף/;
const QUESTION = /[?？]|^(כמה|מה |מי |מתי |איפה |איזה |יש |האם |תראי|תראה|תציגי|תציג)/;

export function routeFlagValueOn(value: unknown): boolean {
  if (value == null || value === "") return false;
  const n = Number(value);
  return Number.isFinite(n) && n !== 0;
}

export function routeGabrielaModel(opts: {
  flagOn: boolean;
  productionModel: string;
  text: string;
  hasImage?: boolean;
  limitedTools?: boolean;
  sonnetFailed?: boolean;
}): { model: string; reason: RouteReason } {
  const production = opts.productionModel || "claude-opus-5";
  if (!opts.flagOn) return { model: production, reason: "flag_off" };
  if (opts.sonnetFailed) return { model: production, reason: "sonnet_failure" };
  if (opts.limitedTools || opts.hasImage) return { model: production, reason: "opus_required" };
  const text = opts.text.trim();
  if (!text) return { model: production, reason: "continuation" };
  if (AGREEMENT_OR_PAID.test(text)) return { model: production, reason: "agreement_or_paid" };
  if (WRITE.test(text)) return { model: production, reason: "write" };
  if (LISTING.test(text) && text.length > 60 && !QUESTION.test(text)) return { model: production, reason: "write" };
  if (MULTI.test(text) && text.length > 40) return { model: production, reason: "multi_step" };
  if (text.length <= 30 && !QUESTION.test(text)) return { model: production, reason: "continuation" };
  return { model: GABRIELA_SONNET, reason: "simple" };
}

// שרשרת PostgREST. any כדי שהלקוח של supabase-js ייכנס בלי להתאים לכל עומס הטיפוס.
type FlagDb = {
  from: (table: string) => {
    // deno-lint-ignore no-explicit-any
    select: (cols: string) => any;
  };
};

let flagCache: { at: number; on: boolean } | null = null;
const FLAG_TTL_MS = 5 * 60_000;

export function resetRouteFlagCache() {
  flagCache = null;
}

/** חסרה שורה, 0, או כשל קריאה: כבוי. כשל לא נשמר במטמון. */
export async function routeFlagOn(sb: FlagDb, now = Date.now()): Promise<boolean> {
  if (flagCache && now - flagCache.at < FLAG_TTL_MS) return flagCache.on;
  try {
    const { data, error } = await sb.from("pricing_config").select("value")
      .eq("key", GABRIELA_ROUTE_FLAG).maybeSingle();
    if (error) return false;
    const on = routeFlagValueOn(data?.value);
    flagCache = { at: now, on };
    return on;
  } catch {
    return false;
  }
}
