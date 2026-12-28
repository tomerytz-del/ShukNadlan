// ============================================================================
// איזה כרטיס שמור מותר לחייב בחידוש
//
// הזיהוי הוא **לפי התשלום המקורי, לא לפי מייל**. ב-`/payments/tokens/search` אין סינון
// לפי מייל (‏developers.morning.co, נקרא 28.12.2026), וחיפוש בלי סינון מוכר מחזיר את
// הכרטיסים האחרונים של כל העסק: הקוד הקודם היה לוקח את הראשון, של מישהו אחר.
//
// לכן ממסמך ה-320 של הרכישה שפתחה את המנוי לוקחים את הלקוח/ה (`client.id`) ואת 4
// הספרות האחרונות (`payment[].cardNum`), ומחייבים רק כרטיס ששניהם זהים בו. שניהם ולא
// אחד: איננו יודעים אם מורנינג מאחדת לקוחות לפי מייל, ואז לשני אנשים יש client.id אחד.
// כל ספק הוא null, כלומר לא מחייבים.
// ============================================================================

export type CardIdentity = { clientId: string; last4: string };

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** מי שילם/ה ובאיזה כרטיס, מתוך מסמך התשלום. null כשחסר אחד מהם או כשיש יותר מכרטיס אחד. */
// deno-lint-ignore no-explicit-any
export function cardIdentity(doc: any): CardIdentity | null {
  const clientId = text(doc?.client?.id);
  const cards = new Set((Array.isArray(doc?.payment) ? doc.payment : [])
    // ‏3 = כרטיס אשראי
    // deno-lint-ignore no-explicit-any
    .filter((p: any) => Number(p?.type) === 3)
    // deno-lint-ignore no-explicit-any
    .map((p: any) => text(p?.cardNum).slice(-4)));
  const [last4] = cards;
  return clientId && cards.size === 1 && /^\d{4}$/.test(String(last4)) ? { clientId, last4: String(last4) } : null;
}

/** הכרטיס התקף של אותו/ה לקוח/ה עם אותן ספרות. null כשאין, או כששני כרטיסים שונים מתאימים. */
export function pickCardToken(items: unknown, who: CardIdentity): string | null {
  // deno-lint-ignore no-explicit-any
  const own = (Array.isArray(items) ? items : []).filter((t: any) =>
    text(t?.id) && text(t?.externalKey) === who.clientId && text(t?.number).slice(-4) === who.last4 &&
    // ‏1, 2 = תקף. ‏0 נמחק, 3 בוטל, 4 פג
    [1, 2].includes(Number(t?.status)));
  // אותו כרטיס שנשמר פעמיים הוא כרטיס אחד; תוקף או מותג אחר הם כרטיס אחר
  // deno-lint-ignore no-explicit-any
  if (new Set(own.map((t: any) => `${t.expires}|${t.cardType}`)).size !== 1) return null;
  // deno-lint-ignore no-explicit-any
  own.sort((a: any, b: any) => Number(b.creationDate ?? 0) - Number(a.creationDate ?? 0));
  return text(own[0].id);
}
