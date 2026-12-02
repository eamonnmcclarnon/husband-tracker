import {
  clearOverrides,
  distanceMeters,
  escapeHtml,
  formatClockTime,
  formatDistance,
  formatRelativeTime,
  formatRoughEta,
  formatSpeedKmh,
  getConfig,
  loadOverrides,
  saveOverrides,
} from './utils.js';
import { MAP_PROVIDERS, MissingMapKeyError, createMapAdapter } from './maps.js';
import { subscribeLocation } from './storage.js';

let cfg = getConfig();
let currentProvider = cfg.maps.defaultProvider;
let mapAdapter = null;
let unsubscribeStorage = null;
let lastState = null;
let autoFollow = true;
let hasCenteredOnce = false;

const els = {
  mapContainer: document.getElementById('map'),
  providerBar: document.getElementById('provider-bar'),
  mapAlert: document.getElementById('map-alert'),
  statusBadge: document.getElementById('status-badge'),
  driverTitle: document.getElementById('driver-title'),
  noteText: document.getElementById('note-text'),
  speedVal: document.getElementById('speed-val'),
  etaVal: document.getElementById('eta-val'),
  etaLabel: document.getElementById('eta-label'),
  updatedVal: document.getElementById('updated-val'),
  updatedSub: document.getElementById('updated-sub'),
  batteryPill: document.getElementById('battery-pill'),
  backendPill: document.getElementById('backend-pill'),
  followBtn: document.getElementById('follow-btn'),
  centerBtn: document.getElementById('center-btn'),
  fitBtn: document.getElementById('fit-btn'),
  settingsBtn: document.getElementById('settings-btn'),
  settingsModal: document.getElementById('settings-modal'),
  closeSettingsBtn: document.getElementById('close-settings-btn'),
  settingsForm: document.getElementById('settings-form'),
  resetSettingsBtn: document.getElementById('reset-settings-btn'),
  driverLink: document.getElementById('driver-link'),
};

function showAlert(message, tone = 'warn', showSettingsAction = false) {
  if (!message) {
    els.mapAlert.hidden = true;
    els.mapAlert.innerHTML = '';
    return;
  }
  els.mapAlert.hidden = false;
  els.mapAlert.className = `floating-alert ${tone}`;
  els.mapAlert.innerHTML = `
    <span>${escapeHtml(message)}</span>
    ${showSettingsAction ? '<button type="button" class="btn-inline" id="alert-open-settings">Add Key</button>' : ''}
  `;
  const btn = document.getElementById('alert-open-settings');
  if (btn) btn.addEventListener('click', openSettings);
}

function renderProviderBar() {
  els.providerBar.innerHTML = '';
  MAP_PROVIDERS.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `provider-chip ${p.id === currentProvider ? 'active' : ''}`;
    const hasKey = !p.requiresKey || Boolean(cfg.maps[p.keyField]);
    btn.textContent = hasKey ? p.label : `${p.label} (Key)`;
    btn.addEventListener('click', () => switchMapProvider(p.id));
    els.providerBar.appendChild(btn);
  });
}

async function switchMapProvider(providerId) {
  currentProvider = providerId;
  renderProviderBar();
  showAlert('');

  if (mapAdapter) {
    mapAdapter.destroy();
    mapAdapter = null;
  }

  const initialCenter = lastState
    ? { lat: lastState.lat, lng: lastState.lng }
    : cfg.home.enabled
      ? { lat: cfg.home.lat, lng: cfg.home.lng }
      : null;

  try {
    mapAdapter = await createMapAdapter(providerId, els.mapContainer, cfg, initialCenter);
    if (cfg.home.enabled) {
      mapAdapter.setHomePosition(cfg.home);
    }
    if (lastState) {
      applyLocationToMap(lastState, true);
    }
  } catch (err) {
    const isKeyErr = err instanceof MissingMapKeyError;
    showAlert(err.message, isKeyErr ? 'warn' : 'error', isKeyErr);
  }
}

function applyLocationToMap(state, forceCenter = false) {
  if (!mapAdapter || state?.lat == null || state?.lng == null) return;
  if (Array.isArray(state.trail) && state.trail.length > 0) {
    mapAdapter.setTrail(state.trail);
  }
  mapAdapter.setDriverPosition({
    lat: state.lat,
    lng: state.lng,
    heading: state.heading,
    status: state.status,
  });
  if (cfg.home.enabled) {
    mapAdapter.setHomePosition(cfg.home);
  }
  if (autoFollow || !hasCenteredOnce || forceCenter) {
    mapAdapter.centerOn(state.lat, state.lng, hasCenteredOnce ? undefined : 15);
    hasCenteredOnce = true;
  }
}

