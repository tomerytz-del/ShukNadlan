// השער שלפני פתיחת משרד: מוזמן/ת לצוות אינו/ה פותח/ת משרד ריק משלו/ה.
// ‏_shared/pending-invite.ts, שנקרא מ-agency-signup ומ-create-own-agency.
// node --experimental-strip-types scripts/pending_invite_test.ts
const { findPendingInvite, pendingInviteBody, sameEmailRows } = await import("../supabase/functions/_shared/pending-invite.ts");

let failed = 0;
function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) console.log("✓ " + name); else { failed++; console.log("✗ " + name, extra ?? ""); }
}

const members = [
  { id: "pend-1", agency_id: "ag-1", user_id: null, released_at: null, email: "Dana.Levi@gmail.com", phone_e164: "972521112222" },
  { id: "pend-2", agency_id: "ag-2", user_id: null, released_at: null, email: "a_b@gmail.com", phone_e164: null },
  { id: "pend-3", agency_id: "ag-2", user_id: null, released_at: null, email: "axc@gmail.com", phone_e164: null },
  { id: "joined", agency_id: "ag-1", user_id: "u-9", released_at: null, email: "joined@gmail.com", phone_e164: "972531112222" },
  { id: "released", agency_id: "ag-1", user_id: null, released_at: "2026-11-01", email: "gone@gmail.com", phone_e164: "972541112222" },
];
const agencies: Record<string, string> = { "ag-1": "נדל\"ן העמק", "ag-2": "משרד ב" };
const queries: Array<Array<[string, string, unknown]>> = [];

