// החלטת האישור האוטומטי על הסכם בלעדיות חיצוני. בלי מודל, בלי מסד.
//
//   node --experimental-strip-types scripts/external_agreement_test.ts
import assert from "node:assert/strict";
import { addMonths, addressMatches, decideUpload, looksLikeExclusivityAgreement, type PropertyFacts, type Reading } from "../supabase/functions/_shared/external-agreement-decide.ts";

const prop: PropertyFacts = { city: "עפולה", street: "רחוב הרצל", house_number: "20", deal_type: "sale" };
const good: Reading = {
  is_exclusivity_agreement: true, deal: "sell", start_date: "2026-12-01", end_date: "2027-05-31",
  address_text: "עפולה, הרצל 20 דירה 4", signatures_visible: 2, owner_signed: true, broker_signed: true,
  tampering_signs: false, legible: true, confidence: 0.93, notes: null,
};
const today = "2026-12-06";
const run = (over: Partial<Reading>, p = prop) => decideUpload({ ...good, ...over }, p, today);

assert.deepEqual(run({}), { auto: true, reasons: [], from: "2026-12-01", until: "2027-05-31" }, "מסמך תקין מאושר");
assert.ok(run({ end_date: "2027-06-02" }).auto, "6 חודשים ועוד יום סובלנות");
assert.ok(run({ end_date: "2027-06-03" }).reasons.includes("too_long"), "יותר מ-6 חודשים לא אוטומטי");
assert.ok(run({ start_date: "2026-06-01", end_date: "2026-11-30" }).reasons.includes("expired"), "פג תוקף");
assert.ok(run({ start_date: null }).reasons.includes("no_dates"));
assert.ok(run({ start_date: "2027-01-01", end_date: "2026-12-31" }).reasons.includes("bad_range"));
assert.ok(run({ start_date: "2027-03-01", end_date: "2027-06-01" }).reasons.includes("starts_far_ahead"));
assert.ok(run({ owner_signed: false }).reasons.includes("not_signed_by_owner"));
assert.ok(run({ broker_signed: false }).reasons.includes("not_signed_by_broker"));
assert.ok(run({ tampering_signs: true }).reasons.includes("tampering"));
assert.ok(run({ confidence: 0.79 }).reasons.includes("low_confidence"));
assert.ok(run({ legible: false }).reasons.includes("illegible"));
assert.ok(run({ is_exclusivity_agreement: false }).reasons.includes("not_exclusivity"));
assert.ok(run({ deal: "rent" }).reasons.includes("deal_mismatch"), "השכרה מול נכס למכירה");
assert.ok(run({ deal: "rent" }, { ...prop, deal_type: "rent" }).auto, "השכרה מול נכס להשכרה");
assert.ok(run({ deal: "unknown" }).auto, "סוג עסקה לא כתוב אינו סיבה");
assert.ok(run({ address_text: null }).reasons.includes("address_mismatch"));

// כתובת: עיר לבדה לא מספיקה, ומספר בית לא נמצא כתת-מחרוזת של מספר אחר
assert.equal(addressMatches("עפולה", prop), false);
assert.equal(addressMatches("הרצל 200, עפולה", prop), false);
assert.equal(addressMatches("עפולה, רח' הרצל 20", prop), true);
assert.equal(addressMatches("עפולה הרצל 20/4", prop), true);
assert.equal(addressMatches("הרצל 20, חיפה", prop), false, "אותו רחוב ומספר בעיר אחרת");
assert.equal(addressMatches("רחוב ויצמן 20", prop), false);
assert.equal(addressMatches("עפולה הרצל", { ...prop, house_number: null }), true, "בלי מספר בית בנכס: הרחוב מספיק לטקסט, והמסד חוסם אישור אוטומטי בלי מפתח כתובת");

// סיומת בבית: 12א אינו 12ב ואינו 12
const prop12a: PropertyFacts = { ...prop, house_number: "12א" };
assert.equal(addressMatches("עפולה הרצל 12א", prop12a), true);
assert.equal(addressMatches("עפולה הרצל 12 א", prop12a), true);
assert.equal(addressMatches("עפולה הרצל 12ב", prop12a), false, "בניין אחר");
assert.equal(addressMatches("עפולה הרצל 12", prop12a), false, "בלי סיומת");
assert.equal(addressMatches("עפולה הרצל 12ב", { ...prop, house_number: "12" }), false, "המסמך מוסיף סיומת");
assert.equal(addressMatches("עפולה הרצל 12, דירה 3", { ...prop, house_number: "12" }), true);

// חודשים: סוף חודש נחתך כמו interval '6 months' במסד
assert.equal(addMonths("2026-08-31", 6), "2027-02-28");
assert.equal(addMonths("2026-12-01", 6), "2027-06-01");
console.log("✓ החלטת בלעדיות חיצונית: כל התנאים נבדקו");

// קובץ בלי כיתוב: מוצע לרישום רק כשנראה כהסכם בלעדיות (שלוש המילים יחד)
assert.ok(looksLikeExclusivityAgreement("הסכם בלעדיות לתיווך במקרקעין בין הבעלים לבין המתווך"), "הסכם בלעדיות");
assert.ok(looksLikeExclusivityAgreement("הזמנת שירותי תיווך בבלעדיות"), "הזמנה בבלעדיות");
assert.ok(!looksLikeExclusivityAgreement("חוזה שכירות. השוכר יהיה בעל זכות בלעדית לחניה"), "שכירות שמזכירה בלעדי");
assert.ok(!looksLikeExclusivityAgreement(""), "ריק");
assert.ok(!looksLikeExclusivityAgreement(null), "null");
