/* ============================================================================
   דף העיר
   ----------------------------------------------------------------------------
   מקור אחד לשרת ולדפדפן, כמו assets/silo-render.js. הקובץ נטען כ-<script src>
   ומיובא ב-netlify/edge-functions/city-hub-page.ts (globalThis.ShukCityHub).
   אין export.

   /afula הוא דף העיר של עפולה (דף השוק הוא /). /tiberias הוא דף השוק,
   ולכן דף העיר של טבריה הוא /n/tiberias. forPath מחזיר null לכתובת שאינה
   דף עיר, כולל שוק שאינו חי.

   המספרים מגיעים מהקריאות ב-requests(). אין כאן מספר קבוע. בלוק בלי נתון
   לא נכתב. ספירת שכונה היא נכסים פעילים (status=active על neighborhood_id),
   אותה ספירה ש-neighborhood_page מחזיר ב-props_active. הרשימה היא השכונות
   שיש להן דף ב-neighborhood_pages_public, כולל מי שאינו ב-11 של דפי הסילו.
   ========================================================================== */
(function (root) {
  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  var SUPABASE = "https://obookujgolazrwycsiyn.supabase.co";
  var IMG_HOST = SUPABASE + "/storage/v1/object/public/";
  var LISTINGS_LIMIT = 12;
  var CITY = "עפולה";
  var CITY_ID = "c2a8426f-7bac-4c48-bcb5-53a5ca06f001";
  var SITE_NAME = "שוק הנדל״ן";
  var H1 = "נדל״ן בעפולה";
  var TITLE = "נדל״ן בעפולה: דירות ובתים למכירה ולהשכרה, שכונות ומחירי עסקאות | שוק נדל״ן";
  var DESCRIPTION = "נדל״ן בעפולה: דירות, בתים ונכסים מסחריים למכירה ולהשכרה מיועצי הנדל״ן בעיר, מחירי עסקאות לפי שכונה, מדריכי שכונות ומשרדי התיווך בעפולה.";
  var FLATS = ["דירה", "דופלקס", "טריפלקס", "סטודיו/לופט", "יחידת דיור", "מרתף/פרטר", "דירת גן", "גג/פנטהאוז", "מיני פנטהאוז"];
  /* שלושת המדריכים שהדף מציג, בסדר הקבוע. כתבה שאינה published לא חוזרת. */
  var GUIDE_SLUGS = [
    "מדריך-השכונות-של-עפולה-dd9519",
    "מדריך-שכונת-גבעת-המורה-בעפולה-נוף-יער-וקהילה-על-ההר",
    "מדריך-שכונת-לב-העמק-C1-בעפולה-שכונת-הרכבת-החדשה-301685",
  ];

  /* עפולה: אותם מחרוזות שהיו קבועות כאן. טבריה: רק דפים שקיימים
     (/tiberias/דירות-למכירה ו-/tiberias/מתווכים), בלי מדריכים של עפולה. */
  var AFULA = {
    slug: "afula",
    path: "/afula",
    city: CITY,
    cityId: CITY_ID,
    dealsSlug: "afula",
    h1: H1,
    title: TITLE,
    description: DESCRIPTION,
    guides: GUIDE_SLUGS,
    listingsHref: "/?city=" + enc(CITY),
    marketSlug: "",
    marketLabel: "עפולה והעמק",
  };
  var TIBERIAS = {
    slug: "tiberias",
    path: "/n/tiberias",
    city: "טבריה",
    cityId: "7214fb88-79d7-4391-94ee-3b797b535ea3",
    dealsSlug: "tiberias",
    h1: "נדל״ן בטבריה",
    title: "נדל״ן בטבריה: דירות למכירה ולהשכרה, שכונות ומחירי עסקאות | שוק נדל״ן",
    description: "נדל״ן בטבריה: דירות ובתים למכירה ולהשכרה מיועצי הנדל״ן בעיר, מחירי עסקאות לפי שכונה ומשרדי התיווך בטבריה.",
    guides: [],
    listingsHref: "/tiberias",
    marketSlug: "tiberias",
    marketLabel: "טבריה והכנרת",
    /* דף השוק, לא /. דירות למכירה הוא דף נחיתה חי. אין דף השכרה נפרד. */
    home: "/tiberias",
    saleHref: "/tiberias/דירות-למכירה",
    rentHref: "/tiberias#allProps-rent",
  };

  function enc(s) { return encodeURIComponent(s); }

  function pgIn(values) {
    var parts = [];
    for (var i = 0; i < values.length; i++) {
      parts.push('"' + enc(values[i]).replace(/'/g, "%27") + '"');
    }
    return "(" + parts.join(",") + ")";
  }

  function num(n) { return Math.round(Number(n) || 0).toLocaleString("en-US"); }
  function bdi(inner) { return "<bdi>" + inner + "</bdi>"; }
  function money(n) {
    var v = Number(n);
    if (!isFinite(v) || v <= 0) return "";
    return "₪" + num(v);
  }

  function requests(place) {
    var city = "city=eq." + enc(place.city);
    var active = "status=eq.active&" + city;
    var specs = [
      {
        key: "listings",
        shape: "array",
        count: true,
        url: SUPABASE + "/rest/v1/properties?select=id,title,price,price_unit,rooms,size_sqm,property_type,deal_type,category,images,city,created_at,features,sales_area,neighborhoods(name)&"
          + active + "&order=listed_at.desc&limit=" + LISTINGS_LIMIT,
      },
      {
        key: "stock",
        shape: "array",
        count: true,
        url: SUPABASE + "/rest/v1/properties?select=category,deal_type,rooms,property_type&"
          + active + "&limit=1000",
      },
      {
        key: "agencies",
        shape: "array",
        count: true,
        url: SUPABASE + "/rest/v1/agencies?select=id,slug,name,logo_url,city_id,service_markets&slug=not.is.null&order=name.asc&limit=500",
      },
      {
        key: "members",
        shape: "array",
        url: SUPABASE + "/rest/v1/agency_members_public?select=agency_id,service_markets&limit=1000",
      },
      {
        key: "cities",
        shape: "array",
        url: SUPABASE + "/rest/v1/market_cities_public?select=city_id&market_slug=eq."
          + enc(place.marketSlug || "afula-emek") + "&limit=1000",
      },
      {
        key: "pages",
        shape: "array",
        method: "POST",
        body: "{}",
        url: SUPABASE + "/rest/v1/rpc/neighborhood_pages_public",
      },
      {
        key: "counts",
        shape: "array",
        url: SUPABASE + "/rest/v1/neighborhoods?city_id=eq." + place.cityId
          + "&select=slug,name,properties(count)&properties.status=eq.active",
      },
      {
        key: "deals",
        shape: "object",
        method: "POST",
        body: '{"p_slug":"' + place.dealsSlug + '"}',
        url: SUPABASE + "/rest/v1/rpc/deal_settlement_page",
      },
    ];
    if (place.guides && place.guides.length) {
      specs.push({
        key: "guides",
        shape: "array",
        url: SUPABASE + "/rest/v1/articles_public?select=slug,title,subtitle,category,cover_url,published_at&slug=in."
          + pgIn(place.guides),
      });
    }
    return specs;
  }

  /* ok=false או גוף לא צפוי: null. מערך ריק ואובייקט הם תשובה. */
  function taken(spec, ok, body, contentRange) {
    if (!ok) return null;
    if (spec.shape === "array") {
      if (!Array.isArray(body)) return null;
      var match = /\/(\d+)\s*$/.exec(contentRange || "");
      return { rows: body, total: match ? Number(match[1]) : null, counted: !!match };
    }
    if (body == null) return null;
    if (typeof body !== "object" || Array.isArray(body)) return null;
    return body;
  }

  function firstImage(p) {
    var imgs = p && p.images;
    if (typeof imgs === "string" && imgs.indexOf(IMG_HOST) === 0) return imgs;
    if (!Array.isArray(imgs)) return "";
    for (var i = 0; i < imgs.length; i++) {
      if (typeof imgs[i] === "string" && imgs[i].indexOf(IMG_HOST) === 0) return imgs[i];
    }
    return "";
  }

  function hoodName(p) {
    var n = p && p.neighborhoods;
    if (Array.isArray(n)) n = n[0];
    if (n && typeof n === "object" && n.name) return String(n.name);
    if (p && p.sales_area) return String(p.sales_area);
    return "";
  }

  function countStock(rows) {
    var out = { flats: 0, rentFlats: 0, r3: 0, r4: 0, r5: 0, houses: 0, commercial: 0 };
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i] || {};
      var type = String(row.property_type || "");
      var rooms = Number(row.rooms);
      if (row.category === "commercial") { out.commercial++; continue; }
      if (row.deal_type === "rent") {
        if (FLATS.indexOf(type) >= 0) out.rentFlats++;
        continue;
      }
      if (row.deal_type !== "sale") continue;
      if (FLATS.indexOf(type) >= 0) out.flats++;
      if (rooms === 3) out.r3++;
      if (isFinite(rooms) && rooms >= 4 && rooms < 5) out.r4++;
      if (isFinite(rooms) && rooms >= 5) out.r5++;
      if (type === "בית פרטי/קוטג'") out.houses++;
    }
    return out;
  }

  function hoodsOf(place, pages, counts) {
    if (!pages || !Array.isArray(pages.rows)) return null;
    var live = null;
    if (counts && Array.isArray(counts.rows)) {
      live = {};
      for (var i = 0; i < counts.rows.length; i++) {
        var row = counts.rows[i];
        var bag = row && row.properties;
        var n = bag && bag[0] ? Number(bag[0].count) : NaN;
        if (row && row.slug && isFinite(n)) live[row.slug] = n;
      }
    }
    var out = [];
    var seen = {};
    for (var j = 0; j < pages.rows.length; j++) {
      var p = pages.rows[j];
      if (!p || p.city_slug !== place.slug || !p.slug || !p.name || seen[p.slug]) continue;
      seen[p.slug] = 1;
      var count = null;
      if (live && Object.prototype.hasOwnProperty.call(live, p.slug)) count = live[p.slug];
      else if (p.props != null && isFinite(Number(p.props))) count = Number(p.props);
      out.push({ name: String(p.name), slug: String(p.slug), count: count });
    }
    out.sort(function (a, b) {
      var ac = a.count == null ? -1 : a.count;
      var bc = b.count == null ? -1 : b.count;
      if (ac !== bc) return bc - ac;
      return a.name.localeCompare(b.name, "he");
    });
    return out;
  }

  /* ‏{עיר} בכתבה כללית - שם העיר של השוק של הדף (ShukMarkets.cityArticle) */
  function guidesOf(got, place) {
    if (!got || !Array.isArray(got.rows)) return null;
    var M = root.ShukMarkets;
    var market = M ? M.bySlug((place && place.marketSlug) || "") : null;
    var by = {};
    for (var i = 0; i < got.rows.length; i++) {
      var row = got.rows[i];
      if (row && row.slug && row.title) by[row.slug] = M ? M.cityArticle(row, market) : row;
    }
    var out = [];
    for (var j = 0; j < GUIDE_SLUGS.length; j++) if (by[GUIDE_SLUGS[j]]) out.push(by[GUIDE_SLUGS[j]]);
    return out;
  }

  /* null כשהשליפה של המודעות נכשלה. מערך ריק הוא דף בלי מודעות. */
  /* ‏משרד שהצהיר על השוק של המקום, או שעיר שלו בשוק. בלי המודול: רק ערי השוק.
     כשל בהצהרות אינו "אין הצהרות": הרצועה יורדת, לא רשימה מצומצמת. */
  function officesOf(place, raw) {
    var agencies = raw && raw.agencies;
    var rows = agencies && Array.isArray(agencies.rows) ? agencies.rows : null;
    if (!rows) return null;
    if (!raw.members || !Array.isArray(raw.members.rows)) return null;
    var market = (place && place.marketSlug) || "afula-emek";
    var fallback = place && place.cityId ? place.cityId : CITY_ID;
    var cities = raw.cities && Array.isArray(raw.cities.rows) ? raw.cities.rows : null;
    var Areas = root.ShukBrokerAreas;
    if (!Areas) return rows.filter(function (row) {
      if (!row || !row.slug) return false;
      if (!cities || !cities.length) return String(row.city_id || "") === String(fallback);
      for (var i = 0; i < cities.length; i++) {
        if (cities[i] && String(cities[i].city_id) === String(row.city_id)) return true;
      }
      return false;
    });
    return Areas.pickAgencies(rows, raw.members.rows, market, Areas.cityIdsOf(cities, fallback));
  }

  function agencyCount(agencies, agencyRows) {
    if (!agencyRows || !agencies || !agencies.counted || agencies.total == null) return { total: null, counted: false };
    if (!Array.isArray(agencies.rows) || agencies.rows.length < agencies.total) return { total: null, counted: false };
    return { total: agencyRows.length, counted: true };
  }

  function model(place, raw) {
    var listings = raw && raw.listings;
    if (!listings || !Array.isArray(listings.rows)) return null;
    /* הסדר של דף הבית (‏photosFirst ב-assets/property-card.js): מודעה עם תמונה לפני מודעה בלי,
       ובתוך כל קבוצה החדש קודם. כאן ולא בציור, כדי שה-preload (‏rows[0]) יצביע על הכרטיס
       הראשון. השאילתה מביאה 12 (‏LISTINGS_LIMIT) כדי שיהיה ממה לבחור את ששת המוצגים. */
    var withPhoto = [], without = [];
    for (var r = 0; r < listings.rows.length; r++) (firstImage(listings.rows[r]) ? withPhoto : without).push(listings.rows[r]);
    var rows = withPhoto.concat(without);
    var counted = !!listings.counted && listings.total != null;
    var total = counted ? listings.total : (rows.length < LISTINGS_LIMIT ? rows.length : null);
    if (!counted && rows.length < LISTINGS_LIMIT) counted = true;
    var stock = raw.stock;
    var stockOk = stock && Array.isArray(stock.rows) && stock.counted && stock.total === stock.rows.length;
    var membersOk = !!(raw && raw.members && Array.isArray(raw.members.rows));
    var agencyRows = officesOf(place, raw);
    var countedOffices = agencyCount(raw.agencies, agencyRows);
    var deals = raw.deals;
    if (deals && (deals.name == null && deals.deals == null && deals.median_price == null)) deals = null;
    return {
      rows: rows,
      total: total,
      counted: counted && total != null,
      stock: stockOk ? countStock(stock.rows) : null,
      agencies: agencyRows,
      agencyTotal: countedOffices.total,
      agencyCounted: countedOffices.counted,
      /* כשל בהצהרות: הרצועה חסרה. אסור לשמור את זה כעותק תקין. */
      officesDegraded: !membersOk,
      hoods: hoodsOf(place, raw.pages, raw.counts),
      deals: deals && typeof deals === "object" ? deals : null,
      guides: guidesOf(raw.guides, place),
    };
  }

  function countPhrase(n, one, many) {
    if (n === 1) return one;
    return num(n) + " " + many;
  }

  function statsText(data) {
    var bits = [];
    if (data.counted && data.total > 0) bits.push(countPhrase(data.total, "מודעה אחת", "מודעות"));
    if (data.agencyCounted && data.agencyTotal > 0) bits.push(countPhrase(data.agencyTotal, "משרד אחד", "משרדים"));
    if (data.hoods && data.hoods.length) bits.push(countPhrase(data.hoods.length, "שכונה אחת", "שכונות"));
    return bits.join(" · ");
  }

  function priceSuffix(p) {
    if (p.deal_type !== "rent") return "";
    if (p.price_unit === "sqm") return " למ״ר לחודש";
    return " לחודש";
  }

  function priceHtml(p) {
    var price = money(p.price);
    if (!price) return '<b class="land-price">מחיר לפי פנייה</b>';
    return '<b class="land-price">' + bdi(escapeHtml(price)) + priceSuffix(p) + "</b>";
  }

  function roomsLabel(rooms) {
    var n = Number(rooms);
    if (!isFinite(n) || n <= 0) return "";
    if (n === 1) return "חדר אחד";
    var label = String(Math.round(n * 10) / 10);
    return bdi(escapeHtml(label)) + " חדרים";
  }

  /* שמות יישוב מ-markets.js ושמות שכונה שכבר נטענו לדף. בלי הרשימה לא חותכים. */
  function placeSet(data) {
    var set = {};
    function add(s) {
      var t = String(s || "").replace(/\s+/g, " ").trim();
      if (t) set[t] = 1;
    }
    var markets = root.ShukMarkets && root.ShukMarkets.list;
    if (markets) {
      for (var i = 0; i < markets.length; i++) {
        add(markets[i].city);
        var places = markets[i].places || [];
        for (var j = 0; j < places.length; j++) add(places[j]);
      }
    }
    var hoods = data && data.hoods;
    if (hoods) for (var h = 0; h < hoods.length; h++) add(hoods[h].name);
    return set;
  }

  /* חותכים רק פסיק אחרון שהקטע שאחריו הוא שם מקום מהרשימה. «היצירה 3 - 230 מ״ר» נשאר. */
  function cardTitle(p, places) {
    var title = String(p.title || "").trim();
    if (!title) return "נכס";
    var cut = title.match(/,\s*([^,]+)$/);
    if (!cut || !places) return title;
    var place = cut[1].replace(/\s+/g, " ").trim();
    if (!places[place]) return title;
    var rest = title.slice(0, cut.index).trim();
    return rest || title;
  }

  function dealTag(p) {
    if (p.category === "commercial") return "מסחרי";
    if (p.deal_type === "rent") return "להשכרה";
    return "למכירה";
  }

  function metaLine(p) {
    var bits = [];
    var rooms = roomsLabel(p.rooms);
    if (rooms) bits.push(rooms);
    if (p.size_sqm && Number(p.size_sqm) > 0) bits.push(bdi(num(p.size_sqm)) + " מ״ר");
    var hood = hoodName(p);
    if (hood) bits.push(escapeHtml(hood));
    return bits.join(" · ");
  }

  var HOUSE_ICON = '<span class="land-ph" aria-hidden="true"><svg viewBox="0 0 48 48" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M6 22 24 8l18 14"/><path d="M12 20v18h24V20"/><path d="M20 38V28h8v10"/></svg></span>';

  function cardHtml(p, first, places) {
    var img = firstImage(p);
    var pic = HOUSE_ICON;
    var LM = root.ListingMedia;
    if (img && LM && LM.imgTag) {
      pic = LM.imgTag(img, p, {
        eager: first,
        lazy: !first,
        width: "320",
        height: "160",
        sizes: "(min-width:900px) 360px, (min-width:520px) 50vw, 100vw",
      });
    }
    var meta = metaLine(p);
    return '<li><a class="land-card" href="/property?id=' + enc(p.id) + '">'
      + '<span class="land-media">' + pic + '<span class="land-badge">' + dealTag(p) + "</span></span>"
      + '<span class="land-card-body">' + priceHtml(p)
      + (meta ? '<span class="land-meta">' + meta + "</span>" : "")
      + "<strong>" + escapeHtml(cardTitle(p, places)) + "</strong>"
      + "</span></a></li>";
  }

  function listingsHtml(place, data) {
    var places = placeSet(data);
    var rows = data.rows || [];
    if (!rows.length) {
      return '<div class="land-empty"><p>אין כרגע מודעות פעילות.</p>'
        + '<button type="button" class="land-btn land-btn-primary" data-land-alert>קבלו התראה</button></div>';
    }
    var html = '<section class="hub-listings"><h2>מודעות אחרונות</h2><ul class="land-grid">';
    for (var i = 0; i < rows.length && i < 6; i++) html += cardHtml(rows[i], i === 0, places);
    html += "</ul>";
    if (data.counted && data.total > 0) {
      html += '<p class="land-more"><a class="land-btn land-btn-primary" data-land-cta data-count="' + data.total
        + '" href="' + escapeHtml(place.listingsHref) + '"><span>לכל</span> ' + bdi(num(data.total)) + " <span>הנכסים</span></a></p>";
    }
    return html + "</section>";
  }

  function chip(href, label, count) {
    var n = count > 0 ? " " + bdi(num(count)) : "";
    return '<a href="' + escapeHtml(href) + '"><span>' + escapeHtml(label) + "</span>" + n + "</a>";
  }

  function categoriesHtml(place, data) {
    var s = data.stock;
    var html = '<section class="hub-cats"><h2>קטגוריות</h2><nav class="land-filters" aria-label="סינון מהיר">';
    if (place.slug !== "afula") {
      html += chip("/" + place.slug + "/דירות-למכירה", "דירות למכירה", s ? s.flats : 0);
      html += chip("/" + place.slug + "/מתווכים", "יועצי נדל״ן", 0);
      return html + "</nav></section>";
    }
    html += chip("/afula/דירות-למכירה", "דירות למכירה", s ? s.flats : 0);
    html += chip("/afula/דירות-להשכרה", "דירות להשכרה", s ? s.rentFlats : 0);
    html += chip("/afula/דירות-3-חדרים", "3 חדרים", s ? s.r3 : 0);
    html += chip("/afula/דירות-4-חדרים", "4 חדרים", s ? s.r4 : 0);
    html += chip("/afula/דירות-5-חדרים", "5 חדרים", s ? s.r5 : 0);
    html += chip("/afula/בתים-פרטיים", "בתים פרטיים", s ? s.houses : 0);
    html += chip("/afula/נדלן-מסחרי", "נדל״ן מסחרי", s ? s.commercial : 0);
    html += chip("/afula/מתווכים", "יועצי נדל״ן", 0);
    return html + "</nav></section>";
  }

  function hoodsHtml(place, data) {
    var hoods = data.hoods;
    if (!hoods || !hoods.length) return "";
    var html = '<section class="hub-hoods"><h2>שכונות ב' + escapeHtml(place.city) + '</h2>'
      + '<p class="hub-note">המספר הוא נכסים פעילים.</p><ul class="land-hoods">';
    for (var i = 0; i < hoods.length; i++) {
      html += '<li><a class="land-hood" href="/n/' + place.slug + '/' + enc(hoods[i].slug) + '"><span>'
        + escapeHtml(hoods[i].name) + "</span>";
      if (typeof hoods[i].count === "number" && hoods[i].count > 0) html += bdi(num(hoods[i].count));
      html += "</a></li>";
    }
    return html + "</ul></section>";
  }

  function dealsHtml(place, data) {
    var d = data.deals;
    var cards = "";
    if (d && Number(d.deals) > 0) {
      cards = '<div class="deals-cards">'
        + dealCard("עסקאות ב-12 חודשים", num(d.deals), "")
        + dealCard("מחיר חציוני", d.median_price == null ? "" : money(d.median_price), d.median_price == null ? "פחות מ-5 עסקאות" : "")
        + dealCard("מחיר חציוני למ״ר", d.median_ppsqm == null ? "" : money(d.median_ppsqm), "")
        + "</div>";
    }
    return '<section class="hub-deals"><h2>עסקאות ומחירים</h2>' + cards
      + '<p class="land-more"><a class="land-btn land-btn-primary" href="/deals/' + place.dealsSlug + '">לעסקאות ב' + escapeHtml(place.city) + '</a></p></section>';
  }

  function dealCard(label, value, note) {
    if (!value && !note) return "";
    return '<div class="deals-card"><span class="deals-card-label">' + escapeHtml(label) + "</span>"
      + (value ? '<strong class="deals-card-value">' + bdi(escapeHtml(value)) + "</strong>" : "")
      + (note ? '<span class="deals-card-note">' + escapeHtml(note) + "</span>" : "")
      + "</div>";
  }

  function agenciesHtml(place, data) {
    var rows = data.agencies;
    var logos = [];
    if (rows) {
      for (var i = 0; i < rows.length && logos.length < 12; i++) {
        var url = rows[i] && rows[i].logo_url;
        if (typeof url === "string" && url.indexOf(IMG_HOST) === 0 && rows[i].slug && rows[i].name) logos.push(rows[i]);
      }
    }
    var strip = "";
    if (logos.length) {
      var LM = root.ListingMedia;
      strip = '<ul class="land-logos">';
      for (var j = 0; j < logos.length; j++) {
        var src = LM && LM.renderUrl ? LM.renderUrl(logos[j].logo_url, 144) : logos[j].logo_url;
        strip += '<li><a href="/agency?slug=' + enc(logos[j].slug) + '"><img src="' + escapeHtml(src)
          + '" alt="' + escapeHtml(logos[j].name) + '" width="72" height="72" loading="lazy" decoding="async"></a></li>';
      }
      strip += "</ul>";
    }
    var area = place.marketLabel || place.city;
    var head = "משרדי תיווך שפועלים ב" + area;
    if (data.agencyCounted && data.agencyTotal > 0) head += " · " + num(data.agencyTotal);
    return '<section class="land-trust hub-offices"><h2>' + escapeHtml(head) + "</h2>" + strip
      + '<p class="land-more"><a class="land-btn land-btn-primary" href="/' + place.slug + '/מתווכים">יועצי נדל״ן שפועלים ב' + escapeHtml(area) + '</a></p></section>';
  }

  function heDate(iso) {
    var d = new Date(iso);
    if (!isFinite(d.getTime())) return "";
    try {
      return new Intl.DateTimeFormat("he-IL", {
        day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jerusalem",
      }).format(d);
    } catch (e) {
      return "";
    }
  }

  function catLabel(c) {
    return c === "בלוג המתווכים" ? "הבלוג של יועצי הנדל״ן" : (c || "");
  }

  function coverStyle(url) {
    if (typeof url !== "string") return "";
    if (url.indexOf("https://shuknadlan.co.il/") !== 0 && url.indexOf(IMG_HOST) !== 0) return "";
    if (/["'()\\\s]/.test(url)) return "";
    return " style=\"background-image:url('" + url + "')\"";
  }

  function guidesHtml(data) {
    var rows = data.guides;
    if (!rows || !rows.length) return "";
    var html = '<section class="hub-guides-wrap"><h2>מדריכי שכונות</h2><div class="hub-guides">';
    for (var i = 0; i < rows.length; i++) {
      var a = rows[i];
      var stamp = [];
      var when = heDate(a.published_at);
      if (when) stamp.push(escapeHtml(when));
      var cat = catLabel(a.category);
      html += '<a class="art-card" href="/article?slug=' + enc(a.slug) + '">'
        + '<span class="cover"' + coverStyle(a.cover_url) + "></span>"
        + '<span class="body">'
        + (cat ? '<span class="kicker">' + escapeHtml(cat) + "</span>" : "")
        + "<h2>" + escapeHtml(a.title) + "</h2>"
        + (a.subtitle ? "<p>" + escapeHtml(a.subtitle) + "</p>" : "")
        + (stamp.length ? '<span class="stamp">' + stamp.join('<span class="dot">·</span>') + "</span>" : "")
        + "</span></a>";
    }
    return html + "</div></section>";
  }

  function moreHtml(place) {
    var links = place.slug === "afula" ? [
      ["/afula/דירות-גן", "דירות גן למכירה בעפולה"],
      ["/afula/דירות-להשכרה", "דירות להשכרה בעפולה"],
      ["/?deal=rent&rooms=3", "דירות 3 חדרים להשכרה בעפולה"],
      ["/?deal=rent&rooms=4", "דירות 4 חדרים להשכרה בעפולה"],
      ["/?deal=rent&maxPrice=4000", "דירות להשכרה בעפולה עד 4,000 ₪"],
      ["/?deal=sale&maxPrice=1500000", "נכסים בעפולה עד 1.5 מיליון ₪"],
      ["/?deal=sale&ptype=" + enc("גג/פנטהאוז"), "פנטהאוזים בעפולה"],
      ["/deals/afula", "עסקאות בעפולה"],
      ["/prices", "מחירי דירות בעפולה"],
      ["/emek-yizrael/" + enc("בתים-ומגרשים"), "בתים ומגרשים ביישובי עמק יזרעאל"],
      ["/article?slug=" + enc("מדריך-גן-נר-בגלבוע-יישוב-קהילתי-בשיפולי-ההר-עשר-דקות-מעפולה"), "מדריך גן נר"],
      ["/articles", "המגזין"],
    ] : [
      ["/" + place.slug + "/דירות-למכירה", "דירות למכירה ב" + place.city],
      ["/" + place.slug + "/מתווכים", "יועצי נדל״ן ב" + place.city],
      ["/deals/" + place.dealsSlug, "עסקאות ב" + place.city],
      ["/prices", "מחירי דירות לפי עסקאות"],
      [place.listingsHref, "כל הנכסים ב" + (place.marketLabel || place.city)],
    ];
    var html = '<details class="hub-more" open><summary><h2>חיפושים נוספים</h2></summary>'
      + '<nav class="land-filters" aria-label="חיפושים נוספים">';
    for (var i = 0; i < links.length; i++) {
      html += '<a href="' + escapeHtml(links[i][0]) + '">' + escapeHtml(links[i][1]) + "</a>";
    }
    html += "</nav></details>";
    html += '<script>if(window.matchMedia&&matchMedia("(max-width:759px)").matches){var d=document.currentScript.previousElementSibling;if(d&&d.tagName==="DETAILS")d.open=false;}<\/script>';
    return html;
  }

  function faqs(place, data) {
    if (place.slug !== "afula") {
      var other = [
        ["מי מפרסם נכסים ב" + place.city + "?", "רק משרדי תיווך ויועצי נדל״ן עם רישיון תיווך שנבדק בהצטרפות. בעלי נכסים פרטיים פונים ליועץ נדל״ן, והוא מעלה את הנכס."],
        ["איפה רואים דירות למכירה ב" + place.city + "?", "בעמוד הדירות למכירה של העיר. כל מודעה נפתחת בדף הנכס."],
        ["איפה רואים מחירי עסקאות ב" + place.city + "?", "בעמוד העסקאות ב" + place.city + ", מתוך דיווחי רשות המסים."],
      ];
      if (data.hoods && data.hoods.length) {
        other.push(["מה אומר המספר ליד שם השכונה?", "זה מספר הנכסים הפעילים בשכונה, אותו מספר שמופיע בדף השכונה."]);
      }
      other.push(["מה עושים אם אין כרגע מודעה שמתאימה?", "אפשר להשאיר התראה בעמוד, ולקבל עדכון כשעולה נכס שמתאים."]);
      return other;
    }
    var rows = [
      ["מי מפרסם נכסים בעפולה?", "רק משרדי תיווך ויועצי נדל״ן עם רישיון תיווך שנבדק בהצטרפות. בעלי נכסים פרטיים פונים ליועץ נדל״ן, והוא מעלה את הנכס."],
      ["איפה רואים דירות ובתים למכירה בעפולה?", "בעמודי הקטגוריות שבעמוד: דירות למכירה, דירות לפי מספר חדרים ובתים פרטיים. כל מודעה נפתחת בדף הנכס."],
      ["איפה רואים דירות להשכרה ונדל״ן מסחרי?", "דירות להשכרה בעמוד שלהן. נדל״ן מסחרי בעמוד שלו."],
      ["איפה רואים מחירי עסקאות בעפולה?", "בעמוד העסקאות בעפולה, מתוך דיווחי רשות המסים."],
    ];
    if (data.hoods && data.hoods.length) {
      rows.push(["מה אומר המספר ליד שם השכונה?", "זה מספר הנכסים הפעילים בשכונה, אותו מספר שמופיע בדף השכונה."]);
    }
    if (data.guides && data.guides.length) {
      rows.push(["איפה המדריכים על השכונות?", "במדריכי השכונות שבעמוד. כל מדריך נפתח במגזין."]);
    }
    rows.push(["מה עושים אם אין כרגע מודעה שמתאימה?", "אפשר להשאיר התראה בעמוד, ולקבל עדכון כשעולה נכס שמתאים."]);
    return rows;
  }

  function faqHtml(place, data) {
    var rows = faqs(place, data);
    var html = '<section class="land-faq"><h2>שאלות נפוצות</h2>';
    for (var i = 0; i < rows.length; i++) {
      html += "<details><summary>" + escapeHtml(rows[i][0]) + "</summary><p>" + escapeHtml(rows[i][1]) + "</p></details>";
    }
    return html + "</section>";
  }

  function finalHtml() {
    return '<section class="land-final"><h2>רוצים לשמוע כשעולה נכס שמתאים?</h2>'
      + "<p>נעדכן אתכם ברגע שיעלה נכס שמתאים.</p>"
      + '<button type="button" class="land-btn land-btn-primary" data-land-alert>קבלו התראה</button></section>';
  }

  function render(place, data) {
    return listingsHtml(place, data)
      + categoriesHtml(place, data)
      + hoodsHtml(place, data)
      + dealsHtml(place, data)
      + agenciesHtml(place, data)
      + guidesHtml(data)
      + moreHtml(place)
      + faqHtml(place, data)
      + finalHtml();
  }

  function ld(obj) {
    return JSON.stringify(obj).replace(/</g, "\\u003c");
  }

  function jsonLd(place, data, site) {
    var url = site + place.path;
    var graph = [
      {
        "@type": "CollectionPage",
        "@id": url + "#page",
        url: url,
        name: place.h1,
        description: place.description,
        inLanguage: "he",
        isPartOf: { "@type": "WebSite", name: SITE_NAME, url: site + "/" },
        about: { "@id": url + "#place" },
        breadcrumb: { "@id": url + "#breadcrumb" },
      },
      {
        "@type": "BreadcrumbList",
        "@id": url + "#breadcrumb",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "דף הבית", item: site + (place.home || "/") },
          { "@type": "ListItem", position: 2, name: place.city, item: url },
        ],
      },
      { "@type": ["Place", "City"], "@id": url + "#place", name: place.city, url: url },
    ];
    var qa = faqs(place, data);
    if (qa.length) {
      graph.push({
        "@type": "FAQPage",
        mainEntity: qa.map(function (row) {
          return { "@type": "Question", name: row[0], acceptedAnswer: { "@type": "Answer", text: row[1] } };
        }),
      });
    }
    return '<script type="application/ld+json">' + ld({ "@context": "https://schema.org", "@graph": graph }) + "</script>";
  }

  function preload(data) {
    var row = data && data.rows && data.rows[0];
    var img = firstImage(row);
    var LM = root.ListingMedia;
    if (!img || !LM || !LM.renderUrl) return "";
    var href = LM.renderUrl(img, 800);
    if (!href || href.indexOf("/render/image/") < 0) return "";
    return '<link rel="preload" as="image" href="' + escapeHtml(href) + '" fetchpriority="high">';
  }

  function normPath(pathname) {
    var path = String(pathname || "");
    try { path = decodeURIComponent(path); } catch (e) { /* נשאר */ }
    if (path.length > 1 && path.charAt(path.length - 1) === "/") path = path.slice(0, -1);
    return path;
  }

  /* שוק ברירת המחדל (/afula) תמיד פתוח. שוק אחר רק כש-live ב-markets.js.
     בלי הרשימה, או כשהשוק כבוי, אין דף: 404 ולא מעטפת של עפולה. */
  function marketOpen(place) {
    if (!place.marketSlug) return true;
    var M = root.ShukMarkets;
    if (!M || typeof M.bySlug !== "function") return false;
    var market = M.bySlug(place.marketSlug);
    return !!(market && market.live);
  }

  var HUBS = [AFULA, TIBERIAS];

  function placeFor(pathname) {
    var path = normPath(pathname);
    for (var i = 0; i < HUBS.length; i++) {
      if (HUBS[i].path !== path) continue;
      return marketOpen(HUBS[i]) ? HUBS[i] : null;
    }
    return null;
  }

  function knownPath(pathname) {
    var path = normPath(pathname);
    for (var i = 0; i < HUBS.length; i++) if (HUBS[i].path === path) return true;
    return false;
  }

  function bind(place) {
    return {
      path: place.path,
      city: place.city,
      marketSlug: place.marketSlug,
      home: place.home || "",
      saleHref: place.saleHref || "",
      rentHref: place.rentHref || "",
      h1: place.h1,
      title: place.title,
      description: place.description,
      requests: function () { return requests(place); },
      taken: taken,
      model: function (raw) { return model(place, raw); },
      statsText: statsText,
      render: function (data) { return render(place, data); },
      jsonLd: function (data, site) { return jsonLd(place, data, site); },
      preload: preload,
      faqs: function (data) { return faqs(place, data); },
    };
  }

  root.ShukCityHub = {
    forPath: function (pathname) {
      var place = placeFor(pathname);
      return place ? bind(place) : null;
    },
    knownPath: knownPath,
    /* נתיבים ש-sitemap.ts מוסיף רק לשוק חי. /afula הוא קובץ סטטי. */
    hubs: function () {
      var out = [];
      for (var i = 0; i < HUBS.length; i++) {
        if (HUBS[i].path === "/afula") continue;
        out.push({ path: HUBS[i].path, live: marketOpen(HUBS[i]) });
      }
      return out;
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
