# מיילי ההתחברות (Supabase Auth) מהדומיין שלנו

> **הופעל ב-29.12.2026** ונבדק: מייל איפוס הסיסמה מגיע מ-`noreply@shuknadlan.co.il`, בעברית,
> לתיבה הנכנסת ב-Gmail. מה שמתחת ל"למה" מתאר את המצב שלפני.
>
> הוראות הגדרה לתומר. **אין כאן קוד**: הכול בדשבורד של Resend, ב-DNS של
> `shuknadlan.co.il` ובדשבורד של Supabase. נכתב 21.12.2026, שלב 1 סעיף 4 של
> `docs/onboarding-redesign.md`.

## למה

מייל אישור הכתובת ומייל איפוס הסיסמה יוצאים היום מה-SMTP המובנה של Supabase
(`noreply@mail.app.supabase.io`): לא ממותגים, נוחתים בספאם (וואלה במיוחד), ומוגבלים
במכסה נמוכה לכל הפרויקט. הסיפור באוקטובר 2026 - סוכנת מוזמנת שלא מצאה את המייל
ונחסמה במכסה - ב-`docs/agent-invitations.md`, "כשמייל האישור לא מגיע".

**מי מקבל/ת את המיילים האלה בפועל:** מי שיוצר/ת חשבון באימייל וסיסמה מתוך הזמנה
(‏`#inviteSignup` ב-CRM, אימות כתובת), וכל מי ששוכח/ת סיסמה. מי שפותח/ת משרד ב-
`agency-signup` **אינו/ה** מקבל/ת מייל אישור: החשבון נוצר עם `email_confirm`.

## 1. Resend: הדומיין

‏Resend כבר בשימוש בפלטפורמה כרשת ביטחון של `platform-mail` (‏`RESEND_API_KEY`).

1. ‏Resend ← **Domains** ← **Add Domain** ← `shuknadlan.co.il`, אזור `eu-west-1`
   (‏Supabase של הפרויקט באירופה; לא חובה, מקצר את הדרך).
2. ‏Resend מציג רשומות DNS. בדומיין שלנו (29.12.2026): ‏**TXT (DKIM)** על `resend._domainkey`,
   ‏**CNAME** על `rsend` ו-**CNAME** על `send` (ה-SPF וה-MX מגיעים דרכן). מעתיקים אותן
   **כלשונן** לספק ה-DNS של הדומיין, שהוא **Netlify** (‏Domains ← `shuknadlan.co.il`). לא לגעת
   ברשומות הקיימות - בעיקר לא ב-TXT של אימות Google Search Console
   (‏`docs/security-headers.md`) ולא ב-MX של הדומיין עצמו, אם יש.
3. אם אין לדומיין רשומת **DMARC**: ‏TXT על `_dmarc` עם `v=DMARC1; p=none;`. ‏Gmail
   ו-Yahoo דורשים DMARC משולחים בנפח, ו-`p=none` אינו חוסם כלום.
4. ‏**Verify** ב-Resend, ולחכות לסטטוס `Verified` (בדרך כלל דקות, לפעמים שעות).

## 2. Resend: מפתח נפרד ל-SMTP

‏Resend ← **API Keys** ← **Create API Key**: שם `supabase-auth-smtp`, הרשאה
**Sending access**, דומיין `shuknadlan.co.il` בלבד. **מפתח נפרד** ולא זה של
`platform-mail`: אם אחד דולף או מוחלף, השני ממשיך לעבוד.

## 3. Supabase: ה-SMTP

דשבורד הפרויקט `obookujgolazrwycsiyn` ← **Authentication** ← **Emails** ←
**SMTP Settings** ← **Enable Custom SMTP**:

| שדה | ערך |
| --- | --- |
| Sender email | `noreply@shuknadlan.co.il` |
| Sender name | `שוק הנדל״ן` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | המפתח מסעיף 2 |
| Minimum interval between emails | ברירת המחדל |

אחרי השמירה: **Authentication ← Rate Limits** - עם SMTP משלנו התקרה של מיילים לשעה
ניתנת לשינוי. 30 לשעה מספיקים להיקף הנוכחי.

## 4. Supabase: התבניות בעברית

‏**Authentication ← Emails ← Templates.** שתי התבניות שבשימוש. משאירים את המשתנה
`{{ .ConfirmationURL }}` כמו שהוא.

**Confirm signup** - נושא: `אישור כתובת המייל - שוק הנדל״ן`

```html
<div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#0d1b3d;max-width:480px">
  <h2 style="color:#0e2a6b;margin:0 0 12px">כמעט סיימנו</h2>
  <p>נשאר רק לאשר שזו כתובת המייל שלך. לחיצה על הכפתור מחברת אותך לחשבון:</p>
  <p><a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#c9a227;color:#0d1b3d;font-weight:700;padding:12px 22px;border-radius:10px;text-decoration:none">אישור הכתובת</a></p>
  <p style="font-size:13px;color:#5a6478">לא ביקשת? אפשר להתעלם מהמייל הזה.</p>
</div>
```

**Reset password** - נושא: `איפוס סיסמה - שוק הנדל״ן`

```html
<div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#0d1b3d;max-width:480px">
  <h2 style="color:#0e2a6b;margin:0 0 12px">איפוס סיסמה</h2>
  <p>ביקשת לבחור סיסמה חדשה. הכפתור תקף לשעה:</p>
  <p><a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#c9a227;color:#0d1b3d;font-weight:700;padding:12px 22px;border-radius:10px;text-decoration:none">בחירת סיסמה חדשה</a></p>
  <p style="font-size:13px;color:#5a6478">לא ביקשת? אפשר להתעלם, והסיסמה לא תשתנה.</p>
</div>
```

שאר התבניות (Magic Link, Invite user, Change email) אינן בשימוש היום. אם אחת מהן
נכנסת לשימוש, היא מקבלת נוסח עברי באותו מבנה.

## 5. בדיקה

1. "שכחתי סיסמה" במסך הכניסה של `/crm`, לחשבון בכתובת Gmail ולחשבון בכתובת וואלה.
   המייל צריך להגיע לתיבה הראשית, מ-`noreply@shuknadlan.co.il`, עם הנוסח העברי.
2. ב-Gmail: ‏**Show original** - ‏`SPF: PASS`, ‏`DKIM: PASS` עם `shuknadlan.co.il`,
   ‏`DMARC: PASS`.
3. מייל אישור: הזמנה לכתובת בדיקה מצוות של משרד בדיקה, ויצירת חשבון באימייל
   וסיסמה מהקישור (‏`#inviteSignup`).
4. ‏Resend ← **Logs**: השליחות שם, `delivered`.

## אחרי ההגדרה

הנוסח ב-CRM שאומר מאיזו כתובת מייל האישור נשלח (`CONFIRM_MAIL_HINT` ב-`assets/crm.js`)
עודכן ל-`noreply@shuknadlan.co.il`. מי שמשנה את ה-Sender email ב-Supabase מעדכן גם אותו.
