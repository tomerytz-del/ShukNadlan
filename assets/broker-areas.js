/* ============================================================================
   איפה משרד מופיע ברשימות הציבוריות
   ----------------------------------------------------------------------------
   אזורי הפעילות נשמרים כ-slug של שוק: agency_members.service_markets
   (הפרופיל של כל יועץ, וגם "באילו אזורים להציג את המשרד" בפתיחה) ו-
   agencies.service_markets (ברירת המחדל של המשרד). הרשימה הציבורית
   מאחדת את שניהם.

   משרד מופיע בשוק אם מישהו בו הצהיר על השוק, וגם אם עיר המשרד ממופה
   לאותו שוק (market_cities_public, כמו assets/markets.js). משרד בלי
   שום הצהרה נשאר בשוק של עיר המשרד. זה תצוגה בלבד: התאמות, לידים
   והתראות לא עוברים כאן.

   הקובץ נטען כ-<script src> ומיובא בפונקציות ה-edge
   (globalThis.ShukBrokerAreas).
   ========================================================================== */
(function (root) {
  function list(value) {
    if (!Array.isArray(value)) return [];
    var out = [];
    for (var i = 0; i < value.length; i++) {
      if (typeof value[i] === "string" && value[i] && out.indexOf(value[i]) === -1) out.push(value[i]);
    }
    return out;
  }

  function declaredOf(agency, members) {
    var out = list(agency && agency.service_markets);
    var rows = members || [];
    for (var i = 0; i < rows.length; i++) {
      var add = list(rows[i] && rows[i].service_markets);
      for (var j = 0; j < add.length; j++) if (out.indexOf(add[j]) === -1) out.push(add[j]);
    }
    return out;
  }

  /* ‏cityIds הם מזהי הערים של השוק. בלי רשימה אין נפילה לעיר המשרד. */
  function serves(market, cityId, slugs, cityIds) {
    if (market && slugs && slugs.indexOf(market) !== -1) return true;
    if (cityId == null || cityId === "" || !cityIds) return false;
    var id = String(cityId);
    for (var i = 0; i < cityIds.length; i++) if (String(cityIds[i]) === id) return true;
    return false;
  }

  function cityIdsOf(rows, fallback) {
    var out = [];
    if (Array.isArray(rows)) {
      for (var i = 0; i < rows.length; i++) {
        var id = rows[i] && rows[i].city_id;
        if (id && out.indexOf(String(id)) === -1) out.push(String(id));
      }
    }
    if (!out.length && fallback) out.push(String(fallback));
    return out;
  }

  function byAgency(members) {
    var map = {};
    var rows = members || [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row || !row.agency_id) continue;
      var id = String(row.agency_id);
      if (!map[id]) map[id] = [];
      map[id].push(row);
    }
    return map;
  }

  function pickAgencies(agencies, members, market, cityIds) {
    var grouped = byAgency(members);
    var out = [];
    var rows = agencies || [];
    for (var i = 0; i < rows.length; i++) {
      var agency = rows[i];
      if (!agency || !agency.id || !agency.slug) continue;
      var slugs = declaredOf(agency, grouped[String(agency.id)]);
      if (serves(market, agency.city_id, slugs, cityIds)) out.push(agency);
    }
    return out;
  }

  /* ‏יועץ מופיע אם הוא עצמו הצהיר על השוק, או שעיר המשרד בשוק. רק משרד
     שכבר ברשימה, ורק יועץ פעיל. */
  function pickPeople(members, offices, market, cityIds) {
    var cityOf = {};
    var officesRows = offices || [];
    for (var i = 0; i < officesRows.length; i++) {
      if (officesRows[i] && officesRows[i].id) cityOf[String(officesRows[i].id)] = officesRows[i].city_id;
    }
    var out = [];
    var people = members || [];
    for (var j = 0; j < people.length; j++) {
      var person = people[j];
      if (!person || !person.slug || person.is_active_agent !== true) continue;
      var id = String(person.agency_id || "");
      if (!Object.prototype.hasOwnProperty.call(cityOf, id)) continue;
      if (!serves(market, cityOf[id], list(person.service_markets), cityIds)) continue;
      out.push(person);
    }
    return out;
  }

  root.ShukBrokerAreas = {
    list: list,
    declaredOf: declaredOf,
    serves: serves,
    cityIdsOf: cityIdsOf,
    pickAgencies: pickAgencies,
    pickPeople: pickPeople,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
