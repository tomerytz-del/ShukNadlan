// תחילת היום או החודש בשעון ישראל, כ-ISO. משותף למונה השימוש ההוגן (חודש) ולתקרות
// של התשובות הקוליות (יום). הסטייה האפשרית היא שעת החלפת שעון בתוך החודש - שעה
// אחת בגבול, וזה מספיק למונים.
export function israelStartIso(unit: "day" | "month", now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jerusalem", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const wall = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  const offsetMs = wall - now.getTime();
  return new Date(Date.UTC(get("year"), get("month") - 1, unit === "day" ? get("day") : 1) - offsetMs).toISOString();
}
