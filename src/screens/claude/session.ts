import { initializeApp } from "firebase/app"
import {
  browserPopupRedirectResolver,
  browserSessionPersistence,
  connectAuthEmulator,
  getAdditionalUserInfo,
  getRedirectResult,
  GoogleAuthProvider,
  initializeAuth,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth"

import { firebaseConfig } from "@/lib/firebase-config"

// The Claude page's own Google sign-in (ADR 0016). It runs in a second,
// separately named Firebase app that keeps its session in this tab only: the
// page shares its address with Yaffle, and signing in through the app's own
// session would swap out a Guest and leave their log behind.

const auth = initializeAuth(initializeApp(firebaseConfig, "claude"), {
  persistence: browserSessionPersistence,
  popupRedirectResolver: browserPopupRedirectResolver,
})
if (import.meta.env.DEV) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true })
}

export type Session =
  | { kind: "signedOut" }
  | { kind: "signedIn"; user: User }
  /** A Google account that has never been used in Yaffle. */
  | { kind: "noAccount"; email: string }

let resuming: Promise<Session> | null = null

/** Finish a sign-in that has just come back from Google, or find none. */
export function resumeSession(): Promise<Session> {
  // Google's answer can be read only once, so every caller shares one reading.
  return (resuming ??= readSession())
}

async function readSession(): Promise<Session> {
  const result = await getRedirectResult(auth)
  if (result && getAdditionalUserInfo(result)?.isNewUser) {
    // Firebase has just created an empty account for it. Remove that again,
    // so a later sign-in from the app starts as if this never happened.
    const email = result.user.email ?? ""
    await result.user.delete()
    return { kind: "noAccount", email }
  }
  await auth.authStateReady()
  return auth.currentUser
    ? { kind: "signedIn", user: auth.currentUser }
    : { kind: "signedOut" }
}

/** Leaves for Google; the page picks up in resumeSession when it is back. */
export async function signIn(): Promise<void> {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: "select_account" })
  await signInWithRedirect(auth, provider)
}

export async function endSession(): Promise<void> {
  await signOut(auth)
}
