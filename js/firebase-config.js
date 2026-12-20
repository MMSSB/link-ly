/**
 * Linky Firebase Configuration (SDK v13.5.1) — Open Public Firestore (Zero Sign-In)
 * Connected to project: link-ly-320d7
 *
 * No Firebase Authentication required — connects directly to Cloud Firestore
 * so anyone can read, post, edit, upvote, comment, and flag immediately.
 */

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyA7xLGcthUvIQA6KgHRztBzs46wqgBFMjU',
  authDomain: 'link-ly-320d7.firebaseapp.com',
  projectId: 'link-ly-320d7',
  storageBucket: 'link-ly-320d7.firebasestorage.app',
  messagingSenderId: '165603585796',
  appId: '1:165603585796:web:c3458f5f7d20aa2d4dea51',
  measurementId: 'G-570FKW5N72',
};

const SDK_BASE = 'https://www.gstatic.com/firebasejs/13.5.1';
const CLIENT_ID_KEY = 'linky_client_id_v1';

function getOrCreateClientId() {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return `guest_${Date.now().toString(36)}`;
  }
}

export function isFirebaseConfigured() {
  return Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
}

export async function initFirebase() {
  if (!isFirebaseConfigured()) {
    return { enabled: false, mode: 'local', reason: 'Missing Firebase configuration.' };
  }

  if (location.protocol === 'file:') {
    return {
      enabled: false,
      mode: 'local',
      reason: 'Opened via file:// — run a local server (e.g. "npx serve public" or Live Server) for Firestore to connect.',
    };
  }

  try {
    const [appMod, fsMod] = await Promise.all([
      import(`${SDK_BASE}/firebase-app.js`),
      import(`${SDK_BASE}/firebase-firestore.js`),
    ]);

    const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);

    // Safe optional Analytics
    try {
      const analyticsMod = await import(`${SDK_BASE}/firebase-analytics.js`);
      if (await analyticsMod.isSupported()) {
        analyticsMod.getAnalytics(app);
      }
    } catch (_) {}

    const db = fsMod.getFirestore(app);
    const uid = getOrCreateClientId();

    return {
      enabled: true,
      mode: 'firebase',
      app,
      db,
      uid,
      fs: fsMod,
      reason: '',
    };
  } catch (err) {
    console.warn('[Linky] Firestore init failed, falling back to Local Mode:', err);
    return {
      enabled: false,
      mode: 'local',
      reason: `Firestore init failed: ${err?.code || err?.message || 'Check network/console'}`,
    };
  }
}
