// סגירת משבצת התקציר ורישום ההודעה ביומן, עם מזהה ההודעה של Meta: לפיו
// record_whatsapp_status רושמת אם התקציר נמסר. docs/notifications-center.md.

type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { code?: string; message?: string } | null }> };

export async function finishDigest(sb: Rpc, args: Record<string, unknown>, waId: string | null): Promise<void> {
  let { error } = await sb.rpc("notif_cadence_digest_finish", waId ? { ...args, p_wa_message_id: waId } : args);
  // הפונקציה נפרסת לפני המיגרציה. משבצת שלא נסגרה משתחררת אחרי 10 דקות והתקציר יוצא
  // פעמיים, ולכן עדיף לסגור בלי המזהה.
  if (error?.code === "PGRST202" && waId) ({ error } = await sb.rpc("notif_cadence_digest_finish", args));
  if (error) console.error("digest finish failed", args.p_agent, args.p_slot, error.message);
}

/** ‏wamid מתשובת Meta. גוף שלא נקרא אינו כשל: ההודעה כבר יצאה. */
export async function messageId(res: Response): Promise<string | null> {
  const body = await res.json().catch(() => null) as { messages?: { id?: string }[] } | null;
  return body?.messages?.[0]?.id ?? null;
}
