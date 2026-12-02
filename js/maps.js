/**
 * Multi-provider Map Adapter for Korea & Global viewing:
 * - 'carto'  : Leaflet + Carto Voyager (no key needed)
 * - 'osm'    : Leaflet + OpenStreetMap (no key needed)
 * - 'kakao'  : Kakao Maps JS SDK v2 (requires kakaoAppKey)
 * - 'naver'  : Naver Maps JS SDK v3 (requires naverClientId)
 * - 'google' : Google Maps JS API (requires googleApiKey)
 */

const SEOUL_DEFAULT = { lat: 37.5665, lng: 126.978 };
const loadedScripts = new Map();

export const MAP_PROVIDERS = [
  { id: 'carto', label: 'Voyager (OSM)', requiresKey: false },
  { id: 'osm', label: 'OpenStreetMap', requiresKey: false },
  { id: 'kakao', label: 'Kakao Maps', requiresKey: true, keyField: 'kakaoAppKey' },
  { id: 'naver', label: 'Naver Maps', requiresKey: true, keyField: 'naverClientId' },
  { id: 'google', label: 'Google Maps', requiresKey: true, keyField: 'googleApiKey' },
];

export class MissingMapKeyError extends Error {
  constructor(provider, message) {
    super(message);
    this.name = 'MissingMapKeyError';
    this.provider = provider;
  }
}

function loadExternalScript(cacheKey, src) {
  if (loadedScripts.has(cacheKey)) {
    return loadedScripts.get(cacheKey);
  }
  const promise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loadedScripts.delete(cacheKey);
      reject(new Error(`Failed to load map SDK from ${src}`));
    };
    document.head.appendChild(script);
  });
  loadedScripts.set(cacheKey, promise);
  return promise;
}

function createDriverPinHtml(heading, status) {
  const isArrived = status === 'arrived';
  const rotateStyle =
    !isArrived && heading != null && !Number.isNaN(heading)
      ? `transform: rotate(${Math.round(heading)}deg);`
      : '';
  const badgeClass = isArrived ? 'driver-pin arrived' : 'driver-pin';
  return `
    <div class="${badgeClass}">
      <div class="driver-pulse"></div>
      <div class="driver-core" style="${rotateStyle}">
        ${isArrived ? '🏠' : '▲'}
      </div>
    </div>
  `;
}

function createHomePinHtml(label) {
  return `<div class="home-pin" title="${label || 'Home'}">🏠</div>`;
}

/**
 * Leaflet adapter for 'carto' and 'osm'
 */
class LeafletMapAdapter {
  constructor(container, variant, options) {
    this.container = container;
    this.variant = variant;
    this.options = options;
    this.map = null;
    this.driverMarker = null;
    this.homeMarker = null;
    this.trailLine = null;
  }

  async init(initialCenter) {
    if (!window.L) {
      throw new Error('Leaflet library failed to load.');
    }
    const center = initialCenter || SEOUL_DEFAULT;
    this.map = window.L.map(this.container, {
      zoomControl: true,
      attributionControl: true,
    }).setView([center.lat, center.lng], 14);

    if (this.variant === 'carto') {
      window.L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        maxZoom: 20,
        attribution: '&copy; OpenStreetMap &copy; CARTO',
      }).addTo(this.map);
    } else {
      window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(this.map);
    }

    this.trailLine = window.L.polyline([], {
      color: '#2563eb',
      weight: 5,
      opacity: 0.78,
    }).addTo(this.map);
  }

  setDriverPosition({ lat, lng, heading, status }) {
    if (!this.map) return;
    const icon = window.L.divIcon({
      className: 'custom-map-icon',
      html: createDriverPinHtml(heading, status),
      iconSize: [42, 42],
      iconAnchor: [21, 21],
    });
    if (!this.driverMarker) {
      this.driverMarker = window.L.marker([lat, lng], { icon, zIndexOffset: 1000 }).addTo(this.map);
    } else {
      this.driverMarker.setLatLng([lat, lng]);
      this.driverMarker.setIcon(icon);
    }
  }

  setHomePosition({ lat, lng, label }) {
    if (!this.map) return;
    const icon = window.L.divIcon({
      className: 'custom-map-icon',
      html: createHomePinHtml(label),
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });
    if (!this.homeMarker) {
      this.homeMarker = window.L.marker([lat, lng], { icon }).addTo(this.map);
    } else {
      this.homeMarker.setLatLng([lat, lng]);
    }
  }

  setTrail(points) {
    if (!this.trailLine) return;
    this.trailLine.setLatLngs(points.map(([lat, lng]) => [lat, lng]));
  }

  centerOn(lat, lng, zoom) {
    if (!this.map) return;
    if (zoom) {
      this.map.setView([lat, lng], zoom, { animate: true });
    } else {
      this.map.panTo([lat, lng], { animate: true });
    }
  }

  fitPoints(points) {
    if (!this.map || points.length === 0) return;
    if (points.length === 1) {
      this.centerOn(points[0][0], points[0][1], 15);
      return;
    }
    this.map.fitBounds(points, { padding: [48, 48], maxZoom: 16 });
  }

  destroy() {
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }
}

