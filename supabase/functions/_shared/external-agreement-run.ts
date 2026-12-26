// ============================================================================
// _shared/external-agreement-run.ts - העלאת הסכם בלעדיות חיצוני: הצינור המלא
//
// נקרא משני ערוצים, באותה לוגיקה בדיוק: הפונקציה agreement-upload (CRM) והכלי של גבריאלה בוואטסאפ.
// שמירת הקובץ, תקרה יומית, כפילות, קריאה במודל, החלטה, אישור במסד והתראות.
//
// וואטסאפ מעלה בשני שלבים: הקובץ מגיע קודם (stageExternalFile, בלי נכס), והכלי מצרף אותו לנכס
// (הסוכן/ת אומר/ת איזה). שורה 'staged' אינה חיה: לא נספרת ככפילות. היא נמחקת (עם הקובץ) כשהסוכן/ת שולח/ת קובץ נוסף אחרי יום,
// ובדיקת הצירוף מתעלמת ממנה אחרי יום. ניקוי יומי: agreement-staged-cleanup.
// docs/external-exclusivity.md.
// ============================================================================
import {
  ALLOWED_MIME, analyzeDocument, decideUpload, MAX_FILE_BYTES, type PropertyFacts, REASON_TEXT, type Reading,
} from "./external-agreement.ts";

// deno-lint-ignore no-explicit-any
type Sb = any;

export const BUCKET = "external-agreements";
export const DAILY_UPLOAD_CAP = 10;
const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const STAGED_TTL_MS = 24 * 3600_000;

export type RunResult = { status: number; body: Record<string, unknown> };
export type UploadProperty = PropertyFacts & {
  id: string; agent_id: string; title: string | null;
  rooms?: number | null; floor?: number | null; status?: string | null;
};

export const reasonsText = (codes: string[]) => codes.map((c) => REASON_TEXT[c] || c).join(", ");

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** התראה למנהלי הפלטפורמה: מסמך שממתין. נכשל בשקט, כי ההעלאה כבר נשמרה והתור ב"בלעדיות חיצונית" */
export async function notifyAdmins(supabase: Sb, propertyId: string, propertyTitle: string, reasons: string[]) {
  try {
    const { data: admins } = await supabase.from("agency_members").select("id").eq("is_platform_admin", true).eq("active", true);
    const rows = (admins || []).map((a: { id: string }) => ({
      agent_id: a.id, type: "external_exclusivity", related_property_id: propertyId,
      title: "בלעדיות ממסמך חיצוני ממתינה לאישור",
      body: `${propertyTitle || "נכס"}: ${reasonsText(reasons) || "בדיקה ידנית"}`.slice(0, 300),
    }));
    if (rows.length) await supabase.from("notifications").insert(rows);
  } catch (e) {
    console.error("external-agreement: notify admins", String(e));
  }
}

/** התראה לסוכן/ת על התוצאה, עם קישור לנכס עצמו */
export async function notifyAgent(supabase: Sb, agentId: string, propertyId: string, title: string, body: string) {
  try {
    await supabase.from("notifications").insert({
      agent_id: agentId, type: "external_exclusivity", title, body: body.slice(0, 300), related_property_id: propertyId,
    });
  } catch (e) {
    console.error("external-agreement: notify agent", String(e));
  }
}

