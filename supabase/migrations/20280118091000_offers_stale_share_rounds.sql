-- ============================================================================
-- הצעות שת"פ של גבריאלה (6.12.2026, בקשת תומר).
--
-- 1. נכס חדש (עד 14 יום) מוצע לשת"פ, כמו קודם.
-- 2. נכס באוויר מעל 30 יום בלי שיתוף מוצע לשת"פ, **גם אם כבר הוצע**, ושוב אחת
--    ל-30 יום כל עוד אינו משותף. לכן `round`: המפתח הייחודי הוא
--    (property_id, kind, round). הצעה חדשה מקבלת round = מספר ההצעות הקודמות + 1.
-- 3. נכס חדש קודם לישן בתור של הסוכן/ת. התקרות (4 ב-24 שעות, 2 בסבב, התקרה
--    המשותפת) ללא שינוי, ולכן ישן לא דוחק חדש.
-- 4. סוכן/ת שדחה/תה 3 הצעות שת"פ ב-30 יום מפסיק/ה לקבל שת"פ (חדש וישן).
--    במדידה סוכן אחד אחראי ל-5 מתוך ה"לא". הצעת סרטון לא מושפעת.
--
-- הגוף הוא של 20271205140000. מחזירה עמודה נוספת (round), ולכן drop ואז create.
-- אידמפוטנטית. הקוד (property-offers.ts) עונה על ההצעה האחרונה לנכס.
-- ============================================================================

alter table public.agent_property_offers
  add column if not exists round int not null default 1;

create unique index if not exists agent_property_offers_property_kind_round_key
  on public.agent_property_offers (property_id, kind, round);

alter table public.agent_property_offers
  drop constraint if exists agent_property_offers_property_id_kind_key;

drop function if exists public.property_offers_claim(int);

create or replace function public.property_offers_claim(p_limit int default 20)
returns table (
  offer_id      uuid,
  agent_id      uuid,
  wa_phone      text,
  display_name  text,
  property_id   uuid,
  title         text,
  property_type text,
  kind          text,
  round         int
)
language plpgsql
security definer
set search_path = ''
as $$
-- עמודות ההחזרה (agent_id, kind...) הן גם שמות עמודות בטבלאות שבשאילתה
#variable_conflict use_column
declare
  v_cap      int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_min_clips int := coalesce((select value::int from public.pricing_config
                                where key = 'property_video_min_clips'), 2);
begin
  return query
  with cand as (
    select p.id as pid, p.title, p.property_type, p.created_at,
           m.id as aid, m.display_name, c.wa_phone, k.kind,
           po.prior + 1 as rnd,
           case when po.prior = 0 and p.created_at > now() - interval '14 days'
                then 0 else 1 end as prio
      from public.properties p
      join public.agency_members m
        on m.id = p.agent_id and m.active = true
      join public.whatsapp_conversations c
        on c.agent_id = m.id
       and c.last_message_at > now() - interval '23 hours'
      cross join (values ('share'), ('video')) as k(kind)
      cross join lateral (
        select count(*)::int as prior, max(o.created_at) as last_at
          from public.agent_property_offers o
         where o.property_id = p.id and o.kind = k.kind
      ) po
     where p.status = 'active'
       and p.created_at < now() - interval '10 minutes'
       and coalesce(array_length(p.images, 1), 0) >= 1
       and coalesce(nullif(btrim(p.marketing_description), ''),
                    nullif(btrim(p.description), '')) is not null
       and (
         (k.kind = 'share'
          and not coalesce(p.shared_with_partners, false)
          and m.agency_id is not null
          -- חדש: הצעה ראשונה בתוך 14 יום. ישן: נכס באוויר מעל 30 יום בלי שיתוף
          -- מוצע שוב (גם אם כבר הוצע), לכל היותר אחת ל-30 יום.
          and (
            (po.prior = 0 and p.created_at > now() - interval '14 days')
            or (p.created_at < now() - interval '30 days'
                and (po.prior = 0 or po.last_at < now() - interval '30 days'))
          )
          -- סוכן/ת שדחה/תה שלוש הצעות שת"פ או יותר ב-30 הימים האחרונים
          -- מפסיק/ה לקבל אותן. הצעת סרטון לא מושפעת.
          and (select count(*) from public.agent_property_offers d
                where d.agent_id = m.id and d.kind = 'share'
                  and d.status = 'no'
                  and coalesce(d.answered_at, d.created_at) > now() - interval '30 days') < 3)
         or
         (k.kind = 'video'
          and po.prior = 0
          and p.created_at > now() - interval '14 days'
          and p.property_type ~ '(פנטהאוז|גג|בית פרטי|קוטג|דו.?משפחתי|דירת גן)'
          and nullif(btrim(coalesce(p.video_url, '')), '') is null
          and nullif(btrim(coalesce(p.tour_3d_url, '')), '') is null
          and not coalesce(p.has_virtual_tour, false)
          and coalesce(array_length(p.images, 1), 0) >= v_min_clips)
       )
  ),
  ranked as (
    select cand.*,
           row_number() over (partition by cand.aid
                              order by cand.prio, cand.created_at desc, cand.kind) as rn,
           (select count(*) from public.agent_property_offers o
             where o.agent_id = cand.aid
               and o.created_at > now() - interval '24 hours') as sent_24h,
           coalesce(pc.n, 0) as proactive_n
      from cand
      left join public.notification_proactive_counts(pg_catalog.now()) pc
        on pc.agent_id = cand.aid
  ),
  ins as (
    insert into public.agent_property_offers (property_id, agent_id, kind, round)
    select r.pid, r.aid, r.kind, r.rnd
      from ranked r
     where r.rn <= 2
       and r.sent_24h + r.rn <= 4
       and r.proactive_n + r.rn - 1 < public.notification_proactive_daily_cap()
     order by r.prio, r.created_at
     limit v_cap
    on conflict (property_id, kind, round) do nothing
    returning id, agent_property_offers.property_id, agent_property_offers.agent_id,
              agent_property_offers.kind, agent_property_offers.round
  )
  select ins.id, ins.agent_id, r.wa_phone, r.display_name, ins.property_id,
         r.title, r.property_type, ins.kind, ins.round
    from ins
    join ranked r on r.pid = ins.property_id and r.kind = ins.kind and r.rnd = ins.round
   order by ins.agent_id, ins.kind;
end;
$$;

comment on function public.property_offers_claim(int) is
  'בוחרת נכסים להצעת שת"פ/סרטון. שת"פ: נכס חדש (14 יום), או נכס באוויר מעל 30 יום בלי שיתוף, שוב אחת ל-30 יום (round). סוכן/ת עם 3 דחיות ב-30 יום לא מקבל/ת שת"פ. עד 4 ב-24 שעות מתגלגלות ועד 2 בסבב, וגם לא מעל notif_proactive_daily_cap. בלי רישום כשהתקרה מלאה, כדי שהנכס יישאר מועמד.';

revoke all on function public.property_offers_claim(int) from public, anon, authenticated;
grant execute on function public.property_offers_claim(int) to service_role;