/**
 * Kakao Maps JS SDK v2 Adapter
 */
class KakaoMapAdapter {
  constructor(container, appKey) {
    this.container = container;
    this.appKey = appKey;
    this.map = null;
    this.driverOverlay = null;
    this.homeOverlay = null;
    this.polyline = null;
  }

  async init(initialCenter) {
    if (!this.appKey) {
      throw new MissingMapKeyError('kakao', 'Add your Kakao JavaScript Key in Settings or config.js to use Kakao Maps.');
    }
    await loadExternalScript(
      `kakao:${this.appKey}`,
      `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(this.appKey)}&autoload=false`
    );
    await new Promise((resolve, reject) => {
      if (!window.kakao?.maps?.load) {
        reject(new Error('Kakao Maps SDK did not initialize. Check your JavaScript key & allowed Web domain.'));
        return;
      }
      window.kakao.maps.load(resolve);
    });

    const center = initialCenter || SEOUL_DEFAULT;
    this.map = new window.kakao.maps.Map(this.container, {
      center: new window.kakao.maps.LatLng(center.lat, center.lng),
      level: 4,
    });
    const zoomControl = new window.kakao.maps.ZoomControl();
    this.map.addControl(zoomControl, window.kakao.maps.ControlPosition.RIGHT);

    this.polyline = new window.kakao.maps.Polyline({
      path: [],
      strokeWeight: 5,
      strokeColor: '#2563eb',
      strokeOpacity: 0.8,
      strokeStyle: 'solid',
    });
    this.polyline.setMap(this.map);
  }

  setDriverPosition({ lat, lng, heading, status }) {
    if (!this.map) return;
    const pos = new window.kakao.maps.LatLng(lat, lng);
    const content = createDriverPinHtml(heading, status);
    if (!this.driverOverlay) {
      this.driverOverlay = new window.kakao.maps.CustomOverlay({
        position: pos,
        content,
        yAnchor: 0.5,
        xAnchor: 0.5,
        zIndex: 10,
      });
      this.driverOverlay.setMap(this.map);
    } else {
      this.driverOverlay.setPosition(pos);
      this.driverOverlay.setContent(content);
    }
  }

  setHomePosition({ lat, lng, label }) {
    if (!this.map) return;
    const pos = new window.kakao.maps.LatLng(lat, lng);
    const content = createHomePinHtml(label);
    if (!this.homeOverlay) {
      this.homeOverlay = new window.kakao.maps.CustomOverlay({
        position: pos,
        content,
        yAnchor: 0.5,
        xAnchor: 0.5,
        zIndex: 5,
      });
      this.homeOverlay.setMap(this.map);
    } else {
      this.homeOverlay.setPosition(pos);
    }
  }

  setTrail(points) {
    if (!this.polyline) return;
    const path = points.map(([lat, lng]) => new window.kakao.maps.LatLng(lat, lng));
    this.polyline.setPath(path);
  }

