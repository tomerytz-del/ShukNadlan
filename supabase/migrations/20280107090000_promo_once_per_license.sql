-- ---------------------------------------------------------------------------
-- הטבת ההשקה ניתנת פעם אחת לכל מספר רישיון.
--
-- הפרצה: מחיקת חשבון (‏erase_agent_account) משאירה את השורה ב-agency_members
-- כ"חשבון שנמחק", וכל הרשמה חדשה יוצרת שורה חדשה בלי היסטוריה. ‏
-- grant_launch_promo בדקה רק את השורה עצמה, ולכן מי שמחק/ה ונרשם/ה שוב קיבל/ה
-- שוב חודשיים ב-Elite. מספר הרישיון הוא המזהה היחיד שנשאר על השורה שנמחקה
-- (המייל והטלפון מתאפסים), ולכן הוא המפתח.
--
-- הכלל החדש, לפי שורה קודמת שנסגרה או נמחקה ושהייתה לה הטבה על אותו רישיון:
--   • ההטבה שלה עוד בתוקף  - השורה החדשה ממשיכה עד אותו תאריך סיום, בלי
--                            להאריך. מי שמחק/ה באמצע לא "ניצל/ה" את התקופה.
--   • ההטבה שלה כבר הסתיימה - לא ניתנת הטבה. השורה נרשמת כהטבה שפגה
--                            (Pay&GO), כדי שלא תישאר "טרם הצטרף/ה" ושכללי
--                            הטלפון ב-paygo_text_rules_apply יחולו.
-- שורה פעילה אחרת עם אותו רישיון אינה נספרת: זה אדם אחד בשני משרדים, לא
-- חזרה אחרי מחיקה. אותה בדיקה היא גם הסיבה ש-join-agency חוסמת רישיון כפול.
-- ---------------------------------------------------------------------------
create or replace function public.grant_launch_promo(
  p_member_id uuid,
  p_tier      text default 'premium',
  p_months    int  default 6
)
returns table (granted boolean, result_tier text, ends_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member  public.agency_members%rowtype;
  v_ends    timestamptz;
  v_started timestamptz := now();
  v_license text;
  v_prior   record;
  v_resumed boolean := false;
  v_notice1 timestamptz;
  v_notice2 timestamptz;
begin
  if p_tier not in ('free', 'mid', 'premium') then
    raise exception 'invalid promo tier: %', p_tier;
  end if;

  select * into v_member from public.agency_members where id = p_member_id for update;
  if not found then
    return query select false, null::text, null::timestamptz;
    return;
  end if;

  if v_member.promo_started_at is not null
     or v_member.tier_selected_at is not null
     or v_member.tier <> 'free' then
    return query select false, v_member.tier, v_member.promo_ends_at;
    return;
  end if;

  v_ends := now() + make_interval(months => p_months);

  v_license := regexp_replace(regexp_replace(coalesce(v_member.license_number, ''), '\D', '', 'g'), '^0+', '');
  if v_license <> '' then
    select m.promo_started_at, m.promo_ends_at, m.promo_notice_1_at, m.promo_notice_2_at into v_prior
      from public.agency_members m
     where m.id <> p_member_id
       and (m.erased_at is not null or m.closed_at is not null)
       and m.promo_started_at is not null
       and regexp_replace(regexp_replace(coalesce(m.license_number, ''), '\D', '', 'g'), '^0+', '') = v_license
     order by m.promo_ends_at desc nulls last
     limit 1;

    if found then
      if v_prior.promo_ends_at is null or v_prior.promo_ends_at <= now() then
        update public.agency_members
           set tier_source      = 'promo_expired',
               promo_tier       = p_tier,
               promo_started_at = v_prior.promo_started_at,
               promo_ends_at    = v_prior.promo_ends_at,
               promo_ended_at   = now()
         where id = p_member_id;
        return query select false, v_member.tier, v_prior.promo_ends_at;
        return;
      end if;
      -- ממשיכים את מה שנותר, ולעולם לא מעבר לתקופה שהוצעה עכשיו.
      v_resumed := true;
      v_notice1 := v_prior.promo_notice_1_at;
      v_notice2 := v_prior.promo_notice_2_at;
      v_started := v_prior.promo_started_at;
      v_ends := least(v_prior.promo_ends_at, v_ends);
    end if;
  end if;

  update public.agency_members
     set tier             = p_tier,
         tier_source      = 'launch_promo',
         promo_tier       = p_tier,
         promo_started_at = v_started,
         promo_ends_at    = v_ends,
         promo_notice_1_at = v_notice1,
         promo_notice_2_at = v_notice2
   where id = p_member_id;

  insert into public.tier_changes (member_id, agency_id, from_tier, to_tier, source, note)
  values (p_member_id, v_member.agency_id, v_member.tier, p_tier, 'launch_promo',
          case when v_resumed
               then format('הטבת השקה - המשך התקופה שנותרה עד %s', to_char(v_ends, 'DD/MM/YYYY'))
               else format('הטבת השקה - %s חודשים עד %s', p_months, to_char(v_ends, 'DD/MM/YYYY'))
          end);

  return query select true, p_tier, v_ends;
end;
$$;

comment on function public.grant_launch_promo(uuid, text, int) is
  'מעניקה את מסלול ההשקה לשורה שטרם קיבלה אותו. אידמפוטנטית. פעם אחת לכל רישיון: שורה קודמת שנמחקה עם הטבה בתוקף ממשיכה אותה, ועם הטבה שפגה לא מקבלת כלום.';

revoke all on function public.grant_launch_promo(uuid, text, int) from public, anon, authenticated;
grant execute on function public.grant_launch_promo(uuid, text, int) to service_role;
