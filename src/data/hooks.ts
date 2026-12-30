// React bindings over the data seam's read side. Components subscribe to live
// data through these hooks instead of opening Firestore listeners themselves;
// writes go through the entries/goal module functions (addEntry, updateEntry,
// deleteEntry, setGoal), which take the same db handle. Each hook owns one
// listener, torn down on unmount or when its inputs change, so day-stepping
// swaps the Day listener cleanly (ADR 0001 — the SDK cache serves the switch
// instantly and offline). Launch is seeded from the boot mirror (issue #69):
// online, Firebase Auth blocks its first event on a server round-trip and
// Firestore holds even cached snapshots until then, so the identity, Goal,
// today's Entries and Coverage label, and the logged-day dots first render
// from the mirrored copy and hand over to the
// live values the moment the SDK settles. A first-ever launch has no mirror;
// uid stays null and no listener is opened until the Guest is minted.
import * as React from "react"
import { onAuthStateChanged, onIdTokenChanged, type User } from "firebase/auth"

import { readBootMirror } from "@/data/boot-mirror"
import {
  listenToCoverage,
  listenToCoverageInRange,
  type CoverageLevel,
  type CoverageMap,
} from "@/data/days"
import {
  listenToAllEntries,
  listenToDay,
  listenToHasEntries,
  listenToDayFreshness,
  listenToSyncMetadata,
  type EntriesStatus,
  type Entry,
} from "@/data/entries"
import { listenToGoal, type Goal, type GoalStatus } from "@/data/goal"
import { listenToOverlays } from "@/data/products"
import { listenToTracked } from "@/data/tracked"
import { auth, db } from "@/lib/firebase"
import {
  normalizeTracked,
  pickNutrients,
  type NutrientField,
} from "@/lib/nutrients"
import {
  resolveSyncStatus,
  revealDelayMs,
  type SnapshotMeta,
  type SyncStatus,
} from "@/lib/sync"
import {
  buildProductIndex,
  EMPTY_INDEX,
  EMPTY_OVERLAYS,
  type HistoryEntry,
  type OverlayMap,
  type ProductIndex,
} from "@/lib/suggestions"
import { useOnline } from "@/lib/useOnline"

/**
 * The app's current Firebase uid. Before auth settles it reads the mirrored
 * uid (null only on a first-ever launch); once auth speaks, the settled state
 * wins outright — including a null, which is how a server-side deletion or the
 * sign-out gap still reach the splash.
 */
export function useIdentity(): string | null {
  const [uid, setUid] = React.useState<string | null>(
    () => auth.currentUser?.uid ?? readBootMirror()?.uid ?? null
  )
  React.useEffect(
    () => onAuthStateChanged(auth, (user) => setUid(user?.uid ?? null)),
    []
  )
  return uid
}

/** A plain summary of the current Firebase user, for the Settings sign-in row. */
export interface AuthUser {
  uid: string
  /** A Guest (anonymous) versus a linked Google account (ADR 0002). */
  isAnonymous: boolean
  displayName: string | null
  email: string | null
  /** The Google profile photo, when the account has one. */
  photoURL: string | null
}

/**
 * The current Firebase user as a summary, or null before it resolves. Uses
 * onIdTokenChanged, not onAuthStateChanged: linking Google onto a Guest keeps
 * the same uid (so onAuthStateChanged never fires) but refreshes the token, and
 * the sign-in row must flip from "Sign in" to the account the moment it does.
 */
export function useAuthUser(): AuthUser | null {
  const [user, setUser] = React.useState<AuthUser | null>(() =>
    summarizeUser(auth.currentUser)
  )
  React.useEffect(
    () => onIdTokenChanged(auth, (u) => setUser(summarizeUser(u))),
    []
  )
  return user
}

function summarizeUser(user: User | null): AuthUser | null {
  if (!user) return null
  // A Guest who links Google keeps an empty top-level profile: the name and
  // photo only land on the Google provider entry, so read them from there.
  const google = user.providerData.find((p) => p.providerId === "google.com")
  return {
    uid: user.uid,
    isAnonymous: user.isAnonymous,
    displayName: user.displayName ?? google?.displayName ?? null,
    email: user.email ?? google?.email ?? null,
    photoURL: user.photoURL ?? google?.photoURL ?? null,
  }
}

