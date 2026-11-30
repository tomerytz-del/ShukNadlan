-- הסרטון עלה לאתר: ההתראה (וההודעה בוואטסאפ) נושאת קישור לצפייה בדף הנכס
-- הציבורי. ‏notification-push מוציא כתובת מהגוף ככפתור "לדף הנכס".
-- העתק מלא של הגרסה מ-20270809090000, בתוספת הקישור בלבד.
-- (בדיקה בפרודקשן לפני מיזוג: md5(prosrc) של הפונקציה זהה לגרסה ההיא.)

create or replace function public.complete_property_video_job(
  p_job_id     uuid,
  p_result_url text,
  p_cover_url  text default null,
  p_producer   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job         public.property_video_jobs;
  v_title       text;
  v_prev_poster text;
  v_prev_system boolean;
  v_listing     bigint;
begin
  select * into v_job from public.property_video_jobs where id = p_job_id for update;
  if not found then
    return jsonb_build_object('error', 'job_not_found');
  end if;
  if v_job.status = 'done' then
    return jsonb_build_object('success', true, 'already_done', true, 'result_url', v_job.result_url);
  end if;

  if p_producer is not null then
    if v_job.status <> 'rendering' or v_job.claimed_by is distinct from p_producer then
      return jsonb_build_object('error', 'not_owner', 'status', v_job.status, 'claimed_by', v_job.claimed_by);
    end if;
  elsif v_job.status not in ('generating_clips', 'merging', 'uploading') then
    return jsonb_build_object('error', 'not_owner', 'status', v_job.status, 'claimed_by', v_job.claimed_by);
  end if;

  v_prev_system := public.property_video_is_system(v_job.previous_video_url);
  select video_poster_url into v_prev_poster from public.properties where id = v_job.property_id;

  update public.properties
     set video_url = p_result_url, video_poster_url = p_cover_url
   where id = v_job.property_id
  returning title, listing_number into v_title, v_listing;

  update public.property_video_jobs
     set status = 'done', result_url = p_result_url, cover_url = p_cover_url,
         error_detail = null, updated_at = now()
   where id = p_job_id;

  -- ‏marketing_copy ולא סוג חדש, כמו עד היום. הטריגר
  -- ‏notifications_apply_preferences מסנן בשקט סוכן/ת שהשתיק/ה את הסוג.
  insert into public.notifications (agent_id, type, title, body, related_property_id, suppress_push)
  values (
    v_job.agent_id,
    'marketing_copy',
    'הסרטון מוכן: ' || coalesce(v_title, 'נכס'),
    'הסרטון עלה לאתר והוצמד לנכס.'
      || case when v_job.replaced_existing then ' הסרטון הקודם הוחלף.' else '' end
      || ' לצפייה: https://shuknadlan.co.il/p/' || v_listing,
    v_job.property_id,
    false   -- הסוכן/ת צריך/ה לשמוע גם כשאינו/ה מסתכל/ת: הקישור לצפייה יוצא בוואטסאפ
  );

  return jsonb_build_object(
    'success', true,
    'result_url', p_result_url,
    'previous_video_url', v_job.previous_video_url,
    'previous_is_system', coalesce(v_prev_system, false),
    'previous_poster_url', v_prev_poster
  );
end;
$$;

revoke execute on function public.complete_property_video_job(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.complete_property_video_job(uuid, text, text, text) to service_role;
