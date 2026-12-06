/* MOTO ROAD — historique des trajets + annotations des arrêts */
'use strict';

const History = {
  trips: [],
  currentTrip: null,
  editingAnnotationId: null,

  async load() {
    const list = document.getElementById('history-list');
    try {
      const data = await API.trips();
      this.trips = data.trips || [];
      this.renderList();
    } catch (ex) {
      list.innerHTML = `<p class="hint">Impossible de charger l'historique : ${escapeHtml(ex.message)}</p>`;
    }
  },

  renderList() {
    const list = document.getElementById('history-list');
    list.innerHTML = '';
    if (!this.trips.length) {
      list.innerHTML = '<p class="hint">Aucun trajet enregistré. Calcule un itinéraire puis « 💾 Enregistrer le trajet ».</p>';
      return;
    }
    this.trips.forEach(trip => {
      const card = document.createElement('div');
      card.className = 'trip-card';
      card.innerHTML = `
        <h4>${escapeHtml(trip.name)}</h4>
        <div class="trip-date">📅 ${trip.trip_date || '—'} · enregistré le ${new Date(trip.created_at).toLocaleDateString('fr-FR')}</div>
        <div class="trip-meta">
          <span>🛣️ <b>${fmtKm((trip.distance_km || 0) * 1000)}</b> km</span>
          <span>⏱️ <b>${fmtDuration(trip.duration_s || 0)}</b></span>
          <span>🏍️ <b>${trip.sinuosity || 0}</b> vir./km</span>
          <span>💰 <b>${fmtEur(trip.cost_eur || 0)} €</b></span>
        </div>`;
      const actions = document.createElement('div');
      actions.className = 'trip-actions';

      const btnShow = document.createElement('button');
      btnShow.className = 'btn btn-ghost';
      btnShow.textContent = '🗺️ Revoir';
      btnShow.addEventListener('click', () => this.openOnMap(trip.id));

      const btnAnnotations = document.createElement('button');
      btnAnnotations.className = 'btn btn-ghost';
      btnAnnotations.textContent = '✍️ Annotations';
      btnAnnotations.addEventListener('click', () => this.openDetail(trip.id));

      const btnDelete = document.createElement('button');
      btnDelete.className = 'btn btn-ghost';
      btnDelete.textContent = '🗑️';
      btnDelete.title = 'Supprimer ce trajet';
      btnDelete.addEventListener('click', async () => {
        if (!confirm('Supprimer définitivement « ' + trip.name + ' » et ses annotations ?')) return;
        try {
          await API.deleteTrip(trip.id);
          toast('Trajet supprimé');
          this.load();
        } catch (ex) {
          toast('Échec : ' + ex.message);
        }
      });

      actions.append(btnShow, btnAnnotations, btnDelete);
      card.appendChild(actions);
      list.appendChild(card);
    });
  },

  async openOnMap(tripId) {
    try {
      const data = await API.trip(tripId);
      const trip = data.trip;
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === 'map'));
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      document.getElementById('view-map').classList.add('active');
      setTimeout(() => state.map.invalidateSize(), 60);

      state.waypoints = trip.waypoints || [];
      renderWaypoints();
      clearRouteLine();
      state.route = {
        distance_m: (trip.distance_km || 0) * 1000,
        duration_s: trip.duration_s || 0,
        sinuosity: trip.sinuosity || 0,
        sinuosity_label: 'Trajet enregistré',
        provider: 'historique',
        geometry: trip.geometry || [],
        warnings: [],
      };
      drawRoute(state.route);
      showResult(state.route);
      document.getElementById('btn-save-trip').hidden = true;
      toast('Trajet « ' + trip.name + ' » affiché');
    } catch (ex) {
      toast('Erreur : ' + ex.message);
    }
  },

  async openDetail(tripId) {
    try {
      const data = await API.trip(tripId);
      this.currentTrip = data.trip;
      document.getElementById('trip-detail').hidden = false;
      document.getElementById('history-list').style.display = 'none';
      document.querySelector('#view-history .view-title').style.display = 'none';

      document.getElementById('trip-detail-name').textContent = this.currentTrip.name;
      const stats = document.getElementById('trip-detail-stats');
      stats.innerHTML = `
        <div class="stat"><span class="stat-value">${fmtKm((this.currentTrip.distance_km || 0) * 1000)}</span><span class="stat-label">km</span></div>
        <div class="stat"><span class="stat-value">${fmtDuration(this.currentTrip.duration_s || 0)}</span><span class="stat-label">temps</span></div>
        <div class="stat"><span class="stat-value">${this.currentTrip.sinuosity || 0}</span><span class="stat-label">vir./km</span></div>
        <div class="stat"><span class="stat-value">${fmtEur(this.currentTrip.cost_eur || 0)} €</span><span class="stat-label">carburant</span></div>`;
      await this.loadAnnotations();
    } catch (ex) {
      toast('Erreur : ' + ex.message);
    }
  },

  closeDetail() {
    document.getElementById('trip-detail').hidden = true;
    document.getElementById('history-list').style.display = '';
    document.querySelector('#view-history .view-title').style.display = '';
    this.currentTrip = null;
  },

  async loadAnnotations() {
    const list = document.getElementById('annotations-list');
    list.innerHTML = '<p class="hint">Chargement…</p>';
    try {
      const data = await API.annotations(this.currentTrip.id);
      const annotations = data.annotations || [];
      if (!annotations.length) {
        list.innerHTML = '<p class="hint">Aucune annotation. Clique sur « ✍️ Annoter un arrêt » pour raconter une pause club, une station, un point de vue…</p>';
        return;
      }
      list.innerHTML = '';
      const typeLabels = { club: '🏍️ Club', station: '⛽ Station', etape: '📍 Étape', parking: '🅿️ Parking', depart: '🏁 Départ', arrivee: '🚩 Arrivée', custom: '📌 Autre' };
      annotations.forEach(a => {
        const el = document.createElement('div');
        el.className = 'annotation-item';
        el.innerHTML = `
          <div class="ann-head">
            <span class="ann-name">${escapeHtml(a.name)}</span>
            <span class="ann-type-badge">${typeLabels[a.stop_type] || a.stop_type}</span>
          </div>
          <div class="stars">${'★'.repeat(a.rating || 0)}${'☆'.repeat(5 - (a.rating || 0))}</div>
          <div class="ann-comment">${escapeHtml(a.comment || '')}</div>`;
        const actions = document.createElement('div');
        actions.className = 'ann-actions';
        const btnEdit = document.createElement('button');
        btnEdit.className = 'btn btn-ghost';
        btnEdit.textContent = '✏️ Modifier';
        btnEdit.addEventListener('click', () => this.openAnnotationForm(a));
        const btnDel = document.createElement('button');
        btnDel.className = 'btn btn-ghost';
        btnDel.textContent = '🗑️';
        btnDel.addEventListener('click', async () => {
          if (!confirm('Supprimer cette annotation ?')) return;
          await API.deleteAnnotation(a.id).catch(() => {});
          this.loadAnnotations();
        });
        actions.append(btnEdit, btnDel);
        el.appendChild(actions);
        list.appendChild(el);
      });
    } catch (ex) {
      list.innerHTML = `<p class="hint">Erreur : ${escapeHtml(ex.message)}</p>`;
    }
  },

  openAnnotationForm(annotation = null) {
    this.editingAnnotationId = annotation ? annotation.id : null;
    document.getElementById('annotation-modal').hidden = false;
    document.getElementById('ann-type').value = annotation ? annotation.stop_type : 'club';
    document.getElementById('ann-name').value = annotation ? annotation.name : '';
    document.getElementById('ann-comment').value = annotation ? (annotation.comment || '') : '';
    this.setStars(annotation ? annotation.rating || 0 : 3);
  },

  closeAnnotationForm() {
    document.getElementById('annotation-modal').hidden = true;
    this.editingAnnotationId = null;
  },

  setStars(n) {
    const box = document.getElementById('ann-stars');
    box.dataset.rating = n;
    box.querySelectorAll('button').forEach((b, i) => b.classList.toggle('lit', i < n));
  },

  async saveAnnotation() {
    const payload = {
      trip_id: this.currentTrip.id,
      stop_type: document.getElementById('ann-type').value,
      name: document.getElementById('ann-name').value.trim() || 'Arrêt',
      comment: document.getElementById('ann-comment').value.trim(),
      rating: parseInt(document.getElementById('ann-stars').dataset.rating, 10) || null,
    };
    try {
      if (this.editingAnnotationId) {
        await API.updateAnnotation({ id: this.editingAnnotationId, ...payload });
      } else {
        await API.saveAnnotation(payload);
      }
      this.closeAnnotationForm();
      toast('Annotation enregistrée ✍️');
      this.loadAnnotations();
    } catch (ex) {
      toast('Échec : ' + ex.message);
    }
  },
};

document.getElementById('btn-back-history').addEventListener('click', () => History.closeDetail());
document.getElementById('btn-add-annotation').addEventListener('click', () => History.openAnnotationForm());
document.getElementById('btn-ann-cancel').addEventListener('click', () => History.closeAnnotationForm());
document.getElementById('btn-ann-save').addEventListener('click', () => History.saveAnnotation());
document.getElementById('ann-stars').addEventListener('click', (e) => {
  const star = e.target.closest('button[data-star]');
  if (star) History.setStars(parseInt(star.dataset.star, 10));
});
document.getElementById('btn-show-on-map').addEventListener('click', () => {
  if (History.currentTrip) History.openOnMap(History.currentTrip.id);
});
