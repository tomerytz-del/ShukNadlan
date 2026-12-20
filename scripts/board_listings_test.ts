// מודעות יד2/מדלן בחיפוש של גבריאלה. בלי מסד ובלי וואטסאפ.
//   node --experimental-strip-types scripts/board_listings_test.ts

import { readFileSync } from "node:fs";
import {
  BOARD_CAP,
  BOARD_COLUMNS,
  BOARD_HEADING,
  BOARD_PRIVATE_NOTE,
  boardButtonLabel,
  BOARD_FEATURE_LINE,
  BOARD_NONE_LINE,
  boardCriteria,
  boardInteractiveForReply,
  boardSearchStatus,
  boardStatusFields,
  boardLine,
  boardPresentationLog,
  boardQueryOps,
  boardToolFields,
  replyPresentsBoard,
  boardUrlFromRowId,
  fetchBoardListings,
  presentBoardListings,
  boardAreaNote,
  boardRankNote,
  rankedBoardRows,
  recordBoardPresentation,
  safeListingUrl,
  boardUnverified,
  boardVerifyFields,
  boardCityStockCriteria,
  dropPctOf,
  BOARD_REMOVED_HEADING,
  boardInteractiveMessage,
  removedAgoText,
  removedDaysOf,
  removedSearchFilters,
  liveSearchFilters,
  fetchLiveBoardSearch,
  boardCommercialAsked,
  boardWidenOptions,
  boardWidenCounts,
  boardWidenFields,
  boardWidenFromCore,
  fetchRemovedBoardListings,
  fetchPriceDropIds,
  hoodText,
  shouldAttachBoardListings,
  type BoardListingRow,
} from "../supabase/functions/whatsapp-webhook/board-listings.ts";

let failed = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
}

const taanachIds = [
  "11111111-1111-4111-8111-111111111101",
  "11111111-1111-4111-8111-111111111102",
  "11111111-1111-4111-8111-111111111103",
  "11111111-1111-4111-8111-111111111104",
  "11111111-1111-4111-8111-111111111105",
  "11111111-1111-4111-8111-111111111106",
  "11111111-1111-4111-8111-111111111107",
  "11111111-1111-4111-8111-111111111108",
  "11111111-1111-4111-8111-111111111109",
  "11111111-1111-4111-8111-11111111110a",
  "11111111-1111-4111-8111-11111111110b",
  "11111111-1111-4111-8111-11111111110c",
];
const officeIds = ["22222222-2222-4222-8222-222222222201"];

const group = boardCriteria({
  askedCity: true,
  cityIds: taanachIds,
  cityNames: ["חבל תענך", "אביטל"],
  fallbackCityIds: officeIds,
  dealType: "sale",
  propertyTypes: ["דירה"],
  minPrice: 800000,
  maxPrice: 1500000,
  minRooms: 4,
  maxRooms: 4.5,
});
const ops = boardQueryOps(group);
const inn = ops?.find((op) => op.op === "in" && op.column === "city_id");
check("חבל תענך הוא city_id.in עם 12 מזהים",
  !!inn && inn.op === "in" && inn.value.length === 12 && taanachIds.every((id) => inn.value.includes(id)));
check("עיר שנשאלה לא נופלת לשוק המשרד",
  !!inn && inn.op === "in" && !inn.value.some((id) => officeIds.includes(id)));
check("רק מודעות באוויר", ops?.some((op) => op.op === "is" && op.column === "removed_at" && op.value === null) === true);
check("עסקה חדרים ומחיר",
  ops?.some((op) => op.op === "eq" && op.column === "deal_type" && op.value === "sale") === true &&
  ops?.some((op) => op.op === "gte" && op.column === "rooms" && op.value === 4) === true &&
  ops?.some((op) => op.op === "lte" && op.column === "rooms" && op.value === 4.5) === true &&
  ops?.some((op) => op.op === "gte" && op.column === "price" && op.value === 800000) === true &&
  ops?.some((op) => op.op === "lte" && op.column === "price" && op.value === 1500000) === true);
const typeOr = ops?.find((op) => op.op === "or");
check("דירה מסננת סוג", !!typeOr && typeOr.op === "or" && typeOr.value.includes("property_type.ilike") && typeOr.value.includes("דירה"));
check("תקרה 5 לפי עדכון אחרון",
  ops?.some((op) => op.op === "limit" && op.value === BOARD_CAP) === true &&
  ops?.some((op) => op.op === "order" && op.column === "last_seen_at" && op.ascending === false) === true);
const sourceIn = ops?.find((op) => op.op === "in" && op.column === "source");
check("ברירת המחדל היא יד2 ומדלן, בלי פייסבוק",
  !!sourceIn && sourceIn.op === "in" && sourceIn.value.join() === "yad2,madlan");
const fbOps = boardQueryOps(group, ["facebook"]);
const fbSource = fbOps?.find((op) => op.op === "in" && op.column === "source");
check("פייסבוק נשאל לחוד ולא במקום הלוחות",
  !!fbSource && fbSource.op === "in" && fbSource.value.join() === "facebook");
check("השאילתה לא קוראת טלפון או שם",
  !BOARD_COLUMNS.includes("phone") && !BOARD_COLUMNS.includes("name") && !BOARD_COLUMNS.includes("address"));

const fallback = boardQueryOps(boardCriteria({
  askedCity: false,
  cityIds: taanachIds,
  fallbackCityIds: officeIds,
}));
const fallbackIn = fallback?.find((op) => op.op === "in");
check("בלי עיר מחפשים בשוק המשרד",
  !!fallbackIn && fallbackIn.op === "in" && fallbackIn.column === "city_id" && fallbackIn.value.join() === officeIds.join());

const named = boardQueryOps(boardCriteria({
  askedCity: true,
  cityIds: [],
  cityNames: ["עפולה"],
  fallbackCityIds: officeIds,
}));
const namedIn = named?.find((op) => op.op === "in");
check("עיר בלי מזהה נשארת לפי שם ולא לפי השוק",
  !!namedIn && namedIn.op === "in" && namedIn.column === "city" && namedIn.value.includes("עפולה"));
check("בלי עיר ובלי שוק אין שאילתה", boardQueryOps(boardCriteria({ askedCity: false })) === null);

