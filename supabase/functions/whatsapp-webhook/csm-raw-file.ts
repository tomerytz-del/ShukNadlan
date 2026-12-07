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

/** טקסט חופשי (הודעה או ‎.txt‎): שורה לכל מספר, ואחריו בפסיקים שם, משרד ועיר */
export function rowsFromText(text: string): RawRow[] {
  return String(text || "").split(/\r?\n/).map((l) => l.split(/[,\t;]/).map((s) => s.trim()))
    .filter((p) => looksLikePhone(p[0]))
    .map((p) => {
      const o: RawRow = { phone: p[0] };
      if (p[1]) o.name = p[1].slice(0, 120);
      if (p[2]) o.office = p[2].slice(0, 160);
      if (p[3]) o.city = p[3].slice(0, 80);
      return o;
    }).slice(0, 5000);
}

const KIND_HE: Record<string, string> = {
  ok: "ייכנסו", in_file: "כפולים בקובץ", invalid: "מספר לא תקין", suppressed: "ברשימת \"לא לפנות\"",
  agent: "כבר יועצים במערכת", staff: "צוות ההטמעה", prospect: "כבר מתעניינים", raw: "כבר במאגר",
};

/** הדוח לפני האישור, בשפה של וואטסאפ */
export function importReportText(fileName: string, report: { total?: number; counts?: Record<string, number>; fill?: number }, mapped: Partial<Record<string, string>>, extraCols: string[] = []): string {
  const counts = report.counts || {};
  const fill = Number(report.fill) || 0;
  const lines = Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `- ${n} ${KIND_HE[k] || k}`);
  if (fill) lines.push(`- ${fill} מהמספרים שכבר במאגר יקבלו מהקובץ פרטים שחסרים להם`);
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
