/* ============================================================================
   שם השוק ב-HTML של השרת
   ----------------------------------------------------------------------------
   עד 16.12.2026 ה-HTML הקבוע נשאר "עפולה והעמק", ו-assets/market-text.js
   החליף אותו בדפדפן. סורק שקרא את /tiberias ראה את עפולה. ההחלטה התהפכה
   לשוק חי שאינו ברירת המחדל: אותם סימוני data-market-* נכתבים כאן, לפני
   שהתשובה יוצאת. הקבצים הסטטיים נשארים עפולה, ולכן / ו-/afula אינם משתנים.
   שוק שאינו חי נשאר על המעטפת שלו (market-soon), בלי ההחלפה.

   docs/regional-pages.md.
   ========================================================================== */

export type MarketCopy = {
  label: string;
  city?: string;
  path?: string;
  live: boolean;
  isDefault: boolean;
};

const OLD_LABELS = /עפולה והסביבה|עפולה והעמק/g;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/* תגית שלמה, גם כשהיא נשברת על כמה שורות. [^>] כולל ירידת שורה. */
function eachTag(html: string, marker: string, fn: (tag: string) => string): string {
  const re = new RegExp(`<[^>]*\\b${marker}\\b[^>]*>`, "g");
  return html.replace(re, (tag) => fn(tag));
}

function fillText(html: string, marker: string, value: string): string {
  const safe = esc(value);
  const re = new RegExp(
    `(<([a-zA-Z0-9]+)\\b[^>]*\\b${marker}\\b[^>]*>)([^<]*)(</\\2>)`,
    "g",
  );
  return html.replace(re, (_m, open, _tag, _text, close) => `${open}${safe}${close}`);
}

function rewriteNamed(tag: string, names: string, map: (value: string) => string): string {
  let out = tag;
  for (const name of names.split(/\s+/)) {
    if (!name || !/^[A-Za-z_:][-A-Za-z0-9_:]*$/.test(name)) continue;
    const attr = new RegExp(`(\\b${name}=")([^"]*)(")`);
    out = out.replace(attr, (_m, a, v, b) => `${a}${map(v)}${b}`);
  }
  return out;
}

export function applyMarketCopy(html: string, m: MarketCopy): string {
  if (!m.live || m.isDefault) return html;
  const label = m.label;
  const city = m.city || label;
  let out = fillText(html, "data-market-label", label);
  out = fillText(out, "data-market-city", city);
  out = fillText(out, "data-gab-city", city);
  out = eachTag(out, "data-market-aria", (tag) => {
    const names = /data-market-aria="([^"]*)"/.exec(tag);
    return names ? rewriteNamed(tag, names[1], (v) => v.replace(OLD_LABELS, label)) : tag;
  });
  out = eachTag(out, "data-market-city-attrs", (tag) => {
    const names = /data-market-city-attrs="([^"]*)"/.exec(tag);
    return names ? rewriteNamed(tag, names[1], (v) => v.replace(/עפולה/g, city)) : tag;
  });
  out = eachTag(out, "data-market-placeholder", (tag) =>
    tag.replace(/(\bplaceholder=")([^"]*)(")/, (_m, a, v, b) => `${a}${v.replace(/עפולה/g, city)}${b}`));
  out = out.replace(
    /(<span\b[^>]*\bid="heroCityName"[^>]*>)([^<]*)(<\/span>)/,
    (_m, a, _t, b) => `${a}${esc(label)}${b}`,
  );
  out = out.replace(/כל עפולה והעמק/g, `כל ${label}`);
  /* alternateName ב-JSON-LD של הארגון. שאר הבלוק (כתובת החברה, רשימת
     השווקים) נשאר. / ו-/afula לא מגיעים לכאן. */
  out = out.replace(/("alternateName"\s*:\s*\[[^\]]*\])/g, (block) => block.replace(OLD_LABELS, label));
  out = eachTag(out, "data-market-default-only", (tag) =>
    /\bhidden\b/.test(tag) ? tag : tag.replace(/>$/, " hidden>"));
  /* הלוגו בכותרת ובפוטר. שאר הקישורים ל-/ נשארים. / ו-/afula לא מגיעים לכאן. */
  if (m.path && m.path.startsWith("/") && m.path !== "/") {
    const home = esc(m.path);
    out = out
      .replace(/<a href="\/" class="logo"/, `<a href="${home}" class="logo"`)
      .replace(/<a href="\/" class="footer-logo"/, `<a href="${home}" class="footer-logo"`);
  }
  return out;
}
