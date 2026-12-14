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
-- authenticated ו-service_role נשארים: העורך ב-/area3d מחובר, ו-property_area_get
-- ו-property_area_save נשענות על הרשאת הבעלים ולא על זו.
-- ============================================================================

revoke all on function public.property_area_eligible(uuid) from public, anon, authenticated;
grant execute on function public.property_area_eligible(uuid) to authenticated, service_role;
