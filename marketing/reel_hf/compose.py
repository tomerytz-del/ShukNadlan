"""רילס נכס ב-HyperFrames - ה-HTML של הקומפוזיציה, בשלוש עריכות לאורך ואחת לרוחב.

פונקציה טהורה: מקבלת מודל (מחרוזות תצוגה, שמות קבצים ואורכים) ומחזירה
index.html אחד. אין כאן רשת, מסד או קול - זה ב-build.py - ולכן אפשר לבדוק
את הקובץ הזה בלי כלום (compose_test.py).

האזור הבטוח הוא של תבנית D (‏tools/reel.py, ‏D_SAFE_*): טקסט רק ב-x 65..1015
וב-y 270..1250, ומ-y 900 ומטה רק עד x 960 (עמודת הכפתורים של הרילס). תמונה
מותר שתצא ממנו, טקסט לא. כל אלמנט טקסט נושא data-safe עם הרגע שבו הוא יושב
במקומו, ו-check_safe.cjs מודד אותו בדפדפן מול הגבולות האלה.

שלוש העריכות שונות בפריסה, בתנועה ובמעבר, ושומרות על אותה שורה עליונה
(מחיר + סוכן/ת), אותו לוגו של שוק נדל״ן בצד לאורך כל הסרטון ואותו כרטיס סיום - זה מה שמזהה את הרילס כשלנו:

  band     התמונה כפס רוחב מלא, הכיתוב עליה, תנועה אופקית, מעבר בעמעום
  full     התמונה על כל המסך, הכיתוב בלוח כהה, מעבר בדחיפת זום
  gallery  הכיתוב למעלה על רקע כהה, התמונה בכרטיס ממוסגר, מעבר בהחלקה מהצד

ועריכה אחת לרוחב, 1920x1080, לנכס שהתמונה הראשית שלו לרוחב (בקשה ביחס 16:9):

  wide     התמונה על כל המסך (תמונה לאורך: כולה, על רקע מטושטש), השורה העליונה
           למעלה, הכיתוב למטה מימין, הלוגו שלנו למטה משמאל, כרטיס סיום בשני טורים

לסרטון לרוחב אין עמודת כפתורים של Reels, ולכן האזור הבטוח שלו הוא שוליים של 5%:
x 96..1824, y 54..1026 (‏check_safe.cjs קורא את data-resolution ובוחר את הגבולות).
"""
import html

VARIANTS = ["band", "full", "gallery"]          # 1080x1920
LANDSCAPE_VARIANTS = ["wide"]                    # 1920x1080
XF = 0.5  # חפיפה בין סצנות, בשניות

# רוחב השורה שבה הכיתוב חייב להיכנס, לכל עריכה (פיקסלים)
CAP_W = {"band": 830, "full": 790, "gallery": 650,   # gallery: הלוגו יושב משמאל לכיתוב
         "wide": 1150,                                # wide: הלוגו יושב למטה משמאל, הכיתוב מימין לו
         "wide_contain": 700}                         # wide עם תמונה לאורך: הכיתוב מימין לתמונה, לא עליה

# מידות לפי כיוון: גודל הבמה, רוחב השורה העליונה, התקרה למחיר בה, רוחב שורה בכרטיס הסיום,
# והגופן הבסיסי של כיתוב הסצנה
FORMATS = {
    "portrait": {"w": 1080, "h": 1920, "top_w": 950, "price_w": 470, "price_base": 78, "end_w": 880,
                 "title_base": 78, "sub_base": 40},
    "landscape": {"w": 1920, "h": 1080, "top_w": 1728, "price_w": 700, "price_base": 84, "end_w": 760,
                  "title_base": 84, "sub_base": 44},
}


def orientation(variant):
    return "landscape" if variant in LANDSCAPE_VARIANTS else "portrait"


