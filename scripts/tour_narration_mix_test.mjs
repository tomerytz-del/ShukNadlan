// הערבוב של הקריינות עם המוזיקה (mixNarration ב-tour_capture/capture.mjs): ffmpeg אמיתי על קול סינתטי.
// בודק שהקובץ יוצא mp3 באורך הקול ועוד 3.2 שניות, ובעוצמה סביב ‎-16 LUFS. בלי ffmpeg - מדלג.
//   node scripts/tour_narration_mix_test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mixNarration } from "./tour_capture/capture.mjs";

try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { console.log("אין ffmpeg - מדלג"); process.exit(0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mixtest-"));
const voice = path.join(dir, "voice.mp3"), out = path.join(dir, "out.mp3");
// "קול": 4 שניות של צליל מונו ב-22kHz, כמו פלט של ElevenLabs (שונה מהמוזיקה בקצב הדגימה ובערוצים)
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=4", "-ar", "22050", "-ac", "1", "-b:a", "64k", voice]);
for (const offset of [0, 65]) {
  const total = await mixNarration(voice, out, offset);
  const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString());
  assert.ok(Math.abs(dur - total) < 0.3 && Math.abs(total - 7.2) < 0.2, `אורך ${dur} מול ${total}`);
  const stats = spawnSync("ffmpeg", ["-hide_banner", "-i", out, "-af", "ebur128", "-f", "null", "-"]).stderr.toString();
  const lufs = Number((stats.match(/I:\s+(-?[\d.]+) LUFS\s*\n\s*Threshold/) || [])[1]);
  assert.ok(lufs > -19 && lufs < -13, `עוצמה ${lufs}`);
  console.log(`✓ offset ${offset}: ${dur.toFixed(2)}s, ${lufs} LUFS`);
}
fs.rmSync(dir, { recursive: true, force: true });
