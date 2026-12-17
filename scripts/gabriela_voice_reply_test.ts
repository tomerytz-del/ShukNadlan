// תשובה קולית של גבריאלה (docs/voice-reply-spec.md): הסימון שעובר את התור,
// מה מותר להקריא, לשון הפנייה, התקרות, והגבולות של הכלים החדשים.
// בלי מודל, בלי מסד, בלי ElevenLabs ובלי וואטסאפ.
//
//   node --experimental-strip-types scripts/gabriela_voice_reply_test.ts

import { readFileSync } from "node:fs";
import {
  addressNote,
  isOgg,
  quotaDecision,
  resolveGenderSlashes,
  speakableText,
  VOICE_MAX_CHARS,
} from "../supabase/functions/whatsapp-webhook/voice-reply.ts";
import { israelStartIso } from "../supabase/functions/whatsapp-webhook/il-time.ts";
import { markVoiceNote, nextRequeue, takeQueueMarks as takeVoiceMarks } from "../supabase/functions/whatsapp-webhook/turn-lock.ts";

let failed = 0;
function eq(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g !== w) { failed++; console.error(`✗ ${name}\n   got:  ${g}\n   want: ${w}`); }
  else console.log(`✓ ${name}`);
}

// --- הסימון: עובר את הרצף ואת ההחזרה לתור, ויורד לפני המודל ---
eq("סימון יורד", takeVoiceMarks([markVoiceNote("מה עם הנכס")]), { texts: ["מה עם הנכס"], lastIsVoice: true });
eq("טקסט אחרי קולית = טקסט", takeVoiceMarks([markVoiceNote("א"), "ב"]).lastIsVoice, false);
eq("קולית אחרי טקסט = קולית", takeVoiceMarks(["א", markVoiceNote("ב")]).lastIsVoice, true);
eq("סימון אחרי [[rq:1]] (תור שחזר)", takeVoiceMarks([nextRequeue(markVoiceNote("ב")).text]), { texts: ["ב"], lastIsVoice: true });
eq("ריק בסוף לא קובע", takeVoiceMarks([markVoiceNote("ב"), "  "]).lastIsVoice, true);
eq("סימון שהמשתמש/ת הקליד/ה באמצע אינו קולית", takeVoiceMarks(["שלום [[vn]]"]).lastIsVoice, false);

// --- לשון פנייה בלוכסן ---
eq("זכר", resolveGenderSlashes("שלחת/ה לי", "male"), "שלחת לי");
eq("נקבה, ענה/תה", resolveGenderSlashes("ענה/תה", "female"), "ענתה");
eq("את/ה לנקבה", resolveGenderSlashes("את/ה צריכה", "female"), "את צריכה");
eq("את/ה לזכר", resolveGenderSlashes("את/ה צריך", "male"), "אתה צריך");
eq("לו/לה", resolveGenderSlashes("תגיד לו/לה", "female"), "תגיד לה");
eq("לו/ה", resolveGenderSlashes("לו/ה", "female"), "לה");
eq("נקבה, מוסיף/ה", resolveGenderSlashes("מוסיף/ה", "female"), "מוסיפה");
eq("נקבה, סופית", resolveGenderSlashes("מחפש/ת", "female"), "מחפשת");
eq("לא ידוע = לא מקריאים", resolveGenderSlashes("שלחת/ה", null), null);
eq("ו/או אינו מגדר", resolveGenderSlashes("דירה ו/או בית", null), "דירה או בית");
eq("מילה שלמה", resolveGenderSlashes("הוא/היא", "female"), "היא");

// --- מה מותר להקריא ---
eq("קישור = בכתב", speakableText("הנה https://shuknadlan.co.il/p/1", "male").ok, false);
eq("טלפון = בכתב", speakableText("תתקשר ל-050-1234567", "male").ok, false);
eq("מייל = בכתב", speakableText("כתוב ל-a@b.co", "male").ok, false);
eq("ארוך = בכתב", speakableText("א".repeat(VOICE_MAX_CHARS + 1), "male"), { ok: false, reason: "too_long" });
eq("סוגריים מרובעים יורדים (תגיות v3)", speakableText("שלום [laughs] לך", "male"), { ok: true, text: "שלום לך" });
eq("אימוג'י והדגשה יורדים", speakableText("*מעולה* 🎉 סגרתי", "male"), { ok: true, text: "מעולה סגרתי" });
eq("סכומים נשארים ספרות", speakableText("המחיר 1,250,000 ₪", "male"), { ok: true, text: "המחיר 1,250,000 ₪" });
eq("ריק", speakableText("🎉", "male").ok, false);

// --- Ogg ---
eq("OggS", isOgg(new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0])), true);
eq("לא Ogg (MP3)", isOgg(new Uint8Array([0x49, 0x44, 0x33, 0x04])), false);

// --- התקרות: הכללית קודם, ובדיוק בתקרה כבר בכתב ---
eq("מתחת לתקרות", quotaDecision(29, 999, 30, 1000), { ok: true });
eq("סוכן/ת בתקרה", quotaDecision(30, 10, 30, 1000), { ok: false, reason: "agent_cap" });
eq("כללית בתקרה גוברת", quotaDecision(30, 1000, 30, 1000), { ok: false, reason: "global_cap" });

// --- תחילת היום בישראל (חורף UTC+2, קיץ UTC+3) ---
eq("חורף", israelStartIso("day", new Date("2026-12-17T21:30:00Z")), "2026-12-16T22:00:00.000Z");
eq("קיץ", israelStartIso("day", new Date("2026-07-01T10:00:00Z")), "2026-06-30T21:00:00.000Z");

eq("תחילת חודש", israelStartIso("month", new Date("2026-12-17T10:00:00Z")), "2026-11-30T22:00:00.000Z");

// --- הוראת הפנייה ---
eq("זכר בהוראה", addressNote("male", false).includes("זכר"), true);
eq("נקבה בהוראה", addressNote("female", false).includes("נקבה"), true);
eq("הקראה מוזכרת רק כשמקריאים", [addressNote("male", true) !== addressNote("male", false)], [true]);

// --- הכלים החדשים: כתיבה, ולכן לא בתור מייל/מסמך, ובכן ב-MUTATING_TOOLS ---
const media = readFileSync("supabase/functions/whatsapp-webhook/media-intake.ts", "utf8");
const email = readFileSync("supabase/functions/whatsapp-webhook/email-intake.ts", "utf8");
const lookup = readFileSync("supabase/functions/whatsapp-webhook/lookup_turn.ts", "utf8");
const agent = readFileSync("supabase/functions/whatsapp-webhook/agent.ts", "utf8");
for (const tool of ["voice_replies", "set_address_gender"]) {
  eq(`${tool} לא ב-MEDIA_TOOLS/EMAIL_TOOLS`, [media, email].some((s) => s.includes(`"${tool}"`)), false);
  eq(`${tool} ב-MUTATING_TOOLS`, lookup.includes(`"${tool}",`), true);
  eq(`${tool} מוגדר ומנותב`, agent.includes(`name: "${tool}"`) && agent.includes(`case "${tool}":`), true);
}
// address_note הוא הקשר של התור, לא חלק מ-SYSTEM_STATIC (מטמון)
const staticBlock = agent.slice(agent.indexOf("const SYSTEM_STATIC"), agent.indexOf("const SYSTEM_STATIC") + 200000);
eq("address_note לא ב-SYSTEM_STATIC", /SYSTEM_STATIC[^;]*address_note/.test(staticBlock.split("`;")[0]), false);

if (failed) { console.error(`\n${failed} נכשלו`); process.exit(1); }
console.log("\nהכול עבר");