function row(n: number, extra: Partial<BoardListingRow> = {}): BoardListingRow {
  return {
    source: n % 2 === 0 ? "yad2" : "madlan",
    city: "עפולה",
    deal_type: "sale",
    property_type: "דירה",
    rooms: 4,
    price: 1000000 + n,
    url: `https://www.yad2.co.il/realestate/item/n${n}`,
    ...extra,
  };
}

const shown = presentBoardListings(
  [row(1), row(2, { url: "http://insecure.example/a" }), row(3, { source: "facebook" }), ...[4, 5, 6, 7, 8].map(row)],
  12,
  { buttons: true },
);
check("מוצגות 5 מהלוחות ועוד פוסט פייסבוק", shown?.shown === 6 && shown.more === 6 && shown.total === 12);
check("כמה מודעות הן הודעת רשימה אחת, בלי כתובת",
  shown?.message?.kind === "list" &&
  shown.message.rows.length === 6 &&
  !shown.message.body.includes("http") &&
  shown.message.rows.every((item) => item.id.startsWith("bu:https://") && !item.title.includes("http") && !(item.description || "").includes("http")) &&
  shown.message.button.length <= 20 &&
  shown.message.rows.every((item) => item.title.length <= 24 && (item.description || "").length <= 72));
check("המודל לא רואה כתובת כשיש כפתורים",
  shown?.listings.every((item) => !("url" in item) && !("id" in item) && !("phone" in item) && !JSON.stringify(item).includes("http")) === true);
check("הכותרת והאיסור על טלפון ב-note",
  !!shown && shown.note.includes(BOARD_HEADING) && shown.note.includes("אין טלפון") && shown.note.includes("אין שכונה"));
const fields = boardToolFields(shown);
check("השדה נפרד מהנכסים של הסוכן/ת",
  fields.board_heading === BOARD_HEADING && !("properties" in fields) && !("matches" in fields) && !("board_buttons_sent" in fields));
const opened = shown?.message?.kind === "list" ? boardUrlFromRowId(shown.message.rows[0].id) : null;
check("לחיצה על שורה פותחת רק כתובת לוח",
  !!opened && opened.startsWith("https://") && boardUrlFromRowId("bu:https://evil.example/a") === null);
const sent = boardInteractiveForReply(`מצאתי אצלך שתיים.\n${BOARD_HEADING}`, shown?.lines || [], shown?.message || null);
check("הודעה אחת רק אם התשובה מציגה את הלוחות",
  sent === shown?.message &&
  boardInteractiveForReply("יש שתי דירות שלך.", shown?.lines || [], shown?.message || null) === null &&
  boardInteractiveForReply("אין מודעות מהלוחות.", shown?.lines || [], shown?.message || null) === null);
const one = presentBoardListings([row(2)], 1, { buttons: true });
check("מודעה אחת היא כפתור קישור אחד",
  one?.message?.kind === "cta" && one.message.label === "פתיחה ביד2" && !one.message.body.includes("http"));
const onlyFb = presentBoardListings([
  row(1, {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
    source: "facebook",
    url: "https://www.facebook.com/groups/99/posts/123456789012345/",
  }),
], 1, { buttons: true });
check("פוסט פייסבוק מוצג עם כפתור, בלי כתובת בטקסט",
  onlyFb?.shown === 1 &&
  onlyFb.heading === "מודעות מקבוצות פייסבוק" &&
  onlyFb.lines[0].startsWith("פייסבוק") &&
  onlyFb.message?.kind === "cta" &&
  onlyFb.message.label === "לפוסט" &&
  !onlyFb.message.body.includes("http") &&
  onlyFb.logged[0]?.source === "facebook");
check("מודעות יד2/מדלן: ההנחיה אומרת שהן פרטיות (ללא תיווך) ושלא אומרים 'אין דרך לסנן'",
  !!shown && shown.note.includes(BOARD_PRIVATE_NOTE) && BOARD_PRIVATE_NOTE.includes("ללא תיווך") &&
  BOARD_PRIVATE_NOTE.includes("בלי תיווך") && BOARD_PRIVATE_NOTE.includes("אל תאמרי שאין דרך לסנן"));
check("פוסט פייסבוק לבד אינו מוצג כמודעה פרטית מהלוחות", !!onlyFb && !onlyFb.note.includes(BOARD_PRIVATE_NOTE));
check("חיפוש עם ממ״ד לא מצרף לוחות", shouldAttachBoardListings({ features: ["mamad"] }) === false);
check("חיפוש עם מעלית או חניה לא מצרף",
  shouldAttachBoardListings({ features: ["elevator"] }) === false &&
  shouldAttachBoardListings({ features: ["parking"] }) === false);
check("חיפוש בלי מאפיין מצרף", shouldAttachBoardListings({ features: [] }) === true);
check("דרישת חובה של לקוח/ה אינה חוסמת את הלוחות",
  shouldAttachBoardListings({ features: [] }) === true && shouldAttachBoardListings({ features: ["mamad"] }) === false);
const verify = boardVerifyFields(["ממ״ד", "מעלית"]);
check("הערת וידוא במודעה", String(verify.board_verify_say) === "בחלק מהמודעות ביד 2 ובמדלן לא צוין: ממ״ד, מעלית. יש לוודא במודעה." &&
  String(verify.board_verify_note).includes("features_unverified"));
check("בלי דרישות אין הערה", Object.keys(boardVerifyFields([])).length === 0);
// שכונה (3.12.2026): הסינון בשאילתה, לפי מזהה מפוענח או לפי הטקסט שבמודעה.
const HOOD_ID = "aaaaaaaa-0000-4000-8000-000000000001";
check("שם שכונה בלי 'שכונת' ובלי תווים שוברי or", hoodText("שכונת גבעת המורה") === "גבעת*המורה" && hoodText("סי, 1)(") === "סי*1" && hoodText("א") === null);
const hoodCrit = boardCriteria({
  askedCity: true, cityNames: ["עפולה"], dealType: "sale",
  neighborhoodIds: [HOOD_ID, "לא-uuid"], neighborhoodText: "שכונת גבעת המורה",
});
const hoodOps = boardQueryOps(hoodCrit, ["yad2", "madlan", "facebook"]) || [];
const hoodOr = hoodOps.find((o) => o.op === "or" && String(o.value).includes("neighborhood"));
check("שכונה: מזהה תקין בלבד, והטקסט כ-ilike, באותה פסקת or",
  !!hoodOr && hoodOr.value === `neighborhood_id.in.(${HOOD_ID}),neighborhood.ilike.*גבעת*המורה*`, hoodOr);