/**
 * The header sync indicator's live state (spec § PWA & offline). Snapshot
 * metadata drives silent↔pending; losing the identity's token unexpectedly
 * (onIdTokenChanged firing null after we had a user) raises attention, whose tap
 * re-auths. resolveSyncStatus (src/lib/sync.ts) holds the precedence and
 * revealDelayMs the timing: a non-synced state only surfaces once it has
 * lasted — briefly when offline or for attention, much longer while a
 * connection is up — so a launch's slow cache→server hop on a phone never
 * flashes the indicator, while a genuine offline stretch or an actual auth
 * pause still surfaces.
 */
export function useSyncStatus(uid: string | null): SyncStatus {
  const [meta, setMeta] = React.useState<SnapshotMeta>({
    hasPendingWrites: false,
    fromCache: false,
  })
  const [authExpired, setAuthExpired] = React.useState(false)
  const [display, setDisplay] = React.useState<SyncStatus>("synced")

  React.useEffect(() => {
    if (!uid) return
    return listenToSyncMetadata(db, uid, setMeta)
  }, [uid])

  React.useEffect(() => {
    let hadUser = auth.currentUser !== null
    return onIdTokenChanged(auth, (user) => {
      if (user) {
        hadUser = true
        setAuthExpired(false)
      } else if (hadUser) {
        // Attention is meant for an auth-expired write pause (spec § PWA &
        // offline). A truly silent token expiry keeps currentUser and never
        // fires here, and for a Guest it can't happen at all (anonymous
        // auto-cleanup is off, ADR 0002) — so what we can actually observe is an
        // outright loss of identity: onIdTokenChanged going null after we had a
        // user. A deliberate sign-out fires it too, but the settle rides out the
        // momentary gap before a fresh Guest is minted.
        setAuthExpired(true)
      }
    })
  }, [])

  const online = useOnline()
  const target = resolveSyncStatus(meta, { authExpired })
  const delay = revealDelayMs(target, { online })
  const immediate = delay === 0

  // Reflect an immediate target during render (React's supported adjust-state-
  // during-render pattern) so there's no flash and no cascading effect; the
  // deferred case is left to the timer below.
  if (immediate && display !== target) setDisplay(target)

  React.useEffect(() => {
    if (immediate) return
    const timer = setTimeout(() => setDisplay(target), delay)
    return () => clearTimeout(timer)
  }, [immediate, target, delay])

  return display
}

/** One Day's Entries, live and in log order (oldest first). */
export function useDay(uid: string | null, day: string): Entry[] {
  const [entries, setEntries] = React.useState<Entry[]>(() => {
    // Seed only an exact uid + Day match: a launch on a later day correctly
    // starts empty, and another profile's Entries can never leak in.
    const mirror = readBootMirror()
    return mirror && mirror.uid === uid && mirror.day === day
      ? mirror.entries
      : []
  })
  React.useEffect(() => {
    if (!uid) return
    return listenToDay(db, uid, day, setEntries)
  }, [uid, day])
  return entries
}

/**
 * Whether one Day's log may still be catching up with the server — true from
 * the moment it is shown (a mirror seed or a cached snapshot) until the server
 * confirms it, and only while the browser reports a connection: offline, the
 * cache *is* the latest there is, so there's nothing to wait for. Feeds the
 * faint spinner under the log. A snapshot for another uid/Day doesn't count,
 * so a Day switch starts out unconfirmed rather than borrowing the last Day's
 * answer.
 */
export function useDaySyncing(uid: string | null, day: string): boolean {
  const online = useOnline()
  const key = uid === null ? null : `${uid}/${day}`
  const [state, setState] = React.useState<{
    key: string
    fromCache: boolean
  } | null>(null)
  React.useEffect(() => {
    if (!uid) return
    const k = `${uid}/${day}`
    return listenToDayFreshness(db, uid, day, (fromCache) =>
      setState({ key: k, fromCache }),
    )
  }, [uid, day])
  const confirmed = state !== null && state.key === key && !state.fromCache
  return online && key !== null && !confirmed
}

