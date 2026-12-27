// ============================================================================
// csm-raw-file.ts — רשימת טלפונים מקובץ שנשלח לגבריאלה של ההטמעה (Excel / CSV / טקסט)
//
// טהור: מקבל טבלה (שורות של תאים) ומחזיר שורות למאגר { phone, name, office, city, email, notes }.
// הקריאה של הקובץ עצמו (xlsx) ב-csm-chat.ts. אותה התאמת כותרות של האזור (CSM_RAW_GUESS ב-
// assets/csm-prospecting.js) - כותרת חדשה נכנסת לשניהם. docs/csm-adoption.md, "מאגר טלפונים".
// ============================================================================

import { phoneKey } from "./hebrew-name.ts";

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

// סימני כיווניות שוואטסאפ ואקסל מוסיפים סביב מספרים, ומקפים שאינם "-"
const cleanLine = (l: string) => l.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\u00a0/g, " ")
  // מקף ארוך בין ספרות הוא מפריד במספר; בתוך שם הוא נשאר
  .replace(/(?<=\d)\s?[\u2010-\u2015\u2212]\s?(?=\d)/g, "-");
// שורה של רשימה קצרה: מעבר ל-500 תווים זה כבר לא איש קשר, והתקרה מגבילה את עלות הביטויים בקובץ גדול
const linesOf = (text: string) => String(text || "").split(/\r?\n/).map((l) => cleanLine(l.slice(0, 500))).filter((l) => l.trim());
// טלפון ישראלי בכל מקום בשורה: נייד / 07x (10 ספרות) או קו קבוע (9), עם 972 או בלי, עם מפרידים בין הספרות
const PHONE_IN_LINE = /(?<!\d)(?:\+?972[\s\-.()]{0,3}\(?0?\)?|\(?0)[\s\-.()]{0,3}(?:[57](?:[\s\-.()]{0,3}\d){8}|[234689](?:[\s\-.()]{0,3}\d){7})(?!\d)/g;

const DATE_LIKE = /\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/g;
/** רצף של 9 ספרות ומעלה שאינו טלפון ישראלי (וגם לא תאריך): נכנס לדוח כ"לא תקין", ולא נעלם */
const strangeNumber = (s: string): string | null =>
  (s.replace(DATE_LIKE, " ").match(/\+?\d[\d\s\-.()/]{7,}\d/g) ?? []).find((x) => x.replace(/\D/g, "").length >= 9) ?? null;

// שורה שהיא בקשה או מקור ("תוסיפי למאגר מקבוצת...") ולא שם של איש קשר
const REQUEST_LINE = /תוסיפי|תכניסי|תעלי|להוסיף|להכניס|להעלות|למאגר|במאגר|רשימה|מקבוצת|בבקשה|תבדקי|תסדרי/;

/** מה שנשאר בתא אחרי הטלפון: בלי מספר שורה, תבליט או מקף תלוי. תא של ספרות בלבד אינו שם */
const cellText = (c: string) => {
  const t = c.replace(/^[\s\-\u2013\u2014:•*|]+|[\s\-\u2013\u2014:•*|]+$/g, "").replace(/^\d{1,4}[.)]\s*/, "").trim();
  return /[^\d\s.\-()]/.test(t) ? t : "";
};

/**
 * טקסט חופשי (הודעה, ‎.txt‎ או טבלה שהודבקה): שורה לכל מספר, והטלפון בכל מקום בשורה. מה שסביבו, לפי הסדר:
 * שם, משרד, עיר. שני טלפונים בשורה - שתי שורות עם אותו שם. כרטיס בשתי שורות (שם, ומתחתיו מספר) נקרא
 * רק כשרוב הרשימה בנויה כך, כדי שכותרת ("בלי שמות") לא תהפוך לשם של המספר שמתחתיה.
 */
export function rowsFromText(text: string): RawRow[] {
  const parsed = linesOf(text).map((line) => {
    let phones: string[] = line.match(PHONE_IN_LINE) ?? [];
    let rest = line.replace(PHONE_IN_LINE, "\t");
    if (!phones.length) {
      const odd = strangeNumber(line);
      if (odd) { phones = [odd]; rest = line.replace(odd, "\t"); }
    }
    return { phones: phones.map((p) => p.trim()), parts: rest.split(/[,\t;|]/).map(cellText).filter(Boolean) };
  });
  const bare = parsed.map((p, i) => p.phones.length && !p.parts.length ? i : -1).filter((i) => i >= 0);
  // כרטיס בשתי שורות: הכיוון (שם מעל המספר או מתחתיו) נקבע פעם אחת לכל הרשימה, אחרת כל שם זז למספר השכן
  const nameAt = (i: number, step: number) => {
    const q = parsed[i + step];
    return q && !q.phones.length && q.parts.length === 1 && q.parts[0].length <= 60 && !REQUEST_LINE.test(q.parts[0]) ? q.parts : null;
  };
  const above = bare.filter((i) => nameAt(i, -1)).length, below = bare.filter((i) => nameAt(i, 1)).length;
  // שוויון עם שורה בשני הקצוות (הקדמה לפני הרשימה) אינו ניתן להכרעה: עדיף בלי שמות מאשר שם של מישהו אחר
  const step = above > below ? -1 : below > above ? 1 : !nameAt(bare[0] ?? 0, -1) ? 1 : 0;
  const twoLine = step !== 0 && bare.length >= 2 && Math.max(above, below) > bare.length * 0.6;
  return parsed.flatMap((p, i) => {
    const parts = twoLine && !p.parts.length ? nameAt(i, step) ?? p.parts : p.parts;
    return p.phones.map((phone) => {
      const o: RawRow = { phone };
      if (parts[0]) o.name = parts[0].slice(0, 120);
      if (parts[1]) o.office = parts[1].slice(0, 160);
      if (parts[2]) o.city = parts[2].slice(0, 80);
      return o;
    });
  }).slice(0, 5000);
}

