// טלפונים נוספים והערה לטלפון בכרטיס לקוח/ה (ב9)
//   node scripts/client_extra_phones_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "✓" : "✗"} ${name}`); if (!ok) failed++; };
const crm = readFileSync("assets/crm.js", "utf8");
const html = readFileSync("crm.html", "utf8");
const mig = readFileSync("supabase/migrations/20280305090000_client_extra_phones.sql", "utf8");

check("הטופס: הערה לטלפון ומקום לטלפונים נוספים", ["clPhoneNote", "clExtraPhones", "clAddPhone"].every((id) => html.includes(`id="${id}"`)));
check("השמירה שולחת את שני השדות, עם גיבוי לעמודה חסרה",
  /phone_note: document\.getElementById\('clPhoneNote'\)/.test(crm) && /extra_phones: collectClientPhones\(\)/.test(crm)
  && /clientPhonesColumnMissing\(error\)\)\{ delete payload\.phone_note; delete payload\.extra_phones/.test(crm));
check("העמודה החסרה מזוהה", /clientPhonesColumnMissing/.test(crm)
  && new Function("error", crm.match(/function clientPhonesColumnMissing[\s\S]*?\n\}/)[0] + "; return clientPhonesColumnMissing(error)")({ code: "PGRST204", message: "Could not find the 'extra_phones' column" }));
check("הטופס מאופס ונטען בעריכה", /renderClientPhones\(null\)/.test(crm) && /renderClientPhones\(c\)/.test(crm));
check("חיפוש וכרטיס כוללים את הנוספים", /c\.phone_note,/.test(crm) && /clientExtraPhoneLinks\(c\)/.test(crm));
check("המסד: תקרת שלושה, בלי מעורבות בכפילויות", /client_phones_limit/.test(mig) && />\s*3/.test(mig) && !/phone_tail9/.test(mig.replace(/--.*$/gm, "")));
check("הטריגר מנקה לפני כתיבה", /before insert or update of phone, phone_note, extra_phones/.test(mig));
process.exit(failed ? 1 : 0);
