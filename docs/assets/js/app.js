/* MOTO ROAD — vue carte : itinéraire, POI, météo, coût de revient */
'use strict';

/* ---------- État ---------- */
const state = {
  map: null,
  waypoints: [],           // [[lat,lon],...]
  pref: 'fastest',
  route: null,             // résultat api/route.php
  routeLine: null,
  poiLayers: { fuel: null, clubs: null, parking: null },
  poiVisible: { fuel: false, clubs: false, parking: false },
  markers: [],
  searchMarkers: [],
};

/* ---------- Auth ---------- */

const loginScreen = document.getElementById('login-screen');
const appEl = document.getElementById('app');

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('login-error');
  err.hidden = true;
  try {
    await API.login(document.getElementById('login-password').value);
    showApp();
  } catch (ex) {
    err.textContent = ex.message + (window.DEMO_MODE ? '' : " — backend PHP injoignable : en hébergement statique, ajoute ?demo=1 à l'URL.");
    err.hidden = false;
  }
});

async function showApp() {
  loginScreen.hidden = true;
  appEl.hidden = false;
  initMap();
  initTabs();
  initSettings();
  await History.load();
}

async function boot() {
  try {
    const s = await API.session();
    if (s && s.authenticated) { showApp(); return; }
    if (window.DEMO_MODE) { showApp(); return; }
    if (!s) {
      // Réponse non JSON → le backend PHP est absent (hébergement statique)
      fallbackToDemo();
      return;
    }
    // s.authenticated === false → écran de connexion (backend OVH réel)
  } catch (_) {
    fallbackToDemo();
  }
}

function fallbackToDemo() {
  if (sessionStorage.getItem('demo_fallback')) return;
  sessionStorage.setItem('demo_fallback', '1');
  const url = new URL(location.href);
  url.searchParams.set('demo', '1');
  location.replace(url);
}

document.getElementById('btn-logout').addEventListener('click', async () => {
  try { await API.logout(); } catch (_) { /* ignore */ }
  location.reload();
});
document.getElementById('btn-logout-2').addEventListener('click', async () => {
  await API.logout().catch(() => {});
  location.reload();
});

/* ---------- Onglets ---------- */

function initTabs() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('view-' + tab.dataset.view).classList.add('active');
      if (tab.dataset.view === 'map') setTimeout(() => state.map && state.map.invalidateSize(), 60);
      if (tab.dataset.view === 'history') History.load();
    });
  });
}

/* ---------- Carte ---------- */

function initMap() {
  if (state.map) return;

  state.map = L.map('map', { zoomControl: false }).setView([46.6, 2.4], 6);
  L.control.zoom({ position: 'bottomleft' }).addTo(state.map);

  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · © <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: 'abcd',
    maxZoom: 19,
  }).addTo(state.map);

  state.map.on('click', onMapClick);
  document.getElementById('btn-route').addEventListener('click', computeRoute);
  document.getElementById('btn-clear-route').addEventListener('click', clearRoute);
  document.getElementById('btn-save-trip').addEventListener('click', saveCurrentTrip);
  document.getElementById('btn-search').addEventListener('click', doSearch);
  document.getElementById('search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); doSearch(); }
  });
  document.getElementById('btn-fuel-close').addEventListener('click', () => {
    document.getElementById('fuel-box').hidden = true;
  });

  document.querySelectorAll('.mode-row .chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.mode-row .chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      state.pref = chip.dataset.pref;
      if (state.waypoints.length >= 2) computeRoute();
    });
  });

  document.querySelectorAll('.poi-chip').forEach(chip => {
    chip.addEventListener('click', () => togglePoi(chip.dataset.poi, chip));
  });

  ['opt-no-tolls', 'opt-no-ferry'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => {
      if (state.waypoints.length >= 2) computeRoute();
    });
  });

  renderWaypoints();
}

