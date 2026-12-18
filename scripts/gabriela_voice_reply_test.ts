// תשובה קולית של גבריאלה (docs/voice-reply-spec.md): הסימון שעובר את התור,
// מה מותר להקריא, לשון הפנייה, התקרות, והגבולות של הכלים החדשים.
// בלי מודל, בלי מסד, בלי ElevenLabs ובלי וואטסאפ.
//
//   node --experimental-strip-types scripts/gabriela_voice_reply_test.ts

import { readFileSync } from "node:fs";
import {
  addressNote,
  quotaDecision,
  speakableText,
  VOICE_MAX_CHARS,
} from "../supabase/functions/whatsapp-webhook/voice-reply.ts";
import { dropSlashForms, isOgg } from "../supabase/functions/_shared/tts.ts";
import { israelStartIso } from "../supabase/functions/_shared/il-time.ts";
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
eq("[[vn]] מוקלד בתחילת הודעה אינו קולית (code-review)", takeVoiceMarks(["[[vn]] מה נשמע"]), { texts: ["[[vn]] מה נשמע"], lastIsVoice: false });

// --- לוכסן: לא מנחשים (code-review, 17.12.2026) ---
eq("ו/או הופך לאו", dropSlashForms("דירה ו/או בית"), "דירה או בית");
eq("הלקוח/ה = בכתב", dropSlashForms("הלקוח/ה ביקש/ה לתאם"), null);
eq("מכירה/השכרה = בכתב", dropSlashForms("זמין למכירה/השכרה"), null);
eq("כשאת/ה = בכתב", dropSlashForms("כשאת/ה מגיע/ה"), null);
eq("בלי לוכסן עובר", dropSlashForms("אפשר לשלוח"), "אפשר לשלוח");
eq("לוכסן במספר אינו מילים", dropSlashForms("3/4 חדרים"), "3/4 חדרים");
eq("speakableText: לוכסן = בכתב", speakableText("שלחת/ה לי"), { ok: false, reason: "slash" });

// --- מה מותר להקריא ---
eq("קישור = בכתב", speakableText("הנה https://shuknadlan.co.il/p/1").ok, false);
eq("טלפון = בכתב", speakableText("תתקשר ל-050-1234567").ok, false);
eq("מייל = בכתב", speakableText("כתוב ל-a@b.co").ok, false);
eq("ארוך = בכתב", speakableText("א".repeat(VOICE_MAX_CHARS + 1)), { ok: false, reason: "too_long" });
eq("סוגריים מרובעים יורדים (תגיות v3)", speakableText("שלום [laughs] לך"), { ok: true, text: "שלום לך" });
eq("אימוג'י והדגשה יורדים", speakableText("*מעולה* 🎉 סגרתי"), { ok: true, text: "מעולה סגרתי" });
eq("סכומים נשארים ספרות", speakableText("המחיר 1,250,000 ₪"), { ok: true, text: "המחיר 1,250,000 ₪" });
eq("ריק", speakableText("🎉").ok, false);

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
eq("בלי לוכסנים גם על לקוחות כשמקריאים", addressNote("female", true).includes("הלקוח/ה"), true);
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

// Meta קיבלה ואז דחתה (status failed): הטקסט נשלח מהשורה, מאותו מספר
const index = readFileSync("supabase/functions/whatsapp-webhook/index.ts", "utf8");
const hs = index.slice(index.indexOf("async function handleStatus("), index.indexOf("async function handlePayload("));
eq("failed על תשובה קולית שולח טקסט", hs.includes('eq("msg_type", "voice")') && hs.includes("withSender(phoneNumberId") && hs.includes("reply(voiceRow.wa_phone"), true);
eq("פעם אחת: תפיסה בעדכון מותנה (status עוד לא failed)", hs.includes('.or("status.is.null,status.neq.failed")') && hs.includes(".update({ status: \"failed\""), true);
eq("גוף השורה הוא התשובה המלאה", index.includes("body: written,"), true);

if (failed) { console.error(`\n${failed} נכשלו`); process.exit(1); }
console.log("\nהכול עבר");
