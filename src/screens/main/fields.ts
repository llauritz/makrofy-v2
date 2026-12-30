import type { EntryNutrients, FlaggableField } from "@/data/entries"
import type { AiExtra, KnownNutrients } from "@/lib/macro-fill"
import type { NutrientAmounts, NutrientKey } from "@/lib/nutrients"
import { MACROS, NUTRIENTS, type Macro } from "./macros"

// Shared form plumbing for the add card and the inline editor: the nutrient
// text inputs, keyed by Macro.key, and how the raw strings become Entry
// numbers. A form always holds every nutrient, tracked or not: the screen only
// shows the tracked ones, and the rest pass through, so saving an edit never
// deletes a value the user has stopped showing.

/** The nutrient text fields, keyed by Macro.key. */
export type MacroInputs = Record<NutrientKey, string>

export const EMPTY_MACROS: MacroInputs = {
  p: "",
  f: "",
  c: "",
  fi: "",
  su: "",
  sf: "",
  sa: "",
}

/** Blank every field that isn't in `keep`. */
export function keepInputs(
  inputs: MacroInputs,
  keep: readonly Macro[]
): MacroInputs {
  const out = { ...EMPTY_MACROS }
  for (const m of keep) out[m.key] = inputs[m.key]
  return out
}

/**
 * The nutrients half of an Entry the form produces (the shared Entry shape),
 * plus the Flagged values an AI fill left unresolved at commit (ADR 0003 —
 * only the add card ever sets these; edits never touch them).
 */
export type EntryDraft = EntryNutrients & { flagged?: FlaggableField[] }

/**
 * Blank → unset (an absent macro); non-numeric or negative is ignored. A comma
 * is a decimal separator: it is what many phone keypads offer ("0,8" g salt).
 */
export function parseOptional(raw: string): number | undefined {
  const text = raw.trim().replace(",", ".")
  if (text === "") return undefined
  const n = Number(text)
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

/** Map the inputs onto their Entry fields (p→protein, fi→fiber, …). */
export function parseMacros(inputs: MacroInputs): NutrientAmounts {
  const out: NutrientAmounts = {}
  for (const m of NUTRIENTS) out[m.field] = parseOptional(inputs[m.key])
  return out
}

/**
 * The values the form actually holds, as what an editor AI fill anchors to
 * and must not overwrite (#53). kcal 0 or blank reads as unknown (the
 * dashed-row rule); a typed 0-gram macro is a logged value and stays known.
 * An extra is only known to a fill that asks for it.
 */
export function knownFromInputs(
  kcal: string,
  macros: Partial<MacroInputs>,
  extras: readonly AiExtra[] = []
): KnownNutrients {
  const known: KnownNutrients = {}
  const kcalValue = parseOptional(kcal)
  if (kcalValue !== undefined && kcalValue !== 0) known.kcal = kcalValue
  const asked = NUTRIENTS.filter(
    (m) =>
      MACROS.some((macro) => macro.key === m.key) ||
      (extras as readonly string[]).includes(m.field)
  )
  for (const m of asked) {
    const value = parseOptional(macros[m.key] ?? "")
    if (value !== undefined) known[m.field] = value
  }
  return known
}

/** Seed the inputs from an existing Entry's grams. */
export function macroInputsFrom(entry: NutrientAmounts): MacroInputs {
  const out = { ...EMPTY_MACROS }
  for (const m of NUTRIENTS) {
    const amount = entry[m.field]
    if (amount !== undefined) out[m.key] = String(amount)
  }
  return out
}