def pick_variant(listing_number, allowed=None):
    """עריכה קבועה לנכס: מספר המודעה מודולו מספר העריכות. הקול נבחר מודולו אורך
    רשימת הקולות (5), ולכן שתי הבחירות אינן נעות יחד - 15 צירופים לפני חזרה."""
    allowed = allowed or VARIANTS
    try:
        n = int(listing_number)
    except (TypeError, ValueError):
        n = 0
    return allowed[n % len(allowed)]


def fit(text, max_px, base, floor=40, ratio=0.6):
    """גודל גופן שבו שורה אחת נכנסת ב-max_px. ‏ratio הוא רוחב תו ממוצע ב-Rubik
    מודגש ביחס לגודל (נמדד על כיתובים אמיתיים; check_safe.cjs מודד את התוצאה)."""
    n = max(len(text or ""), 1)
    return max(floor, min(base, int(max_px / (ratio * n))))


def fit_text(text, max_px, base, floor=40, ratio=0.6):
    """(טקסט, גודל גופן) לשורה אחת. כיתוב שאינו נכנס גם בגודל המינימלי מתקצר: קודם
    מוותרים על פריטים מהסוף (רשימת מאפיינים מופרדת ב-" · "), ורק אז על מילים. השורה
    היא nowrap, ולכן בלי הקיצור היא הייתה יוצאת מהאזור הבטוח או מתחת ללוגו."""
    text = text or ""
    limit = int(max_px / (ratio * floor))
    if len(text) > limit:
        parts = text.split(" · ")
        while len(parts) > 1 and len(" · ".join(parts)) > limit:
            parts.pop()
        text = " · ".join(parts)
        while len(text) > limit and " " in text:
            text = text.rsplit(" ", 1)[0].rstrip(" ,·")
        text = text[:limit]
    return text, fit(text, max_px, base, floor, ratio)


def e(t):
    return html.escape(t or "", quote=True)