const plainOps = boardQueryOps(boardCriteria({ askedCity: true, cityNames: ["עפולה"], dealType: "sale" }), ["yad2"]) || [];
check("בלי שכונה אין תנאי שכונה", !plainOps.some((o) => o.op === "or" && String(o.value).includes("neighborhood")));
check("ספירת המלאי לעיר אינה מסוננת לפי שכונה",
  !(boardQueryOps(boardCityStockCriteria(hoodCrit), ["yad2"]) || []).some((o) => o.op === "or"));

const noneFields = boardStatusFields(boardSearchStatus({ filtered: 0, cityStock: 12 }));
check("אפס בעיר עם מלאי הוא none והשורה המדויקת",
  noneFields.board_status === "none" && noneFields.board_say === BOARD_NONE_LINE &&
  !("message" in noneFields));
check("עיר בלי מלאי אינה none",
  boardSearchStatus({ filtered: 0, cityStock: 0 }) === "unavailable" &&
  boardSearchStatus({ filtered: 0, cityStock: null }) === "unavailable" &&
  !("board_say" in boardStatusFields("unavailable")));
check("כשל חיפוש אינו none", boardSearchStatus({ filtered: null, cityStock: 4 }) === "unavailable");
check("יש התאמה", boardSearchStatus({ filtered: 2, cityStock: 0 }) === "matches");
const featureFields = boardStatusFields("skipped_feature");
check("מאפיין חובה אומר שלא נבדק, לא שאין",
  featureFields.board_status === "skipped_feature" &&
  featureFields.board_say === BOARD_FEATURE_LINE &&
  !String(featureFields.board_say).includes("אין כרגע מודעות"));
check("שורת אין בלוחות אינה הודעת וואטסאפ", replyPresentsBoard(BOARD_NONE_LINE, []) === false);

const agentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const idYad = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const idMad = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const loggedShown = presentBoardListings(
  [row(2, { id: idYad }), row(1, { id: idMad })],
  2,
  { buttons: true },
);
const logRow = boardPresentationLog({
  agentId,
  tool: "search_properties",
  reply: `שתיים שלך, ואחר כך ${BOARD_HEADING}`,
  lines: loggedShown?.lines || [],
  message: loggedShown?.message || null,
  logged: loggedShown?.logged || [],
});
check("יומן להצגת חיפוש",
  logRow?.tool === "search_properties" &&
  logRow.agent_id === agentId &&
  logRow.listing_ids.join() === `${idYad},${idMad}` &&
  logRow.sources.join() === "yad2,madlan" &&
  !JSON.stringify(logRow).includes("http"));
check("בלי הצגה אין שורת יומן",
  boardPresentationLog({
    agentId,
    tool: "search_properties",
    reply: "יש שתי דירות שלך.",
    lines: loggedShown?.lines || [],
    message: loggedShown?.message || null,
    logged: loggedShown?.logged || [],
  }) === null);
check("התאמה נרשמת בשם הכלי",
  boardPresentationLog({
    agentId,
    tool: "client_matches",
    reply: BOARD_HEADING,
    lines: loggedShown?.lines || [],
    message: loggedShown?.message || null,
    logged: loggedShown?.logged || [],
  })?.tool === "client_matches");
let inserted: { table?: string; row?: unknown } | null = null;
await recordBoardPresentation({
  from(table: string) {
    return {
      insert: async (row: unknown) => {
        inserted = { table, row };
        return { error: null };
      },
    };
  },
}, logRow);
check("שורה אחת לטבלת ההצגות",
  inserted?.table === "board_listing_presentations" && inserted.row === logRow);
let threw = false;
try {
  await recordBoardPresentation({
    from() {
      return { insert: async () => { throw new Error("relation missing"); } };
    },
  }, logRow);
} catch {
  threw = true;
}
check("כשל יומן לא שובר את התשובה", threw === false);

const mailed = presentBoardListings([row(1, { deal_type: "rent", price: 4500, rooms: 3 })], 1, { buttons: false });
check("בלי כפתורים ה-url נשאר לתוצאה",
  mailed?.listings.length === 1 && mailed.listings[0].url === "https://www.yad2.co.il/realestate/item/n1" && mailed.message === null);
check("שכירות לא נראית כמחיר קנייה",
  String(mailed?.listings[0].line || "").includes("לחודש") && String(mailed?.listings[0].line || "").includes("להשכרה"));
check("כתובת לא תקינה לא מוצגת",
  presentBoardListings([row(1, { url: "notaurl" })], 1, { buttons: true }) === null);
const featLine = boardLine(row(2, { features_matched: ["ממ״ד", "מעלית"], features_unverified: ["מרפסת"] })) || "";
check("מה שהמודעה ציינה ומה שיש לוודא נאמרים בשורה, ומודעה בלי מאפיינים נשארת כמו שהיא",
  featLine.includes("צוין במודעה: ממ״ד, מעלית") && featLine.includes("לוודא במודעה: מרפסת") &&
  boardLine(row(2))?.includes("צוין במודעה") === false && boardLine(row(2))?.includes("לוודא") === false);
const featRows = [
  row(1, { features_matched: ["ממ״ד"], features_unverified: [] }),
  row(2, { features_matched: [], features_unverified: ["מעלית", "ממ״ד"] }),
  row(3, { url: "http://not-a-board.example/x", features_unverified: ["חניה"] }),
];
const featShown = presentBoardListings(featRows, 3, { buttons: true, ranked: true });
check("לוודא רק מה שמודעה שהוצגה לא ציינה, ושורה שנפלה אינה נספרת",
  boardUnverified(featShown).join(",") === "מעלית,ממ״ד" && boardUnverified(null).length === 0);
check("תיאור שורת הרשימה בלי זנב המאפיינים, והשורה בטקסט איתו",
  boardLine(row(2, { features_unverified: ["מעלית"] }), { features: false })?.includes("לוודא") === false &&
  JSON.stringify(featShown?.message || {}).includes("לוודא במודעה") === false &&
  featShown?.lines.some((l) => l.includes("לוודא במודעה: מעלית, ממ״ד")) === true);
