// כרטיסי סוכנים לפי מספר רישיון - ראו הערה בפונקציה.

/** מספרי רישיון מוקלדים עם רווחים ומקפים לסירוגין; ההשוואה על הספרות בלבד. */
export const normLicense = (raw: unknown) => String(raw ?? "").replace(/[\s-]/g, "").trim();

/* כל הכרטיסים הפתוחים שנושאים את הרישיון. כרטיס שנמחק (‏erase_agent_account) שומר
   את המספר אבל אינו אדם שמחזיק בו עוד, ולכן לא נספר בבדיקות הייחודיות ובחיפוש
   ה-claim: אחרת מי שמחק/ה ונרשם/ה שוב נחסם/ת ב-license_in_use. ההטבה על אותו רישיון
   נשמרת ב-grant_launch_promo.

   ההשוואה על ספרות בלבד, ולכן היא נעשית כאן ולא ב-SQL. **ה-PostgREST חותך תשובה
   ב-1,000 שורות בשקט**, ולכן קוראים בעמודים לפי id עד שעמוד חוזר קצר: כרטיס שנשאר
   מחוץ לעמוד הראשון היה גורם ל"רישיון פנוי" שגוי, ול-`claim` שלא מוצא כרטיס קיים.
   העלות ליניארית במספר הכרטיסים (הקריאות רצות בהרשמה, ב-claim ובהגדרת רישיון בלבד);
   כשיהיו עשרות אלפים, לעבור לעמודת רישיון מנורמלת במסד. שגיאת קריאה נזרקת, לא
   נחשבת "פנוי", וה-catch החיצוני של הפונקציה מחזיר שגיאה. */
export async function cardsWithLicense(supabase: any, license: string, columns = ""): Promise<any[]> {
  const PAGE = 1000;
  const found: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("agency_members").select(columns ? `id, license_number, ${columns}` : "id, license_number")
      .not("license_number", "is", null).is("erased_at", null)
      .order("id").range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const r of data || []) if (normLicense(r.license_number) === license) found.push(r);
    if ((data || []).length < PAGE) return found;
  }
}
