// ניתוב המודל בלי קריאה ל-API. הריצה ששולחת בקשות אמיתיות נשארת ידנית
// (scripts/gabriela_model_eval.ts, confirm=כן).
//   node --experimental-strip-types scripts/gabriela_model_route_test.ts
import { readFileSync } from "node:fs";
import {
  GABRIELA_ROUTE_FLAG,
  GABRIELA_SONNET,
  resetRouteFlagCache,
  routeFlagOn,
  routeFlagValueOn,
  routeGabrielaModel,
} from "../supabase/functions/whatsapp-webhook/agent-model.ts";

const PROD = "claude-opus-5-5";
let failed = 0;

function eq(a: unknown, b: unknown, msg = "") {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    failed++;
    console.log(`FAIL ${msg}\n  expected ${JSON.stringify(b)}\n  got      ${JSON.stringify(a)}`);
  }
}

function route(text: string, extra: Record<string, unknown> = {}) {
  return routeGabrielaModel({ flagOn: true, productionModel: PROD, text, ...extra });
}

eq(routeFlagValueOn(0), false, "0");
eq(routeFlagValueOn(null), false, "null");
eq(routeFlagValueOn(""), false, "empty");
eq(routeFlagValueOn(1), true, "1");
eq(routeFlagValueOn("1"), true, "string 1");

eq(
  routeGabrielaModel({ flagOn: false, productionModel: PROD, text: "כמה נכסים פעילים יש לי?" }),
  { model: PROD, reason: "flag_off" },
  "flag off stays on the production model",
);

const simple = [
  "כמה נכסים פעילים יש לי?",
  "מה יש לי ביומן השבוע?",
  "יש לידים חדשים מהיום?",
  "מה המייל שלך?",
  "תזכיר לי מחר ב-10 בבוקר להתקשר לרונית",
  "האם יש ביד2 דירה למכירה בגבעת המורה בעפולה, 5 חדרים, עד מיליון ומאה?",
];
for (const text of simple) {
  eq(route(text), { model: GABRIELA_SONNET, reason: "simple" }, text);
}

const heavy: Array<[string, string]> = [
  ["כן", "continuation"],
  ["עפולה", "continuation"],
  ["2%", "continuation"],
  ["תכין הסכם בלעדיות למכירה לנכס בהנרקיס 7", "agreement_or_paid"],
  ["כמה עולה להפיק סרטון לנכס?", "agreement_or_paid"],
  ["תכין לי דוח cma לכתובת רוטשילד 1", "agreement_or_paid"],
  ["תוסיף נכס: דירת 4 חדרים למכירה בעפולה, רחוב הנרקיס 7", "write"],
  ["תוסיפי נכס בעפולה ברחוב הנרקיס", "write"],
  ["תעדכן את המחיר של הנכס בהנרקיס 7 ל-1.75 מליון", "write"],
  ["תעבירי את הנכס בהנרקיס לסטטוס משא ומתן", "write"],
  ["תכניסי ליומן פגישה עם רונית ביום שלישי", "write"],
  ["תרשמי את דנה כלקוחה שמחפשת 4 חדרים", "write"],
  ["תקבעי סיור ביום חמישי בשש", "write"],
  ["צרי מיניסייט לדנה עם שלושת הנכסים", "write"],
  ["צרי, בבקשה, מיניסייט לדנה", "write"],
  ["תשני את המחיר ל-1.9", "write"],
  // מהודעות אמיתיות, 13-20.12
  ["תערכי בבקשה \nמחיר שיווק 1,570,000", "write"],
  ["יש לי כאן ליד קונה שתקימי לי אותו בצנרת כמתעניינת בבית ברחוב שבזי", "write"],
  ["שלום גבריאלה תעלי לי את הנכס לאתר בבקשה עכשיו", "write"],
  ["תתקני את שם הרחוב בנכס בטבריה להורד", "write"],
  ["תצרפי את התמונות לנכס בבית שאן בבקשה עכשיו", "write"],
  ["תערוך את המחיר של הנכס בהנרקיס 7 בעפולה", "write"],
  ["*למכירה* דירת 4 חדרים בעפולה, קומה 2, מרפסת שמש, ממ\"ד, מחיר 1.2 מש\"ח", "write"],
  ["פתחי מיניסייט לרון עם הנכסים המתאימים לו", "write"],
  ["✍️למכירה דירה במורדות טבריה\n✍️4 חדרים, 2 מרפסות, 128 מטר בארנונה\n✍️מחיר 1.180.000₪", "write"],
  ["#למכירה_ברובע_יזרעאל_עפולה\nדירת 5 חדרים מרווחת ושמורה! כ-100 מ\"ר בנוי, מרפסת שמש", "write"],
  ["תחפשי דירה בעפולה ואז תבדקי מה נמכר ברחוב בשנה האחרונה", "multi_step"],
];
for (const [text, reason] of heavy) {
  eq(route(text), { model: PROD, reason }, text);
}

eq(
  route("כמה נכסים יש לי?", { hasImage: true }),
  { model: PROD, reason: "opus_required" },
  "image stays on production",
);
eq(
  route("כמה נכסים יש לי?", { limitedTools: true }),
  { model: PROD, reason: "opus_required" },
  "email and documents stay on production",
);
eq(
  route("כמה נכסים יש לי?", { sonnetFailed: true }),
  { model: PROD, reason: "sonnet_failure" },
  "sonnet failure returns to production",
);

const flagDb = (value: unknown, error = false) => ({
  from: () => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: value === undefined ? null : { value }, error: error ? { message: "x" } : null }),
      }),
    }),
  }),
});
resetRouteFlagCache();
eq(await routeFlagOn(flagDb(0), 1_000), false, "db off");
eq(await routeFlagOn(flagDb(1), 1_000 + 60_000), false, "cache holds off");
resetRouteFlagCache();
eq(await routeFlagOn(flagDb(1), 2_000), true, "db on");
resetRouteFlagCache();
eq(await routeFlagOn(flagDb(undefined, true), 3_000), false, "read error is off");
eq(await routeFlagOn(flagDb(1), 3_000), true, "read error is not cached");

const agent = readFileSync("supabase/functions/whatsapp-webhook/agent.ts", "utf8");
const migration = readFileSync("supabase/migrations/20271206100000_gabriela_sonnet_simple.sql", "utf8");
if (!agent.includes(GABRIELA_ROUTE_FLAG) && !agent.includes("routeFlagOn")) {
  failed++;
  console.log("FAIL agent.ts does not read the flag");
}
if (!agent.includes("GABRIELA_SONNET") && !agent.includes("routeGabrielaModel")) {
  failed++;
  console.log("FAIL agent.ts does not route");
}
if (!/WHATSAPP_BOT_MODEL/.test(agent)) {
  failed++;
  console.log("FAIL production model env was removed");
}
if (!migration.includes("'gabriela_sonnet_simple', 0")) {
  failed++;
  console.log("FAIL flag is not born off");
}
if (/on conflict \(key\) do update/i.test(migration)) {
  failed++;
  console.log("FAIL migration would overwrite a value someone already set");
}

if (failed) {
  console.log(`${failed} failed`);
  process.exit(1);
}
console.log("ok gabriela model route");
