/* סיבות מחיקת החשבון - הטוען היחיד של הרשימה: יועצים (crm.html, נטען בעצלות בקבוצה closureReasons),
   חברות יזמיות (developer-crm.html) ובעלי מקצוע (professional-crm.html).
   docs/account-closure.md, "קודים קבועים".

   הרשימה נטענת מ-account_closure_reasons (רק הפעילות - RLS), וה-value של כל תיבה הוא הקוד הקבוע
   שהספירה בפאנל "למה מוחקים" נשענת עליו. close-account מקבל את הקודים (reason_codes) והפירוט
   החופשי (reason), והמסד בונה מהם את הנוסח להתראה וליומן.

   כשל או רשימה ריקה משאירים את מה שכבר בתיבה: ב-crm.html הגיבוי ב-HTML, ובשני הדפים האחרים שש הסיבות
   המקוריות (DEFAULTS) שמצוירות כשהתיבה ריקה. מי שמוסיף/ה סיבה עושה זאת בפאנל ובאישור, לא כאן.
   data-plain על התיבה: התוויות בלי סגנון מוטבע, כי ב-CRM ה-CSS של הדף מעצב אותן. */
(function (global) {
  'use strict';

  var DEFAULTS = [
    ['not_helpful', 'המערכת לא עוזרת לי או לא מביאה פניות'],
    ['other_system', 'אני עובר/ת למערכת או לאפליקציה אחרת'],
    ['too_expensive', 'יקר לי'],
    ['too_complex', 'מסובך או לא נוח לשימוש'],
    ['leaving_field', 'אני מפסיק/ה לעבוד בתחום הנדל״ן'],
    ['duplicate_test', 'חשבון כפול או חשבון בדיקה']
  ];

  // עותק מקומי, כי סדר הטעינה בין קבצי assets אינו מובטח: חייב לברוח מכל חמשת התווים
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var LABEL_STYLE = ' style="display:flex;gap:8px;align-items:flex-start;margin:5px 0;font-size:.86rem;font-weight:400;cursor:pointer"';

  function render(box, rows) {
    var style = box.hasAttribute('data-plain') ? '' : LABEL_STYLE;
    var checked = {};
    box.querySelectorAll('input:checked').forEach(function (i) { checked[i.value] = true; });
    box.innerHTML = rows.map(function (r) {
      return '<label' + style + '><input type="checkbox" name="closureWhy" value="' + esc(r[0]) + '"'
        + (checked[r[0]] ? ' checked' : '') + '> <span>' + esc(r[1]) + '</span></label>';
    }).join('');
  }

  var ClosureReasons = {
    // מציג מיד גיבוי (אם אין כבר), ומחליף ברשימה מהמסד כשהיא מגיעה. טעינה אחת לכל תיבה.
    load: function (box, sb) {
      if (!box || box.dataset.loaded) return;
      box.dataset.loaded = '1';
      if (!box.querySelector('input')) render(box, DEFAULTS);
      if (!sb) return;
      sb.from('account_closure_reasons').select('code, label').eq('status', 'active')
        .order('sort').order('code')
        .then(function (res) {
          var rows = (res && !res.error && res.data) || [];
          if (rows.length) render(box, rows.map(function (r) { return [r.code, r.label]; }));
        }, function () { /* הגיבוי כבר מוצג */ });
    },
    codes: function (box) {
      return box ? Array.prototype.map.call(box.querySelectorAll('input[name="closureWhy"]:checked'),
        function (i) { return i.value; }) : [];
    }
  };

  global.ClosureReasons = ClosureReasons;
})(window);
