#!/usr/bin/env python3
"""בדיקה בלי רשת, בלי קול ובלי רינדור: compose.py והמודל של build.py.

    python marketing/reel_hf/compose_test.py

מה שנבדק: בחירת העריכה לפי מספר המודעה, מבנה הקומפוזיציה ש-HyperFrames דורש
(שורש אחד, clip עם data-start/data-duration, ציר זמן אחד רשום), שהאורך הוא סכום
הסצנות, שטקסט מהמסד עובר בריחה, שאין מקף ארוך, שכיתוב ארוך מקבל גופן קטן יותר,
ושהעריכה לרוחב (‏wide) יוצאת 1920x1080 בלי לשנות את שלוש העריכות לאורך.
מה שלא: המיקום בפועל על המסך - את זה מודד check_safe.cjs בדפדפן.
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compose as C  # noqa: E402


def model(**kw):
    m = {"deal": "למכירה", "price": "₪2,450,000", "price_suffix": "", "agent": "דנה לוי", "agency": "משרד לדוגמה",
         "logo": "assets/logo.png", "listing": 1494, "spec": "5 חדרים · 190 מ״ר · קומה 2 מתוך 4", "addr": "עפולה",
         "phone": "052-000-0000", "site": "shuknadlan.co.il/p/1494", "site_logo": "assets/sn_logo.png",
         "disclosure": "", "audio": "assets/mix.mp3", "closing": {"dur": 5.0, "bg": "assets/p1.jpg"},
         "scenes": [{"img": "assets/p0.jpg", "label": "", "title": "דירת 5 חדרים", "sub": "עפולה", "dur": 4.0},
                    {"img": "assets/p1.jpg", "label": "סלון", "title": "סלון", "sub": "", "dur": 3.0}]}
    m.update(kw)
    return m


def main():
    assert [C.pick_variant(n) for n in (0, 1, 2, 3)] == ["band", "full", "gallery", "band"]
    assert C.pick_variant(None) == "band" and C.pick_variant("1494") == C.VARIANTS[1494 % 3]
    # נכס עם תמונה ראשית לרוחב: רק עריכות שמשאירות אותה רחבה
    assert {C.pick_variant(n, C.WIDE_VARIANTS) for n in range(6)} == {"band", "gallery"}

    for v in C.VARIANTS:
        doc = C.compose(model(), v)
        assert doc.count('data-composition-id="main"') == 1, v
        assert 'data-duration="12.0"' in doc, v                       # 4 + 3 + 5
        assert 'window.__timelines["main"] = tl' in doc and "paused: true" in doc, v
        assert not re.search(r"Math\.random|Date\.now|setTimeout", doc), v
        for clip in re.findall(r'<div id="[^"]+" class="clip[^>]*>', doc):
            assert "data-start=" in clip and "data-duration=" in clip, clip
        assert doc.count('class="clip scene"') == 2, v
        assert 'id="brand"' in doc and 'assets/sn_logo.png' in doc, v   # הלוגו שלנו בכל רילס
        assert not re.search("[–—―]", doc), v
        # סצנה בלי תווית או בלי שורה שנייה: אין אלמנט, ולכן גם אין תנועה שמצביעה עליו
        assert 'id="lb0"' not in doc and '"#lb0"' not in doc, v
        assert 'id="b1"' not in doc and '"#b1"' not in doc, v
        assert '"#lb1"' in doc and '"#b0"' in doc, v

    try:
        C.compose(model(), "zoom")
        raise SystemExit("unknown variant accepted")
    except ValueError:
        pass
    try:
        C.compose(model(scenes=[]), "band")
        raise SystemExit("a reel with no photos accepted")
    except ValueError:
        pass

    doc = C.compose(model(agent='<b>"x"</b>', disclosure="שורת גילוי"), "band")
    assert "<b>" not in doc and "&lt;b&gt;" in doc and "שורת גילוי" in doc
    doc = C.compose(model(logo=None, phone=""), "full")
    assert 'id="elogo"' not in doc and 'id="ephone"' not in doc and '"#ephone"' not in doc

    assert C.fit("סלון", 830, 78) == 78
    assert C.fit("דירת גן 5.5 חדרים עם גינה גדולה מאוד", 830, 78, 46) < 78
    assert C.fit("x" * 200, 830, 78, 46) == 46
    # כיתוב שאינו נכנס גם בגודל המינימלי מתקצר, מהפריט האחרון, ונשאר בתוך הרוחב
    long = "מעלית · חניה · ממ״ד · מרפסת שמש · מחסן · מיזוג"
    for w in (C.CAP_W["band"], C.CAP_W["gallery"]):
        txt, size = C.fit_text(long, w, 78, 46)
        assert txt and long.startswith(txt) and not txt.endswith("·"), txt
        assert len(txt) * size * 0.6 <= w, (txt, size, w)
    assert C.fit_text("סלון", 830, 78, 46) == ("סלון", 78)
    assert C.fit_text(None, 830, 40, 28) == ("", 40)
    doc = C.compose(model(scenes=[{"img": "assets/p0.jpg", "label": "", "title": long, "sub": "", "dur": 4.0}]), "gallery")
    assert "מיזוג" not in doc

    # העריכה לרוחב: במה 1920x1080, ושלוש העריכות לאורך לא השתנו
    assert C.pick_variant(1178, C.LANDSCAPE_VARIANTS) == "wide" and "wide" not in C.VARIANTS
    assert C.orientation("wide") == "landscape" and C.orientation("band") == "portrait"
    wide = model(scenes=[{"img": "assets/p0.jpg", "label": "מטבח", "title": "מטבח", "sub": "", "dur": 4.0, "contain": True},
                         {"img": "assets/p1.jpg", "label": "", "title": "סלון", "sub": "מרווח", "dur": 3.0}])
    doc = C.compose(wide, "wide")
    assert 'data-resolution="landscape"' in doc and 'data-width="1920" data-height="1080"' in doc
    assert 'content="width=1920, height=1080"' in doc and 'data-duration="12.0"' in doc
    assert 'id="ph0" class="ph contain"' in doc and 'id="ph1" class="ph"' in doc   # תמונה לאורך: כולה
    assert "html, body, #root { width:1920px; height:1080px; }" in doc
    assert not re.search("[–—―]", doc)
    for v in C.VARIANTS:
        d = C.compose(model(), v)
        assert 'data-resolution="portrait"' in d and 'data-width="1080" data-height="1920"' in d, v
        assert "1920px; height:1080px" not in d, v
    print("ok")


if __name__ == "__main__":
    main()
