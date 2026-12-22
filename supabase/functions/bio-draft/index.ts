import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { mfaGate } from "../_shared/mfa-gate.ts";
import { anthropicRow, logAiUsage } from "../_shared/ai-usage.ts";
import { noLongDash } from "../_shared/marketing-copy.ts";
import { serviceMarketLabels } from "../_shared/service-markets.ts";

// ============================================================================
// "המשפט עליך" בניסוח של גבריאלה (שלב 3 של docs/onboarding-redesign.md)
//
// טיוטה בלבד: הפונקציה **אינה שומרת** כלום. היא מחזירה משפט אחד או שניים,
// ה-CRM מכניס אותם לשדה התיאור, והסוכן/ת עורך/ת ושומר/ת כרגיל. המשפט נכתב
// רק מהנתונים של הסוכן/ת עצמו/ה (ותק, התמחות, אזורים, הנכסים הפעילים) - בלי
// מה שלא נמסר, כי זה הטקסט שגוגל ומנועי AI קוראים על האדם.
//
// תקרה: DAILY_LIMIT ניסוחים ביום לסוכן/ת, נספרים מ-ai_usage_log (‏bio_draft).
// docs/agent-onboarding.md, "המשפט עליך בניסוח של גבריאלה".
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const ANTHROPIC_KEY = Deno.env.get("ANTHROPIC_API_KEY") || "";
const MODEL = Deno.env.get("BIO_DRAFT_MODEL") || Deno.env.get("CLAUDE_MODEL") || "claude-sonnet-5-5";
const DAILY_LIMIT = 6;
const MAX_CHARS = 300;

function corsHeaders() {
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: corsHeaders() });
}

const SYSTEM_PROMPT = `את/ה גבריאלה, העוזרת של יועצי הנדל״ן באתר שוק נדל״ן. כתבי משפט פתיחה לדף האישי של יועץ/ת נדל״ן, בגוף ראשון ("אני ..."), שהוא/היא יאשר/תאשר ויפרסם/תפרסם.

כללים:
- רק מתוך הנתונים שנמסרו. לא להמציא ותק, הסמכות, פרסים, מספר עסקאות, שפות, לקוחות מרוצים או אזורים שאינם בנתונים. נתון שחסר - פשוט לא מזכירים.
- משפט אחד, לכל היותר שניים, עד ${MAX_CHARS} תווים.
- עברית פשוטה וחמה, בלי סימני קריאה, בלי סופרלטיבים ובלי הבטחות ("הכי טוב", "מבטיח", "תוצאות מובטחות").
- "יועץ/ת נדל״ן" ולא "מתווך/ת". בלי שם המשרד ובלי השם של היועץ/ת (הם מופיעים מעל המשפט בדף).
- בלשון זכר או נקבה לפי השדה "לשון" בנתונים. כשהלשון לא ידועה - ניסוח שאינו תלוי מגדר, בלי לוכסנים ("אני מלווה", "התחום שלי", ולא "אני עובד/ת").
- מקף רגיל (-) בלבד, לעולם לא מקף ארוך.
- אם יש נכסים פעילים, אפשר לציין סוג עסקאות או ערים בכלליות ("מכירה והשכרה בעפולה ובעמק"), בלי מספרים ובלי מחירים.
- החזירי את המשפט בלבד, בלי מרכאות ובלי הקדמה.`;

const DEAL_LABELS: Record<string, string> = { sale: "מכירה", rent: "השכרה" };

