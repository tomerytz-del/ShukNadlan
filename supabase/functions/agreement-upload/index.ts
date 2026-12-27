import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/projects.ts";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { base64ToBytes } from "../_shared/visualization.ts";
import { ALLOWED_MIME, MAX_FILE_BYTES } from "../_shared/external-agreement.ts";
import { BUCKET, notifyAgent, reasonsText, runExternalUpload, stageExternalFile } from "../_shared/external-agreement-run.ts";

// ============================================================================
// הסכם בלעדיות שנחתם מחוץ למערכת (docs/external-exclusivity.md)
//
// POST עם JWT. פעולות:
//   create   { property_id, file_base64, mime, file_name? }  - סוכן/ת מעלה. הקובץ נשמר בדלי הפרטי,
//            נקרא במודל, ואם **כל** התנאים מתקיימים (decideUpload) המסד מאשר אוטומטית. אחרת ממתין לתומר.
//   stage    { file_base64, mime, file_name? } - אותו קובץ בלי נכס: מהשיחה הקולית (crm-live.js). גבריאלה מצרפת אחרי "כן"
//   status   { upload_id }                                          - מצב ההעלאה, לבעלים
//   pending  {}                                                     - מנהל/ת פלטפורמה: ההעלאות שממתינות
//   file_url { upload_id }                                          - מנהל/ת: כתובת חתומה למסמך, ל-10 דקות
//   review   { upload_id, decision: approve|reject|revoke, note?, doc_from?, doc_until? } - מנהל/ת
//
// ההרשאה נקבעת כאן מול current_agent_id והדגל is_platform_admin, והאישור עצמו במסד
// (agreement_upload_approve), שבודק שוב תאריכים, תקופה והתנגשות. הקורא לא קובע מי הסוכן/ת.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// ‏base64 של 7MB
const MAX_B64 = Math.ceil(MAX_FILE_BYTES * 4 / 3) + 16;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// deno-lint-ignore no-explicit-any
type Sb = any;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "unauthorized" }, 401);
  const authed = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await authed.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(authHeader);
  if (mfa) return json({ error: mfa.error }, mfa.status);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "invalid_json" }, 400); }

  const { data: me, error: meErr } = await authed.rpc("current_agent_id");
  if (meErr || typeof me !== "string" || !me) return json({ error: "forbidden" }, 403);

  const supabase: Sb = createClient(supabaseUrl, serviceRoleKey);
  const { data: self } = await supabase.from("agency_members")
    .select("id, active, agency_id, is_platform_admin").eq("id", me).maybeSingle();
  if (!self?.active) return json({ error: "forbidden" }, 403);

  const action = typeof body.action === "string" ? body.action : "";
  const uploadId = typeof body.upload_id === "string" && UUID.test(body.upload_id) ? body.upload_id : null;

  // --------------------------------------------------------------------- סוכן/ת: מצב ההעלאה
  if (action === "status") {
    if (!uploadId) return json({ error: "missing_fields" }, 400);
    const { data: u } = await supabase.from("agreement_uploads")
      .select("id, agent_id, status, review_reasons, doc_from, doc_until, review_note").eq("id", uploadId).maybeSingle();
    if (!u || (u.agent_id !== me && !self.is_platform_admin)) return json({ error: "not_found" }, 404);
    return json({ ok: true, upload: u });
  }

  // --------------------------------------------------------------------- מנהל/ת פלטפורמה
  if (action === "pending" || action === "file_url" || action === "review") {
    if (!self.is_platform_admin) return json({ error: "forbidden" }, 403);

    if (action === "pending") {
      const { data, error } = await supabase.from("agreement_uploads")
        .select("id, agent_id, agency_id, property_id, channel, status, ai, review_reasons, doc_from, doc_until, created_at, file_name")
        .in("status", ["needs_review", "failed"]).order("created_at", { ascending: true }).limit(100);
      if (error) return json({ error: "db_error" }, 500);
      const propIds = [...new Set((data || []).map((r: { property_id: string }) => r.property_id))];
      const agentIds = [...new Set((data || []).map((r: { agent_id: string }) => r.agent_id))];
      const [{ data: props }, { data: agents }] = await Promise.all([
        propIds.length ? supabase.from("properties").select("id, title, city, street, house_number, deal_type").in("id", propIds) : { data: [] },
        agentIds.length ? supabase.from("agency_members").select("id, full_name").in("id", agentIds) : { data: [] },
      ]);
      const pm = new Map((props || []).map((p: { id: string }) => [p.id, p]));
      const am = new Map((agents || []).map((a: { id: string }) => [a.id, a]));
      return json({
        ok: true,
        uploads: (data || []).map((r: Record<string, unknown>) => ({
          ...r, property: pm.get(r.property_id as string) ?? null, agent: am.get(r.agent_id as string) ?? null,
          reasons_text: reasonsText((r.review_reasons as string[]) || []),
        })),
      });
    }

    if (!uploadId) return json({ error: "missing_fields" }, 400);

    if (action === "file_url") {
      const { data: u } = await supabase.from("agreement_uploads").select("storage_path").eq("id", uploadId).maybeSingle();
      if (!u) return json({ error: "not_found" }, 404);
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(u.storage_path, 600);
      if (error || !data?.signedUrl) return json({ error: "storage_error" }, 500);
      return json({ ok: true, url: data.signedUrl });
    }

    // review
    const decision = body.decision;
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : null;
    if (decision === "reject") {
      const { data } = await supabase.rpc("agreement_upload_reject", { p_upload: uploadId, p_by: me, p_note: note });
      if (!data?.ok) return json({ error: data?.error || "failed" }, 409);
      const { data: u } = await supabase.from("agreement_uploads").select("agent_id, property_id").eq("id", uploadId).maybeSingle();
      if (u) await notifyAgent(supabase, u.agent_id, u.property_id, "מסמך הבלעדיות לא אושר", note || "המסמך לא אושר. אפשר להעלות מסמך מתוקן או לפנות אלינו.");
      return json({ ok: true });
    }
    if (decision === "revoke") {
      const { data } = await supabase.rpc("agreement_upload_revoke", { p_upload: uploadId, p_by: me, p_note: note });
      if (!data?.ok) return json({ error: data?.error || "failed" }, 409);
      return json({ ok: true });
    }
    if (decision === "approve") {
      // תומר רשאי לתקן תאריכים שהמודל קרא לא נכון, לפני האישור
      const patch: Record<string, string> = {};
      if (typeof body.doc_from === "string" && DATE.test(body.doc_from)) patch.doc_from = body.doc_from;
      if (typeof body.doc_until === "string" && DATE.test(body.doc_until)) patch.doc_until = body.doc_until;
      if (Object.keys(patch).length) {
        const { error } = await supabase.from("agreement_uploads").update(patch).eq("id", uploadId)
          .in("status", ["needs_review", "failed", "analyzing"]);
        if (error) return json({ error: "db_error" }, 500);
      }
      const { data } = await supabase.rpc("agreement_upload_approve", { p_upload: uploadId, p_auto: false, p_by: me, p_note: note });
      if (!data?.ok) return json({ error: data?.error || "failed" }, 409);
      const { data: u } = await supabase.from("agreement_uploads").select("agent_id, property_id, doc_until").eq("id", uploadId).maybeSingle();
      if (u) await notifyAgent(supabase, u.agent_id, u.property_id, "הבלעדיות אושרה", `מסמך הבלעדיות אושר ותקף עד ${u.doc_until}.`);
      return json({ ok: true, status: data.status, ends_on: data.ends_on });
    }
    return json({ error: "bad_decision" }, 400);
  }

  // --------------------------------------------------------------------- סוכן/ת: העלאה
  if (action !== "create" && action !== "stage") return json({ error: "unknown_action" }, 400);

  const propertyId = typeof body.property_id === "string" && UUID.test(body.property_id) ? body.property_id : null;
  const mime = typeof body.mime === "string" ? body.mime.toLowerCase() : "";
  const b64 = typeof body.file_base64 === "string" ? body.file_base64 : "";
  const fileName = typeof body.file_name === "string" ? body.file_name.slice(0, 120) : null;
  if ((!propertyId && action === "create") || !b64) return json({ error: "missing_fields" }, 400);
  if (!(ALLOWED_MIME as readonly string[]).includes(mime)) return json({ error: "bad_mime" }, 400);
  if (b64.length > MAX_B64) return json({ error: "file_too_large" }, 413);

  let bytes: Uint8Array;
  try { bytes = base64ToBytes(b64); } catch { return json({ error: "bad_file" }, 400); }
  if (!bytes.length || bytes.length > MAX_FILE_BYTES) return json({ error: "bad_file" }, 400);

  if (action === "stage") {
    const id = await stageExternalFile(supabase, { id: me, agency_id: self.agency_id ?? null }, bytes, mime, fileName, "crm");
    return id ? json({ ok: true, upload_id: id }) : json({ error: "storage_error" }, 500);
  }

  // הנכס של הסוכן/ת בלבד. מנהל/ת משרד מעלה בשם סוכן/ת מהצוות? לא: ההסכם הוא של בעל/ת הנכס
  const { data: prop } = await supabase.from("properties")
    .select("id, agent_id, agency_id, title, city, street, house_number, rooms, floor, deal_type, status")
    .eq("id", propertyId).maybeSingle();
  if (!prop || prop.agent_id !== me) return json({ error: "property_not_yours" }, 403);

  const res = await runExternalUpload(supabase, {
    agent: { id: me, agency_id: self.agency_id ?? null }, prop, channel: "crm",
    file: { bytes, mime, fileName },
  });
  return json(res.body, res.status);
});
