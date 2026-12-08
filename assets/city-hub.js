/* מילוי רק כשהשרת לא הספיק (אין data-ssr). city-hub-page.ts ממלא את הדף
   לפני שהתשובה יוצאת; כאן רק 503 או דף שנפתח בלי הפונקציה. */
(function () {
  var ANON = "sb_publishable_oq0dgmwKy83K7sDO3hoDMA_VpSnR5Fx";
  var box = document.getElementById("hubBody");
  var H = window.ShukCityHub;
  if (!box || box.getAttribute("data-ssr") === "1" || !H) return;

  function get(spec) {
    var headers = {
      apikey: ANON,
      Authorization: "Bearer " + ANON,
      Accept: "application/json",
    };
    if (spec.count) headers.Prefer = "count=exact";
    if (spec.method === "POST") headers["Content-Type"] = "application/json";
    return fetch(spec.url, { method: spec.method || "GET", headers: headers, body: spec.body }).then(function (res) {
      if (!res.ok) return H.taken(spec, false, null, "");
      return res.json().then(function (body) {
        return H.taken(spec, true, body, res.headers.get("content-range") || "");
      });
    }).catch(function () { return H.taken(spec, false, null, ""); });
  }

  var specs = H.requests();
  Promise.all(specs.map(get)).then(function (values) {
    var raw = {};
    for (var i = 0; i < specs.length; i++) raw[specs[i].key] = values[i];
    var data = H.model(raw);
    if (!data) throw new Error("listings");
    data.listingLimit = window.matchMedia("(max-width:519px)").matches ? 4 : 6;
    box.innerHTML = H.render(data);
    box.setAttribute("data-ssr", "0");
    var more = box.querySelector(".hub-more");
    if (more && window.matchMedia("(max-width:759px)").matches) more.open = false;
    var stats = document.getElementById("hubStats");
    if (stats) stats.textContent = H.statsText(data);
    var h1 = document.getElementById("hubH1");
    if (h1) h1.textContent = H.h1;
    document.title = H.title;
  }).catch(function () {
    box.innerHTML = '<p class="deals-note">לא הצלחנו לטעון את הנכסים. נסו לרענן את הדף.</p>';
  });
})();
