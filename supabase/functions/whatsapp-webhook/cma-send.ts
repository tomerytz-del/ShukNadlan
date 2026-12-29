// הדוח לוואטסאפ של הסוכן/ת עצמו/ה. רק בתוך חלון 24 השעות: ב-29.12.2026 התבנית נדחתה ב-Meta (131049) דקה אחרי
// שגבריאלה אמרה "שלחתי". מחוץ לחלון עולה למסך כפתור שפותח את הצ'אט איתה עם הודעה מוכנה; ההודעה פותחת את החלון,
// והוובהוק עונה עליה בדוח (cmaRequestId), בלי מודל. docs/gabriela-live-crm-plan.md, "דוח CMA בשיחה"
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { background } from "../_shared/background.ts";
import type { ScreenCard } from "./live-screen.ts";
import { cmaEmpty, cmaPlace } from "./cma-live.ts";
import { cmaRequestText } from "./cma-request.ts";
import { waComposeUrl } from "./csm-links.ts";
import { ASSISTANT_PHONE } from "./wa-window.ts";
import { formatForWhatsapp, sendCtaUrl, senderStamp } from "./whatsapp.ts";

export const CMA_BUTTON_LABEL = "📊 דוח CMA";
export const CMA_BUTTON_BODY = "הדוח המלא - להצגה, להדפסה ולשליחה ללקוח/ה:";
const SITE_BASE_URL = (Deno.env.get("SITE_BASE_URL") || "https://shuknadlan.co.il").replace(/\/$/, "");

export type CmaLinkRow = { id: string; subject: Record<string, unknown> | null; mode: string | null; cov: Record<string, unknown> | null; board: string | null; created_at: string };
// הדוח עצמו הוא כ-13KB, והרשימה צריכה רק על מה הוא
const CMA_LINK_COLS = "id, created_at, subject:report->subject, mode:report->>mode, cov:report->data_coverage, board:report->board_supply->>status";
export const cmaRowEmpty = (r: CmaLinkRow) => cmaEmpty({ data_coverage: r.cov, board_supply: { status: r.board } });
export const cmaRowPlace = (r: CmaLinkRow) => cmaPlace(r.subject, r.mode === "rent");

/** הדוחות של הסוכן/ת שעוד בתוקף, מהחדש לישן. הסינון לפי agent_id הוא ההרשאה: הכול רץ ב-service_role. */
const mine = (sb: SupabaseClient, agentId: string) =>
  sb.from("cma_links").select(CMA_LINK_COLS).eq("agent_id", agentId).gt("expires_at", new Date().toISOString());

export async function cmaRows(sb: SupabaseClient, agentId: string, limit: number, sinceMs = 0): Promise<CmaLinkRow[]> {
  const { data, error } = await mine(sb, agentId).gte("created_at", new Date(sinceMs).toISOString())
    .order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error("cma links: " + error.message);
  return (data || []) as unknown as CmaLinkRow[];
}

/** דוח אחד, לפי המזהה או תחילתו (ההודעה המוכנה נושאת שמונה תווים). */
export async function cmaRow(sb: SupabaseClient, agentId: string, id: string): Promise<CmaLinkRow | null> {
  if (!/^[0-9a-f]{8,32}$/.test(id)) return null;
  const { data, error } = await mine(sb, agentId).like("id", `${id}%`).limit(1).maybeSingle();
  if (error) throw new Error("cma link: " + error.message);
  return data as unknown as CmaLinkRow | null;
}

export const cmaTapCard = (row: CmaLinkRow): ScreenCard => ({
  title: `${cmaRowPlace(row)} · לקבל את הדוח בוואטסאפ`,
  label: "לוואטסאפ",
  url: waComposeUrl(ASSISTANT_PHONE, cmaRequestText(cmaRowPlace(row), row.id)),
});

/** ‏true: וואטסאפ קיבל את ההודעה. */
export async function sendCmaReport(sb: SupabaseClient, agentId: string, phone: string, row: CmaLinkRow): Promise<boolean> {
  const body = `📊 דוח CMA: ${cmaRowPlace(row)}\n${CMA_BUTTON_BODY}`;
  let waId: string | null = null, failed: string | null = null;
  try {
    waId = await sendCtaUrl(phone, body, CMA_BUTTON_LABEL, `${SITE_BASE_URL}/cma?k=${row.id}`);
  } catch (err) {
    failed = String((err as Error)?.message || err).slice(0, 500);
    console.error("cma to whatsapp failed", failed);
  }
  const log = sb.from("whatsapp_messages").insert({
    ...senderStamp(), wa_message_id: waId, direction: "out", wa_phone: phone, agent_id: agentId,
    msg_type: "interactive", body: formatForWhatsapp(body), status: waId ? "sent" : null, error: failed,
  });
  void background(Promise.resolve(log).then(({ error }) => { if (error) console.error("cma to whatsapp log failed", error.message); }));
  return !!waId;
}