/**
 * One Day's Coverage label (ADR 0006), live; null while unlabelled. Unlike
 * the sibling hooks this resets on a Day switch: a label is a claim about one
 * specific Day, and letting the previous Day's chip stay filled until the new
 * snapshot lands would mislabel the Day on screen.
 */
export function useCoverage(
  uid: string | null,
  day: string,
): CoverageLevel | null {
  // The label is stored with the Day it belongs to, and a snapshot from a
  // different Day than the one being asked about reads as null — no
  // imperative reset needed when the selection moves.
  // Today's label is mirrored (issue #69), so a launch doesn't paint the chip
  // empty and then fill it a beat later.
  const [state, setState] = React.useState<{
    day: string
    level: CoverageLevel | null
  } | null>(() => {
    const mirror = readBootMirror()
    return mirror && mirror.uid === uid && mirror.coverage !== undefined
      ? { day: mirror.day, level: mirror.coverage }
      : null
  })
  React.useEffect(() => {
    if (!uid) return
    return listenToCoverage(db, uid, day, (level) => setState({ day, level }))
  }, [uid, day])
  return state !== null && state.day === day ? state.level : null
}

/** The synced Goal; null until onboarding sets one (#17). */
export function useGoal(uid: string | null): Goal | null {
  const [goal, setGoal] = React.useState<Goal | null>(() => {
    const mirror = readBootMirror()
    return mirror && mirror.uid === uid ? mirror.goal : null
  })
  React.useEffect(() => {
    if (!uid) return
    return listenToGoal(db, uid, setGoal)
  }, [uid])
  return goal
}

/**
 * The nutrients the user tracks (ADR 0018), the default three until they
 * choose. Seeded from the mirror so a launch paints the right fields at once.
 */
export function useTracked(uid: string | null): readonly NutrientField[] {
  const [tracked, setTracked] = React.useState<readonly NutrientField[]>(() => {
    const mirror = readBootMirror()
    return normalizeTracked(mirror?.uid === uid ? mirror?.tracked : undefined)
  })
  React.useEffect(() => {
    if (!uid) return
    return listenToTracked(db, uid, setTracked)
  }, [uid])
  return tracked
}

/**
 * The Goal's load status, for the first-run gate (src/screens/onboarding
 * /gate.ts). `useGoal` collapses "haven't heard yet" and "no Goal" into null;
 * onboarding must tell them apart so a returning user never flashes the goal
 * screen while the first snapshot is in flight. "unset" is decided from the
 * local snapshot so first run works offline; a future signed-in user opening a
 * fresh device (#19) is the one case that could momentarily read "unset".
 * A mirrored launch resolves at once — this is what actually ends the splash
 * before auth settles (issue #69).
 */
export function useGoalStatus(uid: string | null): GoalStatus {
  const [status, setStatus] = React.useState<GoalStatus>(() => {
    const mirror = readBootMirror()
    if (!mirror || mirror.uid !== uid) return "loading"
    return mirror.goal ? "set" : "unset"
  })
  React.useEffect(() => {
    if (!uid) return
    return listenToGoal(db, uid, (goal) => setStatus(goal ? "set" : "unset"))
  }, [uid])
  // Before a uid resolves the gate reads "loading" regardless of this value
  // (resolveAppView short-circuits on a null uid), so a stale status here can
  // never surface as a wrong screen.
  return status
}

/**
 * Whether the profile has any Entry, for the first-run gate: "loading" until
 * the first snapshot for this uid lands. Pass null to skip the listener (the
 * gate only asks while the Goal is unset).
 */
export function useEntriesStatus(uid: string | null): EntriesStatus {
  const [state, setState] = React.useState<{
    uid: string
    has: boolean
  } | null>(null)
  React.useEffect(() => {
    if (!uid) return
    return listenToHasEntries(db, uid, (has) => setState({ uid, has }))
  }, [uid])
  if (!uid || state === null || state.uid !== uid) return "loading"
  return state.has ? "some" : "none"
}

/**
 * The set of Days that have at least one Entry — feeds the Day strip's dots.
 * Derived in memory from the full-history listener (ADR 0005), the same one
 * typeahead and stats will read.
 */
