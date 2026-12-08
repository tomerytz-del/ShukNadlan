-- ליד בעלים של הפלטפורמה ל-Pay&GO (tier free) יורד מ-₪69 ל-₪50 לפני מע״מ.
--
-- מה שבור היום: claim_lead קוראת את pricing_config.ppl_price_owner_free
-- (69 בפרודקשן) ונופלת ל-coalesce(..., 69) כשהמפתח חסר. הדף וה-CRM מציגים
-- אותו מספר. ההחלטה (תומר, 7.12.2026): Pay&GO משלם/ת ₪50 לליד, כמו
-- PROFESSIONAL ו-Elite (ppl_price_owner_mid נשאר 50).
--
-- הגוף הועתק מ-20271112130000, שהוא גם מה שרץ בפרודקשן (md5 של prosrc
-- 6804a266233f6b2c06e1f6005a4b212f, נבדק בקריאה ב-7.12.2026). שונה רק
-- ה-fallback של ppl_price_owner_free, מ-69 ל-50. quota_source נשאר
-- 'paid_69': תווית היסטורית, ושינוי שלה היה דורש backfill של לידים שכבר
-- נפתחו. חיובים ישנים ב-lead_charges לא נגענו בהם - ההחזר הוא לפי השורה
-- שנגבתה, לא לפי המחיר היום.
--
-- טריגרים על pricing_config: עדכון השורה (הערך באמת משתנה) כותב שורת
-- audit pricing_changed. customer_digest_flag_touch,
-- gabriela_publish_ask_flag_touch, notification_send_window_flag_touch
-- ו-share_digest_flag_touch יוצאים מיד כי המפתח אינו שלהם. אין הודעה
-- לסוכן/ת מהטריגרים. הרצה שנייה אינה מעדכנת שורה.

update public.pricing_config
   set value = 50
 where key = 'ppl_price_owner_free'
   and value is distinct from 50;

