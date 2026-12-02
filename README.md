# Husband Drive Home Tracker

Static HTML/JS live location tracker designed for driving home in Korea, with a multi-provider map switcher and zero custom backend to maintain.

## Files
- `index.html` — **Wife's Viewer Map** (live pin, heading, speed, rough ETA, breadcrumb trail, map switcher)
- `drive.html` — **Husband's Driver Beacon** (large driving controls, Screen Wake Lock, status chips, Seoul simulator)
- `config.js` — Central config (backend mode, private `roomCode`, Home coordinates, map keys)
- `supabase-setup.sql` — One-time SQL setup if using Supabase

---

## 1. Test Locally Right Now (Demo Mode)

Out of the box, `config.js` uses `backend: 'demo'`, which syncs live between browser tabs via `BroadcastChannel` and `localStorage`:

1. Start any static server in this folder:
   ```bash
   python3 -m http.server 8080
   ```
2. Open **Tab 1** (`http://localhost:8080/index.html`) — your wife's map.
3. Open **Tab 2** (`http://localhost:8080/drive.html`) — click **Simulate Drive (Seoul)** and watch Tab 1 update live!

---

## 2. Go Live Across Devices (Supabase or Firebase)

### Option A: Supabase (Recommended)
1. Create a free project at [supabase.com](https://supabase.com) (choose **Northeast Asia (Seoul)** region for fast latency).
2. Open **SQL Editor**, paste the contents of `supabase-setup.sql`, and run it.
3. Go to **Project Settings → API** and copy your **Project URL** and **anon public key**.
4. Put them in `config.js` (and set `backend: 'supabase'`, plus a private `roomCode` like `'our-drive-8392'`).

### Option B: Firebase Realtime Database
1. Create a project in [Firebase Console](https://console.firebase.google.com) → **Build → Realtime Database** (Singapore or Seoul-closest region).
2. Copy your web app config (`apiKey`, `authDomain`, `databaseURL`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`) into `config.js` and set `backend: 'firebase'`.
3. In Realtime Database Rules, allow read/write for your private room key (for example, restrict access to `rooms/<your-roomCode>`).

---

## 3. Deploy Static Files (HTTPS Required!)

Mobile Safari and Chrome block GPS (`navigator.geolocation`) on non-HTTPS sites. Deploy this folder to any free HTTPS static host:
- **Cloudflare Pages** / **Netlify** / **GitHub Pages** / **Firebase Hosting**

Then bookmark:
- On **your phone**: `https://your-site/drive.html`
- On **your wife's phone**: `https://your-site/index.html`

> **Phone tip:** Keep `drive.html` open on screen while mounted on your dash (Screen Wake Lock keeps the screen awake). Mobile browsers pause JS geolocation if the phone is locked or switched behind another app.

---

## 4. Map Providers in Korea

The viewer starts with **Voyager (OSM)** and **OpenStreetMap** — both work immediately in Korea with zero API keys and good street/expressway detail.

You can also switch providers live at the top of `index.html` by adding keys in `config.js` (or via the **⚙️ Setup** button in the browser):
- **Google Maps**: Paste your trial `googleApiKey`. Works globally, though Korean road/POI detail is limited.
- **Kakao Maps**: Register at [developers.kakao.com](https://developers.kakao.com), enable **Kakao Map** in Product Settings, add your deployed domain under **Platform → Web**, and copy the **JavaScript Key** into `kakaoAppKey`.
- **Naver Maps**: Register in Naver Cloud Platform (**Services → Application Services → Maps**), add your Web Service URL (`https://your-site`), and copy the **Client ID** into `naverClientId` (`ncpKeyId`).