function onMapClick(e) {
  if (state.waypoints.length === 0) {
    addWaypoint([e.latlng.lat, e.latlng.lng], 'depart');
  } else if (state.waypoints.length === 1) {
    addWaypoint([e.latlng.lat, e.latlng.lng], 'arrivee');
  } else {
    addWaypoint([e.latlng.lat, e.latlng.lng], 'etape');
  }
}

function addWaypoint(coords, kind) {
  state.waypoints.push(coords);
  renderWaypoints();
  clearRouteLine();
}

function renderWaypoints() {
  const list = document.getElementById('waypoints-list');
  list.innerHTML = '';
  state.markers.forEach(m => state.map.removeLayer(m));
  state.markers = [];

  const labels = ['DÉPART', 'ARRIVÉE', 'ÉTAPE'];
  state.waypoints.forEach((wp, i) => {
    const kind = i === 0 ? 'depart' : (i === state.waypoints.length - 1 ? 'arrivee' : 'etape');
    const label = kind === 'etape' ? `ÉTAPE ${i}` : labels[i === 0 ? 0 : 1];

    const row = document.createElement('div');
    row.className = 'wp-item';
    row.innerHTML = `<span class="wp-badge ${kind}">${label}</span>
      <span class="wp-coords">${wp[0].toFixed(4)}, ${wp[1].toFixed(4)}</span>`;
    const del = document.createElement('button');
    del.className = 'icon-btn';
    del.textContent = '✕';
    del.title = 'Retirer ce point';
    del.addEventListener('click', () => {
      state.waypoints.splice(i, 1);
      renderWaypoints();
      clearRouteLine();
    });
    row.appendChild(del);
    list.appendChild(row);

    const icon = L.divIcon({
      className: '',
      html: `<div class="mk mk-${kind}"><span>${i + 1}</span></div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 24],
    });
    const marker = L.marker(wp, { icon }).addTo(state.map);
    state.markers.push(marker);
  });
}

function clearRouteLine() {
  if (state.routeLine) { state.map.removeLayer(state.routeLine); state.routeLine = null; }
  state.route = null;
  document.getElementById('result-panel').hidden = true;
}

function clearRoute() {
  state.waypoints = [];
  renderWaypoints();
  clearRouteLine();
  Object.entries(state.poiLayers).forEach(([k, layer]) => {
    if (layer) { state.map.removeLayer(layer); state.poiLayers[k] = null; }
    state.poiVisible[k] = false;
  });
  document.querySelectorAll('.poi-chip').forEach(c => c.classList.remove('active'));
  document.getElementById('weather-strip').hidden = true;
  document.getElementById('fuel-box').hidden = true;
}

/* ---------- Recherche d'adresse (Nominatim) ---------- */

let searchTimer = null;

async function doSearch() {
  const q = document.getElementById('search-input').value.trim();
  if (q.length < 3) return;
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=fr&q=${encodeURIComponent(q)}`, {
      headers: { 'Accept-Language': 'fr' },
    });
    const results = await res.json();
    const box = document.getElementById('search-results');
    box.innerHTML = '';
    box.hidden = results.length === 0;
    results.forEach(r => {
      const btn = document.createElement('button');
      btn.textContent = r.display_name;
      btn.addEventListener('click', () => {
        box.hidden = true;
        const coords = [parseFloat(r.lat), parseFloat(r.lon)];
        state.map.setView(coords, 12);
        addWaypoint(coords);
        if (state.waypoints.length >= 2) computeRoute();
      });
      box.appendChild(btn);
    });
  } catch (_) {
    toast('Recherche indisponible');
  }
}

document.getElementById('search-input').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(doSearch, 800);
});

/* ---------- Calcul d'itinéraire ---------- */

