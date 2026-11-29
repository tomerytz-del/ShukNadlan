"""אב-טיפוס: הצמדת קירות המודל לקווים הכהים בתמונת התוכנית, ומדד לדיוק.

    python3 scripts/plan_wall_snap.py plan.jpg model.json            # ציון לפני ואחרי, ו-model.snapped.json
    python3 scripts/plan_wall_snap.py plan.jpg model.json --bench    # ערבול מכוון של הקירות והחלמה

המודל הוא הקובץ שהצופה קורא (`model.walls`: `h` או `v`, ‏`a`, `b` בפיקסלים של התמונה). הצמדה = הזזת קיר
לאורך הציר הניצב לו, עד ±R פיקסלים, למרכז הפס הכהה שבו הוא יושב. הקצוות והפתחים לא זזים.
בלי מודל ראייה ובלי ניחוש: קיר שאין לידו פס כהה מספיק (פחות מ-45% מאורכו) נשאר במקומו ומדווח.

המדדים (על קירות בלבד, לא על ריהוט):
  precision - איזה חלק מאורך הקירות של המודל יושב על פיקסל כהה (קירות עבים: בטווח מרכז הפס)
  recall    - איזה חלק מהפסים הכהים הארוכים בתמונה (ישרים, 3+ פיקסלים עובי) קרוב ל-4 פיקסלים מקיר של המודל
תוכנית בלי קירות כהים (אפורים בלי מילוי) לא מתאימה לשיטה, והמדד יראה זאת: recall נמוך מההתחלה.
"""
import sys, json, random
import numpy as np
from PIL import Image

R = 8            # טווח חיפוש, פיקסלים (כ-20 ס"מ בקנה מידה רגיל)
MIN_COVER = .45  # פחות מזה: אין שם קיר כהה, לא מזיזים
THR = 95         # כהה = בהירות מתחת לזה (קירות שחורים בתוכניות שיווקיות)

def load(path):
    g = np.array(Image.open(path).convert('L')).astype(int)
    return g < THR

def spans(w):
    """קטעי הקיר בלי הפתחים: שם אין קיר לצבוע"""
    a, b, cur, out = w['a'], w['b'], w['a'], []
    for o in sorted(w.get('o', []), key=lambda o: o[1]):
        if o[1] > cur: out.append((cur, o[1]))
        cur = max(cur, o[2])
    if cur < b: out.append((cur, b))
    return out

def cover(mask, w, d=0, band=1):
    H, W = mask.shape
    hz = 'h' in w
    line = (w['h'] if hz else w['v']) + d
    tot = hit = 0
    for s, e in spans(w):
        for t in range(int(s), int(e)):
            for k in range(-band, band + 1):
                y, x = (line + k, t) if hz else (t, line + k)
                if 0 <= y < H and 0 <= x < W and mask[y, x]:
                    hit += 1; break
            tot += 1
    return hit / tot if tot else 0

def snap(mask, walls):
    moved, kept = 0, []
    for w in walls:
        if w.get('t') == 'rail' or not spans(w): continue
        sc = {d: cover(mask, w, d, 0) for d in range(-R, R + 1)}
        best = max(sc.values())
        if best < MIN_COVER: kept.append(w); continue
        good = [d for d, v in sc.items() if v >= best - .05]
        # מרכז הפס: חציון ההיסטים הטובים, וקרוב ל-0 כשיש כמה פסים
        runs, cur = [], [good[0]]
        for d in good[1:]:
            if d == cur[-1] + 1: cur.append(d)
            else: runs.append(cur); cur = [d]
        runs.append(cur)
        run = min(runs, key=lambda r: min(abs(x) for x in r))
        d = run[len(run) // 2]
        if d:
            if 'h' in w: w['h'] += d
            else: w['v'] += d
            moved += 1
    return moved, kept

def precision(mask, walls):
    tot = hit = 0
    for w in walls:
        if w.get('t') == 'rail': continue
        n = sum(e - s for s, e in spans(w)); tot += n; hit += cover(mask, w, 0, 1) * n
    return hit / tot if tot else 0

def long_runs(mask, minlen=30, minthick=3):
    """פיקסלים שיושבים על פס ישר ארוך: אנכי או אופקי, עובי 3 ומעלה"""
    H, W = mask.shape
    out = np.zeros_like(mask)
    for axis in (0, 1):
        m = mask if axis == 0 else mask.T
        o = np.zeros_like(m)
        for i in range(m.shape[0]):
            row, s = m[i], None
            for j in range(m.shape[1] + 1):
                v = row[j] if j < m.shape[1] else False
                if v and s is None: s = j
                if not v and s is not None:
                    if j - s >= minlen: o[i, s:j] = True
                    s = None
        # עובי: מקביל לאורך, לפחות minthick שורות רצופות
        thick = np.zeros_like(o)
        for k in range(minthick):
            sh = np.roll(o, k, axis=0); sh[:k] = False
            thick = thick | sh if k == 0 else thick & sh
        thick = np.zeros_like(o)
        acc = o.copy()
        for k in range(1, minthick):
            sh = np.roll(o, k, axis=0); sh[:k] = False
            acc = acc & sh
        for k in range(minthick):
            sh = np.roll(acc, -k, axis=0)
            if k: sh[-k:] = False
            thick |= sh
        out |= (thick if axis == 0 else thick.T)
    return out

def recall(mask, walls):
    ridge = long_runs(mask)
    H, W = mask.shape
    near = np.zeros((H, W), bool)
    for w in walls:
        if w.get('t') == 'rail': continue
        hz = 'h' in w; line = w['h'] if hz else w['v']
        for s, e in [(w['a'], w['b'])]:
            s, e = max(0, int(s) - 3), int(e) + 3
            if hz: near[max(0, line - 4):line + 5, s:min(W, e)] = True
            else: near[s:min(H, e), max(0, line - 4):line + 5] = True
    n = ridge.sum()
    return (ridge & near).sum() / n if n else 0

def report(tag, mask, walls):
    print(f'{tag:8} precision {precision(mask, walls):.3f}   recall {recall(mask, walls):.3f}')

if __name__ == '__main__':
    img, mp = sys.argv[1], sys.argv[2]
    mask = load(img)
    model = json.load(open(mp)); model = model.get('model', model)
    walls = model['walls']
    if '--bench' in sys.argv:
        truth = json.loads(json.dumps(walls)); random.seed(7)
        for w in walls:
            if w.get('t') == 'rail': continue
            d = random.randint(-6, 6)
            if 'h' in w: w['h'] += d
            else: w['v'] += d
        def err(ws):
            e = [abs((w['h'] if 'h' in w else w['v']) - (t['h'] if 'h' in t else t['v'])) for w, t in zip(ws, truth) if w.get('t') != 'rail']
            return float(np.mean(e)), sum(x <= 3 for x in e) / len(e), sum(x <= 4 for x in e) / len(e)
        report('truth', mask, truth); report('noised', mask, walls)
        print('  error px mean/within3/within4 noised: %.2f %.2f %.2f' % err(walls))
        mv, kept = snap(mask, walls)
        report('snapped', mask, walls)
        print('  error px mean/within3/within4 snapped: %.2f %.2f %.2f   moved %d, no dark line %d' % (*err(walls), mv, len(kept)))
    else:
        report('before', mask, walls)
        mv, kept = snap(mask, walls)
        report('after', mask, walls)
        print(f'moved {mv}, left in place (no dark line) {len(kept)}')
        json.dump({'model': model} if 'model' in json.load(open(mp)) else model, open(mp.replace('.json', '.snapped.json'), 'w'), ensure_ascii=False)
