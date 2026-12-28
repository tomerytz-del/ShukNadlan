import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { authorizeInternalCaller } from "../_shared/cron-auth.ts";
import { itmToWgs84 } from "../_shared/geocode/itm.ts";
import {
  cityVariants, moeCandidates, type MoePlace, moePlaces, type MoeRecord, osmCandidates, pickPois, readTilePois, TILE_Z,
  type TilePoi, tilesAround, RULE_REV,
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
// והוא לא היה חוזר לתור (הנכס כבר "טופל"). הניסיון שנכשל נרשם (property_area_auto_failed),
// והתור חוזר לנכס רק אחרי שלוש שעות: נכס שנכשל תמיד לא חוסם את מי שמאחוריו.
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
const MOE_PAGE = 1500;
/** data.gov.il עונה 403 לקורא שאינו דפדפן בלי User-Agent (street-registry-sync/gov.ts, docs/street-registry.md). */
const GOV_HEADERS = { "User-Agent": "datagov-external-client" };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// ניסיון שני אחד: כישלון נשמר במטמון של הריצה, וכל הנכסים של אותו אריח או אותה עיר
// היו מחכים שלוש שעות בגלל תקלה של רגע.
async function fetchOk(url: string, headers?: Record<string, string>): Promise<Response> {
  try {
    return await fetchOnce(url, headers);
  } catch (_e) {
    return await fetchOnce(url, headers);
  }
}

async function fetchOnce(url: string, headers?: Record<string, string>): Promise<Response> {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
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
  // כל הדפים של העיר: בירושלים יש כ-4,000 מוסדות פעילים, ודף אחד היה מחזיר 1,500 שרירותיים
  // בלי שום סימן - ורשימה שנבחרה מהם מתפרסמת ואינה מחושבת שוב.
  const moeCity = async (city: string): Promise<MoePlace[]> => {
    const base = `${MOE_URL}?resource_id=${MOE_RESOURCE}&limit=${MOE_PAGE}&fields=SHEM_MOSAD,TEUR_TAT_SUG_MISGERET,X,Y&filters=` +
      encodeURIComponent(JSON.stringify({ ISV_SHEM_ISHUV: cityVariants(city), TEUR_STATUS: "פעיל" }));
    const all: MoeRecord[] = [];
    for (let offset = 0; offset < 12_000; offset += MOE_PAGE) {
      const j = await fetchOk(`${base}&offset=${offset}`, GOV_HEADERS).then((r) => r.json());
      if (!j?.success || !Array.isArray(j?.result?.records)) throw new Error("moe");
      all.push(...j.result.records as MoeRecord[]);
      if (j.result.records.length < MOE_PAGE || all.length >= Number(j.result.total ?? 0)) return moePlaces(all, itmToWgs84);
    }
    throw new Error("moe_too_many");
  };
  const moeCache = new Map<string, Promise<MoePlace[]>>();
  const moe = (city: string) => {
    if (!moeCache.has(city)) moeCache.set(city, moeCity(city));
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
      const places = city ? await moe(city) : [];
      const pois = pickPois(osmCandidates(tiles, lat, lng), moeCandidates(places, lat, lng));
      const { data, error } = await sb.rpc("property_area_auto_save", {
        p_property_id: row.property_id, p_pois: pois, p_lat: lat, p_lng: lng, p_rev: RULE_REV,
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
      // רישום הניסיון. אם גם הוא נכשל, הנכס פשוט חוזר בריצה הבאה.
      await sb.rpc("property_area_auto_failed", { p_property_id: row.property_id }).then(() => {}, () => {});
    }
  }
  if (out.failed) console.warn("property-area-auto: failures", JSON.stringify(out));
  return json(out);
});
