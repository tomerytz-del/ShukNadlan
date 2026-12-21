// הודעת הפתיחה של גבריאלה אחרי אימות כניסה: הנוסח, והחיווט ב-index.ts.
//   node --experimental-strip-types scripts/login_welcome_test.ts

import { readFileSync } from "node:fs";
import { loginWelcomeText } from "../supabase/functions/whatsapp-webhook/login-welcome.ts";

let failed = 0;
function ok(name: string, cond: boolean) {
  console.log(`${cond ? "ok  " : "FAIL"} ${name}`);
  if (!cond) failed++;
}

const fresh = loginWelcomeText("דנה", false);
const veteran = loginWelcomeText("", true);
ok("השם גבריאלה בהודעה (assistantIntroduced מחפש אותו)", fresh.includes("גבריאלה") && veteran.includes("גבריאלה"));
ok("פונה בשם", fresh.startsWith("היי דנה, "));
ok("בלי שם: 'היי,' לבד", veteran.startsWith("היי, "));
ok("בלי נכס: מזמינה לנכס הראשון", fresh.includes("הנכס הראשון"));
ok("עם נכס: בלי 'הנכס הראשון'", !veteran.includes("הנכס הראשון"));
ok("בלי מקף ארוך", !/[—–]/.test(fresh + veteran));
ok("בלי 'מתווך'", !/מתווכ/.test(fresh + veteran));

// החיווט: אחרי תשובת האימות, ורק כשהאימות לא נכשל.
const src = readFileSync(new URL("../supabase/functions/whatsapp-webhook/index.ts", import.meta.url), "utf8");
ok("נקראת אחרי תשובת האימות, רק בהצלחה ורק במספר של הסוכנים",
  /wa_login_verify[\s\S]{0,400}await reply\(from, error \?[\s\S]{0,300}if \(!error && !isPublicNumber\(msg\._phone_number_id\)\) await maybeWelcomeAfterLogin\(/.test(src));
const fn = src.slice(src.indexOf("async function maybeWelcomeAfterLogin"));
const body = fn.slice(0, fn.indexOf("\n}\n"));
ok("האימות נבדק לפי user_id ובחלון זמן", body.includes('.eq("user_id", agent.user_id)') && body.includes('.gt("verified_at"'));
ok("ההודעה נכנסת להיסטוריה", body.includes("appendOpsHistory([], text, LOGIN_WELCOME_HISTORY_NOTE)"));
ok("שליחה שנכשלה מורידה את השורה", /if \(!\(await sendReply\(from, text, agent\.id\)\)\)[\s\S]{0,300}\.delete\(\)/.test(body));
ok("היכרות שלא יצאה אינה נספרת", /async function assistantIntroduced[\s\S]{0,400}\.is\("error", null\)/.test(src));

if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log("\nall passed");
