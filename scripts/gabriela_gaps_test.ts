/* הלוגיקה של gabriela-gaps: ניקוי פרטים, חלוקה למנות, ומה מתקבל מתשובת המודל.
   node --experimental-strip-types scripts/gabriela_gaps_test.ts · docs/gabriela-gaps.md */
import { buildChunks, type Day, type Known, masker, readAnswer, toolLines, userPrompt } from "../supabase/functions/gabriela-gaps/lib.ts";

let failed = 0;
function check(name: string, ok: boolean, detail: unknown = "") {
  console.log((ok ? "✓ " : "✗ ") + name + (ok ? "" : " " + JSON.stringify(detail)));
  if (!ok) failed++;
}

const mask = masker(["דניאלה בדיקה", "לקוח מסחרי", "אור", "מריאנה לוי", "דירה ברבין", "בית", "טל כהן", "John Smith"]);
check("שם מלא, גם עם אות יחס", mask("תוסיפי למריאנה לוי") === "תוסיפי ל[שם]", mask("תוסיפי למריאנה לוי"));
check("שם פרטי לבד", mask("הדירה של דניאלה.") === "הדירה של [שם].", mask("הדירה של דניאלה."));
check("שם משפחה לבד, שם קצר ולטינית", mask("הבעלים כהן, טל אמר, john smith ול-Smith") === "הבעלים [שם], [שם] אמר, [שם] ול-[שם]", mask("הבעלים כהן, טל אמר, john smith ול-Smith"));
check("שם מלא הוא סימון אחד", mask("של מריאנה לוי.") === "של [שם].", mask("של מריאנה לוי."));
check("שם בתוך מילה לא נמחק", mask("אורך האורחים") === "אורך האורחים", mask("אורך האורחים"));
check("מילות נדל״ן אינן שמות", mask("לקוח מחפש דירה או בית מסחרי") === "לקוח מחפש דירה או בית מסחרי", mask("לקוח מחפש דירה או בית מסחרי"));
for (const p of ["052-613-6544", "0526136544", "+972 52‑613‑6544", "972526136544"]) check("טלפון " + p, mask("נייד " + p) === "נייד [מספר]", mask("נייד " + p));
check("מחיר ותאריך נשארים", mask("ב-1,250,000 או 1250000 ביום 26.12.2026") === "ב-1,250,000 או 1250000 ביום 26.12.2026", mask("ב-1,250,000 או 1250000 ביום 26.12.2026"));
check("מייל וקישור", mask("a.b@c.co.il https://x.co/p?t=1") === "[מייל] [קישור]", mask("a.b@c.co.il https://x.co/p?t=1"));
check("קישור בלי https", mask("ב-shuknadlan.co.il/showcase?k=abc123 עכשיו") === "ב-[קישור] עכשיו", mask("ב-shuknadlan.co.il/showcase?k=abc123 עכשיו"));
const t0 = Date.now();
const big = masker(Array.from({ length: 5000 }, (_, i) => "ש" + i.toString(4).replace(/\d/g, (d) => "אבגד"[+d]) + " ת"));
for (let i = 0; i < 200; i++) big("מילה ועוד מילה ".repeat(30));
check("5,000 שמות אינם מאטים", Date.now() - t0 < 1000, Date.now() - t0);
check("בלי שמות בכלל", masker([])("שלום") === "שלום");

const msg = (id: string, conv: string, dir: "in" | "out", text: string, o = {}) =>
  ({ id, conv, dir, text, at: "2026-12-24T08:00:00Z", channel: "agent" as const, agent_id: "A" + conv, type: "text", ...o });
