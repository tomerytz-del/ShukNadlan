"""אב-טיפוס: קירות ומידות חדרים מ-PDF וקטורי (ייצוא AutoCAD), בלי מודל ראייה ובלי הערכת קנה מידה.

    python3 scripts/plan_vector_walls.py plan.pdf --scale 50 [--crop x0,y0,x1,y1] [--probe x,y ...] [--out walls.json]

כל הקואורדינטות בקלט של --crop ו---probe הן נקודות PDF (כמו ב-plan_pdf_walls.py), מראש העמוד.
הפלט ב-ס"מ, עם ראשית בפינה השמאלית העליונה של החיתוך (y כלפי מטה, כמו בתמונה).

למה זה עובד: ייצוא גולמי של AutoCAD שומר את הקווים בקואורדינטות המקור ועוטף אותם ב-transform קבוע. בקובץ שנבדק
(דירה 19, 'מאי סיטי') כל מידות הנטו הכתובות (14 מתוך 14) יצאו מההטלה בסטייה של 0 ס"מ, לעומת 9-15 ס"מ בקריאה
מהתמונה. הקירות הם בדרך כלל הקווים בעובי העט העבה ביותר; הסקריפט בוחר את העט הכבד ביותר שיש בו לפחות
20 זוגות קווים מקבילים ארוכים בעובי קיר (9 עד 32 ס"מ), ולא מניח מספר קבוע, כי כל משרד מגדיר את העטים שלו; --pen מכריע.

מה הוא לא עושה: שמות חדרים (בייצוא גולמי הטקסט הוא קווים), דלתות וחלונות, ומידות כתובות. את אלה קורא מודל שפה
מהתמונה, והקירות שלו מוצמדים לאלה (docs/plan-3d-tour.md, "קירות מ-PDF וקטורי").

נשען על pdftocairo (poppler). ‏`--probe` מדפיס את המידות הפנימיות של החדר שבנקודה, כלומר את המרחק בין הקירות הקרובים בארבעה כיוונים;
חדר פתוח (סלון עם מטבח) יחזיר את הקיר הרחוק, וזה צפוי.
"""
import argparse, collections, json, os, re, subprocess, sys, tempfile

ap = argparse.ArgumentParser()
ap.add_argument('pdf'); ap.add_argument('--scale', type=float, default=50, help='N מתוך 1:N של ההדפסה (ברירת מחדל 50)')
ap.add_argument('--crop'); ap.add_argument('--page', type=int, default=1)
ap.add_argument('--probe', action='append', default=[]); ap.add_argument('--out'); ap.add_argument('--pen', help='עובי העט של הקירות, כפי שמודפס בטבלה')
a = ap.parse_args()
CM_PER_PT = 2.54 / 72 * a.scale

svg = tempfile.mktemp(suffix='.svg')
subprocess.run(['pdftocairo', '-svg', '-f', str(a.page), '-l', str(a.page), a.pdf, svg], check=True, stderr=subprocess.DEVNULL)
s = open(svg).read(); os.remove(svg)
crop = [float(v) for v in a.crop.split(',')] if a.crop else None
OX, OY = (crop[0], crop[1]) if crop else (0.0, 0.0)

def tok(d):
    t = re.findall(r'[MLCZ]|-?[\d.]+', d); i = 0; sub = []; out = []
    while i < len(t):
        c = t[i]
        if c == 'M':
            if sub: out.append(sub)
            sub = [(float(t[i + 1]), float(t[i + 2]))]; i += 3
        elif c == 'L': sub.append((float(t[i + 1]), float(t[i + 2]))); i += 3
        elif c == 'C': sub.append((float(t[i + 5]), float(t[i + 6]))); i += 7
        elif c == 'Z': sub.append(sub[0]); i += 1
        else: i += 1
    if sub: out.append(sub)
    return out

# קווים ישרים אופקיים ואנכיים לפי עובי עט, בנקודות PDF (אחרי ה-transform של כל נתיב)
lines = collections.defaultdict(lambda: ([], []))   # width -> (H, V)
for m in re.finditer(r'<path ([^>]*?)/>', s):
    at = m.group(1); d = re.search(r' d="([^"]+)"', at); sw = re.search(r'stroke-width="([\d.]+)"', at)
    if not d or not sw: continue
    tr = re.search(r'transform="matrix\(([^)]+)\)"', at)
    ma, mb, mc, md, me, mf = [float(v) for v in tr.group(1).split(',')] if tr else (1, 0, 0, 1, 0, 0)
    for sub in tok(d.group(1)):
        for (x1, y1), (x2, y2) in zip(sub, sub[1:]):
            X1, Y1 = ma * x1 + mc * y1 + me, mb * x1 + md * y1 + mf
            X2, Y2 = ma * x2 + mc * y2 + me, mb * x2 + md * y2 + mf
            if crop and not any(crop[0] <= X <= crop[2] and crop[1] <= Y <= crop[3] for X, Y in ((X1, Y1), (X2, Y2))): continue
            if abs(Y1 - Y2) < 0.3: lines[sw.group(1)][0].append((round((Y1 + Y2) / 2 - OY, 2) * CM_PER_PT, min(X1, X2) - OX, max(X1, X2) - OX))
            elif abs(X1 - X2) < 0.3: lines[sw.group(1)][1].append((round((X1 + X2) / 2 - OX, 2) * CM_PER_PT, min(Y1, Y2) - OY, max(Y1, Y2) - OY))

