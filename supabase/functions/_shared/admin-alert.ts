// התראה אחת למנהלי הפלטפורמה, לא בכל אירוע. משותף לוובהוק של וואטסאפ (כשל מודל,
// התקרה של התשובות הקוליות) ולמנטור בקול (coach-voice, התקרה היומית).

/** השאילתות מול supabase. הלוגיקה לא מייבאת את הלקוח, כדי שתיבדק ב-node. */
export interface AdminAlertDb {
  /** כמה התראות מאותו סוג ואותה כותרת נכתבו מאז `since`. */
  recentCount(type: string, title: string, sinceIso: string): Promise<number>;
  adminIds(): Promise<string[]>;
  insert(rows: { agent_id: string; type: string; title: string; body: string }[]): Promise<string | null>;
}

// deno-lint-ignore no-explicit-any
export function adminAlertDbFor(supabase: any): AdminAlertDb {
  return {
    recentCount: async (type, title, since) => {
      const { count } = await supabase.from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("type", type)
        .eq("title", title)
        .gte("created_at", since);
      return count ?? 0;
    },
    adminIds: async () => {
      const { data } = await supabase.from("agency_members")
        .select("id")
        .eq("is_platform_admin", true)
        .eq("active", true);
      return ((data || []) as { id: unknown }[]).map((r) => String(r.id));
    },
    insert: async (rows) => {
      const { error } = await supabase.from("notifications").insert(rows);
      return error?.message ?? null;
    },
  };
}

/**
 * התראה למנהלי הפלטפורמה, אלא אם התראה עם אותו סוג ואותה כותרת כבר נכתבה מאז
 * `sinceIso`. הכפילות נבדקת לפני הכתיבה ואינה אטומית: שתי בקשות באותו רגע
 * יכולות לשלוח שתיים - מספיק להתראה תפעולית.
 */
export async function notifyPlatformAdminsOnce(
  db: AdminAlertDb,
  alert: { type: string; title: string; body: string; sinceIso: string },
): Promise<void> {
  const { type, title, sinceIso } = alert;
  try {
    if (await db.recentCount(type, title, sinceIso) > 0) return;
    const ids = await db.adminIds();
    if (!ids.length) return;
    const body = alert.body.replace(/\s+/g, " ").slice(0, 300);
    const err = await db.insert(ids.map((agent_id) => ({ agent_id, type, title, body })));
    if (err) console.error("admin alert failed", err);
  } catch (err) {
    console.error("admin alert failed", err);
  }
}
