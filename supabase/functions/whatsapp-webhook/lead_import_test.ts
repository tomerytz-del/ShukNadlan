// deno test --no-lock supabase/functions/whatsapp-webhook/lead_import_test.ts
import { missingPriceRows, oddPrice, rowPrices, writeRowPrices } from "./property-import-deal.ts";
import { assertEquals } from "jsr:@std/assert@1";
import {
  applyAnswer,
  clientPayload,
  dealFromText,
  kindFromText,
  looksLikeLeads,
  normalizePhone,
  parseLeadRows,
} from "./lead-import-core.ts";
import { answerLeadImport, answerLeadRows, checkLeadImport, pendingLeadRows, runLeadImport } from "./lead-import.ts";

Deno.test("טלפון: אקסל מוריד אפס, +972, מקפים וכמה מספרים בתא", () => {
  assertEquals(normalizePhone("522784243"), "0522784243");
  assertEquals(normalizePhone("+972-52-278-4243"), "0522784243");
  assertEquals(normalizePhone("052 278 4243"), "0522784243");
  assertEquals(normalizePhone("03-1234567"), "031234567");
  assertEquals(normalizePhone("123 / 050-1112233"), "0501112233");
  assertEquals(normalizePhone("12345"), "");
  // שני מספרים בתא בלי מפריד, ותא מספרי עם שבר
  assertEquals(normalizePhone("0501234567 0527654321"), "0501234567");
  assertEquals(normalizePhone("501234567.0"), "0501234567");
  assertEquals(normalizePhone(""), "");
});

Deno.test("סוג ועסקה מטקסט חופשי", () => {
  assertEquals(kindFromText("מוכרים"), "owner");
  assertEquals(kindFromText("משכיר"), "owner");
  assertEquals(kindFromText("קונה"), "seeker");
  assertEquals(kindFromText("מחפש לשכור"), "seeker");
  assertEquals(dealFromText("משכיר"), "rent");
  assertEquals(dealFromText("מחפש לשכור"), "rent");
  assertEquals(dealFromText("מוכר"), "sale");
  assertEquals(kindFromText("אולי"), "");
  // "להשכרה" בתוך תיאור של מחפש/ת אינו הופך אותו לבעלים
  assertEquals(kindFromText("מחפש דירה להשכרה"), "seeker");
  assertEquals(kindFromText("מחפש 4 חדרים למכירה"), "seeker");
  assertEquals(kindFromText("דירה להשכרה"), "owner");
});

Deno.test("כותרות: שם פרטי ומשפחה מתחברים, קובץ בלי טלפון אינו לידים", () => {
  assertEquals(looksLikeLeads(["שם", "טלפון"]), true);
  assertEquals(looksLikeLeads(["שם פרטי", "שם משפחה", "נייד"]), true);
  assertEquals(looksLikeLeads(["שם", "עיר"]), false);
  const { drafts } = parseLeadRows(["שם פרטי", "שם משפחה", "נייד"], [["צבי", "חכמון", "522784243"]]);
  assertEquals(drafts[0].fields.full_name, "צבי חכמון");
  assertEquals(drafts[0].fields.phone, "0522784243");
});

Deno.test("חסר: טלפון, שם וסוג נשאלים; ברירת מחדל של הקובץ ממלאת סוג", () => {
  const headers = ["שם", "טלפון", "כתובת", "רצינות"];
  const rows = [
    ["צבי חכמון", "0522784243", "סביון 9 גן נר", "בהמשך השנה"],
    ["דנה", "", "", ""],
    ["", "0501112233", "", ""],
    ["", "", "", ""],
    ["רון", "12345", "", ""],
  ];
  const a = parseLeadRows(headers, rows).drafts;
  assertEquals(a[0].missing, ["kind"]);
  assertEquals(a[1].missing, ["phone", "kind"]);
  assertEquals(a[2].missing, ["name", "kind"]);
  assertEquals(a[3].blank, true);
  assertEquals(a[4].badPhone, "12345");
  const b = parseLeadRows(headers, rows, { kind: "owner", deal_type: "sale" }).drafts;
  assertEquals(b[0].missing, []);
  assertEquals(b[0].fields.deal_type, "sale");
  assertEquals(b[1].missing, ["phone"]);
});

