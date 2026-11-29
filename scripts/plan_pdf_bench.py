"""מודד אחד לחילוץ קירות מ-PDF וקטורי: כל קובץ בתיקייה, שורה אחת, ומספר אחד.

    python3 scripts/plan_pdf_bench.py DIR            # כל ה-PDF בתיקייה
    PLAN_CROP=x1,y1,x2,y2 לא נתמך כאן: גיליון עם כמה דירות נמדד בנפרד

האמת היא המידות שהאדריכל כתב בתוכנית (לא הערכה שלנו): לכל מידה כתובה משווים את המרחק שנמדד בין הקירות.
"מדויק" = סטייה עד 10 ס"מ (החלטת תומר). הציון = מידות מדויקות / כל המידות שנקראו. קובץ בלי טקסט אמיתי (ייצוא AutoCAD
שהאותיות בו קווים) אינו נמדד ומסומן "אין מידות", ולא נספר כהצלחה.
אב-טיפוס: הוא עוטף את scripts/plan_pdf_walls.py ומנתח את הפלט שלו.
"""
import os, re, sys, subprocess, glob

here = os.path.dirname(os.path.abspath(__file__))
d = sys.argv[1] if len(sys.argv) > 1 else '.'
TOL = float(os.environ.get('PLAN_TOL_CM', '10'))
rows = []
for f in sorted(glob.glob(os.path.join(d, '*.pdf'))):
    try:
        out = subprocess.run([sys.executable, os.path.join(here, 'plan_pdf_walls.py'), f], capture_output=True, text=True, timeout=300)
    except subprocess.TimeoutExpired:
        rows.append((os.path.basename(f)[:34], 'זמן', '', '', '', '')); continue
    t = out.stdout
    m = re.search(r'dimensions read (\d+) agree (\d+)', t)
    errs = [(float(a), float(b)) for a, b in re.findall(r'^\s+(\d+(?:\.\d+)?) -> ([\d.]+)', t, re.M)]
    if not m or not errs:
        rows.append((os.path.basename(f)[:34], 'אין מידות' if m is None or int(m.group(1)) == 0 else 'לא נמדד', '', '', '', '')); continue
    read = int(m.group(1)); diffs = sorted(abs(a - b) for a, b in errs)
    good = sum(1 for x in diffs if x <= TOL)
    rows.append((os.path.basename(f)[:34], f'{100 * good / len(diffs):.0f}%', f'{good}/{len(diffs)}', f'{diffs[len(diffs) // 2]:.1f}', f'{diffs[-1]:.1f}', f'נקראו {read}'))
print(f'{"קובץ":36}{"ציון":>9}{"מדויקות":>10}{"חציון ס״מ":>11}{"מקס":>8}')
for r in rows: print(f'{r[0]:36}{r[1]:>9}{r[2]:>10}{r[3]:>11}{r[4]:>8}  {r[5]}')
