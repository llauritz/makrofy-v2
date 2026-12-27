import { initializeApp } from "firebase/app"
import { connectAuthEmulator, getAuth } from "firebase/auth"
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore"

import { firebaseConfig } from "@/lib/firebase-config"

export const app = initializeApp(firebaseConfig)

// The Firestore SDK *is* the store (ADR 0001): its persistent cache provides
// offline use, queued writes, and LWW reconciliation. The multi-tab manager
// matters because an installed PWA can legitimately open several windows.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
})

export const auth = getAuth(app)

// Local dev never touches real data (spec § Deploy & environments).
if (import.meta.env.DEV) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true })
  connectFirestoreEmulator(db, "127.0.0.1", 8080)
}
