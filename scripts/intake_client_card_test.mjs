// טופס דרישות שהופך לכרטיס לקוח/ה (ב2): הקישור, התווית, חיבור הפונקציה והמיגרציה.
//   node scripts/intake_client_card_test.mjs
import { readFileSync, readdirSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
const crm = readFileSync("assets/crm.js", "utf8");
const html = readFileSync("crm.html", "utf8");
const agent = readFileSync("agent.html", "utf8");
const intake = readFileSync("supabase/functions/saved-search-intake/index.ts", "utf8");
const mig = readFileSync("supabase/migrations/" + readdirSync("supabase/migrations").find((f) => f.includes("intake_client_card")), "utf8");

// ---- הקישור: מוחלט, על דף הסוכן/ת, עם ?need=1 ----
const a = crm.indexOf("function clientIntakeUrl"), b = crm.indexOf("\n", a);
const src = crm.slice(a, b);
const url = (slug) => new Function("location", "miniSiteUrl", src + "; return clientIntakeUrl();")(
  { origin: "https://shuknadlan.co.il" }, () => "/agent?slug=" + encodeURIComponent(slug));
check("הקישור מוחלט ופותח את האשף", url("dana") === "https://shuknadlan.co.il/agent?slug=dana&need=1", url("dana"));
check("slug עם תווים מיוחדים מקודד", url("דנה כהן").includes("slug=%D7%93") && url("x").endsWith("&need=1"));
check("כפתור בתפריט 'עוד' של הלקוחות, בתוך prop-more-menu",
  /id="clientMoreMenu"[\s\S]*?id="copyIntakeLink"[\s\S]*?<\/details>/.test(html));
check("המאזין לכפתור קיים", /getElementById\('copyIntakeLink'\)\.addEventListener/.test(crm));

// ---- מקור הכרטיס: תווית, אפשרות בטופס, וה-check במסד ----
check("תווית 'טופס דרישות' ב-CLIENT_SOURCE_LABELS", /intake_form:'טופס דרישות'/.test(crm));
check("אפשרות בבורר המקור (אחרת עריכת כרטיס תמחק את המקור)", /<option value="intake_form">טופס דרישות<\/option>/.test(html));
check("ה-check במסד כולל intake_form", /lead_source in \('social','yad2','sign','referral','other','intake_form'\)/.test(mig));

// ---- דף הסוכן/ת פותח את האשף ב-?need ----
check("agent.html פותח את האשף ב-need", /has\('need'\)\)\{\s*openBuyerWizard\(true\)/.test(agent));

// ---- פונקציית הקליטה ----
const callAt = intake.indexOf('rpc("client_from_saved_search"');
check("הקליטה קוראת לפונקציה", callAt > 0);
const guard = intake.slice(Math.max(0, callAt - 260), callAt);
check("רק לחיפוש חדש, ששויך לסוכן/ת ובהסכמה", /!result\.duplicate && assignedAgentId && consent/.test(guard), guard);
const tail = intake.slice(callAt, callAt + 260);
check("כשל בכרטיס רק נרשם ואינו מפיל את הבקשה", /console\.warn\("client_from_saved_search failed/.test(tail) && !/return json/.test(tail));

// ---- המיגרציה ----
check("הפונקציה סגורה ל-service_role בלבד",
  /revoke all on function public\.client_from_saved_search\(uuid\) from public, anon, authenticated;/.test(mig) &&
  /grant execute on function public\.client_from_saved_search\(uuid\) to service_role;/.test(mig));
check("התראה new_lead עם related_client_id ו-suppress_push מפורש",
  /insert into public\.notifications \(agent_id, type, title, body, related_client_id, suppress_push\)/.test(mig) && /'new_lead'/.test(mig));
check("דורשת הסכמה ושיוך", /sold_to_agent_id is null or coalesce\(s\.consent_agent_contact, false\) is not true/.test(mig));
check("בלי מקף ארוך בטקסט", !/[—–]/.test(mig.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n")));

process.exit(failed ? 1 : 0);
