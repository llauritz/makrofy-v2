import * as React from "react"

import { Check, Plus } from "lucide-react"
import { motion } from "motion/react"

import { useTrackedNutrients } from "@/components/tracked-nutrients"
import { useI18n } from "@/lib/i18n/useI18n"
import type { NutrientAmounts } from "@/lib/nutrients"
import type { Macro } from "./macros"
import { MacroLetter } from "./MacroLetter"
import { Squircle } from "@/components/ui/squircle"

// Every P/F/C pill in the app lives here, so the pill design changes in one
// place and no screen can keep an old copy (the inline editor and the
// glossary's reading editor kept the dot + grey letter after #93). Both kinds
// carry the colored Nunito Black letter (MacroLetter) on a translucent wash of
// the macro's color token:
//   - MacroChips: the read-only gram chips under a food's label (entry rows,
//     suggestions, glossary rates). Only tracked nutrients that were actually
//     logged get a chip.
//   - MacroInputPill: the gram inputs of the add card, the inline entry
//     editor and the glossary's reading editor.
//   - NutrientToggle: the on/off pills in Settings that choose what's tracked.
// Screens pass a macro and values; they never set the pill's colors, tint or
// letter themselves. tests/macro-pills.test.ts fails on a hand-built copy.

/** A translucent wash of a macro's color, for the pill's background. A
 * theme can strengthen one macro's wash with `--macro-<key>-wash` (index.css):
 * light mode's pale fat yellow needs more of it to read as strong as the
 * blue and red. */
function tint(macro: Macro, percent: number) {
  return `color-mix(in oklab, ${macro.mark} calc(${percent}% * var(--macro-${macro.key}-wash, 1)), transparent)`
}

const CHIP_TINT = 13
const INPUT_TINT = 11

type ChipSize = "sm" | "md"

// `md` is the entry-row size; `sm` the denser Suggestion and glossary rows.
const CHIP_SIZE: Record<
  ChipSize,
  { row: string; chip: string; letter: string }
> = {
  md: { row: "mt-1.5", chip: "px-2 py-0.5 text-[11px]", letter: "text-[14px]" },
  sm: { row: "mt-1", chip: "px-1.5 py-0.5 text-[10px]", letter: "text-[13px]" },
}

export function MacroChips({
  nutrients,
  size = "md",
}: {
  nutrients: NutrientAmounts
  size?: ChipSize
}) {
  const { t, n } = useI18n()
  const tracked = useTrackedNutrients()
  const chips = tracked.filter((m) => (nutrients[m.field] ?? 0) > 0)
  if (chips.length === 0) return null
  const s = CHIP_SIZE[size]
  return (
    <div className={`flex flex-wrap gap-x-1.5 gap-y-1 ${s.row}`}>
      {chips.map((m) => (
        <Squircle asChild pill key={m.key}>
          <span
            className={`flex items-baseline gap-1 rounded-full font-medium tabular-nums ${s.chip}`}
            style={{ backgroundColor: tint(m, CHIP_TINT) }}
          >
            <MacroLetter macro={m} withGrams className={s.letter} />
            {n(nutrients[m.field] ?? 0)}
            {t.units.g}
          </span>
        </Squircle>
      ))}
    </div>
  )
}

/**
 * The font size at which `value` fits its pill (a size container): 14px, or
 * less for a figure wider than the room beside the letter. Digits are 0.665em
 * wide here and a separator 0.42em, a touch over their real width.
 */
function fitted(value: string) {
  const separators = value.match(/[.,]/g)?.length ?? 0
  const ems = (value.length - separators) * 0.665 + separators * 0.42
  return ems === 0
    ? undefined
    : `min(0.875rem, calc((100cqi - 0.9375rem) / ${ems.toFixed(2)}))`
}

type InputSize = "sm" | "md"

// `md` is the add card and the inline entry editor; `sm` the glossary's
// denser reading editor.
const INPUT_SIZE: Record<InputSize, { pill: string; letter: string }> = {
  md: { pill: "px-3 py-2.5", letter: "text-[15px]" },
  sm: { pill: "px-2.5 py-1.5", letter: "text-[14px]" },
}

