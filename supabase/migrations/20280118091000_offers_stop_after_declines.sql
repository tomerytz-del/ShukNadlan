-- ============================================================================
-- הצעת שת"פ: סוכן/ת שענה/תה "לא" שלוש פעמים או יותר ב-30 יום מפסיק/ה לקבל
-- הצעות שת"פ (6.12.2026). במדידה של 30 יום סוכן אחד אחראי ל-5 מתוך ה"לא", ובלעדיו
-- שיעור ה"כן" היה סביב 70%. נכס שנדחה לא חוזר ממילא (מפתח ייחודי property_id+kind).
-- הצעת סרטון והתקרות (4 ב-24 שעות, 2 בסבב, התקרה המשותפת) ללא שינוי.
-- הגוף הוא של 20271205140000 עם תנאי אחד נוסף. אידמפוטנטית (create or replace).
-- ============================================================================

create or replace function public.property_offers_claim(p_limit int default 20)
returns table (
  offer_id      uuid,
  agent_id      uuid,
  wa_phone      text,
  display_name  text,
  property_id   uuid,
  title         text,
  property_type text,
  kind          text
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
           m.id as aid, m.display_name, c.wa_phone, k.kind
      from public.properties p
      join public.agency_members m
        on m.id = p.agent_id and m.active = true
      join public.whatsapp_conversations c
        on c.agent_id = m.id
       and c.last_message_at > now() - interval '23 hours'
      cross join (values ('share'), ('video')) as k(kind)
     where p.status = 'active'
       and p.created_at > now() - interval '14 days'
       and p.created_at < now() - interval '10 minutes'
       and coalesce(array_length(p.images, 1), 0) >= 1
       and coalesce(nullif(btrim(p.marketing_description), ''),
                    nullif(btrim(p.description), '')) is not null
       and not exists (select 1 from public.agent_property_offers o
                        where o.property_id = p.id and o.kind = k.kind)
       and (
         (k.kind = 'share'
          and not coalesce(p.shared_with_partners, false)
          and m.agency_id is not null
          -- סוכן/ת שדחה/תה שלוש הצעות שת"פ או יותר ב-30 הימים האחרונים
          -- מפסיק/ה לקבל אותן. הצעת סרטון לא מושפעת.
          and (select count(*) from public.agent_property_offers d
                where d.agent_id = m.id and d.kind = 'share'
                  and d.status = 'no'
                  and d.created_at > now() - interval '30 days') < 3)
         or
         (k.kind = 'video'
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
                              order by cand.created_at desc, cand.kind) as rn,
           (select count(*) from public.agent_property_offers o
             where o.agent_id = cand.aid
               and o.created_at > now() - interval '24 hours') as sent_24h,
           coalesce(pc.n, 0) as proactive_n
      from cand
      left join public.notification_proactive_counts(pg_catalog.now()) pc
        on pc.agent_id = cand.aid
  ),
  ins as (
    insert into public.agent_property_offers (property_id, agent_id, kind)
    select r.pid, r.aid, r.kind
      from ranked r
     where r.rn <= 2
       and r.sent_24h + r.rn <= 4
       and r.proactive_n + r.rn - 1 < public.notification_proactive_daily_cap()
     order by r.created_at
     limit v_cap
    on conflict (property_id, kind) do nothing
    returning id, agent_property_offers.property_id, agent_property_offers.agent_id,
              agent_property_offers.kind
  )
  select ins.id, ins.agent_id, r.wa_phone, r.display_name, ins.property_id,
         r.title, r.property_type, ins.kind
    from ins
    join ranked r on r.pid = ins.property_id and r.kind = ins.kind
   order by ins.agent_id, ins.kind;
end;
$$;

comment on function public.property_offers_claim(int) is
  'בוחרת נכסים להצעת שת"פ/סרטון. עד 4 ב-24 שעות מתגלגלות ועד 2 בסבב, וגם לא מעל notif_proactive_daily_cap. בלי רישום כשהתקרה מלאה, כדי שהנכס יישאר מועמד.';

revoke all on function public.property_offers_claim(int) from public, anon, authenticated;
grant execute on function public.property_offers_claim(int) to service_role;
