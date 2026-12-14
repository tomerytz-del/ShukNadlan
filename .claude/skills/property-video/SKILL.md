---
name: property-video
description: הסרטון השיווקי לנכס בריפו של שוק נדל״ן - property-video-create / property-video-callback, fal.ai (Kling), החיוב מראש והזיכוי דרך failVideoJob, ה-reconcile מול fal (falAppPath), ואורך הסצנה. Use when touching _shared/property-video.ts / property_video_jobs, when a video failed and the money did not come back, when a video is stuck "בהפקה", when changing the fal model or merge step, when adding a failure path, or when telling the agent what happened to the charge.
---

# הסרטון השיווקי לנכס

המסמך המלא: `docs/property-marketing-video.md`. כאן מה ששובר **בשקט** - כל
אחד מהסעיפים נראה תקין בבדיקה ידנית, והכסף של סוכן/ת נתקע רק כשמשהו אצל fal
או במסד נכשל בדיוק ברגע הלא נכון.

## המפה

| קובץ | תפקיד |
| --- | --- |
| `supabase/functions/property-video-create/index.ts` | זכאות + חיוב (`start_property_video_job`), שליחת הקליפים ל-fal עם webhook לכל אחד |
| `supabase/functions/property-video-callback/index.ts` | ה-webhook של fal, `advanceJob` (מכונת המצבים), המיזוג, וה-reconcile ב-cron |
| `supabase/functions/_shared/property-video.ts` | `falSubmit` / `falStatus` / `falResult`, ‏`failVideoJob`, בחירת סצנות, `extractVideoUrl` |
| `assets/crm.js` · `produceMarketingVideo` | הכפתור, `confirmPurchase`, ה-polling והודעות השגיאה |
| `whatsapp-webhook/agent.ts` · `VIDEO_BLOCKERS` | אותה נקודת כניסה מהבוט, עם `agent_id` במסלול הפנימי |
| `supabase/functions/reel-producer/index.ts` | הממשק של מפיקי הרילס (Grok והגיבוי), זהות לפי הסוד |
| `supabase/functions/_shared/reel-fallback.ts` | המעברים בין המפיקים, ו-`startFalLegacy` (לולאת fal שיצאה מ-create) |
| `marketing/reel_worker/` + `.github/workflows/reel_render.yml` | הגיבוי של האתר. `tools/` הוא העתק כלשונו של reference_code מהערכה |

## 0. תבנית D: מי מפיק, ומה אסור לשבור

מאז 24.10.2026 הסרטון הוא רילס בתבנית D: ‏Grok (‏`pending_reel` → ‏`rendering`)
→ הגיבוי ב-GitHub Actions (‏`site_reel`) → fal כמוצא אחרון. הפירוט ב-
`docs/property-marketing-video.md`, "תבנית D". ארבעה כללים:

- **סטטוס פתוח חדש נכנס לכל המקומות** - האינדקסים, `start`/`quote`/`status`,
  ה-reconcile, התנאי של ה-cron ו-`ops_agent/config.py`.
- **מעבר בין מפיקים הוא update מותנה-סטטוס על `claimed_by`**, ו-
  `complete_property_video_job` עם `p_producer` משלימה רק למחזיק/ה. מעבר ישיר
  בלי התנאי מאפשר לשני מפיקים להשלים את אותה בקשה.
- **גיוון קולות יושב ב-`voices.py`, לא ב-`tools/`.** קול אחד לרילס לפי מספר המודעה (‏ElevenLabs, רק עם
  `ELEVENLABS_API_KEY`), וכישלון שלו מפיק את כל הרילס מחדש בקול הקודם דרך `build_with_voice` -
  לעולם לא `fail`, שהיה שולח את הבקשה ל-fal. ‏Grok אינו מושפע.
- **תבנית HyperFrames (‏`marketing/reel_hf/`) רצה דרך הגיבוי בשני מקרים בלבד:** נכס עם תמונה ראשית
  לרוחב (רק כשהסוד `REEL_HF_LANDSCAPE` = `on`; ‏`reel-producer` קובע `template: "HF"` ב-`job_data` לבקשה ביחס 16:9 שבידי הגיבוי; היחס נשאר על
  הבקשה כדי ש-fal יפיק לפיו אם הגיבוי נכשל). **הסרטון הזה לרוחב, 1920x1080** (העריכה `wide`,
  ‏`render_hf(landscape=True)`), ונשמר בשם ‎`marketing-wide-…`‎ (‏`jobPrefix` ב-`reel-producer`):
  האתר מציג כל ‎`marketing-reel-…`‎ במסגרת 9:16, ולכן סרטון לרוחב בשם הזה יוצא עומד בדף הנכס.
  עד 11.12.2026 יצא כאן רילס 9:16 (מודעה 1178), ורילס ש-Grok ביקש (‏`request_render`: בלי שורה ב-
  `property_video_jobs`, בלי חיוב, והקובץ בשם `marketing-reel-daily-req-<id>` כדי ש-`daily_attach` יקבל
  אותו). היא קוראת את `plan` ו-`v3_script` מ-`tools/reel.py` (לא מעתיקה), ואחרי כל שינוי בפריסה מריצים
  `check_safe.cjs`. הפיכה שלה לברירת מחדל לכל רילס היא שינוי במכונת המצבים, לא ב-`run_job.py` בלבד.
