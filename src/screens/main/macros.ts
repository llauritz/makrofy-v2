// Nutrient coding. The three macros keep their fixed order P/F/C =
// blue/yellow/red (spec § Design direction); the four extras a user can track
// instead or beside them (ADR 0018) follow. The colors are Warm Market tokens
// in index.css: `mark` paints chips, dots and tinted fills; `text` is the
// text-grade variant for text on the card. `field` is the Entry key each one
// reads/writes (ADR 0003 schema). The `letter` is what renders on chips and is
// the same in every language, like P/F/C: extras take two letters, because
// fiber, sugar, saturated fat and salt would otherwise share F and S. The
// translated name is keyed by `field` in the i18n dictionary (`t.macros`, #25).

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
    letter: "Fi",
    mark: "var(--macro-fi)",
    text: "var(--macro-fi-text)",
  },
  {
    key: "su",
    field: "sugar",
    letter: "Su",
    mark: "var(--macro-su)",
    text: "var(--macro-su-text)",
  },
  {
    key: "sf",
    field: "saturatedFat",
    letter: "Sf",
    mark: "var(--macro-sf)",
    text: "var(--macro-sf-text)",
  },
  {
    key: "sa",
    field: "salt",
    letter: "Sa",
    mark: "var(--macro-sa)",
    text: "var(--macro-sa-text)",
  },
] as const

export type Macro = (typeof NUTRIENTS)[number]

/** Whether an AI fill returns this nutrient. The extras are typed by hand. */
export const isAiFilled = (macro: Macro): boolean =>
  MACROS.some((m) => m.key === macro.key)
