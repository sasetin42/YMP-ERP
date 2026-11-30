import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, connectAuthEmulator, type Auth } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  connectFirestoreEmulator,
  type Firestore
} from "firebase/firestore";
import { getStorage, connectStorageEmulator, type FirebaseStorage } from "firebase/storage";
import { getDatabase, type Database } from "firebase/database";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";

// Local development can opt into the Firebase emulator suite. The public flag
// is set for `npm run dev:emulator`; normal development and production builds
// keep using the real project.
const useEmulator = process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATOR === 'true';

const firebaseConfig = {
  apiKey: "AIzaSyAnKJiOQP9MhVUxM5fQepPyxCe9PXsL508",
  authDomain: "ymp-erp.firebaseapp.com",
  databaseURL: "https://ymp-erp-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: useEmulator ? "demo-yamashita" : "ymp-erp",
  storageBucket: "ymp-erp.firebasestorage.app",
  messagingSenderId: "440640372399",
  appId: "1:440640372399:web:3d0be3d3b4c63913eade5a"
};

// Initialize Firebase App
const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

// App Check protects the callables once a site key is configured. Until then
// the functions run without App Check enforcement (see docs/rbac-migration.md).
if (typeof window !== 'undefined' && !useEmulator) {
  const appCheckSiteKey = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY;
  if (appCheckSiteKey) {
    try {
      initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch (error) {
      console.warn('Firebase App Check could not be initialized:', error);
    }
  }
}

// Lazy-loaded Firestore instance
let db: Firestore | undefined;

/**
 * IndexedDB-backed cache so reads survive a reload and writes queue while the
 * terminal is offline. Emulator mode and server rendering use memory: production
 * data cached by a previous session must never reach the local demo, and there
 * is no IndexedDB during SSR.
 */
function createLocalCache() {
  return useEmulator || typeof window === 'undefined'
    ? memoryLocalCache()
    : persistentLocalCache({ tabManager: persistentMultipleTabManager() });
}

function getDb(): Firestore {
  if (!db) {
    db = initializeFirestore(app, { localCache: createLocalCache() });
    // Re-applied on every new instance, e.g. after a sign-out cache purge.
    if (useEmulator && typeof window !== 'undefined') {
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
    }
  }
  return db;
}

/**
 * Drops the in-memory handle after the local cache was cleared on sign-out, so
 * the next sign-in starts a fresh persistent client instead of using the
 * terminated one.
 */
export function resetDb(): void {
  db = undefined;
}


// Get Auth instance
const auth: Auth = getAuth(app);

// Get Storage instance
const storage: FirebaseStorage = getStorage(app);

// Get Realtime Database instance
const database: Database = getDatabase(app);

if (useEmulator && typeof window !== 'undefined') {
  // Guard against React fast refresh connecting the SDK twice.
  const globalKey = '__yamashitaFirebaseEmulatorsConnected';
  const globalScope = globalThis as typeof globalThis & { [globalKey]?: boolean };

  if (!globalScope[globalKey]) {
    globalScope[globalKey] = true;
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    // Firestore connects to the emulator inside getDb(), on first use.
    console.info('[firebase] Connected to local Auth (9099) and Storage (9199) emulators.');
  }
}

export { app, auth, getDb, storage, database };
