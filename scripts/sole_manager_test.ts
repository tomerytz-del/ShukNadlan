// בקשת שיוך שאיש אינו יכול לאשר: node --experimental-strip-types scripts/sole_manager_test.ts
import { loginOf, maskEmail, soleManagerLogin } from "../supabase/functions/_shared/sole-manager.ts";

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(ok ? "✓" : "✗", name); };

check("רמז לכתובת", maskEmail("dana.levi@gmail.com") === "da•••@gmail.com" && maskEmail("abc@x.co") === "a•••@x.co");
check("כתובת לא תקינה = בלי רמז", maskEmail("") === "" && maskEmail("@x.co") === "");
check("חשבון וואטסאפ", loginOf("m-1@users.shuknadlan.co.il").login === "phone");
const relay = loginOf("abc@privaterelay.appleid.com");
check("חשבון Apple עם הסתרת הדוא״ל, בלי לחשוף את הממסר", relay.login === "apple" && relay.email_hint === "");

type Row = { id: string; agency_id: string; role: string; active: boolean; user_id: string | null };
function fake(rows: Row[], fail = false) {
  const f: ((r: Row) => boolean)[] = [];
  const q: any = {
    select: () => q,
    eq: (k: keyof Row, v: unknown) => (f.push((r) => r[k] === v), q),
    neq: (k: keyof Row, v: unknown) => (f.push((r) => r[k] !== v), q),
    not: (k: keyof Row) => (f.push((r) => r[k] !== null), q),
    limit: async () => fail ? { data: null, error: { message: "x" } } : { data: rows.filter((r) => f.every((t) => t(r))), error: null },
  };
  return { from: () => q, auth: { admin: { getUserById: async () => ({ data: { user: { email: "dana.levi@gmail.com" } } }) } } } as any;
}
const me: Row = { id: "m1", agency_id: "a", role: "manager", active: true, user_id: "u1" };
const other = (p: Partial<Row>): Row => ({ ...me, id: "m2", user_id: "u2", ...p });
const run = (rows: Row[], card = me, fail = false) => soleManagerLogin(fake(rows, fail), card);

check("המנהל/ת היחיד/ה = הסבר איך להיכנס", (await run([me]))?.email_hint === "da•••@gmail.com");
check("יש מנהל/ת אחר/ת = בקשה רגילה", await run([me, other({})]) === null);
check("מנהל/ת אחר/ת לא פעיל/ה או בלי חשבון אינו/ה מאשר/ת",
  !!(await run([me, other({ active: false })])) && !!(await run([me, other({ user_id: null })])));
check("סוכן/ת אחר/ת אינו/ה מאשר/ת", !!(await run([me, other({ role: "agent" })])));
check("כרטיס ממתין = בקשה רגילה", await run([], { ...me, user_id: null }) === null);
check("כשל בבדיקה = בקשה רגילה", await run([me], me, true) === null);

if (failed) { console.log(`נכשלו ${failed}`); process.exit(1); }
console.log("✓ מנהל/ת יחיד/ה: כל הבדיקות עברו");
