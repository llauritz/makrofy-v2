// Seam: the Coverage control's visibility gate (issue #42) — pure clock/day
// logic, so the evening rule and the closed-day rule live in one testable
// place. The control itself renders whatever this admits.
import { describe, expect, it } from "vitest"
import {
  COVERAGE_EVENING_HOUR,
  type CoverageDayState,
  nextCoverageGateChange,
  showCoverageControl,
} from "@/screens/main/coverage"

// 2026-07-11 as "now", at a given hour.
const at = (hour: number, minute = 0) => new Date(2026, 6, 11, hour, minute)

// A Day's log, well short of the Goal unless said otherwise.
const log = (entryCount: number, over: Partial<CoverageDayState> = {}) => ({
  entryCount,
  consumedKcal: 500,
  goalKcal: 2000,
  labelled: false,
  ...over,
})

describe("showCoverageControl", () => {
  it("never shows for a Day with no Entries — nothing to label", () => {
    expect(showCoverageControl("2026-07-10", log(0), at(21))).toBe(false)
    expect(showCoverageControl("2026-07-11", log(0), at(21))).toBe(false)
  })

  it("shows on any past Day holding Entries, whatever the clock says", () => {
    expect(showCoverageControl("2026-07-10", log(1), at(8))).toBe(true)
    expect(showCoverageControl("2025-12-31", log(3), at(8))).toBe(true)
  })

  it("waits for the evening hour on a today short of the Goal", () => {
    expect(showCoverageControl("2026-07-11", log(2), at(COVERAGE_EVENING_HOUR - 1, 59))).toBe(false)
    expect(showCoverageControl("2026-07-11", log(2), at(COVERAGE_EVENING_HOUR))).toBe(true)
    expect(showCoverageControl("2026-07-11", log(2), at(23, 59))).toBe(true)
  })

  it("shows on today at any hour once more than 80% of the Goal is logged", () => {
    const today = (consumedKcal: number, goalKcal = 2000) =>
      showCoverageControl("2026-07-11", log(2, { consumedKcal, goalKcal }), at(13))
    expect(today(1600)).toBe(false)
    expect(today(1601)).toBe(true)
    expect(today(2500)).toBe(true)
    expect(today(1601, 3000)).toBe(false)
    expect(today(500, 0)).toBe(false)
  })

  it("keeps a label given early in reach when the total drops back", () => {
    expect(showCoverageControl("2026-07-11", log(2, { labelled: true }), at(13))).toBe(true)
    expect(showCoverageControl("2026-07-11", log(0, { labelled: true }), at(13))).toBe(false)
  })

  it("never shows on a future Day", () => {
    expect(showCoverageControl("2026-07-12", log(2), at(21))).toBe(false)
    expect(showCoverageControl("2026-07-12", log(2, { consumedKcal: 2500 }), at(13))).toBe(false)
  })
})

describe("nextCoverageGateChange", () => {
  it("is this evening's boundary while today waits on the clock", () => {
    expect(nextCoverageGateChange("2026-07-11", 2, at(19, 30))).toEqual(
      at(COVERAGE_EVENING_HOUR),
    )
  })

  it("is null once open, for other Days, and with nothing to label", () => {
    expect(nextCoverageGateChange("2026-07-11", 2, at(21))).toBeNull()
    expect(nextCoverageGateChange("2026-07-10", 2, at(19))).toBeNull()
    expect(nextCoverageGateChange("2026-07-12", 2, at(19))).toBeNull()
    expect(nextCoverageGateChange("2026-07-11", 0, at(19))).toBeNull()
  })
})
