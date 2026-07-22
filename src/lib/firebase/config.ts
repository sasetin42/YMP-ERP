
import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager, 
  type Firestore 
} from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { getDatabase, type Database } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyAnKJiOQP9MhVUxM5fQepPyxCe9PXsL508",
  authDomain: "ymp-erp.firebaseapp.com",
  databaseURL: "https://ymp-erp-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "ymp-erp",
  storageBucket: "ymp-erp.firebasestorage.app",
  messagingSenderId: "440640372399",
  appId: "1:440640372399:web:3d0be3d3b4c63913eade5a"
};

// Initialize Firebase App
const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Lazy-loaded Firestore instance
let db: Firestore;

/**
 * Gets the Firestore instance, initializing it if necessary with persistent cache.
 * @returns The Firestore database instance.
 */
function getDb(): Firestore {
  if (!db) {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      })
    });
    console.log("Firebase offline persistence enabled via persistentLocalCache.");
  }
  return db;
}


// Get Auth instance
const auth: Auth = getAuth(app);

// Get Storage instance
const storage: FirebaseStorage = getStorage(app);

// Get Realtime Database instance
const database: Database = getDatabase(app);


export { app, auth, getDb, storage, database };
