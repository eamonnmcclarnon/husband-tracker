/**
 * Realtime Storage Adapter (Demo / Supabase / Firebase Realtime Database)
 *
 * State shape stored per room:
 * {
 *   room_id: string,
 *   lat: number,
 *   lng: number,
 *   speed: number | null,      // m/s
 *   heading: number | null,    // degrees 0-360
 *   accuracy: number | null,   // meters
 *   status: 'driving' | 'arrived' | 'paused',
 *   note: string,
 *   battery: number | null,    // 0-100
 *   trail: Array<[number, number]>,
 *   updated_at: string         // ISO timestamp
 * }
 */

let supabaseClient = null;
let supabaseConfigKey = '';
let firebaseDb = null;
let firebaseConfigKey = '';

function sanitizeFirebaseKey(roomCode) {
  return String(roomCode || 'default').replace(/[.#$\[\]/]/g, '_');
}

async function getSupabaseClient(cfg) {
  if (!cfg.supabase?.url || !cfg.supabase?.anonKey) {
    throw new Error('Supabase URL and Anon Key are not configured yet.');
  }
  const key = `${cfg.supabase.url}|${cfg.supabase.anonKey}`;
  if (supabaseClient && supabaseConfigKey === key) {
    return supabaseClient;
  }
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  supabaseClient = createClient(cfg.supabase.url.trim(), cfg.supabase.anonKey.trim());
  supabaseConfigKey = key;
  return supabaseClient;
}

async function getFirebaseDb(cfg) {
  if (!cfg.firebase?.databaseURL || !cfg.firebase?.apiKey) {
    throw new Error('Firebase Realtime Database config (apiKey & databaseURL) is incomplete.');
  }
  const key = `${cfg.firebase.projectId}|${cfg.firebase.databaseURL}`;
  if (firebaseDb && firebaseConfigKey === key) {
    return firebaseDb;
  }
  const { initializeApp, getApps } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js');
  const { getDatabase } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-database.js');
  const appName = `tracker_${key.slice(0, 24)}`;
  const existing = getApps().find((a) => a.name === appName);
  const app = existing || initializeApp(cfg.firebase, appName);
  firebaseDb = getDatabase(app);
  firebaseConfigKey = key;
  return firebaseDb;
}

/**
 * Publish a location state update for the configured room.
 */
export async function publishLocation(cfg, state) {
  const payload = {
    room_id: cfg.roomCode,
    lat: state.lat,
    lng: state.lng,
    speed: state.speed ?? null,
    heading: state.heading ?? null,
    accuracy: state.accuracy ?? null,
    status: state.status || 'driving',
    note: state.note || '',
    battery: state.battery ?? null,
    trail: Array.isArray(state.trail) ? state.trail.slice(-180) : [],
    updated_at: state.updated_at || new Date().toISOString(),
  };

  if (cfg.backend === 'demo') {
    const lsKey = `husband_tracker_room:${cfg.roomCode}`;
    localStorage.setItem(lsKey, JSON.stringify(payload));
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(`husband-tracker:${cfg.roomCode}`);
      ch.postMessage(payload);
      ch.close();
    }
    return payload;
  }

  if (cfg.backend === 'supabase') {
    const client = await getSupabaseClient(cfg);
    const { error } = await client
      .from('tracker_rooms')
      .upsert(payload, { onConflict: 'room_id' });
    if (error) {
      throw new Error(`Supabase write failed: ${error.message}`);
    }
    return payload;
  }

  if (cfg.backend === 'firebase') {
    const db = await getFirebaseDb(cfg);
    const { ref, set } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-database.js');
    const path = `rooms/${sanitizeFirebaseKey(cfg.roomCode)}`;
    await set(ref(db, path), payload);
    return payload;
  }

  throw new Error(`Unknown backend: ${cfg.backend}`);
}

/**
 * Subscribe to live location updates for the configured room.
 * Returns an unsubscribe function.
 */
export async function subscribeLocation(cfg, onData, onStatus) {
  const notifyStatus = (type, message) => {
    if (typeof onStatus === 'function') onStatus({ type, message });
  };

  if (cfg.backend === 'demo') {
    const lsKey = `husband_tracker_room:${cfg.roomCode}`;
    const readLocal = () => {
      try {
        const raw = localStorage.getItem(lsKey);
        if (raw) onData(JSON.parse(raw));
      } catch {
        // ignore parse error
      }
    };
    readLocal();

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(`husband-tracker:${cfg.roomCode}`);
      channel.onmessage = (event) => {
        if (event.data) onData(event.data);
      };
    }

    const onStorage = (e) => {
      if (e.key === lsKey && e.newValue) {
        try {
          onData(JSON.parse(e.newValue));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    notifyStatus('connected', 'Demo mode active (local browser tabs)');

    return () => {
      window.removeEventListener('storage', onStorage);
      if (channel) channel.close();
    };
  }

  if (cfg.backend === 'supabase') {
    const client = await getSupabaseClient(cfg);

    const fetchLatest = async () => {
      const { data, error } = await client
        .from('tracker_rooms')
        .select('*')
        .eq('room_id', cfg.roomCode)
        .maybeSingle();
      if (error) {
        notifyStatus('error', `Supabase read error: ${error.message}`);
        return;
      }
      if (data) onData(data);
    };

    await fetchLatest();

    const channel = client
      .channel(`room:${cfg.roomCode}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tracker_rooms',
          filter: `room_id=eq.${cfg.roomCode}`,
        },
        (payload) => {
          if (payload.new) onData(payload.new);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          notifyStatus('connected', 'Supabase Realtime connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          notifyStatus('warn', 'Realtime reconnecting (polling fallback active)');
        }
      });

    // Fallback poll every 10s in case mobile browser pauses WebSocket
    const pollTimer = window.setInterval(fetchLatest, 10000);

    return () => {
      window.clearInterval(pollTimer);
      client.removeChannel(channel);
    };
  }

  if (cfg.backend === 'firebase') {
    const db = await getFirebaseDb(cfg);
    const { ref, onValue } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-database.js');
    const path = `rooms/${sanitizeFirebaseKey(cfg.roomCode)}`;
    const unsubscribe = onValue(
      ref(db, path),
      (snapshot) => {
        notifyStatus('connected', 'Firebase Realtime Database connected');
        const val = snapshot.val();
        if (val) onData(val);
      },
      (err) => {
        notifyStatus('error', `Firebase error: ${err.message}`);
      }
    );
    return unsubscribe;
  }

  throw new Error(`Unknown backend: ${cfg.backend}`);
}
