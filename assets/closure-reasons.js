/* סיבות מחיקת החשבון לחברות יזמיות ולבעלי מקצוע (developer-crm.html, professional-crm.html).
   docs/account-closure.md, "קודים קבועים".

   הרשימה נטענת מ-account_closure_reasons (רק הפעילות - RLS), וה-value של כל תיבה הוא הקוד הקבוע
   שהספירה בפאנל "למה מוחקים" נשענת עליו. close-account מקבל את הקודים (reason_codes) והפירוט
   החופשי (reason), והמסד בונה מהם את הנוסח להתראה וליומן.

   כשל או רשימה ריקה מציגים את שש הסיבות המקוריות (DEFAULTS), כדי שהשאלה לא תיעלם. אותה רשימה
   יושבת ב-crm.html (#closureWhyList) כגיבוי של היועצים; מי שמוסיף/ה סיבה עושה זאת בפאנל ובאישור,
   לא כאן. */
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

  function render(box, rows) {
    var checked = {};
    box.querySelectorAll('input:checked').forEach(function (i) { checked[i.value] = true; });
    box.innerHTML = rows.map(function (r) {
      return '<label style="display:flex;gap:8px;align-items:flex-start;margin:5px 0;font-size:.86rem;font-weight:400;cursor:pointer"><input type="checkbox" name="closureWhy" value="' + esc(r[0]) + '"'
        + (checked[r[0]] ? ' checked' : '') + '> <span>' + esc(r[1]) + '</span></label>';
    }).join('');
  }

  var ClosureReasons = {
    // מציג מיד את הגיבוי, ומחליף ברשימה מהמסד כשהיא מגיעה. טעינה אחת לכל תיבה.
    load: function (box, sb) {
      if (!box || box.dataset.loaded) return;
      box.dataset.loaded = '1';
      render(box, DEFAULTS);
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
