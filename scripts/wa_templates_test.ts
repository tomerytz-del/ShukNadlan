// הבדיקה היומית של תבניות הוואטסאפ: node --experimental-strip-types scripts/wa_templates_test.ts
import { readdirSync, readFileSync } from "node:fs";
import { evaluateTemplates, fetchTemplates, WA_TEMPLATES } from "../supabase/functions/_shared/wa-templates.ts";

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(ok ? "✓" : "✗", name); };

const root = new URL("../supabase/functions/", import.meta.url);
const used = new Set<string>();
for (const f of readdirSync(root, { recursive: true }) as string[]) {
  if (!f.endsWith(".ts") || f.endsWith("wa-templates.ts")) continue;
  for (const m of readFileSync(new URL(f, root), "utf8").matchAll(/["'`](WHATSAPP_[A-Z_]+_TEMPLATE)["'`]/g)) used.add(m[1]);
}
const listed = new Set(WA_TEMPLATES.map((t) => t.env));
const missing = [...used].filter((e) => !listed.has(e));
const stale = [...listed].filter((e) => !used.has(e));
check(`כל סוד של תבנית בקוד רשום ב-WA_TEMPLATES ${missing.join(" ")}`, used.size > 10 && missing.length === 0);
check(`אין ברשימה סוד שהקוד כבר לא קורא ${stale.join(" ")}`, stale.length === 0);

const one = (env: Record<string, string>, live: { name: string; status: string; language: string }[], key: string) =>
  evaluateTemplates((n) => env[n], live).find((r) => r.key === key)!;
const INV = "WHATSAPP_INVITE_TEMPLATE";
const env = { [INV]: "agent_invite" };
const t = (status: string, language = "he") => [{ name: "agent_invite", status, language }];
check("מאושרת = תקין", one(env, t("APPROVED"), INV).problem === null);
check("לא קיימת", one(env, [{ name: "x", status: "APPROVED", language: "he" }], INV).problem === "missing");
check("שפה אחרת", one(env, t("APPROVED", "he_IL"), INV).problem === "language");
check("שפה מהסוד", one({ ...env, [`${INV}_LANG`]: "en" }, t("APPROVED", "en"), INV).problem === null);
check("שפה: הנכונה נבחרת מבין כמה", one(env, [...t("REJECTED", "en"), ...t("APPROVED")], INV).problem === null);
check("נדחתה / הושהתה / ממתינה / סטטוס לא מוכר",
  ["REJECTED", "PAUSED", "PENDING", "ARCHIVED"].every((s) => one(env, t(s), INV).problem === s.toLowerCase()));
check("לא מוגדרת", one({}, t("APPROVED"), INV).problem === "unset");
check("שלוש תבניות הפגישה חולקות סוד שפה", one(
  { WHATSAPP_MEETING_REMINDER_TEMPLATE: "r", WHATSAPP_MEETING_TEMPLATE_LANG: "en" },
  [{ name: "r", status: "APPROVED", language: "en" }], "WHATSAPP_MEETING_REMINDER_TEMPLATE").problem === null);

const reply = (...bodies: [number, unknown][]) => {
  const urls: string[] = [];
  const fetchFn = ((u: string) => {
    urls.push(u);
    const [status, body] = bodies[Math.min(urls.length, bodies.length) - 1];
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as unknown as typeof fetch;
  return { urls, o: { token: "secret-t", wabaId: "1", version: "v23.0", fetchFn } };
};
const thrown = async (p: Promise<unknown>) => { try { await p; return ""; } catch (e) { return (e as Error).message; } };
const paged = reply(
  [200, { data: t("APPROVED"), paging: { next: "u", cursors: { after: "C1" } } }],
  [200, { data: [{ name: "b", status: "APPROVED", language: "he" }], paging: { cursors: { after: "C2" } } }]);
check("עימוד: שני דפים", (await fetchTemplates(paged.o)).length === 2 && paged.urls[1].includes("after=C1"));
check("הטוקן אינו בכתובת", !paged.urls.join().includes("secret-t"));
const denied = await thrown(fetchTemplates(reply([400, { error: { code: 190, message: "expired" } }]).o));
check("טוקן שפג זורק עם הקוד", denied.includes("#190") && !denied.includes("secret-t"));
check("רשימה ריקה היא כשל בבדיקה", !!(await thrown(fetchTemplates(reply([200, { data: [] }]).o))));
check("בלי טוקן זורק", !!(await thrown(fetchTemplates({ ...reply([200, {}]).o, token: "" }))));

if (failed) { console.log(`נכשלו ${failed}`); process.exit(1); }
console.log("✓ תבניות וואטסאפ: כל הבדיקות עברו");
