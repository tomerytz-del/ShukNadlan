// cardsWithLicense: קריאה בעמודים, כדי שכרטיס אחרי השורה ה-1,000 לא ייעלם.
//   node --experimental-strip-types scripts/license_cards_test.ts
import { cardsWithLicense, normLicense } from "../supabase/functions/_shared/license-cards.ts";

let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log((ok ? "✓ " : "✗ ") + name + (ok ? "" : ` - ${detail}`));
  if (!ok) failed++;
};

// מחקה את PostgREST: סינון, מיון לפי id, וחיתוך לפי range. תשובה אחת לא עוברת 1,000 שורות.
function fakeDb(rows: any[], failAt = -1) {
  let calls = 0;
  const db = {
    calls: () => calls,
    from: (_t: string) => {
      const q: any = { erased: false, lo: 0, hi: 999 };
      const b: any = {
        select: () => b, not: () => b,
        is: (col: string) => { if (col === "erased_at") q.erased = true; return b; },
        order: () => b,
        range: (lo: number, hi: number) => {
          q.lo = lo; q.hi = hi;
          const idx = calls++;
          if (idx === failAt) return Promise.resolve({ data: null, error: { message: "boom" } });
          const all = rows.filter((r) => r.license_number != null && (!q.erased || !r.erased_at))
            .sort((a, b2) => a.id - b2.id);
          return Promise.resolve({ data: all.slice(lo, Math.min(hi, lo + 999) + 1), error: null });
        },
      };
      return b;
    },
  };
  return db;
}

const filler = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, license_number: String(100000 + i), erased_at: null }));

const rows = [...filler(2500), { id: 3000, license_number: "55-123", erased_at: null }, { id: 3001, license_number: "55123", erased_at: "2026-12-01" }];
const db = fakeDb(rows);
const found = await cardsWithLicense(db, "55123");
check("מוצא כרטיס אחרי השורה ה-2,500", found.length === 1 && found[0].id === 3000, JSON.stringify(found));
check("קורא בארבעה עמודים", db.calls() === 3 || db.calls() === 4, String(db.calls()));
check("כרטיס שנמחק לא נספר", !found.some((r) => r.id === 3001));

const exact = fakeDb(filler(1000));
await cardsWithLicense(exact, "x");
check("בדיוק 1,000 שורות: עמוד נוסף ריק סוגר", exact.calls() === 2, String(exact.calls()));

let threw = false;
try { await cardsWithLicense(fakeDb(filler(10), 0), "x"); } catch { threw = true; }
check("שגיאת קריאה נזרקת ולא נחשבת 'פנוי'", threw);
check("normLicense מנקה רווחים ומקפים", normLicense(" 12-3 45 ") === "12345");

if (failed) { console.log(`נכשלו ${failed}`); process.exit(1); }
console.log("\n✓ כרטיסי רישיון: כל הבדיקות עברו");