CSS_BASE = """
@font-face { font-family: Rubik; src: url("assets/rubik.ttf"); font-weight: 300 900; }
:root { --navy:#122840; --gold:#d9a93f; --paper:#fbfaf7; --sand:#f4e2b5; --mute:#c9d1dc; }
* { margin:0; padding:0; box-sizing:border-box; }
html, body { width:1080px; height:1920px; overflow:hidden; background:var(--navy); }
#root { position:relative; width:1080px; height:1920px; font-family:Rubik, sans-serif; direction:rtl; color:var(--paper); overflow:hidden; }
.scene { position:absolute; inset:0; overflow:hidden; }
.bg { position:absolute; left:-140px; top:-140px; width:1360px; height:2200px; object-fit:cover; filter:blur(30px) saturate(1.1); }
.tint { position:absolute; inset:0; background:linear-gradient(180deg, rgba(18,40,64,.92) 0%, rgba(18,40,64,.88) 24%, rgba(18,40,64,.55) 60%, rgba(18,40,64,.66) 100%); }
.label { position:absolute; background:rgba(18,40,64,.88); border:2px solid var(--gold); color:var(--paper); font-weight:600; font-size:32px; padding:8px 26px; border-radius:999px; white-space:nowrap; }
.l1 { font-weight:800; line-height:1.15; white-space:nowrap; }
.l2 { font-weight:500; line-height:1.3; margin-top:8px; color:var(--sand); white-space:nowrap; }
#top { position:absolute; left:65px; right:65px; top:285px; height:125px; z-index:40; display:flex; align-items:center; justify-content:space-between; }
#pr { text-align:right; }
#deal { font-size:30px; font-weight:600; white-space:nowrap; }
#price { font-weight:800; line-height:1; color:var(--gold); white-space:nowrap; direction:ltr; margin-top:6px; }
#ag { display:flex; align-items:center; gap:18px; direction:rtl; }
#ag img { width:108px; height:108px; border-radius:18px; object-fit:contain; background:#fff; }
#ag .n { font-weight:800; white-space:nowrap; }
#ag .o { font-size:27px; font-weight:500; color:var(--sand); white-space:nowrap; margin-top:2px; }
#ag .m { font-size:25px; font-weight:400; color:var(--mute); white-space:nowrap; margin-top:2px; }
/* הלוגו של שוק נדל״ן: באותו מקום בצד, מהפריים הראשון עד האחרון, גם מעל כרטיס הסיום */
#brand { position:absolute; left:65px; top:446px; z-index:61; display:flex; align-items:center; gap:12px; direction:rtl; padding:8px 20px 8px 12px; border-radius:999px; background:rgba(18,40,64,.78); }
#brand img { height:96px; filter:drop-shadow(0 2px 6px rgba(0,0,0,.45)); }
#brand .w { font-size:34px; font-weight:800; white-space:nowrap; }
#end { position:absolute; inset:0; z-index:60; overflow:hidden; }
#end .inner { position:absolute; left:100px; right:100px; top:580px; height:665px; display:flex; flex-direction:column; align-items:center; justify-content:space-between; text-align:center; }
#elogo { width:110px; height:110px; border-radius:20px; object-fit:contain; background:#fff; }
#en { font-weight:800; white-space:nowrap; }
#eo { font-weight:500; color:var(--sand); white-space:nowrap; margin-top:4px; }
#eprice { font-weight:800; line-height:1; color:var(--gold); direction:ltr; white-space:nowrap; }
#esuf { font-size:34px; font-weight:600; color:var(--paper); white-space:nowrap; margin-top:6px; }
#espec { font-weight:500; white-space:nowrap; margin-top:10px; }
#eaddr { font-size:30px; font-weight:400; color:var(--mute); white-space:nowrap; margin-top:6px; }
#ephone { font-size:64px; font-weight:800; direction:ltr; white-space:nowrap; background:var(--paper); color:var(--navy); padding:12px 50px; border-radius:999px; }
#esite { display:flex; flex-direction:column; align-items:center; }
#esite .row { display:flex; align-items:center; gap:18px; direction:ltr; }
#esite .u { font-size:36px; font-weight:600; white-space:nowrap; }
#edisc { font-size:24px; font-weight:400; color:var(--mute); white-space:nowrap; margin-top:6px; }
"""

