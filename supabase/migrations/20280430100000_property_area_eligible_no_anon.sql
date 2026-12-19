-- ============================================================================
-- property_area_eligible: בלי הרשאה ל-anon (ops-triage 14.12.2026)
--
-- ‏20280309090000_property_area.sql נתנה ל-property_area_eligible הרשאת execute
-- ל-anon. אין לה קורא/ת אנונימי/ת: דף הנכס ו-/area3d קוראים ל-property_area_get,
-- שהיא SECURITY DEFINER ומריצה את property_area_eligible כבעלים, ו-CRM קורא
-- ל-property_area_eligible_ids (authenticated בלבד). ההרשאה ל-anon רק פתחה את
-- ‏/rest/v1/rpc/property_area_eligible לכל אחד/ת, עם דגל "המיקום של הנכס מדויק"
-- לכל מזהה, והסוכן התפעולי דיווח עליה (anon_secdef_unguarded, בינוני).
--
-- גם authenticated יוצא: אף לקוח אינו קורא לה ישירות (העורך ב-/area3d קורא ל-
-- property_area_get ו-property_area_save, ה-CRM ל-property_area_eligible_ids),
-- ושלושתן SECURITY DEFINER ונשענות על הרשאת הבעלים. נשאר service_role בלבד.
-- ============================================================================

revoke all on function public.property_area_eligible(uuid) from public, anon, authenticated;
grant execute on function public.property_area_eligible(uuid) to service_role;