const OUTCOME_WORDS = /לא ענ|ניתק|ענה|ענתה|אין מענה|תפוס|עסוק|לחזור|יחזור|תחזור|לא רלוונטי|שגוי|מעוניינ|מעוניין|מתעניין|מתעניינת|לא לפנות|ביקש|הודעה|דיברתי|לא זמינ/;
// בקשה על המספרים שאינה "להכניס" או "לבדוק מי קיים" - שייכת למודל
const OTHER_REQUEST = /תזכור|תזכיר|תסמני|לסמן|סמני|(?:תעדכני|לעדכן)(?!.*מאגר)|תשלחי|לשלוח|תמחקי|למחוק|תתקשרי|לא לפנות/;

/**
 * האם ההודעה היא **רשימה להעלאה** ולא דיווח או בקשה אחרת. רשימה כזו לא עוברת במודל (53 מספרים = 53
 * קריאות לכלי, שנחתכו ב-max_tokens). בספק - למודל: חמישה מספרים שונים ומעלה, רוב השורות בצורת איש קשר
 * (עד שני מספרים ומעט טקסט), רק מיעוט עם תוצאת שיחה, והטקסט שליד המספרים אינו אותו משפט שחוזר.
 */
export function isPhoneList(text: string, rows: RawRow[] = rowsFromText(text)): boolean {
  if (new Set(rows.map((r) => phoneKey(r.phone))).size < 5 || OTHER_REQUEST.test(proseAround(text))) return false;
  const withPhone = linesOf(text).filter((l) => l.match(PHONE_IN_LINE));
  const contact = withPhone.filter((l) => l.match(PHONE_IN_LINE)!.length <= 2 && l.replace(PHONE_IN_LINE, "").trim().length <= 80);
  if (contact.length < withPhone.length * 0.7 || contact.length < 3) return false;
  // משפט (שלוש מילים ומעלה) שחוזר ליד המספרים; שם משרד שחוזר ("רימקס") הוא רשימה
  const names = rows.map((r) => r.name).filter((n) => n && n.split(/\s+/).length >= 3);
  if (names.length >= 5 && new Set(names).size < names.length / 2) return false;
  return withPhone.filter((l) => OUTCOME_WORDS.test(l)).length <= withPhone.length / 3;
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

/** המילים שלה סביב הרשימה ("תוסיפי, זה מקבוצת טבריה") - נשמרות בהיסטוריה, כי המקור כתוב שם */
export function proseAround(text: string): string {
  return linesOf(text).filter((l) => !l.match(PHONE_IN_LINE)).join(" ").trim().slice(0, 600);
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
    const phone = raw.match(PHONE_IN_LINE)?.[0].trim() ?? strangeNumber(raw);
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
  ok: "ייכנסו", in_file: "כפולים בקובץ", invalid: "מספר לא תקין", suppressed: "ברשימת \"לא לפנות\"",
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
  if (fill) lines.push(`- ${fill} מהמספרים שכבר במאגר יקבלו מהקובץ פרטים שחסרים להם`);
  // "מי מהם כבר קיים?" היא השאלה הראשונה על כל רשימה - שמות, ולא רק מספר
  const known = (report.issues || []).filter((x) => ["raw", "prospect", "agent", "suppressed"].includes(String(x.kind)))
    .map((x) => x.name || x.phone).filter(Boolean);
  if (known.length) lines.push(`- הקיימים: ${known.slice(0, 20).join(", ")}${known.length > 20 ? ` ועוד ${known.length - 20}` : ""}`);
  if (readBack?.rows.length) {
    lines.push("", `*${readBack.title}*`,
      ...readBack.rows.slice(0, readBack.max).map((r) => `- ${[r.phone, r.name, r.office, r.city].filter(Boolean).join(", ")}`));
    if (readBack.rows.length > readBack.max) lines.push(`ועוד ${readBack.rows.length - readBack.max}`);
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
