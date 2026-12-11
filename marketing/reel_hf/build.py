#!/usr/bin/env python3
"""רילס נכס ב-HyperFrames, מקצה לקצה, מנתוני נכס אחד.

    python marketing/reel_hf/build.py --data job_data.json --out <dir> [--variant band|full|gallery|wide] [--landscape] [--render]

--data הוא מה ש-reel-producer?action=job_data מחזיר (property, images,
image_tags, neighborhood, agent, agency, disclosure_line). הפלט: פרויקט
HyperFrames ב-<dir> (index.html + assets/), ועם --render גם reel.mp4.

**מה משותף עם תבנית D, ולמה:** בחירת התמונות, הכיתובים ותסריט הקריינות
באים מ-reel_worker/tools/reel.py (‏plan, ‏v3_script) בלי לגעת בו - אותן
עובדות, אותו ניקוד, אותו סינון של תמונה עם מיתוג של אחרים. הקול דרך
voices.py (קול אחד לרילס). מה ששונה הוא רק התמונה שעל המסך: HTML + GSAP
ש-HyperFrames מרנדר, בשלוש עריכות לאורך (‏compose.py) שנבחרות לפי מספר המודעה,
ובעריכה אחת לרוחב (‏wide, 1920x1080) לבקשה של נכס עם תמונה ראשית לרוחב.

**מה אין כאן, בכוונה:** תמונת הסוכן/ת (בתבנית D היא עוברת הסרת רקע ותלויה
ב-show_photo_in_ads) - כאן מופיע לוגו המשרד בלבד, ולכן אין שאלת הסכמה.

**בייצור** הקובץ הזה נקרא מ-reel_worker/run_job.py (‏build_voiced) בשני מקרים:
בקשה של סוכן/ת לנכס עם תמונה ראשית לרוחב (‏landscape: סרטון 16:9), ורילס ש-Grok
ביקש לשיווק (לאורך, כמו כל רילס). הדיווח
ל-reel-producer, ההעלאה והכישלון נשארים שם. ‏docs/property-marketing-video.md,
"תבנית HyperFrames".
"""
import argparse
import functools
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WORKER = os.path.join(os.path.dirname(HERE), "reel_worker")
sys.path.insert(0, HERE)
sys.path.insert(0, WORKER)
import compose as C  # noqa: E402

HF = "hyperframes@0.10.15"
GAP = 0.25           # נשימה בין משפטים, כמו בתבנית D
MIN_SCENE = 2.6
MUSIC_UNDER_DB = 17  # המוזיקה מתחת לקריינות, בדציבלים (ממוצע מול ממוצע)


def sh(cmd, **kw):
    r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, **kw)
    if r.returncode:
        raise RuntimeError("command failed: " + " ".join(cmd[:4]) + "\n" + r.stderr[-1500:])
    return r


def duration(path):
    return float(sh(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]).stdout.strip())


def mean_db(path):
    err = sh(["ffmpeg", "-v", "info", "-i", path, "-af", "volumedetect", "-f", "null", "-"]).stderr
    m = re.search(r"mean_volume:\s*(-?[\d.]+) dB", err)
    if not m:
        raise RuntimeError(f"no mean_volume for {path}")
    return float(m.group(1))


@functools.lru_cache(maxsize=1)
def load_kit():
    """reel.py של הערכה, כמו ש-run_job.py טוען אותו. לא נערך ולא מועתק. פעם אחת לריצה."""
    import run_job as RJ
    spec = importlib.util.spec_from_file_location("reel", os.path.join(WORKER, "tools", "reel.py"))
    R = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(R)
    return R, RJ


CONTAIN_BELOW = 1.3   # ביחס רוחב/גובה מתחת לזה, תמונה בסרטון לרוחב מוצגת כולה ולא נחתכת


def is_narrow(path):
    """תמונה לאורך או כמעט ריבועית. ב-cover על במה 16:9 היא הייתה מאבדת חצי מגובהה."""
    from PIL import Image
    w, h = Image.open(path).size
    return w < CONTAIN_BELOW * h


