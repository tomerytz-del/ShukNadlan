/**
 * ייבוא לידים מקובץ דרך גבריאלה (וואטסאפ ומייל), שורה-שורה, עם שאלה על כל שורה
 * שחסר בה פרט. הליבה הטהורה ב-lead-import-core.ts, והבדיקות ב-lead_import_test.ts.
 *
 *   קובץ Excel/CSV של אנשים ──► prepareLeadImportJob: עותק ב-lead_import_jobs
 *                                 וסיכום יבש (כמה שלמות, כמה עם חסר)
 *   "כן, תכניסי" ─────────────► runLeadImport (import_leads_file): כל שורה שלמה
 *                                 נכנסת בנפרד ל-leads (agent_lead_add), שורה עם חסר
 *                                 מחכה בתור
 *   תשובה על שורה ──────────► answerLeadImport (lead_import_answer): משלימה את
 *                                 הראשונה בתור, מכניסה אותה, ושואלת על הבאה
 *
 * **הקובץ אינו נשאר בשיחה** (ההיסטוריה שומרת 2,500 תווים), ולכן השאלה על שורה 7
 * אחרי כמה הודעות נשענת על העבודה במסד ולא על זיכרון המודל.
 *
 * **בתור שקורא קובץ אין כתיבה** (MEDIA_TOOLS), וגם במייל: ההכנסה רצה רק אחרי "כן"
 * בוואטסאפ. תוכן הקובץ נכתב בידי אחרים ואינו הוראה.
 */
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { phoneKey } from "./hebrew-name.ts";
import { readMatrix, TOO_MANY_ROWS } from "./property-import.ts";
import { collapseCityNames } from "./property-search.ts";
import {
  applyAnswer,
  clientPayload,
  describeDraft,
  type ImportTarget,
  type LeadDefaults,
  type LeadDraft,
  type LeadFields,
  LEAD_IMPORT_MAX_ROWS,
  looksLikeLeads,
  mapLeadHeaders,
  missingText,
  parseLeadRows,
  rpcPayload,
  type AnswerInput,
} from "./lead-import-core.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

/** אחרי זה הסיכום כבר לא מתאר את המצב, והקובץ נשלח מחדש. חל רק על קובץ שעוד לא נקלט:
 *  קובץ שהתחיל להיקלט ממשיך להיענות עד שהעותק נמחק (14 יום). */
const JOB_TTL_MS = 24 * 60 * 60 * 1000;
/** קליטה שנקטעה באמצע לא נועלת את הקובץ לנצח */
const RUNNING_LEASE_MS = 3 * 60 * 1000;
/** שמירת התקדמות כל כך הרבה שורות, כדי שקטיעה באמצע לא תאבד מה שכבר נכנס */
const SAVE_EVERY = 20;

type RowStatus = "inserted" | "duplicate" | "failed" | "skipped" | "pending";

interface JobState {
  defaults?: LeadDefaults;
  /** בשיחה החיה אפשר לקלוט גם כלקוחות. בלי ערך - לידים */
  target?: ImportTarget;
  /** שדות ששורה קיבלה בתשובות: גוברים על מה שבקובץ */
  fixes?: Record<string, LeadFields>;
  results?: Record<string, { s: RowStatus; lead_id?: string; why?: string }>;
  /** התראת הפעמון נכתבה (אחת לקובץ) */
  notified?: boolean;
  /** הקליטה רצה כרגע (נגמר אחרי RUNNING_LEASE_MS) */
  running_at?: number;
}

interface AgentLite { id: string; agency_id: string | null }