check("השורה בלי כתובת אתר", boardLine(row(2))?.includes("http") === false && boardLine(row(2))?.startsWith("יד2") === true);
check("תוויות", boardButtonLabel("yad2") === "פתיחה ביד2" && boardButtonLabel("madlan") === "פתיחה במדלן" && safeListingUrl("http://x") === null);
check("ללא תיווך מופיע בשורת פייסבוק",
  boardLine(row(1, { source: "facebook", url: "https://www.facebook.com/groups/9/posts/123456789012345/", no_broker: "post" }))
    ?.includes("ללא תיווך") === true
  && boardLine(row(2))?.includes("ללא תיווך") === false);

type Rec = { op: string; column?: string; value?: unknown };
class FakeDb {
  table = "";
  ops: Rec[] = [];
  result: { data: BoardListingRow[] | null; error: { message?: string } | null; count: number | null } = {
    data: [], error: null, count: 0,
  };
  from(table: string) {
    this.table = table;
    return this;
  }
  select() { return this; }
  is(column: string, value: null) { this.ops.push({ op: "is", column, value }); return this; }
  eq(column: string, value: string) { this.ops.push({ op: "eq", column, value }); return this; }
  gte(column: string, value: number) { this.ops.push({ op: "gte", column, value }); return this; }
  lte(column: string, value: number) { this.ops.push({ op: "lte", column, value }); return this; }
  in(column: string, value: string[]) { this.ops.push({ op: "in", column, value }); return this; }
  or(value: string) { this.ops.push({ op: "or", value }); return this; }
  order(column: string) { this.ops.push({ op: "order", column }); return this; }
  limit(value: number) { this.ops.push({ op: "limit", value }); return this; }
  then(resolve: (value: FakeDb["result"]) => void) { resolve(this.result); }
}

const db = new FakeDb();
db.result = { data: [row(1)], error: null, count: 1 };
const got = await fetchBoardListings(db, group);
check("הקריאה היא listing_inventory", db.table === "listing_inventory" && got?.rows.length === 1 && got.total === 1);
check("הפעולות כוללות את 12 הערים",
  db.ops.some((op) => op.op === "in" && Array.isArray(op.value) && op.value.length === 12));

const broken = new FakeDb();
broken.result = { data: null, error: { message: "relation listing_inventory does not exist" }, count: null };
const skipped = await fetchBoardListings(broken, group);
check("שגיאה נבלעת", skipped === null);

const none = new FakeDb();
const noQuery = await fetchBoardListings(none, null);
check("בלי קריטריון אין קריאה", noQuery === null && none.table === "");

const src = readFileSync(new URL("../supabase/functions/whatsapp-webhook/board-listings.ts", import.meta.url), "utf8");
check("אין ליד, התראה או ארנק במסלול",
  !src.includes("scraped_lead") && !src.includes("notifications") && !src.includes("credit_balance") && !src.includes("listing_inventory_sync"));

const agent = readFileSync(new URL("../supabase/functions/whatsapp-webhook/agent.ts", import.meta.url), "utf8");
check("המשרד נשאר מקור agency", agent.includes('p.agency_id === pools.agencyId ? "agency"'));
check("הפרומפט מכיר את שלושת המקורות",
  agent.includes(BOARD_HEADING) && agent.includes("board_listings") && agent.includes("של המשרד"));
const searchFn = agent.slice(agent.indexOf("async function toolSearchProperties"), agent.indexOf("async function logAgentSearchMiss"));
const clientFn = agent.slice(agent.indexOf("async function toolClientMatches"), agent.indexOf("async function clientBoardScope"));
check("חיפוש עם מאפיין חובה לא מצרף לוחות",
  searchFn.includes("features: feats") && searchFn.includes("boardSection"));
// ההתאמות ללקוח/ה עוברות בדירוג של המסד (clientBoardRanked). השער על מאפיין
// חובה יושב שם, לפני הקריאה, וגם בגיבוי הישן.
const rankedFn = agent.slice(agent.indexOf("async function clientBoardRanked"), agent.indexOf("async function toolSearchProperties"));
check("התאמה עם מאפיין חובה מצרפת לוחות, עם הערת וידוא",
  clientFn.includes("clientBoardRanked(ctx") &&
  !rankedFn.includes("shouldAttachBoardListings({ required, waived: waive })") &&
  rankedFn.includes("boardVerifyFields(verify)") && rankedFn.includes(": featureNames(required)") &&
  // מהמודעות שהוצגו בפועל, בשני המסלולים (עם פוסטים ובלי); אחרת כל הדרישות.
  rankedFn.split("board_unverified: boardUnverified(presented)").length === 3 &&
  // לפני המיגרציה אין נתון לשורה: חוזרים לכל הדרישות, לא ל"אין מה לוודא".
  rankedFn.split("perRow ? { board_unverified").length === 3 &&
  rankedFn.includes("features_matched: featureNames(row.features_matched)"));
check("ההתאמות ללקוח/ה מדורגות במסד, עם הוויתור של הסוכן/ת",
  rankedFn.includes('"agent_client_board_matches_for_agent"') && rankedFn.includes("p_waive_features: waive") &&
  rankedFn.includes("p_agent_id: ctx.agent.id"));
check("בלי עיר בכרטיס, בכשל או לפני המיגרציה חוזרים לסינון הקודם",
  rankedFn.includes('r.status === "no_city" || r.status === "unsupported"') && (rankedFn.match(/await legacy\(\)/g) || []).length >= 3);

// שורות מדורגות: הסדר של המסד נשמר, והשדות של המודעה והציון עוברים הלאה.
const rankedResult = {
  status: "ok", total: 268, top_score: 100, top_count: 203,
  items: [
    { id: "00000000-0000-0000-0000-00000000000a", source: "yad2", city: "עפולה", property_type: "דירה",
      rooms: 4, price: 1290000, size_sqm: 105, floor: 0, neighborhood: "גבעת המורה", score: 100,
      price_was: 1350000, url: "https://www.yad2.co.il/realestate/item/a" },
    { id: "00000000-0000-0000-0000-00000000000b", source: "madlan", city: "עפולה", property_type: "דירה",
      rooms: 4, price: 1100000, score: 90, url: "https://www.madlan.co.il/listings/b" },
    null,
  ],
};
const rankedRows = rankedBoardRows(rankedResult, "sale");
check("שורות מדורגות נשארות בסדר של המסד",
  rankedRows.length === 2 && rankedRows[0].price === 1290000 && rankedRows[0].deal_type === "sale");