def to_png(src, dst, max_px=None, trim=False):
    """ממיר ל-png/jpg ומקטין. trim חותך שוליים אחידים (לבנים או שקופים) (לוגו של משרד מגיע
    לעתים קרובות כסמל קטן באמצע ריבוע לבן, ואז הוא נעלם בגודל של 108 פיקסלים)."""
    from PIL import Image, ImageChops, ImageOps
    im = ImageOps.exif_transpose(Image.open(src))   # תמונה מטלפון: הכיוון ב-EXIF, כמו prep_bg בתבנית D
    im = im.convert("RGBA") if dst.endswith(".png") else im.convert("RGB")
    if trim:
        flat = Image.new("RGB", im.size, "#fff")
        flat.paste(im, mask=im.split()[3])
        edge = flat.getpixel((0, 0))       # צבע השוליים בפועל (לא תמיד לבן נקי)
        box = ImageChops.difference(flat, Image.new("RGB", im.size, edge)).convert("L").point(lambda v: 255 if v > 24 else 0).getbbox()
        if box and (box[2] - box[0]) > 8 and (box[3] - box[1]) > 8:
            im = im.crop(box)
    if max_px:
        im.thumbnail((max_px, max_px))
    im.save(dst)


def model(p, slides, R, disc):
    """מחרוזות התצוגה. רק שדות מהמסד, דרך אותן פונקציות עזר של תבנית D."""
    Q = R.Q
    num, suf = Q.price_parts(p)
    spec = " · ".join(x for x in (
        f"{Q.fmt_num(p['rooms'])} חדרים" if p.get("rooms") and p.get("category") == "residential" and not Q.is_lot(p) else None,
        f"{Q.fmt_num(Q.size_of(p))} מ״ר" if Q.size_of(p) else None,
        Q.floor_text(p)) if x)
    n = p.get("listing_number")
    return {
        "deal": Q.deal_word(p), "price": f"₪{num}" if num else "", "price_suffix": suf.replace('"', "״"),
        "agent": p.get("agent_name") or "", "agency": Q.nodash(p.get("agency_name") or "").replace('"', "״"),
        "listing": n, "spec": spec,
        "addr": ", ".join(x for x in (Q.public_neighborhood(p), p.get("city")) if x),
        "phone": Q.fmt_phone(p.get("agent_phone")), "site": f"shuknadlan.co.il/p/{n}" if n else "shuknadlan.co.il",
        "disclosure": (disc or "").replace('"', "״"),
        "scenes": [{"label": R.LABEL.get(s["kind"], "") if s["kind"] != "opener" else "",
                    "title": (s.get("title") or "").replace('"', "״"), "sub": (s.get("sub") or "").replace('"', "״")}
                   for s in slides if s["kind"] != "closing"],
    }


def mix_audio(vo_files, starts, total, music, tr, out):
    """פס קול אחד: המשפטים בזמנים שלהם, ומתחתם המוזיקה בעוצמה שנגזרת ממדידה."""
    inputs, filt, labels = [], [], []
    for i, (f, s) in enumerate(zip(vo_files, starts)):
        inputs += ["-i", f]
        filt.append(f"[{i}:a]aresample=44100,adelay={int(s * 1000)}:all=1[v{i}]")
        labels.append(f"[v{i}]")
    filt.append(f"{''.join(labels)}amix=inputs={len(vo_files)}:normalize=0:dropout_transition=0[vo]")
    if music:
        vo_db = sum(mean_db(f) for f in vo_files) / len(vo_files)
        gain = (vo_db - MUSIC_UNDER_DB) - mean_db(music)
        k = len(vo_files)
        inputs += ["-ss", str(tr.get("start", 0)), "-i", music]
        eq = (tr.get("eq") + ",") if tr.get("eq") else ""
        filt.append(f"[{k}:a]aresample=44100,{eq}volume={gain:.1f}dB,afade=t=in:d=0.4,"
                    f"afade=t=out:st={total - 1.4:.2f}:d=1.4[mu]")
        filt.append("[vo][mu]amix=inputs=2:normalize=0:dropout_transition=0[a]")
    else:
        filt.append("[vo]anull[a]")
    sh(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", ";".join(filt), "-map", "[a]",
        "-t", f"{total:.2f}", "-ar", "44100", "-ac", "2", "-b:a", "192k", out])


def pick_music(track=None):
    """(קובץ, מטא) של הרצועה. track = השם ש-run_job.fetch_music החזיר; בלי שם (הרצה
    ביד) - ברירת המחדל אם הקובץ כאן, ואחרת funky_house שבריפו."""
    music_dir = os.path.join(WORKER, "brand", "music")
    tracks = json.load(open(os.path.join(music_dir, "tracks.json"), encoding="utf-8"))
    for key in dict.fromkeys([track or tracks["default"], "funky_house"]):
        f = os.path.join(music_dir, tracks["tracks"][key]["file"])
        if os.path.exists(f):
            return f, tracks["tracks"][key]
    print("::warning::no music file found; the reel will have voice only", file=sys.stderr)
    return None, {}


