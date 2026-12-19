// המנטור בקול ב-CRM (docs/mentor-voice-plan.md): מה מוקרא, הגייט של המסלול,
// והסדר בפונקציה - הגייט לפני כל דבר שעולה כסף, והתקרה לפני ElevenLabs.
// בלי מודל, בלי מסד, בלי ElevenLabs ובלי דפדפן.
//
//   node --experimental-strip-types scripts/mentor_voice_test.ts

import { readFileSync } from "node:fs";
import { isMp3, isOgg, speakableText } from "../supabase/functions/_shared/tts.ts";
import { paidSubscriptionOk } from "../supabase/functions/_shared/paid-tier.ts";

let failed = 0;
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { failed++; console.error(`✗ ${name}\n   got:  ${g}\n   want: ${w}`); }
  else console.log(`✓ ${name}`);
}
function ok(name: string, cond: boolean) { eq(name, cond, true); }
const read = (p: string) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

// --- הגייט: מנוי חודשי בתשלום בלבד (החלטת תומר, 18.12.2026) ---
eq("PROFESSIONAL פעיל", paidSubscriptionOk({ tier: "mid", billing_status: "active", active: true }), true);
eq("Elite פעיל", paidSubscriptionOk({ tier: "premium", billing_status: "active", active: true }), true);
eq("Pay&GO - לא", paidSubscriptionOk({ tier: "free", billing_status: "active", active: true }), false);
eq("Elite שהתשלום נכשל - לא", paidSubscriptionOk({ tier: "premium", billing_status: "past_due", active: true }), false);
eq("חשבון כבוי - לא", paidSubscriptionOk({ tier: "mid", billing_status: "active", active: false }), false);
eq("בלי שורה - לא", paidSubscriptionOk(null), false);
eq("'Elite' כתצוגה אינו מזהה", paidSubscriptionOk({ tier: "Elite", billing_status: "active", active: true }), false);

// --- מה מוקרא: התקרה של המנטור, ותבליטים ממוספרים יורדים ---
eq("תשובה רגילה", speakableText("כדאי להתקשר אליו היום.", 900), { ok: true, text: "כדאי להתקשר אליו היום." });
eq("רשימה ממוספרת יורדת", speakableText("1. להתקשר\n2. לשלוח CMA", 900), { ok: true, text: "להתקשר\nלשלוח CMA" });
eq("כותרת markdown יורדת", speakableText("## הצעד הבא\nלהתקשר", 900), { ok: true, text: "הצעד הבא\nלהתקשר" });
eq("מעל התקרה = טקסט", speakableText("א".repeat(901), 900), { ok: false, reason: "too_long" });
eq("אותו אורך עובר במנטור ולא בוואטסאפ", [speakableText("א".repeat(700), 900).ok, speakableText("א".repeat(700), 550).ok], [true, false]);
eq("קישור = טקסט", speakableText("ראו https://shuknadlan.co.il/pricing", 900), { ok: false, reason: "link" });
eq("לוכסן = טקסט", speakableText("הלקוח/ה ביקש/ה", 900), { ok: false, reason: "slash" });
eq("סכום נשאר בספרות", speakableText("מחיר של 1,450,000 ₪ ו-2% עמלה", 900).ok, true);

// --- הקובץ שחוזר מ-ElevenLabs ---
eq("mp3 עם ID3", isMp3(new Uint8Array([0x49, 0x44, 0x33, 4, 0])), true);
eq("mp3 בלי ID3 (מסגרת)", isMp3(new Uint8Array([0xff, 0xf3, 0x44, 0xc4])), true);
eq("JSON של שגיאה אינו mp3", isMp3(new TextEncoder().encode('{"detail":"x"}')), false);
eq("Ogg אינו mp3", isMp3(new TextEncoder().encode("OggS\0\0")), false);
eq("Ogg נשאר Ogg", isOgg(new TextEncoder().encode("OggS\0\0")), true);