CSS_VARIANT = {
    "band": """
.band { position:absolute; left:0; top:430px; width:1080px; height:1070px; overflow:hidden; box-shadow:0 0 70px rgba(0,0,0,.55); }
.ph { position:absolute; left:-174px; top:0; width:1428px; height:1070px; object-fit:cover; }
.scrim { position:absolute; inset:0; background:linear-gradient(180deg, rgba(18,40,64,.45) 0%, rgba(18,40,64,0) 16%, rgba(18,40,64,0) 44%, rgba(18,40,64,.92) 72%, rgba(18,40,64,.6) 100%); }
.label { right:65px; top:460px; }
.cap { position:absolute; left:120px; right:130px; bottom:680px; text-align:right; text-shadow:0 3px 18px rgba(0,0,0,.7); }
""",
    "full": """
.ph { position:absolute; left:-260px; top:0; width:1600px; height:1920px; object-fit:cover; }
.scrim { position:absolute; inset:0; background:linear-gradient(180deg, rgba(18,40,64,.94) 0%, rgba(18,40,64,.9) 21%, rgba(18,40,64,0) 34%, rgba(18,40,64,0) 78%, rgba(18,40,64,.6) 100%); }
.label { right:65px; top:445px; }
.cap { position:absolute; left:65px; right:130px; top:985px; padding:26px 36px 30px; text-align:right; background:rgba(18,40,64,.86); border-right:10px solid var(--gold); border-radius:26px; }
""",
    "gallery": """
.cap { position:absolute; left:365px; right:65px; top:445px; text-align:right; }
.rule { height:8px; width:230px; background:var(--gold); border-radius:4px; margin-top:22px; margin-right:0; transform-origin:right center; }
.card { position:absolute; left:40px; top:735px; width:1000px; height:770px; overflow:hidden; border-radius:38px; border:5px solid var(--gold); box-shadow:0 24px 70px rgba(0,0,0,.55); }
.ph { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
.label { right:100px; top:770px; z-index:3; }
""",
    # הבמה לרוחב: הכללים כאן דורסים את CSS_BASE (אותה ספציפיות, ואחריו)
    "wide": """
html, body, #root { width:1920px; height:1080px; }
.bg { left:-100px; top:-100px; width:2120px; height:1280px; }
.ph { position:absolute; left:-60px; top:-30px; width:2040px; height:1140px; object-fit:cover; }
/* תמונה לאורך או כמעט ריבועית: כולה, בתיבה x 40..1060 (עם הזום של 1.05 - עד כ-1085),
   והכיתוב של הסצנה צר יותר ומתחיל ב-x 1124, כדי שלא יעלה עליה */
.ph.contain { left:40px; top:0; width:1020px; height:1080px; object-fit:contain; filter:drop-shadow(0 10px 40px rgba(0,0,0,.55)); }
.cap.narrow { width:700px; }
.scrim { position:absolute; inset:0; background:linear-gradient(180deg, rgba(18,40,64,.9) 0%, rgba(18,40,64,.55) 15%, rgba(18,40,64,0) 28%, rgba(18,40,64,0) 52%, rgba(18,40,64,.6) 74%, rgba(18,40,64,.93) 100%); }
.label { right:96px; top:226px; }
.cap { position:absolute; right:96px; width:1150px; bottom:84px; padding-right:30px; border-right:10px solid var(--gold); text-align:right; text-shadow:0 3px 18px rgba(0,0,0,.7); }
#top { left:96px; right:96px; top:54px; height:140px; }
#brand { left:96px; top:914px; }
#end .inner { left:96px; right:96px; top:90px; height:820px; display:grid; grid-template-columns:1fr 1fr; grid-template-rows:1fr auto auto; column-gap:60px; row-gap:34px; align-items:center; justify-items:center; }
#e1, #e2 { display:flex; flex-direction:column; align-items:center; }
#e1 { grid-column:1; grid-row:1; }
#e2 { grid-column:2; grid-row:1; }
#ephone { grid-column:1 / span 2; grid-row:2; }
#esite { grid-column:1 / span 2; grid-row:3; }
""",
}


def _scene_html(v, i, s, a, d):
    """סצנה אחת. a = זמן התחלה, d = אורך כולל החפיפה."""
    t = round(a + 1.6, 2)   # הרגע שבו הכיתוב כבר במקומו - לשם check_safe מדלג
    narrow = v == "wide" and s.get("contain")
    w = CAP_W["wide_contain" if narrow else v]
    F = FORMATS[orientation(v)]
    title, f1 = fit_text(s["title"], w, F["title_base"], 46)
    sub, f2 = fit_text(s.get("sub"), w, F["sub_base"], 28, 0.52)
    img = e(s["img"])
    label = f'<div id="lb{i}" class="label" data-safe="{t}">{e(s["label"])}</div>' if s.get("label") else ""
    l2 = f'<div id="b{i}" class="l2" data-safe="{t}" style="font-size:{f2}px">{e(sub)}</div>' if sub else ""
    cap = f'<div id="a{i}" class="l1" data-safe="{t}" style="font-size:{f1}px">{e(title)}</div>{l2}'
    head = (f'<div id="s{i}" class="clip scene" data-start="{a:.2f}" data-duration="{d:.2f}" '
            f'data-track-index="{i % 2}" style="z-index:{10 + i}">')
    bg = f'<img class="bg" src="{img}" alt=""><div class="tint"></div>'
    if v == "band":
        body = (f'{bg}<div class="band"><img id="ph{i}" class="ph" src="{img}" alt=""><div class="scrim"></div></div>'
                f'{label}<div class="cap">{cap}</div>')
    elif v in ("full", "wide"):
        # ‏wide: הרקע המטושטש מאחור, ותמונה לאורך (או ריבועית) מוצגת עליו כולה (‏contain);
        # cover היה חותך ממנה חצי. ‏full ממלאת את המסך ואין לה contain.
        ph = "ph contain" if s.get("contain") else "ph"
        body = (f'{bg if v == "wide" else ""}<img id="ph{i}" class="{ph}" src="{img}" alt=""><div class="scrim"></div>'
                f'{label}<div id="cp{i}" class="{"cap narrow" if narrow else "cap"}">{cap}</div>')
    else:
        body = (f'{bg}<div class="cap">{cap}<div id="r{i}" class="rule"></div></div>'
                f'<div id="cd{i}" class="card"><img id="ph{i}" class="ph" src="{img}" alt=""></div>{label}')
    return f"\n  {head}{body}</div>"


