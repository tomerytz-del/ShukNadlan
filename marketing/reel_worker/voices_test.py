#!/usr/bin/env python3
"""בדיקת גיוון הקולות בלי רשת: python marketing/reel_worker/voices_test.py"""
import io
import os
import sys
import tempfile
import urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.environ.setdefault("REEL_SITE_SECRET", "x" * 32)
import run_job as J  # noqa: E402
import voices as V  # noqa: E402

fails = []


def check(name, ok):
    print(("ok   " if ok else "FAIL ") + name)
    if not ok:
        fails.append(name)


class Resp(io.BytesIO):
    def __enter__(self): return self
    def __exit__(self, *a): return False


# --- בחירה
check("אין מפתח = אין קולות", V.configured({}) == [])
check("מפתח = חמשת הקולות", len(V.configured({"ELEVENLABS_API_KEY": "k"})) == 5)
check("רשימה מהסביבה מחליפה", [v["id"] for v in V.configured({"ELEVENLABS_API_KEY": "k", "ELEVENLABS_VOICES": "a, b"})] == ["a", "b"])
vs = V.configured({"ELEVENLABS_API_KEY": "k"})
check("אותו נכס = אותו קול", V.pick(1494, vs) == V.pick("1494", vs))
check("נכסים עוקבים = קולות שונים", len({V.pick(n, vs)["id"] for n in range(1490, 1495)}) == 5)
check("רשימה ריקה = None", V.pick(1494, []) is None)

# --- הקריאה ל-ElevenLabs
tmp = tempfile.mkdtemp()
out = os.path.join(tmp, "vo.mp3")
seen = {}


def ok_opener(req, timeout=0):
    seen["url"], seen["key"], seen["body"] = req.full_url, req.get_header("Xi-api-key"), req.data
    return Resp(b"ID3audio")


V.make_tts(vs[0], "KEY", opener=ok_opener)("שלום", out, "he-IL-AvriNeural", "+12%", "+0Hz")
check("נכתב קובץ שמע", open(out, "rb").read() == b"ID3audio")
check("הקול שנבחר בכתובת, לא הקול של Azure", vs[0]["id"] in seen["url"] and "Avri" not in seen["url"])
check("המפתח בכותרת", seen["key"] == "KEY")
check("בלי הנחיית טון הטקסט נשלח כמו שהוא", '"[' not in seen["body"].decode())
V.make_tts(vs[0], "KEY", style="[upbeat]", opener=ok_opener)("שלום", out)
check("הנחיית טון נכנסת לפני השורה", '"[upbeat] ' in seen["body"].decode())

calls = []


def flaky(req, timeout=0):
    calls.append(1)
    if len(calls) == 1:
        raise TimeoutError("slow")
    return Resp(b"ok")


V.make_tts(vs[0], "K", opener=flaky, sleep=lambda s: None)("שלום", out)
check("timeout אחד = ניסיון שני מצליח", len(calls) == 2)


def denied(req, timeout=0):
    calls.append(1)
    raise urllib.error.HTTPError(req.full_url, 401, "no", {}, io.BytesIO(b'{"detail":"model_not_found"}'))


calls.clear()
try:
    V.make_tts(vs[0], "K", opener=denied, sleep=lambda s: None)("שלום", out)
    check("401 זורק VoiceUnavailable", False)
except V.VoiceUnavailable as e:
    check("401 זורק VoiceUnavailable, בלי ניסיון חוזר", len(calls) == 1)
    check("הסיבה מהשירות מגיעה ללוג, בלי המפתח", "model_not_found" in str(e) and "K" not in str(e).replace("HTTP", ""))
try:
    V.make_tts(vs[0], "K", opener=ok_opener)("  ", out)
    check("שורה ריקה נדחית", False)
except ValueError:
    check("שורה ריקה נדחית", True)


# --- run_job: נפילה חזרה מפיקה את כל הרילס מחדש בקול הקודם
class FakeReel:
    def __init__(self, fail_first):
        self.fail_first, self.builds = fail_first, []

    def build_reel(self, *a):
        self.builds.append(self.tts)
        if self.fail_first and len(self.builds) == 1:
            raise V.VoiceUnavailable("down")


base = lambda *a, **k: None  # noqa: E731
R = FakeReel(False)
check("הצלחה = שם הקול, הפקה אחת", J.build_with_voice(R, 1494, "t", base, vs[1], "K") == vs[1]["name"] and len(R.builds) == 1 and R.builds[0] is not base)
R = FakeReel(True)
check("כישלון = הפקה שנייה בקול הקודם", J.build_with_voice(R, 1494, "t", base, vs[1], "K") is None and len(R.builds) == 2 and R.builds[1] is base)
R = FakeReel(False)
check("בלי מפתח = הקול הקודם בלבד", J.build_with_voice(R, 1494, "t", base, None, None) is None and R.builds == [base])

sys.exit(1 if fails else 0)
