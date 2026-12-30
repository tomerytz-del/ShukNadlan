// שיחה קולית חיה עם גבריאלה: הצד של ה-CRM. docs/gabriela-live-crm-plan.md
//
// { action: "status" }                    → { state: on | locked | off } (200 גם כשכבוי: מצב רגיל, לא תקלה)
// { action: "start", resume? }            → { call_id, call_token, signed_url, limit_seconds, first_name, resumed }
//                                           ‏resume = call_id של שיחה שנותקה בחצי השעה האחרונה: ממשיכים ממנה
// { action: "items", call_id }            → { items: [{ id, title, label, url, created_at }], changed: [{ id, list }] }, החדש ראשון
// { action: "attach", call_id, paths }     → { count }. תמונות שהדפדפן כבר העלה לתיקייה שלו/ה ב-property-images.
//                                           גם לשיחה שנותקה: בבחירת הקבצים הדף מוסתר, וההמשך לוקח אותן איתו
// { action: "end", call_id, reason }      → { seconds }
//
// מה שנשבר בשקט:
// • הסוכן/ת מה-JWT בלבד. call_id של מישהו אחר אינו מחזיר דבר.
// • המתג, המסלול והתקרות לפני הקריאה ל-ElevenLabs, כי ממנה מתחיל החיוב.
// • ‏signed_url עם include_conversation_id חד-פעמי: בלעדיו אותו קישור פותח עוד שיחות,
//   מחוץ לספירה.
// • המפתח של ElevenLabs צריך הרשאת ElevenAgents. מפתח להקראה בלבד = ‏401 כאן.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { adminAlertDbFor, notifyPlatformAdminsOnce } from "../_shared/admin-alert.ts";
import { uuidOr } from "../_shared/agent-deep-link.ts";
import { israelStartIso } from "../_shared/il-time.ts";
import { newInviteToken } from "../_shared/invite-token.ts";
import { paidSubscriptionOk } from "../_shared/paid-tier.ts";
import { changedList } from "../whatsapp-webhook/live-actions.ts";
import { elevenKey } from "../_shared/tts.ts";

const ELEVEN_AGENT_ID = "agent_7501maffhfc3eazbdrrwa7sbb23x";
const END_REASONS = new Set(["user", "limit", "disconnected", "connect_failed", "page_closed"]);

const cors = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });

/** כבוי לכולם עד GABRIELA_LIVE=on. לפני כן - רק חשבון הבדיקה. */
function liveOn(agentId: string): boolean {
  return !!elevenKey() && (
    (Deno.env.get("GABRIELA_LIVE") || "").trim().toLowerCase() === "on" ||
    agentId === (Deno.env.get("GABRIELA_LIVE_TEST_AGENT") || "").trim()
  );
}

