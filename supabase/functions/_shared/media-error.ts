// שגיאה של שלב בשליחת מדיה, עם הסטטוס: ElevenLabs (tts), העלאה ל-Meta (upload),
// ושליחת הודעה (send - כל postMessage). ההודעה עצמה זהה למה שנזרק לפני כן, ולכן
// קוד שרק רושם את err.message לא מרגיש בשינוי. ‏index.ts (replyVoice) קורא את
// stage ו-status בלי לפענח טקסט.

export type MediaStage = "tts" | "upload" | "send";

export class MediaStageError extends Error {
  stage: MediaStage;
  status: number | null;
  constructor(stage: MediaStage, status: number | null, message: string) {
    super(message);
    this.stage = stage;
    this.status = status;
  }
}
