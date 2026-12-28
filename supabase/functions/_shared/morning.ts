import { type CardIdentity, cardIdentity, pickCardToken } from "./saved-card.ts";
import { isInternalEmail } from "./phone-signin.ts";
// ============================================================================
// לקוח ה-API של מורנינג (חשבונית ירוקה) — סליקה והפקת חשבוניות
//
// **כל מה שתלוי בשמות השדות של מורנינג נמצא בקובץ הזה ורק בו.**
// זה לא סגנון, זו החלטה מכוונת: התיעוד הרשמי של מורנינג לא היה נגיש בזמן
// הכתיבה, ולכן חלק מהשדות למטה מבוססים על מקורות משניים ועל דפוסים מקובלים
// ב-API הזה. הם מסומנים ב-‏`// ‼ לאימות` ומרוכזים כאן כדי שהתיקון, כשמפתחות
// ה-API יגיעו, יהיה בקובץ אחד ובלי לגעת בלוגיקה של הכסף.
//
// **סעיף האימות כבר אומת** מול התיעוד הרשמי (morning API Documentation
// 2.0.0) ואינו נושא עוד סימון. מה שנותר לאימות הוא גוף `/payments/form`
// ושליפת מצב התשלום.
//
// ‏wallet-topup ו-wallet-topup-callback לא יודעות שום דבר על מורנינג מלבד מה
// שהקובץ הזה חושף. אם מחר יחליפו ספק סליקה — זה הקובץ שנכתב מחדש.
//
// **קריאה חשובה על אימות:** ‏verifyPaymentByReference() קוראת בחזרה למורנינג במקום
// להאמין לגוף ה-webhook. גוף webhook הוא טקסט שכל אחד יכול לשלוח לכתובת
// ציבורית; תשובת ה-API מול המפתח הפרטי שלנו — לא. ההפרש בין השניים הוא
// ההפרש בין "מישהו טוען שהתשלום עבר" לבין "התשלום עבר".
// ============================================================================

const KEY_ID = Deno.env.get("MORNING_API_KEY_ID") || "";
const KEY_SECRET = Deno.env.get("MORNING_API_KEY_SECRET") || "";

// ברירת המחדל היא **סנדבוקס** בכוונה. סביבה שלא הוגדרה במפורש לא אמורה
// להתחיל לגבות כסף אמיתי מאף אחד; מעבר לפרודקשן הוא פעולה מודעת של מי
// שמגדיר/ה את הסוד, לא תוצאה של שכחה.
//
// ‏`www.greeninvoice.co.il/api` היא התשתית הישנה, ומ-14.10.2026 כל קריאה
// אליה נחסמת. הסוד נקבע ידנית ב-Supabase ואינו עובר ב-PR, ולכן ערך ישן בו
// היה מפיל את כל הסליקה בשקט מבחינת הקוד. במקום לסמוך על כך שעודכן -
// מתרגמים כאן לכתובת החדשה ומזהירים בלוג.
const OLD_API_HOST = /^https?:\/\/(www\.)?greeninvoice\.co\.il\//i;
const API_BASE_RAW = (Deno.env.get("MORNING_API_BASE") ||
  "https://sandbox.d.greeninvoice.co.il/api/v1").replace(/\/+$/, "");
const API_BASE = API_BASE_RAW.replace(OLD_API_HOST, "https://api.greeninvoice.co.il/");
if (API_BASE !== API_BASE_RAW) {
  console.warn("morning: MORNING_API_BASE points at the retired host - using",
    API_BASE, "instead. Update the secret in Supabase.");
}

// כתובת שרת האימות. **היא אינה `API_BASE`, וזו לא פליטת קולמוס:** האסימון
// מונפק מדומיין נפרד בעוד שקריאות ה-API עצמן הולכות ל-greeninvoice. שני
// שמות מותג לאותה חברה, ושתי כתובות שונות באותו מסלול. מי שמניח/ה שיש כאן
// דומיין אחד מקבל/ת 401 שנראה בדיוק כמו "המפתחות שגויים".
//
// ארבעה דומיינים, ואף אחד מהם אינו נגזר מהאחר:
//
//   API  פרודקשן   api.greeninvoice.co.il/api/v1
//   API  סנדבוקס   sandbox.d.greeninvoice.co.il/api/v1
//   אימות פרודקשן  api.morning.co
//   אימות סנדבוקס  api.sandbox.morning.dev      ← שימו לב: ‎.dev, לא ‎.co
//
// **ברירת המחדל נגזרת מ-`API_BASE` ולא נקבעת בנפרד.** אסימון סנדבוקס מול
// API של פרודקשן (או ההפך) נכשל ב-401 סתום, וזו טעות שקל מאוד לעשות
// כשמעבירים סביבה — משנים סוד אחד ושוכחים את השני. כאן יש סוד אחד שקובע,
// ו-`MORNING_AUTH_BASE` נשאר כמוצא אחרון אם מורנינג ישנו כתובת.
const AUTH_BASE = (Deno.env.get("MORNING_AUTH_BASE") ||
  (API_BASE.includes("sandbox")
    ? "https://api.sandbox.morning.dev"
    : "https://api.morning.co")).replace(/\/+$/, "");

