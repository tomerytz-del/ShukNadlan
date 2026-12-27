// ============================================================================
// csm-raw-file.ts — רשימת טלפונים מקובץ שנשלח לגבריאלה של ההטמעה (Excel / CSV / טקסט)
//
// טהור: מקבל טבלה (שורות של תאים) ומחזיר שורות למאגר { phone, name, office, city, email, notes }.
// הקריאה של הקובץ עצמו (xlsx) ב-csm-chat.ts. אותה התאמת כותרות של האזור (CSM_RAW_GUESS ב-
// assets/csm-prospecting.js) - כותרת חדשה נכנסת לשניהם. docs/csm-adoption.md, "מאגר טלפונים".
// ============================================================================

export type RawRow = {
  phone: string; name?: string; office?: string; city?: string; email?: string; notes?: string;
  /** עמודות שלא שויכו לשדה: [{k: כותרת, v: ערך}] לפי סדר הקובץ - נשמרות ומוצגות בכרטיס */
  extra?: { k: string; v: string }[];
};

const FIELDS = ["phone", "name", "office", "city", "email", "notes"] as const;
const GUESS: Record<(typeof FIELDS)[number], RegExp> = {
  phone: /טלפון|נייד|פלאפון|phone|mobile|tel/i,
  name: /שם|name|איש קשר|contact/i,
  office: /משרד|חברה|office|company|agency|סוכנות/i,
  city: /עיר|ישוב|יישוב|city|town/i,
  email: /מייל|דוא|email|e-mail/i,
  notes: /הער|notes?|comment/i,
};
// "אזור" הוא העיר רק כשאין עמודת עיר, ורק ככותרת שלמה (לא "אזור חיוג"). מקביל ל-CSM_RAW_CITY_FALLBACK בדפדפן
const CITY_FALLBACK = /^(אזור|איזור)$/;
const PHONE_LIKE = /^[+\d][\d\s\-().]{7,}$/;

/** האם התא נראה כמו טלפון (לזיהוי עמודה כשאין כותרות) */
export function looksLikePhone(v: unknown): boolean {
  const s = String(v ?? "").trim();
  return PHONE_LIKE.test(s) && s.replace(/\D/g, "").length >= 9;
}

/**
 * טבלה ← שורות. יש כותרת (שורה ראשונה בלי טלפון) - התאמה לפי שם העמודה; אין - העמודה הראשונה
 * שיש בה טלפון היא הטלפון, והעמודה שאחריה (אם יש) היא השם. שורה בלי טלפון נשמטת.
 */