async function signedUrl(): Promise<{ url: string; conversationId: string | null } | null> {
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${ELEVEN_AGENT_ID}&include_conversation_id=true`,
      { headers: { "xi-api-key": elevenKey() }, signal: AbortSignal.timeout(10_000) },
    );
    if (!res.ok) {
      console.error("live signed url failed", res.status, (await res.text()).slice(0, 200));
      return null;
    }
    const data = await res.json();
    // המזהה חוזר רק בתוך הקישור
    return data?.signed_url ? { url: data.signed_url, conversationId: new URL(data.signed_url).searchParams.get("conversation_id") } : null;
  } catch (err) {
    console.error("live signed url failed", String((err as Error)?.message || err));
    return null;
  }
}

/** מה שהכלים החזירו לפני הניתוק (gabriela-live-llm, notes). הקשר של השיחה נושא רק את מה שנאמר. */
// deno-lint-ignore no-explicit-any
async function carryNotes(service: any, agentId: string, from: string, to: string): Promise<void> {
  const { data } = await service.from("gabriela_live_calls").select("notes").eq("id", from).eq("agent_id", agentId).maybeSingle();
  if (data?.notes) await service.from("gabriela_live_calls").update({ notes: data.notes }).eq("id", to);
}

/** מה שהועלה ולא צורף עובר לשיחה הבאה, מכל השיחות של חצי השעה האחרונה שאחרי הסיום האחרון ביוזמת הסוכן/ת:
 *  נותקו, נגמר בהן הזמן, או שהחיבור נכשל (ואז הקבצים כבר עברו לשיחה שלא התחילה). */
// deno-lint-ignore no-explicit-any
async function carryFiles(service: any, agentId: string, to: string) {
  const { data } = await service.from("gabriela_live_calls").select("id, end_reason").eq("agent_id", agentId).neq("id", to)
    .gte("ended_at", new Date(Date.now() - 30 * 60_000).toISOString()).order("ended_at", { ascending: false }).limit(20);
  const calls: { id: string; end_reason: string | null }[] = data || [];
  const stop = calls.findIndex((c) => c.end_reason === "user");
  const from = (stop < 0 ? calls : calls.slice(0, stop)).map((c) => c.id);
  if (!from.length) return;
  const { error } = await service.from("gabriela_live_files").update({ call_id: to }).in("call_id", from).eq("agent_id", agentId).is("used_at", null);
  if (error) console.error("live files carry failed", error.code);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const authed = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") || "" } },
  });
  const { data: user } = await authed.auth.getUser();
  if (!user?.user) return json({ error: "unauthorized" }, 401);

  const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: me, error: meErr } = await service.from("agency_members")
    .select("id, display_name, tier, billing_status, active")
    .eq("user_id", user.user.id).is("released_at", null).maybeSingle();
  if (meErr) return json({ error: "db_error" }, 500);
  if (!me) return json({ error: "no_matching_agent_profile" }, 403);

  const body = await req.json().catch(() => ({}));
  const callId = String(body?.call_id || "");

  if (["end", "items", "attach"].includes(body?.action) && !uuidOr(callId)) return json({ error: "invalid_body" }, 400);

  // סיום וכרטיסים לפני המתג והמסלול: שיחה פתוחה נסגרת גם אם המתג כבה באמצע
  if (body?.action === "end") {
    const reason = END_REASONS.has(body.reason) ? body.reason : "user";
    // ‏mic=silent: הדפדפן לא קלט שום קול. זה מה שמבדיל בין "לא שמעה" ל"לא ענתה"
    const mic = ["ok", "retry", "silent", "dead"].includes(body.mic) ? body.mic : "-";
    // סוג המיקרופון ומה נקלט בכל ניסיון. לא השם שלו: באוזניות יש בו לפעמים שם של אדם
    const info = String(body.mic_info || "").replace(/[^a-z0-9=,+ -]/g, "").slice(0, 240);
    console.log(`live call ${callId} end=${reason} mic=${mic} ${info}`);
    const { data, error } = await service.rpc("gabriela_live_end", { p_agent_id: me.id, p_call_id: callId, p_reason: reason });
    return error ? json({ error: "db_error" }, 500) : json({ seconds: data });
  }
  if (body?.action === "items") {
    const [{ data, error }, { data: saved }] = await Promise.all([
      service.from("gabriela_live_items").select("*, gabriela_live_calls!inner(agent_id)")
        .eq("call_id", callId).eq("gabriela_live_calls.agent_id", me.id).order("created_at", { ascending: false }).limit(50),
      // מה נשמר בקול, כדי שה-CRM יטען את הרשימה מחדש. קובץ שעוד נקלט - רק כשנגמר
      service.from("gabriela_live_actions").select("id, tool, save_as:input->>save_as, still:result->>still_running, gabriela_live_calls!inner(agent_id)")
        .eq("call_id", callId).eq("gabriela_live_calls.agent_id", me.id).eq("result->>ok", "true"),
    ]);
    if (error) return json({ error: "db_error" }, 500);
    return json({ changed: (saved || []).filter((a) => !a.still).map((a) => ({ id: a.id, list: changedList(a.tool, a) })), items: (data || []).map(({ id, title, label, url, created_at, open_at }) => ({ id, title, label, url, created_at, open_at })) });
  }

  if (body?.action === "attach") {
    const own = new RegExp(`^${me.id}/live/[0-9a-f-]{36}\\.jpg$`);
    const paths = [...new Set(Array.isArray(body.paths) ? body.paths : [])].filter((p) => typeof p === "string" && own.test(p)).slice(0, 20);
    if (!paths.length) return json({ error: "invalid_body" }, 400);
    const { data: call } = await service.from("gabriela_live_calls").select("id").eq("id", callId).eq("agent_id", me.id).maybeSingle();
    if (!call) return json({ error: "not_found" }, 404);
    const { error } = await service.from("gabriela_live_files").insert(paths.map((path) => ({ call_id: callId, agent_id: me.id, path })));
    if (error) {
      console.error("live attach failed", error.code);
      return json({ error: "db_error" }, 500);
    }
    return json({ count: paths.length });
  }

  if (body?.action === "status") {
    return json({ state: !liveOn(me.id) ? "off" : paidSubscriptionOk(me) ? "on" : "locked" });
  }
  if (!liveOn(me.id)) return json({ error: "live_off" }, 503);
  if (!paidSubscriptionOk(me)) return json({ error: "live_tier" }, 403);

  if (body?.action !== "start") return json({ error: "invalid_body" }, 400);

  const { token, token_hash } = await newInviteToken(32);
  const resume = uuidOr(body.resume);
  const { data: started, error: startErr } = await service.rpc("gabriela_live_start", {
    p_agent_id: me.id, p_token_hash: token_hash, ...(resume ? { p_resume: resume } : {}),
  });
  if (startErr || !started) return json({ error: "db_error" }, 500);
  if (started.error) {
    // כמה סוכנים נחסמו בתקרה - הבלוק "שיחות חיות עם גבריאלה" בפאנל העלויות (gabriela_live_usage)
    const { error: logErr } = await service.from("gabriela_live_refusals").insert({ agent_id: me.id, reason: started.error });
    if (logErr) console.error("live refusal log failed", logErr.code);
    if (started.error === "live_global_cap") {
      await notifyPlatformAdminsOnce(adminAlertDbFor(service), {
        type: "ops_alert",
        title: "גבריאלה: התקרה היומית של שיחות חיות",
        body: "הגענו לתקרה היומית של דקות השיחה החיה בכל הפלטפורמה. הכפתור חסום עד חצות. " +
          "התקרה ב-pricing_config (gabriela_live_daily_global_minutes).",
        sinceIso: israelStartIso("day"),
      });
    }
    return json({ error: started.error }, 429);
  }

  const [signed] = await Promise.all([signedUrl(), carryFiles(service, me.id, started.call_id), resume && started.resumed === true && carryNotes(service, me.id, resume, started.call_id)]);
  if (!signed) {
    await service.rpc("gabriela_live_end", { p_agent_id: me.id, p_call_id: started.call_id, p_reason: "connect_failed" });
    return json({ error: "live_connect_failed" }, 502);
  }
  // @ts-ignore - EdgeRuntime.waitUntil זמין ב-Edge Functions של Supabase
  EdgeRuntime.waitUntil(service.from("gabriela_live_calls").update({ conversation_id: signed.conversationId }).eq("id", started.call_id).then(() => {}));
  return json({
    call_id: started.call_id,
    limit_seconds: started.limit_seconds,
    call_token: token,
    resumed: started.resumed === true,
    signed_url: signed.url,
    first_name: String(me.display_name || "").trim().split(/\s+/)[0] || "",
  });
});