// --- הסדר בפונקציה ---
const fn = read("supabase/functions/coach-voice/index.ts");
const at = (s: string) => fn.indexOf(s);
ok("המתג נבדק לפני הכול", at("if (!mentorVoiceOn())") > 0 && at("if (!mentorVoiceOn())") < at("auth.getUser()"));
ok("הסוכן/ת מה-JWT, לא מה-body", fn.includes('.eq("user_id", userData.user.id)'));
ok("הגייט לפני התמלול", at("paidSubscriptionOk(me)") > 0 && at("paidSubscriptionOk(me)") < at("transcribeUpload(input.audio)"));
ok("הגייט לפני המודל", at("paidSubscriptionOk(me)") < at("await askCoach("));
ok("ה-probe אחרי הגייט", at("paidSubscriptionOk(me)") < at("if (input.probe)"));
ok("askCoach עם voice", fn.includes("askCoach(service, me.id as string, input.kind as CoachKind, question, { voice: true })"));
ok("התקרה נקראת לפני ElevenLabs", at("const under = await capP;") > 0 && at("const under = await capP;") < at("synthesize(spoken.text"));
ok("tts_chars נרשם יחד עם הקריאה ל-ElevenLabs (נספר גם כשנכשלה)",
  /Promise\.all\(\[\s*synthesize\(spoken\.text[^\]]*tts_chars: spoken\.text\.length/.test(fn));
ok("ארז כברירת מחדל", fn.includes('"AZzja2JCoYeMe9vDQBll"'));
ok("mp3 ולא Ogg (ספארי באייפון)", fn.includes('format: "mp3"'));
ok("כשל בהקראה = תשובה בלי קול, לא שגיאה", /catch \(err\)[\s\S]*?return await skip\(`voice_failed:/.test(fn));

const cfg = read("supabase/config.toml");
ok("coach-voice עם verify_jwt = true", /\[functions\.coach-voice\]\s*\nverify_jwt = true/.test(cfg));

// --- askCoach: ההוראה המדוברת בטקסט של השאלה, לא בפרומפט שבמטמון ---
const ask = read("supabase/functions/_shared/coach/ask.ts");
ok("spokenAnswerNote בטקסט השאלה", ask.includes('"השאלה: " + question + check.guard + (opts.voice ? spokenAnswerNote(me.gender) : "")'));
ok("askSystemPrompt לא מקבל את voice", !/askSystemPrompt\([^)]*voice/.test(ask));
ok("channel רק בשאלה בקול (coach-ask כותבת כמו קודם)", ask.includes('...(opts.voice ? { channel: "voice" } : {})'));

// --- ה-CRM: מה מוצג נקבע בשרת ---
const ui = read("assets/crm-coach.js");
ok("probe ל-coach-voice", ui.includes("{ probe: true }"));
ok("התשובה של ה-probe נשמרת לחשבון עם תוקף", ui.includes("COACH_VOICE_TTL_MS") && ui.includes("'coachVoiceState:' + (currentAgent"));
ok("כבוי לא נשמר, ושמירה ישנה שלו נזרקת", ui.includes("if (r.ok || code === 'coach_voice_tier'){") && ui.includes("saved.state !== 'off'"));
ok("coach_voice_tier = מנעול", ui.includes("code === 'coach_voice_tier' ? 'locked'"));
ok("🎤 רק במצב on", ui.includes("if (coachVoice.state !== 'on') return '';"));
ok("המנעול מפנה למסלולים", ui.includes('href="/pricing"'));
ok("ה-AudioContext נפתח בלחיצה", /function coachMicStart[\s\S]*?coachVoiceUnlock\(\);/.test(ui));
ok("לשונית ברקע מבטלת הקלטה", /visibilitychange[\s\S]*?coachVoice\.rec\.cancel\(\)/.test(ui));

const fe = read("assets/friendly-error.js");
for (const code of ["coach_voice_tier", "coach_voice_off", "coach_voice_silent", "coach_voice_stt_failed", "coach_voice_too_long"]) {
  ok(`תרגום ל-${code}`, fe.includes(`'${code}'`));
}

// --- המחירון: שורה אחת, גייט רשום ---
const pricing = read("pricing.html");
ok("שורה ב-COMPARE: false ל-Pay&GO", pricing.includes("שואלים את המנטור בקול ב-CRM, וגבריאלה עונה בהודעה קולית להודעה קולית', false, true, true]"));

console.log(failed ? `\n${failed} נכשלו` : "\nהכול עבר");
process.exit(failed ? 1 : 0);
