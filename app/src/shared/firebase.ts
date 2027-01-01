// Public Firebase web config, identical to the live app. Not a secret:
// access is enforced by Firestore rules and Firebase Auth.
import { initializeApp } from 'firebase/app'
import { getAuth, browserLocalPersistence, setPersistence } from 'firebase/auth'
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore'

export const FIREBASE_CONFIG = {
  "apiKey": "AIzaSyBo9hOf8OXb7bPUhtCu3jnxo8Wz2KlLbwA",
  "authDomain": "family-shopping-list-78e01.firebaseapp.com",
  "projectId": "family-shopping-list-78e01",
  "storageBucket": "family-shopping-list-78e01.firebasestorage.app",
  "messagingSenderId": "1015582762020",
  "appId": "1:1015582762020:web:590a63936a2301434ba4b1"
} as const

// Login/reset Worker (free Cloudflare). Kept here, not in the lazily
// loaded management screen, so sign-in never waits for that chunk.
export const WORKER_URL = 'https://shopping-reset-link.ehud-pinhas2.workers.dev'

const app = initializeApp(FIREBASE_CONFIG)
export const auth = getAuth(app)
// Keep the user signed in on this device, like the live app.
void setPersistence(auth, browserLocalPersistence).catch(() => {})
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})
