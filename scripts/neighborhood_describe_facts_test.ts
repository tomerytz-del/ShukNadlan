// הקלט לטיוטות תיאור השכונה: בלי שום נתון על המודעות, ועם העסקאות.
// node --experimental-strip-types scripts/neighborhood_describe_facts_test.ts
// ‏docs/neighborhood-pages.md, "תיאור בלי מספרי מודעות".
import { factsText, SYSTEM_PROMPT } from "../supabase/functions/neighborhood-describe/facts.ts";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? `\n     ${detail}` : ""}`); }
}

// ‏הצורה של neighborhood_page, עם מודעות ועם עסקאות.
const PAGE = {
  name: "שיכון ב'", city: "טבריה",
  props_active: 27, props_sale: 8, props_rent: 19,
  sale_min: 990000, sale_max: 4350000, rent_min: 40, rent_max: 43500,
  props: [{ property_type: "דירה" }, { property_type: "מבני תעשייה" }],
  deals: 31, median_price: 1280000, median_ppsqm: 14200,
  by_rooms: [{ rooms: 3, deals: 12, median_price: 1100000 }, { rooms: 4, deals: 19, median_price: 1323000 }],
  siblings: [{ name: "שיכון ג'" }, { name: "קריית שמואל" }],
};

const t = factsText(PAGE);
check("שם ועיר", t.includes("שכונה: שיכון ב'") && t.includes("עיר: טבריה"), t);
check("בלי מספר המודעות", !/נכסים פעילים|27|למכירה|להשכרה/.test(t), t);
check("בלי טווח מחיר מבוקש", !/מבוקש|990000|4350000|43500/.test(t), t);
check("בלי סוגי הנכסים במודעות", !/מבני תעשייה|סוגי נכסים/.test(t), t);
check("עם העסקאות והחציון", t.includes("31") && t.includes("1280000") && t.includes("14200"), t);
check("עם החציון לפי חדרים", t.includes("עד 3 חדרים") && t.includes("1323000"), t);
check("עם השכונות הסמוכות", t.includes("שיכון ג'"), t);

// ‏שכונה עם מודעות ובלי עסקאות: רק שם, עיר ושכנות. לא נתון על ההיצע.
const thin = factsText({ name: "B1", city: "עפולה", props_active: 3, props_sale: 3, sale_min: 1, sale_max: 2, props: [{ property_type: "דירה" }] });
check("בלי עסקאות - רק שם ועיר", thin === "שכונה: B1\nעיר: עפולה", JSON.stringify(thin));

check("הפרומפט אוסר לכתוב על המודעות", SYSTEM_PROMPT.includes("אל תכתוב/תכתבי על מודעות או על ההיצע באתר"));
check("הפרומפט בלי מקף ארוך", !/[—–]/.test(SYSTEM_PROMPT));

if (failed) { console.log(`\n${failed} נכשלו`); process.exit(1); }
console.log("\nהכול עבר");
