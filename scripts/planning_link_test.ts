/* ============================================================================
   דף הבדיקה התכנונית (/plan) - הסיכום שנשמר, בלי רשת

   ‏planning-link מקבלת רשומה מהדפדפן - קלט זר - ושומרת ממנה סיכום.
   נבדק: קישור רק למבא"ת, מספרים לא תקינים נזרקים, הייעוד של המגרש קודם.

       node --experimental-strip-types scripts/planning_link_test.ts

   ‏docs/govmap.md, "דף הבדיקה".
   ========================================================================== */
import { summarize, targetLabel } from "../supabase/functions/planning-link/summary.ts";
import { cleanBuilt, cleanSheet, MISSING_KEYS, RIGHT_UNITS } from "../supabase/functions/_shared/planning-sheet-clean.ts";
import { MAX_INTAKE_BYTES, pickParcel, sheetAddress } from "../supabase/functions/whatsapp-webhook/planning-sheet-intake.ts";
import { PLANNING_BUTTON_LABEL } from "../supabase/functions/whatsapp-webhook/planning-button.ts";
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

// דף שנשלח לגבריאלה כקובץ (‏planning-sheet-intake.ts): איזו חלקה, ואותו כפתור
ok("דף של חלקה אחת - היא, בלי כיתוב", pickParcel([52], "") === 52);
ok("מגרש של כמה חלקות - זו שבכיתוב", pickParcel([122, 123, 124], "חלקה 123 בבקשה") === 123);
ok("מספר הגוש בכיתוב אינו מבלבל", pickParcel([122, 123], "גוש 16663 חלקה 122") === 122);
ok("כמה חלקות בלי כיתוב, או שתיים בכיתוב - לא מנחשים", pickParcel([122, 123], "") === null && pickParcel([122, 123], "122 או 123") === null);
ok("מספר שאינו בדף אינו נבחר", pickParcel([122, 123], "חלקה 5") === null);
ok("מספר בית או תאריך בכיתוב אינו חלקה", pickParcel([12, 13], "דף מידע להרצל 12") === null && pickParcel([12, 13], "מה-12.7") === null);
ok("כיתוב שכולו מספר הוא החלקה", pickParcel([12, 13], " 13 ") === 13 && pickParcel([12, 13], "חלקה מס' 12") === 12);
// הכתובת שבדף לקישור: הדף מחפש לפיה קודם, כי חיפוש הגוש/חלקה של GovMap לא תמיד מוצא (16712/155)
const addr = (a: unknown) => JSON.stringify(sheetAddress(a));
ok("כתובת עם תוספת יחידות - רחוב ומספר", addr("אופק 4 א+ 4") === JSON.stringify({ street: "אופק", house_number: "4" }));
ok("מגרש פינתי - הכתובת הראשונה", addr("הנשיא וייצמן 32, משה שרת 2") === JSON.stringify({ street: "הנשיא וייצמן", house_number: "32" }));
ok("בלי מספר או בלי רחוב - אין כתובת", sheetAddress("שכונת בנה ביתך") === null && sheetAddress("32") === null && sheetAddress(null) === null);
ok("הבדיקה בשרת רק לקובץ קטן (עד 2MB), הרבה מתחת לתקרת הדפדפן", MAX_INTAKE_BYTES === 2 * 1024 * 1024);
ok("תווית הכפתור עד 20 תווים (Meta דוחה מעבר לזה)", PLANNING_BUTTON_LABEL.length <= 20);
ok("הענף אינו שולח את הזכויות כטקסט: רק כפתור או בקשה למספר חלקה",
  !/describe|rights\[|PS\.compute/.test(readFileSync(new URL("../supabase/functions/whatsapp-webhook/planning-sheet-intake.ts", import.meta.url), "utf8")));

if (fail) {
  console.log(`${fail} נכשלו`);
  process.exit(1);
}