def _scene_js(v, i, s, a, d):
    """התנועה של סצנה אחת. הכול על ציר הזמן האחד, בלי אקראיות."""
    odd = i % 2
    js = []
    tx = 'opacity:0, y:28'
    if v == "band":
        x0, x1 = (165, -165) if not odd else (-165, 165)
        js.append(f'tl.fromTo("#ph{i}", {{scale:1, x:{x0}}}, {{scale:1.04, x:{x1}, duration:{d:.2f}, ease:"power1.inOut"}}, {a:.2f});')
        if i:
            js.append(f'tl.fromTo("#s{i}", {{opacity:0}}, {{opacity:1, duration:{XF}, ease:"power1.inOut"}}, {a:.2f});')
    elif v == "full":
        x0, x1 = (200, -200) if not odd else (-200, 200)
        js.append(f'tl.fromTo("#ph{i}", {{x:{x0}}}, {{x:{x1}, duration:{d:.2f}, ease:"none"}}, {a:.2f});')
        if i:
            js.append(f'tl.fromTo("#s{i}", {{opacity:0, scale:1.12}}, {{opacity:1, scale:1, duration:{XF}, ease:"power2.out"}}, {a:.2f});')
        js.append(f'tl.fromTo("#cp{i}", {{opacity:0, x:60}}, {{opacity:1, x:0, duration:.45, ease:"power3.out"}}, {a + 0.25:.2f});')
        tx = 'opacity:0, y:18'
    elif v == "wide":
        if s.get("contain"):
            js.append(f'tl.fromTo("#ph{i}", {{scale:1}}, {{scale:1.05, duration:{d:.2f}, ease:"none"}}, {a:.2f});')
        else:
            x0, x1 = (50, -50) if not odd else (-50, 50)
            js.append(f'tl.fromTo("#ph{i}", {{scale:1, x:{x0}}}, {{scale:1.04, x:{x1}, duration:{d:.2f}, ease:"power1.inOut"}}, {a:.2f});')
        if i:
            js.append(f'tl.fromTo("#s{i}", {{opacity:0, scale:1.06}}, {{opacity:1, scale:1, duration:{XF}, ease:"power2.out"}}, {a:.2f});')
        js.append(f'tl.fromTo("#cp{i}", {{opacity:0, x:-50}}, {{opacity:1, x:0, duration:.45, ease:"power3.out"}}, {a + 0.25:.2f});')
        tx = 'opacity:0, y:18'
    else:
        js.append(f'tl.fromTo("#ph{i}", {{scale:1.02}}, {{scale:1.13, duration:{d:.2f}, ease:"none"}}, {a:.2f});')
        if i:
            x0 = 1080 if odd else -1080
            js.append(f'tl.fromTo("#s{i}", {{x:{x0}}}, {{x:0, duration:{XF}, ease:"power3.inOut"}}, {a:.2f});')
        js.append(f'tl.fromTo("#r{i}", {{scaleX:0}}, {{scaleX:1, duration:.5, ease:"power3.out"}}, {a + 0.75:.2f});')
    # תווית ושורה שנייה - רק כשהן בדף (אותו תנאי כמו ב-_scene_html)
    if s.get("label"):
        js.append(f'tl.fromTo("#lb{i}", {{opacity:0, y:-14}}, {{opacity:1, y:0, duration:.4, ease:"power3.out"}}, {a + 0.4:.2f});')
    js.append(f'tl.fromTo("#a{i}", {{{tx}}}, {{opacity:1, y:0, duration:.45, ease:"power3.out"}}, {a + 0.35:.2f});')
    if s.get("sub"):
        js.append(f'tl.fromTo("#b{i}", {{{tx}}}, {{opacity:1, y:0, duration:.45, ease:"power3.out"}}, {a + 0.7:.2f});')
    return js


