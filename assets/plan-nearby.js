/* ============================================================================
   "תוכניות בסביבה" בדף הבדיקה (/plan) - תוכניות ב-XPlan של מינהל התכנון
   ברדיוס סביב הנקודה, ולא רק על החלקה (17.12.2026).

   אותו שרת ואותה שכבה (קווים כחולים, 1) כמו netlify/functions/xplan.mjs ו-
   supabase/functions/_shared/xplan.ts - שינוי כתובת או שכבה נעשה בשלושתם.

   למה מהדפדפן ולא מהשרת: ‏ags.iplan.gov.il מציע רק צפנים ישנים ו-Deno נכשל שם
   (‏netlify/functions/xplan.mjs), ואילו לדפדפן הוא עונה, עם CORS לדומיין שלנו.
   הדומיין ב-connect-src של ה-CSP (‏_headers). כשל (חסימה מחוץ לישראל, השרת
   איטי) - החלק פשוט אינו מוצג; הוא לעולם אינו מעכב את הבדיקה עצמה.

   ‏pick טהורה: ‏scripts/plan_nearby_test.cjs. ‏docs/govmap.md, "תוכניות בסביבה".
   ========================================================================== */
(function (root) {
  'use strict';

  var QUERY_URL = 'https://ags.iplan.gov.il/arcgisiplan/rest/services/PlanningPublic/Xplan_6991/MapServer/1/query';
  var RADIUS_M = 400;
  var TIMEOUT_MS = 8000;
  var FIELDS = ['pl_number', 'pl_name', 'internet_short_status', 'station_desc', 'entity_subtype_desc',
    'pl_date_8', 'last_update_date', 'pl_area_dunam', 'pl_url'];
  // מעל זה זו תוכנית של העיר כולה או של האזור (כוללנית, ארצית), לא מידע על הסביבה
  var MAX_DUNAM = 2000;
  var BROAD_KIND = /ארצית|מחוזית|כוללנית|77/;
  // "סיום טיפול" הוא תוכנית שנסגרה (ברובן החלטה שלא לקדם); דחייה וביטול - כמובן
  var CLOSED = /סיום טיפול|נדח|בוטל|ביטול|נגנז|פקע/;
  var APPROVED_YEARS = 3;
  var MAX_EACH = 6;
  var MAVAT_RE = /^https:\/\/mavat\.iplan\.gov\.il\/[A-Za-z0-9\/]+$/;

  function clean(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').replace(/[\u2013\u2014]/g, '-').trim();
    return s.slice(0, max);
  }
  /** "תמא/ 15/ ד" ו-"תמא/15/ד" הם אותה תוכנית */
  function key(n) { return String(n || '').replace(/\s+/g, ''); }

  /**
   * פיצ'רים של XPlan -> { active, approved, more }. ‏exclude: מספרי תוכניות שכבר
   * מוצגות כחלות על החלקה. ‏now: מילישניות (לבדיקה).
   */
  function pick(features, exclude, now) {
    // מה שכבר על החלקה, ומה שכבר נלקח (אותה תוכנית יכולה לחזור פעמיים)
    var seen = {};
    (exclude || []).forEach(function (n) { seen[key(n)] = true; });
    var since = (now || Date.now()) - APPROVED_YEARS * 365.25 * 864e5;
    var active = [], approved = [];
    (features || []).forEach(function (f) {
      var a = (f && f.attributes) || {};
      var number = clean(a.pl_number, 60);
      var k = key(number);
      if (!number || seen[k]) return;
      seen[k] = true;
      if (BROAD_KIND.test(a.entity_subtype_desc || '') || Number(a.pl_area_dunam) > MAX_DUNAM) return;
      var station = clean(a.station_desc, 60);
      var status = clean(a.internet_short_status, 60) || station;
      if (!status || CLOSED.test(status)) return;
      var isApproved = station === 'אישור';
      // תאריך האישור כשיש; אחרת העדכון האחרון במבא"ת (‏dated אומר איזה, כדי שהדף לא יקרא לו "אושרה").
      // לרבות מהמאושרות אין ב-XPlan תאריך אישור, ולכן הקבוצה היא "אישור או עדכון" בשלוש השנים -
      // וכך כותרתה בדף. השמטה שלהן הייתה מורידה גם תוכניות שאושרו השנה.
      var approvedAt = isApproved ? Number(a.pl_date_8) || null : null;
      var date = approvedAt || Number(a.last_update_date) || null;
      if (isApproved && !(date >= since)) return;
      var url = MAVAT_RE.test(String(a.pl_url || '')) ? String(a.pl_url) : null;
      (isApproved ? approved : active).push({
        number: number, name: clean(a.pl_name, 120), status: status, date: date,
        dated: approvedAt ? 'approval' : 'update', url: url
      });
    });
    var byDate = function (x, y) { return (y.date || 0) - (x.date || 0); };
    active.sort(byDate); approved.sort(byDate);
    var more = Math.max(0, active.length - MAX_EACH) + Math.max(0, approved.length - MAX_EACH);
    return { active: active.slice(0, MAX_EACH), approved: approved.slice(0, MAX_EACH), more: more };
  }

  /** התוכניות ברדיוס, כפיצ'רים של XPlan. זורק בכשל או בתום הזמן. */
  function query(lat, lng) {
    var params = new URLSearchParams({
      geometry: lng + ',' + lat, geometryType: 'esriGeometryPoint', inSR: '4326',
      spatialRel: 'esriSpatialRelIntersects', distance: String(RADIUS_M), units: 'esriSRUnit_Meter',
      outFields: FIELDS.join(','), returnGeometry: 'false', f: 'json'
    });
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS) : null;
    return fetch(QUERY_URL + '?' + params, ctrl ? { signal: ctrl.signal } : {})
      .then(function (res) {
        if (!res.ok) throw new Error('XPlan HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        if (json.error) throw new Error('XPlan: ' + (json.error.message || 'error'));
        return json.features || [];
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  root.PlanNearby = { query: query, pick: pick, RADIUS_M: RADIUS_M };
})(typeof globalThis !== 'undefined' ? globalThis : this);