async function computeRoute() {
  if (state.waypoints.length < 2) {
    toast('Pose au moins un départ et une arrivée sur la carte');
    return;
  }
  const btn = document.getElementById('btn-route');
  btn.disabled = true;
  btn.textContent = '⏳ Calcul en cours…';
  try {
    const noTolls = document.getElementById('opt-no-tolls').checked;
    const noFerry = document.getElementById('opt-no-ferry').checked;
    const route = await API.route(state.waypoints, state.pref, noTolls, noFerry);
    state.route = route;
    drawRoute(route);
    showResult(route);
    loadWeather(route);
  } catch (ex) {
    toast('Erreur d\'itinéraire : ' + ex.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Calculer l\'itinéraire';
  }
}

function drawRoute(route) {
  clearRouteLine();
  state.routeLine = L.layerGroup([
    L.polyline(route.geometry, { color: '#00e5ff', weight: 10, opacity: 0.25, lineJoin: 'round' }),
    L.polyline(route.geometry, { color: '#00e5ff', weight: 4, opacity: 0.95, lineJoin: 'round' }),
    L.polyline(route.geometry, { color: '#d9fbff', weight: 1.5, opacity: 0.9, lineJoin: 'round' }),
  ]).addTo(state.map);
  state.map.fitBounds(state.routeLine.getBounds(), { padding: [50, 50] });
}

function showResult(route) {
  const distanceKm = route.distance_m / 1000;
  const cost = computeCost(route.distance_m, Settings.data.consumption, Settings.data.fuelPrice);

  document.getElementById('r-distance').textContent = fmtKm(route.distance_m);
  document.getElementById('r-duration').textContent = fmtDuration(route.duration_s);
  document.getElementById('r-cost').textContent = cost !== null ? fmtEur(cost) + ' €' : 'réglages ?';
  document.getElementById('r-sinuo').textContent = route.sinuosity;
  document.getElementById('r-sinuo-label').textContent = '🛣️ ' + route.sinuosity_label + (route.provider === 'osrm' ? ' · OSRM' : route.provider === 'openrouteservice' ? ' · ORS' : '');
  document.getElementById('btn-save-trip').hidden = route.provider === 'historique';

  const warn = document.getElementById('r-warnings');
  if (route.warnings && route.warnings.length) {
    warn.innerHTML = route.warnings.map(w => '⚠️ ' + escapeHtml(w)).join('<br>');
    warn.hidden = false;
  } else {
    warn.hidden = true;
  }
  document.getElementById('result-panel').hidden = false;
}

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/* ---------- POI le long du trajet ---------- */

async function togglePoi(type, chip) {
  if (state.poiVisible[type]) {
    state.poiVisible[type] = false;
    chip.classList.remove('active');
    if (state.poiLayers[type]) { state.map.removeLayer(state.poiLayers[type]); state.poiLayers[type] = null; }
    return;
  }
  if (!state.route) {
    toast('Calcule d\'abord un itinéraire');
    return;
  }
  chip.classList.add('active');
  chip.textContent += ' ⏳';
  try {
    const data = await API.pois(type, state.route.geometry.length > 400 ? sampleLocal(state.route.geometry, 40) : state.route.geometry);
    const layer = L.layerGroup();
    const iconClass = { fuel: 'mk-fuel', clubs: 'mk-club', parking: 'mk-parking' }[type];
    const emoji = { fuel: '⛽', clubs: '🏍️', parking: '🅿️' }[type];

    data.pois.forEach(p => {
      const icon = L.divIcon({
        className: '',
        html: `<div class="mk ${iconClass}"><span>${emoji}</span></div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 22],
      });
      const marker = L.marker([p.lat, p.lon], { icon }).addTo(layer);
      const sub = type === 'fuel' ? fuelSubLabel(p.tags) : clubSubLabel(p.tags);
      marker.bindPopup(`<b>${escapeHtml(p.name)}</b>${sub ? '<br><span style="color:#9b958a">' + sub + '</span>' : ''}
        <br><a href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}" target="_blank" rel="noopener">🧭 Y aller</a>`);
    });

    layer.addTo(state.map);
    state.poiLayers[type] = layer;
    state.poiVisible[type] = true;

    if (type === 'fuel') showFuelPrices(data.pois);
    toast(`${data.pois.length} ${type === 'fuel' ? 'stations' : type === 'clubs' ? 'clubs moto' : 'parkings moto'} sur le trajet`);
  } catch (ex) {
    chip.classList.remove('active');
    toast('POI indisponible : ' + ex.message);
  } finally {
    chip.textContent = chip.textContent.replace(' ⏳', '');
  }
}

function sampleLocal(coords, step) {
  const out = [];
  for (let i = 0; i < coords.length; i += Math.max(1, Math.floor(coords.length / step))) out.push(coords[i]);
  return out;
}

function fuelSubLabel(tags) {
  const fuels = ['fuel:diesel', 'fuel:octane_95', 'fuel:octane_98', 'fuel:e10', 'fuel:e85', 'fuel:lpg']
    .filter(f => tags[f] === 'yes')
    .map(f => f.replace('fuel:', '').replace('octane_95', 'SP95').replace('octane_98', 'SP98').replace('diesel', 'Gazole').toUpperCase());
  return fuels.length ? fuels.join(' · ') : (tags.brand || tags.operator || '');
}

function clubSubLabel(tags) {
  return [tags.club, tags.sport, tags.website].filter(Boolean).join(' · ');
}

/* ---------- Prix des carburants autour du départ ---------- */

async function showFuelPrices(fuelPois) {
  const box = document.getElementById('fuel-box');
  const list = document.getElementById('fuel-list');
  box.hidden = false;
  list.innerHTML = '<p class="hint">Chargement des prix officiels…</p>';

  let origin = state.waypoints[0];
  try {
    const radius = Settings.data.fuelRadius || 10;
    const data = await API.fuelPrices(origin[0], origin[1], radius);
    if (!data.stations || data.stations.length === 0) {
      list.innerHTML = '<p class="hint">Aucun prix officiel trouvé à ' + radius + ' km — saisis un prix dans les réglages.</p>';
      return;
    }
    const fuelType = Settings.data.fuelType;
    const withPrice = data.stations.filter(s => s.prices[fuelType]);
    list.innerHTML = '';
    withPrice.slice(0, 8).forEach(s => {
      const row = document.createElement('div');
      row.className = 'fuel-item';
      row.innerHTML = `<div>${escapeHtml(s.name)}<span class="sub">${escapeHtml(s.city)}</span></div>
        <span class="fuel-price">${s.prices[fuelType].toFixed(3)} €/L</span>`;
      list.appendChild(row);
    });

    if (withPrice.length) {
      const min = Math.min(...withPrice.map(s => s.prices[fuelType]));
      if (!Settings.data.fuelPrice) {
        Settings.data.autoPrice = min;
        if (state.route) showResult(state.route);
      }
      list.insertAdjacentHTML('afterbegin',
        `<div class="fuel-item"><div><b>${fuelType}</b> — le moins cher à ${radius} km du départ</div>
         <span class="fuel-price">${min.toFixed(3)} €/L</span></div>`);
    }
  } catch (ex) {
    list.innerHTML = `<p class="hint">Prix indisponibles (${escapeHtml(ex.message)}) — saisis un prix dans les réglages.</p>`;
  }
}

/* ---------- Météo le long du trajet ---------- */

async function loadWeather(route) {
  const strip = document.getElementById('weather-strip');
  strip.hidden = false;
  strip.innerHTML = '<div class="weather-chip"><span class="w-icon">⏳</span></div>';
  try {
    const pts = route.geometry.length > 2
      ? [route.geometry[0], route.geometry[Math.floor(route.geometry.length / 2)], route.geometry[route.geometry.length - 1]]
      : route.geometry;
    const data = await API.weather(pts, '');
    const labels = ['Départ', 'Milieu', 'Arrivée'];
    strip.innerHTML = data.weather.map((w, i) => `
      <div class="weather-chip">
        <div class="w-sub">${labels[i] || 'Point ' + (i + 1)}</div>
        <div class="w-icon">${w.icon}</div>
        <div class="w-temp">${Math.round(w.temp_max)}° / ${Math.round(w.temp_min)}°</div>
        <div class="w-sub">${escapeHtml(w.label)}</div>
        <div class="w-sub">💧 ${w.rain_prob !== null ? w.rain_prob + '%' : '—'} · 💨 ${w.wind_max !== null ? Math.round(w.wind_max) + ' km/h' : '—'}</div>
      </div>`).join('');
  } catch (_) {
    strip.innerHTML = '<div class="weather-chip"><div class="w-sub">Météo indisponible</div></div>';
  }
}

/* ---------- Réglages ---------- */

function initSettings() {
  const s = Settings.data;
  document.getElementById('set-fuel-type').value = s.fuelType;
  document.getElementById('set-consumption').value = s.consumption;
  document.getElementById('set-fuel-price').value = s.fuelPrice ?? '';
  document.getElementById('set-fuel-radius').value = s.fuelRadius;

  const persist = () => {
    Settings.data.fuelType = document.getElementById('set-fuel-type').value;
    Settings.data.consumption = parseFloat(document.getElementById('set-consumption').value) || DEFAULT_SETTINGS.consumption;
    const price = parseFloat(document.getElementById('set-fuel-price').value);
    Settings.data.fuelPrice = isNaN(price) ? null : price;
    Settings.data.fuelRadius = parseInt(document.getElementById('set-fuel-radius').value, 10) || DEFAULT_SETTINGS.fuelRadius;
    Settings.save();
    if (state.route) showResult(state.route);
  };
  ['set-fuel-type', 'set-consumption', 'set-fuel-price', 'set-fuel-radius'].forEach(id =>
    document.getElementById(id).addEventListener('change', persist));

  document.getElementById('btn-fetch-prices').addEventListener('click', async () => {
    const status = document.getElementById('price-status');
    status.textContent = 'Interrogation du flux officiel…';
    try {
      const origin = state.waypoints[0] || [48.8566, 2.3522];
      const data = await API.fuelPrices(origin[0], origin[1], Settings.data.fuelRadius);
      const fuelType = Settings.data.fuelType;
      const withPrice = (data.stations || []).filter(st => st.prices[fuelType]);
      if (!withPrice.length) {
        status.textContent = 'Aucun prix ' + fuelType + ' trouvé autour du départ — garde une saisie manuelle.';
        return;
      }
      const min = Math.min(...withPrice.map(st => st.prices[fuelType]));
      const avg = withPrice.reduce((a, st) => a + st.prices[fuelType], 0) / withPrice.length;
      Settings.data.autoPrice = min;
      Settings.save();
      status.textContent = `${withPrice.length} stations · min ${min.toFixed(3)} € · moy ${avg.toFixed(3)} € (${fuelType}) — prix auto appliqué si le prix manuel est vide.`;
      if (state.route) showResult(state.route);
    } catch (ex) {
      status.textContent = 'Indisponible : ' + ex.message;
    }
  });
}

/* ---------- Enregistrement du trajet ---------- */

async function saveCurrentTrip() {
  if (!state.route) return;
  const name = prompt('Nom du trajet :', 'Balade du ' + new Date().toLocaleDateString('fr-FR'));
  if (name === null) return;

  const distanceKm = state.route.distance_m / 1000;
  const cost = computeCost(state.route.distance_m, Settings.data.consumption, Settings.data.fuelPrice);

  try {
    const res = await API.saveTrip({
      name,
      trip_date: new Date().toISOString().slice(0, 10),
      distance_km: distanceKm,
      duration_s: Math.round(state.route.duration_s),
      sinuosity: state.route.sinuosity,
      cost_eur: cost || 0,
      fuel_price: Settings.data.fuelPrice || Settings.data.autoPrice || 0,
      consumption: Settings.data.consumption,
      geometry: state.route.geometry,
      waypoints: state.waypoints,
    });
    toast('Trajet n°' + res.id + ' enregistré dans le garage 🏍️');
  } catch (ex) {
    toast('Échec de l\'enregistrement : ' + ex.message);
  }
}

boot();
