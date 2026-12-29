// הדוח לוואטסאפ של הסוכן/ת עצמו/ה. רק בתוך חלון 24 השעות: ב-29.12.2026 התבנית נדחתה ב-Meta (131049) דקה אחרי
// שגבריאלה אמרה "שלחתי". מחוץ לחלון עולה למסך כפתור שפותח את הצ'אט איתה עם הודעה מוכנה; ההודעה פותחת את החלון,
// והוובהוק עונה עליה בדוח (cmaRequestId), בלי מודל. docs/gabriela-live-crm-plan.md, "דוח CMA בשיחה"
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { background } from "../_shared/background.ts";
import type { ScreenCard } from "./live-screen.ts";
import { cmaPlace } from "./cma-live.ts";
import { cmaRequestText } from "./cma-request.ts";
import { formatForWhatsapp, sendCtaUrl, senderStamp } from "./whatsapp.ts";

export const CMA_BUTTON_LABEL = "📊 דוח CMA";
export const CMA_BUTTON_BODY = "הדוח המלא - להצגה, להדפסה ולשליחה ללקוח/ה:";
const SITE_BASE_URL = (Deno.env.get("SITE_BASE_URL") || "https://shuknadlan.co.il").replace(/\/$/, "");
const ASSISTANT = (Deno.env.get("WHATSAPP_DISPLAY_NUMBER") || "972532494740").replace(/\D/g, "");

export type CmaLinkRow = { id: string; subject: Record<string, unknown> | null; mode: string | null; cov: string | null; created_at: string };
// הדוח עצמו הוא כ-13KB, והרשימה צריכה רק על מה הוא
export const CMA_LINK_COLS = "id, created_at, subject:report->subject, mode:report->>mode, cov:report->data_coverage->>status";
export const cmaRowPlace = (r: CmaLinkRow) => cmaPlace(r.subject, r.mode === "rent");

/** הדוחות של הסוכן/ת שעוד בתוקף, מהחדש לישן. הסינון לפי agent_id הוא ההרשאה: הכול רץ ב-service_role. */
export async function cmaRows(sb: SupabaseClient, agentId: string, limit: number): Promise<CmaLinkRow[]> {
  const { data, error } = await sb.from("cma_links").select(CMA_LINK_COLS)
    .eq("agent_id", agentId).gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error("cma links: " + error.message);
  return (data || []) as unknown as CmaLinkRow[];
}

/** הסוכן/ת כתב/ה לגבריאלה ביממה האחרונה (שעה של מרווח), ולכן הודעה רגילה תגיע. */
export async function insideWindow(sb: SupabaseClient, phone: string): Promise<boolean> {
  const { data } = await sb.from("whatsapp_messages").select("id")
    .eq("wa_phone", phone).eq("direction", "in").gte("created_at", new Date(Date.now() - 23 * 3600_000).toISOString()).limit(1);
  return !!data?.length;
}

export const cmaTapCard = (row: CmaLinkRow): ScreenCard => ({
  title: `${cmaRowPlace(row)} · לקבל את הדוח בוואטסאפ`,
  label: "לוואטסאפ",
  url: `https://wa.me/${ASSISTANT}?text=${encodeURIComponent(cmaRequestText(cmaRowPlace(row), row.id))}`,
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
