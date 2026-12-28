// הוספת תמונות מכרטיס הנכס ב-CRM: ההעלאה, הכתיבה מחדש מהמסד והניקוי בכשל.
//   node scripts/property_capture_test.mjs
import { readFileSync } from "node:fs";

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok || detail === undefined ? "" : " - " + JSON.stringify(detail)}`);
  if (!ok) failed++;
};

const src = readFileSync("assets/crm.js", "utf8");
const a = src.indexOf("const captureInputs = {};");
const b = src.indexOf("async function unshareProperty");
if (a < 0 || b < 0) { console.error("✗ הפונקציות לא נמצאו ב-crm.js"); process.exit(1); }
const fnSrc = src.slice(a, b);

function setup({ fresh = [], readError = null, updateError = null, uploadError = null, editing = null, busyImages = [] } = {}) {
  const log = { uploads: [], removed: [], updates: [], toasts: [], reloads: 0, clicks: 0 };
  const store = {
    upload: async (name, blob) => { log.uploads.push(name); return { error: uploadError }; },
    getPublicUrl: (name) => ({ data: { publicUrl: "https://x/" + name } }),
    remove: (names) => { log.removed.push(...names); return Promise.resolve({}); },
  };
  const sb = {
    storage: { from: () => store },
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { images: fresh }, error: readError }) }) }),
      update: (patch) => ({ eq: async () => { log.updates.push(patch); return { error: updateError }; } }),
    }),
  };
  let input = null;
  const document = {
    createElement: () => (input = { style: {}, setAttribute(k, v) { this[k] = v; }, files: [], click() { log.clicks++; }, set value(v) { this.files = []; } }),
    body: { appendChild() {} },
  };
  const env = {
    sb, document, IMAGES_BUCKET: "bucket", MAX_IMAGES: 8,
    photoFileToSlot: async (f) => { if (f.bad) throw new Error("decode"); return ({ blob: { type: "image/jpeg" }, origBlob: { type: "image/jpeg" } }); }, uploadPhotoSlot: async () => { if (uploadError) throw uploadError; log.uploads.push("ag1/p1/uuid.jpg"); return { name: "ag1/p1/uuid.jpg", url: "https://x/ag1/p1/uuid.jpg", origDone: Promise.resolve() }; },
    photoAutoOn: () => true, photoEditorReady: async () => true,
    imageBlobExt: () => "jpg", imageBlobType: () => "image/jpeg", photoOrigPath: (p) => p.replace(/\/([^/]+)$/, "/orig/$1"),
    crypto: { randomUUID: () => "uuid" },
    showToast: (m) => log.toasts.push(m), heErr: (e) => e.message,
    loadProperties: async () => { log.reloads++; },
    actionLabel: () => "צילום", setActionLabel() {},
    editingPropertyId: editing, matchMedia: () => ({ matches: false }),
  };
  const names = Object.keys(env);
  const mod = new Function(...names, fnSrc + "; return { addPropertyPhotos, pickPropertyPhotos, uploadPropertyPhotos, inputs: captureInputs };")(...names.map((n) => env[n]));
  return { mod, log, getInput: () => input };
}

const p = { id: "p1", images: ["u1"] };
let t = setup({ fresh: ["u1", "u2"] });
await t.mod.uploadPropertyPhotos(p, [{}], "ag1");
check("התמונה עולה לתיקיית הסוכן/ת והנכס", t.log.uploads[0] === "ag1/p1/uuid.jpg", t.log.uploads);
check("הכתובת מצורפת לסוף הגלריה שנקראה מחדש מהמסד", JSON.stringify(t.log.updates[0]) === JSON.stringify({ images: ["u1", "u2", "https://x/ag1/p1/uuid.jpg"] }), t.log.updates);
check("הרשימה נטענת מחדש והודעה אומרת כמה תמונות", t.log.reloads === 1 && /3 מתוך 8/.test(t.log.toasts[0]), t.log);

t = setup({ fresh: Array(8).fill("u") });
let err = null;
await t.mod.uploadPropertyPhotos(p, [{}], "ag1").catch((e) => (err = e));
check("גלריה מלאה במסד (כרטיס ישן): שגיאה, בלי כתיבה, והקובץ שעלה נמחק", err && !t.log.updates.length && t.log.removed.includes("ag1/p1/uuid.jpg"), t.log);

t = setup({ updateError: { message: "rls" } });
err = null;
await t.mod.uploadPropertyPhotos(p, [{}], "ag1").catch((e) => (err = e));
check("כתיבה שנדחתה: שגיאה והקובץ שעלה נמחק", err && err.message === "rls" && t.log.removed.includes("ag1/p1/uuid.jpg"), t.log);

t = setup({ readError: { message: "net" } });
err = null;
await t.mod.uploadPropertyPhotos(p, [{}], "ag1").catch((e) => (err = e));
check("קריאה שנכשלה: אין כתיבה (לא דורסים בעיוורון) והקובץ נמחק", err && !t.log.updates.length && t.log.removed.length === 2, t.log);

t = setup({ uploadError: { message: "quota" } });
err = null;
await t.mod.uploadPropertyPhotos(p, [{}], "ag1").catch((e) => (err = e));
check("העלאה שנכשלה: שגיאה ואין כתיבה", err && err.message === "quota" && !t.log.updates.length);

t = setup({ editing: "p1" });
t.mod.addPropertyPhotos(p, {}, "ag1");
check("נכס פתוח בעריכה: לא נפתחת מצלמה, יש הסבר", t.log.clicks === 0 && t.log.toasts.length === 1);

t = setup();
t.mod.addPropertyPhotos({ id: "p1", images: Array(8).fill("u") }, {}, "ag1");
check("גלריה מלאה: לא נפתחת מצלמה", t.log.clicks === 0 && t.log.toasts.length === 1);

t = setup();
t.mod.addPropertyPhotos(p, {}, "ag1");
const gallery = t.mod.inputs.gallery;
check("במחשב: ישר לבורר קבצים, כמה יחד ובלי capture", t.log.clicks === 1 && gallery.multiple === true && !gallery.capture && gallery.accept === "image/*");
t.mod.pickPropertyPhotos("camera", p, {}, "ag1");
const camera = t.mod.inputs.camera;
check("מצלמה: capture=environment, והלחיצה בתוך אותה פעולה", t.log.clicks === 2 && camera.capture === "environment" && !camera.multiple);

t = setup({ fresh: ["u1"] });
await t.mod.uploadPropertyPhotos(p, [{}, { bad: true }, {}], "ag1");
check("כמה תמונות: כתיבה אחת, ותמונה פגומה מדולגת ונאמרת", t.log.updates.length === 1 && t.log.updates[0].images.length === 3 && /2 תמונות נוספו.*תמונה אחת לא עלתה/.test(t.log.toasts[0]), t.log);

t = setup({ fresh: Array(7).fill("u") });
await t.mod.uploadPropertyPhotos({ id: "p1", images: Array(6).fill("u") }, [{}, {}, {}], "ag1");
check("יותר מהמקום: נכנס מה שיש לו מקום, העודף שעלה נמחק ונאמר", t.log.uploads.length === 2 && t.log.updates[0].images.length === 8 && t.log.removed.length === 2 && /2 תמונות לא נכנסו/.test(t.log.toasts[0]), t.log);

t = setup({ fresh: Array(7).fill("u") });
await t.mod.uploadPropertyPhotos({ id: "p1", images: Array(7).fill("u") }, [{ bad: true }, {}], "ag1");
check("תמונה פגומה אינה תופסת את המקום של התמונה שאחריה", t.log.updates[0].images.length === 8 && !/לא נכנסה/.test(t.log.toasts[0]), t.log);
check("עריכת הנכס חסומה בזמן שהתמונות שלו עולות", /function openEditProperty\([^\n]*\n[^\n]*\n  if \(captureBusy === /.test(src));

check("האריח בכרטיס: רק לנכס של הסוכן/ת, לא בתצוגת משרד", /!officeView && \(!p\.agent_id \|\| p\.agent_id === agentId\)\)\{\s*addQuickAction\(actions, \{\s*label:'הוספת תמונות', icon:'camera'[\s\S]{0,260}addPropertyPhotos/.test(src));
check("האייקון קיים", /\n  camera: +'<path/.test(src));
check("הטופס והצילום חולקים את photoFileToSlot", (src.match(/photoFileToSlot\(/g) || []).length >= 3);
check("אין מקף ארוך בטקסט החדש", !/[—–]/.test(fnSrc.replace(/\/\*[\s\S]*?\*\//g, "")));

if (failed) { console.error(`\nנכשלו ${failed}`); process.exit(1); }
console.log("\n✓ תמונות מכרטיס הנכס: כל הבדיקות עברו");