- **`tools/` אינו נערך.** גרסה חדשה של התבנית היא העתקה של ארבעת הקבצים; כל
  התאמה לסביבה ב-`run_job.py`. ‏`grok_daily` אינו בקשה: לא נספר במכסה ולא פתוח.
- **כל insert ל-`property_video_jobs` ממלא את כל עמודות ה-not null**, גם שורת
  תיעוד בלי callback - ‏`webhook_token` אקראי (‏`encode(extensions.gen_random_bytes(32), 'hex')`),
  לא קבוע. ‏`attach_daily_reel` השמיטה אותו: הפונקציה נגללה אחורה כולה ו-
  ‏`daily_attach` החזירה 500, והרילס עלה לרשתות ולא נשמר בדף הנכס
  (‏`20270828090000`). עמודה not null חדשה נכנסת לכל ה-insert-ים (‏`grep -rn
  "insert into public.property_video_jobs" supabase/migrations`, הגרסה האחרונה של כל פונקציה).

### עדכון התבנית (גרסה חדשה של reel.py מ-Grok)

1. להעתיק **כלשונם** את `reel.py`, `queue.py`, `cutout.py` ו-`watermark.py` מ-
   `reference_code` של הערכה ל-`marketing/reel_worker/tools/` (וגם `post_image.py`
   כשהוא בערכה: `queue.py` טוען אותו לפוסטים בקבוצות פייסבוק, והגיבוי אינו
   מריץ אותו - לכן התלויות שלו, scipy ו-Heebo, אינן ב-`requirements.txt`). בלי עריכה - כל
   מה שהסביבה דורשת יושב ב-`run_job.py` (‏`snapshot_property`, ‏`azure_tts`,
   ‏`REMBG_PY`, ‏`R.LAYOUT = "D"`). אם הגרסה החדשה קוראת שדה חדש מה-snapshot
   (`p.get("…")`), הוא נכנס ל-`snapshot_property` **ול-`renderData`** ב-
   `reel-producer`, אחרת גם Grok וגם הגיבוי מקבלים `None` בשקט.
2. גם `brand/music/tracks.json`, אם השתנה. קובץ מוזיקה ברישיון Pixabay לא נכנס
   לריפו - רק לדלי הפרטי `reel-assets`.
3. `python marketing/reel_worker/smoke_test.py --kit <template_D_kit>` - רילס מלא
   בלי רשת (תמונות `file://`, קול מדומה). להשוות את השער ואת הפריימים ל-
   `samples/1171/frame_*.jpg`, ואת שורות `VO:` ל-`full_reel_voiceover.txt`.
   דורש ffmpeg, ‏Chromium ב-PATH (בסשן ענן: `/opt/pw-browsers/chromium-*/chrome-linux64/chrome`
   בשם `chromium`) והגופנים מ-`fonts/` מותקנים.

### בדיקת קול ElevenLabs (אחרי הדלקה, ואחרי כל שינוי ברשימת הקולות)

הבדיקה האוטומטית (`voices_test.py`) אינה פונה לשירות, ולכן שלושה דברים נבדקים בהפקה אמיתית:

1. **איזה קול שימש.** בלוג של `reel_render.yml`: `voice: <שם>`. ‏`voice: default (azure/edge)`
   יחד עם האזהרה `rendering again with the default voice` = נפילה חזרה, והסיבה מהשירות
   כתובה באותה אזהרה (מודל לא מוכר, קול שלא ב-My Voices, מכסה). נפילה בכל ריצה = תצורה
   שגויה, לא תקלה זמנית, והרילס מופק אז פעמיים (עד כפול זמן, בתוך 25 הדקות).
2. **עוצמת הקול מול המוזיקה.** ‏reel.py מערבב בעוצמות קבועות שכוונו לקול של Azure. להאזין,
   ולמדוד: `ffmpeg -i reel.mp4 -af volumedetect -vn -f null -` מול רילס בקול הקודם.