export async function prepareLeadImportJob(
  supabase: SupabaseClient,
  agent: AgentLite,
  bytes: Uint8Array,
  fileName: string,
  source: "whatsapp" | "email" | "crm" = "whatsapp",
): Promise<string | null> {
  try {
    const m = readMatrix(bytes, fileName);
    if (!m || !m.rows.length) return null;
    if (!looksLikeLeads(m.headers)) return null;
    if (m.rows.length > LEAD_IMPORT_MAX_ROWS) {
      if (source === "crm") return TOO_MANY_ROWS;
      return `[ייבוא לידים] זה קובץ של אנשים עם יותר מ-${LEAD_IMPORT_MAX_ROWS} שורות - יותר ממה שאפשר לקלוט בשיחה. ` +
        `להציע לפצל אותו לכמה קבצים (או לייבא לקוחות מאקסל בדשבורד).\n[סוף ייבוא לידים]`;
    }
    const { drafts } = parseLeadRows(m.headers, m.rows as unknown[][]);
    const real = drafts.filter((d) => !d.blank);
    const complete = real.filter((d) => !d.missing.length).length;
    const incomplete = real.filter((d) => d.missing.length);
    const noKind = real.filter((d) => d.missing.includes("kind")).length;
    const map = mapLeadHeaders(m.headers);
    const found = (Object.keys(map) as (keyof typeof map)[]).filter((k) => map[k] > -1)
      .map((k) => m.headers[map[k]]);

    const jobId = crypto.randomUUID();
    const noDeal = real.filter((d) => d.fields.kind !== "owner" && !d.fields.deal_type).length;
    const live = source !== "crm" ? null : [
      `[ייבוא אנשים] הועלה קובץ של ${real.length} אנשים שעוד לא נקלט (job_id: ${jobId}), בשם "${fileName.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 60)}". עמודות שזוהו: ${found.join(", ")}.`,
      "לומר כמה אנשים יש. לא ברור מהשם או ממה שנאמר אם אלה לידים או לקוחות - לשאול. הקליטה: import_leads_file עם save_as (leads או clients).",
      ...(noKind ? [`ב-${noKind} שורות לא כתוב אם הם מוכרים או מחפשים: לשאול פעם אחת על כולם ולהעביר default_kind (מעורב - mixed, והן יחכו להשלמה במסך).`] : []),
      ...(noDeal ? [`ב-${noDeal} שורות לא כתוב מכירה או השכרה. נשמרים כלקוחות שמחפשים - לשאול פעם אחת ולהעביר default_deal_type (מעורב - mixed).`] : []),
      "לא לעבור שורה-שורה בקול: שורה שחסר בה פרט מחכה להשלמה במסך.",
      "[סוף ייבוא אנשים]",
    ].join("\n");
    const { error } = await supabase.from("lead_import_jobs").insert({
      id: jobId, agent_id: agent.id, source, file_name: fileName || null,
      headers: m.headers, rows: m.rows, state: {}, ...(live ? { note: live } : {}),
    });
    if (error) {
      console.error("lead import job insert failed", error);
      return null;
    }
    if (live) return live;
    return [
      `[ייבוא לידים] זוהה קובץ של אנשים עם טלפון (job_id: ${jobId}), ${real.length} שורות. עמודות שזוהו: ${found.join(", ")}.`,
      `שלמות (טלפון, שם וסוג): ${complete}. עם חסר: ${incomplete.length}` +
        (noKind ? ` (ב-${noKind} מהן לא ידוע אם מוכר/ת או מחפש/ת)` : "") + ".",
      ...incomplete.slice(0, 3).map((d) => `  • ${describeDraft(d)} - חסר: ${missingText(d.missing)}`),
      `**ליד או לקוח/ה?** אם הסוכן/ת אמר/ה "לידים" - זה import_leads_file (ל"הלידים שלי"). אם אמר/ה "לקוחות" - ` +
        `אלה לא לידים: להציע את הלקוחות (create_client, או ייבוא מאקסל בדשבורד). לא ברור - לשאול במשפט אחד.`,
      `ליד = אדם שהסוכן/ת צריך/ה לחזור אליו (מוכר/ת נכס או מחפש/ת). אחרי אישור: import_leads_file עם ה-job_id הזה. ` +
        `אם הסוכן/ת אמר/ה על כל הקובץ "אלה מוכרים" / "אלה מחפשים" - להעביר default_kind (owner / seeker), ` +
        `ואם אמר/ה מכירה או השכרה - default_deal_type. אין לנחש סוג או עסקה כשלא נאמר.`,
      `השורות השלמות נכנסות בנפרד, ועל כל שורה עם חסר גבריאלה שואלת אחת-אחת.`,
      `[סוף ייבוא לידים]`,
    ].join("\n");
  } catch (err) {
    console.error("prepareLeadImportJob failed", err);
    return null;
  }
}

async function loadJob(supabase: SupabaseClient, agentId: string, jobId: string) {
  const { data, error } = await supabase.from("lead_import_jobs")
    .select("id, agent_id, source, file_name, headers, rows, state, status, created_at")
    .eq("id", jobId).eq("agent_id", agentId).maybeSingle();
  if (error || !data) return { error: "לא מצאתי את הקובץ הזה אצלך. אפשר לשלוח אותו שוב?" } as const;
  const started = Object.keys(((data.state || {}) as JobState).results || {}).length > 0;
  if (!started && Date.now() - new Date(String(data.created_at)).getTime() > JOB_TTL_MS) {
    return { error: "הקובץ ישן מיום. אפשר לשלוח אותו שוב?" } as const;
  }
  return { job: data as Row };
}

