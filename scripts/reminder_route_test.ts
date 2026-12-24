// איך יוצאת תזכורת בוואטסאפ: node --experimental-strip-types scripts/reminder_route_test.ts
import { metaHoldActive, pickRoute } from "../supabase/functions/agent-reminders/route.ts";
import { utilityTemplateMessage } from "../supabase/functions/_shared/agent-deep-link.ts";

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(ok ? "✓" : "✗", name); };

const now = Date.parse("2026-12-24T12:00:00Z");
const ago = (h: number) => new Date(now - h * 3600_000).toISOString();
const fail = (h: number, delivery_detail: string | null, last_error: string | null = null) =>
  [{ created_at: ago(h), delivery_detail, last_error }];
const tpl = (name: string) => ({ name, lang: "he" });

check("131049 מחזיק 72 שעות", metaHoldActive(fail(71, "131049 · x"), now) && !metaHoldActive(fail(73, "131049 · x"), now));
check("131050 מחזיק 30 יום", metaHoldActive(fail(73, "131050 · x"), now) && !metaHoldActive(fail(31 * 24, "131050"), now));
check("גם שגיאה בתשובת השליחה", metaHoldActive(fail(1, null, "whatsapp 400: 131049"), now));
check("131047 אינו חוסם תבניות", !metaHoldActive(fail(1, "131047 · x"), now));

const free = pickRoute({ inWindow: true, held: true, templates: [tpl("a")] });
check("בתוך החלון תמיד הודעה רגילה עם כפתורים", free.mode === "free");
const first = pickRoute({ inWindow: false, held: false, templates: [tpl(""), tpl("reminder"), tpl("notify")] });
check("התבנית הראשונה שהוגדרה", first.mode === "template" && first.template.name === "reminder");
const notify = pickRoute({ inWindow: false, held: false, templates: [tpl(""), tpl(""), tpl("notify")] });
check("בלי תבנית תזכורות - תבנית ההתראות", notify.mode === "template" && notify.template.name === "notify");
const held = pickRoute({ inWindow: false, held: true, templates: [tpl("a")] });
check("חסימה = מייל, והסיבה אינה מאריכה את החסימה", held.mode === "email" && !metaHoldActive(fail(1, null, held.reason), now));
const none = pickRoute({ inWindow: false, held: false, templates: [tpl("")] });
check("בלי תבנית = מייל, עם שם הסוד", none.mode === "email" && /WHATSAPP_NOTIFY_TEMPLATE/.test(none.reason));

const msg = JSON.stringify(utilityTemplateMessage({
  to: "972500000000", templateName: "n", lang: "he", name: "דנה", summary: "• א", path: "/crm?goto=accNotifPrefs",
}));
check("סיומת הכפתור בלי לוכסן מוביל", msg.includes('"crm?goto=accNotifPrefs"'));

if (failed) { console.log(`נכשלו ${failed}`); process.exit(1); }
console.log("✓ מסלול התזכורת: כל הבדיקות עברו");
