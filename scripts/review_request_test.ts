// בקשת חוות דעת מגבריאלה: הלקוח/ה כותב/ת, לא הסוכן/ת ולא הבוט.
//   node --experimental-strip-types scripts/review_request_test.ts
import { readFileSync } from "node:fs";

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
}
const dir = "supabase/functions/whatsapp-webhook/";
const agent = readFileSync(dir + "agent.ts", "utf8");
const def = agent.slice(agent.indexOf('name: "request_review"'), agent.indexOf('name: "office_page_link"'));
const fn = agent.slice(agent.indexOf("async function toolRequestReview"), agent.indexOf("async function toolOfficePageLink"));

check("לקוח/ה ובעל/ת נכס דרך הזמנה שהמסד בודק", fn.includes("_review_invite_core") && fn.includes("/review-request?invite=") && fn.includes("p_agent: ctx.agent.id") && def.includes("client_id") && def.includes("property_id"));
check("מזהה אחד בדיוק בקריאה", fn.includes("given.length !== 1"));
check("הכלי רשום ומופעל", agent.includes('name: "request_review"') && agent.includes('case "request_review"'));
check("אין שדה נוסח או טקסט בכלי", !/text|review_text|comment|body|content/i.test(def.slice(def.indexOf("properties"), def.indexOf("required"))));
check("הליד של הסוכן/ת בלבד, ורק פתוח", fn.includes('.eq("agent_id", ctx.agent.id)') && fn.includes('lead.status !== "unlocked"'));
check("ליד שכבר נכתבה עליו חוות דעת לא נשלח שוב", fn.includes('from("reviews")') && fn.includes("linked_lead_id") && fn.includes("already_reviewed"));
check("הקישור הוא טופס הלקוח/ה (review-request?lead=), בלי נוסח בהודעה", fn.includes("/review-request?lead=${leadId}") && !fn.includes("input.text"));
check("כפתור בלבד, מהמספר של הסוכן/ת (waShortLink)", fn.includes('kind: "cta"') && fn.includes("waShortLink"));
check("אין כתיבה ישירה לטבלאות הביקורות וההזמנות", !/\.(insert|update|upsert)\(/.test(fn.replace(/wa_share_links/g, "")) );
check("הפרומפט אוסר לנסח חוות דעת", agent.includes("חוות דעת על הסוכן/ת נכתבת רק על ידי הלקוח/ה") && agent.includes("request_review"));
check("לא בתור מייל או קובץ", !readFileSync(dir + "email-intake.ts", "utf8").includes("request_review") && !readFileSync(dir + "media-intake.ts", "utf8").includes("request_review"));
check("אין מקף ארוך בטקסטים שהסוכן/ת רואה", !/[—–]/.test(fn.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));

if (failed) { console.error(`\nנכשלו ${failed}`); process.exit(1); }
console.log("\n✓ בקשת חוות דעת: כל הבדיקות עברו");