3. **הגייה של טקסט מנוקד וקיצורים.** שורות הקריינות עוברות `with_niqqud`, שנכתב ל-Azure.
   להאזין לרילס שיש בו ממ"ד, מספר קומה ומחיר, בכל קול ברשימה.

השורה `TTS: edge-tts ...` בקובץ הקריינות ש-reel.py כותב אינה נכונה כשהקול מ-Azure או
מ-ElevenLabs. היא ב-`tools/` (לא נערך) והקובץ אינו מועלה; המקור לאיזה קול שימש הוא הלוג.

### בדיקה אחרי פריסה, בלי לחייב אף אחד

הפעלה ידנית של `reel_render.yml` (‏workflow_dispatch) עם `job_id` של UUID שאינו
קיים: התוצאה הצפויה היא "job is not ours" ויציאה ירוקה. היא מוכיחה שה-runner
עולה, שהתלויות מותקנות, ש-`REEL_SITE_SECRET` זהה ב-GitHub וב-Supabase, ושה-
`reel-producer` חיה. אדום עם `HTTP 401` = הסוד לא תואם. רינדור אמיתי עם קול
מ-Azure דורש בקשה אמיתית, כלומר חיוב - לשאול לפני.

## 0א. פורמט לפי התמונה הראשית, והודעת "עלה לאתר"

- **רילס D הוא 1080x1920 בלבד.** ‏`property-video-create` קוראת את מידות
  `images[0]` (‏`mainImageIsLandscape`: כותרת הקובץ, https בלבד, עד 128KB) ונכס
  עם תמונה ראשית **לרוחב** נפתח ישר ב-`generating_clips` / `fal_legacy` /
  ‏`landscape_main_image` ביחס 16:9, בלי Grok ובלי הגיבוי - או, כש-`REEL_HF_LANDSCAPE` דולק,
  ב-`rendering` / `site_reel` לסרטון HyperFrames לרוחב (סעיף 0), עם fal כמוצא אחרון. מידות שלא נקראו =
  אנכי. **אין לשנות את `tools/` כדי לתמוך ברוחב**: זו גרסה חדשה של התבנית מ-Grok.
- **‏`complete_property_video_job` כותבת את ההתראה "הסרטון עלה"** עם
  `https://shuknadlan.co.il/p/<listing_number>` בגוף, ועם `suppress_push = false`
  מפורש (‏`check_notification_backfill.py`). כתובת בגוף יוצאת בוואטסאפ ככפתור
  "לדף הנכס". שינוי בה = העתק מהגרסה האחרונה (`20271212090000`), הסקיל
  `agent-notifications`, סעיף 3.
- **סרטון לרוחב של המערכת בדף הנכס** (‏`marketing-wide-…`, ‏`isWideVideo`): שלם (‏`is-wide`), מתחיל
  מעצמו מושתק ופעם אחת, והתגיות של הדף יורדות בזמן הניגון (‏`vid-on`). **השער והסרטון באותו תא:**
  `.bento-video > img[data-lcp]` ב-`absolute` והסרטון `relative` מעליו - עד 14.12.2026 השער כיסה כל
  סרטון לרוחב, והוא נשמע ולא נראה. שינוי בפריסת התא נבדק בדפדפן ב-`elementFromPoint` על מרכז הסרטון.
  **בטלפון (עד 1024px) מתנגנת הגרסה הקלה** ‎`…-m.mp4`‎ (‏720p, ‏`light_version` ב-worker, ‏`mobile` ב-
  `upload_urls`); השם הוא החוזה, ובלי הקובץ (סרטון ישן) ה-`error` חוזר למלאה. שינוי בשם הקובץ = שלושת
  המקומות יחד (‏`reelPaths`, ‏`light_version`, ‏`lightVideoSrc`).
- **הסרטון בדף הנכס:** כפתור מסך מלא (`heroFullscreenBtn`, ‏`setupHeroSound` ב-
  `assets/property.js`). דפדפן לא מציג פקדים במסך מלא בלי `controls`, ולכן הם
  נדלקים רק בזמן המסך המלא, והקשה על הסרטון אז אינה מתג קול.

## 1. החיוב קודם, ולכן כל כישלון אחריו חייב זיכוי

`start_property_video_job` מחייבת **לפני** השליחה ל-fal (הסקיל
`wallet-charges`). מכאן שכל מסלול כישלון - שליחה שנדחתה, קליפים מעטים מדי,
מיזוג שנכשל, העלאה שנכשלה, timeout - נגמר ב-`fail_property_video_job`, שמזכה
לפי `amount_charged` ופעם אחת בלבד.

