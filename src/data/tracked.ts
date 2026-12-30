import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore"

import { normalizeTracked, type NutrientField } from "@/lib/nutrients"

// Which nutrients the user tracks: /users/{uid}/settings/nutrients (ADR 0018).
// Synced like the Goal, so a phone and a laptop show the same fields. Its own
// doc rather than a Goal field, because setGoal replaces the Goal whole and an
// older cached app version would drop a field it doesn't know.

/** Save the choice. Queued, not awaited (see addEntry). */
export function setTracked(
  db: Firestore,
  uid: string,
  tracked: readonly NutrientField[]
): void {
  setDoc(trackedDoc(db, uid), { tracked: [...tracked] }).catch((err) => {
    console.error("Tracked nutrients write failed", err)
  })
}

/** One-shot read for the export; null when the user never chose. */
export async function readTracked(
  db: Firestore,
  uid: string
): Promise<readonly NutrientField[] | null> {
  const snap = await getDoc(trackedDoc(db, uid))
  return snap.exists() ? normalizeTracked(snap.data().tracked) : null
}

/** Observe the choice; the default until the user makes one. */
export function listenToTracked(
  db: Firestore,
  uid: string,
  onChange: (tracked: readonly NutrientField[]) => void
): Unsubscribe {
  return onSnapshot(trackedDoc(db, uid), (snap) =>
    onChange(normalizeTracked(snap.data()?.tracked))
  )
}

function trackedDoc(db: Firestore, uid: string) {
  return doc(db, "users", uid, "settings", "nutrients")
}
