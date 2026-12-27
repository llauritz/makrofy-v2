// authDomain is the serving domain, not a fixed one, so the sign-in redirect
// iframe stays same-origin under third-party-storage blocking (#10 Option 1,
// docs/research/firebase-backend-validation.md § 5). The app lives on
// yaffleapp.com (ADR 0015); preview channels and local dev keep
// goyaffle.web.app, whose /__/auth/handler is authorized too.
const authDomain =
  globalThis.location?.hostname === "yaffleapp.com"
    ? "yaffleapp.com"
    : "goyaffle.web.app"

// Public by design — this ships in the bundle (provisioned in #12).
export const firebaseConfig = {
  apiKey: "AIzaSyCwPvXKwYBTQGX4rXOEPLfLjP276WAzn8Y",
  authDomain,
  projectId: "goyaffle",
  storageBucket: "goyaffle.firebasestorage.app",
  messagingSenderId: "133375256638",
  appId: "1:133375256638:web:3bbb7bd45b92770d1c496f",
  measurementId: "G-G4KQGQR98X",
}