**כל קריאה עוברת דרך `failVideoJob`, לא `supabase.rpc` ישיר.** עד 8.10.2026
תשעה קוראים התעלמו מהתשובה: קריאה שנכשלה ביטלה את הטרנזקציה כולה, גם את
הזיכוי, בלי לוג. ‏`failVideoJob` מנסה שוב (הפונקציה אידמפוטנטית), כותבת
`console.error` כשהזיכוי לא אושר, ומחזירה את מה שזוכה. מסלול כישלון חדש
שקורא ישירות ל-rpc מחזיר את הבאג.

## 2. ההודעה לסוכן/ת אומרת מה קרה לכסף

כשל אחרי החיוב **אינו** "לא בוצע חיוב". ‏`property-video-create` מחזירה
`refunded` ו-`refund_pending`, וה-CRM והבוט אומרים "₪25 הוחזרו לארנק" או
"יוחזר אוטומטית תוך כחצי שעה", ומרעננים את היתרה. "לא נגבה תשלום" נכון רק
לכשל **לפני** `start_property_video_job` (‏`fal_not_configured`, ‏`no_images`)
או ל-Premium שלא חויב.

## 3. ה-reconcile שואל את fal לפי האפליקציה, לא לפי המודל

שולחים לנתיב המלא (`fal-ai/kling-video/v2.5-turbo/pro/image-to-video`), אבל
התור של fal מגיש סטטוס ותוצאה תחת **שני המקטעים הראשונים**
(`fal-ai/kling-video/requests/<id>/status`). ‏`falAppPath` בונה את זה, והנתיב
המלא נשאר ניסיון שני על 404. עד 8.10.2026 נבנה הנתיב המלא, כל בדיקה חזרה
ריקה, וקליף שה-webhook שלו אבד חיכה לתקרת השעתיים. **החלפת מודל** ב-
`FAL_VIDEO_MODEL` / `FAL_MERGE_MODEL` לא דורשת שינוי כאן, כל עוד הוא תחת
`owner/app/...`.

בקשה שנכשלה אצל fal היא `COMPLETED` עם תוצאה של שגיאה, ולכן `falResult`
מחזירה `null` והקליף מסומן `no_video_in_result` - זה הנכון.

## 4. ה-reconcile הוא רשת הביטחון, וצריך לראות אותו

- רץ כל 5 דקות **רק כשיש בקשה פתוחה** (`pending_reel` / `rendering` /
  `generating_clips` / `merging` / `uploading`). אלה גם הסטטוסים שהסוכן התפעולי בודק ב-`ops_agent/config.py`;
  סטטוס חדש נכנס לשני המקומות.
- בקשה שלא זזה 30 דקות (`STALE_MINUTES`) נבדקת מול fal; בת שעתיים נסגרת
  ככושלת ומזוכה. הקבוע חי רק בשרת, לא בתנאי ה-cron.
- התשובה שלו סופרת `unrefunded` - בקשות שהסגירה שלהן לא אושרה. מספר שאינו
  אפס שם הוא תקלה במסד, לא ב-fal.
- כשל **לפני** `start_property_video_job` לא משאיר שורה, ולכן "אין שורה" אינו
  "איש לא ניסה". הבדיקה הראשונה היא יומני ה-Edge Functions.

## 5. מה שאי אפשר לשנות בקוד

- **אורך הסצנה:** ‏Kling מייצר 5 או 10 שניות, ו-fal אינו יודע לחתוך (נמדד:
  `compose` מתעלם מ-`duration`, ו-`/trim` מחזיר 404). ‏`clip_seconds` שווה ל-
  `source_seconds`. סצנה קצרה יותר דורשת מודל אחר.
- **הסרטון הישן נמחק אחרון**, ורק כשהוא בדלי `property-videos` שלנו.
- **‏`agent_id` מתקבל רק במסלול הפנימי** (`authorizeInternalCaller`), אחרת
  סוכן/ת מחייב/ת ארנק של אחר/ת.

## בדיקה

```sh
python3 scripts/check_edge_types.py   # צריך deno: npx -y deno@latest, ואז ה-binary מ-~/.npm/_npx
python3 scripts/check_long_dash.py && python3 scripts/check_pricing.py
node --check assets/crm.js
```

**התנהגות:** קובץ זמני ב-`supabase/functions/_shared/` שמייבא את
`failVideoJob` / `falStatus` עם `supabase` מדומה (`rpc` שמחזיר רצף תשובות)
ו-`globalThis.fetch` מדומה, `deno run --no-check --allow-env`, ומוחקים אחרי.
המקרים: זיכוי מאושר, שגיאה ואז הצלחה, שתי שגיאות, `already_done`, נתיב
האפליקציה, וחזרה לנתיב המלא על 404. **מול fal עצמו** - רק אחרי פריסה: בקשה
תקועה שה-reconcile מקדם (`advanced`) לפני תקרת השעתיים.
