/* Helpers réseau + réglages persistés (localStorage) */
'use strict';

const LiveAPI = {
  async request(url, options = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: options.body ? { 'Content-Type': 'application/json' } : {},
      ...options,
    });
    let data = null;
    try { data = await res.json(); } catch (_) { /* réponse vide */ }
    if (!res.ok) {
      throw new Error((data && data.error) || `Erreur ${res.status}`);
    }
    return data;
  },

  login: (password) => API.request('api/login.php', { method: 'POST', body: JSON.stringify({ password }) }),
  logout: () => API.request('api/logout.php', { method: 'POST' }),
  session: () => API.request('api/session.php'),

  route: (waypoints, pref, noTolls, noFerry) =>
    API.request(`api/route.php?wp=${encWaypoints(waypoints)}&pref=${pref}&no_tolls=${noTolls ? 1 : 0}&no_ferry=${noFerry ? 1 : 0}`),

  pois: (type, waypoints) =>
    API.request(`api/pois.php?type=${type}&wp=${encWaypoints(waypoints)}`),

  weather: (waypoints, date) =>
    API.request(`api/weather.php?wp=${encWaypoints(waypoints)}${date ? '&date=' + date : ''}`),

  fuelPrices: (lat, lon, radiusKm) =>
    API.request(`api/fuel-prices.php?lat=${lat}&lon=${lon}&r=${radiusKm}`),

  trips: () => API.request('api/trips.php'),
  trip: (id) => API.request(`api/trips.php?id=${id}`),
  saveTrip: (payload) => API.request('api/trips.php', { method: 'POST', body: JSON.stringify(payload) }),
  deleteTrip: (id) => API.request(`api/trips.php?id=${id}`, { method: 'DELETE' }),

  annotations: (tripId) => API.request(`api/annotations.php?trip_id=${tripId}`),
  saveAnnotation: (payload) => API.request('api/annotations.php', { method: 'POST', body: JSON.stringify(payload) }),
  updateAnnotation: (payload) => API.request('api/annotations.php', { method: 'PUT', body: JSON.stringify(payload) }),
  deleteAnnotation: (id) => API.request(`api/annotations.php?id=${id}`, { method: 'DELETE' }),
};

/* Mode démo (?demo=1) : mêmes fonctions, sans backend PHP */
const API = window.DEMO_MODE && window.DemoAPI ? window.DemoAPI : LiveAPI;

function encWaypoints(waypoints) {
  return encodeURIComponent(waypoints.map(w => w[0].toFixed(6) + ',' + w[1].toFixed(6)).join(';'));
}

/* ---------- Réglages ---------- */

const DEFAULT_SETTINGS = {
  fuelType: 'SP98',
  consumption: 5.5,
  fuelPrice: null,
  fuelRadius: 10,
};

const Settings = {
  data: { ...DEFAULT_SETTINGS },

  load() {
    try {
      const raw = localStorage.getItem('mototrip_settings');
      if (raw) this.data = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch (_) { /* réglages par défaut */ }
    return this.data;
  },

  save() {
    localStorage.setItem('mototrip_settings', JSON.stringify(this.data));
  },
};

Settings.load();

/* ---------- Utilitaires UI ---------- */

function fmtKm(meters) {
  return (meters / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 0 });
}

function fmtDuration(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

function fmtEur(value) {
  return value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function toast(message, duration = 2600) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.hidden = true; }, duration);
}

function computeCost(distanceMeters, consumption, pricePerLiter) {
  if (!pricePerLiter || !consumption) return null;
  const liters = (distanceMeters / 1000) * (consumption / 100);
  return liters * pricePerLiter;
}