// מזהה תוסף הסליקה בחשבון. חובה לחשבונות עם יותר מתוסף אחד; אופציונלי
// כשיש רק אחד, ואז מורנינג בוחר/ת בו לבד.
const PLUGIN_ID = Deno.env.get("MORNING_PLUGIN_ID") || "";

export function morningConfigured(): boolean {
  return Boolean(KEY_ID && KEY_SECRET);
}

// ‏2600 של מורנינג אינו כשל רגעי אלא **הגדרה חסרה**: לחשבון אין מסוף סליקה
// פעיל, ונקודת הקצה של טופס התשלום סגורה בפניו. ההבדל חשוב למי שרואה את
// ההודעה — "נסו שוב" הוא עצה שלא יכולה לעבוד, והכישלון יחזור זהה בכל ניסיון
// עד שיופעל מסוף. זה קרה בהקמת הסנדבוקס, וזה יקרה שוב בהקמת הפרודקשן.
//
// הזיהוי יושב כאן ולא בקוראות, כי מספר השגיאה הוא פרט של מורנינג — ובקובץ
// הזה, לפי ההערה בראשו, מרוכז כל מה שתלוי בה.
export function isTerminalMissing(err: unknown): boolean {
  // ‏regex ולא includes: רווח אחרי הנקודתיים הוא הבדל עיצוב ב-JSON של הצד
  // השני, ולא סיבה להחמיץ את הקוד. ‏\b מונע התאמה ל-26001.
  return /"errorCode"\s*:\s*2600\b/.test(String(err ?? ""));
}

export function morningEnvLabel(): string {
  return API_BASE.includes("sandbox") ? "sandbox" : "production";
}

// ---------------------------------------------------------------------------
// אסימון הגישה
//
// ה-JWT של מורנינג קצר-מועד ונוצר מחדש מהמפתחות. הוא **לא נשמר במסד** —
// אין סיבה לאחסן סוד שאפשר לייצר מחדש בקריאה אחת. המטמון כאן הוא ברמת
// ה-isolate בלבד: הוא חוסך קריאה כשאותה פונקציה מטפלת בכמה בקשות ברצף,
// ונעלם עם ה-isolate. שוליים של דקה לפני התפוגה כדי שלא נשלח טוקן שפג
// בדיוק בדרך.
// ---------------------------------------------------------------------------
let cachedToken: { token: string; expiresAt: number } | null = null;

