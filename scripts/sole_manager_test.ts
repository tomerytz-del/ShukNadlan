// בקשת שיוך שאיש אינו יכול לאשר: node --experimental-strip-types scripts/sole_manager_test.ts
import { loginMethods, soleManagerLogin } from "../supabase/functions/_shared/sole-manager.ts";

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(ok ? "✓" : "✗", name); };

const u = (email: string, ...providers: string[]) => ({ email, app_metadata: { providers } });
check("חשבון וואטסאפ", loginMethods(u("m-1@users.shuknadlan.co.il", "email")).join() === "whatsapp");
check("Apple עם שיתוף הדוא״ל", loginMethods(u("a@icloud.com", "apple")).join() === "apple");
check("כמה דרכים", loginMethods(u("a@gmail.com", "email", "google")).join() === "google,email");
check("בלי נתונים", loginMethods({ email: "a@gmail.com" }).length === 0);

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
  return { from: () => q, auth: { admin: { getUserById: async () => ({ data: { user: u("dana.levi@gmail.com", "email") } }) } } } as any;
}
const me: Row = { id: "m1", agency_id: "a", role: "manager", active: true, user_id: "u1" };
const other = (p: Partial<Row>): Row => ({ ...me, id: "m2", user_id: "u2", ...p });
const run = (rows: Row[], card = me, fail = false) => soleManagerLogin(fake(rows, fail), card);

check("המנהל/ת היחיד/ה = הסבר איך להיכנס", (await run([me]))?.join() === "email");
check("יש מנהל/ת אחר/ת = בקשה רגילה", await run([me, other({})]) === null);
check("מנהל/ת אחר/ת לא פעיל/ה או בלי חשבון אינו/ה מאשר/ת",
  !!(await run([me, other({ active: false })])) && !!(await run([me, other({ user_id: null })])));
check("סוכן/ת אחר/ת אינו/ה מאשר/ת", !!(await run([me, other({ role: "agent" })])));
check("כרטיס ממתין = בקשה רגילה", await run([], { ...me, user_id: null }) === null);
check("כרטיס כבוי או של סוכן/ת = בקשה רגילה",
  await run([], { ...me, active: false }) === null && await run([], { ...me, role: "agent" }) === null);
check("כשל בבדיקה = בקשה רגילה", await run([me], me, true) === null);

if (failed) { console.log(`נכשלו ${failed}`); process.exit(1); }
console.log("✓ מנהל/ת יחיד/ה: כל הבדיקות עברו");