  centerOn(lat, lng) {
    if (!this.map) return;
    this.map.panTo(new window.kakao.maps.LatLng(lat, lng));
  }

  fitPoints(points) {
    if (!this.map || points.length === 0) return;
    if (points.length === 1) {
      this.centerOn(points[0][0], points[0][1]);
      return;
    }
    const bounds = new window.kakao.maps.LatLngBounds();
    points.forEach(([lat, lng]) => bounds.extend(new window.kakao.maps.LatLng(lat, lng)));
    this.map.setBounds(bounds);
  }

  destroy() {
    if (this.driverOverlay) this.driverOverlay.setMap(null);
    if (this.homeOverlay) this.homeOverlay.setMap(null);
    if (this.polyline) this.polyline.setMap(null);
    this.container.innerHTML = '';
    this.map = null;
  }
}

/**
 * Naver Maps JS SDK v3 Adapter
 */
class NaverMapAdapter {
  constructor(container, clientId) {
    this.container = container;
    this.clientId = clientId;
    this.map = null;
    this.driverMarker = null;
    this.homeMarker = null;
    this.polyline = null;
  }

  async init(initialCenter) {
    if (!this.clientId) {
      throw new MissingMapKeyError('naver', 'Add your Naver Cloud Platform Client ID (ncpKeyId) in Settings or config.js.');
    }
    await loadExternalScript(
      `naver:${this.clientId}`,
      `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(this.clientId)}`
    );
    if (!window.naver?.maps) {
      throw new Error('Naver Maps SDK failed to initialize. Check your ncpKeyId & allowed Web URL.');
    }
    const center = initialCenter || SEOUL_DEFAULT;
    this.map = new window.naver.maps.Map(this.container, {
      center: new window.naver.maps.LatLng(center.lat, center.lng),
      zoom: 14,
      zoomControl: true,
    });
    this.polyline = new window.naver.maps.Polyline({
      map: this.map,
      path: [],
      strokeColor: '#2563eb',
      strokeWeight: 5,
      strokeOpacity: 0.8,
    });
  }

  setDriverPosition({ lat, lng, heading, status }) {
    if (!this.map) return;
    const pos = new window.naver.maps.LatLng(lat, lng);
    const icon = {
      content: createDriverPinHtml(heading, status),
      size: new window.naver.maps.Size(42, 42),
      anchor: new window.naver.maps.Point(21, 21),
    };
    if (!this.driverMarker) {
      this.driverMarker = new window.naver.maps.Marker({
        position: pos,
        map: this.map,
        icon,
        zIndex: 100,
      });
    } else {
      this.driverMarker.setPosition(pos);
      this.driverMarker.setIcon(icon);
    }
  }

  setHomePosition({ lat, lng, label }) {
    if (!this.map) return;
    const pos = new window.naver.maps.LatLng(lat, lng);
    const icon = {
      content: createHomePinHtml(label),
      size: new window.naver.maps.Size(34, 34),
      anchor: new window.naver.maps.Point(17, 17),
    };
    if (!this.homeMarker) {
      this.homeMarker = new window.naver.maps.Marker({
        position: pos,
        map: this.map,
        icon,
      });
    } else {
      this.homeMarker.setPosition(pos);
    }
  }

  setTrail(points) {
    if (!this.polyline) return;
    this.polyline.setPath(points.map(([lat, lng]) => new window.naver.maps.LatLng(lat, lng)));
  }

  centerOn(lat, lng) {
    if (!this.map) return;
    this.map.panTo(new window.naver.maps.LatLng(lat, lng));
  }

  fitPoints(points) {
    if (!this.map || points.length === 0) return;
    if (points.length === 1) {
      this.centerOn(points[0][0], points[0][1]);
      return;
    }
    const bounds = new window.naver.maps.LatLngBounds(
      new window.naver.maps.LatLng(points[0][0], points[0][1]),
      new window.naver.maps.LatLng(points[0][0], points[0][1])
    );
    points.forEach(([lat, lng]) => bounds.extend(new window.naver.maps.LatLng(lat, lng)));
    this.map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
  }