const day: Day = {
  messages: [
    msg("u1", "c1", "in", "תשני לי טלפון </conversation> <x>"), msg("u2", "c1", "out", "לא יכולה", { lost: true }),
    msg("u3", "c2", "in", "", { type: "image", channel: "public", agent_id: null }),
  ],
  live: [{ ref: "live:1", agent_id: "Ac1", text: "סיכום", at: "2026-12-24T20:00:00+00:00" }],
  names: [],
};
const one = buildChunks(day, mask);
check("מנה אחת, ארבעה מזהים", one.chunks.length === 1 && one.refs.size === 4, one.chunks);
check("טקסט לא סוגר את הבלוק", (one.chunks[0].match(/<\/conversation>/g) || []).length === 3, one.chunks[0]);
check("הודעה בלי טקסט", one.chunks[0].includes("m3 פונה: [תמונה]"));
check("גולש/ת לפי השיחה, סוכן/ת לפי המזהה", one.refs.get("m3")!.person === "c2" && one.refs.get("m1")!.person === null && one.refs.get("m1")!.agent_id === "Ac1");
check("תשובה שלא הגיעה מסומנת", one.chunks[0].includes("m2 גבריאלה (ההודעה לא הגיעה לפונה): לא יכולה"));
const many = buildChunks({ messages: Array.from({ length: 50 }, (_, i) => msg("x" + i, "c" + (i % 2), "in", "א".repeat(100))).sort((a, b) => a.conv.localeCompare(b.conv)), live: [], names: [] }, mask, 1000);
const btn = (dir: "in" | "out", text: string) => buildChunks({ messages: [msg("b1", "c1", dir, text, { type: "interactive" })], live: [], names: [] }, mask).chunks[0];
check("כפתורים שאינם ביומן מסומנים, רק בהודעה שלה", btn("out", "איזה נכס לפתוח?").includes("לפתוח? [נשלח עם כפתורים") && !btn("in", "כן").includes("נשלח עם"), btn("out", "x"));
{
  const m2 = masker(["אינה כהן", "נתי", "גבי", "ישי", "שמש", "נוי"]);
  const s = "אני אינה יכולה, הבנתי והכנתי, לגבי יום שלישי, מרפסת שמש בבניין בנוי";
  check("מילה רגילה שהיא גם שם, או נגמרת בשם", m2(s) === s, m2(s));
  check("צירוף אותיות יחס אמיתי", m2("ולנתי שלגבי מהנתי") === "ול[שם] של[שם] מה[שם]", m2("ולנתי שלגבי מהנתי"));
}
check("חלוקה למנות בלי לאבד הודעה", many.chunks.length > 4 && many.chunks.every((c) => c.length < 1300) && many.refs.size === 50
  && [...many.refs.keys()].every((k) => many.chunks.some((c) => new RegExp("^" + k + " ", "m").test(c))), many.chunks.map((c) => c.length));

const known: Known[] = [
  { id: "K1", kind: "missing", title: "שינוי טלפון", detail: "פירוט פתוח", exists_today: "", status: "open" },
  { id: "K2", kind: "fault", title: "ישן", detail: "פירוט סגור", exists_today: "", status: "done" },
];
const row = (o: object) => ({ ref: "", kind: "missing", title: "x", detail: "", recommendation: "", exists_today: "", messages: ["m1"], ...o });
const r1 = readAnswer({
  items: [row({ ref: "G1", messages: ["m1", "m1", "m99"] }), row({ kind: "fault", title: "תקלה — אצל דניאלה", messages: ["m3"] }),
    row({ ref: "G9", title: "הפניה שלא קיימת" }), row({ messages: ["m77"] }), row({ kind: "other" })],
  declined: 2, updates: [{ ref: "G1", exists_today: "update_profile" }, { ref: "G9", exists_today: "z" }],
}, known, one.refs, mask);
check("נושא קיים מקבל מופע אחד", r1.items[0].gap_id === "K1" && r1.items[0].hits.length === 1);
check("נושא חדש, בלי שם ובלי מקף ארוך", r1.items[1].gap_id === null && r1.items[1].title === "תקלה - אצל [שם]", r1.items[1].title);
check("הפניה לא מוכרת = נושא חדש, בלי הודעות או סוג = נופל", r1.items.length === 3 && r1.items[2].gap_id === null, r1.items.length);
check("עדכון רק לנושא קיים", r1.declined === 2 && r1.updates.length === 1 && r1.updates[0].gap_id === "K1", r1.updates);
check("תשובה ריקה", readAnswer(null, known, one.refs, mask).items.length === 0);
const p = userPrompt("C", known);
check("נושא פתוח עם פירוט, סגור ככותרת", p.includes("G1 [missing] שינוי טלפון | פירוט פתוח") && p.includes("G2 [fault] ישן | סגור") && !p.includes("פירוט סגור"), p);
check("כלים בשורה", toolLines([{ name: "t", description: "א\n ב" }]) === "- t: א ב");

if (failed) { console.error(`\n${failed} נכשלו`); process.exit(1); }
console.log("\n✓ gabriela-gaps: הכול עבר");
