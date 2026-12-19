/* ============================================================================
   דף הבדיקה התכנונית (/plan) - הסיכום שנשמר, בלי רשת

   ‏planning-link מקבלת רשומה מהדפדפן - קלט זר - ושומרת ממנה סיכום.
   נבדק: קישור רק למבא"ת, מספרים לא תקינים נזרקים, הייעוד של המגרש קודם.

       node --experimental-strip-types scripts/planning_link_test.ts

   ‏docs/govmap.md, "דף הבדיקה".
   ========================================================================== */
import { summarize, targetLabel } from "../supabase/functions/planning-link/summary.ts";
import { cleanBuilt, cleanSheet, MISSING_KEYS, RIGHT_UNITS } from "../supabase/functions/_shared/planning-sheet-clean.ts";
import { MAX_INTAKE_BYTES, pickParcel } from "../supabase/functions/whatsapp-webhook/planning-sheet-intake.ts";
import { PLANNING_BUTTON_LABEL } from "../supabase/functions/whatsapp-webhook/planning-button.ts";
import { asksRights, builtFromCaption, builtSqm, rightsAnswer } from "../supabase/functions/whatsapp-webhook/planning-sheet-answer.ts";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

let fail = 0;
const ok = (name: string, cond: unknown) => {
  console.log((cond ? "✓ " : "✗ ") + name);
  if (!cond) fail++;
};

// ‏GovmapLookup.addressRecord - דפנה 4 עפולה, בקיצור
const REC = {
  gush: "16746", helka: "147", parcel_area_sqm: 512.4, parcel_status: "מוסדר",
  land_use_designation: "מגורים א", pin_source: "address", lat: 32.61, lng: 35.29,
  applicable_plans: [{ number: "ג/20010", date: "2015-01-01" }],
  govmap_plans: [
    { number: "תמא/ 15/ ג/ סעיף-77-78", name: "שדה תעופה משלים בנבטים", kind: "הודעה על הכנת תוכנית (סעיף 77-78)",
      stage: "notice", notice: true, url: "https://mavat.iplan.gov.il/SV4/1/99005336124/310", designation: "מגבלות בניה ופיתוח" },
    { number: "215-0898114", name: "תכנית מתאר כוללנית עפולה", kind: "תכנית כוללנית", stage: "approved",
      notice: false, url: "javascript:alert(1)", designation: "מגורים" },
  ],
};

const s = summarize(REC)!;
ok("גוש, חלקה ושטח", s.gush === "16746" && s.helka === "147" && s.area_sqm === 512);
ok("הייעוד של המגרש קודם לייעוד התוכנית", s.designation === "מגורים א");
ok("קישור שאינו למבא\"ת נזרק", s.plans[1].url === null && s.plans[0].url !== null);
ok("גוש לא מספרי נזרק", summarize({ ...REC, gush: "16746; drop" })!.gush === null);
ok("בלי ייעוד מגרש - של התוכנית המאושרת, לא של ההודעה",
  summarize({ ...REC, land_use_designation: null })!.designation === "מגורים");
ok("רשומה ריקה / מערך / null -> לא נמצא", summarize(null) === null && summarize([]) === null);
ok("עד 8 תוכניות", summarize({ ...REC, govmap_plans: Array(20).fill(REC.govmap_plans[1]) })!.plans.length === 8);

ok("תווית כתובת", targetLabel({ city: "עפולה", street: "דפנה", house_number: "4" }) === "דפנה 4, עפולה");
ok("תווית גוש/חלקה", targetLabel({ gush: "1", helka: "2" }) === "גוש 1 חלקה 2");

// ---------------------------------------------------------------------------
// דף מידע תכנוני (‏sheet.ts): הרשומה שהליבה מפיקה בדפדפן, אחרי ניקוי
// ---------------------------------------------------------------------------
const require = createRequire(import.meta.url);
require("../assets/planning-sheet-core.js");
// deno-lint-ignore no-explicit-any
const PS = (globalThis as any).PlanningSheet;
const parsed = PS.parse(readFileSync(new URL("./fixtures/planning_sheet/afula_16658_52.pdfjs.txt", import.meta.url), "utf8"));
const clean = cleanSheet(parsed)!;

ok("דף אמיתי עובר ניקוי בלי לאבד זכות אחת",
  JSON.stringify(Object.keys(clean.rights).sort()) === JSON.stringify(Object.keys(parsed.rights).sort()));