export function useLoggedDays(uid: string | null): Set<string> {
  // Seeded from the mirror (issue #69) so the strip's dots paint with the
  // first frame instead of popping in once auth settles.
  const [days, setDays] = React.useState<Set<string>>(() => {
    const mirror = readBootMirror()
    return new Set(
      mirror && mirror.uid === uid ? (mirror.loggedDays ?? []) : [],
    )
  })
  React.useEffect(() => {
    if (!uid) return
    return listenToAllEntries(db, uid, (entries) =>
      setDays(new Set(entries.map((entry) => entry.date)))
    )
  }, [uid])
  return days
}

/**
 * The full Entry history, live — the stats feed (#22). A third subscriber on
 * the same all-entries listener the typeahead index and the Day-strip dots
 * already hold; the SDK serves them from one cache, so no extra server read.
 */
export function useAllEntries(uid: string | null): Entry[] {
  const [entries, setEntries] = React.useState<Entry[]>([])
  React.useEffect(() => {
    if (!uid) return
    return listenToAllEntries(db, uid, setEntries)
  }, [uid])
  return entries
}

const EMPTY_COVERAGE: CoverageMap = new Map()

/**
 * Every Coverage label between `start` and `end` (inclusive Days), live — the
 * stats admission feed (#22, ADR 0006). Keyed like useCoverage: a snapshot
 * from a previous window reads as empty rather than gating the new window
 * with stale labels while its own snapshot is in flight.
 */
export function useCoverageRange(
  uid: string | null,
  start: string,
  end: string,
): CoverageMap {
  const [state, setState] = React.useState<{
    window: string
    labels: CoverageMap
  } | null>(null)
  React.useEffect(() => {
    if (!uid) return
    return listenToCoverageInRange(db, uid, start, end, (labels) =>
      setState({ window: `${start}..${end}`, labels }),
    )
  }, [uid, start, end])
  return state !== null && state.window === `${start}..${end}`
    ? state.labels
    : EMPTY_COVERAGE
}

/** Adapt a Firestore Entry to the nutrients-plus-log-time shape the index reads. */
function toHistoryEntry(entry: Entry): HistoryEntry {
  return {
    label: entry.label,
    kcal: entry.kcal,
    ...pickNutrients(entry),
    createdAtMs: entry.createdAt.toMillis(),
  }
}

/**
 * The Product index (ADR 0005), the source for both the typeahead and the
 * Glossary. Two live subscriptions on the same user — the full Entry history
 * and the curation overlay (issue #40, ADR 0009) — are folded together by
 * buildProductIndex: history stays derived, the overlay's stored corrections
 * apply as the final step. The SDK cache serves both listeners, so no extra
 * server read, and a deleted Entry or a merged Product simply falls out with no
 * collection to drift. The rebuild is a cheap reduction over at most a few
 * thousand Entries and only fires on a data change, never on a keystroke.
 */
export function useProductIndex(uid: string | null): ProductIndex {
  // The history is stored with the clock read the moment it arrived, so the
  // frecency `now` is captured in the listener callback — never during render
  // (an impure call there is disallowed and would also destabilize the memo).
  const [feed, setFeed] = React.useState<{
    entries: HistoryEntry[]
    nowMs: number
  }>({ entries: [], nowMs: 0 })
  const [overlays, setOverlays] = React.useState<OverlayMap>(EMPTY_OVERLAYS)
  React.useEffect(() => {
    // No reset on a null uid (matching the sibling hooks): uid only goes null
    // for the moment between sign-out and the fresh Guest, whose listeners then
    // replace both feeds wholesale.
    if (!uid) return
    return listenToAllEntries(db, uid, (es) =>
      setFeed({ entries: es.map(toHistoryEntry), nowMs: Date.now() })
    )
  }, [uid])
  React.useEffect(() => {
    if (!uid) return
    return listenToOverlays(db, uid, setOverlays)
  }, [uid])
  // Fold history + overlay into the index, rebuilding when either changes. An
  // overlay-only change reuses the last history clock — frecency is unmoved by a
  // correction, and a few minutes is nothing against the 3-week half-life.
  return React.useMemo(
    () =>
      feed.entries.length === 0
        ? EMPTY_INDEX
        : buildProductIndex(feed.entries, feed.nowMs, overlays),
    [feed, overlays]
  )
}