/** שלב א' של וואטסאפ: שומרים את הקובץ בלי נכס. מחזיר את מזהה השורה, או null. מנקה שורות staged ישנות. */
export async function stageExternalFile(
  supabase: Sb, agent: { id: string; agency_id: string | null },
  bytes: Uint8Array, mime: string, fileName: string | null, channel: "crm" | "whatsapp" = "whatsapp",
): Promise<string | null> {
  try {
    mime = mime.toLowerCase();
    if (!(ALLOWED_MIME as readonly string[]).includes(mime) || !bytes.length || bytes.length > MAX_FILE_BYTES) return null;
    // ניקוי: קבצים שלא צורפו לנכס תוך יום
    const { data: old } = await supabase.from("agreement_uploads").select("id, storage_path")
      .eq("agent_id", agent.id).eq("status", "staged").lt("created_at", new Date(Date.now() - STAGED_TTL_MS).toISOString());
    if (old?.length) {
      // השורה קודם ובתנאי status: שורה שצורפה בינתיים לנכס אינה נמחקת, ורק מה שנמחק בפועל מוחק את הקובץ
      const { data: gone } = await supabase.from("agreement_uploads").delete()
        .in("id", old.map((r: { id: string }) => r.id)).eq("status", "staged").select("storage_path");
      if (gone?.length) await supabase.storage.from(BUCKET).remove(gone.map((r: { storage_path: string }) => r.storage_path));
    }
    const hash = await sha256Hex(bytes);
    const path = `${agent.agency_id ?? "none"}/staged/${crypto.randomUUID()}.${EXT[mime]}`;
    const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
    if (up.error) return null;
    const { data: row, error } = await supabase.from("agreement_uploads").insert({
      agent_id: agent.id, agency_id: agent.agency_id, property_id: null, channel, status: "staged",
      storage_path: path, mime_type: mime, file_name: fileName ? fileName.slice(0, 120) : null,
      file_bytes: bytes.length, file_sha256: hash,
    }).select("id").single();
    if (error || !row) {
      await supabase.storage.from(BUCKET).remove([path]);
      return null;
    }
    return row.id;
  } catch (e) {
    console.error("external-agreement: stage", String(e));
    return null;
  }
}

/**
 * הקובץ שמצרפים לנכס: לפי המזהה שבבלוק, ובלי מזהה - רק אם ממתין קובץ אחד (עד יום). שניים ויותר = 'ambiguous':
 * לא מנחשים איזה מסמך שייך לאיזה נכס.
 */
export async function findStaged(
  supabase: Sb, agentId: string, id?: string | null,
): Promise<{ ok: true; id: string } | { ok: false; error: "staged_not_found" | "staged_ambiguous" }> {
  let q = supabase.from("agreement_uploads").select("id").eq("agent_id", agentId).eq("status", "staged")
    .gte("created_at", new Date(Date.now() - STAGED_TTL_MS).toISOString()).order("created_at", { ascending: false }).limit(2);
  if (id) q = q.eq("id", id);
  const { data } = await q;
  if (!data?.length) return { ok: false, error: "staged_not_found" };
  if (!id && data.length > 1) return { ok: false, error: "staged_ambiguous" };
  return { ok: true, id: data[0].id };
}

/**
 * הצינור. `file` הוא קובץ חדש (CRM) או קובץ שהועלה מראש (`staged`, וואטסאפ).
 * ההרשאה (הנכס שייך לסוכן/ת) נבדקה אצל הקורא; כאן רק מוודאים שוב ש-prop.agent_id הוא הסוכן/ת.
 */
