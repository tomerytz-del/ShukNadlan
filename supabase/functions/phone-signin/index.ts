import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { clientIp } from "../_shared/fair-contact.ts";
import { hashInviteToken, newInviteToken } from "../_shared/invite-token.ts";
import { deviceLabel, phoneSigninEmail, phoneSigninMessage } from "../_shared/phone-signin.ts";

// ============================================================================
// כניסה ל-CRM עם הנייד - הצד של הדפדפן (‏start, poll).
//
// אין כאן JWT: מי שקורא/ת עדיין לא מחובר/ת. ההרשאה היא **הסוד** שנוצר ב-start
// ונשאר בדפדפן שהתחיל (במסד רק ה-hash שלו), ו**האישור בכפתור** שהנייד שבכרטיס
// לחץ עליו בוואטסאפ. הקוד שבהודעה לבדו אינו נותן כלום: מי שרואה אותו בטלפון של
// מישהו אחר לא מחזיק/ה את הסוד. מגבלות הקצב והזכאות כולן במסד
// (‏20280526090000_phone_signin.sql), ופונקציה זו אינה מחליטה מי רשאי/ת.
//
// ה-session עצמו: ‏`generateLink({ type: "magiclink" })` מחזיר hashed_token **לשרת**
// בלי לשלוח מייל, והדפדפן הופך אותו ל-session ב-`verifyOtp`. חד-פעמי, קצר, ו-
// `service_role` בלבד.
//
// ‏docs/phone-login-proposal.md, ‏_shared/phone-signin.ts.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  // בדיקה כל 3 שניות: בלי זה הדפדפן שולח OPTIONS נוסף כמעט בכל בדיקה שנייה
  "Access-Control-Max-Age": "600",
};

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: Record<string, any> = {};
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }

  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const action = String(body?.action || "");

  try {
    // =====================================================================
    // start - בקשה חדשה. הסוד חוזר **פעם אחת** ונשאר בדפדפן.
    // =====================================================================
    if (action === "start") {
      const { token: secret, token_hash } = await newInviteToken(32);
      const { data, error } = await db.rpc("phone_signin_start", {
        p_secret_hash: token_hash,
        // המכשיר מה-User-Agent ולא מהגוף: הוא מוצג בשאלה "זה את/ה?".
        p_device: deviceLabel(req.headers.get("user-agent")),
        p_ip: clientIp(req) || null,
      });
      if (error) {
        console.error("phone_signin_start failed", error.message);
        return json({ error: "db_error" }, 500);
      }
      if (!data?.ok) {
        const reason = String(data?.reason || "error");
        return json({ error: reason }, reason === "rate_limited" ? 429 : reason === "busy" ? 503 : 400);
      }
      return json({ code: data.code, secret, message: phoneSigninMessage(data.code) });
    }

    // =====================================================================
    // poll - הדפדפן בודק כל כמה שניות. אחרי "זה אני": token_hash, פעם אחת.
    // =====================================================================
    if (action === "poll") {
      const secret = String(body?.secret || "");
      if (!/^[0-9a-f]{64}$/.test(secret)) return json({ error: "bad_request" }, 400);
      const { data: p, error } = await db.rpc("phone_signin_poll", {
        p_secret_hash: await hashInviteToken(secret),
      });
      if (error) {
        console.error("phone_signin_poll failed", error.message);
        return json({ error: "db_error" }, 500);
      }
      if (p?.status === "not_found") return json({ status: "not_found" }, 401);
      if (p?.status !== "ready") return json({ status: p?.status || "error" });

      // מכאן הבקשה כבר `used`: כל כשל מחזיר "error", והדפדפן מתחיל מחדש.
      const email = await accountEmail(db, p);
      if (!email) return json({ status: "error", error: "no_account" });

      const { data: link, error: linkErr } = await db.auth.admin.generateLink({ type: "magiclink", email });
      const tokenHash = link?.properties?.hashed_token;
      const userId = link?.user?.id;
      if (linkErr || !tokenHash || !userId) {
        console.error("phone signin generateLink failed", linkErr?.message);
        return json({ status: "error", error: "link_failed" });
      }
      // כרטיס מחובר: החשבון שנכנסים אליו חייב להיות החשבון של הכרטיס.
      if (p.kind === "returning" && userId !== p.user_id) {
        console.error("phone signin account mismatch", p.request_id);
        return json({ status: "error", error: "account_mismatch" });
      }
      // מוזמן/ת: החשבון בכתובת הפנימית כבר קיים אם נכנסו כך קודם. הוא עדיין רשאי
      // רק כל עוד אינו כרטיס (מנהל/ת, מנהל/ת פלטפורמה, או כרטיס אחר - למשל משרד
      // שנפתח ממנו כשהשיוך לא הושלם) ואין לו אימות דו-שלבי. הזכאות במסד בודקת
      // את זה רק לכרטיס מחובר, כי שם החשבון ידוע מראש.
      if (p.kind === "invite" && await accountInUse(db, userId)) {
        console.warn("phone signin invite account in use", p.request_id);
        return json({ status: "error", error: "account_in_use" });
      }

      const { data: att, error: attErr } = await db.rpc("phone_signin_attach_user", {
        p_request_id: p.request_id, p_user_id: userId,
      });
      if (attErr || !att?.ok) {
        console.error("phone_signin_attach_user failed", attErr?.message || att?.reason);
        return json({ status: "error", error: "attach_failed" });
      }

      if (p.kind === "returning") {
        // "כניסה חדשה לחשבון": אם זה לא היה/הייתה בעל/ת החשבון, כך זה/היא יודע/ת.
        // כשל כאן לא מבטל את הכניסה.
        const { error: nErr } = await db.from("notifications").insert({
          agent_id: p.member_id,
          type: "system",
          title: "נכנסת ל-CRM עם וואטסאפ",
          body: `כניסה מ-${deviceLabel(req.headers.get("user-agent"))}, אחרי אישור מהנייד שלך. ` +
            "אם זה לא היית את/ה - כדאי לפנות אלינו.",
          // נשלחת גם לוואטסאפ: מי שנכנס/ה רואה את הפעמון ויכול/ה למחוק, בעל/ת החשבון לא.
          suppress_push: false,
        });
        if (nErr) console.warn("phone signin notification failed", nErr.message);
      }

      return json({ status: "ready", kind: p.kind, token_hash: tokenHash });
    }

    return json({ error: "unknown_action" }, 400);
  } catch (err) {
    console.error("phone-signin failed", (err as Error)?.message ?? err);
    return json({ error: "server_error" }, 500);
  }
});

