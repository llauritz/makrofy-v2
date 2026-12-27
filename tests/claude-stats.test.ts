// Seam: the sums the Claude connection reports (functions/src/claude/stats.ts)
// against the app's own (src/lib/stats.ts). The functions package can't import
// the app's module, so both run over the same log here and must agree.
import { describe, expect, it } from "vitest"

import {
  dayTotals,
  firstOpenDay,
  roundDay,
  summarise,
  type Coverage,
  type LogEntry,
} from "../functions/src/claude/stats"
import { averageKcal, inRangeWeek, rangeBounds, statDays } from "@/lib/stats"

const TODAY = "2026-12-14"
const GOAL = { kcal: 2000 }

const entry = (date: string, kcal: number, protein?: number): LogEntry => ({
  date,
  label: "food",
  kcal,
  ...(protein !== undefined && { protein }),
})

// A week with every kind of Day in it: in range, over, under, a gap, partly
// logged, mostly logged, and today.
const LOG = [
  entry("2026-12-08", 1200, 40.4),
  entry("2026-12-08", 800),
  entry("2026-12-09", 2600, 90),
  entry("2026-12-10", 400, 10),
  entry("2026-12-12", 1500, 70),
  entry("2026-12-13", 1650.5, 80),
  entry("2026-12-14", 300, 5),
]
const COVERAGE = new Map<string, Coverage>([
  ["2026-12-10", "some"],
  ["2026-12-12", "most"],
  ["2026-12-13", "everything"],
])

describe("the Claude connection's sums", () => {
  const days = dayTotals(LOG, COVERAGE, TODAY)
  const summary = summarise(days, GOAL)
  const app = statDays(LOG, COVERAGE, "2026-12-08", TODAY, TODAY)

  it("agree with the app's statistics", () => {
    expect(summary.average_kcal).toBe(averageKcal(app))
    const week = inRangeWeek(app, GOAL.kcal)
    expect(summary.days_in_goal_range).toBe(week.inRange)
    expect(summary.days_judged_against_goal).toBe(week.assessable)
    const { lo, hi } = rangeBounds(GOAL.kcal)
    expect(summary.goal_range_kcal).toEqual({ from: lo, to: hi })
  })

  it("count what is there and leave the gap out", () => {
    expect(days.map((d) => d.date)).not.toContain("2026-12-11")
    expect(summary.days_logged).toBe(6)
    // Not the partly logged Day, and not today.
    expect(summary.days_in_averages).toBe(4)
    expect(summary.average_protein_g).toBe(70.1)
  })

  it("sum fibre and salt only where an entry says", () => {
    const log = [
      { ...entry("2026-12-08", 500), fiber: 6.4, salt: 0.04 },
      { ...entry("2026-12-08", 500), salt: 0.96 },
      { ...entry("2026-12-09", 500), fiber: 0 },
      entry("2026-12-10", 500),
    ]
    const totals = dayTotals(log, new Map(), TODAY).map(roundDay)
    expect(totals[0]).toMatchObject({ fiber_g: 6.4, salt_g: 1 })
    expect(totals[2]).not.toHaveProperty("fiber_g")
    expect(summarise(totals, null).other_nutrients).toEqual({
      fiber_g: { average: 3.2, days: 2 },
      salt_g: { average: 1, days: 1 },
    })
  })

  it("say nothing rather than zero for an empty range", () => {
    expect(summarise([], null)).toMatchObject({
      average_kcal: null,
      average_protein_g: null,
      goal_range_kcal: null,
    })
  })
})

describe("firstOpenDay", () => {
  // 21:30 on the 13th in Buenos Aires.
  const now = new Date("2026-12-14T00:30:00Z")

  it("is the date in the user's time zone", () => {
    expect(firstOpenDay(now, "America/Argentina/Buenos_Aires")).toBe("2026-12-13")
    expect(firstOpenDay(now, "Europe/Berlin")).toBe("2026-12-14")
  })

  it("without one, is the earliest date still running anywhere", () => {
    expect(firstOpenDay(now)).toBe("2026-12-13")
    expect(firstOpenDay(new Date("2026-12-14T11:59:00Z"))).toBe("2026-12-13")
    expect(firstOpenDay(new Date("2026-12-14T12:00:00Z"))).toBe("2026-12-14")
  })
})