Deno.test("תשובה: טלפון לא תקין לא נכנס, תקין משלים", () => {
  const d = parseLeadRows(["שם", "טלפון"], [["דנה", ""]], { kind: "seeker" }).drafts[0];
  assertEquals(d.missing, ["phone"]);
  const bad = applyAnswer(d, { phone: "abc12" });
  assertEquals(bad.draft.missing, ["phone"]);
  assertEquals(bad.badPhone, "abc12");
  const ok = applyAnswer(d, { phone: "050-111-2233" });
  assertEquals(ok.draft.missing, []);
  assertEquals(ok.draft.fields.phone, "0501112233");
});

// ---------------------------------------------------------------------------
// זרימה מול מסד מדומה
// ---------------------------------------------------------------------------
// deno-lint-ignore no-explicit-any
function fakeDb(job: any) {
  const inserted: Record<string, unknown>[] = [];
  const notes: Record<string, unknown>[] = [];
  let n = 0;
  // deno-lint-ignore no-explicit-any
  const db: any = {
    from(table: string) {
      if (table === "notifications") return { insert: (r: Record<string, unknown>) => { notes.push(r); return Promise.resolve({ error: null }); } };
      return {
        select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: job, error: null }) }) }) }),
        // deno-lint-ignore no-explicit-any
        update: (patch: any) => ({ eq: () => { Object.assign(job, patch); return Promise.resolve({ error: null }); } }),
      };
    },
    rpc(name: string, args: { p: Record<string, unknown> }) {
      if (name !== "agent_lead_add") return Promise.resolve({ data: null, error: { message: "?" } });
      if (args.p.phone === "0509999999") return Promise.resolve({ data: { success: false, duplicate: true, lead_id: "dup" }, error: null });
      inserted.push(args.p);
      return Promise.resolve({ data: { success: true, lead_id: `lead-${++n}` }, error: null });
    },
  };
  return { db, inserted, notes };
}

Deno.test("ייבוא: שלמות נכנסות אחת-אחת, חסרות נשאלות אחת-אחת, אפשר לדלג", async () => {
  const job = {
    id: "00000000-0000-4000-8000-000000000001", agent_id: "a1", source: "whatsapp", status: "pending",
    created_at: new Date().toISOString(), state: {},
    headers: ["שם", "טלפון", "כתובת", "סוג ליד"],
    rows: [
      ["צבי חכמון", "0522784243", "סביון 9", "מוכר"],
      ["דנה", "", "", "מחפש"],
      ["רון", "0509999999", "", "קונה"],
      ["", "", "", ""],
      ["אבי", "0501112233", "", ""],
    ],
  };
  const { db, inserted, notes } = fakeDb(job);
  const agent = { id: "a1", agency_id: "g1" };

  const run = await runLeadImport(db, agent, job.id);
  assertEquals(run.inserted, 1);
  assertEquals(run.duplicates, 1);
  assertEquals(run.pending, 2);
  assertEquals(run.next.row, 3); // דנה: חסר טלפון
  assertEquals(run.next.missing, ["phone"]);
  assertEquals(inserted.length, 1);
  assertEquals(inserted[0].notify, false);
  assertEquals(inserted[0].kind, "owner");
  assertEquals(notes.length, 0); // ההתראה אחת לקובץ, כשהוא נסגר

  // טלפון שגוי: נשארת באותה שורה
  const bad = await answerLeadImport(db, agent, job.id, { phone: "abc" });
  assertEquals(bad.next.row, 3);
  assertEquals(inserted.length, 1);

  // טלפון תקין: דנה נכנסת, עוברים לאבי (חסר סוג)
  const ok = await answerLeadImport(db, agent, job.id, { phone: "050-777-8899" });
  assertEquals(inserted.length, 2);
  assertEquals(ok.next.row, 6);
  assertEquals(ok.next.missing, ["kind"]);

  // דילוג על אבי סוגר את הקובץ
  const skip = await answerLeadImport(db, agent, job.id, { skip: true });
  assertEquals(skip.next, null);
  assertEquals(skip.inserted, 2);
  assertEquals(skip.skipped, 2); // שורה ריקה + אבי
  assertEquals(job.status, "done");
  assertEquals(notes.length, 1);
  assertEquals(notes[0].type, "lead_entered");
  assertEquals(notes[0].title, "2 לידים נקלטו");
});