def norm(L):
    # הטווחים נשארים בנקודות; כאן הופכים אותם לס"מ
    return [(c, lo * CM_PER_PT, hi * CM_PER_PT) for c, lo, hi in L]

def merge(L):
    out = []
    for c, lo, hi in sorted(L):
        for o in out:
            if abs(o[0] - c) <= 0.5 and lo <= o[2] + 2 and hi >= o[1] - 2: o[1] = min(o[1], lo); o[2] = max(o[2], hi); break
        else: out.append([c, lo, hi])
    return out

def pairs(L, tmin=4, tmax=32, minlen=30):
    """שני קווים מקבילים במרחק של עובי קיר, עם חפיפה: זה קיר. מחזיר (מרכז, עובי, מ, עד)."""
    L = sorted(L); out = []
    for i, (c, lo, hi) in enumerate(L):
        for c2, lo2, hi2 in L[i + 1:]:
            if c2 - c > tmax: break
            if c2 - c >= tmin and min(hi, hi2) - max(lo, lo2) > minlen: out.append(((c + c2) / 2, c2 - c, max(lo, lo2), min(hi, hi2)))
    return out

# בחירת עט הקירות. מוסכמה: הקירות נשרטטים בעט הכבד ביותר, ולכן לוקחים את הכבד שיש בו לפחות 20 זוגות קווים ארוכים
# (מטר וחצי ומעלה) בעובי קיר. הניסיון לבחור לפי מספר הזוגות הכולל נכשל: עט הדק 1 (רשת ריצוף) ועט 8 (מעקות ומסגרות) יוצרים יותר
# זוגות מהקירות. אם הבחירה שגויה, --pen מכריע, והטבלה שמודפסת כאן מראה מה כל עט מכיל.
cands = {}
for w, (H, V) in lines.items():
    if len(H) + len(V) < 20: continue
    h, v = merge(norm(H)), merge(norm(V))
    cands[w] = (len(pairs(h, 9, 32, 150)) + len(pairs(v, 9, 32, 150)), h, v)
print('עטים (עובי: זוגות קווים ארוכים בעובי קיר):', {w: c[0] for w, c in sorted(cands.items(), key=lambda kv: float(kv[0]))})
pick = a.pen if a.pen else next((w for w in sorted(cands, key=float, reverse=True) if cands[w][0] >= 20), None)
if pick is None or pick not in cands: sys.exit('לא נמצאה שכבת קירות: אין מספיק קווים ישרים, כנראה קובץ סרוק או טקסט כקווים בלבד')
best = (cands[pick][0], pick, cands[pick][1], cands[pick][2])
score, width, H, V = best
WH, WV = pairs(H, 9), pairs(V, 9)
thick = collections.Counter(round(t / 5) * 5 for _, t, _, _ in WH + WV)
print(f'שכבת הקירות: עובי עט {width}; {len(H)} קווים אופקיים, {len(V)} אנכיים; {len(WH)} קירות אופקיים, {len(WV)} אנכיים')
print('עובי קיר (ס"מ):', dict(sorted(thick.items())))

def probe(x, y):
    u, v = (x - OX) * CM_PER_PT, (y - OY) * CM_PER_PT
    xs = [c for c, lo, hi in V if lo - 3 <= v <= hi + 3]; ys = [c for c, lo, hi in H if lo - 3 <= u <= hi + 3]
    l = max((c for c in xs if c < u), default=None); r = min((c for c in xs if c > u), default=None)
    t = max((c for c in ys if c < v), default=None); b = min((c for c in ys if c > v), default=None)
    if None in (l, r, t, b): return None
    return r - l, b - t

for p in a.probe:
    x, y = [float(q) for q in p.split(',')]
    r = probe(x, y)
    print(f'חדר בנקודה {p}:', 'לא סגור' if r is None else f'{r[0]:.0f} x {r[1]:.0f} ס"מ')

if a.out:
    json.dump({'cm_per_pt': CM_PER_PT, 'pen_width': width,
               'h': [dict(c=c, thick=t, a=lo, b=hi) for c, t, lo, hi in WH], 'v': [dict(c=c, thick=t, a=lo, b=hi) for c, t, lo, hi in WV]},
              open(a.out, 'w'), ensure_ascii=False)
    print('נכתב', a.out)
