import { AI_EXTRAS, FILL_EXTRAS, type AiExtra } from "@/lib/macro-fill"

// Nutrient coding. The three macros keep their fixed order P/F/C =
// blue/yellow/red (spec § Design direction); the four extras a user can track
// instead or beside them (ADR 0018) follow. The colors are Warm Market tokens
// in index.css: `mark` paints chips, dots and tinted fills; `text` is the
// text-grade variant for text on the card. `field` is the Entry key each one
// reads/writes (ADR 0003 schema). The `letter` is what renders on chips and is
// the same in every language. It is always the first letter, so fat and fiber
// share F, and sugar, saturated fat and salt share S: the color tells them
// apart (owner's call, Dec 2026: two letters read like the periodic table).
// The translated name is keyed by `field` in the i18n dictionary (`t.macros`,
// #25).

/** The three macros: what an AI fill returns and what the stats split. */
export const MACROS = [
  {
    key: "p",
    field: "protein",
    letter: "P",
    mark: "var(--macro-p)",
    text: "var(--macro-p-text)",
  },
  {
    key: "f",
    field: "fat",
    letter: "F",
    mark: "var(--macro-f)",
    text: "var(--macro-f-text)",
  },
  {
    key: "c",
    field: "carbs",
    letter: "C",
    mark: "var(--macro-c)",
    text: "var(--macro-c-text)",
  },
] as const

/** Every nutrient that can be tracked, in display order. */
export const NUTRIENTS = [
  ...MACROS,
  {
    key: "fi",
    field: "fiber",
    letter: "F",
    mark: "var(--macro-fi)",
    text: "var(--macro-fi-text)",
  },
  {
    key: "su",
    field: "sugar",
    letter: "S",
    mark: "var(--macro-su)",
    text: "var(--macro-su-text)",
  },
  {
    key: "sf",
    field: "saturatedFat",
    letter: "S",
    mark: "var(--macro-sf)",
    text: "var(--macro-sf-text)",
  },
  {
    key: "sa",
    field: "salt",
    letter: "S",
    mark: "var(--macro-sa)",
    text: "var(--macro-sa-text)",
  },
] as const

export type Macro = (typeof NUTRIENTS)[number]

/** The extras a fill should return for what the user tracks (ADR 0018). */
export const extrasToFill = (tracked: readonly Macro[]): AiExtra[] =>
  FILL_EXTRAS
    ? (tracked
        .map((m) => m.field)
        .filter((field) => field in AI_EXTRAS) as AiExtra[])
    : []

/** Whether an AI fill returns this nutrient; otherwise it is typed by hand. */
export const isAiFilled = (macro: Macro): boolean =>
  FILL_EXTRAS || MACROS.some((m) => m.key === macro.key)
