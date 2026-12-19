// מנוי חודשי בתשלום: PROFESSIONAL (mid) או Elite (premium), עם חיוב פעיל וחשבון
// פעיל. אותו כלל של העוזרת בוואטסאפ (TIER_ALLOWED + billing_status בוובהוק).
// ‏billing_status ו-active אינם קישוט: בלעדיהם מנוי שפג ממשיך לקבל את היכולת
// (הסקיל new-tier-capability). משמש היום את המנטור בקול (coach-voice).

export const PAID_TIERS: ReadonlySet<string> = new Set(["mid", "premium"]);

export function paidSubscriptionOk(
  m: { tier?: unknown; billing_status?: unknown; active?: unknown } | null | undefined,
): boolean {
  return !!m && m.active === true && m.billing_status === "active" && PAID_TIERS.has(String(m.tier));
}
