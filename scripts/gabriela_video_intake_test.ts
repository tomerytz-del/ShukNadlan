// סרטון שנשלח לגבריאלה (‏video-intake.ts): אורך מתוך mvhd, הדחיות, והחיווט.
// node --experimental-strip-types scripts/gabriela_video_intake_test.ts
import { readFileSync } from "node:fs";
// ‏_shared/property-video.ts קורא Deno.env בטעינה; ב-node נותנים לו סביבה ריקה.
(globalThis as Record<string, unknown>).Deno ??= { env: { get: () => undefined } };
const { checkVideo, VIDEO_CRM_WHERE, VIDEO_RECEIVED_MARK, videoReceivedLine } =
  await import("../supabase/functions/whatsapp-webhook/video-intake.ts");
const { mp4SecondsFromBytes: mp4DurationSeconds } =
  await import("../supabase/functions/_shared/property-video.ts");

let failed = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "✓" : "✗"} ${name}`);
  if (!ok) failed++;
}

function box(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + body.length);
  new DataView(out.buffer).setUint32(0, out.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  return out;
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
/** קובץ MP4 מינימלי: ftyp, ‏mdat, ו-moov בסוף (כמו שטלפונים כותבים). */
function mp4(seconds: number, version = 0): Uint8Array {
  const timescale = 1000;
  const body = new Uint8Array(version === 1 ? 112 : 100); // גודל mvhd אמיתי
  const v = new DataView(body.buffer);
  body[0] = version;
  if (version === 1) { v.setUint32(20, timescale); v.setUint32(28, seconds * timescale); }
  else { v.setUint32(12, timescale); v.setUint32(16, seconds * timescale); }
  return concat(box("ftyp", new Uint8Array(8)), box("mdat", new Uint8Array(64)), box("moov", box("mvhd", body)));
}

check("אורך, גרסה 0", mp4DurationSeconds(mp4(42)) === 42);
check("אורך, גרסה 1", mp4DurationSeconds(mp4(17, 1)) === 17);
check("קובץ שאינו MP4 - null ולא חריגה", mp4DurationSeconds(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])) === null);
// "mvhd" שמופיע במקרה בתוך הווידאו הדחוס, לפני ה-moov האמיתי, אינו נקרא כאורך.
{
  const junk = new Uint8Array(64).fill(0xff);
  junk.set([0x6d, 0x76, 0x68, 0x64], 20);
  const file = concat(box("ftyp", new Uint8Array(8)), box("mdat", junk), mp4(25).slice(16 + 72));
  check("רצף mvhd מקרי ב-mdat לא מטעה", mp4DurationSeconds(file) === 25);
}
check("קובץ ריק - null", mp4DurationSeconds(new Uint8Array(0)) === null);

const ok = checkVideo(mp4(30), "video/mp4");
check("סרטון של 30 שניות עובר", ok.ok && ok.ext === "mp4" && ok.seconds === 30);
check("דקה וחצי ושנייה עוברת (מרווח)", checkVideo(mp4(91), "video/mp4").ok);
const long = checkVideo(mp4(95), "video/mp4");
check("95 שניות נדחה, עם האורך בהודעה", !long.ok && long.code === "too_long" && long.reply.includes("95"));
const fmt = checkVideo(mp4(10), "video/3gpp");
check("3gpp נדחה, עם הדרך ב-CRM", !fmt.ok && fmt.code === "format" && fmt.reply.includes(VIDEO_CRM_WHERE));
check("אורך שלא נקרא אינו חוסם", checkVideo(new Uint8Array(100), "video/mp4; codecs=avc1").ok);
check("שורת הסימון נושאת את הסימן", videoReceivedLine(30).startsWith(VIDEO_RECEIVED_MARK) && videoReceivedLine(null).startsWith(VIDEO_RECEIVED_MARK));
check("אין מקף ארוך בנוסחים", !/[—–]/.test(VIDEO_CRM_WHERE + long.reply + (fmt.ok ? "" : fmt.reply)));

// החיווט: הכלי קיים, נחשב כתיבה, ואינו פתוח לתור מייל או קובץ.
const dir = new URL("../supabase/functions/whatsapp-webhook/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, dir), "utf8");
const agent = read("agent.ts"), index = read("index.ts");
check("attach_video מוגדר ומנותב", agent.includes('name: "attach_video"') && agent.includes('case "attach_video"'));
check("הפרומפט מכיר את הסימן", agent.includes(VIDEO_RECEIVED_MARK));
check("כלי כתיבה", read("lookup_turn.ts").includes('"attach_video"'));
check("לא בתור מייל ולא בתור קובץ", !read("email-intake.ts").includes("attach_video") && !read("media-intake.ts").includes("attach_video"));
check("הוובהוק קולט סרטון", index.includes('case "video"') && index.includes("storeInboundVideo("));
check("אין עוד \"מהדשבורד\" בלי הסבר", !index.includes("סרטונים אפשר להעלות מהדשבורד"));
// השדה שהנוסח מפנה אליו חייב להתקיים ב-CRM, אחרת גבריאלה שוב מפנה למקום שאינו.
const crm = readFileSync(new URL("../crm.html", import.meta.url), "utf8");
check("השדה ב-CRM קיים בשמות שבנוסח",
  crm.includes("תיאור ומדיה") && crm.includes("סרטון הנכס") && crm.includes("+ העלאת סרטון מהמכשיר"));

if (failed) { console.error(`${failed} נכשלו`); process.exit(1); }
console.log("הכול עבר");
