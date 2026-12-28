// איזה כרטיס שמור מותר לחייב (‏_shared/saved-card.ts), מול תשובות בצורה שבתיעוד של מורנינג.
//   node --experimental-strip-types scripts/saved_card_test.ts
import { readFileSync } from "node:fs";
import { cardIdentity, pickCardToken } from "../supabase/functions/_shared/saved-card.ts";

let bad = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? "✓" : "✗"} ${name}`); if (!ok) bad++; };
const pay = (cardNum?: string, type = 3) => ({ type, cardNum });
const doc = (client: unknown, ...payment: unknown[]) => ({ client, payment });
const me = { clientId: "c-1", last4: "4242" };
const card = (o = {}) => ({ id: "t-1", externalKey: "c-1", number: "4242", status: 1, expires: "0129", cardType: 2, creationDate: 10, ...o });

check("זהות מהמסמך", JSON.stringify(cardIdentity(doc({ id: "c-1" }, pay("4242")))) === JSON.stringify(me));
check("בלי לקוח/ה, בלי ספרות, לא כרטיס, או שני כרטיסים = אין זהות",
  [doc({}, pay("4242")), doc({ id: "c-1" }, pay()), doc({ id: "c-1" }, pay("4242", 4)), doc({ id: "c-1" }),
    doc({ id: "c-1" }, pay("4242"), pay("1111")), null].every((d) => cardIdentity(d) === null));
check("הכרטיס שלי נמצא גם כשהראשון ברשימה של מישהו אחר",
  pickCardToken([card({ id: "x", externalKey: "c-2" }), card()], me, 21) === "t-1");
check("תשובה שלא סוננה (רק כרטיסים של אחרים) = לא מחייבים", pickCardToken([card({ externalKey: "c-2" })], me, 21) === null);
check("אותו/ה לקוח/ה וכרטיס אחר = לא מחייבים", pickCardToken([card({ number: "1111" })], me, 21) === null);
check("בלי מזהה לקוח/ה על הכרטיס = לא מחייבים", pickCardToken([card({ externalKey: undefined })], me, 21) === null);
check("נמחק, בוטל, פג או בלי סטטוס = לא מחייבים",
  [0, 3, 4, undefined].every((status) => pickCardToken([card({ status })], me, 21) === null));
check("נשמר פעמיים או הונפק מחדש = זה שנשמר עם התשלום",
  pickCardToken([card(), card({ id: "t-2", expires: "0134", creationDate: 20 })], me, 21) === "t-2");
check("אותן ספרות ומותג אחר = לא מנחשים", pickCardToken([card(), card({ id: "t-2", cardType: 3 })], me, 21) === null);
check("אין רשימה", pickCardToken(undefined, me, 21) === null && pickCardToken([], me, 21) === null);

const read = (f: string) => readFileSync(`supabase/functions/${f}`, "utf8");
const mo = read("_shared/morning.ts");
const br = read("billing-renew/index.ts");
check("החיפוש לפי הלקוח/ה והספרות, בלי email (שדה שאינו קיים ב-API)",
  /tokens\/search", \{\s*externalKey: who\.clientId, paymentNumber: who\.last4/.test(mo) && !/tokens\/search", \{[^}]*email/.test(mo));
check("billing-renew: הכרטיס לפי ההזמנה המקורית, ולא לפי contact_email",
  /cardForSubscription\(supabase, kind, row\[kind\.owner\]\)/.test(br) && !/findCardToken\([^)]*contact_email/.test(br) &&
  /\.is\("subscription_id", null\)/.test(br));
check("הספרות מ-/documents/payments/search (ב-/documents/search אין cardNum), ומסמך חסר אינו 'אין כרטיס'",
  /cardIdentity\(paid\.doc\)/.test(mo) && /"\/documents\/payments\/search", from, to/.test(mo) &&
  /ok: false, error: "original_document_not_found"/.test(mo));
for (const [fn, owner] of [["professional", "placement_id"], ["tier", "agent_id"], ["developer_plan", "developer_id"]]) {
  check(`claim של ${fn} מחזירה ${owner}`, br.includes(`claim: "claim_due_${fn}_renewals"`) && br.includes(`owner: "${owner}"`));
}
if (bad) { console.error(`\n${bad} נכשלו`); process.exit(1); }