/** תבנית like של Postgres (‏_ ו-%, ללא תלות ברישיות) - כמו ש-PostgREST מריץ אותה. */
function ilike(value: string, pattern: string) {
  const re = "^" + pattern.split("").map((c) =>
    c === "%" ? ".*" : c === "_" ? "." : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("") + "$";
  return new RegExp(re, "i").test(value);
}

function fake() {
  return {
    from(table: string) {
      const f: Array<[string, string, unknown]> = [];
      queries.push(f);
      let lim = Infinity;
      const run = () => {
        if (table === "agencies") {
          const id = f.find(([, c]) => c === "id")?.[2] as string;
          return agencies[id] ? [{ name: agencies[id] }] : [];
        }
        return members.filter((m: any) => f.every(([op, c, v]) =>
          op === "is" || op === "eq" ? m[c] === v : op === "ilike" ? m[c] != null && ilike(m[c], String(v)) : true,
        )).slice(0, lim);
      };
      const api: any = {
        select() { return api; },
        is(c: string, v: unknown) { f.push(["is", c, v]); return api; },
        eq(c: string, v: unknown) { f.push(["eq", c, v]); return api; },
        ilike(c: string, v: unknown) { f.push(["ilike", c, v]); return api; },
        limit(n: number) { lim = n; return api; },
        async maybeSingle() { return { data: run()[0] ?? null, error: null }; },
        then(res: any, rej: any) { return Promise.resolve({ data: run(), error: null }).then(res, rej); },
      };
      return api;
    },
  };
}
const sb = fake();

// --- זיהוי ---
let hit = await findPendingInvite(sb, { email: "dana.levi@gmail.com" });
check("אימייל תואם (בלי תלות ברישיות) מוצא את הכרטיס הממתין", hit?.member_id === "pend-1" && hit?.matched_by === "email", hit);

hit = await findPendingInvite(sb, { email: "  DANA.LEVI@gmail.com " });
check("רווחים ואותיות גדולות בכתובת שהוקלדה", hit?.member_id === "pend-1", hit);

hit = await findPendingInvite(sb, { email: "a_c@gmail.com" });
check("‏_ בכתובת שהוקלדה אינו תו-כלשהו (a_c אינו axc)", hit === null, hit);

hit = await findPendingInvite(sb, { email: "a%c@gmail.com" });
check("‏% בכתובת שהוקלדה אינו תופס כתובת אחרת", hit === null, hit);

hit = await findPendingInvite(sb, { email: "a_b@gmail.com" });
check("כתובת עם _ מוצאת את עצמה", hit?.member_id === "pend-2", hit);

hit = await findPendingInvite(sb, { email: "other@gmail.com", localMobile: "0521112222" });
check("נייד תואם (אימייל אחר) מוצא את הכרטיס", hit?.member_id === "pend-1" && hit?.matched_by === "phone", hit);

hit = await findPendingInvite(sb, { email: "joined@gmail.com", localMobile: "0531112222" });
check("כרטיס שכבר חובר לחשבון אינו 'ממתין'", hit === null, hit);

hit = await findPendingInvite(sb, { email: "gone@gmail.com", localMobile: "0541112222" });
check("כרטיס מנותק אינו 'ממתין'", hit === null, hit);

hit = await findPendingInvite(sb, { email: "nobody@gmail.com", localMobile: "0509999999" });
check("אין התאמה - פתיחת המשרד ממשיכה", hit === null, hit);

hit = await findPendingInvite(sb, { email: "", localMobile: "not a phone" });
check("בלי אימייל ובלי נייד תקין - אין שאילתה ואין חסימה", hit === null, hit);

// --- מה חוזר בתשובה ---
const byEmail = { member_id: "pend-1", agency_id: "ag-1", matched_by: "email" as const };
const byPhone = { member_id: "pend-1", agency_id: "ag-1", matched_by: "phone" as const };

let body = await pendingInviteBody(sb, byEmail, { emailVerified: true });
check("אימייל מאומת: שם המשרד בתשובה", body.error === "pending_invite" && body.agency_name === agencies["ag-1"] && !("matched_by" in body), body);

body = await pendingInviteBody(sb, byEmail, { emailVerified: false });
check("אימייל שהוקלד בטופס הציבורי: בלי שם המשרד", body.error === "pending_invite" && !("agency_name" in body), body);

body = await pendingInviteBody(sb, byPhone, { emailVerified: true });
check("התאמה לפי נייד שהוקלד: בלי שם המשרד, גם בחשבון מחובר", !("agency_name" in body), body);

// --- החיבור לשתי הפונקציות ---
const { readFileSync } = await import("node:fs");
for (const fn of ["agency-signup", "create-own-agency"]) {
  const src = readFileSync(`supabase/functions/${fn}/index.ts`, "utf8");
  const guard = src.indexOf("findPendingInvite(");
  const license = src.indexOf("checkBrokerLicense(supabase");
  const write = src.search(/from\("agencies"\)\.insert|writeVisitInsert\(/);
  check(`${fn}: השער רץ לפני בדיקת הרישיון ולפני יצירת המשרד`, guard > 0 && guard < license && guard < write, { guard, license, write });
}
const signup = readFileSync("supabase/functions/agency-signup/index.ts", "utf8");
check("agency-signup: האימייל לא אומת - emailVerified: false", /pendingInviteBody\([^)]*emailVerified:\s*false/.test(signup));

check("agency-signup (טופס ציבורי): אימייל בלבד, בלי בדיקה לפי נייד",
  /findPendingInvite\(supabase,\s*\{\s*email:\s*manager_email\s*\}\)/.test(signup));

// --- join-agency: קישור שלא תפס אינו סוף הבירור ---
check("sameEmailRows: התאמה מדויקת בלבד (a_b מול axb)",
  sameEmailRows([{ email: "axb@x.com" }, { email: "A_B@x.com" }], "a_b@x.com").length === 1);
const join = readFileSync("supabase/functions/join-agency/index.ts", "utf8");
const step2 = join.indexOf("// --- 2. התאמת אימייל ---");
const tokenBlock = join.slice(join.indexOf("// --- 1. אסימון הזמנה ---"), step2);
check("join-agency: אין return של invite_invalid לפני התאמת האימייל", !/status:\s*"invite_invalid"/.test(tokenBlock));
check("join-agency: invite_invalid מוחזר אחרי הבירור, עם card_waiting",
  join.indexOf('status: "invite_invalid", reason: verdict.reason, card_waiting: verdict.card_waiting') > step2);
check("join-agency: התאמת האימייל דרך sameEmailRows ולא ilike גולמי",
  /ilike\("email", ilikeNarrow\(userEmail\)\)/.test(join) && /sameEmailRows\(candidates, userEmail\)/.test(join));
const crm = readFileSync("assets/crm.js", "utf8");
check("crm.js: הכפתור יורד רק כשהכרטיס עדיין ממתין (card_waiting)",
  /data\.status === 'invite_invalid' && !!data\.card_waiting/.test(crm));

if (failed) { console.log(`\n${failed} נכשלו`); process.exit(1); }
console.log("\nהכל עבר");
