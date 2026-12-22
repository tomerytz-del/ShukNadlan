// ============================================================================
// קוד בן 6 ספרות (000000-999999) לאימות בהודעה או במייל.
//
// ‏crypto.getRandomValues ולא Math.random: הקוד הוא מה שחוסם, ומחולל
// פסאודו-אקראי שאפשר לנחש את מצבו אינו חוסם דבר. ‏rejection sampling ולא
// ‎% 1000000‎ - חלוקה במודולו על טווח שאינו חזקה של שתיים מטה את ההתפלגות
// לטובת הקודים הנמוכים. ‏agreement-sign ו-join-agency.
// ============================================================================

export function newOtpCode(): string {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xFFFFFFFF / 1_000_000) * 1_000_000;
  let n: number;
  do { crypto.getRandomValues(buf); n = buf[0]; } while (n >= limit);
  return String(n % 1_000_000).padStart(6, "0");
}