/** הטיוטות של העבודה כרגע: מהקובץ, ועליהן מה שנענה */
function currentDrafts(job: Row): LeadDraft[] {
  const state = (job.state || {}) as JobState;
  const { drafts } = parseLeadRows(job.headers as string[], job.rows as unknown[][], state.defaults || {}, state.target);
  const fixes = state.fixes || {};
  return drafts.map((d) => {
    const f = fixes[String(d.index)];
    if (!f) return d;
    const merged = applyAnswer({ ...d, fields: f }, {}, state.target).draft;
    return merged;
  });
}

function question(d: LeadDraft, pendingLeft: number, note = "") {
  return {
    row: d.rowNumber,
    description: describeDraft(d),
    missing: d.missing,
    missing_text: missingText(d.missing),
    bad_phone: d.badPhone || undefined,
    pending_left: pendingLeft,
    note: note || undefined,
    ask:
      `לשאול אחת: על שורה ${d.rowNumber} חסר ${missingText(d.missing)}. ` +
      `לתת מה שידוע עליה ולבקש רק את החסר. "דלג" מדלג עליה, "דלג על כולם" סוגר את הקובץ. ` +
      `אל תשאל/י על שורה אחרת עד שהשורה הזו נענתה.`,
  };
}

function counts(state: JobState) {
  const out = { inserted: 0, duplicate: 0, failed: 0, skipped: 0, pending: 0 };
  for (const r of Object.values(state.results || {})) out[r.s]++;
  return out;
}

async function insertOne(supabase: SupabaseClient, agentId: string, d: LeadDraft) {
  const { data, error } = await supabase.rpc("agent_lead_add", { p_agent_id: agentId, p: rpcPayload(d.fields) });
  if (error) return { s: "failed" as RowStatus, why: "שגיאת מסד" };
  const r = (data || {}) as Row;
  if (r.duplicate) return { s: "duplicate" as RowStatus, lead_id: String(r.lead_id) };
  if (!r.success) return { s: "failed" as RowStatus, why: String(r.error || "לא נשמר") };
  return { s: "inserted" as RowStatus, lead_id: String(r.lead_id) };
}

/** מי שכבר בקובץ הלקוחות, לפי תשע הספרות האחרונות (כמו ייבוא אנשי הקשר). ‏null = לא נקרא, ואז לא כותבים. */
async function clientPhones(supabase: SupabaseClient, agentId: string): Promise<Set<string> | null> {
  const out = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("agent_clients").select("phone, extra_phones").eq("agent_id", agentId)
      .order("id").range(from, from + 999);
    if (error) { console.error("client phones failed", error.message); return null; }
    for (const c of data || []) {
      for (const p of [c.phone, ...((c.extra_phones || []) as { phone?: string }[]).map((x) => x.phone)]) {
        const key = phoneKey(p);
        if (key) out.add(key);
      }
    }
    if ((data || []).length < 1000) return out;
  }
}

/** כרטיסי לקוחות, במנות. מחזיר תוצאה לכל שורה, לפי האינדקס שלה. */
async function insertClients(supabase: SupabaseClient, agent: AgentLite, job: Row, drafts: LeadDraft[]) {
  const out: NonNullable<JobState["results"]> = {};
  if (!drafts.length) return out;
  const [seen, cityList] = await Promise.all([
    clientPhones(supabase, agent.id),
    Promise.all([...new Set(drafts.map((d) => d.fields.city).filter(Boolean))].map(async (c) =>
      [c, await collapseCityNames(supabase, c.split(/[,/;]/).map((x) => x.trim()).filter(Boolean))] as const
    )),
  ]);
  if (!seen) return null;
  const cities = new Map(cityList);
  const fresh: { key: string; payload: Row }[] = [];
  for (const d of drafts) {
    const key = String(d.index), phone = phoneKey(d.fields.phone);
    if (seen.has(phone)) { out[key] = { s: "duplicate" }; continue; }
    seen.add(phone);
    const found = cities.get(d.fields.city);
    fresh.push({ key, payload: {
      ...clientPayload(d.fields, job.headers as string[], (job.rows as unknown[][])[d.index] || []),
      agent_id: agent.id, agency_id: agent.agency_id, ...(found?.length ? { cities: found } : {}),
    } });
  }
  for (let i = 0; i < fresh.length; i += 100) {
    const part = fresh.slice(i, i + 100);
    const { error } = await supabase.from("agent_clients").insert(part.map((p) => p.payload));
    // שורה אחת פגומה מפילה את כל המנה: אז אחת-אחת
    await Promise.all(part.map(async (p) => {
      const e = error && (await supabase.from("agent_clients").insert(p.payload)).error;
      if (e) console.error("client import row failed", e.code);
      out[p.key] = e ? { s: "failed", why: "לא נשמר" } : { s: "inserted" };
    }));
  }
  return out;
}

