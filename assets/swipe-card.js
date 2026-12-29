/* ============================================================================
   הכרטיס של /swipe: הטקסט, ההתאמה של התמונה וכתובות התמונה
   ----------------------------------------------------------------------------
   ‏מקור אחד לשלושה: ‏`assets/swipe.js` (החפיסה), ‏`assets/swipe-first.js` (הכרטיס
   הראשון, לפני הרשימה), ו-`netlify/edge-functions/swipe-first.ts` שמייבאת את
   הקובץ לתופעת הלוואי שלו (‏`globalThis.SwipeCard`), כמו `assets/deals-render.js`.
   כל פער ביניהם נראה כטקסט שמתחלף או תמונה שקופצת כשהכרטיס המלא מגיע.
   פונקציות טהורות בלבד: בשרת אין window, ולכן גישה אליו רק בתוך פונקציות הדפדפן.
   ========================================================================== */
(function (global) {
  'use strict';
  /* פרמטרי הסינון בכתובת. הם גם מה שמחזיק עותק נפרד במטמון ומה שמוותר על הכרטיס מהשרת */
  var PARAMS = ['deal', 'cdeal', 'area', 'rooms', 'budget', 'pmin', 'pmax', 'type', 'photos', 'fair', 'sort', 'view', 'layout', 'hf', 'pid'];
  var COMM_RE = { office: /משרד/, shop: /חנו|שטח מסחרי|קליניק/, industry: /תעשי/, warehouse: /מחס[ןנ]|לוגיסט/, logistics: /לוגיסט|מרלו|מחס[ןנ]|תעשי/ };

  /* ---------- טקסט ---------- */
  function isComm(p) { return p.category === 'commercial'; }
  /* מגורים למודעה: לא מסחרי, ולא משרד/חנות/תעשייה/מחסן/מרלו״ג לפי אותם ביטויים.
     מגרש למגורים נשאר (הביטוי של מגרש מסחרי רחב מדי). */
  function residential(p) {
    return !isComm(p) && !Object.keys(COMM_RE).some(function (k) { return COMM_RE[k].test(p.property_type || ''); });
  }
  function fmtPrice(p) {
    var n = Number(p.price);
    if (!isFinite(n) || n <= 0) return 'לפי בקשה';
    var unit = p.price_unit || (p.deal_type === 'rent' ? 'month' : 'total');
    var s = '₪' + n.toLocaleString('he-IL');
    if (unit === 'sqm') s += p.deal_type === 'rent' ? ' למ״ר לחודש' : ' למ״ר';
    else if (unit === 'month') s += ' לחודש';
    if (isComm(p) && p.price_includes_vat !== true) s += ' + מע״מ';
    return s;
  }
  function maskHouse(t, hn) {
    t = String(t || ''); hn = String(hn == null ? '' : hn).trim();
    if (!t || !hn) return t;
    var re = new RegExp('(^|[^\\d])' + hn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?!\\d)', 'g');
    // "עלייה 5, עפולה" בלי המספר הוא "עלייה, עפולה" ולא "עלייה , עפולה"
    return t.replace(re, '$1').replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/^[\s,·-]+|[\s,·-]+$/g, '').trim();
  }
  function street(p) { return maskHouse(p.street || p.address || '', p.house_number).replace(/^רחוב\s+/, ''); }
  function hood(p) {
    var n = p && p.neighborhoods;
    if (n && n.is_planned) return p.sales_area || '';
    return (n && n.name) || p.sales_area || '';
  }
  function where(p) { var h = hood(p); return [street(p), h && h !== p.city ? h : '', p.city].filter(Boolean).join(', '); }
  // ‏Variant C: שכונה ועיר על הכרטיס בטלפון, בלי רחוב ומספר בית (הגיליון נשאר עם where)
  function area(p) { var h = hood(p); return [h && h !== p.city ? h : '', p.city].filter(Boolean).join(', '); }
  function title(p) { return maskHouse(p.title || '', p.house_number) || p.property_type || 'נכס'; }
  function rooms(p) { var r = Number(p.rooms); return isFinite(r) && r > 0 ? String(Number(r.toFixed(1))) : ''; }
  function facts(p) {
    return [rooms(p) ? rooms(p) + ' חד׳' : '', p.size_sqm ? p.size_sqm + ' מ״ר' : '', p.floor != null && p.floor !== '' ? 'קומה ' + p.floor : ''].filter(Boolean).join(' · ');
  }
  function tag(p) { return isComm(p) ? 'מסחרי' : p.deal_type === 'rent' ? 'להשכרה' : 'למכירה'; }

  /* ---------- כתובת התמונה ---------- */
  /* תמונה מוקטנת מהאחסון (‏render/image). כתובת שאינה מהאחסון שלנו - כמו שהיא.
     ‏data-orig מאפשר חזרה למקור אם ההקטנה נכשלה.
     **תמיד resize=contain** (חלק 6 §0, §4): ‏width לבדו אינו מקטין אלא חותך רצועה
     מהמרכז (ברירת המחדל של Supabase היא cover), ולכן תמונה של 1600×1200 חזרה
     כ-800×1200 - חצי מהתמונה - ולפני ואחרי של אותו זוג נחתכו כל אחד אחרת.
     רוחב של כרטיס מעוגל ל-200 (מטמון), ולא מעל 1600. */
  function sized(u, w) {
    var s = String(u || ''), marker = '/storage/v1/object/public/', at = s.indexOf(marker);
    if (at < 0) return s;
    var path = s.slice(at + marker.length).split(/[?#]/)[0];
    if (w >= 400) w = Math.min(1600, Math.ceil(w / 200) * 200);
    return path ? s.slice(0, at) + '/storage/v1/render/image/public/' + path + '?width=' + w + '&resize=contain&quality=70' : s;
  }
  function lean() { var cn = navigator.connection; return !!(cn && (cn.saveData || /(^|-)2g$/.test(cn.effectiveType || ''))); }
  /* הכרטיס הראשון: תמונה חדה מיד ב-400/800. ‏w: הרוחב שננעל לכתובת (‏SRCW ב-swipe.js) */
  function hero(u) {
    var w = lean() ? 400 : 800, small = sized(u, 400) + ' 400w';
    return { w: w, src: sized(u, w), srcset: w === 400 ? small : small + ', ' + sized(u, 800) + ' 800w' };
  }
  /* ‏preload של אותה כתובת בדיוק. קריאה חוזרת על אותה תמונה לא עושה כלום */
  function preload(u) {
    if (!u) return;
    var h = hero(u), link = document.getElementById('swHeroPre');
    if (link && link.getAttribute('href') === h.src) return;
    if (!link) {
      link = document.createElement('link');
      link.id = 'swHeroPre'; link.rel = 'preload'; link.as = 'image';
      link.setAttribute('fetchpriority', 'high');
    }
    link.setAttribute('imagesizes', '100vw');
    link.setAttribute('imagesrcset', h.srcset);
    link.href = h.src;
    if (!link.isConnected) document.head.appendChild(link);
  }

  /* ---------- התאמת התמונה לכרטיס ---------- */
  /* ‏R8 (P0, תומר 28.10): בטלפון הכרטיס לאורך, ותמונה לרוחב שהוצגה כרצועה (frame) באמצע
     כרטיס כחול הפכה את "חלון התמונה" לקטן. בטלפון - cover תמיד; במחשב כמו קודם */
  function mobileCover(cw, ch) { return window.innerWidth < 760 && cw && ch && cw / ch < 1; }
  /* התאמה לכל תמונה (חלק 6 §3): לאורך - cover עם 50% 42%; לרוחב או ריבוע - frame (ברוחב
     הכרטיס, ממורכזת לגובה, מעל העתק מטושטש); רזולוציה נמוכה - בלי הגדלה מעבר ל-1.5× */
  function fitMode(nw, nh, cw, ch) {
    if (!nw || !nh || !cw || !ch) return 'cover';
    var r = nw / nh, c = cw / ch, v = Math.min(r, c) / Math.max(r, c);
    if (v >= 0.72) return 'cover';
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    /* בכרטיס לאורך רזולוציה נמוכה נמדדת בגובה (שם התמונה נמתחת), בפיקסלים של CSS: תמונה רגילה
       של 1280×720 נמתחת ל-737 בטלפון גבוה - רכה מעט, אבל לא שוב "חלון קטן". ‏low רק מתחת ל-1.5× */
    /* ‏אפשרות E (תומר 30.10): בטלפון תמונה לרוחב מוצגת במלואה כ"חלון" ברוחב מלא בראש
       הכרטיס, מעל העתק מטושטש שלה (‏--win-h ב-fitCard). לאורך - cover כמו קודם. ‏low קודם */
    if (mobileCover(cw, ch)) {
      if (nh * 1.5 < ch) return 'low';
      return r < 0.9 ? 'cover' : 'window';
    }
    return nw * 1.5 / dpr < cw ? 'low' : 'frame';
  }
  /* גובה החלון: הקטן מבין 62% מגובה הכרטיס, והגובה שבו נראים לפחות 60% מרוחב התמונה */
  function windowH(nw, nh, cw, ch) { return Math.round(Math.min(ch * 0.62, cw / ((nw / nh) * 0.6))); }
  function setFit(card, mode, nw, nh, cw, ch) {
    card.setAttribute('data-fit', mode);
    if (mode === 'window') card.style.setProperty('--win-h', windowH(nw, nh, cw, ch) + 'px');
    else card.style.removeProperty('--win-h');
  }
  /* כשהתמונה הגיעה. ברוחב שביקשנו היא הוקטנה - המקור גדול ממנה, ו"רזולוציה נמוכה" אינה חלה עליה */
  function fitImg(card, img, nw, nh, cw, ch) {
    var m = /[?&]width=(\d+)/.exec(img.getAttribute('src') || ''), k = m && nw >= Number(m[1]) - 2 ? 4 : 1;
    var mode = fitMode(nw * k, nh * k, cw, ch);
    setFit(card, mode, nw, nh, cw, ch);
    // רזולוציה נמוכה: הרוחב המוצג לא יותר מפי 1.5 מהמקור (חלק 6 §3)
    img.style.width = mode === 'low' ? Math.round(Math.min(cw * 0.92, nw * 1.5 / Math.min(window.devicePixelRatio || 1, 2))) + 'px' : '';
  }

  global.SwipeCard = {
    PARAMS: PARAMS, COMM_RE: COMM_RE, isComm: isComm, residential: residential, fmtPrice: fmtPrice, maskHouse: maskHouse, street: street, hood: hood,
    where: where, area: area, title: title, rooms: rooms, facts: facts, tag: tag, sized: sized, lean: lean, hero: hero, preload: preload,
    mobileCover: mobileCover, fitMode: fitMode, windowH: windowH, setFit: setFit, fitImg: fitImg
  };
})(typeof window !== 'undefined' ? window : globalThis);
