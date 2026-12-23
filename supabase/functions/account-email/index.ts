import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { hashInviteToken, normInviteEmail } from "../_shared/invite-token.ts";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { newOtpCode } from "../_shared/otp-code.ts";
import { isInternalEmail } from "../_shared/phone-signin.ts";
import { sendPlatformEmail } from "../_shared/platform-mail-client.ts";

// ============================================================================
// "מייל וסיסמה לכניסה" - לחשבון שנפתח בוואטסאפ ויש לו רק כתובת פנימית.
//
//   start  { email }                  -> קוד בן 6 ספרות לכתובת
//   verify { email, code, password }  -> הכתובת והסיסמה נכנסות לחשבון, מאומתות
//
// **למה לא sb.auth.updateUser בדפדפן:** Supabase שולח אישור גם לכתובת הישנה, ולה
// אין תיבת דואר. ולכן הקוד שלנו, ואז admin.updateUserById.
//
// **כתובת שכבר שייכת לחשבון אחר מתגלה רק אחרי הקוד**, כלומר רק למי שמחזיק/ה
// את התיבה. ‏start עונה אותו דבר תמיד.
//
// עדכון הסיסמה מבטל את כל ה-sessions של החשבון, ולכן הדפדפן נכנס מיד עם הסיסמה
// החדשה (assets/crm.js, mountAccountEmail). ‏docs/phone-login-proposal.md.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }

  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: auth, error: authErr } = await db.auth.getUser(token);
    const user = auth?.user;
    if (authErr || !user) return json({ error: "unauthorized" }, 401);
    const gate = await mfaGate(token);
    if (gate) return json({ error: gate.error }, gate.status);

    // רק חשבון בכתובת פנימית. לאחרים יש מייל, והחלפתו אינה עוברת כאן.
    if (!isInternalEmail(user.email)) return json({ error: "not_phone_account" }, 409);

    const email = normInviteEmail(body?.email);
    if (!EMAIL_RE.test(email) || email.length > 254 || isInternalEmail(email)) {
      return json({ error: "invalid_email" }, 400);
    }
    // הכתובת בתוך ה-hash: קוד שנשלח לכתובת אחת אינו מאמת אחרת
    const hashOf = (code: string) => hashInviteToken(`${user.id}:${email}:${code}`);

    if (body?.action === "start") {
      const code = newOtpCode();
      const { data: state, error } = await db.rpc("account_email_begin", {
        p_user_id: user.id, p_code_hash: await hashOf(code),
      });
      if (error) {
        console.error("account_email_begin failed", error.message);
        return json({ error: "db_error" }, 500);
      }
      if (state !== "ok") return json({ error: state }, 429);
      const sent = await sendPlatformEmail({
        to: [email],
        subject: `קוד אימות לחשבון - ${code}`,
        html: `<div dir="rtl" style="direction:rtl;text-align:right;font-family:Heebo,Arial,sans-serif;color:#1B1F26">` +
          `<p>קוד האימות להוספת הכתובת הזו לחשבון שלך בשוק הנדל״ן:</p>` +
          `<p dir="ltr" style="font-size:30px;font-weight:800;letter-spacing:.22em;text-align:center">${code}</p>` +
          `<p style="font-size:12px;color:#565c63">הקוד תקף ל-15 דקות. אם לא ביקשת להוסיף את הכתובת - אפשר להתעלם מההודעה, ואין למסור את הקוד לאיש.</p></div>`,
        text: `קוד האימות להוספת הכתובת הזו לחשבון שלך בשוק הנדל״ן: ${code}\n` +
          "הקוד תקף ל-15 דקות. אם לא ביקשת - אפשר להתעלם, ואין למסור את הקוד לאיש.",
      });
      if (!sent.sent) {
        console.error("account-email send failed", sent.error);
        return json({ error: "email_send_failed" }, 502);
      }
      return json({ ok: true });
    }

    if (body?.action === "verify") {
      const password = String(body?.password || "");
      if (password.length < 8 || password.length > 72) return json({ error: "weak_password" }, 400);
      const { data: state, error } = await db.rpc("account_email_check", {
        p_user_id: user.id, p_code_hash: await hashOf(String(body?.code || "").trim()),
      });
      if (error) {
        console.error("account_email_check failed", error.message);
        return json({ error: "db_error" }, 500);
      }
      if (state !== "ok") return json({ error: state }, 400);

      const { error: updErr } = await db.auth.admin.updateUserById(user.id, {
        email, password, email_confirm: true,
      });
      if (updErr) {
        const code = String((updErr as { code?: string }).code || "");
        console.error("account-email update failed", code, updErr.message);
        if (code === "email_exists" || /already been registered/i.test(updErr.message || "")) {
          return json({ error: "email_in_use" }, 409);
        }
        if (code === "weak_password") return json({ error: "weak_password" }, 400);
        return json({ error: "server_error" }, 500);
      }

      // מכאן ההוספה הצליחה. ניקוי והודעה שנכשלו אינם הופכים אותה לכישלון.
      const { error: delErr } = await db.from("account_email_codes").delete().eq("user_id", user.id);
      if (delErr) console.warn("account-email cleanup failed", delErr.message);
      const { data: card } = await db.from("agency_members").select("id").eq("user_id", user.id).maybeSingle();
      if (card) {
        const { error: nErr } = await db.from("notifications").insert({
          agent_id: card.id,
          type: "system",
          title: "נוספו מייל וסיסמה לחשבון",
          body: "מעכשיו אפשר להיכנס ל-CRM גם איתם. אם זה לא היית את/ה - כדאי לפנות אלינו.",
          suppress_push: false,
        });
        if (nErr) console.warn("account-email notification failed", nErr.message);
      }
      return json({ ok: true });
    }

    return json({ error: "unknown_action" }, 400);
  } catch (err) {
    console.error("account-email failed", (err as Error)?.message ?? err);
    return json({ error: "server_error" }, 500);
  }
});
