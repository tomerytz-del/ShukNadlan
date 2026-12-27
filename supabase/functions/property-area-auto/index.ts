import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { itmToWgs84 } from "../_shared/geocode/itm.ts";
import {
  cityVariants, type MoeRecord, moeCandidates, osmCandidates, pickPois, readTilePois, TILE_Z, type TilePoi,
  tilesAround,
} from "../_shared/area-auto.ts";

// ============================================================================
// הסביבה בתלת-ממד: נקודות עניין אוטומטיות לכל נכס זכאי (docs/area-3d.md)
//
// רץ מ-pg_cron כל עשר דקות, ורק כשיש עבודה (property_area_auto_due). לכל נכס:
// נקודות העניין מהאריחים של OpenFreeMap (OSM) וממאגר מוסדות החינוך של משרד
// החינוך ב-data.gov.il - אותם שני מקורות פתוחים שהעורך בדפדפן מציע מהם -
// והבחירה לפי pickPois (עד עשר, עד 11 דקות הליכה). השמירה ב-
// property_area_auto_save, שבודקת כל נקודה כמו שמירה של סוכן/ת ואינה נוגעת
// ברשימה שסוכן/ת כבר ערך/ה.
//
// **מקור שנפל אינו "אין נקודות".** אריח או מאגר שלא נטענו משאירים את הנכס
// בתור לריצה הבאה. שמירה של רשימה חלקית הייתה מפרסמת נכס בלי בתי הספר שלו,
// והוא לא היה חוזר לתור (הנכס כבר "טופל").
//
// אימות: _shared/cron-auth.ts. verify_jwt = false ב-config.toml.
// ============================================================================

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const TILEJSON = "https://tiles.openfreemap.org/planet";
const MOE_URL = "https://data.gov.il/api/3/action/datastore_search";
const MOE_RESOURCE = "2055063b-93e8-4d6a-b2c5-c253d18c0cf6"; // "מוסדות חינוך", משרד החינוך
/** מעט מעל 11 דקות הליכה (כ-710 מ'), כדי שנקודה על הגבול לא תיחתך בקצה אריח. */
const FETCH_RADIUS_M = 800;
const BATCH = 60;
/** תקרת זמן לריצה: ה-cron מחכה 150 שניות, והריצה הבאה ממשיכה מאיפה שנעצרנו. */
const BUDGET_MS = 110_000;
const FETCH_TIMEOUT_MS = 15_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

async function fetchOk(url: string): Promise<Response> {
  const r = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return r;
}

Deno.serve(async (req) => {
  const auth = authorizeInternalCaller(req);
  if (!auth.ok) return json({ error: auth.error, detail: auth.detail }, auth.status);

  const sb = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  const started = Date.now();
  const { data: due, error: dueErr } = await sb.rpc("property_area_auto_due", { p_limit: BATCH });
  if (dueErr) return json({ error: "db_error", detail: dueErr.message }, 500);
  const rows = (due ?? []) as Array<{ property_id: string; lat: number; lng: number; city: string | null }>;
  if (!rows.length) return json({ ok: true, due: 0 });

  // מטמון לריצה: נכסים באותה שכונה חולקים אריחים, ונכסים באותה עיר את רשומות המשרד.
  // ההבטחה נשמרת (גם כישלון), כדי שמקור שנפל לא ייקרא שוב לכל נכס.
  let tplP: Promise<string> | null = null;
  const tileTemplate = () => tplP ??= fetchOk(TILEJSON).then((r) => r.json()).then((j) => {
    const tpl = j?.tiles?.[0];
    if (typeof tpl !== "string") throw new Error("tilejson");
    return tpl;
  });
  const tileCache = new Map<string, Promise<TilePoi[]>>();
  const tile = (tx: number, ty: number) => {
    const key = `${tx}/${ty}`;
    if (!tileCache.has(key)) {
      tileCache.set(key, tileTemplate().then((tpl) =>
        fetchOk(tpl.replace("{z}", String(TILE_Z)).replace("{x}", String(tx)).replace("{y}", String(ty)))
      ).then((r) => r.arrayBuffer()).then(readTilePois));
    }
    return tileCache.get(key)!;
  };
  const moeCache = new Map<string, Promise<MoeRecord[]>>();
  const moe = (city: string) => {
    if (!moeCache.has(city)) {
      const u = `${MOE_URL}?resource_id=${MOE_RESOURCE}&limit=1500&fields=SHEM_MOSAD,TEUR_TAT_SUG_MISGERET,X,Y&filters=` +
        encodeURIComponent(JSON.stringify({ ISV_SHEM_ISHUV: cityVariants(city), TEUR_STATUS: "פעיל" }));
      moeCache.set(city, fetchOk(u).then((r) => r.json()).then((j) => {
        if (!j?.success || !Array.isArray(j?.result?.records)) throw new Error("moe");
        return j.result.records as MoeRecord[];
      }));
    }
    return moeCache.get(city)!;
  };

  const out = { ok: true, due: rows.length, saved: 0, published: 0, empty: 0, skipped: 0, failed: 0, errors: [] as string[] };
  for (const row of rows) {
    if (Date.now() - started > BUDGET_MS) break;
    try {
      const lat = Number(row.lat), lng = Number(row.lng);
      const tiles = await Promise.all(tilesAround(lat, lng, FETCH_RADIUS_M).map(async ([tx, ty]) => ({
        tx, ty, pois: await tile(tx, ty),
      })));
      const city = String(row.city ?? "").trim();
      const records = city ? await moe(city) : [];
      const pois = pickPois(osmCandidates(tiles, lat, lng), moeCandidates(records, lat, lng, itmToWgs84));
      const { data, error } = await sb.rpc("property_area_auto_save", {
        p_property_id: row.property_id, p_pois: pois, p_lat: lat, p_lng: lng,
      });
      if (error) throw new Error(error.message);
      if (data === "skipped") out.skipped++;
      else {
        out.saved++;
        if (data === "published") out.published++;
        if (!pois.length) out.empty++;
      }
    } catch (e) {
      out.failed++;
      const msg = String((e as Error)?.message ?? e).slice(0, 120);
      if (out.errors.length < 5 && !out.errors.includes(msg)) out.errors.push(msg);
    }
  }
  if (out.failed) console.warn("property-area-auto: failures", JSON.stringify(out));
  return json(out);
});