export function rowsFromGrid(grid: unknown[][]): { rows: RawRow[]; mapped: Partial<Record<string, string>>; extraCols: string[] } {
  const clean = grid.map((r) => (r || []).map((c) => String(c ?? "").trim())).filter((r) => r.some(Boolean));
  if (!clean.length) return { rows: [], mapped: {}, extraCols: [] };
  const hasHeader = !clean[0].some(looksLikePhone);
  const map: Partial<Record<(typeof FIELDS)[number], number>> = {};
  const mapped: Partial<Record<string, string>> = {};
  if (hasHeader) {
    const head = clean[0];
    for (const f of FIELDS) {
      const i = head.findIndex((h, idx) => GUESS[f].test(h) && !Object.values(map).includes(idx));
      if (i >= 0) { map[f] = i; mapped[f] = head[i]; }
    }
    if (map.city === undefined) {
      const i = head.findIndex((h, idx) => CITY_FALLBACK.test(h) && !Object.values(map).includes(idx));
      if (i >= 0) { map.city = i; mapped.city = head[i]; }
    }
  }
  const body = hasHeader ? clean.slice(1) : clean;
  if (map.phone === undefined) {
    const width = Math.max(...body.map((r) => r.length));
    for (let i = 0; i < width; i++) {
      if (body.filter((r) => looksLikePhone(r[i])).length >= Math.max(1, Math.ceil(body.length / 2))) { map.phone = i; break; }
    }
    if (map.phone === undefined) return { rows: [], mapped, extraCols: [] };
    if (map.name === undefined) {
      const n = map.phone + 1 < Math.max(...body.map((r) => r.length)) ? map.phone + 1 : map.phone - 1;
      if (n >= 0 && n !== map.phone) map.name = n;
    }
    mapped.phone = `עמודה ${map.phone + 1}`;
  }
  const used = new Set<number>(Object.values(map) as number[]);
  const head = hasHeader ? clean[0] : [];
  const rows: RawRow[] = [];
  for (const r of body) {
    const phone = r[map.phone!];
    if (!phone) continue;
    const o: RawRow = { phone };
    for (const f of FIELDS) {
      if (f === "phone" || map[f] === undefined) continue;
      const v = r[map[f]!];
      if (v) o[f] = v.slice(0, f === "notes" ? 2000 : 200);
    }
    const extra = r.flatMap((v, i) => v && !used.has(i) ? [{ k: (head[i] || `עמודה ${i + 1}`).slice(0, 60), v: v.slice(0, 500) }] : [])
      .slice(0, 30);
    if (extra.length) o.extra = extra;
    rows.push(o);
  }
  // העמודות שלא שויכו - הדוח מונה אותן, כדי שעיר שנשארה בחוץ תיראה לפני ה"כן"
  const extraCols = [...new Set(rows.flatMap((o) => (o.extra || []).map((x) => x.k)))];
  return { rows: rows.slice(0, 5000), mapped, extraCols };
}

// נייד או 07x (עשר ספרות) או קווי (תשע), עם +972 / (0) / סוגריים וכל מפריד. שתי צורות נפרדות,
// אחרת "04-6521234 2 סניפים" בולע את ה-2
const SEP = "[\\s\\-\u2010-\u2015\u2212.]{0,3}";
const PHONE_IN_LINE = new RegExp(
  `(?<!\\d)(?:(?:\\+|00)?972${SEP}(?:\\(0\\)|0)?${SEP}|\\(?0${SEP})(?:[57]\\d|[23489])\\)?(?:${SEP}\\d){7}(?!\\d)`, "g");
