import {
  FieldPath,
  type Firestore,
  type Timestamp,
} from "firebase-admin/firestore"

// What Claude may read of a food log, and the sums over it. The rules for
// which Days count are the app's own (src/lib/stats.ts): a Day without Entries
// is a gap and never a zero, today never counts until it is over, a Day marked
// "some" is left out of averages, and one marked "most" isn't judged against
// the goal. The functions package can't import from the app, so they are
// restated here; tests/claude-stats.test.ts runs both over the same log.

export type Coverage = "some" | "most" | "everything"

export interface LogEntry {
  date: string
  label: string
  kcal: number
  protein?: number
  fat?: number
  carbs?: number
  mealType?: string
  source?: string
  createdAt?: Timestamp
}

export interface Goal {
  kcal: number
  protein?: number
  fat?: number
  carbs?: number
}

export interface DayTotal {
  date: string
  kcal: number
  protein_g: number
  fat_g: number
  carbs_g: number
  entries: number
  /** How much of the Day the user says they logged; null = not said. */
  coverage: Coverage | null
  /** False while the Day may still be going on. */
  complete: boolean
}

export interface Summary {
  days_logged: number
  days_in_averages: number
  average_kcal: number | null
  average_protein_g: number | null
  average_fat_g: number | null
  average_carbs_g: number | null
  /** 80–110% of the calorie goal, the band the app itself uses. */
  goal_range_kcal: { from: number; to: number } | null
  days_judged_against_goal: number
  days_in_goal_range: number
}

/** Every Entry between two Days, oldest first. */
export async function readEntries(
  db: Firestore,
  uid: string,
  start: string,
  end: string
): Promise<LogEntry[]> {
  const snap = await db
    .collection(`users/${uid}/entries`)
    .where("date", ">=", start)
    .where("date", "<=", end)
    .orderBy("date")
    .get()
  const at = (e: LogEntry) => e.createdAt?.toMillis?.() ?? 0
  return snap.docs
    .map((d) => d.data() as LogEntry)
    .sort((a, b) => a.date.localeCompare(b.date) || at(a) - at(b))
}

export async function readGoal(
  db: Firestore,
  uid: string
): Promise<Goal | null> {
  const snap = await db.doc(`users/${uid}/settings/goal`).get()
  return snap.exists ? (snap.data() as Goal) : null
}

export async function readCoverage(
  db: Firestore,
  uid: string,
  start: string,
  end: string
): Promise<Map<string, Coverage>> {
  const snap = await db
    .collection(`users/${uid}/days`)
    .where(FieldPath.documentId(), ">=", start)
    .where(FieldPath.documentId(), "<=", end)
    .get()
  return new Map(snap.docs.map((d) => [d.id, d.data().coverage as Coverage]))
}

const round1 = (n: number) => Math.round(n * 10) / 10

/** Totals for each Day that has Entries, oldest first. */
export function dayTotals(
  entries: readonly LogEntry[],
  coverage: ReadonlyMap<string, Coverage>,
  today: string
): DayTotal[] {
  const days = new Map<string, DayTotal>()
  for (const e of entries) {
    let day = days.get(e.date)
    if (!day) {
      day = {
        date: e.date,
        kcal: 0,
        protein_g: 0,
        fat_g: 0,
        carbs_g: 0,
        entries: 0,
        coverage: coverage.get(e.date) ?? null,
        complete: e.date < today,
      }
      days.set(e.date, day)
    }
    day.kcal += e.kcal
    day.protein_g += e.protein ?? 0
    day.fat_g += e.fat ?? 0
    day.carbs_g += e.carbs ?? 0
    day.entries += 1
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/** Tidy sums for the reply; the averages work on the exact ones. */
export function roundDay(day: DayTotal): DayTotal {
  return {
    ...day,
    kcal: round1(day.kcal),
    protein_g: round1(day.protein_g),
    fat_g: round1(day.fat_g),
    carbs_g: round1(day.carbs_g),
  }
}

export function summarise(
  days: readonly DayTotal[],
  goal: Goal | null
): Summary {
  const counted = days.filter((d) => d.complete && d.coverage !== "some")
  const judged = goal ? counted.filter((d) => d.coverage !== "most") : []
  const range = goal
    ? { from: Math.round(goal.kcal * 0.8), to: Math.round(goal.kcal * 1.1) }
    : null
  const mean = (pick: (d: DayTotal) => number) =>
    counted.length === 0
      ? null
      : counted.reduce((sum, d) => sum + pick(d), 0) / counted.length
  const grams = (value: number | null) =>
    value === null ? null : round1(value)
  const kcal = mean((d) => d.kcal)
  return {
    days_logged: days.length,
    days_in_averages: counted.length,
    average_kcal: kcal === null ? null : Math.round(kcal),
    average_protein_g: grams(mean((d) => d.protein_g)),
    average_fat_g: grams(mean((d) => d.fat_g)),
    average_carbs_g: grams(mean((d) => d.carbs_g)),
    goal_range_kcal: range,
    days_judged_against_goal: judged.length,
    days_in_goal_range: judged.filter(
      (d) => range && d.kcal >= range.from && d.kcal <= range.to
    ).length,
  }
}

/**
 * The first Day that isn't over yet. A Day in Yaffle is the phone's own
 * calendar date, which the server doesn't know: with a time zone it is that
 * zone's date; without one, the earliest date still running anywhere on Earth
 * (UTC−12), so an unfinished Day is never taken for a finished one.
 */
export function firstOpenDay(now: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone ?? "Etc/GMT+12",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}