def build(data, out, tts, variant=None, music=None, track=None, render=False, wide=False, landscape=False):
    """בונה את הפרויקט ב-out. מחזיר {"variant", "video", "cover", "duration"}.
    tts(text, dst) כותב משפט אחד לקובץ. wide: רילס לאורך, רק בעריכות שמשאירות תמונה
    לרוחב רחבה. landscape: סרטון 1920x1080 (העריכה wide)."""
    R, RJ = load_kit()
    p = RJ.snapshot_property(data)
    n = p.get("listing_number")
    if landscape:
        variant = variant or C.pick_variant(n, C.LANDSCAPE_VARIANTS)
        if variant not in C.LANDSCAPE_VARIANTS:
            raise ValueError(f"variant {variant!r} is portrait; a landscape video needs {C.LANDSCAPE_VARIANTS}")
    variant = variant or C.pick_variant(n, C.WIDE_VARIANTS if wide else None)
    disc = data.get("disclosure_line") or None

    story = R.plan(p)
    photos = [s for s in story if s["kind"] != "closing"][:4]
    slides = photos + [story[-1]]
    lines = R.v3_script(p, slides)
    if any(not (l or "").strip() for l in lines):
        raise RuntimeError(f"empty voice-over line: {lines}")

    # ---- קול: משפט לכל סצנה, באותו קיצוץ שקט של תבנית D. לפני ההורדות, כדי שכישלון
    # של הקול (ואז בנייה מחדש בקול אחר) לא יוריד את התמונות פעמיים.
    os.makedirs(out, exist_ok=True)
    vo, vo_d = [], []
    for i, line in enumerate(lines):
        raw, cut = os.path.join(out, f"vo{i}_raw.mp3"), os.path.join(out, f"vo{i}.wav")
        tts(line, raw)
        if not os.path.exists(raw) or os.path.getsize(raw) == 0:
            raise RuntimeError(f"0-byte voice file for line {i + 1}")
        sh(["ffmpeg", "-y", "-v", "error", "-i", raw, "-af",
            "silenceremove=start_periods=1:start_threshold=-50dB,areverse,"
            "silenceremove=start_periods=1:start_threshold=-60dB,areverse,adelay=40:all=1,apad=pad_dur=0.04",
            "-ar", "44100", "-ac", "2", cut])
        vo.append(cut)
        vo_d.append(duration(cut))

    assets = os.path.join(out, "assets")
    os.makedirs(assets, exist_ok=True)
    shutil.copy(os.path.join(HERE, "vendor", "gsap.min.js"), os.path.join(assets, "gsap.min.js"))
    shutil.copy(os.path.join(WORKER, "fonts", "Rubik-VariableFont_wght.ttf"), os.path.join(assets, "rubik.ttf"))
    to_png(os.path.join(WORKER, "brand", "logo_transparent.png"), os.path.join(assets, "sn_logo.png"), 320)

    m = model(p, slides, R, disc)
    m["site_logo"] = "assets/sn_logo.png"
    for i, s in enumerate(photos):
        raw = os.path.join(assets, f"raw{i}")
        RJ.download(s["url"], raw)
        to_png(raw, os.path.join(assets, f"p{i}.jpg"), 2200)
        os.remove(raw)
        m["scenes"][i]["img"] = f"assets/p{i}.jpg"
        if landscape:
            m["scenes"][i]["contain"] = is_narrow(os.path.join(assets, f"p{i}.jpg"))
    if p.get("agency_logo"):
        try:
            raw = os.path.join(assets, "rawlogo")
            RJ.download(p["agency_logo"], raw)
            to_png(raw, os.path.join(assets, "logo.png"), 400, trim=True)
            os.remove(raw)
            m["logo"] = "assets/logo.png"
        except Exception as ex:  # לוגו שלא ירד אינו סיבה לא להפיק - השם והמשרד בטקסט
            print(f"::warning::agency logo unavailable ({ex})", file=sys.stderr)

    # ---- ציר הזמן: כל סצנה עולה רבע שנייה לפני המשפט שלה
    durs = [max(MIN_SCENE, d + GAP + (0.25 if i == 0 else 0)) for i, d in enumerate(vo_d[:-1])]
    starts, t = [], 0.0
    for d in durs:
        starts.append(t + 0.25)
        t += d
    starts.append(t + 0.35)
    closing = max(4.5, vo_d[-1] + 1.4)
    total = t + closing
    for s, d in zip(m["scenes"], durs):
        s["dur"] = round(d, 2)
    m["closing"] = {"dur": round(closing, 2), "bg": m["scenes"][-1]["img"]}

    tr = {}
    if music is None:
        music, tr = pick_music(track)
    mix_audio(vo, starts, total, music, tr, os.path.join(assets, "mix.mp3"))
    m["audio"] = "assets/mix.mp3"

    with open(os.path.join(out, "index.html"), "w", encoding="utf-8") as f:
        f.write(C.compose(m, variant))
    for name, body in (("hyperframes.json", {"paths": {"assets": "assets"}}),
                       ("meta.json", {"id": f"reel{n}", "name": f"reel{n}"}),
                       ("package.json", {"name": f"reel{n}", "private": True, "type": "module"})):
        with open(os.path.join(out, name), "w", encoding="utf-8") as f:
            json.dump(body, f)

    res = {"variant": variant, "video": None, "cover": None, "duration": round(total, 2)}
    if render:
        video, cover = os.path.join(out, "reel.mp4"), os.path.join(out, "cover.jpg")
        sh(["npx", "--yes", HF, "render", "--output", video], cwd=out, timeout=900)
        if not os.path.exists(video) or os.path.getsize(video) < 100_000:
            raise RuntimeError("hyperframes finished without a usable reel.mp4")
        # תמונת השער: הסצנה הראשונה אחרי שהכיתוב והשורה העליונה כבר במקומם
        sh(["ffmpeg", "-y", "-v", "error", "-ss", "1.6", "-i", video, "-frames:v", "1", "-q:v", "3", cover])
        res.update(video=video, cover=cover)
    return res


