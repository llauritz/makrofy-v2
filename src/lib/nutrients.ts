// The nutrients an Entry can carry beside its calories, and the user's choice
// of which ones the app shows (ADR 0018). The list is what a European food
// label prints: protein, fat and carbs, two of their parts (fiber and sugar
// are carbohydrates, saturated fat is a fat), and salt, a mineral. All are
// grams. Pure and Firestore-free; how each one looks (letter, colour) lives in
// screens/main/macros.ts and its name in the dictionary (`t.macros`).

/** Every nutrient field, in the one order the app shows them in. */
export const NUTRIENT_FIELDS = [
  "protein",
  "fat",
  "carbs",
  "fiber",
  "sugar",
  "saturatedFat",
  "salt",
] as const

export type NutrientField = (typeof NUTRIENT_FIELDS)[number]

/** The short key forms and flags use for each nutrient (screens/main/macros.ts). */
export type NutrientKey = "p" | "f" | "c" | "fi" | "su" | "sf" | "sa"

/** Grams per nutrient; an absent field was never logged (it is not zero). */
export type NutrientAmounts = Partial<Record<NutrientField, number>>

/** Apply `fn` to every amount present; absent ones stay absent. */
export function mapNutrients(
  source: NutrientAmounts,
  fn: (amount: number, field: NutrientField) => number
): NutrientAmounts {
  const out: NutrientAmounts = {}
  for (const field of NUTRIENT_FIELDS) {
    const amount = source[field]
    if (amount !== undefined) out[field] = fn(amount, field)
  }
  return out
}

/** Only the nutrient fields of `source`, undefined ones dropped. */
export const pickNutrients = (source: NutrientAmounts): NutrientAmounts =>
  mapNutrients(source, (amount) => amount)

const round = (n: number, decimals: number) =>
  Math.round(n * 10 ** decimals) / 10 ** decimals

/**
 * A calculated amount (a scaled Suggestion, a per-100 g rate) as shown and
 * stored: one decimal, or two for salt, where 0.04 g is a real figure.
 */
export const roundAmount = (amount: number, field: NutrientField): number =>
  round(amount, field === "salt" ? 2 : 1)

/** A whole Day's total: whole grams, or one decimal for salt (a day is ~5 g). */
export const roundTotal = (amount: number, field: NutrientField): number =>
  round(amount, field === "salt" ? 1 : 0)

/** How many nutrients can be tracked at once. */
export const MAX_TRACKED = 4

/** What the app tracks until the user chooses: the three macros. */
export const DEFAULT_TRACKED: readonly NutrientField[] = [
  "protein",
  "fat",
  "carbs",
]

/**
 * A stored choice made safe to render: known fields only, in display order, at
 * most MAX_TRACKED. Anything that leaves nothing (no choice yet, a malformed
 * doc) is the default.
 */
export function normalizeTracked(raw: unknown): readonly NutrientField[] {
  if (!Array.isArray(raw)) return DEFAULT_TRACKED
  const tracked = NUTRIENT_FIELDS.filter((field) => raw.includes(field))
  return tracked.length === 0 ? DEFAULT_TRACKED : tracked.slice(0, MAX_TRACKED)
}

/** Whether tapping `field` in Settings may change the choice (1 to 4 stay on). */
export function canToggle(
  tracked: readonly NutrientField[],
  field: NutrientField
): boolean {
  return tracked.includes(field)
    ? tracked.length > 1
    : tracked.length < MAX_TRACKED
}

/** The choice after a tap on `field`; unchanged when the tap isn't allowed. */
export function toggleTracked(
  tracked: readonly NutrientField[],
  field: NutrientField
): readonly NutrientField[] {
  if (!canToggle(tracked, field)) return tracked
  return normalizeTracked(
    tracked.includes(field)
      ? tracked.filter((f) => f !== field)
      : [...tracked, field]
  )
}
