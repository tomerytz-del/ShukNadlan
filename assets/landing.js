/* פס תחתון, פתיחת ההתראה הקיימת, ומדידה.
   ההתראה היא באנר החיפוש השמור (#buyerStartBtn), לא טופס חדש.
   האירועים הם שמות שכבר יש להם תגית ב-GTM: contact_bot נרשם לבד
   מ-data-bot ב-events.js, ולכל הנכסים / קבלו התראה נדחפים כ-search_submit
   עם landing_action. בלי תגית חדשה. */
(function () {
  var hero = document.getElementById("landHero");
  var bar = document.getElementById("landBar");
  if (hero && bar && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        bar.classList.toggle("is-on", !entries[i].isIntersecting);
      }
    }, { threshold: 0 });
    io.observe(hero);
  }

  function resultCount(el) {
    var n = el && el.getAttribute("data-count");
    if (n == null) {
      var all = document.getElementById("landAll") || document.querySelector("[data-land-alert]");
      n = all ? all.getAttribute("data-count") : "0";
    }
    return Number(n) || 0;
  }

  document.addEventListener("click", function (e) {
    var node = e.target && e.target.closest ? e.target : null;
    if (!node || !node.closest) return;
    var alertBtn = node.closest("[data-land-alert]");
    if (alertBtn) {
      e.preventDefault();
      var banner = document.getElementById("buyerBanner");
      var start = document.getElementById("buyerStartBtn");
      /* דף השכרה פותח את ההתראה על "להשכרה". דף מכירה נשאר על "לקנייה". */
      var path = location.pathname || "";
      try { path = decodeURIComponent(path); } catch (err) { /* נשאר כמו שהוא */ }
      /* ‏הסוג והעיר של הדף (‏ShukSilo), ואם הסרגל כבר הוחלף להשכרה - הבחירה שלו.
         בלי ShukSilo (דף נחיתה אחר) נשאר הזיהוי לפי הנתיב. */
      var page = window.ShukSilo && window.ShukSilo.pageOf ? window.ShukSilo.pageOf(location.pathname) : null;
      var now = window.ListingExplorer && window.ListingExplorer.current ? window.ListingExplorer.current() : null;
      var want = now && now.deal ? now.deal : page ? (page.deal === "rent" ? "rent" : "sale") : (/\/דירות-להשכרה\/?$/.test(path) ? "rent" : "");
      var isCm = page && page.category === "commercial";
      var dealBtn = want && !isCm ? document.querySelector('#buyDealToggle button[data-buy-deal="' + want + '"]') : null;
      if (dealBtn && !dealBtn.classList.contains("active")) dealBtn.click();
      /* העיר של הדף: buyer-banner.js קורא את data-city, ואם הבורר כבר נבנה - בוחרים בו */
      var city = now && now.city ? now.city : page && !page.names ? page.cityName : "";
      /* בלי עיר (כל היישובים) - גם הבחירה הקודמת יורדת */
      if (banner && !city) banner.removeAttribute("data-city");
      if (city && banner) {
        banner.setAttribute("data-city", city);
        var citySel = document.getElementById("buyCity");
        var has = citySel && Array.prototype.some.call(citySel.options, function (o) { return o.value === city; });
        if (has && citySel.value !== city) {
          citySel.value = city;
          citySel.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      if (start && start.getAttribute("aria-expanded") !== "true") start.click();
      /* אחרי שהאשף נפתח: השלב הראשון ("מה מחפשים") מתחת לכותרת, ולא הבאנר במרכז המסך -
         שם השלבים נשארו מתחת לפס הדביק ולרצועת העוגיות. ‏scroll-margin-top ב-landing.css */
      var wizard = document.getElementById("buyerWizard");
      var target = wizard && wizard.offsetParent !== null ? wizard : banner;
      if (target && target.scrollIntoView) {
        var go = function () { target.scrollIntoView({ behavior: "smooth", block: "start" }); };
        if (window.requestAnimationFrame) window.requestAnimationFrame(function () { window.requestAnimationFrame(go); });
        else go();
      }
      if (window.shukTrack) window.shukTrack("search_submit", { result_count: resultCount(alertBtn), landing_action: "alert" });
      return;
    }
    var cta = node.closest("[data-land-cta]");
    if (cta && window.shukTrack) {
      window.shukTrack("search_submit", { result_count: resultCount(cta), landing_action: "cta" });
    }
    /* ‏base href="/" הופך href="#id" לכתובת של דף הבית. גוללים בתוך הדף. */
    var jump = node.closest('a[href^="#"]');
    if (jump) {
      var id = (jump.getAttribute("href") || "").slice(1);
      var dest = id ? document.getElementById(id) : null;
      if (dest) {
        e.preventDefault();
        dest.scrollIntoView({ behavior: "smooth", block: "start" });
        if (history.replaceState) history.replaceState(null, "", location.pathname + location.search + "#" + id);
      }
    }
  }, true);

  var LANDING_HELLO = 'שלום, הגעתי מהאתר מדף הנחיתה בעפולה ואשמח לעזרה';
  if (window.ShukBot && typeof window.ShukBot.link === "function") {
    var links = document.querySelectorAll("[data-land-wa]");
    for (var i = 0; i < links.length; i++) {
      var hello = links[i].getAttribute("data-hello") || LANDING_HELLO;
      var href = window.ShukBot.link(hello);
      if (!href) continue;
      links[i].setAttribute("href", href);
      links[i].hidden = false;
    }
  }
})();
