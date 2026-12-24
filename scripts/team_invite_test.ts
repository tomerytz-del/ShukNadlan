// הזמנת סוכן/ת לצוות: הליבה המשותפת (_shared/team-invite.ts) והכלי של גבריאלה.
// node --experimental-strip-types scripts/team_invite_test.ts
import { readFileSync } from "node:fs";

(globalThis as any).Deno = { env: { get: () => undefined } };
const fetched: string[] = [];
(globalThis as any).fetch = async (u: string) => { fetched.push(String(u)); return new Response("{}", { status: 500 }); };
const { teamInvite, normalizeMobile, normalizeEmail } = await import("../supabase/functions/_shared/team-invite.ts");

let failed = 0;
function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) console.log("✓ " + name); else { failed++; console.log("✗ " + name, extra ?? ""); }
}

const members: any[] = [];
const invites: any[] = [];
function fake() {
  const q = (table: string) => {
    let op = "select"; let row: any = null; let filters: Array<[string, any]> = [];
    const api: any = {
      select() { return api; }, ilike(c: string, v: any) { filters.push([c, v]); return api; },
      eq(c: string, v: any) { filters.push([c, v]); return api; }, limit() { return api; },
      insert(r: any) { op = "insert"; row = r; return api; },
      update(r: any) { op = "update"; row = r; return api; },
      delete() { op = "delete"; return api; },
      async maybeSingle() {
        if (table === "agency_members") {
          const f = filters.find(([c]) => c === "email" || c === "slug");
          const hit = f && members.find((m) => String(m[f[0]]).toLowerCase() === String(f[1]).toLowerCase());
          return { data: hit ? { id: hit.id, agency_id: hit.agency_id } : null };
        }
        return { data: null };
      },
      async single() {
        if (op === "insert" && table === "agency_members") { const r = { id: "m" + (members.length + 1), ...row }; members.push(r); return { data: r }; }
        if (op === "insert" && table === "agency_invitations") { const r = { token: "tok" + (invites.length + 1), ...row }; invites.push(r); return { data: r }; }
        return { data: null };
      },
      then(res: any) { return Promise.resolve({ error: null }).then(res); },
    };
    return api;
  };
  return { from: q };
}

const caller = { id: "mgr", agency_id: "ag1" };
const names = { agencyName: "משרד", inviterName: "מנהלת" };

check("נייד מנורמל", normalizeMobile("+972 52-111-2222") === "0521112222" && normalizeMobile("031234567") === false && normalizeMobile("") === null);
check("אימייל מנורמל", normalizeEmail(" A@B.co ") === "a@b.co");

let r = await teamInvite(fake(), caller, names, { member_email: "bad", member_phone: "0521112222" }, "invite");
check("אימייל לא תקין נדחה", r.status === 400 && r.body.error === "invalid_email");
r = await teamInvite(fake(), caller, names, { member_email: "a@b.co" }, "invite");
check("בלי נייד נדחה", r.status === 400 && r.body.error === "missing_fields");
r = await teamInvite(fake(), caller, names, { member_email: "a@b.co", member_phone: "031234567" }, "invite");
check("קו נייח נדחה", r.status === 400 && r.body.error === "invalid_phone");

const sb = fake();
r = await teamInvite(sb, caller, names, { member_email: "New@B.co", member_phone: "052-111-2222", member_name: "דנה" }, "invite");
check("הזמנה נוצרת בלי חשבון (user_id ריק, role agent, במשרד של המזמין/ה)",
  r.status === 200 && members[0]?.user_id === null && members[0]?.role === "agent" && members[0]?.agency_id === "ag1" && members[0]?.email === "new@b.co", [r, members[0]]);
check("ההזמנה נרשמת על המזמין/ה", invites[0]?.invited_by === "mgr" && invites[0]?.member_id === members[0]?.id);
check("כישלון משלוח אינו מפיל את ההוספה", r.body.email_sent === false && r.body.wa_sent === false && typeof r.body.invite_url === "string");
r = await teamInvite(sb, caller, names, { member_email: "new@b.co", member_phone: "0521112223" }, "invite");
check("אימייל קיים נעצר", r.status === 409 && r.body.error === "email_in_use");