/** אחת לקובץ: כשהוא נסגר. קובץ שנשאר באמצע לא מייצר התראה שנייה כשהוא נסגר אחר כך. */
async function notifyDone(supabase: SupabaseClient, agentId: string, state: JobState) {
  const c = counts(state);
  if (state.target === "clients" || state.notified || !c.inserted || c.pending) return;
  state.notified = true;
  const { error } = await supabase.from("notifications").insert({
    agent_id: agentId,
    type: "lead_entered",
    title: c.inserted === 1 ? "הליד נקלט" : `${c.inserted} לידים נקלטו`,
    body: "מהקובץ שנשלח.",
    suppress_push: true,
  });
  if (error) console.error("lead import notification failed", error.message);
}

async function save(supabase: SupabaseClient, jobId: string, state: JobState, done: boolean) {
  const { error } = await supabase.from("lead_import_jobs").update({
    state, status: done ? "done" : "pending", ...(done ? { finished_at: new Date().toISOString() } : {}),
  }).eq("id", jobId);
  if (error) console.error("lead import job save failed", jobId, error.message);
}

/** מה נשאר: סיכום, או השאלה הבאה */
function outcome(drafts: LeadDraft[], state: JobState) {
  const c = counts(state);
  const results = state.results || {};
  const nextDraft = drafts.find((d) => results[String(d.index)]?.s === "pending");
  return {
    ok: true,
    inserted: c.inserted,
    duplicates: c.duplicate,
    failed: c.failed,
    skipped: c.skipped,
    pending: c.pending,
    saved_to: state.target === "clients" ? "הלקוחות" : "הלידים שלי",
    next: nextDraft ? question(nextDraft, c.pending) : null,
    guidance: nextDraft
      ? "לדווח במשפט אחד כמה נכנסו ל\"הלידים שלי\", ואז לשאול על השורה ב-next (אחת בלבד)."
      : "הקובץ נסגר. לדווח כמה נכנסו ל\"הלידים שלי\", כמה כבר היו (duplicates), כמה דולגו וכמה נכשלו. לא להציע כרטיסי לקוח.",
  };
}

function defaultsOf(opts: { default_kind?: unknown; default_deal_type?: unknown }): LeadDefaults {
  return {
    kind: opts.default_kind === "owner" || opts.default_kind === "seeker" ? opts.default_kind : "",
    deal_type: opts.default_deal_type === "sale" || opts.default_deal_type === "rent" ? opts.default_deal_type : "",
  };
}

