/**
 * Shared utilities for Husband Tracker
 */

const OVERRIDES_KEY = 'husband_tracker_overrides_v1';

/**
 * Load user overrides stored in localStorage (API keys, room code, backend, home coords).
 */
export function loadOverrides() {
  try {
    const raw = localStorage.getItem(OVERRIDES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/**
 * Save user overrides into localStorage.
 */
export function saveOverrides(overrides) {
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(overrides));
}

export function clearOverrides() {
  localStorage.removeItem(OVERRIDES_KEY);
}

/**
 * Return merged effective configuration (APP_CONFIG + localStorage overrides + URL params).
 */
export function getConfig() {
  const base = window.APP_CONFIG || {};
  const ov = loadOverrides();
  const params = new URLSearchParams(window.location.search);

  const merged = {
    backend: ov.backend || base.backend || 'demo',
    roomCode: params.get('room') || ov.roomCode || base.roomCode || 'my-drive-home',
    driverPin: base.driverPin || '',
    driverName: ov.driverName || base.driverName || 'Husband',
    home: {
      enabled: ov.homeEnabled !== undefined ? ov.homeEnabled : Boolean(base.home?.enabled),
      label: ov.homeLabel || base.home?.label || 'Home',
      lat: ov.homeLat !== undefined && ov.homeLat !== '' ? Number(ov.homeLat) : Number(base.home?.lat || 37.5547),
      lng: ov.homeLng !== undefined && ov.homeLng !== '' ? Number(ov.homeLng) : Number(base.home?.lng || 126.9707),
      arrivalRadiusMeters: Number(base.home?.arrivalRadiusMeters || 150),
    },
    supabase: {
      url: ov.supabaseUrl || base.supabase?.url || '',
      anonKey: ov.supabaseAnonKey || base.supabase?.anonKey || '',
    },
    firebase: {
      apiKey: ov.firebaseApiKey || base.firebase?.apiKey || '',
      authDomain: ov.firebaseAuthDomain || base.firebase?.authDomain || '',
      databaseURL: ov.firebaseDatabaseURL || base.firebase?.databaseURL || '',
      projectId: ov.firebaseProjectId || base.firebase?.projectId || '',
      storageBucket: ov.firebaseStorageBucket || base.firebase?.storageBucket || '',
      messagingSenderId: ov.firebaseMessagingSenderId || base.firebase?.messagingSenderId || '',
      appId: ov.firebaseAppId || base.firebase?.appId || '',
    },
    maps: {
      defaultProvider: params.get('map') || ov.defaultProvider || base.maps?.defaultProvider || 'carto',
      googleApiKey: ov.googleApiKey || base.maps?.googleApiKey || '',
      kakaoAppKey: ov.kakaoAppKey || base.maps?.kakaoAppKey || '',
      naverClientId: ov.naverClientId || base.maps?.naverClientId || '',
    },
    updateIntervalMs: Number(base.updateIntervalMs || 4000),
    staleAfterSeconds: Number(base.staleAfterSeconds || 45),
  };

  return merged;
}

/**
 * Compute Haversine distance between two coordinates in meters.
 */
export function distanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters) {
  if (meters == null || Number.isNaN(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatSpeedKmh(speedMps) {
  if (speedMps == null || Number.isNaN(speedMps) || speedMps < 0) return '0 km/h';
  return `${Math.round(speedMps * 3.6)} km/h`;
}

/**
 * Format rough road ETA using straight-line distance * 1.35 road factor.
 */
export function formatRoughEta(meters, speedMps) {
  if (meters == null || Number.isNaN(meters)) return '—';
  if (meters <= 150) return 'Arriving';
  const effectiveSpeedMps = speedMps && speedMps > 2.5 ? speedMps : 11.1; // fallback ~40 km/h city speed
  const roadMeters = meters * 1.35;
  const minutes = Math.max(1, Math.round(roadMeters / effectiveSpeedMps / 60));
  if (minutes < 60) return `~${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `~${hrs}h ${mins}m`;
}

export function formatRelativeTime(isoOrMs) {
  if (!isoOrMs) return 'Never';
  const ts = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (Number.isNaN(ts)) return 'Unknown';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export function formatClockTime(isoOrMs) {
  if (!isoOrMs) return '—';
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
