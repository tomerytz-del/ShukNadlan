---
name: agent-ranking
description: סדר התצוגה של סוכנים ומשרדים בריפו של שוק נדל״ן - composite_score ב-agent_rankings / agency_rankings, ranking_composite, compute_agent_rankings / compute_agency_rankings, המשימה rankings-daily, ותגי ה-#1..#3. Use when changing how agents or offices are ordered on the home page, agents.html, agencies.html or sell.html, when tuning ranking weights (ranking_weight_*, ranking_props_k_*), when an office or agent with many listings appears low or with no rank, when "#1" differs between pages, or when someone proposes using the score in lead distribution (order_lead_candidates).
---

# דירוג סוכנים ומשרדים

הכשל כאן שקט: רשימה ממוינת תמיד נראית תקינה. ב-3.12.2026 משרד עם נכס אחד
עמד במקום הראשון מעל משרד עם 82 נכסים, סוכנים עם 19 ו-16 נכסים קיבלו ציון 0,
ואיש לא ראה שגיאה. הפרטים: `docs/agent-reviews.md`, "הציון המשוקלל".

## שני מספרים שונים

| מספר | מאיפה | למה משמש |
|---|---|---|
| כוכבים (`rating`, `score` ב-view) | `agent_ratings_public`, ‏`agency_ratings_public` - חי, מהביקורות | **תצוגה** בלבד. `null` בלי ביקורות |
| `composite_score` (0-100) | `agent_rankings`, ‏`agency_rankings` - טבלה, מתרעננת בלילה | **סדר** ותגי #1..#3 |

לא מציגים את `composite_score` לגולשים ולא ממיינים "מובילים" לפי הכוכבים.

## הנוסחה במקום אחד: `ranking_composite`

```
מלאי    = n / (n + k)          נכסים עם status = 'active'
עסקאות  = d / (d + k_deals)    market_deals בחצי השנה האחרונה
ביקורות = (בייסיאני - 1) / 4   בלי ביקורות: הפריור הניטרלי
ציון    = 100 * Σ(w * רכיב) / Σw
```

המשקלות (‏0.5 מלאי, 0.3 ביקורות, 0.2 עסקאות) וה-k ב-`pricing_config`
(`ranking_weight_*`, ‏`ranking_props_k_agent`, ‏`ranking_props_k_agency`,
‏`ranking_deals_k`). **כיול הוא מיגרציה שמעדכנת את המפתח, לא שינוי בפונקציה**,
ואחריה `select public.compute_agency_rankings(); select public.compute_agent_rankings();`
באותה מיגרציה, אחרת הסדר מחכה ללילה.

## ארבעה כללים

1. **ערכים מוחלטים, לא `percent_rank` ולא חלוקה לאזורים.** האתר ממיין את כל
   השוק ברשימה אחת. אחוזון בתוך שכונה נותן 1.0 למי שמוביל שכונה של שניים ו-0
   למי שלבד בה, ואחוזון על ציר דליל (עסקאות) נותן את כל הציר לעסקה בודדת.
   רכיב חדש נכנס כ-`x/(x+k)` או כערך מנורמל אחר שאינו תלוי בשאר השורות.
2. **לפני שמשנים נוסחה מריצים אותה כ-`select` על המסד החי** (קריאה בלבד)
   ומסתכלים על עשרת הראשונים ועל מי שירד. זה מה שחשף את ארבע הבעיות.
3. **הציון אינו נכנס לחלוקת לידים.** `order_lead_candidates` מסדרת לפי `id`:
   הרוטציה ב-`owner-lead-intake` לוקחת את מי שאחרי `last_agent_id`, וסדר
   שמשתנה כל יום מדלג על חלק ומגיש לאחרים פעמיים. האתר מבטיח ב"איך עובד
   הדירוג?" שהדירוג משנה רק את סדר התצוגה.
4. **הקצב הוא לוח הזמנים של `rankings-daily` בלבד** (‏03:07 UTC). אין סף ימים
   בתוך `maybe_recompute_rankings`: סף של "14 יום" מול משימה שבועית יצא שלושה
   שבועות, כי הריצה שאחרי שבועיים רואה 14 יום פחות שברירי שנייה.

## הצרכנים (כל אחד עם משווה משלו, בכוונה)

| מקום | מה ממיין |
|---|---|
| `assets/home.js` - `loadLeadingAgencies`, ‏`loadLeadingAgents` | ציון, ואז כוכבים, נכסים, שם |
| `agents.html` - `COMPARE.rank` (ברירת מחדל "מובילים") ו-`assignRankBadges` | אותו סדר |
| `agencies.html` - `byRank` לתגים; ברירת המחדל של הרשימה היא מספר נכסים | |
| `sell.html` - שלושת היועצים | ציון, ואז ותק |

אין תבנית משותפת, ולכן שינוי בסדר נוגע בכל הארבעה. מספר הנכסים שבכרטיס נספר
חי ולא נלקח מ-`active_properties_count` שבטבלה.

## מה עוד לא נפתר

הציון הוא תמונת מצב של הלילה: סוכן/ת או משרד שנוספו היום בלי שורה בטבלה
מוצגים אחרי המדורגים עד הריצה הבאה, ומי שהעלה 20 נכסים בבוקר מדורג לפי אתמול.
הפתרון העמוק הוא view שמחשב בקריאה (כמו `agency_rating_scores`); הוא לא נעשה
כי הטבלאות נקראות מארבעה דפים.