export async function runExternalUpload(
  supabase: Sb,
  o: {
    agent: { id: string; agency_id: string | null };
    prop: UploadProperty;
    channel: "crm" | "whatsapp";
    /** גבריאלה עונה בעצמה (שיחה חיה): בלי התראה כפולה על אישור. */
    quiet?: boolean;
    file: { bytes: Uint8Array; mime: string; fileName: string | null } | { stagedId: string };
  },
): Promise<RunResult> {
  const { agent, prop } = o;
  if (prop.agent_id !== agent.id) return { status: 403, body: { error: "property_not_yours" } };

  let bytes: Uint8Array;
  let mime: string;
  let hash: string;
  let path: string;
  let stagedId: string | null = null;
  let fileName: string | null;
  if ("stagedId" in o.file) {
    const { data: st } = await supabase.from("agreement_uploads")
      .select("id, storage_path, mime_type, file_name, file_sha256")
      .eq("id", o.file.stagedId).eq("agent_id", agent.id).eq("status", "staged").maybeSingle();
    if (!st) return { status: 404, body: { error: "staged_not_found" } };
    const dl = await supabase.storage.from(BUCKET).download(st.storage_path);
    if (dl.error || !dl.data) return { status: 500, body: { error: "storage_error" } };
    bytes = new Uint8Array(await dl.data.arrayBuffer());
    mime = st.mime_type; hash = st.file_sha256; path = st.storage_path; stagedId = st.id; fileName = st.file_name;
  } else {
    bytes = o.file.bytes; mime = o.file.mime; fileName = o.file.fileName;
    hash = await sha256Hex(bytes);
    path = "";
  }

  // ריצה שנקטעה באמצע הקריאה משאירה 'analyzing' שחוסם העלאה חוזרת של אותו קובץ: אחרי 10 דקות היא נחשבת כושלת
  await supabase.from("agreement_uploads").update({ status: "failed", review_reasons: ["read_failed"] })
    .eq("agent_id", agent.id).eq("status", "analyzing").lt("created_at", new Date(Date.now() - 10 * 60_000).toISOString());

  // תקרה יומית להעלאות: כל העלאה היא קריאה למודל. קבצים שממתינים לצירוף לא נספרים
  const { count: last24h } = await supabase.from("agreement_uploads").select("id", { count: "exact", head: true })
    .eq("agent_id", agent.id).neq("status", "staged").gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString());
  if ((last24h ?? 0) >= DAILY_UPLOAD_CAP) return { status: 429, body: { error: "daily_cap" } };

  // אותו קובץ על אותו נכס פעם אחת, כל עוד הוא חי (גם אינדקס ייחודי במסד)
  const { data: dup } = await supabase.from("agreement_uploads").select("id, status")
    .eq("property_id", prop.id).eq("file_sha256", hash)
    .in("status", ["analyzing", "auto_approved", "approved", "needs_review"]).maybeSingle();
  if (dup) return { status: 409, body: { error: "duplicate", upload_id: dup.id, status: dup.status } };

  let uploadId: string;
  if (stagedId) {
    // תפיסה בתנאי: שתי קריאות מקבילות לאותו קובץ (ניסיון חוזר של וואטסאפ) לא משלמות פעמיים על קריאה
    const { data: claimed, error } = await supabase.from("agreement_uploads")
      .update({ property_id: prop.id, status: "analyzing", channel: o.channel }).eq("id", stagedId).eq("status", "staged").select("id");
    if (error) return { status: error.code === "23505" ? 409 : 500, body: { error: error.code === "23505" ? "duplicate" : "db_error" } };
    if (!claimed?.length) return { status: 409, body: { error: "duplicate" } };
    uploadId = stagedId;
  } else {
    path = `${agent.agency_id ?? "none"}/${prop.id}/${crypto.randomUUID()}.${EXT[mime]}`;
    const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
    if (up.error) {
      console.error("external-agreement: storage", up.error.message);
      return { status: 500, body: { error: "storage_error" } };
    }
    const { data: row, error } = await supabase.from("agreement_uploads").insert({
      agent_id: agent.id, agency_id: agent.agency_id, property_id: prop.id, channel: o.channel,
      storage_path: path, mime_type: mime, file_name: fileName, file_bytes: bytes.length, file_sha256: hash,
    }).select("id").single();
    if (error || !row) {
      await supabase.storage.from(BUCKET).remove([path]);
      // מירוץ בין שתי העלאות של אותו קובץ: האינדקס הייחודי עצר את השנייה
      return { status: error?.code === "23505" ? 409 : 500, body: { error: error?.code === "23505" ? "duplicate" : "db_error" } };
    }
    uploadId = row.id;
  }

  let read: Awaited<ReturnType<typeof analyzeDocument>>;
  try {
    read = await analyzeDocument(bytes, mime, { agent_id: agent.id, agency_id: agent.agency_id });
  } catch (e) {
    console.error("external-agreement: analyze", String(e));
    read = { error: "model_failed" };
  }
  // אותו "היום" כמו current_date במסד (UTC), כדי שההחלטה כאן והאישור שם לא יחלקו בלילה
  const today = new Date().toISOString().slice(0, 10);

  let reasons: string[];
  let reading: Reading | null = null;
  let auto = false;
  let from: string | null = null;
  let until: string | null = null;
  if ("error" in read) {
    reasons = ["read_failed"];
  } else {
    reading = read.reading;
    const d = decideUpload(reading, prop, today);
    reasons = d.reasons; auto = d.auto; from = d.from; until = d.until;
  }

  // רק מ-'analyzing': ריצה איטית שנסחפה ל-'failed' ושמנהל/ת כבר החליט/ה עליה לא נדרסת בחזרה ל-needs_review
  const { data: settled } = await supabase.from("agreement_uploads").update({
    ai: reading ?? { error: (read as { error: string }).error },
    review_reasons: reasons, doc_from: from, doc_until: until, status: "needs_review",
  }).eq("id", uploadId).eq("status", "analyzing").select("id");
  if (!settled?.length) return { status: 409, body: { error: "superseded", upload_id: uploadId } };

  if (auto) {
    const { data: ap } = await supabase.rpc("agreement_upload_approve", { p_upload: uploadId, p_auto: true, p_by: null, p_note: null });
    if (ap?.ok) {
      // בוואטסאפ התשובה היא מגבריאלה עצמה, ובלי התראה כפולה
      if (o.channel === "crm" && !o.quiet) await notifyAgent(supabase, agent.id, prop.id, "הבלעדיות אושרה", `מסמך הבלעדיות נקרא ואושר, ותקף עד ${until}.`);
      return { status: 200, body: { ok: true, upload_id: uploadId, status: "auto_approved", ends_on: until } };
    }
    // המסד סירב (התנגשות, כתובת חסרה): נשאר לאישור ידני, עם הסיבה
    reasons = [...reasons, String(ap?.error || "approve_failed")];
    await supabase.from("agreement_uploads").update({ review_reasons: reasons }).eq("id", uploadId);
  }

  await notifyAdmins(supabase, prop.id, prop.title || [prop.street, prop.house_number, prop.city].filter(Boolean).join(" "), reasons);
  return { status: 200, body: { ok: true, upload_id: uploadId, status: "needs_review", reasons, reasons_text: reasonsText(reasons) } };
}

