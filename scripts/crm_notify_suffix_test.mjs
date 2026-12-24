/**
 * סיומת כפתור התבנית של ניהול ההתראות.
 * תבנית ההתראות המתועדת עם לוכסן בסוף הבסיס; תבנית התזכורות בלי ראיה מספקת.
 *
 *     node scripts/crm_notify_suffix_test.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

let failed = 0;
const check = (name, ok, detail) => {
  console.log((ok ? '✓ ' : '✗ ') + name + (ok || detail === undefined ? '' : ' - ' + detail));
  if (!ok) failed++;
};

const push = read('supabase/functions/notification-push/index.ts');
const reminders = read('supabase/functions/agent-reminders/index.ts');
const waSend = read('supabase/functions/_shared/wa-send.ts');
const wa = read('supabase/functions/whatsapp-webhook/whatsapp.ts');
const voice = read('supabase/functions/twilio-voice/index.ts');
const setup = read('docs/whatsapp-setup.md');

check('בסיס תבנית ההתראות מתועד עם לוכסן בסוף',
  setup.includes('https://shuknadlan.co.il/` (‏Meta מוסיפה `{{1}}` בסוף)')
  || setup.includes('כתובת האתר | `https://shuknadlan.co.il/`'));
check('כפתור ניהול ההתראות שולח סיומת בלי לוכסן',
  push.includes('prefsPath.replace(/^\\//, "")'));
check('click_tokens נשאר על הנתיב עם לוכסן',
  push.includes('withClick(`/crm?goto=${MANAGE_ACC}`, "notif_prefs")')
  && push.includes('clickRecords({ kind: "single", path: prefsPath, label: "" })'));
check('תקציר לידים כבר שולח בלי לוכסן', push.includes('path.replace(/^\\//, "")'));
check('NOTIFY_BUTTON בלי לוכסן', waSend.includes('const NOTIFY_BUTTON = "crm?goto=accNotifPrefs"'));
check('sendNotifyTemplate מסיר לוכסן מוביל',
  wa.includes('String(urlSuffix || "").replace(/^\\/+/, "")'));
check('תבנית השיחה מסירה לוכסן מוביל',
  voice.includes('(suffix || withClick("/crm?goto=accClients", "call")).replace(/^\\//, "")'));
check('סיומת תבנית התזכורות נשארת עם לוכסן',
  reminders.includes('withClick(`/crm?goto=${MANAGE_ACC}`, "notif_prefs")')
  && !reminders.includes('MANAGE_ACC}`, "notif_prefs").replace'));

if (failed) {
  console.error('נכשלו ' + failed);
  process.exit(1);
}
console.log('עבר');
