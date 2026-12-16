/* מילוי רק כשאין data-ssr. brokers-page.ts ממלא לפני שהתשובה יוצאת. */
(function () {
  var SUPABASE_URL = "https://obookujgolazrwycsiyn.supabase.co";
  var SUPABASE_ANON_KEY = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";
  var box = document.getElementById("brokersBody");
  var B = window.ShukBrokers;
  if (!box || box.getAttribute("data-ssr") === "1" || !B) return;
  var page = B.pageOf(location.pathname);
  if (!page) return;

  function get(path, opts) {
    return fetch(SUPABASE_URL + "/rest/v1/" + path, {
      method: (opts && opts.method) || "GET",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: "Bearer " + SUPABASE_ANON_KEY,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: opts && opts.body ? opts.body : undefined,
    }).then(function (res) {
      if (!res.ok) throw new Error("status");
      return res.json();
    });
  }

  var Areas = window.ShukBrokerAreas;
  if (!Areas) return;
  Promise.all([
    get("agencies?" + B.agencyQuery(page)),
    get("agency_members_public?select=slug,display_name,agency_id,service_markets,is_active_agent&order=display_name.asc&limit=1000").catch(function () { return null; }),
    get("market_cities_public?select=city_id&market_slug=eq." + encodeURIComponent(page.market) + "&limit=1000").catch(function () { return []; }),
    get("rpc/homepage_agency_cards", { method: "POST", body: "{}" }).catch(function () { return []; }),
  ]).then(function (parts) {
    var agencies = parts[0];
    if (!Array.isArray(agencies)) throw new Error("shape");
    /* כשל בהצהרות אינו "אין משרדים". לא מחליפים רשימה שכבר צוירה,
       ולא מציירים רשימה ריקה או ספירה 0. */
    if (!Array.isArray(parts[1])) return;
    var members = parts[1];
    var cityIds = Areas.cityIdsOf(parts[2], page.cityId);
    var chosen = Areas.pickAgencies(agencies, members, page.market, cityIds);
    var ids = {};
    var counts = {};
    (parts[3] || []).forEach(function (row) {
      if (row && row.agency_id) counts[row.agency_id] = row.active_count;
    });
    chosen.forEach(function (a) {
      ids[a.id] = a.name;
      a.active_count = counts[a.id] || 0;
    });
    var agents = Areas.pickPeople(members, chosen, page.market, cityIds)
      .map(function (m) { return { slug: m.slug, display_name: m.display_name, agency_name: ids[m.agency_id] }; });
    agencies = chosen;
    var packed = { agencies: agencies, agents: agents };
    box.innerHTML = B.render(packed, page);
    box.setAttribute("data-ssr", "0");
    /* ‏המעטפת כתובה לעפולה. בעיר אחרת השרת מחליף אותה, וכאן - כשלא הספיק. */
    var h1 = document.getElementById("brokersH1");
    var benefit = document.getElementById("brokersBenefit");
    var crumb = document.getElementById("brokersCrumb");
    var cityCrumb = document.getElementById("landCityCrumb");
    if (h1) h1.textContent = page.h1;
    if (benefit) benefit.textContent = page.benefit || page.description;
    if (crumb) crumb.textContent = page.h1;
    if (cityCrumb) {
      cityCrumb.textContent = page.cityName;
      cityCrumb.setAttribute("href", page.hub || page.home);
    }
    document.title = B.fullTitle(page);
    var chips = document.getElementById("landChips");
    if (chips && B.chipsHtml) chips.innerHTML = B.chipsHtml(packed);
    var updated = document.getElementById("landUpdated");
    if (updated && B.updatedHtml) updated.innerHTML = B.updatedHtml(packed);
    var all = document.getElementById("landAll");
    if (all) {
      var n = 0;
      agencies.forEach(function (a) { n += Number(a.active_count) || 0; });
      all.setAttribute("data-count", String(n));
    }
  }).catch(function () {
    box.innerHTML = '<p class="deals-note">לא הצלחנו לטעון את המשרדים. נסו לרענן את הדף.</p>';
  });
})();