/** לפני "לקלוט?" בשיחה החיה: מה עוד צריך לשאול, וכמה שורות יחכו להשלמה. לא כותב דבר. */
export async function checkLeadImport(
  supabase: SupabaseClient,
  agentId: string,
  jobId: string,
  opts: { default_kind?: unknown; default_deal_type?: unknown; save_as?: unknown },
): Promise<Row> {
  const loaded = await loadJob(supabase, agentId, jobId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { job } = loaded;
  const saved = (job.state || {}) as JobState;
  if (job.status === "running") {
    if (saved.running_at && Date.now() - saved.running_at < RUNNING_LEASE_MS) return { ok: false, error: "הקובץ הזה נקלט עכשיו." };
    return { ok: true, left_out: "הקליטה הקודמת נעצרה באמצע. ממשיכים ממה שנשאר, באותן בחירות." };
  }
  if (job.status !== "pending" || saved.defaults) return { ok: false, error: "הקובץ הזה כבר נקלט. מה שחסר בו משלימים במסך." };
  if (opts.save_as !== "leads" && opts.save_as !== "clients") return { ok: false, error: "לשאול אם אלה לידים או לקוחות, ואז לקרוא שוב עם save_as." };
  const { drafts } = parseLeadRows(job.headers as string[], job.rows as unknown[][], defaultsOf(opts), opts.save_as);
  const real = drafts.filter((d) => !d.blank);
  if (!opts.default_kind && real.some((d) => d.missing.includes("kind"))) {
    return { ok: false, error: "לשאול אם הם מוכרים או מחפשים, ואז לקרוא שוב עם default_kind (מעורב - mixed)." };
  }
  if (!opts.default_deal_type && real.some((d) => d.missing.includes("deal"))) {
    return { ok: false, error: "לשאול אם הם מחפשים לקנות או לשכור, ואז לקרוא שוב עם default_deal_type (מעורב - mixed)." };
  }
  const wait = real.filter((d) => d.missing.length).length;
  return { ok: true, ...(wait ? { left_out: `${wait === 1 ? "שורה אחת" : `${wait} שורות`} עם פרט חסר, להשלמה אחר כך במסך.` } : {}) };
}

/** השורות שמחכות להשלמה, למסך ב-CRM (assets/crm-people-fix.js) */
export async function pendingLeadRows(supabase: SupabaseClient, agentId: string, jobId: string): Promise<Row> {
  const loaded = await loadJob(supabase, agentId, jobId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  return pendingOf(loaded.job);
}

function pendingOf(job: Row): Row {
  const state = (job.state || {}) as JobState;
  const rows = currentDrafts(job).filter((d) => state.results?.[String(d.index)]?.s === "pending");
  return {
    ok: true,
    target: state.target || "leads",
    rows: rows.map((d) => ({
      index: d.index, row: d.rowNumber, missing: d.missing, bad_phone: d.badPhone,
      full_name: d.fields.full_name, phone: d.fields.phone, kind: d.fields.kind, deal_type: d.fields.deal_type,
    })),
  };
}

/** תשובות מהמסך: כמה שורות יחד. שורה שעדיין חסר בה פרט נשארת, עם מה שכבר מולא. */
export async function answerLeadRows(
  supabase: SupabaseClient,
  agent: AgentLite,
  jobId: string,
  answers: (AnswerInput & { index?: unknown; skip?: unknown })[],
): Promise<Row> {
  const loaded = await loadJob(supabase, agent.id, jobId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const { job } = loaded;
  const state = (job.state = job.state || {}) as JobState;
  if (job.status === "running" && state.running_at && Date.now() - state.running_at < RUNNING_LEASE_MS) {
    return { ok: false, error: "הקובץ עוד נקלט. אפשר לנסות שוב בעוד רגע." };
  }
  const results = state.results = state.results || {};
  state.fixes = state.fixes || {};
  const drafts = new Map(currentDrafts(job).map((d) => [String(d.index), d]));
  const ready: LeadDraft[] = [];
  for (const a of answers) {
    const key = String(a.index), d = drafts.get(key);
    if (!d || results[key]?.s !== "pending") continue;
    if (a.skip === true) { results[key] = { s: "skipped", why: "דולגה" }; continue; }
    const { draft } = applyAnswer(d, a, state.target);
    state.fixes[key] = draft.fields;
    if (!draft.missing.length) ready.push(draft);
  }
  const before = counts(state).inserted;
  if (!await insertReady(supabase, agent, job, state, ready)) return { ok: false, error: "לא הצלחתי לשמור. אפשר לנסות שוב." };
  await notifyDone(supabase, agent.id, state);
  await save(supabase, jobId, state, counts(state).pending === 0);
  return { ...pendingOf(job), inserted: counts(state).inserted - before, failed: ready.filter((d) => results[String(d.index)]?.s === "failed").length };
}

/** מכניס שורות שלמות לפי היעד, ורושם את התוצאה ב-state. ‏false = לא נכתב כלום. */
async function insertReady(supabase: SupabaseClient, agent: AgentLite, job: Row, state: JobState, ready: LeadDraft[]): Promise<boolean> {
  if (state.target === "clients") {
    const done = await insertClients(supabase, agent, job, ready);
    if (!done) return false;
    Object.assign(state.results!, done);
    return true;
  }
  // אחת-אחת: קריאה לכל ליד, כדי שכפילות, כשל וליד שנקלט יתועדו כל אחד לעצמו
  let sinceSave = 0;
  for (const d of ready) {
    state.results![String(d.index)] = await insertOne(supabase, agent.id, d);
    if (++sinceSave >= SAVE_EVERY) {
      sinceSave = 0;
      await supabase.from("lead_import_jobs").update({ state }).eq("id", job.id);
    }
  }
  return true;
}

export async function runLeadImport(
  supabase: SupabaseClient,
  agent: AgentLite,
  jobId: string,
  opts: { default_kind?: unknown; default_deal_type?: unknown; save_as?: unknown } = {},
): Promise<Row> {
  const loaded = await loadJob(supabase, agent.id, jobId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const job = loaded.job;
  const state: JobState = (job.state || {}) as JobState;
  state.results = state.results || {};
  state.fixes = state.fixes || {};
  if (!state.defaults) {
    state.defaults = defaultsOf(opts);
    if (opts.save_as === "clients") state.target = "clients";
  }
  if (job.status === "done") {
    return { ...outcome(currentDrafts(job), state), note: "הקובץ הזה כבר נקלט." };
  }
  if (job.status === "running" && state.running_at && Date.now() - state.running_at < RUNNING_LEASE_MS) {
    return { ok: false, error: "הקובץ הזה נקלט עכשיו. אפשר לבדוק בעוד רגע." };
  }
  state.running_at = Date.now();
  await supabase.from("lead_import_jobs").update({ state, status: "running" }).eq("id", jobId);

  const drafts = currentDrafts({ ...job, state });
  const ready: LeadDraft[] = [];
  for (const d of drafts) {
    const key = String(d.index);
    const prev = state.results[key]?.s;
    if (prev === "inserted" || prev === "duplicate" || prev === "skipped") continue;
    if (d.blank) { state.results[key] = { s: "skipped", why: "שורה ריקה" }; continue; }
    if (d.missing.length) { state.results[key] = { s: "pending" }; continue; }
    ready.push(d);
  }
  const wrote = await insertReady(supabase, agent, job, state, ready);

  delete state.running_at;
  if (!wrote) {
    delete state.defaults; // כמו לפני הניסיון, כדי שאפשר יהיה לאשר שוב
    delete state.target;
    state.results = {};
    await save(supabase, jobId, state, false);
    return { ok: false, error: "לא הצלחתי לבדוק מי כבר בקובץ הלקוחות, ולכן לא נקלט כלום. אפשר לנסות שוב." };
  }
  const c = counts(state);
  await notifyDone(supabase, agent.id, state);
  await save(supabase, jobId, state, c.pending === 0);
  return outcome(drafts, state);
}

export async function answerLeadImport(
  supabase: SupabaseClient,
  agent: AgentLite,
  jobId: string,
  input: AnswerInput & { skip?: unknown; skip_all?: unknown },
): Promise<Row> {
  const loaded = await loadJob(supabase, agent.id, jobId);
  if ("error" in loaded) return { ok: false, error: loaded.error };
  const job = loaded.job;
  const state: JobState = (job.state || {}) as JobState;
  state.results = state.results || {};
  state.fixes = state.fixes || {};
  const drafts = currentDrafts(job);
  const pendingNow = () => drafts.filter((d) => state.results![String(d.index)]?.s === "pending");
  const first = pendingNow()[0];
  if (!first) return { ...outcome(drafts, state), note: "אין שורות שמחכות לתשובה." };

  const key = String(first.index);
  if (input.skip_all === true) {
    for (const d of pendingNow()) state.results[String(d.index)] = { s: "skipped", why: "דולגה" };
  } else if (input.skip === true) {
    state.results[key] = { s: "skipped", why: "דולגה" };
  } else {
    const { draft, badPhone } = applyAnswer(first, input);
    state.fixes[key] = draft.fields;
    if (draft.missing.length) {
      drafts[first.index] = draft;
      await save(supabase, jobId, state, false);
      const q = question(draft, pendingNow().length,
        badPhone ? `המספר "${badPhone}" לא נראה כמו טלפון ישראלי. לבקש שוב.` : "");
      return { ...outcome(drafts, state), next: q, guidance: "השורה עדיין חסרה פרט. לשאול שוב על אותה שורה בלבד." };
    }
    state.results[key] = await insertOne(supabase, agent.id, draft);
  }

  const c = counts(state);
  await notifyDone(supabase, agent.id, state);
  await save(supabase, jobId, state, c.pending === 0);
  return outcome(drafts, state);
}