Deno.test("ייבוא: default_kind ממלא סוג לכל הקובץ, ו-skip_all סוגר", async () => {
  const job = {
    id: "00000000-0000-4000-8000-000000000002", agent_id: "a1", source: "email", status: "pending",
    created_at: new Date().toISOString(), state: {},
    headers: ["שם", "טלפון"],
    rows: [["א", "0501111111"], ["ב", ""], ["ג", ""]],
  };
  const { db, inserted } = fakeDb(job);
  const agent = { id: "a1", agency_id: "g1" };
  const run = await runLeadImport(db, agent, job.id, { default_kind: "seeker", default_deal_type: "rent" });
  assertEquals(run.inserted, 1);
  assertEquals(run.pending, 2);
  assertEquals(inserted[0].kind, "seeker");
  assertEquals(inserted[0].deal_type, "rent");
  const all = await answerLeadImport(db, agent, job.id, { skip_all: true });
  assertEquals(all.pending, 0);
  assertEquals(all.next, null);
  assertEquals(job.status, "done");
});

// ---------------------------------------------------------------------------
// השיחה החיה: לאן לקלוט, לקוחות, וההשלמה על המסך
// ---------------------------------------------------------------------------
// deno-lint-ignore no-explicit-any
function clientsDb(job: any, existing: { id: string; phone: string }[]) {
  const base = fakeDb(job);
  // deno-lint-ignore no-explicit-any
  const added: any[] = [];
  const from = base.db.from;
  base.db.from = (table: string) => {
    if (table !== "agent_clients") return from(table);
    const page = Promise.resolve({ data: existing.map((c) => ({ ...c, extra_phones: [] })), error: null });
    return {
      select: () => ({ eq: () => ({ order: () => ({ range: () => page }) }) }),
      insert: (rows: Record<string, unknown> | Record<string, unknown>[]) => {
        const list = Array.isArray(rows) ? rows : [rows];
        // שורה אחת פגומה מפילה את כל המנה, כמו במסד
        if (list.some((r) => r.full_name === "פגום")) return Promise.resolve({ error: { code: "23514" } });
        added.push(...list);
        return Promise.resolve({ error: null });
      },
    };
  };
  return { ...base, added };
}
const liveJob = (rows: unknown[][], headers = ["שם", "טלפון", "מספר ת.ז. לקוח", "תקציב"]) => ({
  id: "00000000-0000-4000-8000-000000000003", agent_id: "a1", source: "crm", status: "pending",
  created_at: new Date().toISOString(), state: {}, headers, rows,
});

Deno.test("שיחה חיה: הבדיקה לפני הכן שואלת מה שחסר, ולא כותבת", async () => {
  const job = liveJob([["דנה", "0501112233", "", ""], ["", "0501112244", "", ""]]);
  const { db } = fakeDb(job);
  assertEquals((await checkLeadImport(db, "a1", job.id, {})).ok, false);
  assertEquals((await checkLeadImport(db, "a1", job.id, { save_as: "clients" })).ok, false);
  assertEquals((await checkLeadImport(db, "a1", job.id, { save_as: "leads" })).ok, false);
  const ok = await checkLeadImport(db, "a1", job.id, { save_as: "clients", default_kind: "seeker", default_deal_type: "sale" });
  assertEquals([ok.ok, String(ok.left_out).startsWith("שורה אחת")], [true, true]);
  assertEquals(job.state, {});
});

Deno.test("שיחה חיה: לקוחות - כפילות מול הקובץ ומול עצמו, שורה פגומה לבדה, ובלי ת.ז.", async () => {
  const job = liveJob([
    ["דנה", "0501112233", "123456782", "2 מיליון"],
    ["דנה שוב", "+972-50-1112233", "", ""],
    ["קיים", "0522222222", "", ""],
    ["פגום", "0503333333", "", ""],
    ["", "0504444444", "", ""],
  ]);
  const { db, added, inserted, notes } = clientsDb(job, [{ id: "c1", phone: "972522222222" }]);
  const agent = { id: "a1", agency_id: "g1" };
  const run = await runLeadImport(db, agent, job.id, { save_as: "clients", default_kind: "seeker", default_deal_type: "sale" });
  assertEquals([run.inserted, run.duplicates, run.failed, run.pending], [1, 2, 1, 1]);
  assertEquals(inserted.length, 0);
  assertEquals(notes.length, 0);
  assertEquals([added[0].full_name, added[0].status, added[0].agent_id, added[0].agency_id], ["דנה", "paused", "a1", "g1"]);
  assertEquals([added[0].notes.includes("2 מיליון"), added[0].notes.includes("123456782")], [true, false]);

  const left = await pendingLeadRows(db, "a1", job.id);
  assertEquals([left.target, left.rows.length, left.rows[0].row, left.rows[0].missing], ["clients", 1, 6, ["name"]]);
  const done = await answerLeadRows(db, agent, job.id, [{ index: left.rows[0].index, full_name: "רון" }]);
  assertEquals([done.inserted, added.length, job.status], [1, 2, "done"]);
});