export async function morningToken(): Promise<{ token?: string; error?: string }> {
  if (!morningConfigured()) return { error: "morning_not_configured" };
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return { token: cachedToken.token };
  }

  let res: Response;
  try {
    res = await fetch(`${AUTH_BASE}/idp/v1/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // ‏OAuth 2.0 client credentials, לפי עדכון התשתית של יוני 2026. שמות
      // השדות הם של התקן (`client_id`/`client_secret`) ולא `id`/`secret`
      // שהיו במבנה הישן.
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: KEY_ID,
        client_secret: KEY_SECRET,
      }),
    });
  } catch (err) {
    return { error: `morning_network: ${(err as Error).message}` };
  }

  const raw = await res.text();
  if (!res.ok) return { error: `morning_auth_failed: ${res.status} ${raw.slice(0, 200)}` };

  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return { error: "morning_auth_bad_json" };
  }

  // הבקשה ב-snake_case של תקן OAuth, **והתשובה ב-camelCase של מורנינג**.
  // זה לא עקבי וזה בתיעוד: ‏`accessToken`, ‏`tokenType`, ‏`expiresAt`.
  const token = body?.accessToken;
  if (!token) return { error: "morning_auth_no_token" };

  // ‏`expiresAt` הוא Unix timestamp בשניות — נקודת זמן, לא משך. האסימון תקף
  // שעה. אם השדה לא הגיע נופלים ל-55 דקות, שמרני מול השעה המתועדת.
  const expiresAtSec = Number(body?.expiresAt);
  cachedToken = {
    token,
    expiresAt: Number.isFinite(expiresAtSec) && expiresAtSec > 0
      ? expiresAtSec * 1000
      : Date.now() + 55 * 60_000,
  };
  return { token };
}

// ---------------------------------------------------------------------------
// יצירת טופס תשלום מתארח
//
// מחזיר כתובת שאליה מפנים את הסוכן/ת. פרטי הכרטיס נמסרים אצל מורנינג ואינם
// עוברים דרכנו בשום שלב — זו הסיבה המרכזית לבחור בטופס מתארח ולא בשדות
// אשראי משלנו: מה שלא עובר אצלנו, גם לא יכול לדלוף מאיתנו.
// ---------------------------------------------------------------------------

// ‏`url` בתשובה הוא **אובייקט** `{origin, he, en}` ולא מחרוזת — כך בתיעוד
// הרשמי. ‏`String()` על אובייקט מחזיר "[object Object]", כלומר הסוכן/ת
// הייתה מגיעה לכתובת שבורה אחרי שהשורה כבר נפתחה כ-pending. עברית ראשונה
// כי האתר עברי; ‏origin ואנגלית כנפילה חזרה. מחרוזת מטופלת גם היא, למקרה
// שנקודת קצה אחרת מחזירה את הצורה הישנה.
function pickUrl(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const shape = value as Record<string, unknown>;
    for (const key of ["he", "origin", "en"]) {
      const candidate = shape[key];
      if (typeof candidate === "string" && candidate) return candidate;
    }
  }
  return "";
}
export type PaymentFormRequest = {
  amount: number;
  description: string;
  clientName: string;
  clientEmail?: string | null;
  /** ‏ח.פ / ע.מ, אם נמסר בעמוד התשלום. מה שהופך את המסמך לחשבונית לעסק. */
  clientTaxId?: string | null;
  /** טלפון ב-E.164, מעמוד התשלום. */
  clientPhone?: string | null;
  /** קוד מדינה דו-אותי (ISO 3166-1 alpha-2), מעמוד התשלום. */
  clientCountry?: string | null;
  successUrl: string;
  failureUrl: string;
  notifyUrl: string;
  /** מזהה הטעינה שלנו. חוזר אלינו ב-webhook וקושר את התשלום לשורה במסד. */
  reference: string;
  /** מייל הכניסה. כשהכרטיס נשמר הוא **היחיד** על המסמך, כדי שכתובת שהוקלדה לא תאחד
   *  במורנינג את הלקוח/ה הזה/ו עם בעל/ת הכתובת. הכרטיס עצמו מזוהה ב-saved-card.ts. */
  renewEmail?: string | null;
  /** לבקש ממורנינג לשמור את הכרטיס לחיוב חודשי. ראו SAVE_CARD_FIELDS. */
  saveCard?: boolean;
  /** מספר תשלומים מרבי בכרטיס אשראי (ברירת מחדל 1). תשלומים רגילים ללא ריבית ללקוח/ה;
   *  התקרה במסוף מורנינג חייבת להיות לפחות זה (נקבעה ל-3, 15.11.2026). */
  maxPayments?: number;
};

export type PaymentFormResult =
  | { ok: true; formId: string; url: string }
  | { ok: false; error: string };

// ---------------------------------------------------------------------------
// פרטי הלקוח/ה לחשבונית, מתוך גוף הבקשה
//
// עמוד התשלום אוסף שם פרטי, שם משפחה, טלפון, מדינה, שם עסק ו-ח.פ — דרישת
// חברת הסליקה מעמוד צ'קאאוט — וכל אלה מקומם על החשבונית. הם נכונים יותר
// מ-display_name של הפרופיל, שהוא כינוי תצוגה ועשוי להיות "משרד כהן" או שם
// פרטי בלבד.
//
// **אלה, והמייל לחשבונית (formEmail ב-contact-email.ts), השדות היחידים שמותר להם להגיע מהדפדפן.** הסכום, המסלול והזכאות
// נקבעים בשרת בלבד ולעולם לא מגוף הבקשה — ההפרדה הזו היא מה שמונע מטופס
// לקבוע כמה נגבה.
//
// הניקוי אינו קישוט: אלה שדות טקסט חופשי שנשלחים לצד שלישי ומודפסים במסמך.
// שורה אחת, רווחים מכווצים, אורך סביר, ובטלפון וב-ח.פ ספרות בלבד.
// ---------------------------------------------------------------------------
type ClientDetails = {
  clientName: string;
  clientTaxId: string | null;
  clientPhone: string | null;
  clientCountry: string | null;
};

export function clientFrom(body: unknown, fallbackName?: string | null): ClientDetails {
  const b = (body ?? {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) =>
    typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

  // שם העסק גובר על השם הפרטי: כשיש ח.פ, החשבונית היא לעסק ולא לאדם.
  const person = text(b.client_name, 100);
  const business = text(b.client_business, 100);
  const taxId = text(b.client_tax_id, 20).replace(/\D/g, "");
  const phone = text(b.client_phone, 25).replace(/[^\d+]/g, "");
  const country = text(b.client_country, 2).toUpperCase();

  return {
    clientName: (business || person) || (fallbackName || "").trim() || "סוכן/ת",
    clientTaxId: taxId || null,
    clientPhone: phone || null,
    clientCountry: /^[A-Z]{2}$/.test(country) ? country : null,
  };
}

export async function createPaymentForm(req: PaymentFormRequest): Promise<PaymentFormResult> {
  const auth = await morningToken();
  if (!auth.token) return { ok: false, error: auth.error ?? "morning_not_configured" };

  // **מאומת מול התיעוד הרשמי** (developers.morning.co/api, Get Payment Form):
  //   type 320   = חשבונית מס/קבלה (הפקה אוטומטית עם סיום התשלום)
  //   vatType 0  = ברירת מחדל **לפי סוג העסק** — ולא "כולל מע"מ", כפי
  //                שנכתב כאן בטעות כשהתיעוד לא היה נגיש
  //   group 100  = כרטיס אשראי (110=PayPal, 120=Bit, 150/160=Google/Apple Pay)
  //   income     = אופציונלי; בלעדיו נוצרת שורה אחת מ-description ו-amount
  //   client     = ‏taxId/phone/country הם שמות השדות המתועדים
  //
  // הגידור ב-buildPayload נשאר בכל זאת: שם שדה שגוי ב-client מפיל את
  // **פתיחת התשלום כולה** ולא רק את השדה, וניסיון שנדחה חוזר מיד בלעדיהם.
  // תיעוד מאומת מקטין את הסיכון, לא מבטל אותו.
  //
  // ---------------------------------------------------------------------
  // **‏`income` לא נשלח, וזו החלטה על נתיב הכסף.**
  //
  // עד כה נשלחה שורת income אחת עם `price: req.amount`. שתי דוגמאות
  // נפרדות בתיעוד מראות ש-`price` בשורת income הוא **לפני מע״מ**:
  //
  //     price 300  →  vat 54  →  amountTotal 354
  //
  // המחירים שלנו ב-`pricing_config` כוללים מע״מ, ולכן טעינה של ‎₪100
  // הייתה נגבית ‎₪118 ומנוי שנתי של Elite ‎₪11,400 היה נגבה ‎₪13,452.
  //
  // התיעוד פותר את זה בלי חישוב: ‏`amount` מוגדר כ"הסכום שהלקוח/ה צריך/ה
  // לשלם", ו-income אופציונלי — בלעדיו מורנינג בונה את השורה בעצמה מה-
  // ‏`description` ומה-`amount`, ופירוק המע״מ נעשה אצלה ונכון.
  //
  // חלוקה ב-1.18 מצידנו הייתה גרועה יותר: ‎₪100 נטו הם 84.7458, העיגול
  // נעשה אצל מורנינג, והתוצאה עלולה לחזור ‎₪100.01 — ואז השוואת הסכום
  // ב-`complete_wallet_topup` מפילה **טעינה תקינה**.
  //
  // בונוס: שליחת `amount` ו-`income[].price` יחד היא בדיוק המצב שטבלת
  // השגיאות מכנה `2422 — חוסר התאמה בין סכום התקבולים לסכום התשלומים`.
  // ---------------------------------------------------------------------
  const invoiceTo = req.saveCard && SAVE_CARD_FIELDS && req.renewEmail ? req.renewEmail : req.clientEmail;
  const buildPayload = (withClientExtras: boolean): Record<string, unknown> => ({
    description: req.description,
    type: 320,
    lang: "he",
    currency: "ILS",
    vatType: 0,
    amount: req.amount,
    maxPayments: Math.min(Math.max(Math.floor(req.maxPayments ?? 1), 1), 12),
    group: 100,
    client: {
      name: req.clientName,
      ...(invoiceEmail(invoiceTo) ? { emails: [invoiceTo] } : {}),
      ...(withClientExtras
        ? {
          ...(req.clientTaxId ? { taxId: req.clientTaxId } : {}),
          ...(req.clientPhone ? { phone: req.clientPhone } : {}),
          ...(req.clientCountry ? { country: req.clientCountry } : {}),
        }
        : {}),
    },
    successUrl: req.successUrl,
    failureUrl: req.failureUrl,
    notifyUrl: req.notifyUrl,
    // ‏`custom` הוא השדה **המתועד** לכך: "Custom data echoed back to your
    // success / failure / notify URLs, such as an internal order ID". זה מה
    // שמחבר תשלום לשורה שלנו — בלעדיו היינו מנחשים לפי סכום וזמן, וזה לא
    // ניחוש שעושים על כסף.
    //
    // ‏`remarks` נשאר **בנוסף** ולא במקום: הוא מה שעבד עד היום, ו-webhook
    // אמיתי אחד עוד לא נצפה. להחליף שדה בנתיב הכסף על סמך תיעוד בלבד, בלי
    // לראות תשובה אחת, זה בדיוק סוג ההימור שאסור כאן. כששניהם נשלחים,
    // ‏extractReference תמצא את המזהה בכל מקרה.
    custom: req.reference,
    remarks: req.reference,
    ...(PLUGIN_ID ? { pluginId: PLUGIN_ID } : {}),
    // שמירת הכרטיס — רק כשהשדה ידוע. ראו SAVE_CARD_FIELDS למטה.
    ...(req.saveCard && SAVE_CARD_FIELDS ? SAVE_CARD_FIELDS : {}),
  });

  const post = async (payload: Record<string, unknown>) =>
    await fetch(`${API_BASE}/payments/form`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${auth.token}`,
      },
      body: JSON.stringify(payload),
    });

  const hasExtras = Boolean(req.clientTaxId || req.clientPhone || req.clientCountry);
  let res: Response;
  try {
    res = await post(buildPayload(hasExtras));
    // דחייה בטווח 4xx על בקשה שנשאה שדות שטרם אומתו: מנסים פעם אחת בלי
    // אותם שדות. עדיף חשבונית בלי ח.פ מאשר תשלום שלא נפתח — ומי שקורא/ת
    // את הלוג רואה בדיוק מה נדחה ומה תוקן.
    if (!res.ok && hasExtras && res.status >= 400 && res.status < 500) {
      console.warn("morning: client extras rejected, retrying without them",
        res.status, (await res.clone().text()).slice(0, 300));
      res = await post(buildPayload(false));
    }
  } catch (err) {
    return { ok: false, error: `morning_network: ${(err as Error).message}` };
  }

  const raw = await res.text();
  if (!res.ok) return { ok: false, error: `morning_form_failed: ${res.status} ${raw.slice(0, 300)}` };

  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return { ok: false, error: "morning_form_bad_json" };
  }

  if (body?.errorCode) {
    return { ok: false, error: `morning_error ${body.errorCode}: ${String(body.errorMessage ?? "").slice(0, 200)}` };
  }

  const url = pickUrl(body?.url ?? body?.paymentUrl);
  // התשובה המתועדת אינה נושאת מזהה, ולכן formId ריק הוא המצב הרגיל. האימות
  // אינו נשען עליו — ראו verifyPaymentByReference.
  const formId = body?.id ?? body?.formId ?? "";
  if (!url) return { ok: false, error: "morning_form_no_url" };

  return { ok: true, formId: String(formId), url };
}

