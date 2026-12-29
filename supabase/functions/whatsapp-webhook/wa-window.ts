// חלון 24 השעות של וואטסאפ, והמספר של גבריאלה של הסוכנים.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { PUBLIC_PHONE_NUMBER_ID } from "./whatsapp.ts";

/** האם הסוכן/ת כתב/ה לבוט ב-23 השעות האחרונות, כלומר הודעה רגילה (לא תבנית) תגיע. */
export async function insideWindow(sb: SupabaseClient, phone: string): Promise<boolean> {
  const inbound = sb.from("whatsapp_messages").select("id")
    .eq("wa_phone", phone).eq("direction", "in").gte("created_at", new Date(Date.now() - 23 * 3600_000).toISOString());
  // החלון הוא לכל מספר עסקי בנפרד: הודעה למספר הציבורי אינה פותחת את של הסוכנים
  const { data } = await (PUBLIC_PHONE_NUMBER_ID
    ? inbound.or(`phone_number_id.is.null,phone_number_id.neq.${PUBLIC_PHONE_NUMBER_ID}`)
    : inbound).limit(1);
  return !!data?.length;
}

// המספר העסקי של העוזרת של הסוכנים - אותו מספר כמו ASSISTANT_WA_NUMBER ב-crm.js.
// מזהה ציבורי ולא סוד; המשתנה קיים כדי שהחלפת מספר ב-Meta לא תחכה לפריסה של קוד.
export const ASSISTANT_PHONE = (Deno.env.get("WHATSAPP_DISPLAY_NUMBER") || "972532494740").replace(/\D/g, "");