function updateHud() {
  els.driverTitle.textContent = `${cfg.driverName}'s Drive`;
  els.backendPill.textContent =
    cfg.backend === 'demo' ? `Demo • ${cfg.roomCode}` : `${cfg.backend.toUpperCase()} • ${cfg.roomCode}`;

  if (!lastState) {
    els.statusBadge.className = 'status-badge waiting';
    els.statusBadge.textContent = 'Waiting for drive';
    els.noteText.textContent = 'No live location received yet. Open the Driver page to start sharing.';
    els.speedVal.textContent = '—';
    els.etaVal.textContent = '—';
    els.etaLabel.textContent = cfg.home.enabled ? `To ${cfg.home.label}` : 'Accuracy';
    els.updatedVal.textContent = '—';
    els.updatedSub.textContent = 'Waiting';
    els.batteryPill.hidden = true;
    return;
  }

  const updatedMs = Date.parse(lastState.updated_at || '');
  const ageSec = Number.isNaN(updatedMs) ? 9999 : Math.max(0, (Date.now() - updatedMs) / 1000);
  const isStale = lastState.status === 'driving' && ageSec > cfg.staleAfterSeconds;

  if (lastState.status === 'arrived') {
    els.statusBadge.className = 'status-badge arrived';
    els.statusBadge.textContent = 'Arrived';
  } else if (lastState.status === 'paused') {
    els.statusBadge.className = 'status-badge paused';
    els.statusBadge.textContent = 'Paused';
  } else if (isStale) {
    els.statusBadge.className = 'status-badge stale';
    els.statusBadge.textContent = 'Signal stale';
  } else {
    els.statusBadge.className = 'status-badge driving';
    els.statusBadge.textContent = 'On the way';
  }

  els.noteText.textContent = lastState.note
    ? lastState.note
    : lastState.status === 'arrived'
      ? 'Safely arrived!'
      : 'Live GPS tracking active';

  els.speedVal.textContent = formatSpeedKmh(lastState.speed);

  if (cfg.home.enabled) {
    const dist = distanceMeters(lastState.lat, lastState.lng, cfg.home.lat, cfg.home.lng);
    els.etaLabel.textContent = `To ${cfg.home.label} (${formatDistance(dist)})`;
    els.etaVal.textContent =
      lastState.status === 'arrived' || dist <= cfg.home.arrivalRadiusMeters
        ? 'Arrived'
        : formatRoughEta(dist, lastState.speed);
  } else {
    els.etaLabel.textContent = 'GPS Accuracy';
    els.etaVal.textContent = lastState.accuracy != null ? `±${Math.round(lastState.accuracy)} m` : '—';
  }

  els.updatedVal.textContent = formatRelativeTime(lastState.updated_at);
  els.updatedSub.textContent = formatClockTime(lastState.updated_at);

  if (lastState.battery != null) {
    els.batteryPill.hidden = false;
    els.batteryPill.textContent = `🔋 ${lastState.battery}%`;
  } else {
    els.batteryPill.hidden = true;
  }
}

async function initRealtime() {
  if (unsubscribeStorage) {
    unsubscribeStorage();
    unsubscribeStorage = null;
  }
  try {
    unsubscribeStorage = await subscribeLocation(
      cfg,
      (state) => {
        lastState = state;
        applyLocationToMap(state);
        updateHud();
      },
      ({ type, message }) => {
        if (type === 'error') {
          showAlert(message, 'error', true);
        }
      }
    );
  } catch (err) {
    showAlert(err.message, 'error', true);
  }
}

function updateFollowUi() {
  els.followBtn.classList.toggle('active', autoFollow);
  els.followBtn.textContent = autoFollow ? 'Following' : 'Follow Off';
}

