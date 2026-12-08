// הכפתור לדף הבדיקה התכנונית (/plan?k=) - התווית והקישור, במקום אחד.
// ‏planningButton (‏agent.ts) ודף מידע שנשלח כקובץ (‏planning-sheet-intake.ts)
// שולחים את אותו כפתור. הסקיל planning-page.

/** עד 20 תווים: Meta דוחה מעבר לזה את ההודעה כולה. */
export const PLANNING_BUTTON_LABEL = "📄 מידע תכנוני";

export type PlanningTarget = { city?: string; street?: string; house_number?: string; gush?: string; helka?: string };

/** קישור חדש לדף הבדיקה, או undefined: אין כתובת לאתר, תקרה יומית, או תקלה. */
export async function planningLinkUrl(
  // deno-lint-ignore no-explicit-any
  supabase: any, agentId: string, siteBase: string, q: PlanningTarget,
): Promise<string | undefined> {
  if (!siteBase) return undefined;
  const { data, error } = await supabase.rpc("planning_link_create", {
    p_agent: agentId, p_city: q.city ?? null, p_street: q.street ?? null,
    p_house_number: q.house_number ?? null, p_gush: q.gush ?? null, p_helka: q.helka ?? null,
  });
  if (error) console.warn("planning link:", error.message);
  return data ? `${siteBase}/plan?k=${data}` : undefined;
}