// ---------------------------------------------------------------------------
// אימות תשלום מול מורנינג
//
// **זו הפונקציה שקובעת אם מזכים ארנק.** היא נקראת משני מקומות — מה-webhook
// ומה-reconcile — ובשניהם עם אותה שאלה: מה מורנינג אומר/ת שקרה, לא מה הקורא
// טוען שקרה.
//
// ההחזרה `paid: false` אינה שגיאה. היא תשובה לגיטימית שמשמעותה "עדיין לא"
// או "לא יקרה", והקורא הוא שמחליט מה לעשות איתה.
// ---------------------------------------------------------------------------
export type PaymentStatus = {
  ok: boolean;
  /** ‏true רק כשמורנינג מאשר/ת שהעסקה נגבתה. */
  paid: boolean;
  /** הסכום שנגבה בפועל, לפי מורנינג. מושווה מול מה שאנחנו רשמנו. */
  amount: number | null;
  transactionId: string | null;
  documentId: string | null;
  pdfUrl: string | null;
  error?: string;
  raw?: string;
};

// ---------------------------------------------------------------------------
// האימות עובר דרך **המסמך**, לא דרך הטופס
//
// הגרסה הקודמת קראה ל-`GET /payments/{formId}`, ושני הדברים לא התקיימו:
// תשובת `/payments/form` אינה מחזירה `id`, ונקודת הקצה הזו אינה קיימת. זה
// התפוצץ בתשלום האמיתי הראשון (24.9.2026): הכרטיס חויב ‎₪100, ה-webhook הגיע,
// והשורה נסגרה כ-`no_provider_form_id` בלי שאיש שאל את מורנינג.
//
// מה שכן קיים: תשלום שעבר מפיק **חשבונית מס/קבלה (320)**, ועליה מודפס
// ה-`remarks` שלנו — מזהה השורה. ‏`POST /documents/search` מחזיר את המסמכים,
// ומסמך 320 שנושא את המזהה שלנו הוא הראיה שהתשלום נגבה. זו עדיין תשובת ה-API
// מול המפתח שלנו, לא גוף ה-webhook.
//
// ההתאמה למזהה נעשית על **כל** המסמך כמחרוזת ולא על שדה בשם מסוים: ‏UUID
// אינו יכול להופיע במקרה, וכך שם שדה שונה ממה שציפינו (`remarks`, ‏`custom`,
// ‏`description`) אינו מפיל תשלום אמיתי. הסכום מושווה בנפרד, גם כאן וגם שוב
// בתוך complete_wallet_topup.
// ---------------------------------------------------------------------------
export async function verifyPaymentByReference(
  reference: string,
  since: string | null,
): Promise<PaymentStatus> {
  const empty = { paid: false, amount: null, transactionId: null, documentId: null, pdfUrl: null };
  const from = since ? Date.parse(since) : Date.now();
  const found = await searchDocuments("/documents/search", Number.isFinite(from) ? from : Date.now(), Date.now(),
    (body) => findDocumentByReference(body, reference));
  if (!found.ok) return { ok: false, ...empty, error: found.error, raw: found.raw };
  if (!found.doc) return { ok: true, ...empty };

  // מה שהגיע בפועל נרשם, כדי שהתשובה האמיתית הראשונה תהיה בלוג ולא בניחוש.
  console.log("morning: matched document", JSON.stringify(found.doc).slice(0, 800));
  return { ok: true, ...readDocumentShape(found.doc) };
}