function populateSettingsForm() {
  const ov = loadOverrides();
  const form = els.settingsForm;
  form.backend.value = ov.backend || cfg.backend;
  form.roomCode.value = ov.roomCode || cfg.roomCode;
  form.driverName.value = ov.driverName || cfg.driverName;

  form.supabaseUrl.value = ov.supabaseUrl || cfg.supabase.url;
  form.supabaseAnonKey.value = ov.supabaseAnonKey || cfg.supabase.anonKey;

  form.firebaseApiKey.value = ov.firebaseApiKey || cfg.firebase.apiKey;
  form.firebaseDatabaseURL.value = ov.firebaseDatabaseURL || cfg.firebase.databaseURL;
  form.firebaseProjectId.value = ov.firebaseProjectId || cfg.firebase.projectId;

  form.homeEnabled.checked = cfg.home.enabled;
  form.homeLabel.value = cfg.home.label;
  form.homeLat.value = cfg.home.lat;
  form.homeLng.value = cfg.home.lng;

  form.googleApiKey.value = ov.googleApiKey || cfg.maps.googleApiKey;
  form.kakaoAppKey.value = ov.kakaoAppKey || cfg.maps.kakaoAppKey;
  form.naverClientId.value = ov.naverClientId || cfg.maps.naverClientId;

  toggleBackendFields(form.backend.value);
}

function toggleBackendFields(backend) {
  document.getElementById('supabase-fields').hidden = backend !== 'supabase';
  document.getElementById('firebase-fields').hidden = backend !== 'firebase';
}

function openSettings() {
  populateSettingsForm();
  els.settingsModal.hidden = false;
}

function closeSettings() {
  els.settingsModal.hidden = true;
}

function wireEvents() {
  els.followBtn.addEventListener('click', () => {
    autoFollow = !autoFollow;
    updateFollowUi();
    if (autoFollow && lastState && mapAdapter) {
      mapAdapter.centerOn(lastState.lat, lastState.lng);
    }
  });

  els.centerBtn.addEventListener('click', () => {
    if (!lastState || !mapAdapter) return;
    mapAdapter.centerOn(lastState.lat, lastState.lng, 15);
  });

  els.fitBtn.addEventListener('click', () => {
    if (!mapAdapter) return;
    const pts = [];
    if (Array.isArray(lastState?.trail)) pts.push(...lastState.trail);
    if (lastState?.lat != null && lastState?.lng != null) pts.push([lastState.lat, lastState.lng]);
    if (cfg.home.enabled) pts.push([cfg.home.lat, cfg.home.lng]);
    if (pts.length > 0) {
      autoFollow = false;
      updateFollowUi();
      mapAdapter.fitPoints(pts);
    }
  });

  els.settingsBtn.addEventListener('click', openSettings);
  els.closeSettingsBtn.addEventListener('click', closeSettings);
  els.settingsModal.addEventListener('click', (e) => {
    if (e.target === els.settingsModal) closeSettings();
  });

  els.settingsForm.backend.addEventListener('change', (e) => {
    toggleBackendFields(e.target.value);
  });

  els.settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = els.settingsForm;
    saveOverrides({
      backend: f.backend.value,
      roomCode: f.roomCode.value.trim() || 'my-drive-home',
      driverName: f.driverName.value.trim() || 'Husband',
      supabaseUrl: f.supabaseUrl.value.trim(),
      supabaseAnonKey: f.supabaseAnonKey.value.trim(),
      firebaseApiKey: f.firebaseApiKey.value.trim(),
      firebaseDatabaseURL: f.firebaseDatabaseURL.value.trim(),
      firebaseProjectId: f.firebaseProjectId.value.trim(),
      homeEnabled: f.homeEnabled.checked,
      homeLabel: f.homeLabel.value.trim() || 'Home',
      homeLat: f.homeLat.value.trim(),
      homeLng: f.homeLng.value.trim(),
      googleApiKey: f.googleApiKey.value.trim(),
      kakaoAppKey: f.kakaoAppKey.value.trim(),
      naverClientId: f.naverClientId.value.trim(),
      defaultProvider: currentProvider,
    });
    // Reload cleanly so dynamically loaded map/backend SDKs use fresh credentials
    window.location.reload();
  });

  els.resetSettingsBtn.addEventListener('click', () => {
    clearOverrides();
    window.location.reload();
  });
}

async function boot() {
  if (els.driverLink) {
    els.driverLink.href = `drive.html?room=${encodeURIComponent(cfg.roomCode)}`;
  }
  updateFollowUi();
  renderProviderBar();
  updateHud();
  wireEvents();
  await switchMapProvider(currentProvider);
  await initRealtime();
  window.setInterval(updateHud, 1000);
}

boot();
