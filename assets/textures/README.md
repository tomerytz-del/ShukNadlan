# טקסטורות הרצפה, הקירות והמטבח של הסיור התלת-ממדי

מקור: [Poly Haven](https://polyhaven.com), **רישיון CC0** (שימוש מסחרי מותר, בלי חובת קרדיט). הקרדיט כאן מנומס ולא חובה.
כל חומר: צבע (`_diff`), normal (`_nor`, OpenGL) ו-roughness (`_rough`), 1024 פיקסל, JPG. הצופה (`assets/plan3d.js`, `photoSet`) טוען חומר רק כשהסגנון הנבחר צריך אותו.

| חלל | נכס ב-Poly Haven | צילום ועיבוד | רוחב אמיתי (ס"מ) |
| --- | --- | --- | --- |
| `wood` | Laminate Floor 02 (`laminate_floor_02`) | Dario Barresi, Charlotte Baglioni | 170 |
| `tile` | Floor Tiles 02 (`floor_tiles_02`) | Rob Tuytel | 400 |
| `wet` | Large Floor Tiles 02 (`large_floor_tiles_02`) | Rob Tuytel | 300 |
| `marble` | Marble 01 (`marble_01`) | Rob Tuytel | 150 |
| `concrete` | Concrete Floor 02 (`concrete_floor_02`) | Rob Tuytel | 200 |
| `deck` | Wood Floor (`wood_floor`) | Dimitrios Savva | 170 |
| `plaster` | Plaster Grey 04 (ניגודיות מופחתת, גווני אפור) (`plaster_grey_04`) | Rob Tuytel | 150 |
| `quartz` | Marble 01 (גווני אפור, למשטח עבודה) (`marble_01`) | Rob Tuytel | 150 |

**`plaster` ו-`quartz` עובדו:** התמונה של Poly Haven היא סריקה של קיר ישן ושל שיש, והעתק ישיר נראה מלוכלך על קיר צבוע ומצהיב על משטח עבודה לבן. שניהם הומרו לגווני אפור (`plaster`: ניגודיות 22%, `quartz`: 80%), והצופה צובע אותם בצבע הסגנון.

**הוספת חומר או החלפה:** מורידים 1K (Diffuse, `nor_gl`, Rough) מ-Poly Haven, ממירים ל-1024 JPG (צבע ו-normal באיכות 80, roughness באפור 75), שומרים כ-`<חלל>_diff/nor/rough.jpg`, ומעדכנים `PHOTO_CM` ב-`plan3d.js` (רוחב התמונה בס"מ מהעמוד של הנכס). `nor_gl` ולא `nor_dx`.

`window.PLAN3D_NO_PHOTO = true` מכבה את הטקסטורות הצילומיות (חוזרים לפרוצדורליות). `window.PLAN3D_TEX = {slot_kind: url}` מחליף כתובות, למשל קובץ HTML עצמאי.

אבן (`stone` בסגנון הים תיכוני) משתמשת באותו חומר כמו האריח: `large_grey_tiles` נפסל (סדקים וטחב ירוק).
