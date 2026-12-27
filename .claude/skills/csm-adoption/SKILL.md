---
name: csm-adoption
description: אזור ההטמעה של שוק נדל״ן (/csm) - מנהלת ההדרכות וההטמעה, שאינה סוכנת ואינה מנהלת פלטפורמה. csm_staff, csm_claim, current_is_csm, crm-csm.js, יומן השיחות והקלטות (csm_calls, csm_call_notes, תזכורת לחזור לשיחה שלא נענתה - retry_at, csm_callback_run), מנטור ההטמעה, היומן וההתראות שלה (csm_agenda, csm_notifications, csm-notify.ts), הגדרות הפרופיל (csm_profile_*) וגבריאלה מול הצוות (csm-chat.ts). Use when touching csm.html / csm-page.js / any csm_* table or function / csm-workspace / csm-tools.ts, when adding a tool for the adoption team, when the CSM sees "אין גישה", when a recording is stuck, when a call is missing from the call log or shows the wrong direction/status, when she got no reminder or notification (or got it twice) - including a call-back reminder for a missed call, or when Gabriela answers the CSM like an agent.
---

# אזור ההטמעה (CSM)

המסמך המלא: `docs/csm-adoption.md`. כאן - מה שנשבר בשקט.

## 1. היא לא סוכנת - ולא מוסיפים לה דגל ב-`agency_members`

זה נבנה כך פעם אחת ונפסל: שורה ב-`agency_members` היא סוכנת של משרד - היא מופיעה
בצוות, מקבלת דף סוכן/ת, נכסים, לידים, ארנק ומסלול, וכל יכולת חדשה לסוכנים מגיעה
אליה. **הזהות היא `csm_staff`**, וההרשאה לכל דבר `csm_*` היא `current_is_csm()`
(הצוות, ומנהל/ת הפלטפורמה שמפקח/ת). טבלה או פונקציה חדשה של האזור - אותה הרשאה,
ותמיד `revoke ... from public, anon, authenticated` (הסקיל `new-migration`).

**ובכיוון ההפוך - היא לא מנהלת פלטפורמה.** אין לה `current_is_platform_admin()`,
ואסור לפתוח לה פונקציה של ניהול "כי זה נוח". מה שהיא צריכה נכנס כ-`csm_*`.

## 2. הכניסה: מייל מאומת, ו-Redirect URL

- ‏`csm_claim()` מחברת `auth.uid()` להזמנה **לפי המייל המאומת** (`email_confirmed_at`),
  פעם אחת. "אין גישה" כמעט תמיד = נכנסה עם מייל אחר מזה שבהזמנה. המסך מראה את
  המייל שאיתו נכנסה - לבדוק אותו מול `csm_staff_list()`.
- ‏`https://shuknadlan.co.il/csm` צריך להיות ב-Redirect URLs של Supabase. בלעדיו
  החזרה נוחתת בדף הבית ו-`auth-return.js` מחזיר אותה - עובד, בסיבוב.
- **"מבקשים ממנה מספר רישיון"** = נכנסה דרך `/crm`. ענף "אין כרטיס" ב-`crm.js` קורא
  ל-`csm_claim()` לפני `resolveMembership` ומעביר ל-`/csm` - לא להזיז אותו אחרי.
- ‏`csm_staff_save` **דוחה נייד של סוכן/ת**: גבריאלה מזהה סוכנים קודם, ואז היא
  הייתה מקבלת את העוזרת של הסוכנים.

## 3. מודול אחד, שני בתים (`crm-csm.js`)

אותו קובץ רץ ב-`csm.html` (אשת הצוות) וב-`crm.html` (פיקוח של מנהל/ת הפלטפורמה).
מה שמבדיל הוא `window.CSM_CTX` (`isStaff`, `isAdmin`):

- **המנטור, העלאת הקלטה והחיוג - `isStaff` בלבד.** הם רשומים על `csm_staff.id`; ב-CRM אין כזה.
  **יומן השיחות עצמו (`calls`) פתוח גם למנהל/ת הפלטפורמה** - צפייה, האזנה, הערות, שיוך ומחיקה.
- **"צוות ההטמעה" - `isAdmin` בלבד.**
- **המודול לא נוגע ב-`currentAgent`** מלבד הנפילה של `csmCtx()` ב-CRM. ‏`created_by` /
  `updated_by` מגיעים מ-`csmUserId` (ה-session), כי ב-`/csm` אין `currentAgent`.