/** החשבון כבר כרטיס במשרד, או שיש לו אימות דו-שלבי (וואטסאפ או Supabase) - אז לא
 *  נכנסים אליו בנייד בלבד. אותם תנאים כמו ב-`_phone_signin_eligible` לכרטיס מחובר. */
async function accountInUse(db: SupabaseClient, userId: string): Promise<boolean> {
  const [{ data: card, error: cErr }, { data: wa2fa, error: wErr }, { data: mfa, error: mErr }] = await Promise.all([
    db.from("agency_members").select("id").eq("user_id", userId).limit(1).maybeSingle(),
    // לפי user_id ולא לפי כרטיס: שורה יכולה להישאר אחרי שהכרטיס נמחק.
    db.from("agent_wa_2fa").select("user_id").eq("user_id", userId).maybeSingle(),
    db.auth.admin.mfa.listFactors({ userId }),
  ]);
  // כשל בבדיקה = לא נכנסים (כשל סגור).
  if (cErr || wErr || mErr) return true;
  return !!card || !!wa2fa || (mfa?.factors || []).some((f: { status?: string }) => f.status === "verified");
}

/**
 * לאיזו כתובת נוצר ה-magiclink.
 *
 * ‏returning: הכתובת של החשבון הקיים, **ורק אם היא כבר מאומתת** (‏generateLink מסמן
 * מייל כמאומת - בחשבון שבו הוא לא היה, זו הייתה מתנה למי שמחזיק/ה את הכתובת;
 * תיקון 8 בחוות הדעת).
 *
 * ‏invite: הכתובת הפנימית של הכרטיס. החשבון נוצר כאן אם אינו קיים, ולכן כניסה
 * שנייה לפני שהשיוך הושלם מגיעה לאותו חשבון.
 */
async function accountEmail(db: SupabaseClient, p: Record<string, any>): Promise<string | null> {
  if (p.kind === "returning") {
    const { data, error } = await db.auth.admin.getUserById(String(p.user_id));
    const u = data?.user;
    if (error || !u?.email || !u.email_confirmed_at) return null;
    return u.email;
  }
  // invite (‏phone_signin_poll מחזירה ready רק עם אחד משני הסוגים, ועם member_id)
  const email = phoneSigninEmail(String(p.member_id));
  const { error } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { signin: "phone" },
  });
  // כבר קיים (כניסה שנייה לפני השיוך) - בסדר, generateLink ימצא אותו.
  if (error && (error as any).code !== "email_exists" && !/already been registered/i.test(error.message || "")) {
    console.error("phone signin createUser failed", error.message);
    return null;
  }
  return email;
}
