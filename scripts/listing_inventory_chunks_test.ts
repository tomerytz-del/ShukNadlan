// פיצול מנות בקליטת המלאי (supabase/functions/listing-inventory-intake/chunks.ts).
//
//     node --experimental-strip-types scripts/listing_inventory_chunks_test.ts
import assert from "node:assert/strict";
import {
  batchCommercial,
  batchTotal,
  CHUNK_SIZE,
  MAX_BATCH_TOTAL,
  mergeResults,
  planChunks,
} from "../supabase/functions/listing-inventory-intake/chunks.ts";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

// מנה ריקה היא עדיין קריאה אחת: empty_snapshot נשפט במסד.
assert.deepEqual(planChunks([], false), [{ items: [], partial: false }]);

// עד התקרה - קריאה אחת עם הדגל כמו שנשלח.
for (const partial of [false, true]) {
  const one = planChunks(range(CHUNK_SIZE), partial);
  assert.equal(one.length, 1);
  assert.equal(one[0].partial, partial);
  assert.equal(one[0].items.length, CHUNK_SIZE);
}

// מחצית מתקרת ה-8 שניות: 100 מודעות חדשות נמדדו ב-4.1-4.8 שניות.
assert.ok(CHUNK_SIZE <= 100);

// 1,357 (טבריה): כל הפריטים פעם אחת ובסדר, כולם partial חוץ מהאחרון.
const tib = planChunks(range(1357), false);
assert.equal(tib.length, Math.ceil(1357 / CHUNK_SIZE));
assert.deepEqual(tib.flatMap((c) => c.items), range(1357));
assert.ok(tib.every((c) => c.items.length <= CHUNK_SIZE));
assert.deepEqual(tib.map((c) => c.partial), [...Array(tib.length - 1).fill(true), false]);

// סורק ששלח בעצמו מנה חלקית גדולה: גם החלק האחרון נשאר partial.
const already = planChunks(range(400), true);
assert.ok(already.every((c) => c.partial));

// גודל המנה המלאה: חסר = מספר הפריטים; מהסורק - לא פחות ממספר הפריטים.
assert.equal(batchTotal(undefined, 1357), 1357);
assert.equal(batchTotal(null, 40), 40);
assert.equal(batchTotal(1357, 150), 1357);
assert.equal(batchTotal(10, 150), 150);
assert.equal(batchTotal(MAX_BATCH_TOTAL, 0), MAX_BATCH_TOTAL);
for (const bad of ["1357", 1.5, -1, MAX_BATCH_TOTAL + 1, true, {}]) assert.equal(batchTotal(bad, 10), null);

// מיזוג: חלק אחד חוזר כמו שהוא, בלי chunks.
const single = { added: 3, updated: 1, removed: 0, new_leads: 1, seeded: false, removals_skipped: false, price_changes: 0 };
assert.equal(mergeResults([single]), single);

// כמה חלקים: סכומים, seeded אם אחד מהם, removals_skipped של האחרון.
const merged = mergeResults([
  { added: 150, updated: 0, removed: 0, new_leads: 0, seeded: true, removals_skipped: true, price_changes: 0 },
  { added: 100, updated: 50, removed: 0, new_leads: 0, seeded: true, removals_skipped: true, price_changes: 2 },
  { added: 7, updated: 0, removed: 4, new_leads: 0, seeded: true, removals_skipped: false, price_changes: 1 },
]);
assert.deepEqual(merged, {
  added: 257,
  updated: 50,
  removed: 4,
  new_leads: 0,
  price_changes: 3,
  commercial: 0,
  seeded: true,
  removals_skipped: false,
  chunks: 3,
});

// מסחריות במנה: segment בלי תלות באותיות וברווחים, וכל ערך אחר אינו נספר.
assert.equal(batchCommercial([
  { segment: "commercial" }, { segment: " Commercial " }, { segment: "residential" },
  { segment: 1 }, {}, null, "x",
]), 2);
assert.equal(batchCommercial([]), 0);

// שדה חסר או לא מספרי נספר כאפס, ולא הופך את הסכום ל-NaN.
assert.equal(mergeResults([{ added: 1 }, { added: "x" }, {}]).added, 1);

console.log("✓ פיצול מנות בקליטה: חלקים של עד " + CHUNK_SIZE + ", האחרון עם הדגל, וסכום אחד");