create or replace function public.claim_lead(p_lead_id uuid, p_agent_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_lead leads%rowtype;
  v_agent agency_members%rowtype;
  v_exclusivity_hours numeric;
  v_price_owner_mid numeric;
  v_price_owner_free numeric;
  -- המחיר של פנייה בערוץ של הסוכן/ת. שם המפתח במסד היסטורי.
  v_price_own_channel numeric;
  v_quota_limit numeric;
  v_price numeric := 0;
  v_quota_source text;
  v_within_exclusivity boolean;
  v_own_channel boolean;
  v_rows int;
begin
  select * into v_lead from leads where id = p_lead_id for update;
  if not found then
    return jsonb_build_object('error','lead_not_found');
  end if;
  if v_lead.status = 'unlocked' then
    -- ביקוש מהרשתות שכבר נפתח אצל אותו סוכן/ת: אותה תשובה, בלי חיוב שני.
    if v_lead.unlocked_by = p_agent_id
       and v_lead.lead_type = 'seeker_inbound'
       and v_lead.source in ('facebook_dm', 'facebook_comment', 'instagram_dm', 'instagram_comment') then
      return jsonb_build_object(
        'success', true,
        'price_charged', 0,
        'quota_source', coalesce(v_lead.quota_source, 'social_free'),
        'raw_name', v_lead.raw_name,
        'raw_phone', v_lead.raw_phone,
        'raw_message', v_lead.raw_message,
        'already_mine', true
      );
    end if;
    return jsonb_build_object('error','already_unlocked');
  end if;
  if v_lead.status = 'pending_charge' then
    return jsonb_build_object('error','claim_in_progress');
  end if;

  select * into v_agent from agency_members where id = p_agent_id and active = true;
  if not found then
    return jsonb_build_object('error','agent_not_found');
  end if;

  select value into v_exclusivity_hours from pricing_config where key='owner_lead_exclusivity_hours';
  select value into v_price_owner_mid   from pricing_config where key='ppl_price_owner_mid';
  select value into v_price_owner_free  from pricing_config where key='ppl_price_owner_free';
  select value into v_price_own_channel from pricing_config where key='ppl_price_buyer_renter';
  select value into v_quota_limit       from pricing_config where key='free_lead_quota_monthly';
  v_exclusivity_hours := coalesce(v_exclusivity_hours, 12);
  v_price_owner_mid   := coalesce(v_price_owner_mid, 50);
  v_price_owner_free  := coalesce(v_price_owner_free, 50);

  -- הערוץ של הסוכן/ת עצמו/ה: הערכת שווי או מחשבון תשואה שנמסרו **בדף שלו/ה**
  -- או בדף המשרד. ליד כזה לא הוצע לאיש אחר, אין לו חלון בלעדיות, והוא מגיע
  -- למכסה המשותפת במקום למסלול הפלטפורמה — גם כשה-lead_type הוא owner_inbound.
  -- פנייה מדף הנכס (property_inquiry / visualization) ומדף הסוכן/ת
  -- (agent_direct_inquiry) נופלות ממילא לענף הזה לפי סוג הליד.
  v_own_channel := (v_lead.source in ('agency_page','agent_page')
                    and v_lead.agent_id is not distinct from p_agent_id);

  -- זכאות: ליד בעלים של הפלטפורמה פתוח לכל המסלולים (9.11.2026), עם חלון
  -- הבלעדיות למי שהליד נותב אליו/ה; property_inquiry תמיד שייך לסוכן/ת המקורי/ת.
  if v_lead.lead_type = 'owner_inbound' and not v_own_channel then
    v_within_exclusivity := (now() < v_lead.created_at + make_interval(hours => v_exclusivity_hours::int));
    if v_within_exclusivity and v_lead.agent_id is distinct from p_agent_id then
      return jsonb_build_object('error','exclusive_to_another_agent',
        'exclusivity_ends_at', v_lead.created_at + make_interval(hours => v_exclusivity_hours::int));
    end if;
  else
    if v_lead.agent_id is distinct from p_agent_id then
      return jsonb_build_object('error','not_your_lead');
    end if;
  end if;

  -- תפיסה אטומית: masked -> pending_charge (rowCount=0 = מישהו כבר תפס)
  update leads set status = 'pending_charge' where id = p_lead_id and status = 'masked';
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return jsonb_build_object('error','lead_already_claimed_by_someone_else');
  end if;

  -- מדלן ויד2 לא נמכרים: בלי ארנק, בלי מכסה, בלי מחיר.
  if v_lead.source = 'madlan' then
    v_price := 0; v_quota_source := 'madlan_free';
  elsif v_lead.source = 'yad2' then
    v_price := 0; v_quota_source := 'yad2_free';
  elsif v_lead.lead_type = 'seeker_inbound'
        and v_lead.source in ('facebook_dm', 'facebook_comment', 'instagram_dm', 'instagram_comment') then
    -- כמו מדלן: בלי ארנק, בלי מכסה, בלי שורת חיוב.
    v_price := 0; v_quota_source := 'social_free';
  elsif v_lead.lead_type = 'owner_inbound' and not v_own_channel then
    -- ליד בעלים של הפלטפורמה: מחיר ליחידה בכל מסלול. Pay&GO משלם/ת יותר -
    -- זה גם ההכנסה מהמסלול החינמי וגם הסיבה לשדרג.
    if v_agent.tier = 'free' then
      v_price := v_price_owner_free; v_quota_source := 'paid_69';
    else
      v_price := v_price_owner_mid; v_quota_source := 'paid_50';
    end if;
  else
    if v_agent.tier in ('mid','premium') then
      v_price := 0; v_quota_source := 'subscription_unlimited';
    else
      -- מונה אחד לכל המקורות. זו כל המשמעות של "10 פניות בחודש": לא עשר
      -- מדף הנכס ועוד עשר מדף הסוכן/ת, אלא עשר יחד.
      update agency_members
      set free_quota_used = case when free_quota_cycle_start < date_trunc('month', now())::date then 1 else free_quota_used + 1 end,
          free_quota_cycle_start = date_trunc('month', now())::date
      where id = p_agent_id
        and (free_quota_cycle_start < date_trunc('month', now())::date or free_quota_used < v_quota_limit);
      get diagnostics v_rows = row_count;
      if v_rows = 1 then
        v_price := 0; v_quota_source := 'free_quota';
      else
        -- ‏'paid_10' הוא שם היסטורי של "שולם לפי פנייה" ולא סכום. הוא נשאר
        -- כפי שהוא: שינוי שלו היה מחייב backfill של כל הלידים שכבר נפתחו בעבר.
        v_price := v_price_own_channel; v_quota_source := 'paid_10';
      end if;
    end if;
  end if;

  if v_price > 0 then
    update agency_members set credit_balance = credit_balance - v_price
    where id = p_agent_id and credit_balance >= v_price;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      update leads set status = 'masked' where id = p_lead_id; -- rollback הנעילה
      return jsonb_build_object('error','insufficient_balance', 'required', v_price);
    end if;
    insert into lead_charges (lead_id, agency_id, agent_id, amount, status, payment_method)
    values (p_lead_id, v_lead.agency_id, p_agent_id, v_price, 'success', 'balance');
  end if;

  update leads
  set status = 'unlocked', quota_source = v_quota_source, unlocked_at = now(), unlocked_by = p_agent_id,
      agent_id = coalesce(agent_id, p_agent_id)
  where id = p_lead_id;

  return jsonb_build_object(
    'success', true,
    'price_charged', v_price,
    'quota_source', v_quota_source,
    'raw_name', v_lead.raw_name,
    'raw_phone', v_lead.raw_phone,
    'raw_message', v_lead.raw_message
  );
end;
$$;

comment on function public.claim_lead(uuid, uuid) is
  'פתיחת ליד. מדלן (madlan_free), יד2 (yad2_free) וביקוש ממחפש/ת ברשתות (social_free) בלי ארנק ובלי מכסה. שאר המסלולים כמו 20271112122000.';

revoke all on function public.claim_lead(uuid, uuid) from public, anon, authenticated;
grant execute on function public.claim_lead(uuid, uuid) to service_role;


-- "מה חדש": טיוטה בלבד, עולה לסוכנים רק באישור של תומר (הסקיל whats-new).
select public.crm_update_propose(
  'paygo-owner-lead-50',
  'ליד בעל-נכס ב-Pay&GO עולה ₪50',
  E'ליד בעל-נכס מהפלטפורמה ב-Pay&GO עולה עכשיו ₪50 לפני מע״מ, כמו ב-PROFESSIONAL וב-Elite.\n\n• החיוב יורד מהארנק רק כשפותחים את הליד\n• סוכני המנוי עדיין מקבלים את הליד קודם\n\nאיפה: "לידים"',
  'all',
  'accLeads');
