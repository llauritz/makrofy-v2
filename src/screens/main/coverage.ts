import type { CoverageLevel } from "@/data/days"
import { localDay } from "@/lib/day"

// The Coverage control's visibility gate (issue #42): pure clock/day logic,
// kept out of the component so the rules for today are testable and tuned
// in one place. Coverage itself (CONTEXT.md) is the days sidecar's business
// (src/data/days.ts); this only decides when the chips are offered.

/** Today's control appears in the evening — from this device-local hour. */
export const COVERAGE_EVENING_HOUR = 20

/** …or earlier, once the Day's kcal pass this share of the Goal. */
export const COVERAGE_GOAL_SHARE = 0.8

/** The chip order, least to most covered. */
export const COVERAGE_LEVELS: readonly CoverageLevel[] = [
  "some",
  "most",
  "everything",
]

/** What the gate reads of the Day's log. */
export interface CoverageDayState {
  entryCount: number
  consumedKcal: number
  goalKcal: number
  /** Whether the Day already carries a Coverage label. */
  labelled: boolean
}

/**
 * Whether the Coverage chips belong under a Day's Entry list: any past Day
 * holding Entries (the closed-day control), or today once the day is winding
 * down — the evening hour has struck, or most of the Goal is already logged.
 * A label given early keeps today's chips up even if the total drops back (a
 * delete, a raised Goal), so it stays visible and removable. Never for an
 * empty Day — it contributes nothing to stats regardless of its label
 * (ADR 0006) — and never for a future one.
 */
export function showCoverageControl(
  day: string,
  { entryCount, consumedKcal, goalKcal, labelled }: CoverageDayState,
  now: Date = new Date(),
): boolean {
  if (entryCount === 0) return false
  const today = localDay(now)
  if (day !== today) return day < today
  return (
    now.getHours() >= COVERAGE_EVENING_HOUR ||
    labelled ||
    (goalKcal > 0 && consumedKcal > goalKcal * COVERAGE_GOAL_SHARE)
  )
}

/**
 * When the clock will next open the gate — this evening's boundary, while it
 * is still ahead for today — or null when no flip is pending. The control
 * schedules one re-render off this, so the chips appear at the hour without a
 * tap. (The Goal share needs no timer: it only moves with the log or the Goal,
 * which re-render anyway. Neither does midnight: the evening hour already
 * opened the gate, and past midnight the Day is past and stays open.)
 */
export function nextCoverageGateChange(
  day: string,
  entryCount: number,
  now: Date = new Date(),
): Date | null {
  if (entryCount === 0 || day !== localDay(now)) return null
  if (now.getHours() >= COVERAGE_EVENING_HOUR) return null
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    COVERAGE_EVENING_HOUR,
  )
}
