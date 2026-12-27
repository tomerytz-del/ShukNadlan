// מזהה ההודעה של תקציר ההתראות: node --experimental-strip-types scripts/digest_finish_test.ts
import { finishDigest, messageId } from "../supabase/functions/notification-push/digest-finish.ts";

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(ok ? "✓" : "✗", name); };
const args = { p_agent: "a", p_slot: "s", p_outcome: "sent" };
async function run(waId: string | null, errors: (string | null)[]) {
  const calls: Record<string, unknown>[] = [];
  await finishDigest({
    rpc: async (_fn, a) => { calls.push(a); const code = errors.shift(); return { error: code ? { code, message: code } : null }; },
  }, args, waId);
  return calls;
}
const ok = await run("wamid.1", []);
check("המזהה נשלח", ok.length === 1 && ok[0].p_wa_message_id === "wamid.1");
const old = await run("wamid.1", ["PGRST202"]);
check("לפני המיגרציה המשבצת נסגרת בלי המזהה", old.length === 2 && !("p_wa_message_id" in old[1]));
check("בלי מזהה אין פרמטר", !("p_wa_message_id" in (await run(null, []))[0]));
check("שגיאה אחרת אינה נשלחת שוב", (await run("wamid.1", ["57014"])).length === 1);
check("מזהה מהתשובה", await messageId(new Response('{"messages":[{"id":"wamid.2"}]}')) === "wamid.2");
check("תשובה בלי JSON אינה כשל", await messageId(new Response("ok")) === null);
if (failed) process.exit(1);
