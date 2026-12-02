/**
 * Husband Tracker Configuration
 *
 * Edit this file before deploying to GitHub Pages, Cloudflare Pages, Netlify, or Firebase Hosting.
 * Out of the box, `backend: 'demo'` works locally across tabs on the same browser so you can
 * test everything immediately before connecting Supabase or Firebase.
 */
window.APP_CONFIG = {
  // 'demo' (local browser tabs only) | 'supabase' | 'firebase'
  backend: 'supabase',

  // Use a private, hard-to-guess room code so only you and your wife know the link.
  // Tip: You can also override this via URL query param: ?room=your-secret-room
  roomCode: 'drive-home',

  // Optional 4+ digit PIN required on drive.html before broadcasting (leave '' to disable).
  driverPin: '',

  // Display names
  driverName: 'Husband',

  // Optional Home destination (shows distance-to-home and rough ETA on the viewer page).
  // Default coordinates are near Seoul Station; replace with your home lat/lng or leave enabled: false.
  home: {
    enabled: false,
    label: 'Home',
    lat: 130.025000,
    lng: 206.975000,
    arrivalRadiusMeters: 50,
  },

  // Option A: Supabase (recommended for static hosting — free tier, 1 table + Realtime)
  supabase: {
    url: 'https://vxuflwopexuxckuvdnzq.supabase.co',     // e.g. 'https://your-project-id.supabase.co'
    anonKey: 'sb_publishable_0UcTSVVWsdWpv1jUWw2Xxw_PO-7mxBB', // e.g. 'eyJhbGciOi...'
  },

  // Option B: Firebase Realtime Database (paste from Firebase Console -> Project Settings)
  firebase: {
    apiKey: '',
    authDomain: '',
    databaseURL: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: '',
  },

  // Map providers for Korea & global viewing
  maps: {
    // 'carto' (clean bilingual OSM style) | 'osm' | 'kakao' | 'naver' | 'google'
    defaultProvider: 'osm',
    googleApiKey: '',  // Your Google Maps JavaScript API key
    kakaoAppKey: '',   // Kakao Developers -> JavaScript Key
    naverClientId: '', // Naver Cloud Platform -> Maps -> Client ID (ncpKeyId)
  },

  // How often (ms) the driver page sends GPS updates while moving
  updateIntervalMs: 4000,
  // Consider signal stale after this many seconds without an update
  staleAfterSeconds: 45,
};
