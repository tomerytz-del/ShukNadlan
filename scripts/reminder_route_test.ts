// איך יוצאת תזכורת בוואטסאפ: node --experimental-strip-types scripts/reminder_route_test.ts
import { metaBlock, pickRoute } from "../supabase/functions/agent-reminders/route.ts";
import { utilityTemplateMessage } from "../supabase/functions/_shared/agent-deep-link.ts";

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(ok ? "✓" : "✗", name); };

const row = (delivery_detail: string | null, last_error: string | null = null) => ({ delivery_detail, last_error });
const tpl = (name: string) => ({ name, lang: "he" });

check("131049 = הגבלה, גם בתשובת השליחה",
  metaBlock([row("131049 · x")]) === "cap" && metaBlock([row(null, "whatsapp 400: 131049")]) === "cap");
check("131050 גובר על 131049", metaBlock([row("131049 · x"), row("131050 · x")]) === "opt_out");
check("131047 אינו חוסם תבניות", metaBlock([row("131047 · x")]) === null && metaBlock([]) === null);

check("בתוך החלון הודעה רגילה עם כפתורים, גם כש-Meta מגבילה תבניות",
  pickRoute({ inWindow: true, block: "cap", templates: [tpl("a")] }).mode === "free");
check("מי שביקש/ה להפסיק מקבל/ת מייל גם בתוך החלון",
  pickRoute({ inWindow: true, block: "opt_out", templates: [tpl("a")] }).mode === "email");
const first = pickRoute({ inWindow: false, block: null, templates: [tpl(""), tpl("reminder"), tpl("notify")] });
check("התבנית הראשונה שהוגדרה", first.mode === "template" && first.template.name === "reminder");
for (const block of ["cap", "opt_out"] as const) {
  const r = pickRoute({ inWindow: false, block, templates: [tpl("a")] });
  check(`חסימה (${block}) = מייל, והסיבה אינה מאריכה את החסימה`,
    r.mode === "email" && metaBlock([row(null, r.reason)]) === null);
}
const none = pickRoute({ inWindow: false, block: null, templates: [tpl("")] });
check("בלי תבנית = מייל, עם שם הסוד", none.mode === "email" && /WHATSAPP_NOTIFY_TEMPLATE/.test(none.reason));

const msg = JSON.stringify(utilityTemplateMessage({
  to: "972500000000", templateName: "n", lang: "he", name: "דנה", summary: "• א", path: "/crm?goto=accNotifPrefs",
}));
check("סיומת הכפתור בלי לוכסן מוביל", msg.includes('"crm?goto=accNotifPrefs"'));

if (failed) { console.log(`נכשלו ${failed}`); process.exit(1); }
console.log("✓ מסלול התזכורת: כל הבדיקות עברו");