// deno-lint-ignore no-explicit-any
function factsText(m: any, officeMarkets: unknown, props: any[]): string {
  const lines: string[] = [];
  lines.push(`לשון: ${m.gender === "female" ? "נקבה" : m.gender === "male" ? "זכר" : "לא ידועה"}`);
  if (m.years_experience != null) lines.push(`שנות ותק בנדל״ן: ${m.years_experience}`);
  const specs = (Array.isArray(m.specialties) ? m.specialties : []).filter(Boolean);
  if (specs.length) lines.push(`התמחות: ${specs.join(", ")}`);
  const cred = String(m.credentials || "").trim();
  if (cred) lines.push(`הסמכות (כפי שהיועץ/ת כתב/ה): ${cred.slice(0, 200)}`);
  // האזורים בפועל: של הסוכן/ת ועוד של המשרד - כמו בדף הציבורי (pgProfileDraft)
  const own = Array.isArray(m.service_markets) ? m.service_markets : [];
  const markets = serviceMarketLabels(own.concat(Array.isArray(officeMarkets) ? officeMarkets : []));
  if (markets.length) lines.push(`אזורי פעילות: ${markets.join(", ")}`);

  if (props.length) {
    const deals = [...new Set(props.map((p) => p.category === "commercial" ? "נכסים מסחריים" : DEAL_LABELS[p.deal_type]).filter(Boolean))];
    const cityCount = new Map<string, number>();
    for (const p of props) {
      const c = String(p.city || "").trim();
      if (c) cityCount.set(c, (cityCount.get(c) || 0) + 1);
    }
    const cities = [...cityCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c);
    const types = [...new Set(props.map((p) => String(p.property_type || "").trim()).filter(Boolean))].slice(0, 4);
    lines.push(`נכסים פעילים: ${deals.join(", ") || "יש"}${cities.length ? ` - בעיקר ב${cities.join(", ")}` : ""}`);
    if (types.length) lines.push(`סוגי נכסים: ${types.join(", ")}`);
  } else {
    lines.push("נכסים פעילים: אין עדיין (לא לכתוב על זה)");
  }
  return lines.join("\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders() });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!ANTHROPIC_KEY) return json({ error: "ai_not_configured" }, 503);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "missing_authorization" }, 401);
  const authedClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await authedClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "unauthorized" }, 401);
  const mfa = await mfaGate(authHeader);
  if (mfa) return json({ error: mfa.error }, mfa.status);

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  try {
    const { data: me, error: meErr } = await supabase
      .from("agency_members")
      .select("id, agency_id, gender, years_experience, specialties, credentials, service_markets, released_at")
      .eq("user_id", userData.user.id).maybeSingle();
    if (meErr) return json({ error: "db_error", detail: meErr.message }, 500);
    if (!me || me.released_at) return json({ error: "agent_not_found" }, 404);

    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const [{ count, error: cntErr }, { data: agency }, { data: props }] = await Promise.all([
      supabase.from("ai_usage_log").select("id", { count: "exact", head: true })
        .eq("feature", "bio_draft").eq("agent_id", me.id).gte("created_at", since),
      supabase.from("agencies").select("service_markets").eq("id", me.agency_id).maybeSingle(),
      supabase.from("properties").select("city, deal_type, category, property_type")
        .eq("agent_id", me.id).eq("status", "active").limit(200),
    ]);
    if (cntErr) return json({ error: "db_error", detail: cntErr.message }, 500);
    if ((count ?? 0) >= DAILY_LIMIT) return json({ error: "daily_limit", limit: DAILY_LIMIT }, 429);

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 600,   // עד 300 תווים; מקום לחריגה קטנה, לא לחיבור
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: `הנתונים:\n${factsText(me, agency?.service_markets, props || [])}` }],
      }),
    });
    if (!res.ok) {
      console.error("bio-draft: anthropic", res.status, (await res.text()).slice(0, 300));
      return json({ error: "ai_failed" }, 502);
    }
    const data = await res.json();
    logAiUsage(anthropicRow("bio_draft", data?.model || MODEL, data?.usage, { agency_id: me.agency_id, agent_id: me.id }));
    const text = noLongDash(
      // deno-lint-ignore no-explicit-any
      (data?.content ?? []).filter((b: any) => b?.type === "text").map((b: any) => b.text).join(""),
    ).replace(/^["'״“”\s]+|["'״“”\s]+$/g, "").replace(/\s+/g, " ").trim();
    if (!text) return json({ error: "ai_failed" }, 502);
    return json({ draft: text.slice(0, 600) });   // 600 = ה-maxlength של #pfBio
  } catch (err) {
    console.error("bio-draft:", err);
    return json({ error: "unhandled" }, 500);
  }
});
