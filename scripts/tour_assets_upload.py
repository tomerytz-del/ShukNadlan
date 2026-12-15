"""מעלה חבילת סיורים שיושבת ב-assets/tour-pano/ לדלי property-tours תחת pkg/<property_id>/.

הכלי של שלב 1 בהפקה האוטומטית (docs/virtual-tour-360.md, "אחסון החבילה"): מעביר את
הפיילוט של דירה 19 מהאתר לדלי. קבצים שהשם שלהם מתחיל ב-8 התווים הראשונים של מזהה הנכס
(b5099ebf-living.jpg) עולים בלי הקידומת (pkg/<id>/living.jpg).

רץ ב-workflow tour_assets_upload.yml עם SUPABASE_URL ו-SUPABASE_SERVICE_ROLE_KEY.
"""
import os
import re
import sys
import urllib.request

TYPES = {".jpg": "image/jpeg", ".webp": "image/webp", ".mp3": "audio/mpeg", ".mp4": "video/mp4"}


def main() -> int:
    pid = sys.argv[1] if len(sys.argv) > 1 else ""
    if not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", pid):
        print("property_id לא תקין", file=sys.stderr)
        return 2
    base, key = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    src, short = "assets/tour-pano", pid[:8] + "-"
    files = sorted(f for f in os.listdir(src) if f.startswith(short) and os.path.splitext(f)[1] in TYPES)
    if not files:
        print(f"אין קבצים ב-{src} שמתחילים ב-{short}", file=sys.stderr)
        return 1
    failed = 0
    for f in files:
        dest = f"pkg/{pid}/{f[len(short):]}"
        with open(os.path.join(src, f), "rb") as fh:
            body = fh.read()
        req = urllib.request.Request(
            f"{base}/storage/v1/object/property-tours/{dest}", data=body, method="POST",
            headers={"Authorization": f"Bearer {key}", "Content-Type": TYPES[os.path.splitext(f)[1]],
                     "x-upsert": "true", "Cache-Control": "max-age=31536000"})
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                print(f"{res.status} {dest} {len(body)}")
        except urllib.error.HTTPError as e:
            failed += 1
            print(f"{e.code} {dest}: {e.read()[:200]!r}", file=sys.stderr)
    print(f"הועלו {len(files) - failed} מתוך {len(files)}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