/** מסמכי 320 בטווח, עמוד אחר עמוד, עד הראשון ש-`match` מוצאת. ‏doc: null = עברנו על כולם ואין. */
async function searchDocuments(
  path: "/documents/search" | "/documents/payments/search",
  fromMs: number,
  toMs: number,
  // deno-lint-ignore no-explicit-any
  match: (body: any) => any | null,
): Promise<
  // deno-lint-ignore no-explicit-any
  { ok: true; doc: any | null } | { ok: false; error: string; raw?: string }
> {
  const auth = await morningToken();
  if (!auth.token) return { ok: false, error: auth.error ?? "morning_not_configured" };

  // יום אחד לכל כיוון: ‏documentDate של מורנינג הוא תאריך ישראלי, ו-created_at
  // שלנו ב-UTC. חלון רחב מעט אינו מסוכן — ההתאמה היא לפי UUID.
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const MAX_PAGES = 20;
  for (let page = 1; page <= MAX_PAGES; page++) {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${auth.token}`,
        },
        body: JSON.stringify({
          page,
          pageSize: 100,
          type: [320],
          fromDate: day(fromMs - 86_400_000),
          toDate: day(toMs + 86_400_000),
        }),
      });
    } catch (err) {
      return { ok: false, error: `morning_network: ${(err as Error).message}` };
    }

    const raw = await res.text();
    if (!res.ok) return { ok: false, error: `morning_search_failed: ${res.status}`, raw: raw.slice(0, 300) };
    // deno-lint-ignore no-explicit-any
    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      return { ok: false, error: "morning_search_bad_json" };
    }
    const doc = match(body);
    if (doc) return { ok: true, doc };
    if (!(Number(body?.pages) > page)) return { ok: true, doc: null };
  }
  return { ok: false, error: "morning_search_too_many_pages" };
}

// ---------------------------------------------------------------------------
// קריאת צורת התשובה
//
// מופרד מהקריאה לרשת כדי שיהיה אפשר להריץ עליו בדיקה עם תשובה אמיתית
// שהודבקה, בלי לקרוא לרשת. הוא לא מקבל החלטות ולא נוגע במסד; הוא רק מתרגם
// צורה אחת לאחרת.
// ---------------------------------------------------------------------------
export function findDocumentByReference(body: any, reference: string): any | null {
  const items: any[] = Array.isArray(body) ? body
    : Array.isArray(body?.items) ? body.items
    : Array.isArray(body?.data) ? body.data
    : Array.isArray(body?.documents) ? body.documents
    : [];
  const needle = reference.toLowerCase();
  return items.find((item) => JSON.stringify(item ?? {}).toLowerCase().includes(needle)) ?? null;
}

export function readDocumentShape(doc: any): Omit<PaymentStatus, "ok" | "error" | "raw"> {
  const num = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const str = (v: unknown): string | null =>
    v === null || v === undefined || v === "" ? null : String(v);

  // מסמך 320 הוא **קבלה** — הוא נוצר רק כשהתשלום נגבה. מה שפוסל אותו הוא
  // ביטול: ‏3 = מבטל, ‏4 = בוטל (טבלת ה-status של /documents/search).
  const status = Number(doc?.status);
  const cancelled = status === 3 || status === 4;
  const payment = Array.isArray(doc?.payment) ? doc.payment[0] : null;

  return {
    // החיפוש כבר מסונן ל-320; שדה type חסר אינו סיבה לפסול.
    paid: (doc?.type === undefined || Number(doc.type) === 320) && !cancelled,
    amount: num(doc?.amount ?? doc?.amountTotal ?? doc?.total),
    transactionId: str(payment?.transactionId ?? payment?.id ?? null),
    documentId: str(doc?.id),
    pdfUrl: pickUrl(doc?.url) || null,
  };
}

// ---------------------------------------------------------------------------
// חילוץ המזהה שלנו מגוף ה-webhook
//
// גוף ה-webhook הוא **קלט לא מהימן** ומשמש כאן למטרה אחת בלבד: להצביע על
// השורה שצריך לבדוק. שום ערך ממנו לא נכנס למסד ולא משפיע על סכום — האימות
// עצמו נעשה ב-verifyPaymentByReference מול ה-API. לכן גם אין סיכון בכך שאנחנו קוראים
// ממנו כמה שדות אפשריים.
// ---------------------------------------------------------------------------
export function extractReference(body: any): { topupId: string | null; formId: string | null } {
  const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  // ‏`custom` הוא השדה המתועד שחוזר ל-notifyUrl, והוא ראשון ברשימה. השאר
  // נשארים כרשת ביטחון: הם עלו מניחוש מגודר לפני שהתיעוד היה נגיש, והם
  // עולים כלום. ‏webhook אמיתי אחד יאפשר לקצר את הרשימה לשדה אחד.
  const candidates = [
    body?.custom, body?.custom?.topupId, body?.remarks, body?.reference,
    body?.data?.remarks, body?.payment?.remarks,
  ];
  let topupId: string | null = null;
  for (const c of candidates) {
    const m = typeof c === "string" ? c.match(uuidRe) : null;
    if (m) { topupId = m[0]; break; }
  }

  const formId = body?.id ?? body?.formId ?? body?.paymentId ?? body?.data?.id ?? null;
  return { topupId, formId: formId ? String(formId) : null };
}

/**
 * האם לשלוח את החשבונית למייל הזה. כתובת פנימית של חשבון שנפתח בכניסה עם הנייד
 * (‏_shared/phone-signin.ts) אינה תיבת דואר, ולכן בלי `emails` בכלל - זו נקודת
 * היציאה השנייה של מייל, אחרי platform-mail.
 */
function invoiceEmail(email: string | null | undefined): email is string {
  return !!email && !isInternalEmail(email);
}

export function corsHeaders() {
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };
}

export function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: corsHeaders() });
}

// השוואה בזמן קבוע, מאותו טעם כמו ב-cron-auth.ts: ‏=== יוצא בתו הראשון
// שנבדל, וזמן התשובה מדליף כמה תווים נוחשו נכון.
export function secretsMatch(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ===========================================================================
// כרטיס שמור — החיוב החודשי של בעלי מקצוע
//
// ‼ **שום דבר בסעיף הזה טרם נוסה מול מורנינג.** גוף החיפוש והחיוב נכתבו לפי התיעוד
// הרשמי (‏developers.morning.co/docs/openapi.bundled.json, ‏28.12.2026). מה שאינו מופיע
// בתיעוד: **איזה שדה ב-`/payments/form` מורה לשמור את הכרטיס**.
//
// לכן שלוש הגנות, ואף אחת מהן אינה ניחוש שנכנס לכסף:
//
//   1. השדה ששומר את הכרטיס **אינו כתוב בקוד**. הוא נקרא מהסוד
//      ‏MORNING_SAVE_CARD_FIELDS (JSON, למשל `{"<שם השדה>": true}`), ונשלח
//      רק כשהוא מוגדר. בלעדיו הטופס נשלח בדיוק כמו היום.
//   2. החיוב עצמו נעול במתג `pricing_config.recurring_charging_enabled`,
//      שנולד כבוי (‏20270106090000_professional_auto_renew.sql).
//   3. גם כשמורנינג עונה "הצליח", ההזמנה נסגרת רק אחרי שמסמך ה-320 נמצא ב-
//      ‏verifyPaymentByReference — אותו אימות של כל תשלום אחר באתר.
//
// כל תשובה נרשמת ללוג (מפתחות ומזהים, לא פרטי כרטיס), כדי שהחיוב הראשון
// בסנדבוקס יגלה את הצורה האמיתית ולא נצטרך לנחש אותה.
// ===========================================================================
const SAVE_CARD_FIELDS: Record<string, unknown> | null = (() => {
  const raw = Deno.env.get("MORNING_SAVE_CARD_FIELDS");
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    console.error("morning: MORNING_SAVE_CARD_FIELDS is not valid JSON - ignored");
    return null;
  }
})();

export function saveCardConfigured(): boolean {
  return SAVE_CARD_FIELDS !== null;
}

async function morningPost(path: string, payload: unknown): Promise<
  { ok: true; status: number; body: any } | { ok: false; status: number | null; error: string }
> {
  const auth = await morningToken();
  if (!auth.token) return { ok: false, status: null, error: auth.error ?? "morning_not_configured" };
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${auth.token}` },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    return { ok: false, status: null, error: `morning_network: ${(err as Error).message}` };
  }
  const raw = await res.text();
  let body: any = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { /* נשאר null */ }
  if (!res.ok) {
    return { ok: false, status: res.status, error: `morning_${res.status}: ${raw.slice(0, 300)}` };
  }
  return { ok: true, status: res.status, body };
}