ok("המספרים זהים לאלה של הליבה", Object.keys(parsed.rights).every((k) =>
  clean.rights[k].value === parsed.rights[k].value && clean.rights[k].plan === parsed.rights[k].plan));
ok("החלקה והתוכניות", clean.land.gush === 16658 && clean.land.parcels[0] === 52 && clean.plans.length === 11);
ok("הרשומה הנקייה חוזרת לחישוב של הליבה",
  PS.compute(clean, { area: 308.48 }).allowed.total === 925.44 && PS.matchesParcel(clean, 16658, 52));
ok("סימון \"לאימות מול התשריט\" נשמר", clean.rights.setback_front.perTashrit === true);
ok("הרשומה נכנסת לתקרת המסד (20,000 תווים)", JSON.stringify(clean).length < 20000);

// הרשימה כאן והרשימה בליבה: שדה שנוסף שם ולא כאן מחולץ בדפדפן ונעלם בשמירה
const coreKeys = [...readFileSync(new URL("../assets/planning-sheet-core.js", import.meta.url), "utf8")
  .matchAll(/^\s*\['([a-z_]+)', '(pct|sqm|m|units|floors)'/gm)].map((m) => m[1] + ":" + m[2]).sort();
ok("אותם שדות ויחידות כמו FIELDS בליבה", coreKeys.length > 10 &&
  JSON.stringify(coreKeys) === JSON.stringify(Object.entries(RIGHT_UNITS).map(([k, u]) => k + ":" + u).sort()));

ok("אותם חסרים כמו CORE_KEYS בליבה, ועוד פרטי הקרקע",
  JSON.stringify(MISSING_KEYS) === JSON.stringify([...PS.CORE_KEYS, "parcel", "lot_area"]));
// _planning_link_parcel במסד קוראת את החלקה מהסיכום השמור: המפתחות והצורה הם חוזה
ok("הסיכום נושא gush ו-helka כספרות, במפתחות שהמסד קורא", /^\d{1,7}$/.test(s.gush!) && /^\d{1,5}$/.test(s.helka!));

const forged = cleanSheet({
  ok: true, issued: "2026-12-07<script>", extra: "x",
  land: { gush: 16658, parcels: [52, "7; drop", -1], plan: "<b>ג/1</b>", zoning: "מגורים", lotArea: -5, address: "הרצל 1, טלפון 04-6520341" },
  plans: [{ plan: "ג/5681", status: "בתוקף", date: "18/04/2000" }, { plan: "javascript:alert(1)" }],
  rights: {
    coverage: { value: 75, unit: "pct", plan: "ג/5681", note: "לפרטים: 04-6520341", text: "לא אמור להישמר" },
    total: { value: 99999, plan: "ג/5681" },
    height: { value: "18" },
    floors_above: { value: null, text: "ע+4" },
    evil: { value: 1 },
  },
  flags: ["sum_mismatch", "conflict:coverage", "conflict:evil", "x"], missing: ["total", "evil"],
})!;
ok("שדה שאינו ברשימה נזרק", !("evil" in forged.rights) && !("extra" in forged));
ok("מספר מחוץ לטווח או מחרוזת במקום מספר אינם ערך", !("total" in forged.rights) && !("height" in forged.rights));
ok("טקסט נשמר רק כשאין מספר", forged.rights.coverage.text === null && forged.rights.floors_above.text === "ע+4");
ok("טקסט עם מספר טלפון נזרק", forged.rights.coverage.note === null && forged.land.address === null);
ok("תוכנית, תאריך וחלקה לא תקינים נזרקים", forged.land.plan === null && forged.issued === null &&
  forged.plans.length === 1 && forged.plans[0].date === null && JSON.stringify(forged.land.parcels) === "[52]" && forged.land.lotArea === null);
ok("דגלים וחסרים מרשימה סגורה", JSON.stringify(forged.flags) === '["sum_mismatch","conflict:coverage"]' &&
  JSON.stringify(forged.missing) === '["total"]');
ok("לא דף / בלי חלקה / פענוח שנכשל -> null", cleanSheet(null) === null && cleanSheet({ ok: false, reason: "not_sheet" }) === null &&
  cleanSheet({ ok: true, land: { gush: 1, parcels: [] }, rights: {} }) === null);
ok("סתירה בין תוכניות נשמרת כאפשרויות", cleanSheet({ ok: true, land: { gush: 1, parcels: [2] },
  rights: { coverage: { value: null, options: [{ value: 40, plan: "ג/1" }, { value: 55, plan: "ג/2" }] } } })!.rights.coverage.options!.length === 2);

ok("שטח בנוי: מספר נשמר, ריק מוחק, מפתח חסר לא נוגע",
  JSON.stringify(cleanBuilt({ main: 120.5, service: "" })) === '{"main":120.5,"service":null}' &&
  JSON.stringify(cleanBuilt({ main: 300 })) === '{"main":300}' && cleanBuilt({}) === null && cleanBuilt("x") === null);
ok("שטח בנוי שלילי, עצום או לא מספרי נדחה, ואינו מוחק את הערך השמור",
  cleanBuilt({ main: -1 }) === "invalid" && cleanBuilt({ service: 1e9 }) === "invalid" && cleanBuilt({ main: "abc" }) === "invalid");
ok("שטח בנוי כמחרוזת מספרית (ישר משדה הקלט) מתקבל", JSON.stringify(cleanBuilt({ main: "120", service: " 40.5 " })) === '{"main":120,"service":40.5}');
ok("תוכנית עם סוגריים או רווח אחד נשמרת", cleanSheet({ ok: true, land: { gush: 1, parcels: [2] }, rights: {},
  plans: [{ plan: "תמא/38/3(א)" }, { plan: 'תמ"א 38' }, { plan: "a b c" }] })!.plans.length === 2);
ok("תאריך שאינו מחרוזת נזרק", cleanSheet({ ok: true, issued: ["2026-12-07"], land: { gush: 1, parcels: [2] }, rights: {},
  plans: [{ plan: "ג/1", date: ["2026-12-07"] }] })!.issued === null);
ok("\"יש עוד הוראות\" נשמר", clean.rights.setback_side.more === true && /הנחיות בניה/.test(clean.rights.setback_side.note!));

ok("הנקודה נשמרת בסיכום (לתוכניות בסביבה), מעוגלת", summarize({ ...REC, lat: 32.6109585, lng: 35.28739 })!.lat === 32.61096 &&
  summarize({ ...REC, lat: 32.6109585, lng: 35.28739 })!.lng === 35.28739);
ok("נקודה מחוץ לישראל או חסרה - null", summarize({ ...REC, lat: 0, lng: 0 })!.lat === null &&
  summarize({ ...REC, lat: undefined, lng: undefined })!.lng === null);

// דף שנשלח לגבריאלה כקובץ (‏planning-sheet-intake.ts): איזו חלקה, ואותו כפתור
ok("דף של חלקה אחת - היא, בלי כיתוב", pickParcel([52], "") === 52);
ok("מגרש של כמה חלקות - זו שבכיתוב", pickParcel([122, 123, 124], "חלקה 123 בבקשה") === 123);
ok("מספר הגוש בכיתוב אינו מבלבל", pickParcel([122, 123], "גוש 16663 חלקה 122") === 122);
ok("כמה חלקות בלי כיתוב, או שתיים בכיתוב - לא מנחשים", pickParcel([122, 123], "") === null && pickParcel([122, 123], "122 או 123") === null);
ok("מספר שאינו בדף אינו נבחר", pickParcel([122, 123], "חלקה 5") === null);
ok("מספר בית או תאריך בכיתוב אינו חלקה", pickParcel([12, 13], "דף מידע להרצל 12") === null && pickParcel([12, 13], "מה-12.7") === null);
ok("כיתוב שכולו מספר הוא החלקה", pickParcel([12, 13], " 13 ") === 13 && pickParcel([12, 13], "חלקה מס' 12") === 12);
ok("הבדיקה בשרת רק לקובץ קטן (עד 2MB), הרבה מתחת לתקרת הדפדפן", MAX_INTAKE_BYTES === 2 * 1024 * 1024);
ok("תווית הכפתור עד 20 תווים (Meta דוחה מעבר לזה)", PLANNING_BUTTON_LABEL.length <= 20);
const intakeSrc = readFileSync(new URL("../supabase/functions/whatsapp-webhook/planning-sheet-intake.ts", import.meta.url), "utf8");
ok("בלי שאלה בכיתוב - הכפתור בלבד, ואין קריאה לליבה בענף עצמו (החישוב ב-planning-sheet-answer.ts)",
  /asksRights\(opts\.caption\)/.test(intakeSrc) && !/describe|PS\.compute/.test(intakeSrc));

// שאלה על זכויות בכיתוב (‏planning-sheet-answer.ts, תומר 16.12.2026)
ok("שאלה על זכויות או על מה שנשאר מזוהה", asksRights("כמה זכויות בנייה נשאר לבנות פה?") && asksRights("מה הזכויות") &&
  asksRights("אפשר להרחיב?") && asksRights("כמה מ\"ר מותר"));
ok("כיתוב בלי שאלה (חלקה, כתובת, ריק) אינו שאלה", !asksRights("") && !asksRights("חלקה 123") && !asksRights("אופק 4 עפולה"));
ok("בנוי מהכיתוב, בכמה ניסוחים", builtFromCaption("בנוי 140 מ\"ר") === 140 && builtFromCaption("140 מ\"ר בנויים, כמה נשאר?") === 140 &&
  builtFromCaption("קיים היום כ-152.5 מטר") === 152.5 && builtFromCaption("בנויה 98") === 98);
ok("מספר קומות, חלקה או כיתוב בלי בנוי אינם שטח בנוי", builtFromCaption("בנוי 2 קומות") === null &&
  builtFromCaption("בנוי 12 קומות") === null && builtFromCaption("חלקה 155 כמה נשאר") === null && builtFromCaption("") === null);
// הדף של אופק 4, עפולה (גוש 16712 חלקה 155) - המקרה שהוביל לשינוי
const OFEK = cleanSheet({ ok: true, issued: "2026-12-16",
  land: { plan: "ג/6029", lot: "81", lotArea: 501.37, gush: 16712, parcels: [155] },
  rights: {
    main_above: { value: 50, unit: "pct", plan: "ג/6029" }, main_total: { value: 50, unit: "pct", plan: "ג/6029" },
    total: { value: 65, unit: "pct", plan: "ג/6029" }, coverage: { value: 30, unit: "pct", plan: "ג/6029" },
    floors: { value: 2, unit: "floors", plan: "ג/6029" }, height: { value: 8, unit: "m", plan: "ג/6029" },
    setback_front: { value: 5, unit: "m", plan: "ג/6029" },
  }, flags: [], missing: [] })!;
const withBuilt = rightsAnswer(OFEK, "155", 140) || "";
ok("מותר במ\"ר מאותו חישוב של הדף: 65% מ-501.37 = 325.89", /65% = 325\.89 מ"ר \(מתוכנית ג\/6029\)/.test(withBuilt));
ok("נשאר = מותר פחות בנוי", /נשאר לבנות: כ-185\.89 מ"ר/.test(withBuilt) && /בנוי \(לפי מה שכתבת\): 140 מ"ר/.test(withBuilt));
ok("גוש, חלקה, תאריך הדף ושורת ההסתייגות", /גוש 16712 חלקה 155/.test(withBuilt) && /16\.12\.2026/.test(withBuilt) && /אינו תחליף/.test(withBuilt));
const noBuilt = rightsAnswer(OFEK, "155", null) || "";
ok("בלי בנוי - אין 'נשאר', ובקשה לכתוב כמה בנוי", noBuilt && !/נשאר לבנות:/.test(noBuilt) && /כמה בנוי/.test(noBuilt));
ok("בנוי מעל המותר אינו 'נשאר 0'", /יותר מהמותר/.test(rightsAnswer(OFEK, "155", 400) || "") && !/נשאר לבנות:/.test(rightsAnswer(OFEK, "155", 400) || ""));
const split = cleanSheet({ ok: true, land: { lotArea: 500, gush: 1, parcels: [2] }, rights: {
  total: { value: null, unit: "pct", options: [{ value: 65, plan: "ג/1" }, { value: 80, plan: "ג/2" }] },
  coverage: { value: 30, unit: "pct", note: "כמסומן בתשריט", perTashrit: true } } })!;
const splitAns = rightsAnswer(split, "2", 100) || "";
ok("תוכניות חלוקות - שורה בלי מ\"ר ובלי 'נשאר'", /65% \(ג\/1\) או 80% \(ג\/2\) - התוכניות חלוקות/.test(splitAns) && !/נשאר לבנות:/.test(splitAns) && !/= \d/.test(splitAns));
ok("ערך שכפוף לתשריט - בלי מ\"ר, עם הפניה לדף", /תכסית: 30% - כפוף לתשריט, לאימות בדף/.test(splitAns));
// דף ששמור במשרד (planning_lookup / planning_info עם rights_question)
const now = Date.parse("2026-12-18");
const savedOwn = rightsAnswer(OFEK, "155", null, { saved: true, now }) || "";
ok("דף שמור בלי בנוי - מבקש לכתוב כמה בנוי, לא לשלוח קובץ", /כתבו לי כמה בנוי/.test(savedOwn) && !/שלחו את הקובץ שוב/.test(savedOwn) && !/מהצוות/.test(savedOwn));
const savedOffice = rightsAnswer(OFEK, "155", { main: 100, service: 40 }, { saved: true, office: true, now }) || "";
ok("דף של עמית/ה במשרד - אומר את זה, ובנוי שהוזן בדף", /שמור במשרד/.test(savedOffice) && /לפי מה שהוזן בדף/.test(savedOffice) && /נשאר לבנות: כ-185\.89/.test(savedOffice));
const stale = rightsAnswer(OFEK, "155", null, { saved: true, now: Date.parse("2027-06-01") }) || "";
ok("דף ישן מ-90 יום - הערה להפיק דף עדכני", /לפני יותר מ-90 יום/.test(stale) && !/90 יום/.test(savedOwn));
ok("קובץ שנשלח עכשיו - בלי הערת 'ישן' גם כשהוא ישן", !/90 יום/.test(rightsAnswer(OFEK, "155", null, { now: Date.parse("2027-06-01") }) || ""));
ok("בנוי שמור חלקי (עיקרי בלי שירות) - אין 'נשאר', כמו בדף",
  !/נשאר לבנות:/.test(rightsAnswer(OFEK, "155", { main: 100, service: null }, { saved: true, now }) || "x"));
ok("builtSqm: רק שטח סביר", builtSqm(140) === 140 && builtSqm("90.5") === 90.5 && builtSqm(0) === null && builtSqm(-3) === null &&
  builtSqm(100_000) === null && builtSqm("abc") === null && builtSqm(undefined) === null);
ok("תשובה מדף שמור נכנסת בגוף הודעת כפתור", savedOffice.length <= 1024 && stale.length <= 1024 && !/[—–]/.test(savedOffice + stale));
ok("בלי שטח מגרש בדף - אין תשובה, רק הכפתור", rightsAnswer({ ...OFEK, land: { ...OFEK.land, lotArea: null } }, "155", 140) === null);
ok("אלף ומאתיים עם פסיק אינו 1.2", builtFromCaption("בנוי 1,200 מ\"ר") === 1200 && builtFromCaption("בנוי 98,5") === 98.5);
ok("דירות, חדרים ושנים אינם שטח בנוי", builtFromCaption("קיימות 3 דירות, כמה עוד אפשר?") === null &&
  builtFromCaption("הבית קיים 30 שנה") === null && builtFromCaption("בנוי 5 חדרים") === null);
ok("מספר חלקה או גוש לפני בנוי אינו שטח בנוי", builtFromCaption("חלקה 155 בנויה, כמה נשאר לבנות?") === null &&
  builtFromCaption("גוש 16712 קיים, מה הזכויות?") === null && builtFromCaption("חלקה 155, 140 מ\"ר בנויים") === 140);
ok("מגרש של כמה חלקות - בלי טקסט, רק הכפתור", rightsAnswer({ ...OFEK, land: { ...OFEK.land, parcels: [155, 156] } }, "155", 140) === null);
const tashTotal = rightsAnswer({ ...OFEK, rights: { ...OFEK.rights, total: { ...OFEK.rights.total, perTashrit: true } } }, "155", 400) || "";
const tashMain = rightsAnswer({ ...OFEK, rights: { main_above: { value: 50, unit: "pct", text: null, plan: null, note: null, perTashrit: true },
  service_above: { value: 15, unit: "pct", text: null, plan: null, note: null } } }, "155", 100) || "";
ok("סה\"כ שכפוף לתשריט (גם מושלם מעיקרי) - לא 'נשאר' ולא 'יותר מהמותר'",
  !/נשאר לבנות:|יותר מהמותר/.test(tashTotal + tashMain) && /אי אפשר לחשב/.test(tashTotal) && /אי אפשר לחשב/.test(tashMain));
ok("התשובה נכנסת בגוף הודעת כפתור (עד 1024)", withBuilt.length <= 1024);
ok("בלי מקף ארוך בתשובה", !/[\u2013\u2014]/.test(withBuilt + noBuilt + splitAns));

if (fail) {
  console.log(`${fail} נכשלו`);
  process.exit(1);
}