def voice_candidates(R, RJ, listing_number, env=None):
    """[(שם, tts)] לפי סדר הניסיון: הקול שנבחר ב-ElevenLabs (אם יש מפתח), ואחריו הקול
    הקודם - ‏Azure כשיש מפתח, אחרת edge-tts. אותו סדר כמו בתבנית D."""
    import voices as V
    env = os.environ if env is None else env
    v, rate, pitch = R.VOICES["male"]
    out = []
    voice = V.pick(listing_number, V.configured(env))
    if voice:
        out.append((voice["name"], V.make_tts(voice, env["ELEVENLABS_API_KEY"])))
    if env.get("AZURE_SPEECH_KEY") and env.get("AZURE_SPEECH_REGION"):
        out.append(("default (azure)", lambda text, dst: RJ.azure_tts(text, dst, v, rate, pitch)))
    else:
        base = R.tts
        out.append(("default (edge)", lambda text, dst: base(text, dst, v, rate, pitch)))
    return out


def build_voiced(data, out, **kw):
    """build עם גיוון הקולות: כש-ElevenLabs נכשל, כל הרילס נבנה מחדש בקול הקודם
    (לא שורה אחת - שלא ייצא רילס בשני קולות). מחזיר את תוצאת build + "voice"."""
    import voices as V
    R, RJ = load_kit()
    n = (data.get("property") or {}).get("listing_number")
    cands = voice_candidates(R, RJ, n)
    for i, (name, tts) in enumerate(cands):
        try:
            res = build(data, out, tts=tts, **kw)
            res["voice"] = name
            return res
        except V.VoiceUnavailable as ex:
            if i + 1 == len(cands):
                raise
            print(f"::warning::{ex}; rendering again with the default voice", file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, help="JSON בצורה של reel-producer?action=job_data")
    ap.add_argument("--out", required=True)
    ap.add_argument("--variant", choices=C.VARIANTS + C.LANDSCAPE_VARIANTS, help="ברירת מחדל: לפי מספר המודעה")
    ap.add_argument("--wide", action="store_true", help="רילס לאורך, רק עריכות שמשאירות תמונה לרוחב רחבה")
    ap.add_argument("--landscape", action="store_true", help="סרטון לרוחב, 1920x1080")
    ap.add_argument("--music", help="קובץ מוזיקה; ברירת מחדל: brand/music של reel_worker")
    ap.add_argument("--render", action="store_true")
    a = ap.parse_args()
    data = json.load(open(a.data, encoding="utf-8"))
    res = build_voiced(data, a.out, variant=a.variant, music=a.music, render=a.render, wide=a.wide,
                       landscape=a.landscape)
    print(f"voice: {res['voice']}")
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