check("תשובה בלי items היא אפס שורות", rankedBoardRows({ status: "none" }, "sale").length === 0 &&
  rankedBoardRows(null, "sale").length === 0);
const rankedShown = presentBoardListings(rankedRows, 268, { buttons: true, ranked: true });
const firstRanked = (rankedShown?.listings[0] || {}) as Record<string, unknown>;
check("המודעה המדורגת נושאת שטח, קומת קרקע, שכונה, ציון ומחיר קודם",
  firstRanked.size_sqm === 105 && firstRanked.floor === 0 && firstRanked.neighborhood === "גבעת המורה" &&
  firstRanked.score === 100 && firstRanked.price_was === 1350000);
check("השורה מציגה שטח ושכונה",
  String(firstRanked.line).includes("105 מ״ר") && String(firstRanked.line).includes("גבעת המורה"));
check("ההנחיה למדורגות אינה אומרת שאין שכונה",
  !!rankedShown && !rankedShown.note.includes("אין שכונה במודעות") && rankedShown.note.includes("אל תמייני מחדש"));
check("ההנחיה הרגילה לא השתנתה",
  (presentBoardListings([row(1)], 1, { buttons: true })?.note || "").includes("אין שכונה במודעות"));
check("כשהרבה מודעות באותו ציון, נאמר כמה ולפי מה נבחרו",
  (boardRankNote(rankedResult, 2) || "").includes("203") && (boardRankNote(rankedResult, 2) || "").includes("100%"));
check("כשכל מודעות הציון הגבוה מוצגות אין הערה",
  boardRankNote({ top_score: 100, top_count: 2 }, 2) === null && boardRankNote({}, 2) === null);
check("אזור שלא זוהה נאמר, עם השמות, ואינו נאמר כשאין",
  (boardAreaNote({ area_unverified: 3, area_unverified_names: ["דרום עפולה"] }) || "").includes("3 מודעות") &&
  (boardAreaNote({ area_unverified: 3, area_unverified_names: ["דרום עפולה"] }) || "").includes("דרום עפולה") &&
  boardAreaNote({ area_unverified: 0 }) === null && boardAreaNote({}) === null && boardAreaNote(null) === null);
check("היומן נכתב רק אחרי שהתשובה מציגה",
  agent.includes("boardPresentationLog") && agent.includes("recordBoardPresentation"));

// ---- סינון לפי ירידת מחיר (א4) ----
check("ירידה מבוקשת: מספר בטווח 1-50, 'ירדו במחיר' בלי מספר = 5, וריק = לא ביקשו",
  dropPctOf(8) === 8 && dropPctOf("12") === 12 && dropPctOf(true) === 5 && dropPctOf(0.2) === 1 &&
  dropPctOf(90) === 50 && dropPctOf(null) === null && dropPctOf(undefined) === null &&
  dropPctOf(0) === null && dropPctOf("abc") === null && dropPctOf(-5) === null && dropPctOf(false) === null);
{
  const base = boardCriteria({ askedCity: true, cityIds: ["11111111-1111-4111-8111-111111111111"], dealType: "sale" });
  if (!base) throw new Error("criteria");
  const plain = boardQueryOps(base) || [];
  check("בלי dropIds אין סינון מזהים", !plain.some((o) => o.op === "in" && o.column === "id"));
  const ids = ["22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
  const withDrops = boardQueryOps({ ...base, dropIds: ids }) || [];
  const idOp = withDrops.find((o) => o.op === "in" && o.column === "id");
  check("dropIds הופך ל-in על id, ושאר הסינונים נשארים",
    !!idOp && idOp.op === "in" && idOp.value.join() === ids.join() &&
    withDrops.some((o) => o.op === "eq" && o.column === "deal_type") &&
    withDrops.some((o) => o.op === "in" && o.column === "city_id"));
  const empty = boardQueryOps({ ...base, dropIds: [] }) || [];
  const emptyOp = empty.find((o) => o.op === "in" && o.column === "id");
  check("dropIds ריק לעולם אינו 'בלי סינון'", !!emptyOp && emptyOp.op === "in" && emptyOp.value.length === 1);
  check("הסינון נשמר גם ל-boardCityStockCriteria לא", boardCityStockCriteria({ ...base, dropIds: ids }).dropIds === undefined);

  const calls: Array<[string, Record<string, unknown>]> = [];
  const db = (data: unknown, error: unknown = null) => ({
    rpc: (name: string, args: Record<string, unknown>) => { calls.push([name, args]); return Promise.resolve({ data, error }); },
  });
  const got = await fetchPriceDropIds(db([{ listing_id: ids[0], drop_pct: 7 }, { listing_id: "x" }, { listing_id: ids[0] }]), base, 5);
  check("המזהים נקראים מהמסד, כפילות ומזהה שבור נופלים",
    got !== null && got.length === 1 && got[0] === ids[0] && calls[0][0] === "listing_inventory_price_drop_ids" &&
    calls[0][1].p_min_pct === 5 && calls[0][1].p_days === 30 && Array.isArray(calls[0][1].p_city_ids) && calls[0][1].p_city_names === null,
    calls);
  check("כשל במסד הוא null ולא רשימה ריקה", (await fetchPriceDropIds(db(null, { message: "no function" }), base, 5)) === null);
  check("בלי עיר: null וללא קריאה", (await fetchPriceDropIds(db([]), { ...base, cityIds: [], cityNames: [] }, 5)) === null);
  check("שמות ערים נשלחים כשאין מזהים",
    (await fetchPriceDropIds(db([]), { ...base, cityIds: [], cityNames: ["עפולה"] }, 5)) !== null &&
    JSON.stringify(calls[calls.length - 1][1].p_city_names) === JSON.stringify(["עפולה"]) && calls[calls.length - 1][1].p_city_ids === null);
}
check("גבריאלה: הפרמטר בכלי ובקריאה ללוחות", agent.includes("min_price_drop_pct") && agent.includes("minDropPct: input.min_price_drop_pct"));
check("כשל בסינון הוא unavailable ולא רשימה לא מסוננת", /ids === null\) return boardStatusFields\("unavailable"\)/.test(agent));

