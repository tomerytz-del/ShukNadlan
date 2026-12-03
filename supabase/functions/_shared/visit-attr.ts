// First-touch visit attribution copied onto a lead or signup row.
// The browser sends visit_attr (utm slugs only). This module keeps the
// five columns and drops everything else, so a crafted body cannot set
// agent_id, status, phone, or any other column through this object.
//
// A missing column (site deployed before the migration) must not fail
// the insert. The caller retries the same row without the columns.

const SLUG = /^[a-z0-9][a-z0-9_-]{0,39}$/;

const KEYS = [
  "attr_source",
  "attr_medium",
  "attr_campaign",
  "attr_content",
  "attr_code",
] as const;

export type VisitAttrKey = (typeof KEYS)[number];
export type VisitAttr = Partial<Record<VisitAttrKey, string>>;

export function visitAttrFrom(body: unknown): VisitAttr {
  const raw = body && typeof body === "object"
    ? (body as { visit_attr?: unknown }).visit_attr
    : null;
  if (!raw || typeof raw !== "object") return {};
  const src = raw as Record<string, unknown>;
  const out: VisitAttr = {};
  for (const key of KEYS) {
    const value = src[key];
    if (typeof value !== "string") continue;
    const slug = value.trim().toLowerCase();
    if (SLUG.test(slug)) out[key] = slug;
  }
  return out;
}

export function isMissingAttrColumn(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "PGRST204" || error.code === "42703") return true;
  const message = String(error.message || "");
  return message.includes("attr_") &&
    (message.includes("column") || message.includes("schema cache"));
}

type WriteResult = { data: any; error: any };

/** Insert row plus validated visit_attr. On a missing column, insert row alone. */
export async function writeVisitInsert(
  run: (row: Record<string, unknown>) => PromiseLike<WriteResult>,
  row: object,
  body: unknown,
): Promise<WriteResult> {
  const attr = visitAttrFrom(body);
  const plain = row as Record<string, unknown>;
  const res = await run({ ...plain, ...attr });
  if (res.error && Object.keys(attr).length > 0 && isMissingAttrColumn(res.error)) {
    return await run(plain);
  }
  return res;
}

/** Stamp attribution after a row exists. A missing column is ignored. */
export async function stampVisitAttr(
  update: (attr: VisitAttr) => PromiseLike<{ error: any }>,
  body: unknown,
): Promise<void> {
  const attr = visitAttrFrom(body);
  if (Object.keys(attr).length === 0) return;
  const { error } = await update(attr);
  if (error && !isMissingAttrColumn(error)) {
    console.warn("visit attr stamp failed", error.code || error.message);
  }
}

// ---------------------------------------------------------------------------
// Ad click ids (gclid, gbraid, wbraid, fbclid, _fbp, _fbc) and the browser-made event_id.
// Stored in public.ad_click_ids (service_role only), never on leads or
// agencies: agencies has public read, so a column there would be exposed.
// The same patterns are enforced by CHECK constraints in the table.
// ---------------------------------------------------------------------------

const CLICK_ID = /^[A-Za-z0-9_-]{10,200}$/;
const FBP = /^fb\.[0-2]\.[0-9]{10,13}\.[0-9]{5,20}$/;
const FBC = /^fb\.[0-2]\.[0-9]{10,13}\.[A-Za-z0-9_-]{10,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ClickKind = "lead" | "mortgage_lead" | "saved_search" | "project_lead" | "office_signup";

export type ClickIds = {
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  fbclid?: string;
  fbc?: string;
  fbp?: string;
  event_id?: string;
};

const CLICK_FIELDS: Array<[Exclude<keyof ClickIds, "event_id">, RegExp]> = [
  ["gclid", CLICK_ID],
  ["gbraid", CLICK_ID],
  ["wbraid", CLICK_ID],
  ["fbclid", CLICK_ID],
  ["fbc", FBC],
  ["fbp", FBP],
];

/** Validated click ids from body.click_ids plus body.event_id. Invalid values are dropped. */
export function clickIdsFrom(body: unknown): ClickIds {
  const out: ClickIds = {};
  if (!body || typeof body !== "object" || Array.isArray(body)) return out;
  const b = body as { click_ids?: unknown; event_id?: unknown };
  if (typeof b.event_id === "string" && UUID.test(b.event_id.trim())) {
    out.event_id = b.event_id.trim().toLowerCase();
  }
  const raw = b.click_ids;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  for (const [key, re] of CLICK_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
    const value = src[key];
    if (typeof value === "string" && re.test(value)) out[key] = value;
  }
  return out;
}

/**
 * Upsert the click ids next to a created row. Never throws, never changes the
 * response, never logs the values. A missing table (site deployed before the
 * migration) is a silent no-op. Duplicate (kind,row_id) is ignored.
 */
export async function writeClickIds(
  supabase: { from: (table: string) => any },
  kind: ClickKind,
  rowId: string | null | undefined,
  body: unknown,
): Promise<void> {
  try {
    if (!rowId || !UUID.test(String(rowId))) return;
    const ids = clickIdsFrom(body);
    if (Object.keys(ids).length === 0) return;
    const { error } = await supabase
      .from("ad_click_ids")
      .upsert({ kind, row_id: rowId, ...ids }, { onConflict: "kind,row_id", ignoreDuplicates: true });
    if (error) console.warn("ad click ids write failed", error.code || "error");
  } catch (_e) {
    console.warn("ad click ids write failed");
  }
}