/** מה גבריאלה רואה כשהגיע קובץ בלעדיות: אין בו תוכן המסמך (פרטי הבעלים נשארים בדלי), רק הוראה מה לעשות */
export function exclusivityStagedLine(caption: string, stagedId: string): string {
  return "[הסכם בלעדיות שנשלח] הסוכן/ת שלח/ה הסכם בלעדיות שנחתם מחוץ למערכת, והוא נשמר. " +
    `לרשום אותו על נכס: external_exclusivity_upload עם property_id ו-upload_id: ${stagedId}. ` +
    "אם לא ברור על איזה נכס - לשאול (אפשר search_properties). תוכן המסמך לא נקרא כאן ואין לנחש אותו." +
    (caption.trim() ? `\nהסוכן/ת כתב/ה עם הקובץ: ${caption.trim().slice(0, 300)}` : "") +
    "\n[סוף הסכם בלעדיות שנשלח]";
}

/** קובץ בלי כיתוב שנראה כהסכם בלעדיות: נשמר, וגבריאלה שואלת אם לרשום אותו. לא נרשם בלי אישור */
export function exclusivityOfferLine(stagedId: string): string {
  return "[הצעה לרישום בלעדיות] הקובץ שנשלח נראה כהסכם בלעדיות, והוא נשמר בדלי הפרטי. " +
    "לשאול את הסוכן/ת בקצרה אם לרשום אותו כבלעדיות, ועל איזה נכס (אפשר search_properties). " +
    `רק אחרי אישור: external_exclusivity_upload עם property_id ו-upload_id: ${stagedId}. ` +
    "בלי אישור לא לרשום; ואם אמר/ה שזה לא הסכם בלעדיות - להמשיך כרגיל ולא להזכיר אותו שוב.\n[סוף הצעה]";
}