// ---- מודעות שירדו מהלוח (ב4) ----
{
  const now = new Date("2026-12-10T12:00:00Z");
  const base = boardCriteria({ askedCity: true, cityNames: ["עפולה"], dealType: "sale" });
  const live = boardQueryOps(base, ["yad2", "madlan"]) || [];
  check("השאילתה הישירה: רק מה שבאוויר, ממוין לפי last_seen_at",
    live.some((o) => o.op === "is" && o.column === "removed_at") &&
    live.some((o) => o.op === "order" && o.column === "last_seen_at"), live);
  // שירדו: הליבה במסד, אותה של ה-CRM. הקריטריונים עוברים אליה כמו שהם.
  const hoodCrit = boardCriteria({
    askedCity: true, cityIds: ["11111111-1111-4111-8111-111111111111"], dealType: "rent",
    propertyTypes: ["משרד"], minRooms: 3, maxPrice: 9000,
    neighborhoodIds: ["22222222-2222-4222-8222-222222222222"], neighborhoodText: "שכונת גבעת המורה", streetText: "רחוב יפה ירקוני 20",
  })!;
  const rf = removedSearchFilters(hoodCrit, 180);
  check("שירדו: מה שנשלח לליבה - עיר מפוענחת, סוג, שכונה, רחוב וימים",
    JSON.stringify(rf.city_ids) === JSON.stringify(["11111111-1111-4111-8111-111111111111"]) && rf.cities === undefined &&
    rf.deal_type === "rent" && JSON.stringify(rf.property_types) === JSON.stringify(["משרדים"]) &&
    rf.min_rooms === 3 && rf.max_price === 9000 && rf.removed_within_days === 180 &&
    JSON.stringify(rf.neighborhood_ids) === JSON.stringify(["22222222-2222-4222-8222-222222222222"]) &&
    rf.neighborhood_text === "גבעת*המורה" && JSON.stringify(rf.street_words) === JSON.stringify(["יפה", "ירקוני"]), rf);
  const byName = removedSearchFilters(base!, 30);
  check("שירדו: בלי מזהה עיר - שם העיר, ובלי סוג עסקה לא נשלח סוג",
    JSON.stringify(byName.cities) === JSON.stringify(["עפולה"]) && byName.city_ids === undefined &&
    removedSearchFilters({ ...base!, dealType: null }, 30).deal_type === undefined, byName);
  const rpcCalls: [string, Record<string, unknown>][] = [];
  const rpcDb = (data: unknown, error: { message?: string } | null = null) => ({
    rpc(fn: string, args: Record<string, unknown>) { rpcCalls.push([fn, args]); return Promise.resolve({ data, error }); },
  });
  const okRes = await fetchRemovedBoardListings(rpcDb({ status: "ok", total: 7, items: [{ source: "yad2" }] }), base, 30);
  check("שירדו: קריאה לליבה עם תקרת 5, total מהמסד",
    !!okRes && okRes.total === 7 && okRes.rows.length === 1 && rpcCalls[0][0] === "_board_removed_search_core" &&
    rpcCalls[0][1].p_limit === 5, okRes);
  check("שירדו: שגיאה, error מהמסד, או בלי עיר - null (לא רשימה ריקה)",
    await fetchRemovedBoardListings(rpcDb(null, { message: "x" }), base, 30) === null &&
    await fetchRemovedBoardListings(rpcDb({ error: "invalid_filters" }), base, 30) === null &&
    await fetchRemovedBoardListings(rpcDb({ status: "ok", items: [] }), null, 30) === null);
  check("removedDaysOf: ברירת מחדל, טווח, ולא-מספר",
    removedDaysOf(true) === 30 && removedDaysOf(7) === 7 && removedDaysOf(500) === 500 && removedDaysOf(5000) === 730 && removedDaysOf(0.2) === 1 &&
    removedDaysOf(0) === 30 && removedDaysOf("שבוע שעבר") === 30 && removedDaysOf(false) === null && removedDaysOf("") === null && removedDaysOf("x") === 30 && removedDaysOf(undefined) === null);
  check("גיל: היום, אתמול, לפני N ימים, ותאריך שבור",
    removedAgoText("2026-12-10T08:00:00Z", now) === "ירדה מהלוח היום" &&
    // 23:00 בישראל אתמול (21:00 UTC) הוא "אתמול" גם בשעה 08:00 בבוקר, ולא "היום"
    removedAgoText("2026-12-09T21:00:00Z", new Date("2026-12-10T06:00:00Z")) === "ירדה מהלוח אתמול" &&
    removedAgoText("2026-12-12T08:00:00Z", now) === "ירדה מהלוח היום" &&
    removedAgoText("2026-12-09T08:00:00Z", now) === "ירדה מהלוח אתמול" &&
    removedAgoText("2026-12-01T08:00:00Z", now) === "ירדה מהלוח לפני 9 ימים" &&
    removedAgoText(null, now) === null && removedAgoText("לא תאריך", now) === null);
  const row: BoardListingRow = {
    id: "33333333-3333-4333-8333-333333333301", source: "yad2", city: "עפולה", deal_type: "sale", property_type: "דירה",
    rooms: 4, price: 1200000, url: "https://www.yad2.co.il/realestate/item/abc", removed_at: "2026-12-07T08:00:00Z",
  };
  check("שורת מודעה שירדה נושאת את הגיל, ושורה שבאוויר לא", /ירדה מהלוח לפני 3 ימים/.test(boardLine(row, { now }) || "") &&
    !/ירדה/.test(boardLine({ ...row, removed_at: null }, { now }) || ""));
  const rich = boardLine({ ...row, price_was: 1350000, relists: 2 }, { now }) || "";
  check("שורה שירדה: 'ירד מ-' וחזרה ללוח, כמו ב-CRM",
    /ירד מ-1,350,000 ₪/.test(rich) && /חזרה ללוח 2 פעמים/.test(rich) &&
    /חזרה ללוח פעם אחת/.test(boardLine({ ...row, relists: 1 }, { now }) || "") &&
    !/חזרה ללוח|ירד מ-/.test(boardLine({ ...row, relists: 0, price_was: 1000000 }, { now }) || "") &&
    !/חזרה ללוח|ירד מ-/.test(boardLine({ ...row, removed_at: null, relists: 2, price_was: 1350000 }, { now }) || ""), rich);
  // שורת רשימה בוואטסאפ נחתכת ב-72 תווים: הגיל חייב לשרוד, גם בשורה ארוכה
  const long: BoardListingRow = { ...row, removed_at: "2026-12-07T08:00:00Z", property_type: "דירת גן", size_sqm: 195, neighborhood: "גבעת המורה", no_broker: "post" };
  const list = boardInteractiveMessage(
    [1, 2].map((n) => ({ row: { ...long, id: `33333333-3333-4333-8333-33333333330${n}`, url: `https://www.yad2.co.il/realestate/item/abc${n}` },
      line: boardLine(long, { now }) || "", url: `https://www.yad2.co.il/realestate/item/abc${n}`, label: "למודעה" })),
    { removed: true, now },
  );
  check("הודעת רשימה: כותרת 'שירדו מהלוח', והגיל בתיאור של כל שורה גם אחרי חיתוך ל-72",
    !!list && list.kind === "list" && list.body === BOARD_REMOVED_HEADING &&
    list.rows.every((r) => /ירדה מהלוח לפני 3 ימים/.test(r.description || "")), list);
  check("הכותרת של שירדו מתחילה בכותרת הרגילה (replyPresentsBoard ממשיך לזהות)", BOARD_REMOVED_HEADING.startsWith(BOARD_HEADING));
  const shown = presentBoardListings([row], 1, { buttons: true, removed: true, now });
  check("ההצגה אומרת מתי ירדה, ולא אומרת שנמכרה ולא פונה לבעלים",
    !!shown && shown.listings[0].removed === "ירדה מהלוח לפני 3 ימים" && /לא ידוע אם הנכס נמכר/.test(shown.note) &&
    /המערכת אינה פונה לבעלים/.test(shown.note) && !/טלפון:/.test(shown.note), shown?.note);
  const plain = presentBoardListings([{ ...row, removed_at: null }], 1, { buttons: true, now });
  check("חיפוש רגיל: בלי שדה removed ובלי הסבר", !!plain && plain.listings[0].removed === undefined && !/שירדו מהלוח/.test(plain.note));
  const withRelists = presentBoardListings([{ ...row, relists: 2, price_was: 1350000 }], 1, { buttons: true, removed: true, now });
  check("ההצגה של שירדו נושאת relists ו-price_was ומסבירה אותם",
    !!withRelists && withRelists.listings[0].relists === 2 && withRelists.listings[0].price_was === 1350000 &&
    /relists/.test(withRelists.note) && /price_was הוא המחיר הראשון/.test(withRelists.note) &&
    /neighborhood הוא שם השכונה/.test(withRelists.note) && !/אין שכונה במודעות/.test(withRelists.note), withRelists);
}
check("גבריאלה: הפרמטר בכלי ובקריאה", agent.includes("removed_within_days") && agent.includes("removedDays: input.removed_within_days"));
check("שירדו מהלוח: ביד2 ומדלן בלבד, וכשל הוא unavailable, ויש חזרה לעיר כששם האזור לא זוהה",
  /const found = await fetchRemovedBoardListings\(ctx\.supabase, criteria, removedDays\);/.test(agent) &&
  /if \(!found\) return boardStatusFields\("unavailable"\)/.test(agent) && /if \(!found\.rows\.length && areaNotFound\) return widenToCity\(\)/.test(agent));

