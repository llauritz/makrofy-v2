// Seam: the tracked-nutrients choice (ADR 0018) — the pure rules in
// src/lib/nutrients.ts and the synced settings doc behind them.
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { addEntry, listenToDay, updateEntry, type Entry } from "@/data/entries"
import { ensureIdentity } from "@/data/identity"
import { listenToTracked, readTracked, setTracked } from "@/data/tracked"
import {
  DEFAULT_TRACKED,
  normalizeTracked,
  roundAmount,
  roundTotal,
  toggleTracked,
  type NutrientField,
} from "@/lib/nutrients"
import { macroInputsFrom, parseMacros } from "@/screens/main/fields"
import { NUTRIENTS } from "@/screens/main/macros"
import {
  clearFirestoreData,
  createEmulatorApp,
  destroyEmulatorApp,
  waitFor,
  type EmulatorApp,
} from "./emulator"

describe("the choice", () => {
  it("is protein, fat and carbs until the user chooses", () => {
    expect(normalizeTracked(undefined)).toEqual(["protein", "fat", "carbs"])
    expect(normalizeTracked([])).toEqual(DEFAULT_TRACKED)
    expect(normalizeTracked(["caffeine"])).toEqual(DEFAULT_TRACKED)
  })

  it("keeps the display order whatever order they were picked in", () => {
    expect(normalizeTracked(["salt", "fiber", "protein"])).toEqual([
      "protein",
      "fiber",
      "salt",
    ])
  })

  it("stops at four, and never drops the last one", () => {
    const four = toggleTracked(DEFAULT_TRACKED, "fiber")
    expect(four).toHaveLength(4)
    expect(toggleTracked(four, "salt")).toBe(four)
    expect(toggleTracked(["salt"], "salt")).toEqual(["salt"])
  })
})

describe("the marks", () => {
  it("give every nutrient its own letter and colour", () => {
    expect(new Set(NUTRIENTS.map((m) => m.letter)).size).toBe(NUTRIENTS.length)
    expect(new Set(NUTRIENTS.map((m) => m.mark)).size).toBe(NUTRIENTS.length)
  })
})

describe("rounding", () => {
  it("gives salt the extra decimal it needs", () => {
    expect(roundAmount(0.043, "salt")).toBe(0.04)
    expect(roundAmount(0.043, "fiber")).toBe(0)
    expect(roundTotal(5.23, "salt")).toBe(5.2)
    expect(roundTotal(5.23, "protein")).toBe(5)
  })
})

describe("the synced doc", () => {
  let ctx: EmulatorApp
  let uid: string
  let stop: (() => void) | undefined

  beforeEach(async () => {
    await clearFirestoreData()
    ctx = createEmulatorApp()
    uid = (await ensureIdentity(ctx.auth)).uid
  })

  afterEach(async () => {
    stop?.()
    stop = undefined
    await destroyEmulatorApp(ctx)
  })

  it("reads as the default, then follows a write live", async () => {
    const states: (readonly NutrientField[])[] = []
    stop = listenToTracked(ctx.db, uid, (tracked) => states.push(tracked))
    await waitFor(() => (states.length > 0 ? states : undefined))
    expect(states[0]).toEqual(DEFAULT_TRACKED)
    expect(await readTracked(ctx.db, uid)).toBeNull()

    setTracked(ctx.db, uid, ["protein", "salt"])
    await waitFor(() => states.find((s) => s.length === 2))
    expect(await readTracked(ctx.db, uid)).toEqual(["protein", "salt"])
  })

  it("an edit through the form keeps nutrients that aren't on screen", async () => {
    let entries: Entry[] = []
    stop = listenToDay(ctx.db, uid, "2026-07-11", (e) => (entries = e))
    const id = addEntry(ctx.db, uid, {
      date: "2026-07-11",
      label: "Rye bread",
      kcal: 190,
      protein: 6,
      fiber: 6.4,
      salt: 0.96,
      source: "manual",
    })
    const entry = await waitFor(() => entries.find((e) => e.id === id))
    updateEntry(ctx.db, uid, id, {
      label: entry.label,
      kcal: 200,
      ...parseMacros({ ...macroInputsFrom(entry), p: "7" }),
    })
    const edited = await waitFor(() => entries.find((e) => e.kcal === 200))
    expect(edited).toMatchObject({ protein: 7, fiber: 6.4, salt: 0.96 })
    expect(edited).not.toHaveProperty("sugar")
  })
})
