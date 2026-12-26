-- סיכום של כל השיחה הקולית בזיכרון של גבריאלה בוואטסאפ, ולא רק שלושת חילופי הדברים האחרונים
-- (docs/gabriela-live-crm-plan.md, "ממשיכים בוואטסאפ"). recap מחזיק עכשיו את כל השיחה, מקוצרת (recapOf).
-- הודעה אחת ותשובה אחת: בהיסטוריה נשמרות 12 הודעות, ותמלול שלם היה דוחק את מה שנכתב בוואטסאפ.
comment on column public.gabriela_live_calls.recap is
  'כל מה שנאמר בשיחה, מקוצר (recapOf). רק עד סוף השיחה: אז הוא עובר כסיכום להיסטוריה בוואטסאפ ונמחק.';

create or replace function public.gabriela_live_digest(v public.gabriela_live_calls)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_n int;
  v_done text;
  v_open text;
  v_photos int;
  v_docs text;
  v_talk text;
  v_last text;
begin
  if jsonb_typeof(v.recap) is distinct from 'array' then return null; end if;
  v_n := jsonb_array_length(v.recap);
  if v_n = 0 then return null; end if;

  select string_agg(x.line, E'\n' order by x.id) filter (where x.status <> 'pending'),
         string_agg(x.line, E'\n' order by x.id) filter (where x.status = 'pending')
    into v_done, v_open
    from (select a.id, a.status, '- ' || a.tool || ' ' || left(a.input::text, 300) || case
                 when a.status = 'pending' then ''
                 when a.status = 'running' then ' -> לא ידוע אם הסתיים, לבדוק'
                 when a.result->>'ok' = 'true' then ' -> בוצע ' || coalesce((
                   select jsonb_object_agg(e.key, e.value)::text from jsonb_each(a.result) e
                    where e.key in ('property_id', 'client_id', 'agreement_id', 'item_id')), '')
                 else ' -> לא בוצע: ' || left(coalesce(a.result->>'error', ''), 200) end as line
            from (select * from public.gabriela_live_actions where call_id = v.id order by id desc limit 15) a) x;

  select count(*) into v_photos from public.gabriela_live_files where call_id = v.id and used_at is null;
  select string_agg(u.id::text, ', ' order by u.created_at desc) into v_docs
    from (select id, created_at from public.agreement_uploads
           where agent_id = v.agent_id and status = 'staged' and channel = 'crm' and created_at >= v.started_at
           order by created_at desc limit 3) u;

  if v.recap->(v_n - 1)->>'role' = 'assistant' then
    v_last := v.recap->(v_n - 1)->>'content';
    v_n := v_n - 1;
  end if;
  select string_agg(case m.value->>'role' when 'user' then 'סוכן/ת: ' else 'את: ' end || (m.value->>'content'), E'\n' order by m.ordinality)
    into v_talk
    from jsonb_array_elements(v.recap) with ordinality m where m.ordinality <= v_n;

  return jsonb_build_array(
    jsonb_build_object('role', 'user', 'content', concat_ws(E'\n',
      '[סיכום שיחה קולית ב-CRM בינך לבין הסוכן/ת, הסתיימה ב-' || to_char(now() at time zone 'Asia/Jerusalem', 'DD/MM HH24:MI') || ']',
      'רק אם הסוכן/ת מבקש/ת להמשיך את השיחה הקולית: לומר בקצרה מה נשמר ומה נשאר פתוח, ולהמשיך משם. על כל הודעה אחרת עונים כרגיל.',
      case when v_done is not null then E'פעולות בשיחה:\n' || v_done end,
      case when v_open is not null then E'חיכה לאישור ולא בוצע:\n' || v_open end,
      case when v_photos > 0 then 'תמונות שהועלו ולא צורפו לנכס עד סוף השיחה הזו: ' || v_photos || '. מכאן אין גישה אליהן: לבקש לשלוח שוב בוואטסאפ, אלא אם יש אחרי הסיכום הזה סיכום של שיחה נוספת שבה הן צורפו.' end,
      case when v_docs is not null then 'הסכם בלעדיות חתום שהועלה ולא נרשם על נכס עד סוף השיחה הזו. לשאול לאיזה נכס, ואז external_exclusivity_upload עם upload_id (לכל הסכם מזהה): ' || v_docs end,
      E'מה נאמר, מקוצר:\n' || v_talk,
      '[סוף הסיכום]')),
    jsonb_build_object('role', 'assistant', 'content', coalesce(nullif(v_last, ''), 'בסדר.')));
end;
$$;
revoke all on function public.gabriela_live_digest(public.gabriela_live_calls) from public, anon, authenticated;
grant execute on function public.gabriela_live_digest(public.gabriela_live_calls) to service_role;