// ---- מה שבאוויר: המנוע של ה-CRM (20280411090000) ----
{
  const crit = boardCriteria({
    askedCity: true, cityIds: ["11111111-1111-4111-8111-111111111111"], dealType: "sale",
    propertyTypes: ["דירה"], minRooms: 4, maxPrice: 1500000, neighborhoodText: "גבעת המורה", streetText: "רום יעל",
  })!;
  const lf = liveSearchFilters({ ...crit, dropIds: ["22222222-2222-4222-8222-222222222222"] }, { sources: ["yad2", "madlan"], features: ["mamad", ""] });
  check("מה שבאוויר: מקורות, מאפיינים כחובה ('לוודא'), מזהי ירידה, שכונה ורחוב",
    JSON.stringify(lf.sources) === JSON.stringify(["yad2", "madlan"]) && JSON.stringify(lf.required_features) === JSON.stringify(["mamad"]) &&
    JSON.stringify(lf.listing_ids) === JSON.stringify(["22222222-2222-4222-8222-222222222222"]) &&
    lf.neighborhood_text === "גבעת*המורה" && JSON.stringify(lf.street_words) === JSON.stringify(["רום", "יעל"]) &&
    lf.max_price === 1500000 && lf.removed_within_days === undefined, lf);
  check("בלי מאפיינים ובלי ירידה: לא נשלחים",
    !("required_features" in liveSearchFilters(crit, { sources: ["facebook"] })) && !("listing_ids" in liveSearchFilters(crit, { sources: ["facebook"] })));
  check("מסחרי נשאר בשאילתה הישירה; מגרשים וסטודיו אינם מסחרי",
    boardCommercialAsked(["משרדים"]) && boardCommercialAsked(["דירה", "מסחרי"]) &&
    !boardCommercialAsked(["מגרשים"]) && !boardCommercialAsked(["סטודיו/לופט", "דירה"]) && !boardCommercialAsked([]) && boardCommercialAsked(["כללי"]));
  const calls: Record<string, unknown>[] = [];
  const db = (data: unknown, error: { message?: string } | null = null) => ({
    rpc(fn: string, args: Record<string, unknown>) { calls.push({ fn, ...args }); return Promise.resolve({ data, error }); },
  });
  const ok = await fetchLiveBoardSearch(db({ status: "ok", total: 3, items: [] }), "a1", lf, 5);
  check("קריאה ל-_board_search_core עם הסוכן/ת והתקרה",
    !!ok && ok.total === 3 && calls[0].fn === "_board_search_core" && calls[0].p_agent === "a1" && calls[0].p_limit === 5, calls);
  check("שגיאה, error מהמסד, או תשובה בלי status - null (חוזרים לשאילתה הישירה)",
    await fetchLiveBoardSearch(db(null, { message: "missing" }), "a1", lf, 5) === null &&
    await fetchLiveBoardSearch(db({ error: "invalid_filters" }), "a1", lf, 5) === null &&
    await fetchLiveBoardSearch(db([1]), "a1", lf, 5) === null);
  check("rankedBoardRows: בלי סוג עסקה - מה שבשורה, עם סוג - הסוג",
    rankedBoardRows({ items: [{ deal_type: "rent" }] }, null)[0].deal_type === "rent" &&
    rankedBoardRows({ items: [{ deal_type: "rent" }] }, "sale")[0].deal_type === "sale");

  // במקום "אין": כל הרחבה משנה דבר אחד
  const opts = boardWidenOptions(crit);
  check("הרחבות: אזור, מחיר +15% מעוגל, חדרים פחות אחד, וכל הסוגים",
    opts.map((o) => o.change).join("|") === "בכל העיר ולא רק בשכונה או ברחוב|מחיר עד 1,730,000 ₪|מ-3 חדרים|כל סוגי המגורים" &&
    opts[0].criteria.neighborhoodText === null && opts[0].criteria.maxPrice === 1500000 &&
    opts[1].criteria.maxPrice === 1730000 && opts[1].criteria.minRooms === 4 &&
    opts[2].criteria.minRooms === 3 && opts[3].criteria.propertyTypes.length === 0, opts.map((o) => o.change));
  const rent = boardWidenOptions({ ...crit, dealType: "rent", maxPrice: 5000, minRooms: null, maxRooms: 3, neighborhoodText: null, streetWords: [], propertyTypes: [] });
  check("הרחבה בשכירות: מחיר לחודש מעוגל ל-100, ועד חדר נוסף",
    rent.map((o) => o.change).join("|") === "מחיר עד 5,800 ₪ לחודש|עד 4 חדרים", rent.map((o) => o.change));
  const noDeal = boardWidenOptions({ ...crit, dealType: null, maxPrice: 5000, minRooms: null, neighborhoodText: null, streetWords: [], propertyTypes: ["משרדים"] });
  check("בלי סוג עסקה ומחיר של שכירות: מדרגות של 100, כמו _board_widen_variants",
    noDeal[0]?.change === "מחיר עד 5,800 ₪", noDeal.map((o) => o.change));
  check("בלי סינון אין מה להרחיב", boardWidenOptions({ ...crit, maxPrice: null, minRooms: null, propertyTypes: [], neighborhoodText: null, streetWords: [] }).length === 0);
  const counted = await boardWidenCounts(opts, async (c) => c.maxPrice === 1730000 ? 4 : c.minRooms === 3 ? 12 : c.propertyTypes.length ? 0 : null);
  check("ספירה: רק מה שמוצא, מהגדולה, וכשל נבלע",
    JSON.stringify(counted) === JSON.stringify([{ change: "מ-3 חדרים", count: 12 }, { change: "מחיר עד 1,730,000 ₪", count: 4 }]), counted);
  const wf = boardWidenFields(counted);
  check("השדות: board_widen והוראה להציע ולשאול, לא להציג", Array.isArray(wf.board_widen) && /ושאלי אם להרחיב/.test(String(wf.board_widen_note)) &&
    Object.keys(boardWidenFields([])).length === 0);
  check("גבריאלה: המנוע לפני השאילתה הישירה, ומאפיין שנשאל אינו חוסם אותו",
    /if \(ranked\) \{\s*const fromCore = await rankedBoardSection\(/.test(agent) &&
    /if \(!ranked && !shouldAttachBoardListings\(filters\)\) return boardStatusFields\("skipped_feature"\)/.test(agent) &&
    /return \{ \.\.\.boardStatusFields\("none"\), \.\.\.boardWidenFields\(boardWidenFromCore\(boards\)\) \}/.test(agent) &&
    /features, widen: !areaNotFound \}/.test(agent));
  check("ההרחבות מהמסד: רק עם שם ומספר חיובי",
    JSON.stringify(boardWidenFromCore({ widen: [{ change: "מ-4 חדרים", count: 4, filters: {} }, { change: "x", count: 0 }, { count: 2 }, "y"] })) ===
      JSON.stringify([{ change: "מ-4 חדרים", count: 4 }]) &&
    boardWidenFromCore({ status: "none" }).length === 0 && boardWidenFromCore(null).length === 0);
  check("liveSearchFilters: widen רק כשביקשו",
    liveSearchFilters(crit, { sources: ["yad2"], widen: true }).widen === true && !("widen" in liveSearchFilters(crit, { sources: ["yad2"] })));
  const comm = boardWidenOptions({ ...crit, propertyTypes: ["משרדים"], minRooms: null, neighborhoodText: null, streetWords: [] });
  check("מסחרי: ההרחבה של הסוג היא כל הסוגים המסחריים, לא המגורים",
    comm.map((o) => o.change).join("|") === "מחיר עד 1,730,000 ₪|כל סוגי הנכסים המסחריים" &&
    comm[1].criteria.propertyTypes.includes("חנויות/שטח מסחרי") && comm[1].criteria.propertyTypes.includes("משרדים"), comm.map((o) => o.change));
  check("השאילתה הישירה: הרחבות בספירה רק במסחרי, ורק כשהמצב none",
    /commercial\s*\? boardWidenCounts\(boardWidenOptions\(criteria\), async \(c\) => \(await fetchBoardListings\(ctx\.supabase, c, \["yad2", "madlan"\]\)\)\?\.total \?\? null\)/.test(agent) &&
    /\.\.\.\(status === "none" \? boardWidenFields\(widened\) : \{\}\)/.test(agent));
  check("גבריאלה: כשהמנוע נכשל, מאפיין שנשאל עדיין חוסם את השאילתה הישירה; פייסבוק בשאילתה הישירה",
    /\/\/ השאילתה הישירה אינה בודקת מאפיינים[^\n]*\n\s*if \(!shouldAttachBoardListings\(filters\)\) return boardStatusFields\("skipped_feature"\)/.test(agent) &&
    /withFacebook \? fetchBoardListings\(ctx\.supabase, criteria, \["facebook"\]\)/.test(agent));
}

{
  const agentSrc = readFileSync(new URL("../supabase/functions/whatsapp-webhook/agent.ts", import.meta.url), "utf8");
  check("גבריאלה: SYSTEM_STATIC ותיאור search_properties אומרים שכל מודעות הלוחות פרטיות",
    /כל המודעות מיד2 וממדלן במאגר הן של בעלים פרטיים \(ללא תיווך\)/.test(agentSrc) &&
    /כל מודעות יד2 ומדלן במאגר הן של בעלים פרטיים \(ללא תיווך\)/.test(agentSrc) &&
    /לעולם אל תאמרי שאין לך דרך לסנן/.test(agentSrc));
}

if (failed) {
  console.error(`נכשלו ${failed}`);
  process.exit(1);
}
console.log("board listings ok");