// הכלי של גבריאלה
const agent = readFileSync("supabase/functions/whatsapp-webhook/agent.ts", "utf8");
const i = agent.indexOf("async function toolInviteTeamMember");
const fn = agent.slice(i, agent.indexOf("async function toolOfficePageLink", i));
check("הכלי רשום ומופעל", agent.includes('name: "invite_team_member"') && agent.includes('case "invite_team_member"'));
check("מנהל/ת פעיל/ה בלבד, לפי הכרטיס", fn.includes('me.role !== "manager"') && fn.includes("!me.active") && fn.includes("ctx.agent.id"));
check("בלי confirmed לא נשלח", fn.indexOf("!confirmedByUser") > 0 && fn.indexOf("!confirmedByUser") < fn.indexOf("teamInvite("));
check("הקישור לא חוזר למודל", !/invite_url/.test(fn));
check("האישור נקבע בקוד: הודעה קצרה של המנהל/ת", fn.includes("inviteConfirmedBy(ctx.userText)") && fn.indexOf("inviteConfirmedBy(ctx.userText)") < fn.indexOf("teamInvite("));
const yesFn = agent.slice(agent.indexOf("const INVITE_YES"), agent.indexOf("async function toolInviteTeamMember"));
const confirmedBy = new Function(yesFn.replace("export function inviteConfirmedBy(text: unknown): boolean", "function inviteConfirmedBy(text)").replace(/const INVITE_YES/, "const INVITE_YES") + "; return inviteConfirmedBy;")();
check("כן קצר מאשר", confirmedBy("כן") && confirmedBy("כן, תזמין") && confirmedBy("מאשר"));
check("טקסט ארוך או בלי אישור לא מאשר", !confirmedBy("") && !confirmedBy("תזמין את דנה ל-a@b.co בבקשה כן אני רוצה שתזמין אותה עכשיו") && !confirmedBy("לא") && !confirmedBy("כנראה"));
check("הכלי רשום כמשנה", readFileSync("supabase/functions/whatsapp-webhook/lookup_turn.ts", "utf8").includes('"invite_team_member"'));
check("אין מחיקה בכלי", !/revoke|delete\(/.test(fn));
check("הפרומפט שולח מחיקה ל-CRM", agent.includes("מחיקת סוכן/ת ותיקון נייד רק ב-CRM"));
check("לא בתור מייל", !readFileSync("supabase/functions/whatsapp-webhook/email-intake.ts", "utf8").includes("invite_team_member"));
check("הפונקציה ב-CRM משתמשת באותה ליבה", readFileSync("supabase/functions/add-team-member/index.ts", "utf8").includes("teamInvite("));

// החלפת מייל הכניסה מהצ'אט (20280603090000): בקשה בלבד, לא מהמייל ולא מקובץ,
// ובלי הפניה לאזור האישי למי שלא מצליח/ה להיכנס.
const media = readFileSync("supabase/functions/whatsapp-webhook/media-intake.ts", "utf8");
const mailQ = readFileSync("supabase/functions/whatsapp-webhook/email-intake.ts", "utf8");
check("מייל כניסה: הכלי רשום ומופעל", agent.includes('name: "login_email_change_request"') && agent.includes('case "login_email_change_request"'));
check("מייל כניסה: לא בתור מייל או קובץ", !mailQ.includes("login_email_change_request") && !media.includes("login_email_change_request"));
check("מייל כניסה: הפרומפט אוסר הפניה לאזור האישי", agent.includes("לעולם אל תפני לאזור האישי") && agent.includes("את לא מחליפה מייל בעצמך"));
const mig = readFileSync("supabase/migrations/20280603090000_login_email_change_request.sql", "utf8");
check("מייל כניסה: הפונקציה רק ל-service_role", /from public, anon, authenticated;\s*grant execute on function public\.login_email_change_request\(uuid, text, text\) to service_role;/.test(mig));
check("מייל כניסה: הפונקציה אינה מעדכנת חשבון", !/update\s+(public\.)?agency_members|update\s+auth\./i.test(mig));

console.log(failed ? `נכשלו ${failed}` : "✓ הזמנת צוות: כל הבדיקות עברו");
process.exit(failed ? 1 : 0);
