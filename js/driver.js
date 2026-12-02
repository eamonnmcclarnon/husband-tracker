import {
  distanceMeters,
  formatClockTime,
  formatDistance,
  formatSpeedKmh,
  getConfig,
} from './utils.js';
import { publishLocation } from './storage.js';

const cfg = getConfig();

let isTracking = false;
let watchId = null;
let wakeLock = null;
let simTimer = null;
let simIndex = 0;

let lastPublishAt = 0;
let lastPoint = null;
let trail = [];
let currentStatus = 'paused';
let currentNote = '';
let latestPos = null;

// Sample Seoul commute path (Gangnam -> Banpo Bridge -> Yongsan -> Seoul Station) for instant local testing
const SEOUL_SIM_ROUTE = [
  [37.4979, 127.0276, 355],
  [37.5015, 127.0262, 350],
  [37.5056, 127.0242, 345],
  [37.5092, 127.0185, 310],
  [37.5131, 127.0121, 315],
  [37.5182, 127.0053, 325],
  [37.5236, 126.9987, 330],
  [37.5289, 126.9924, 332],
  [37.5335, 126.9866, 328],
  [37.5382, 126.9815, 330],
  [37.5427, 126.9768, 335],
  [37.5471, 126.9742, 340],
  [37.5512, 126.9721, 345],
  [37.5547, 126.9707, 0],
];

const els = {
  secureWarning: document.getElementById('secure-warning'),
  roomInfo: document.getElementById('room-info'),
  toggleBtn: document.getElementById('toggle-drive-btn'),
  arrivedBtn: document.getElementById('arrived-btn'),
  simBtn: document.getElementById('sim-btn'),
  statusLabel: document.getElementById('driver-status-label'),
  wakePill: document.getElementById('wake-pill'),
  speedOut: document.getElementById('drv-speed'),
  accuracyOut: document.getElementById('drv-accuracy'),
  sentOut: document.getElementById('drv-sent'),
  homeDistOut: document.getElementById('drv-home-dist'),
  coordsOut: document.getElementById('drv-coords'),
  errorBanner: document.getElementById('drv-error'),
  noteInput: document.getElementById('note-input'),
  saveNoteBtn: document.getElementById('save-note-btn'),
  quickChips: document.querySelectorAll('.quick-chip'),
  copyLinkBtn: document.getElementById('copy-viewer-link'),
  viewerLink: document.getElementById('viewer-link'),
};

function showError(msg) {
  if (!msg) {
    els.errorBanner.hidden = true;
    els.errorBanner.textContent = '';
    return;
  }
  els.errorBanner.hidden = false;
  els.errorBanner.textContent = msg;
}

async function getBatteryLevel() {
  try {
    if (navigator.getBattery) {
      const bat = await navigator.getBattery();
      return Math.round(bat.level * 100);
    }
  } catch {
    // ignore unsupported browsers (e.g. Safari)
  }
  return null;
}

async function requestWakeLock() {
  if (!('wakeLock' in navigator)) {
    els.wakePill.textContent = 'Wake Lock: N/A';
    return;
  }
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    els.wakePill.textContent = 'Screen Awake: ON';
    els.wakePill.classList.add('on');
    wakeLock.addEventListener('release', () => {
      els.wakePill.textContent = 'Screen Awake: OFF';
      els.wakePill.classList.remove('on');
    });
  } catch {
    els.wakePill.textContent = 'Screen Awake: Blocked';
  }
}

async function releaseWakeLock() {
  if (wakeLock) {
    try {
      await wakeLock.release();
    } catch {
      // ignore
    }
    wakeLock = null;
  }
  els.wakePill.textContent = 'Screen Awake: OFF';
  els.wakePill.classList.remove('on');
}

function checkDriverPin() {
  if (!cfg.driverPin) return true;
  const entered = window.prompt('Enter driver PIN to start broadcasting:');
  if (entered === cfg.driverPin) return true;
  showError('Incorrect driver PIN.');
  return false;
}

async function pushUpdate(pos, force = false) {
  const now = Date.now();
  const movedMeters = lastPoint
    ? distanceMeters(lastPoint[0], lastPoint[1], pos.lat, pos.lng)
    : 9999;

  if (!force && now - lastPublishAt < cfg.updateIntervalMs && movedMeters < 15) {
    return;
  }

  if (!lastPoint || movedMeters >= 12) {
    trail.push([pos.lat, pos.lng]);
    if (trail.length > 180) trail = trail.slice(-180);
    lastPoint = [pos.lat, pos.lng];
  }

  latestPos = pos;

  if (cfg.home.enabled && currentStatus === 'driving') {
    const toHome = distanceMeters(pos.lat, pos.lng, cfg.home.lat, cfg.home.lng);
    els.homeDistOut.textContent = formatDistance(toHome);
    if (toHome <= cfg.home.arrivalRadiusMeters) {
      currentStatus = 'arrived';
      updateButtons();
    }
  } else {
    els.homeDistOut.textContent = cfg.home.enabled ? '—' : 'Off';
  }

  const battery = await getBatteryLevel();
  lastPublishAt = now;

  try {
    const saved = await publishLocation(cfg, {
      lat: pos.lat,
      lng: pos.lng,
      speed: pos.speed,
      heading: pos.heading,
      accuracy: pos.accuracy,
      status: currentStatus,
      note: currentNote,
      battery,
      trail,
      updated_at: new Date().toISOString(),
    });
    showError('');
    els.speedOut.textContent = formatSpeedKmh(saved.speed);
    els.accuracyOut.textContent = saved.accuracy != null ? `±${Math.round(saved.accuracy)} m` : 'Sim';
    els.sentOut.textContent = formatClockTime(saved.updated_at);
    els.coordsOut.textContent = `${saved.lat.toFixed(5)}, ${saved.lng.toFixed(5)}`;
  } catch (err) {
    showError(err.message);
  }
}