/**
 * הכרטיס השמור שאיתו שולמה ההזמנה המקורית, או null. הכללים ב-saved-card.ts.
 * ‏ok: false = לא הצלחנו לברר (כולל מסמך שלא נמצא), ולא "אין כרטיס".
 */
export async function findCardToken(order: { id: string; created_at: string; completed_at: string }): Promise<
  { ok: true; token: string | null } | { ok: false; error: string }
> {
  const from = Date.parse(order.created_at);
  const to = Date.parse(order.completed_at);
  const invoice = await searchDocuments("/documents/search", from, to, (b) => findDocumentByReference(b, order.id));
  if (!invoice.ok) return { ok: false, error: invoice.error };
  if (!invoice.doc?.id) return { ok: false, error: "original_document_not_found" };
  // ספרות הכרטיס מתועדות רק בחיפוש התשלומים, ולא ב-/documents/search
  const paid = await searchDocuments("/documents/payments/search", from, to, (b) =>
    // deno-lint-ignore no-explicit-any
    (b?.items ?? []).find((d: any) => d?.id === invoice.doc.id) ?? null);
  if (!paid.ok) return { ok: false, error: paid.error };
  if (!paid.doc) return { ok: false, error: "original_payment_not_found" };
  const who: CardIdentity | null = cardIdentity(paid.doc);
  if (!who) {
    console.error("morning: no card identity on the original payment", JSON.stringify({
      document: invoice.doc.id,
      paymentKeys: Object.keys(paid.doc.payment?.[0] ?? {}),
    }));
    return { ok: true, token: null };
  }
  const r = await morningPost("/payments/tokens/search", {
    externalKey: who.clientId, paymentNumber: who.last4, page: 1, pageSize: 25,
  });
  if (!r.ok) return { ok: false, error: r.error };
  const token = pickCardToken(r.body?.items, who, to / 1000);
  console.log("morning: token search", JSON.stringify({ count: r.body?.items?.length ?? null, matched: !!token }));
  return { ok: true, token };
}

