/* MODE DÉMO — fonctionne sans backend PHP : APIs publiques en direct + données de test.
   Activé avec index.html?demo=1 — pour tester l'app avant le déploiement OVH. */
'use strict';

window.DEMO_MODE = new URLSearchParams(location.search).has('demo');

if (window.DEMO_MODE) {
  const LS_TRIPS = 'mototrip_demo_trips';
  const LS_ANN = 'mototrip_demo_annotations';

  /* ---------- géométrie ---------- */
  const rad = (d) => d * Math.PI / 180;
  const havKm = (a, b) => {
    const R = 6371, dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  };
  const bearing = (a, b) => {
    const dLon = rad(b[1] - a[1]);
    const y = Math.sin(dLon) * Math.cos(rad(b[0]));
    const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(dLon);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  };
  function sinuosity(coords) {
    let turns = 0;
    for (let i = 2; i < coords.length; i++) {
      let d = Math.abs(bearing(coords[i - 2], coords[i - 1]) - bearing(coords[i - 1], coords[i]));
      if (d > 180) d = 360 - d;
      turns += d;
    }
    let dist = 0;
    for (let i = 1; i < coords.length; i++) dist += havKm(coords[i - 1], coords[i]);
    return dist > 0.05 ? Math.round(turns / dist * 10) / 10 : 0;
  }
  const dest = (lat, lon, brg, km) => {
    const R = 6371, d = km / R, b = rad(brg), p1 = rad(lat), l1 = rad(lon);
    const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
    const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return [p2 * 180 / Math.PI, l2 * 180 / Math.PI];
  };

  const WMO = [[0, 'Ciel dégagé', '☀️'], [1, 'Plutôt dégagé', '🌤️'], [2, 'Partiellement nuageux', '🌤️'], [3, 'Couvert', '☁️'],
    [45, 'Brouillard', '🌫️'], [61, 'Pluie faible', '🌧️'], [63, 'Pluie', '🌧️'], [65, 'Pluie forte', '🌧️'],
    [71, 'Neige', '🌨️'], [80, 'Averses', '🌧️'], [95, 'Orage', '⛈️']];
  const wmo = (c) => WMO.find(w => c >= w[0] && (WMO[WMO.indexOf(w) + 1] ? c < WMO[WMO.indexOf(w) + 1][0] : true)) || WMO[0];

  async function fetchJson(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  async function osrmRoute(waypoints) {
    const coords = waypoints.map(w => w[1] + ',' + w[0]).join(';');
    const data = await fetchJson(`https://router.project-osrm.org/route/v1/driving/${coords}?alternatives=3&overview=full&geometries=geojson`);
    return (data.routes || []).map(r => ({
      distance_m: r.distance,
      duration_s: r.duration,
      geometry: r.geometry.coordinates.map(c => [c[1], c[0]]),
    }));
  }

  /* Tracé synthétique si les APIs publiques sont inaccessibles */
  function syntheticRoute(a, b) {
    const dist = havKm(a, b), n = 60, pts = [];
    const off = dist * 0.06;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      pts.push(dest(p[0], p[1], bearing(a, b) + 90, off * Math.sin(t * Math.PI * 2.5)));
    }
    return [{ distance_m: dist * 1.12 * 1000, duration_s: dist * 1.12 * 1000 / 55, geometry: pts }];
  }

  const DemoAPI = {
    async request() { return {}; },
    async login(pw) { if (!pw) throw new Error('Mot de passe requis'); return { ok: true }; },
    async logout() { return { ok: true }; },
    async session() { return { authenticated: true }; },

    async route(waypoints, pref, noTolls, noFerry) {
      let candidates = [];
      try { candidates = await osrmRoute(waypoints); } catch (_) { /* hors-ligne */ }
      if (!candidates.length) candidates = syntheticRoute(waypoints[0], waypoints[waypoints.length - 1]);

      if (pref === 'curvy') {
        for (const sign of [1, -1]) {
          const a = waypoints[0], b = waypoints[waypoints.length - 1];
          const dist = havKm(a, b);
          if (dist < 8) break;
          const brg = bearing(a, b);
          const p1 = dest(a[0], a[1], brg + 90 * sign, dist / 3);
          const p2 = dest(b[0], b[1], brg - 90 * sign, dist / 3);
          try {
            candidates.push(...await osrmRoute([a, p1, p2, b]));
          } catch (_) { /* variante ignorée */ }
        }
        candidates.sort((x, y) => sinuosity(y.geometry) - sinuosity(x.geometry));
      } else {
        candidates.sort((x, y) => x.duration_s - y.duration_s);
      }
      const best = candidates[0];
      const sin = sinuosity(best.geometry);
      const labels = [[60, 'Très sinueux — grand Col de moto'], [35, 'Sinueux — belles courbes'], [15, 'Vallonné — quelques virages']];
      return {
        provider: 'osrm',
        distance_m: best.distance_m,
        duration_s: best.duration_s,
        geometry: best.geometry,
        waypoints,
        sinuosity: sin,
        sinuosity_label: (labels.find(l => sin >= l[0]) || [0, 'Rectiligne — axe rapide'])[1],
        warnings: [],
      };
    },

    async pois(type, coords) {
      const cfg = {
        fuel: { r: 3000, step: 8, max: 500, f: 'nwr["amenity"="fuel"]' },
        clubs: { r: 15000, step: 15, max: 200, f: 'nwr["club"~"motorcycl|biker|moto",i]' },
        parking: { r: 1000, step: 5, max: 300, f: 'nwr["amenity"="motorcycle_parking"]' },
      }[type];
      const pts = [];
      let acc = 0, prev = null;
      for (const c of coords) {
        if (prev) acc += havKm(prev, c);
        prev = c;
        if (acc >= cfg.step) { pts.push(c); acc = 0; }
      }
      if (!pts.length) pts.push(coords[0], coords[coords.length - 1]);
      const union = pts.map(p => `${cfg.f}(around:${cfg.r},${p[0].toFixed(5)},${p[1].toFixed(5)});`).join('\n');
      const q = `[out:json][timeout:60];(\n${union}\n);out center tags ${cfg.max};`;
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        body: new URLSearchParams({ data: q }),
      });
      const data = await res.json();
      const seen = new Set(), pois = [];
      for (const el of data.elements || []) {
        const id = (el.type || 'n') + '/' + (el.id || 0);
        if (seen.has(id)) continue;
        seen.add(id);
        const lat = el.lat ?? (el.center && el.center.lat), lon = el.lon ?? (el.center && el.center.lon);
        if (lat == null) continue;
        const t = el.tags || {};
        pois.push({ id, name: t.name || t.brand || t.operator || 'Sans nom', lat, lon, tags: t });
      }
      return { pois };
    },

    async weather(pts, date) {
      const lats = pts.slice(0, 5).map(p => p[0].toFixed(4)).join(',');
      const lons = pts.slice(0, 5).map(p => p[1].toFixed(4)).join(',');
      let url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}`
        + `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max`
        + `&timezone=Europe%2FParis`;
      if (date) url += `&start_date=${date}&end_date=${date}`;
      const data = await fetchJson(url);
      const locs = Array.isArray(data) ? data : [data];
      return {
        weather: locs.map((loc, i) => {
          const d = loc.daily || {}, c = (d.weather_code || [])[0];
          const w = wmo(c);
          return {
            lat: pts[i] && pts[i][0], lon: pts[i] && pts[i][1],
            date: (d.time || [])[0], code: c, label: w[1], icon: w[2],
            temp_max: (d.temperature_2m_max || [])[0], temp_min: (d.temperature_2m_min || [])[0],
            rain_prob: (d.precipitation_probability_max || [])[0], rain_mm: (d.precipitation_sum || [])[0],
            wind_max: (d.wind_speed_10m_max || [])[0], gust_max: (d.wind_gusts_10m_max || [])[0],
          };
        }),
      };
    },

    async fuelPrices(lat, lon, r) {
      try {
        const data = await fetchJson(`https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-a-la-station/records?geofilter.distance=${lat},${lon},${Math.round(r * 1000)}&limit=100`);
        const by = new Map();
        for (const row of data.results || []) {
          const g = row.geo_point_2d;
          if (!g) continue;
          const id = row.id || (row.adresse + '|' + row.ville);
          if (!by.has(id)) by.set(id, { id, name: row.marque || row.enseigne || 'Station', city: (row.cp || '') + ' ' + (row.ville || ''), lat: g[0], lon: g[1], prices: {} });
          if (row.prix_nom && row.prix_valeur != null) by.get(id).prices[row.prix_nom] = Math.round(row.prix_valeur * 1000) / 1000;
        }
        return { stations: [...by.values()], unit: 'EUR/L' };
      } catch (ex) {
        return { stations: [], error: 'Flux des prix momentanément indisponible — saisie manuelle possible.' };
      }
    },

    /* ---------- trajets + annotations : localStorage ---------- */
    _trips() { try { return JSON.parse(localStorage.getItem(LS_TRIPS)) || null; } catch (_) { return null; } },
    _saveTrips(t) { localStorage.setItem(LS_TRIPS, JSON.stringify(t)); },
    _anns() { try { return JSON.parse(localStorage.getItem(LS_ANN)) || []; } catch (_) { return []; } },
    _saveAnns(a) { localStorage.setItem(LS_ANN, JSON.stringify(a)); },

    async trips() {
      let trips = this._trips();
      if (!trips) {
        trips = demoSeed();
        this._saveTrips(trips);
        this._saveAnns([{
          id: 1, trip_id: 1, stop_type: 'club', name: 'Moto Club du Vercors', rating: 5,
          comment: 'Terrasse au soleil, café offert, mecano dispo. Ambiance au top !',
        }, {
          id: 2, trip_id: 1, stop_type: 'station', name: 'Total — Villard-de-Lans', rating: 4,
          comment: 'SP98 un peu cher, mais pompe rapide et propre.',
        }]);
      }
      return { trips: trips.map(t => ({ ...t, geometry: undefined })) };
    },

    async trip(id) {
      const trips = this._trips() || [];
      const trip = trips.find(t => t.id === id);
      if (!trip) throw new Error('Trajet introuvable');
      return { trip };
    },

    async saveTrip(payload) {
      const trips = this._trips() || [];
      const id = Math.max(0, ...trips.map(t => t.id)) + 1;
      trips.push({ id, created_at: new Date().toISOString(), ...payload });
      this._saveTrips(trips);
      return { ok: true, id };
    },

    async deleteTrip(id) {
      this._saveTrips((this._trips() || []).filter(t => t.id !== id));
      this._saveAnns(this._anns().filter(a => a.trip_id !== id));
      return { ok: true };
    },

    async annotations(tripId) { return { annotations: this._anns().filter(a => a.trip_id === tripId) }; },
    async saveAnnotation(p) {
      const anns = this._anns();
      anns.push({ id: Date.now(), created_at: new Date().toISOString(), ...p });
      this._saveAnns(anns);
      return { ok: true, id: Date.now() };
    },
    async updateAnnotation(p) {
      const anns = this._anns().map(a => a.id === p.id ? { ...a, ...p } : a);
      this._saveAnns(anns);
      return { ok: true };
    },
    async deleteAnnotation(id) {
      this._saveAnns(this._anns().filter(a => a.id !== id));
      return { ok: true };
    },
  };

  function demoSeed() {
    const mk = (a, b, name, dist, dur) => {
      const geo = syntheticRoute(a, b)[0].geometry;
      return {
        id: 0, name, trip_date: '2025-06-14', created_at: '2025-06-14T18:00:00Z',
        distance_km: dist, duration_s: dur, sinuosity: sinuosity(geo),
        cost_eur: dist * 0.055 * 1.85, fuel_price: 1.85, consumption: 5.5,
        geometry: geo, waypoints: [a, b], notes: null,
      };
    };
    return [
      { ...mk([44.933, 5.65], [45.188, 5.724], 'Balade Vercors — Gorges de la Bourne', 128, 3 * 3600), id: 1 },
      { ...mk([43.703, 7.266], [43.75, 6.92], 'Corniches de l\'Estérel', 74, 2 * 3600), id: 2 },
    ];
  }

  window.DemoAPI = DemoAPI;

  document.addEventListener('DOMContentLoaded', () => {
    const badge = document.createElement('div');
    badge.textContent = 'MODE DÉMO — données de test, rien n\'est enregistré sur un serveur';
    badge.style.cssText = 'position:fixed;top:calc(4px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);'
      + 'background:linear-gradient(90deg,#00e5ff,#ff2d78);color:#05060a;font-weight:700;font-size:11px;'
      + 'padding:4px 14px;border-radius:999px;z-index:5000;box-shadow:0 0 16px rgba(0,229,255,.5);';
    document.body.appendChild(badge);
  });
}