-- כמו ב-20280610090000, עם הסיכום במקום recap
create or replace function public.gabriela_live_end(p_agent_id uuid, p_call_id uuid, p_reason text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.gabriela_live_calls;
  v_seconds int;
  v_context jsonb;
  v_digest jsonb;
begin
  select * into v from public.gabriela_live_calls
   where id = p_call_id and agent_id = p_agent_id for update;
  if not found then return null; end if;
  if v.ended_at is not null then return v.seconds; end if;

  -- superseded / idle: שיחה שנשארה פתוחה, ולכן לפי התור האחרון. disconnected: הדף היה יכול לישון
  -- שעה ברקע עד שדיווח. connect_failed: לא התחילה.
  v_seconds := case
    when p_reason = 'connect_failed' and v.last_turn_at is null then 0
    when p_reason in ('superseded', 'idle') then public.gabriela_live_call_seconds(v)
    when p_reason = 'disconnected' then least(v.limit_seconds, greatest(0, extract(epoch from
      least(now(), coalesce(v.last_turn_at, v.started_at) + interval '30 seconds') - v.started_at)::int))
    else least(v.limit_seconds, greatest(0, extract(epoch from now() - v.started_at)::int)) end;

  -- רק ניתוק שלא ביקשו. עוד לא קרה דבר בשיחה הזו? אז ממשיכים ממה שהיא עצמה המשיכה
  if p_reason in ('disconnected', 'superseded', 'idle') then
    v_context := case
      when v.recap is null and not exists (select 1 from public.gabriela_live_actions where call_id = v.id) then v.context else jsonb_build_object(
      -- נותקה פעמיים: גם מה שנאמר לפני הניתוק הראשון, ומה שכבר בוצע בו
      'messages', (select coalesce(jsonb_agg(m.value order by m.ordinality), '[]'::jsonb)
                     from (select * from jsonb_array_elements(coalesce(v.context->'messages', '[]'::jsonb) || coalesce(v.recap, '[]'::jsonb))
                             with ordinality order by ordinality desc limit 8) m),
      'actions', coalesce((select jsonb_agg(o.value order by o.ordinality)
                             from jsonb_array_elements(v.context->'actions') with ordinality o
                            where o.value->>'status' <> 'pending'), '[]'::jsonb) || coalesce((
        select jsonb_agg(jsonb_build_object('tool', a.tool, 'input', a.input, 'status', a.status,
                 'result', (select jsonb_object_agg(e.key, e.value) from jsonb_each(a.result) e
                             where e.key in ('ok', 'error', 'property_id', 'client_id', 'agreement_id', 'title', 'full_name', 'item'))) order by a.id)
          from (select * from public.gabriela_live_actions where call_id = v.id order by id desc limit 8) a), '[]'::jsonb)) end;
  end if;

  v_context := v_context - 'digest';   -- של השיחה שממנה המשיכו, ונשאר אצלה
  v_digest := public.gabriela_live_digest(v);   -- לפני הסגירה: היא מוחקת את הפעולות
  -- מי שעוד לא כתב/ה לגבריאלה: אין שורה, ושורה ריקה הייתה נספרת כ"וואטסאפ מחובר". הסיכום מחכה חצי שעה ב-context
  -- (gabriela_live_sweep מוחקת), והטריגר למטה מכניס אותו עם ההודעה הראשונה
  if v_digest is not null and not exists (select 1 from public.whatsapp_conversations where agent_id = p_agent_id) then
    v_context := coalesce(v_context, '{}'::jsonb) || jsonb_build_object('digest', v_digest);
  end if;
  update public.gabriela_live_calls
     set ended_at = now(), end_reason = left(p_reason, 40), recap = null, context = v_context, seconds = v_seconds
   where id = v.id;
  if v_digest is not null then
    perform public.whatsapp_history_append(p_agent_id, v_digest);
  end if;
  return v_seconds;
end;
$$;
revoke all on function public.gabriela_live_end(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.gabriela_live_end(uuid, uuid, text) to service_role;

create or replace function public.gabriela_live_digest_first_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(jsonb_array_length(new.history), 0) = 0 then
    new.history := coalesce((
      -- שיחה שנותקה והמשיכה היא שתי שיחות ושני סיכומים
      select jsonb_agg(m.value order by c.ended_at, m.ordinality)
        from (select context->'digest' as digest, ended_at from public.gabriela_live_calls
               where agent_id = new.agent_id and context ? 'digest' and ended_at > now() - interval '30 minutes'
               order by ended_at desc limit 6) c,
             jsonb_array_elements(c.digest) with ordinality m), new.history);
  end if;
  return new;
end;
$$;
revoke all on function public.gabriela_live_digest_first_message() from public, anon, authenticated;

drop trigger if exists gabriela_live_digest_first_message on public.whatsapp_conversations;
create trigger gabriela_live_digest_first_message before insert on public.whatsapp_conversations
  for each row execute function public.gabriela_live_digest_first_message();