export type TokenChargeResult =
  /** מורנינג אישר/ה שהחיוב עבר. עדיין מאמתים מול המסמך לפני שסוגרים. */
  | { outcome: "charged"; transactionId: string | null }
  /** דחייה ודאית (4xx או errorCode): הכרטיס לא חויב. */
  | { outcome: "declined"; error: string }
  /** לא ידוע אם חויב (רשת, 5xx). **לא סוגרים את ההזמנה** — ה-reconcile יכריע. */
  | { outcome: "unknown"; error: string };

/**
 * חיוב כרטיס שמור.
 * הגוף לפי התיעוד (Charge Credit Card Token), וטרם נוסה בחיוב אמיתי. אין בו `client` ולא
 * `custom`: המסמך יוצא ללקוח/ה שהכרטיס שלו/ה, ו-`remarks` הוא מה שמחבר אותו להזמנה שלנו.
 */
export async function chargeCardToken(
  tokenId: string,
  req: { amount: number; description: string; reference: string },
): Promise<TokenChargeResult> {
  const r = await morningPost(`/payments/tokens/${encodeURIComponent(tokenId)}/charge`, {
    description: req.description,
    type: 320,
    lang: "he",
    currency: "ILS",
    vatType: 0,
    amount: req.amount,
    maxPayments: 1,
    remarks: req.reference,
  });

  if (!r.ok) {
    // ‏4xx = הבקשה נדחתה ולא בוצע חיוב. כל השאר — אין לדעת.
    if (r.status !== null && r.status >= 400 && r.status < 500) {
      return { outcome: "declined", error: r.error };
    }
    return { outcome: "unknown", error: r.error };
  }

  console.log("morning: token charge", JSON.stringify({
    keys: r.body && typeof r.body === "object" ? Object.keys(r.body) : typeof r.body,
    errorCode: r.body?.errorCode ?? null,
  }));
  if (r.body?.errorCode) {
    return { outcome: "declined", error: `morning_error ${r.body.errorCode}: ${String(r.body.errorMessage ?? "").slice(0, 200)}` };
  }
  const tx = r.body?.transactionId ?? null;   // ‏id הוא מזהה המסמך
  return { outcome: "charged", transactionId: tx ? String(tx) : null };
}