- **העיצוב ב-`assets/csm-workspace.css`, לא מוטבע ב-`crm.html`.** ב-CRM `csmEnsureCss()`
  טוען אותו בפתיחה הראשונה - אחרת הוא נוסף לעלייה של כל סוכן/ת (הכלל על CSS מוטבע
  נמדד על העלייה; הסקיל `crm-startup`). ‏`.btn`, `.field`, `.pm-*` והטוקנים באים
  מהדף, ולכן `csm.html` מגדיר אותם בעצמו.
- לשונית חדשה: כפתור ב-**שני** הדפים, ענף ב-`csmRender`, ואם היא של צוות בלבד -
  בתנאי ההסתרה שבראש `csmRender`. ב-`csm.html` הכפתור יושב בתפריט (`#csmNav`) עם
  אייקון, `data-label` ו-`data-sub`, ובקבוצה הנכונה: ארבעת המסכים של יום העבודה
  הם גם הסרגל התחתון בטלפון, וכל השאר ב"עוד" - לא להוסיף לשם חמישי.
- **`.btn-gold` ב-`csm.html` הוא הכחול הכהה (`--teal`)**, כמו ב-CRM; הבורדו (`--gold`) שמור לסיכון, למונים שלא נקראו
  ולמחיקה. כפתור התקשרות הוא `CSM_PHONE_SVG` (לא אימוג'י), וחיוג מוקלט הוא `csmC2cBtn` עם `CSM_REC_SVG`.
- **כלל CSS חדש על שם משותף (`.btn`, `.btn-icon`) נכתב תחת `#csmBody`, או במחלקה `csm-*` משלו**: הקובץ נטען גם ב-CRM, ושם
  הוא היה חל על כל המסכים. כמה כללים ישנים (`.btn.btn-icon` של 36px, `.btn.btn-call`) עוד גלובליים - לא להוסיף עליהם.
- **הפעולה הראשית של מסך** ("+ פגישה חדשה", "+ ליד חדש", "שיחה חדשה") יושבת בכותרת המסך ב-`csm.html`
  (`csmPageActionHtml`, ‏`#csmPageAction`), תמיד באותו מקום ובאותו גודל. מסך חדש עם פעולה ראשית - שורה ב-`csmPageActionHtml`,
  לא כפתור בראש התוכן. רק מסך שמוצג **גם ב-CRM** (אין שם כותרת מסך) מצייר אותו בתוכן, מאותה פונקציה, כש-`!csmHasPageHead()`.
  תיאור המסך הוא `data-sub` בכפתור הניווט, ולא `acc-sub` נוסף בתוכן.
- **הכותרת העליונה בטלפון מלאה:** לוגו, שם, גבריאלה, פעמון, הגדרות ואווטאר. השם נחתך ב-… (‏`.csm-brand h1`),
  ועד 400px כפתור ההגדרות מוסתר (‏`#csmSettings`, הוא ב"עוד"). כפתור חדש לכותרת - רק אם הוא לא בסרגל התחתון,
  ולבדוק ב-320 וב-375 שאין חפיפה. בצנרת בטלפון עמודה ריקה מוסתרת (‏`.csm-col.is-empty`), ולכן מצב ריק
  (חיפוש בלי תוצאות) צריך הודעה משלו.
- **ה-`<link>` של `csm-workspace.css` ב-`csm.html` נושא `id="csmWorkspaceCss"`.**
  בלעדיו `csmEnsureCss()` טוען עותק שני אחרי ה-`<style>`, והתפריט בצד נשבר בשקט.

## 4. ‏`csm_agents_overview()` - מה הצוות רואה

שני קוראים: הדפדפן (`current_is_csm()`) ו-`service_role` (גבריאלה, המנטור וניתוח
השיחות - דרך `auth.role()`), ולכן בלי עטיפה נפרדת. עמודה חדשה = `drop` + `create`
(‏`returns table`), ובדיקה של כל הצרכנים: `crm-csm.js`, `csm-tools.ts`, `csm-prompt.ts`,
`csm-call.ts`.

- **אזורי הפעילות בפונקציה נפרדת**, `csm_agent_areas()` (המסנן "כל האזורים"): אותה הגדרה של `agent_works_city`
  ברמת השוק - מי שמשנה אחת משנה גם את השנייה. ופתיחת כרטיס של סוכן/ת מכל מסך היא `csmOpenAgent(id)`, לא חיפוש לפי שם.
- **ת.ז., לקוחות, לידים ונכסים - לא.** רק ספירות. בקשה "לתת לה גישה ל..." היא
  החלטת פרטיות, לא שורה בפונקציה.
- **למודל - שמות בלבד.** ‏`csmPortfolio` (המנטור) ו-`agentCard` ב-`csm-call.ts` לא
  מעבירים טלפון, מייל או כתובת. ‏`office_coach_test` בודק את הראשון.

## 5. גבריאלה מול הצוות: תור נפרד

`index.ts`: סוכן/ת ← `csm_staff` לפי `phone_e164` ← הבוט הציבורי. התור ב-`csm-chat.ts`:
`CSM_BOT_SYSTEM`, היסטוריה ב-`csm_whatsapp_conversations`, והכלים של `csm-tools.ts`.

- **שום דבר של הצוות לא נכנס ל-`agent.ts`** - לא כלי, לא שורה ב-`SYSTEM_STATIC`. זה
  היה משנה את הקידומת במטמון של כל הסוכנים, ופותח לה כלים של סוכנים. הבדיקה חוסמת.
- **כלי חדש ב-`CSM_TOOLS` מקבל שורה ב-`csmCapabilities`** - ההיכרות וה"מה אפשר
  לעשות כאן" הם נוסח קבוע (מדויק, מיידי, בלי עלות), והבדיקה דורשת שכל כלי מופיע בו.
- **ההיכרות** נשלחת כשההיסטוריה ריקה, וכל פעם ש-`isCapabilitiesQuestion`. ברכה או
  השאלה עצמה - ההיכרות היא התשובה; בקשה אמיתית בהודעה הראשונה - ממשיכה לתור.
  ‏`isCapabilitiesQuestion` מעוגנת לסוף ההודעה, כדי ש"מה אפשר לעשות עם יוסי?" יגיע למודל.
- **הודעה קולית = הוראה, קובץ שמע = הקלטת שיחה** - אותה הבחנה של העוזרת לסוכנים.
- כלי שכותב בודק שה-`agent_id` ברשימת `csm_agents_overview` - לא כותבים על מזהה שהמודל המציא.
- **כלי שקורא לפונקציה של האזור** (`csm_*` שבודקת `current_is_csm()`): גבריאלה רצה כ-`service_role`, והבדיקה
  נכשלת. הפונקציה מקבלת `current_is_csm() or coalesce(auth.role(), '') = 'service_role'` ו-`grant ... to service_role`
  (`20271223100000`), ולא עוקפים אותה בכתיבה ישירה לטבלה עם בדיקות משוכפלות. **פונקציה שרושמת מי כתבה**
  (`auth.uid()` למחבר/ת או ל-`created_by`) מקבלת גרסת `_..._as(p_staff_id, ...)` ל-service_role בלבד, כמו
  `_csm_agent_note_add_as` - אחרת היא נרשמת על "הנהלת הפלטפורמה". ומה שתלוי ב-Deno (חיוג דרך `twilio-voice`,
  המנטור ברקע) מוזרק ב-`CsmExtras`, כדי ש-`csm-tools.ts` נשאר נבדק ב-node.

## 6. הקלטות: שורה אחת, ארבעה מצבים

`pending` ← `processing` ← `done` | `failed`. ‏`processCsmCall` (`_shared/csm-call.ts`)
היא הדרך היחידה, משני הערוצים. כל כשל כותב `failed` עם **הסבר בעברית** ב-`error` -
זה מה שהמסך מציג ליד "לנסות שוב".

- **ברקע** (`EdgeRuntime.waitUntil` ב-`csm-workspace`), והדף קורא את השורה כל 4 שניות.
  תמלול של שעה לא נכנס לבקשה רגילה.
- Whisper עד 25MB; AMR נדחה עם הסבר (אין ffmpeg). התמלול נשמר **לפני** הסיכום, כדי
  שכשל במודל לא יאבד אותו.
- הניתוח דרך `toolCall` (`csm-model.ts`): כלי אחד ב-`auto` והוראה מפורשת. **לא `tool_choice` כפוי** - 400 ב-Sonnet 5.5, והבדיקה חוסמת. ‏`cleanCallAnalysis` הוא השער: שדה חדש נכנס לסכמה
  **וגם** לניקוי וגם ל-`callAnalysisText` ולמסך, אחרת הוא נזרק בשקט.
- אין מחיקה אוטומטית. מי שמוסיף/ה - כמו `call-recordings` (cron מותנה, 90 יום).

## 6ב. יומן השיחות: גם שיחה בלי הקלטה

`csm_calls` מחזיקה **כל** שיחת טלפון, לא רק מוקלטת. נכנסת נפתחת **עם הגעתה** (`csmIncoming`, `call_status = 'abandoned'`)
ומתקדמת ב-`csmLeg` / `csmDial` / ההקלטה; שורה בלי הקלטה היא `status = 'logged'` - מצב חמישי, בלי תמלול וניתוח, ש-`csm_calls_notify` לא
מגיבה לו. **לא להזיז את פתיחת השורה אחרי ה-`<Say>`**: מי שמנתק/ת בזמן ההודעה לא מייצר/ת שום אירוע אחר.

- **צרכן חדש של `csm_calls` מסנן** (`status = 'done'` או `review is not null`); שורת `logged` בלי `analysis`
  תיראה לו כמו שיחה ריקה.
- **ההקלטה והתא הקולי ממלאים את השורה שכבר נפתחה** (‏`csmCallForRecording`: לפי ה-`CallSid`, ואם הוא של הרגל - לפי האם מ-Twilio; ‏`audio_path is null`). מי שמחזיר ל-`csmProcessRecording`
  את "ה-SID כבר קיים - לדלג" מאבד כל תא קולי, בשקט.
- הכיוון והסטטוס ב-`direction` / `call_status`, נכתבים ב-`twilio-voice` בלבד; הכותרת "שיחה יוצאת ל-" היא גיבוי
  לשורות ישנות. סטטוס חדש - גם באילוץ, גם ב-`CSM_CALL_OUTCOME` וב-`csmCallMissed` ב-`crm-csm.js`.
- **תזכורת לחזור** (`retry_at`, `retry_attempts`, `retry_off`): נקבעת **במסד** - הטריגר `csm_calls_retry`, ‏`csm_callback_run`
  (נקראת מתוך `csm_notify_run`, לא job משלה) ו-`csm_call_retry_set` להזזה מהאזור - ולא בדפדפן ולא ב-`twilio-voice`.
  הטריגר על `update of call_status`, ולכן עדכון שלו עצמו לא חוזר אליו; `abandoned` אינו בטריגר (כל נכנסת נפתחת בו).
  "לא נענתה" במסד הוא `_csm_call_missed` - המקבילה של `csmCallMissed`; סטטוס חדש נכנס לשניהם.
  ההתראה היא `call_ready` עם `dedupe` ‏`retry:<id>:<epoch>` (הזזה מזכירה שוב), ו-`callExtras` ב-`csm-notify.ts` מדלג עליה -
  **מי שמסיר/ה את הבדיקה הזו שולח/ת תא קולי מסוכם במקום "לחזור ל..."**.
- **`csm_notify_run` מוחלפת כולה בכל שינוי** (הגוף האחרון: `20271210100000`). מי שמוסיף/ה לה סעיף מעתיק/ה משם, לא מ-`20271123190000`.
- **הערות** - `csm_call_notes`, נכתבות רק ב-`csm_call_note_add`. הקוד בדפדפן סובל את היעדר הטבלה והעמודות.

## 6א. המנטור עובר על השיחה (`csm-review.ts`)

צעד נפרד אחרי `processCsmCall`, לא בתוכו: הסיכום והוואטסאפ לא מחכים לו, ותקלה בו לא משנה את מצב השיחה.
המנטור נשען על `TOOLS` (מה שהמערכת עושה) - **תשובה מוצעת ליכולת שלא ב-`TOOLS` היא תשובה שקרית**. על
מתחרים אין חומר, ולכן `CSM_COMPETITORS` כללים בלבד ופרט נרשם כפער ידע; **לא מוסיפים שם עובדות לפי ידע
כללי** (הסקיל `mentor`, סעיף 2). סוגי הבעיה והפתרון הם רשימה סגורה בשלושה מקומות (הסכמה, הניקוי,
`CSM_PROBLEM_HE` ב-`crm-csm.js`), ו-`csm_call_insights` נמחקת עם ההקלטה. הניתוח הכולל (`csm_insight_reports`)
דורש שלוש שיחות ומוזן חזרה למנטור (`csmLearned`). קוד שקורא `review` או את הטבלאות סובל את היעדרן.

## 7. המנטור

‏`CSM_PLAYBOOK` ב-`playbook.ts`, תחת אותם כללי עריכה של הסקיל `mentor` (כלל אצבע
במקום מספר שלא נמדד, בלי שם רשת, "(מחוץ למערכת)"). **לא נכנס לשלושת המנטורים של
הסוכנים** - והם לא נכנסים אליו. יכולת חדשה של הצוות = שורה ב-`CSM_TOOLS` ב-
`csm-prompt.ts`, אחרת המנטור לא ימליץ עליה (או ימליץ על מה שאין).

## 8. יומן, התראות והגדרות

- **הגדרות** - עמודות על `csm_staff`, ונכתבות רק ב-`csm_profile_apply` (‏`csm_profile_save`
  מהאזור, ‏`csm_settings` מגבריאלה). **הנייד - מהאזור בלבד** (‏`p_allow_phone`): הוא
  הזיהוי בגבריאלה. המייל - לא כאן בכלל.
- **התראה נכתבת רק ב-`_csm_notify`**, עם `dedupe_key`. ל-`call_ready` שלושה מקורות: `csm_calls_notify` (הקלטה מוכנה/נכשלה),
  `csmDial` ב-`twilio-voice` (שיחה שלא נענתה, מיד) ו-`csm_callback_run` (תזכורת לחזור, `retry:<id>:<epoch>`). מתג אחד מכבה את שלושתם -
  החלטה מכוונת (30.11.2026); מי שמפצל/ת לסוג משלו עובר/ת בחמשת המקומות שלמטה. מקור חדש = סוג ב-check של
  `csm_notifications.kind`, ב-`v_kinds` של `csm_profile_apply`, ב-`CSM_NOTIF_KIND`
  ב-`crm-csm.js` וב-`NOTIFY_KINDS` ב-`csm-tools.ts` - אחרת אי אפשר לכבות אותו.
- **מקור שסורק אוכלוסייה מתריע על חצייה, לא על מצב** (`at_risk` רק ביום שבו עבר/ה
  את 5 הימים) - אחרת ההרצה הראשונה מציפה את הפעמון ואת הוואטסאפ.
- ב-pg_cron אין `current_is_csm()` ואין `auth.role()`, ולכן `csm_agents_overview`
  נכשלת שם; `_csm_risk_agents` היא החישוב של המסד.
- **וואטסאפ**: ‏`csm_notify_wa_claim` מחליטה (שעות שקט, 18 שעות, חלון 24 השעות לפי
  `last_inbound_at` - לא `updated_at`). מחוץ לחלון - התבנית של `notification-push`.
- **יומן Google** - אותו לקוח OAuth ואותו callback של הסוכנים, אבל טבלאות משלה
  (`csm_calendar_*`) ו-state של `csm:<staff_id>`. שינוי ב-`google-calendar-callback`
  חייב להשאיר את שני הענפים (‏`stateSubject`): סוכן/ת חוזר/ת ל-`/crm`, היא ל-`/csm`.
  פגישה שנמחקת משאירה מצבה, כי אחרת האירוע נשאר ב-Google. ‏`csm-tools.ts` לא מייבא
  את `google-calendar.ts` (‏`Deno.env` שובר את הבדיקה ב-node) - `busyCheck` מוזרק.

- **מספר וירטואלי** (‏`csm_phone_lines`) - לא `agent_phone_lines`: אין לה מסלול, ארנק
  או תקרה. ב-`twilio-voice` הענף שלה נבדק **לפני** הסוכנים, השיחה נכתבת ל-`csm_calls`
  (`source = 'phone'`) ועוברת `processCsmCall`, ו-`csm-notify.ts` שולח לה את הסיכום
  ואת ההקלטה. מקור חדש ב-`csm_calls.source` - גם ב-`csm_calls_notify` וב-`csmCallsHtml`.
  **בלי הודעת "השיחה מוקלטת"** בשיחות הצוות, נכנסות ויוצאות (החלטת תומר, 2.12.2026): היא אחראית לומר את זה, וכך כתוב ב-`privacy.html`. מי שמחזיר/ה הודעה, או מסיר/ה אותה מהקווים של הסוכנים (`MSG_RECORDED`, שהאתר מבטיח ללקוחות) - משנה גם את מדיניות הפרטיות.
  **חיוג יוצא (Click2Call, ‏`csm-click2call`):** חיוג אחורה - Twilio מצלצלת אליה מהקו ואז מחברת לסוכן/ת, מוקלט. הטלפון של הסוכן/ת לא עובר לדפדפן (רק `agent_id`); הכיוון ב-`csm_calls.direction` (סעיף 6ב), ואין תא קולי או התראה כשהסוכן/ת לא ענה/תה - רק שורה ביומן השיחות. כפתור חדש לחיוג בכרטיס - `csmC2cBtn`, לאשת צוות בלבד.

- **הודעה לסוכן/ת** (`csm_send_to_agent`): קישור רק מ-`CSM_LINKS` (‏`csm-links.ts`) -
  קישור חדש נכנס לשם, והבדיקה מוודאת שהדף או ה-`acc…` קיימים. השליחה רק עם
  `confirmed=true` אחרי תצוגה, עד 40 ביום, וההודעה נכנסת להיסטוריה של העוזרת של
  הסוכן/ת. מסך שהשם שלו משתנה ב-`crm.html` - גם שם.

- **סוג התראה חדש** נכנס בחמישה מקומות: האילוץ של `csm_notifications.kind`, ‏`v_kinds`
  ב-`csm_profile_apply` (מיגרציה שמחליפה את כל הפונקציה), `CSM_NOTIF_KIND` ב-
  `crm-csm.js`, ‏`NOTIFY_KINDS` ב-`csm-tools.ts`, ו-`docs/csm-adoption.md`. שורת
  "המנטור:" שלו - ב-`CSM_KIND_TIPS` **וגם** ב-`CSM_NOTIF_TIP` (הבדיקה משווה).
- **העצה היומית** (`csmMentorTip`) מסמנת `last_tip_on` לפני המודל: כשל = אין עצה
  היום, לא לולאה כל 10 דקות. לא במכסת השאלות שלה.

## 8א. עריכת סוכן/ת, הערות ולידים ידניים

- **פרטי סוכן/ת** (שם, טלפון, מייל קשר) - רק `csm_agent_update`; לצוות אין RLS על `agency_members`. המייל הוא
  מייל הקשר ולא מייל הכניסה (`office-team`), וה-`slug` לא משתנה. טלפון נבדק מול סוכנים אחרים ומול הצוות.
- **הערות** - `csm_agent_notes`, נכתבות רק ב-`csm_agent_note_add`; הצוות קורא ומוחק ישירות. ההערה היחידה של
  הצנרת (`csm_agent_stage.notes`) נשארת. החלון נבנה ב-JS (`csmOpenAgentEdit`), זהה ב-`/csm` וב-CRM.
- **לידים ידניים** (`csm_prospects`, לשונית `prospects`) - לא `leads` של הפלטפורמה ולא `agency_members`. נכתבים רק
  ב-`csm_prospect_save`. לשונית חדשה כאן נכנסת ל-"כלים" ולא לסרגל התחתון (ראו סעיף 3).
- **חיוג למספר חופשי** - `csm-click2call` מקבל `agent_id`, `prospect_id` או `phone`. מספר חופשי נבדק ב-
  `csm_dialable_msisdn` (ישראלי, **לא** 1-700/800/900 - כל חיוג עולה כסף) ונקלט כליד
  (`_csm_prospect_for_phone`); מספר של סוכן/ת קיים/ת משויך אליו/ה. הגשר מקבל `agent` או `prospect` בכתובת, לא
  טלפון, וההקלטה נכתבת עם `csm_calls.prospect_id`. **יעד חיוג חדש** - גם בבדיקת המספר במסד וגם ב-`csmC2cBridge`.

## 9. עלות

שלוש יכולות ב-`AiFeature` (`csm_mentor`, `csm_call`, `gabriela_csm`), ולכל אחת שורה ב-
`AI_FEATURES` ב-`crm.js` (`check_ai_usage.py` חוסם). התמלול נרשם כ-`transcribe`.

## בדיקה

```sh
node --experimental-strip-types scripts/office_coach_test.ts   # הפרטיות, ההיכרות, הניתוב, הניקוי
python3 scripts/check_edge_types.py csm-workspace whatsapp-webhook
python3 scripts/check_function_grants.py
python3 scripts/check_canonical.py && python3 scripts/check_pwa.py && python3 scripts/check_events.py   # csm.html פרטי
```

## גבריאלה מול הצוות: חיפוש ופגישה

- **`csm_find_agent` מחפש לפי מילים**, כל מילה בשם, במשרד או בחלק המקומי של המייל.
  בלי התאמה מלאה הוא מחזיר `maybe` ולא אפס, כי שם בכרטיס הוא לפעמים שם החברה.
- **פגישה עם מי שלא נמצא/ה במאגר נקבעת בכל זאת** (`with_name`, `with_phone`). אל
  תחזירו את הכלל "לא נמצא - לעצור ולשאול" לפגישות: זו הייתה התלונה (25.10.2026).
- מנהלי פלטפורמה אינם ב-`csm_agents_overview` בכוונה, ולכן "לא נמצא" עליהם אינו באג.

