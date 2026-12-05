"""גיוון קולות בין רילסים - קול אחד לכל רילס, מתוך רשימה של קולות בעברית.

הקריינות של ElevenLabs. הרילס אינו מערבב קולות: הקול נבחר **פעם אחת** לפי
מספר המודעה, כך שאותו נכס מקבל תמיד אותו קול (הפקה חוזרת אינה משנה אותו),
והפרסומים מתחלפים ביניהם.

בלי ELEVENLABS_API_KEY הקובץ הזה אינו עושה דבר, והרילס נשאר בקול הקודם
(‏Azure / edge-tts). כישלון של ElevenLabs באמצע רילס זורק VoiceUnavailable,
ו-run_job.py מפיק את **כל** הרילס מחדש בקול הקודם - לא שורה אחת, כדי שלא
ייצא רילס בשני קולות, ולא fail, כדי שהבקשה לא תעבור ל-fal בגלל קריינות.

הרשימה כאן היא ברירת המחדל. ‏ELEVENLABS_VOICES (מזהים מופרדים בפסיק) מחליף
אותה בלי קומיט. קול מספריית ElevenLabs צריך להיות **מוסף לחשבון** (My
Voices) כדי שה-API יקבל אותו. ‏docs/property-marketing-video.md, "גיוון קולות".
"""
import json
import os
import time
import urllib.error
import urllib.request

API = "https://api.elevenlabs.io/v1/text-to-speech"
DEFAULT_MODEL = "eleven_v4"

# חמשת הקולות שנשמעו ואושרו כדוגמה ב-4.12.2026 (ספריית ElevenLabs, עברית).
VOICES = [
    {"id": "MEuFCMd6dNJqQaLoEa8r", "name": "Dalit"},
    {"id": "AZzja2JCoYeMe9vDQBll", "name": "Erez"},
    {"id": "PhPWomYAknMwwIN7FAh0", "name": "Tamar"},
    {"id": "nuuc5IxOF8nXjwigOQWK", "name": "Shani"},
    {"id": "ZiofZHcEBTn5sRySe5h8", "name": "Nimrod"},
]


class VoiceUnavailable(Exception):
    """ElevenLabs לא החזיר קול. הרילס מופק מחדש בקול הקודם."""


def configured(env=None):
    """רשימת הקולות שבשימוש, או [] כשאין מפתח (= הקול הקודם)."""
    env = os.environ if env is None else env
    if not (env.get("ELEVENLABS_API_KEY") or "").strip():
        return []
    override = [v.strip() for v in (env.get("ELEVENLABS_VOICES") or "").split(",") if v.strip()]
    if override:
        return [{"id": v, "name": v} for v in override]
    return list(VOICES)


def pick(listing_number, voices):
    """קול קבוע לנכס: מספר המודעה מודולו אורך הרשימה. None כשהרשימה ריקה."""
    if not voices:
        return None
    try:
        n = int(listing_number)
    except (TypeError, ValueError):
        n = 0
    return voices[n % len(voices)]


def make_tts(voice, key, model=None, style=None, tries=2, opener=urllib.request.urlopen, sleep=time.sleep):
    """מחזיר פונקציה בחתימה של reel.tts שמדברת בקול הנבחר.

    reel.py מעביר שם קול, קצב וגובה של Azure (‏he-IL-AvriNeural, ‏+12%) - הם
    מתעלמים כאן: הקול כבר נבחר, והקצב הוא של הקול עצמו."""
    model = model or os.environ.get("ELEVENLABS_MODEL") or DEFAULT_MODEL
    # הנחיית טון בסוגריים מרובעים לפני כל שורה ("[upbeat, confident]"). כבויה כברירת
    # מחדל: מודל שאינו מכיר תגיות יקריא אותן בקול, ולכן מדליקים רק אחרי האזנה.
    style = (os.environ.get("ELEVENLABS_STYLE_TAG") or "").strip() if style is None else style
    url = f"{API}/{voice['id']}?output_format=mp3_44100_128"

    def tts(text, out, _voice=None, _rate=None, _pitch=None, **_kw):
        if not (text or "").strip():
            raise ValueError(f"empty voice-over line for {os.path.basename(out)}")
        body = json.dumps({"text": f"{style} {text}" if style else text, "model_id": model}).encode("utf-8")
        last = None
        for k in range(tries):
            req = urllib.request.Request(url, data=body, method="POST", headers={
                "xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg",
                "User-Agent": "shuknadlan-reel"})
            try:
                with opener(req, timeout=60) as r:
                    data = r.read()
                if data:
                    with open(out, "wb") as f:
                        f.write(data)
                    return out
                last = "0-byte audio"
            except urllib.error.HTTPError as e:
                # גוף התשובה אומר למה (מודל לא מוכר, קול שלא בחשבון, מכסה) - זה מה שרואים בלוג
                # בהפקה הראשונה. הוא מגיע מהשירות ואינו מכיל את המפתח.
                try:
                    detail = e.read()[:200].decode("utf-8", "replace").replace("\n", " ")
                except Exception:
                    detail = ""
                last = f"HTTP {e.code} {detail}".strip()
                if e.code in (400, 401, 402, 403, 404, 422):  # מפתח, מכסה או קול שגויים - ניסיון נוסף לא יעזור
                    break
            except Exception as e:  # רשת, timeout
                last = f"{type(e).__name__}: {e}"
            if k + 1 < tries:
                sleep(2 * (k + 1))
        raise VoiceUnavailable(f"elevenlabs {voice.get('name')}: {last}")

    return tts