function updateButtons() {
  if (isTracking) {
    els.toggleBtn.textContent = 'Pause Sharing';
    els.toggleBtn.classList.add('active');
    els.statusLabel.textContent = simTimer ? 'Simulating Seoul Drive...' : 'Broadcasting Live GPS';
    els.statusLabel.className = 'drv-status live';
  } else {
    els.toggleBtn.textContent = 'Start Driving Home';
    els.toggleBtn.classList.remove('active');
    els.statusLabel.textContent =
      currentStatus === 'arrived' ? 'Marked as Arrived' : 'Ready to share location';
    els.statusLabel.className = `drv-status ${currentStatus === 'arrived' ? 'arrived' : ''}`;
  }
  els.simBtn.textContent = simTimer ? 'Stop Simulation' : 'Simulate Drive (Seoul)';
}

function stopAllTracking() {
  if (watchId != null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  if (simTimer != null) {
    window.clearInterval(simTimer);
    simTimer = null;
  }
  isTracking = false;
  releaseWakeLock();
  updateButtons();
}

function startRealGps() {
  if (!navigator.geolocation) {
    showError('Geolocation is not supported by this browser.');
    return;
  }
  if (!checkDriverPin()) return;

  stopAllTracking();
  showError('');
  isTracking = true;
  currentStatus = 'driving';
  trail = [];
  lastPoint = null;
  lastPublishAt = 0;
  requestWakeLock();
  updateButtons();

  watchId = navigator.geolocation.watchPosition(
    (position) => {
      const { latitude, longitude, speed, heading, accuracy } = position.coords;
      pushUpdate({
        lat: latitude,
        lng: longitude,
        speed: speed ?? 0,
        heading: heading ?? null,
        accuracy: accuracy ?? null,
      });
    },
    (err) => {
      showError(`GPS error (${err.code}): ${err.message}`);
    },
    {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 12000,
    }
  );
}

function startSimulation() {
  if (simTimer != null) {
    stopAllTracking();
    currentStatus = 'paused';
    if (latestPos) pushUpdate(latestPos, true);
    return;
  }
  if (!checkDriverPin()) return;

  stopAllTracking();
  showError('');
  isTracking = true;
  currentStatus = 'driving';
  trail = [];
  lastPoint = null;
  simIndex = 0;
  updateButtons();

  const step = () => {
    const [lat, lng, heading] = SEOUL_SIM_ROUTE[simIndex];
    const isEnd = simIndex === SEOUL_SIM_ROUTE.length - 1;
    if (isEnd) {
      currentStatus = 'arrived';
      currentNote = currentNote || 'Arrived at Seoul Station (Demo)';
    }
    pushUpdate(
      {
        lat,
        lng,
        speed: isEnd ? 0 : 12.5, // ~45 km/h
        heading,
        accuracy: 8,
      },
      true
    );
    if (isEnd) {
      stopAllTracking();
      return;
    }
    simIndex += 1;
  };

  step();
  simTimer = window.setInterval(step, 2000);
}

async function markArrived() {
  stopAllTracking();
  currentStatus = 'arrived';
  updateButtons();
  if (latestPos) {
    await pushUpdate({ ...latestPos, speed: 0 }, true);
  }
}

async function setNote(text) {
  currentNote = text.trim();
  els.noteInput.value = currentNote;
  if (latestPos) {
    await pushUpdate(latestPos, true);
  }
}

function boot() {
  if (!window.isSecureContext) {
    els.secureWarning.hidden = false;
  }

  const viewerUrl = new URL('index.html', window.location.href);
  viewerUrl.searchParams.set('room', cfg.roomCode);
  els.viewerLink.href = viewerUrl.toString();

  els.roomInfo.textContent =
    cfg.backend === 'demo' ? `Demo • ${cfg.roomCode}` : `${cfg.backend.toUpperCase()} • ${cfg.roomCode}`;

  els.toggleBtn.addEventListener('click', () => {
    if (isTracking) {
      stopAllTracking();
      currentStatus = 'paused';
      updateButtons();
      if (latestPos) pushUpdate(latestPos, true);
    } else {
      startRealGps();
    }
  });

  els.arrivedBtn.addEventListener('click', markArrived);
  els.simBtn.addEventListener('click', startSimulation);

  els.saveNoteBtn.addEventListener('click', () => setNote(els.noteInput.value));
  els.quickChips.forEach((chip) => {
    chip.addEventListener('click', () => setNote(chip.dataset.note || chip.textContent));
  });

  els.copyLinkBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(viewerUrl.toString());
      els.copyLinkBtn.textContent = 'Copied!';
      window.setTimeout(() => {
        els.copyLinkBtn.textContent = 'Copy Wife Link';
      }, 1800);
    } catch {
      window.prompt('Copy this link for your wife:', viewerUrl.toString());
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isTracking && !simTimer) {
      requestWakeLock();
    }
  });

  updateButtons();
}

boot();