// סוגר שנפתח לפני המספר ונסגר אחריו ("דנה (050-1234567)") אינו חלק ממנו
const phonesIn = (s: string): string[] => (s.match(PHONE_IN_LINE) ?? []).map((p) => (p.includes(")") ? p : p.replace("(", "")).trim());
const tidyName = (s: string) => s.replace(/(?:https?:\/\/|\bwa\.me\/)\S*/gi, " ").replace(/\(\s*\)|\[\s*\]/g, " ")
  .replace(/^\s*\d{1,3}[.)]\s+|^\s*\d+\s*$/, "").replace(/\s+/g, " ")
  .replace(/^[\s*•\-\u2011\u2013:\/]+|[\s\-\u2011\u2013:…\/]+$/g, "").replace(/(?:^|\s)(?:טל'?|טלפון|נייד|tel|phone)[.:]?$/i, "").trim();

// סימני כיוון בלתי נראים מגיעים עם מספר שהועתק מאנשי הקשר
const cleanLine = (l: string) => l.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\u00a0/g, " ");
// שורה שהיא בקשה או מקור ("תוסיפי למאגר מקבוצת...") ולא שם של איש קשר
const REQUEST_LINE = /תוסיפי|תכניסי|תעלי|להוסיף|להכניס|להעלות|למאגר|במאגר|רשימה|מקבוצת|בבקשה|תבדקי|תסדרי/;

/** כרטיס בשתי שורות (שם, ומעליו או מתחתיו מספר) - רק כשרוב הרשימה בנויה כך. הכיוון נקבע פעם אחת לכולה,
 *  אחרת כל שם זז למספר השכן; כשאי אפשר להכריע - בלי שמות, ולא שם של מישהו אחר. */
function twoLineNames(lines: { bare: RawRow[]; name: string }[]): void {
  const at = lines.flatMap((l, i) => (l.bare.length ? [i] : []));
  const name = (i: number, step: number) => lines[i + step]?.name || "";
  const above = at.filter((i) => name(i, -1)).length, below = at.filter((i) => name(i, 1)).length;
  if (at.length < 2 || Math.max(above, below) <= at.length * 0.6) return;
  const step = above > below ? -1 : below > above ? 1 : !name(at[0], -1) ? 1 : 0;
  if (!step) return;
  for (const i of at) if (name(i, step)) for (const r of lines[i].bare) r.name = name(i, step);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** שורת כותרות של טבלה מודבקת: בלי מספר, ועם עמודת טלפון. מחזירה מה השדה של כל עמודה */
function headerOf(parts: string[]): string[] | null {
  if (parts.filter(Boolean).length < 2 || !parts.some((c) => GUESS.phone.test(c))) return null;
  const used = new Set<string>();
  const cols = parts.map((c) => {
    const f = FIELDS.find((x) => !used.has(x) && GUESS[x].test(c));
    if (f) used.add(f);
    return f ?? c;
  });
  const area = cols.findIndex((c) => CITY_FALLBACK.test(c));
  if (area >= 0 && !used.has("city")) cols[area] = "city";
  return cols;
}

/** טקסט חופשי (הודעה מודבקת או ‎.txt‎). המספר בכל מקום בשורה, וכל מספר בשורה הוא כרטיס. שורת כותרות
 *  (טאב, פסיק או קו) קובעת את השדות עד השורה הריקה הבאה; בלעדיה, לפי הסדר: שם, משרד, עיר (תא ריק
 *  שומר מקום). ‏unread = שורות עם מספר ארוך שלא נקרא כטלפון, כדי שלא ייעלמו בשקט. */
export function phonesFromText(text: string): { rows: RawRow[]; unread: string[] } {
  const rows: RawRow[] = [];
  const unread: string[] = [];
  let header: string[] | null = null;
  const lines: { bare: RawRow[]; name: string }[] = [];
  for (const raw of cleanLine(String(text || "")).split(/\r?\n/)) {
    const line = raw.replace(/^\s*\|/, "").replace(/\|\s*$/, "");
    if (!line.trim()) { header = null; continue; }
    const parts = line.split(line.includes("\t") ? "\t" : /[,;|]/).map((c) => c.trim());
    const phones = phonesIn(line);
    if (!phones.length) {
      const foreign = parts.find(looksLikePhone);
      if (foreign) phones.push(foreign);   // הדוח יגיד שהוא לא תקין
      else {
        const head = headerOf(parts);
        header = head ?? header;
        const alone = parts.filter(Boolean).length === 1 && line.length <= 60 && !REQUEST_LINE.test(line) ? tidyName(line) : "";
        lines.push({ bare: [], name: !head && /\p{L}/u.test(alone) ? alone : "" });
        if (/\d(?:[\s\-.]?\d){8,}/.test(line)) unread.push(line.trim().slice(0, 80));
        continue;
      }
    }
    const o: Omit<RawRow, "phone"> = {};
    const put = (f: "name" | "office" | "city" | "email" | "notes", v: string) => {
      if (v && !o[f]) o[f] = v.slice(0, f === "notes" ? 2000 : f === "city" ? 80 : 160);
    };
    const cells = parts.map((c) => {
      const bare = tidyName(phones.reduce((t, ph) => t.replace(ph, " "), c));
      return { bare, phoneOnly: !bare && phones.some((ph) => c.includes(ph)), index: /^\d{1,4}[.)]?$/.test(c) };
    });
    if (header && parts.length > 1) {
      cells.forEach(({ bare }, n) => {
        const f = header![n];
        if (f === "phone") put("name", bare);   // "דנה 050-..." בתוך עמודת הטלפון
        else if (f && (FIELDS as readonly string[]).includes(f)) put(f as "name", bare);
        else if (bare) (o.extra ??= []).push({ k: (f || `עמודה ${n + 1}`).slice(0, 60), v: bare.slice(0, 500) });
      });
    } else {
      const free = cells.filter((c, n) => !c.phoneOnly && !(n === 0 && c.index) && !EMAIL.test(c.bare)).map((c) => c.bare);
      (["name", "office", "city"] as const).forEach((f, n) => put(f, free[n] ?? ""));
      put("email", cells.find((c) => EMAIL.test(c.bare))?.bare ?? "");
    }
    const added = phones.map((phone): RawRow => ({ phone, ...o }));
    rows.push(...added);
    lines.push({ bare: Object.keys(o).length ? [] : added, name: "" });
  }
  twoLineNames(lines);
  return { rows: rows.slice(0, 5000), unread };
}

/** כרטיסי אנשי קשר (‎.vcf‎): FN / ORG / TEL בכל כרטיס, כולל קידוד quoted-printable של אנדרואיד */
export function rowsFromVcard(text: string): RawRow[] {
  const unqp = (v: string) => {
    try { return decodeURIComponent(v.replace(/%/g, "%25").replace(/=([0-9A-F]{2})/gi, "%$1")); } catch { return v; }
  };
  return String(text || "").replace(/\r?\n[ \t]/g, "")
    // שבירת שורה של quoted-printable, רק בשדה כזה: גם תמונה ב-base64 נגמרת ב-"="
    .replace(/^[^:\r\n]*QUOTED-PRINTABLE[^:\r\n]*:(?:.*=\r?\n)*.*$/gim, (m) => m.replace(/=\r?\n/g, "")).split(/END:VCARD/i).flatMap((card) => {
    const field = (key: string) => [...card.matchAll(new RegExp(`^(?:[\\w-]+\\.)?${key}((?:;[^:\\r\\n]*)?):(.*)$`, "gim"))]
      .map((m) => cleanLine(/QUOTED-PRINTABLE/i.test(m[1]) ? unqp(m[2]) : m[2]).replace(/\\([,;])/g, "$1").trim()).filter(Boolean);
    const name = field("FN")[0], office = field("ORG")[0]?.replace(/;+/g, " ").trim();
    return field("TEL").map((tel) => {
      const o: RawRow = { phone: tel.replace(/^tel:/i, "") };
      if (name) o.name = name.slice(0, 120);
      if (office) o.office = office.slice(0, 160);
      return o;
    });
  }).slice(0, 5000);
}

/** קלט הכלי של קריאת תמונה ← שורות: רק מה שנראה כמו טלפון, ורק ארבעת השדות */
export function rowsFromScan(input: unknown): RawRow[] {
  const list = (input as { contacts?: unknown[] } | null)?.contacts;
  if (!Array.isArray(list)) return [];
  return list.flatMap((c) => {
    const r = (c ?? {}) as Record<string, unknown>;
    const txt = (v: unknown, n: number) => (typeof v === "string" ? cleanLine(v).trim().slice(0, n) : "");
    // "טל: 050-..." או מספר זר: המספר נשלף, ומה שלא ישראלי נספר בדוח כלא תקין
    const raw = txt(r.phone, 60);
    const phone = phonesIn(raw)[0] ?? raw.match(/\+?\d(?:[\s\-.()/]*\d){8,}/)?.[0];
    if (!phone) return [];
    const o: RawRow = { phone };
    const name = txt(r.name, 120), office = txt(r.office, 160), city = txt(r.city, 80);
    if (name && !looksLikePhone(name)) o.name = name;
    if (office) o.office = office;
    if (city) o.city = city;
    return [o];
  }).slice(0, 1000);
}

/** מתי נשמרה רשימה שמחכה לאישור - מתוך שם הקובץ בדלי (<זמן>[-אותיות].json) */
export const stashTime = (name: unknown) => Number(String(name ?? "").replace(/\D/g, "")) || 0;

const KIND_HE: Record<string, string> = {
  ok: "ייכנסו", in_file: "כפולים ברשימה", invalid: "מספר לא תקין", suppressed: "ברשימת \"לא לפנות\"",
  agent: "כבר יועצים במערכת", staff: "צוות ההטמעה", prospect: "כבר מתעניינים", raw: "כבר במאגר",
};

export type ImportReport = {
  total?: number; counts?: Record<string, number>; fill?: number;
  issues?: { kind?: string; name?: string; phone?: string }[];
};

/** הדוח לפני האישור, בשפה של וואטסאפ. ‏readBack - איך המספרים והשמות נקראו, כדי שתוכל להשוות לפני "כן" */
export function importReportText(fileName: string, report: ImportReport, mapped: Partial<Record<string, string>>, extraCols: string[] = [], readBack?: { title: string; rows: RawRow[]; max: number }): string {
  const counts = report.counts || {};
  const fill = Number(report.fill) || 0;
  const lines = Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `- ${n} ${KIND_HE[k] || k}`);
  if (fill) lines.push(`- ${fill} מהמספרים שכבר במאגר יקבלו מהרשימה פרטים שחסרים להם`);
  // "מי מהם כבר קיים?" היא השאלה הראשונה על כל רשימה - שמות, ולא רק מספר
  const known = (report.issues || []).filter((x) => ["raw", "prospect", "agent", "suppressed"].includes(String(x.kind)))
    .map((x) => x.name || x.phone).filter(Boolean);
  if (known.length) lines.push(`- הקיימים: ${known.slice(0, 20).join(", ")}${known.length > 20 ? ` ועוד ${known.length - 20}` : ""}`);
  if (readBack?.rows.length) {
    // הודעה נחתכת ב-4,096 תווים, והשאלה "להכניס למאגר?" היא בסוף: ההשוואה מתקצרת, לא השאלה
    const shown: string[] = [];
    let room = 2400;
    for (const r of readBack.rows.slice(0, readBack.max)) {
      const row = `- ${[r.phone, r.name, r.office, r.city].filter(Boolean).join(", ")}`.slice(0, 160);
      if ((room -= row.length + 1) < 0) break;
      shown.push(row);
    }
    lines.push("", `*${readBack.title}*`, ...shown);
    if (readBack.rows.length > shown.length) lines.push(`ועוד ${readBack.rows.length - shown.length}`);
  }
  const cols = Object.entries(mapped).map(([k, v]) => `${({ phone: "טלפון", name: "שם", office: "משרד", city: "עיר", email: "מייל", notes: "הערות" } as Record<string, string>)[k] || k}: ${v}`);
  return [
    `*${fileName || "הרשימה"}* - ${report.total ?? 0} שורות`,
    [cols.length ? `זיהיתי עמודות: ${cols.join(", ")}` : "",
      extraCols.length ? `עמודות נוספות שיישמרו בכרטיס כמו שהן: ${extraCols.join(", ")}. אם אחת מהן היא העיר או המשרד - עדיף להעלות באזור ההטמעה, שם אפשר לבחור.` : ""]
      .filter(Boolean).join("\n"),
    ...lines,
    "",
    counts.ok
      ? "להכניס למאגר? כתבי \"כן\" ומאיפה הגיעו המספרים (למשל: \"כן, רשימת משתתפי הכנס\")."
      : fill
      ? "אין כאן מספרים חדשים, אבל אפשר להשלים את הפרטים החסרים. כתבי \"כן\" ומאיפה הגיעו המספרים."
      : "אין כאן מספרים חדשים להכנסה.",
  ].filter((l, i) => l || i > 2).join("\n");
}