def compose(m, variant):
    """m: {scenes:[{img,label,title,sub,dur}], closing:{dur,bg}, deal, price, price_suffix, agent, agency,
    logo, listing, spec, addr, phone, site, site_logo, disclosure, audio}. מחזיר את index.html."""
    if variant not in VARIANTS + LANDSCAPE_VARIANTS:
        raise ValueError(f"unknown variant {variant!r}")
    o = orientation(variant)
    F = FORMATS[o]
    scenes = m["scenes"]
    if not scenes:
        raise ValueError("a reel needs at least one photo scene")
    starts, t = [], 0.0
    for s in scenes:
        starts.append(t)
        t += s["dur"]
    c = t                                 # תחילת כרטיס הסיום
    total = round(c + m["closing"]["dur"], 2)

    parts, js = [], []
    for i, s in enumerate(scenes):
        d = s["dur"] + XF
        parts.append(_scene_html(variant, i, s, starts[i], d))
        js += _scene_js(variant, i, s, starts[i], d)

    has_logo = bool(m.get("logo"))
    name, office = m.get("agent") or "", m.get("agency") or ""
    price = m.get("price") or ""
    deal = " · ".join(x for x in (m.get("deal"), m.get("price_suffix")) if x)
    # השורה העליונה: 950 פיקסלים לשני הצדדים (לרוחב: 1728). המחיר קודם, והשם מתכווץ למה שנשאר.
    fp = fit(price, F["price_w"], F["price_base"], 50, 0.58)
    ag_w = F["top_w"] - 40 - int(max(len(price) * fp * 0.58, len(deal) * 30 * 0.55)) - (126 if has_logo else 0)
    fn = fit(name, ag_w, 34, 22, 0.56)
    office_top = office if len(office) * 27 * 0.52 <= ag_w else ""
    logo_top = f'<img src="{e(m["logo"])}" alt="">' if has_logo else ""
    top_t = 1.2
    top = (f'<div id="top" class="clip" data-start="0" data-duration="{c + XF:.2f}" data-track-index="2">'
           f'<div id="pr" data-safe="{top_t}"><div id="deal">{e(deal)}</div>'
           f'<div id="price" style="font-size:{fp}px">{e(price)}</div></div>'
           f'<div id="ag" data-safe="{top_t}">{logo_top}<div>'
           f'<div class="n" style="font-size:{fn}px">{e(name)}</div>'
           + (f'<div class="o">{e(office_top)}</div>' if office_top else "")
           + (f'<div class="m">מודעה {e(str(m["listing"]))}</div>' if m.get("listing") else "")
           + '</div></div></div>')

    brand = (f'<div id="brand" class="clip" data-start="0" data-duration="{total}" data-track-index="3" data-safe="{top_t}">'
             f'<img src="{e(m["site_logo"])}" alt=""><div class="w">שוק נדל״ן</div></div>') if m.get("site_logo") else ""

    et = round(c + 2.6, 2)
    W = F["end_w"]
    e1 = ((f'<img id="elogo" src="{e(m["logo"])}" alt="">' if has_logo else "")
          + f'<div id="en" style="font-size:{fit(name, W, 56, 34)}px">{e(name)}</div>'
          + (f'<div id="eo" style="font-size:{fit(office, W, 32, 22, 0.52)}px">{e(office)}</div>' if office else ""))
    e2 = ((f'<div id="eprice" style="font-size:{fit(price, W, 104, 60, 0.58)}px">{e(price)}</div>' if price else "")
          + (f'<div id="esuf">{e(m["price_suffix"])}</div>' if m.get("price_suffix") else "")
          + (f'<div id="espec" style="font-size:{fit(m["spec"], W, 36, 24, 0.52)}px">{e(m["spec"])}</div>' if m.get("spec") else "")
          + (f'<div id="eaddr">{e(m["addr"])}</div>' if m.get("addr") else ""))
    end = (f'<div id="end" class="clip" data-start="{c:.2f}" data-duration="{total - c:.2f}" data-track-index="4">'
           f'<img class="bg" src="{e(m["closing"]["bg"])}" alt=""><div class="tint" style="background:rgba(18,40,64,.9)"></div>'
           f'<div class="inner"><div id="e1" data-safe="{et}">{e1}</div><div id="e2" data-safe="{et}">{e2}</div>'
           + (f'<div id="ephone" data-safe="{et}">{e(m["phone"])}</div>' if m.get("phone") else "")
           + f'<div id="esite" data-safe="{et}"><div class="row"><div class="u">{e(m.get("site") or "")}</div></div>'
           + (f'<div id="edisc">{e(m["disclosure"])}</div>' if m.get("disclosure") else "")
           + '</div></div></div>')

    audio = (f'\n  <audio id="mix" src="{e(m["audio"])}" data-start="0" data-duration="{total}" '
             f'data-track-index="5" data-volume="1"></audio>') if m.get("audio") else ""

    js += [
        'tl.fromTo("#top", {opacity:0, y:-30}, {opacity:1, y:0, duration:.5, ease:"power3.out"}, 0.1);',
        'tl.fromTo("#brand", {opacity:0, x:-30}, {opacity:1, x:0, duration:.5, ease:"power3.out"}, 0.3);'
        if brand else "",
        f'tl.fromTo("#end", {{opacity:0}}, {{opacity:1, duration:{XF}, ease:"power1.inOut"}}, {c:.2f});',
        f'tl.fromTo("#e1", {{opacity:0, y:-30}}, {{opacity:1, y:0, duration:.5, ease:"power3.out"}}, {c + 0.3:.2f});',
        f'tl.fromTo("#e2", {{opacity:0, scale:.9}}, {{opacity:1, scale:1, duration:.55, ease:"back.out(1.5)"}}, {c + 0.7:.2f});',
        f'tl.fromTo("#ephone", {{opacity:0, y:40}}, {{opacity:1, y:0, duration:.5, ease:"power3.out"}}, {c + 1.3:.2f});'
        if m.get("phone") else "",
        f'tl.fromTo("#esite", {{opacity:0}}, {{opacity:1, duration:.5, ease:"power1.out"}}, {c + 1.9:.2f});',
        f'tl.to({{}}, {{duration:0.01}}, {total - 0.01:.2f});',
    ]
    return f"""<!doctype html>
<html lang="he" dir="rtl" data-resolution="{o}" data-variant="{variant}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width={F["w"]}, height={F["h"]}">
<script src="assets/gsap.min.js"></script>
<style>{CSS_BASE}{CSS_VARIANT[variant]}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{total}" data-width="{F["w"]}" data-height="{F["h"]}">{"".join(parts)}
  {top}
  {brand}
  {end}{audio}
</div>
<script>
  window.__timelines = window.__timelines || {{}};
  const tl = gsap.timeline({{ paused: true }});
  {chr(10).join("  " + x for x in js if x).strip()}
  window.__timelines["main"] = tl;
  tl.seek(0);
</script>
</body>
</html>
"""