Deno.test("השלמה על המסך: כמה שורות יחד, דילוג, ומה שמולא חלקית נשמר", async () => {
  const job = liveJob([["א", "", "", ""], ["ב", "", "", ""], ["ג", "", "", ""]]);
  const { db, inserted, notes } = fakeDb(job);
  const agent = { id: "a1", agency_id: "g1" };
  await runLeadImport(db, agent, job.id, { save_as: "leads", default_kind: "mixed", default_deal_type: "mixed" });
  const step = await answerLeadRows(db, agent, job.id, [
    { index: 0, phone: "0501111111", kind: "owner" }, { index: 1, kind: "seeker" }, { index: 2, skip: true }, { index: 99, skip: true },
  ]);
  assertEquals([step.inserted, inserted.length, notes.length], [1, 1, 0]);
  const left = await pendingLeadRows(db, "a1", job.id);
  assertEquals(left.rows.map((r: { full_name: string; kind: string }) => [r.full_name, r.kind]), [["ב", "seeker"]]);
  await answerLeadRows(db, agent, job.id, [{ index: 1, phone: "0502222222" }]);
  assertEquals([inserted.length, job.status, notes.length], [2, "done", 1]);
});

Deno.test("שיחה חיה: קליטה שנקטעה באמצע ממשיכה, ות.ז. בעמודה בלי שם מתאים לא נשמרת", async () => {
  const job = liveJob([["א", "0501111111", "", ""], ["ב", "0502222222", "", ""]]);
  const { db, inserted } = fakeDb(job);
  Object.assign(job, { status: "running", state: { defaults: { kind: "seeker", deal_type: "sale" }, results: { "0": { s: "inserted" } }, running_at: Date.now() } });
  assertEquals((await checkLeadImport(db, "a1", job.id, {})).ok, false);
  (job.state as { running_at: number }).running_at = Date.now() - 4 * 60_000;
  assertEquals((await checkLeadImport(db, "a1", job.id, {})).ok, true);
  await runLeadImport(db, { id: "a1", agency_id: "g1" }, job.id, {});
  assertEquals([inserted.length, inserted[0].phone, job.status], [1, "0502222222", "done"]);

  const row = clientPayload({ full_name: "א", phone: "0501111111" } as never, ["שם", "טלפון", "מזהה", "תזכורת"], ["א", "0501111111", 123456782, "מחר"]);
  assertEquals([String(row.notes).includes("123456782"), String(row.notes).includes("מחר")], [false, true]);

  const free = clientPayload({ full_name: "א", phone: "0501111111", notes: "ת.ז. 123456782, גם 12345678-2. תקציב 1500000, 050-1112233" } as never, ["שם"], ["א"]);
  assertEquals(String(free.notes), "יובא מקובץ.\nת.ז. [מספר זהות הוסר], גם [מספר זהות הוסר]. תקציב 1500000, 050-1112233");
});

Deno.test("שיחה חיה: מחיר שנאמר נכתב בשורה המקורית, ורק כשחסר בה מחיר בלבד", () => {
  const payload = { property_type: "דירה", deal_type: "rent", street: "הרצל] [", house_number: "902", city: "עפולה" };
  const parsed = [
    { rowNumber: 2, errorFields: ["price"], payload },
    { rowNumber: 3, errorFields: ["price", "city"], payload },
  ];
  const lines = missingPriceRows(parsed);
  assertEquals([lines.length, lines[0].startsWith("שורה 2: דירה, להשכרה, הרצל"), /[[\]]/.test(lines[0])], [1, true, false]);
  const S = { headers: ["כתובת"], rows: [["א"], ["ב"]], mapping: { price: -1 } };
  assertEquals(writeRowPrices(S, parsed, rowPrices([{ row: 2, price: 4200 }, { row: 3, price: 5 }, { row: 4, price: 0 }])), [2]);
  assertEquals([S.headers, S.rows], [["כתובת", "מחיר"], [["א", 4200], ["ב"]]]);
  assertEquals([[2_000_000, "sale"], [1450, "sale"], [60_000, "sale"], [1_450_000, "sale"], [2_000_000_000, "sale"], [4, "rent"], [4200, "rent"], [4_200_000, "rent"]].map(([p, d]) => oddPrice(p as number, d)),
    [false, true, false, false, true, true, false, true]);
});