  destroy() {
    if (this.map?.destroy) this.map.destroy();
    this.container.innerHTML = '';
    this.map = null;
  }
}

/**
 * Google Maps JS API Adapter
 */
class GoogleMapAdapter {
  constructor(container, apiKey) {
    this.container = container;
    this.apiKey = apiKey;
    this.map = null;
    this.driverMarker = null;
    this.homeMarker = null;
    this.polyline = null;
  }

  async init(initialCenter) {
    if (!this.apiKey) {
      throw new MissingMapKeyError('google', 'Add your Google Maps API key in Settings or config.js to test Google Maps.');
    }
    await loadExternalScript(
      `google:${this.apiKey}`,
      `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(this.apiKey)}`
    );
    if (!window.google?.maps) {
      throw new Error('Google Maps JS API failed to initialize. Check your API key & billing/restrictions.');
    }
    const center = initialCenter || SEOUL_DEFAULT;
    this.map = new window.google.maps.Map(this.container, {
      center,
      zoom: 14,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });
    this.polyline = new window.google.maps.Polyline({
      map: this.map,
      path: [],
      strokeColor: '#2563eb',
      strokeOpacity: 0.85,
      strokeWeight: 5,
    });
  }

  setDriverPosition({ lat, lng, heading, status }) {
    if (!this.map) return;
    const position = { lat, lng };
    const isArrived = status === 'arrived';
    const icon = isArrived
      ? {
          path: window.google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: '#10b981',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        }
      : {
          path: window.google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
          scale: 6.5,
          rotation: heading != null && !Number.isNaN(heading) ? heading : 0,
          fillColor: '#2563eb',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2,
        };

    if (!this.driverMarker) {
      this.driverMarker = new window.google.maps.Marker({
        position,
        map: this.map,
        icon,
        title: 'Driver',
      });
    } else {
      this.driverMarker.setPosition(position);
      this.driverMarker.setIcon(icon);
    }
  }

  setHomePosition({ lat, lng, label }) {
    if (!this.map) return;
    const position = { lat, lng };
    if (!this.homeMarker) {
      this.homeMarker = new window.google.maps.Marker({
        position,
        map: this.map,
        label: 'H',
        title: label || 'Home',
      });
    } else {
      this.homeMarker.setPosition(position);
    }
  }

  setTrail(points) {
    if (!this.polyline) return;
    this.polyline.setPath(points.map(([lat, lng]) => ({ lat, lng })));
  }

  centerOn(lat, lng) {
    if (!this.map) return;
    this.map.panTo({ lat, lng });
  }

  fitPoints(points) {
    if (!this.map || points.length === 0) return;
    if (points.length === 1) {
      this.centerOn(points[0][0], points[0][1]);
      return;
    }
    const bounds = new window.google.maps.LatLngBounds();
    points.forEach(([lat, lng]) => bounds.extend({ lat, lng }));
    this.map.fitBounds(bounds, 48);
  }

  destroy() {
    if (this.driverMarker) this.driverMarker.setMap(null);
    if (this.homeMarker) this.homeMarker.setMap(null);
    if (this.polyline) this.polyline.setMap(null);
    this.container.innerHTML = '';
    this.map = null;
  }
}

export async function createMapAdapter(provider, container, cfg, initialCenter) {
  let adapter;
  if (provider === 'osm' || provider === 'carto') {
    adapter = new LeafletMapAdapter(container, provider);
  } else if (provider === 'kakao') {
    adapter = new KakaoMapAdapter(container, cfg.maps.kakaoAppKey);
  } else if (provider === 'naver') {
    adapter = new NaverMapAdapter(container, cfg.maps.naverClientId);
  } else if (provider === 'google') {
    adapter = new GoogleMapAdapter(container, cfg.maps.googleApiKey);
  } else {
    adapter = new LeafletMapAdapter(container, 'carto');
  }

  await adapter.init(initialCenter);
  return adapter;
}
