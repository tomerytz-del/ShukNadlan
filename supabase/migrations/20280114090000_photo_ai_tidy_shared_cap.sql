-- "סידור הבית": פעולת AI שנייה בעורך התמונות, ותקרה יומית אחת לכל הפעולות.
--
-- מה חסר היום: photo_ai_begin (20280113090000) מכירה רק 'declutter', והתקרה
-- שלה (photo_ai_declutter_daily_cap, 10 ביום) נספרת לפי סוג הפעולה. פעולה
-- שנייה באותו מבנה הייתה מכפילה את העלות היומית לסוכן/ת.
--
-- מה נכנס (החלטת תומר, 5.12.2026):
--   1. הסוג 'tidy' - מסיר רק חפצים קטנים וניידים; הרהיטים נשארים. הגייט
--      מפסיק לבדוק את שם הסוג: עם תקרה משותפת הוא אינו מתפצל לפיו.
--   2. photo_ai_daily_cap = 15: תקרה **משותפת** לכל פעולות ה-AI בתמונות,
--      במקום תקרה לכל סוג. המפתח הישן נמחק, כדי שלא יישאר מספר שאיש אינו קורא.
--   3. accepted_at + photo_ai_accept: האם התוצאה אושרה ונכנסה לגלריה. בלי זה
--      יודעים כמה ביקשו ולא כמה מהתוצאות היו טובות מספיק כדי להשתמש בהן.
--      הסימון אינו משפיע על התקרה ואינו הרשאה לשום דבר.

alter table public.photo_ai_edits add column if not exists accepted_at timestamptz;

-- אם מישהו כבר שינה את התקרה הישנה (למשל הוריד אותה כבלם עלות, או ל-0 כדי
-- לכבות), הערך שלו עובר למפתח החדש. רק ברירת המחדל (10) הופכת ל-15.
insert into public.pricing_config (key, value, description)
select 'photo_ai_daily_cap',
       coalesce((select o.value::numeric from public.pricing_config o
                  where o.key = 'photo_ai_declutter_daily_cap' and o.value::numeric <> 10), 15),
       'מקסימום עריכות תמונה ב-AI ליום לסוכן/ת, לכל הסוגים יחד (ניקוי ריהוט, סידור הבית) - Elite, בחינם'
on conflict (key) do nothing;

delete from public.pricing_config where key = 'photo_ai_declutter_daily_cap';

create or replace function public.photo_ai_begin(p_agent_id uuid, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap   integer;
  v_used  integer;
  v_failed integer;
  v_id    uuid;
  v_day   timestamptz := date_trunc('day', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem';
begin
  -- רשימת הסוגים היא של property-photo-ai (KINDS), הקורא היחיד. כאן הסוג הוא
  -- תווית על השורה בלבד, ולכן פעולה חדשה אינה דורשת מיגרציה שכותבת את הגייט מחדש.
  if p_agent_id is null or coalesce(p_kind, '') = '' then
    return jsonb_build_object('error', 'missing_fields');
  end if;

  if not public.property_virtual_tour_eligible(p_agent_id) then
    return jsonb_build_object(
      'error', 'tier_required',
      'required_tier', 'premium',
      'detail', 'עריכת תמונה ב-AI זמינה במסלול Elite.');
  end if;

  -- שתי לחיצות במקביל לא עוברות יחד את התקרה
  perform pg_advisory_xact_lock(hashtextextended('photo_ai:' || p_agent_id::text, 0));

  v_cap := coalesce(
    (select value::integer from public.pricing_config where key = 'photo_ai_daily_cap'), 15);

  delete from public.photo_ai_edits e
   where e.agent_id = p_agent_id
     and e.created_at < now() - interval '7 days';

  -- התקרה משותפת לכל הסוגים: אין סינון לפי kind
  select count(*) filter (where e.status = 'done'
                             or (e.status = 'pending' and e.created_at > now() - interval '5 minutes')),
         count(*) filter (where e.status = 'failed')
    into v_used, v_failed
    from public.photo_ai_edits e
   where e.agent_id = p_agent_id
     and e.created_at >= v_day;

  -- קבוע ולא נגזר מהתקרה: הגדלת התקרה לא אמורה להגדיל גם את מספר הכישלונות המותר
  if v_failed >= 30 then
    return jsonb_build_object(
      'error', 'rate_limited',
      'detail', 'יותר מדי ניסיונות שנכשלו היום. אפשר להמשיך מחר, או לפנות אלינו.');
  end if;

  if v_used >= v_cap then
    return jsonb_build_object(
      'error', 'rate_limited',
      'detail', 'הגעת למכסה היומית של עריכת תמונות ב-AI (' || v_cap || ' תמונות). אפשר להמשיך מחר.');
  end if;

  insert into public.photo_ai_edits (agent_id, kind)
  values (p_agent_id, p_kind)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

comment on function public.photo_ai_begin(uuid, text) is
  'הגייט של עריכת תמונה ב-AI (ניקוי ריהוט, סידור הבית): Elite פעיל ותקרה יומית משותפת. נקרא רק מ-property-photo-ai.';

create or replace function public.photo_ai_accept(p_id uuid, p_agent_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.photo_ai_edits
     set accepted_at = now()
   where id = p_id
     and agent_id = p_agent_id
     and status = 'done'
     and accepted_at is null;
$$;

comment on function public.photo_ai_accept(uuid, uuid) is
  'מסמן שתוצאת עריכת AI אושרה ונכנסה לגלריה. מדידה בלבד; אינו משפיע על התקרה.';

revoke all on function public.photo_ai_begin(uuid, text) from public, anon, authenticated;
grant execute on function public.photo_ai_begin(uuid, text) to service_role;
revoke all on function public.photo_ai_accept(uuid, uuid) from public, anon, authenticated;
grant execute on function public.photo_ai_accept(uuid, uuid) to service_role;