/**
 * The input pills' layout, one pill per tracked nutrient, on one line. Four
 * share it wherever each keeps room for a figure like 12.5 (the add card on
 * every phone from 360 px up); a narrower spot, such as the glossary's editor,
 * gets two lines of two. The switch is a container query, so it is right in the
 * first frame and follows a rotation.
 */
export function MacroInputRow({
  children,
}: {
  children: (macro: Macro) => React.ReactNode
}) {
  const tracked = useTrackedNutrients()
  return (
    <div className="@container/pills min-w-0 flex-1">
      <div
        className={
          tracked.length > 3
            ? "grid grid-cols-2 gap-2 @min-[248px]/pills:grid-cols-4 @min-[248px]/pills:gap-1.5"
            : "flex items-center gap-2"
        }
      >
        {tracked.map(children)}
      </div>
    </div>
  )
}

export function MacroInputPill({
  macro,
  size = "md",
  className = "",
  ...input
}: {
  macro: Macro
  size?: InputSize
  /** State classes on the pill itself: the AI flag outline, a fill's pulse. */
  className?: string
  value: string
  onChange: React.ChangeEventHandler<HTMLInputElement>
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>
  onFocus?: React.FocusEventHandler<HTMLInputElement>
  "aria-label": string
}) {
  const { t } = useI18n()
  const s = INPUT_SIZE[size]
  // Four on a line drop the unit and some padding, and a long figure shrinks
  // to fit rather than losing its last digits.
  const four = useTrackedNutrients().length > 3
  return (
    <Squircle asChild pill>
      <label
        className={`flex min-w-0 flex-1 items-center gap-1.5 rounded-full ${s.pill} ${four ? "@container/pill @min-[248px]/pills:gap-1 @min-[248px]/pills:px-[7px]" : ""} ${className}`}
        style={{ backgroundColor: tint(macro, INPUT_TINT) }}
      >
        <MacroLetter macro={macro} className={s.letter} />
        <input
          {...input}
          placeholder="0"
          inputMode="decimal"
          className="w-full min-w-0 bg-transparent text-right text-sm tabular-nums outline-none placeholder:text-[#a5988a]"
          style={four ? { fontSize: fitted(input.value) } : undefined}
        />
        <span
          className={`text-xs text-[#a5988a] ${four ? "@min-[248px]/pills:hidden" : ""}`}
        >
          {t.units.g}
        </span>
      </label>
    </Squircle>
  )
}

/**
 * One nutrient in the Settings choice: its letter, its name, and a plus that
 * turns into a tick when it is tracked. `disabled` marks a tap that can't
 * change anything (a fifth nutrient, or the last one left).
 */
export function NutrientToggle({
  macro,
  on,
  disabled,
  onToggle,
}: {
  macro: Macro
  on: boolean
  disabled: boolean
  onToggle: () => void
}) {
  const { t } = useI18n()
  const icon = "col-start-1 row-start-1 h-3.5 w-3.5 transition-opacity"
  return (
    <Squircle asChild pill>
      <motion.button
        type="button"
        aria-pressed={on}
        disabled={disabled}
        onClick={onToggle}
        whileTap={{ scale: 0.95 }}
        className={`flex items-center gap-1.5 rounded-full py-2 pr-2.5 pl-3 text-[13px] font-medium transition-[background-color,color,opacity] duration-200 ${
          on ? "text-foreground" : "text-muted-foreground"
        } ${disabled && !on ? "opacity-45" : ""}`}
        style={{
          backgroundColor: on ? tint(macro, CHIP_TINT) : "var(--input)",
        }}
      >
        <MacroLetter macro={macro} className="text-[15px]" aria-hidden />
        {t.macros[macro.field]}
        <span className="grid" aria-hidden>
          <Check
            strokeWidth={2.5}
            className={`${icon} ${on ? "" : "opacity-0"}`}
          />
          <Plus
            strokeWidth={2.5}
            className={`${icon} ${on ? "opacity-0" : ""}`}
          />
        </span>
      </motion.button>
    </Squircle>
  )
}
