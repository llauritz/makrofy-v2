import * as React from "react"
import { Check, Trash2, X } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"

import { useTrackedNutrients } from "@/components/tracked-nutrients"
import type { Entry, EntryEdit } from "@/data/entries"
import { useI18n } from "@/lib/i18n/useI18n"
import {
  fillableFrom,
  fillValuesFrom,
  flaggedFieldsFrom,
  formFlagsFrom,
  promptFrom,
} from "@/lib/macro-fill"
import { useOnline } from "@/lib/useOnline"
import { AiZone, type AiZoneState } from "./AiZone"
import {
  knownFromInputs,
  macroInputsFrom,
  parseMacros,
  parseOptional,
} from "./fields"
import { extrasToFill, NUTRIENTS } from "./macros"
import { MacroInputPill, MacroInputRow } from "./MacroPills"
import {
  aiZoneStateOf,
  FLAGGED_OUTLINE,
  useAiFill,
  useFormFlags,
} from "./useAiFill"
import { AiSparkle } from "@/components/AiSparkle"
import { Squircle } from "@/components/ui/squircle"

// The inline editor an Entry row fade-throughs to on tap. Chrome-less: the
// border and background live on EntryList's FadeSwap box, which makes the
// space while row and editor contents fade (spec § Motion). Same field
// grammar as the add card — including its ✨ in the label input (#53) — plus
// Delete / Cancel / Save. An editor fill completes only what was blank at the
// ✨ tap: the typed values anchor the prompt and are never overwritten, and
// the model's doubt lands only on fields it actually filled. The dashed
// outlines seed from the Entry's persisted flags, giving a committed
// best-guess its review surface; Save persists the flags still standing.
// Delete routes through the parent's deferred-delete + undo (ADR 0004); it
// never writes here.
export function EntryEditor({
  entry,
  uid = null,
  onSave,
  onCancel,
  onDelete,
}: {
  entry: Entry
  /** The identity behind the ✨ (Guests count); null disables only the AI. */
  uid?: string | null
  onSave: (edit: EntryEdit) => void
  onCancel: () => void
  onDelete: () => void
}) {
  const { t } = useI18n()
  const tracked = useTrackedNutrients()
  const [label, setLabel] = React.useState(entry.label)
  const [kcal, setKcal] = React.useState(String(entry.kcal))
  const [macros, setMacros] = React.useState(() => macroInputsFrom(entry))
  // Whether this session's values carry an applied ✨ fill — Save then
  // restamps the provenance (the add card's rule: committed AI values carry
  // ✨; rewriting the label makes it the user's own food again).
  const [aiFilled, setAiFilled] = React.useState(false)
  const { flags, setFlags, acceptFlag } = useFormFlags(
    formFlagsFrom(entry.flagged)
  )
  const extras = extrasToFill(tracked)
  const ai = useAiFill({
    uid,
    extras,
    // Complete only what was blank at the ✨ tap; typed values are the
    // anchor, never the target. New doubt joins the seeded flags, but only
    // where the fill actually wrote.
    apply: (food, newFlags) => {
      const fillable = fillableFrom(
        knownFromInputs(kcal, macros, extras),
        extras
      )
      const values = fillValuesFrom(food)
      if (fillable.has("kcal")) setKcal(values.kcal)
      setMacros((prev) => {
        const next = { ...prev }
        for (const m of NUTRIENTS) {
          if (fillable.has(m.key)) next[m.key] = values[m.key] ?? prev[m.key]
        }
        return next
      })
      setFlags((prev) => {
        const next = new Set(prev)
        for (const flag of newFlags) if (fillable.has(flag)) next.add(flag)
        return next
      })
      setAiFilled(true)
    },
  })
  const online = useOnline()

  const canSave = label.trim() !== ""
  // What a fill could still write — also which fields pulse while thinking.
  const fillable = fillableFrom(knownFromInputs(kcal, macros, extras), extras)

  const save = () => {
    if (!canSave) return
    onSave({
      label: label.trim(),
      kcal: parseOptional(kcal) ?? 0,
      ...parseMacros(macros),
      // The editor reconciles flags (#53, amending ADR 0003): survivors of
      // tap-to-accept persist, an emptied set clears the Entry's field.
      flagged: flaggedFieldsFrom(flags),
      ...(aiFilled ? { source: "ai" as const } : {}),
    })
  }

  // A rewritten label invalidates the AI's reading of it — and the pending
  // ✨ restamp — but not the flags: they belong to the values, which an edit
  // to the label doesn't change.
  const onLabelChange = (value: string) => {
    setLabel(value)
    setAiFilled(false)
    if (ai.phase.kind !== "idle" || ai.interpretation || ai.attribution) {
      ai.clear()
    }
  }

  // Nothing blank means nothing to fill: the ✨ hides rather than spend a
  // round trip writing nothing. Blanking a field is the re-estimate gesture.
  // Only fields on screen count, or the ✨ would offer to fill nothing visible.
  const canFill =
    fillable.has("kcal") || tracked.some((m) => fillable.has(m.key))
  // The editor usually opens on a complete Entry, so a dimmed ✨ there would
  // just be a dead control. It shows only while a tap can fill something (or
  // while it spins); blanking a field brings it back. Offline still shows it.
  const showAi = ai.thinking || (uid !== null && canFill && label.trim() !== "")

  const startAi = () => {
    const description = label.trim()
    if (uid === null || ai.thinking || !canFill || description === "") return
    ai.start(promptFrom(description, knownFromInputs(kcal, macros, extras)))
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      save()
    } else if (e.key === "Escape") {
      e.preventDefault()
      onCancel()
    }
  }

  // Seeded flags with nothing else to show still get the flag-help line, so
  // a dashed outline opened weeks after its commit explains itself.
  // A flag on a nutrient that isn't on screen stays on the Entry, unexplained.
  const zoneState: AiZoneState = (() => {
    const anyFlagged =
      flags.has("kcal") || tracked.some((m) => flags.has(m.key))
    const state = aiZoneStateOf(ai, anyFlagged)
    return state.kind === "empty" && anyFlagged
      ? { kind: "filled", interpretation: "", anyFlagged: true }
      : state
  })()

  return (
    <div className="p-3">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Squircle asChild pill>
            <input
              value={label}
              onChange={(e) => onLabelChange(e.target.value)}
              onKeyDown={onKeyDown}
              aria-label={t.addCard.food}
              className="w-full rounded-full bg-input py-3 pr-10 pl-4 text-sm outline-none placeholder:text-[#a5988a]"
            />
          </Squircle>
          <div className="absolute inset-y-0 right-1.5 flex items-center">
            <AnimatePresence initial={false}>
              {showAi && (
                <motion.button
                  key="ai"
                  type="button"
                  onClick={startAi}
                  disabled={ai.thinking}
                  initial={{ opacity: 0, scale: 0.6 }}
                  // Offline the button dims in place but stays tappable — the
                  // tap answers with the quiet connection note in the zone. (The
                  // dim lives here: motion's inline opacity would beat a class.)
                  animate={{
                    opacity: online || ai.thinking ? 1 : 0.4,
                    scale: 1,
                  }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                  whileTap={{ scale: 0.9 }}
                  aria-label={t.addCard.fillWithAi}
                  className="flex h-7 w-7 items-center justify-center rounded-full"
                >
                  <AiSparkle
                    spinning={ai.thinking}
                    className="h-[18px] w-[18px]"
                  />
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>
        <Squircle asChild pill>
          <input
            value={kcal}
            onChange={(e) => setKcal(e.target.value)}
            onKeyDown={onKeyDown}
            onFocus={acceptFlag("kcal")}
            placeholder={t.units.kcal}
            inputMode="decimal"
            aria-label={t.addCard.calories}
            className={
              "w-16 rounded-full bg-input px-3 py-3 text-center text-sm tabular-nums placeholder:text-[#a5988a] " +
              // outline-none (focus reset) and the dashed flag outline are
              // mutually exclusive — both set outline-style.
              (flags.has("kcal") ? FLAGGED_OUTLINE : "outline-none") +
              (ai.thinking && fillable.has("kcal") ? " animate-pulse" : "")
            }
          />
        </Squircle>
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <MacroInputRow>
          {(m) => (
            <MacroInputPill
              key={m.key}
              macro={m}
              className={
                (flags.has(m.key) ? FLAGGED_OUTLINE : "") +
                (ai.thinking && fillable.has(m.key) ? " animate-pulse" : "")
              }
              value={macros[m.key]}
              onChange={(e) =>
                setMacros((prev) => ({ ...prev, [m.key]: e.target.value }))
              }
              onKeyDown={onKeyDown}
              onFocus={acceptFlag(m.key)}
              aria-label={t.macros.grams(t.macros[m.field])}
            />
          )}
        </MacroInputRow>
      </div>
      <AiZone
        state={zoneState}
        attribution={ai.attribution}
        onAnswer={ai.answer}
        onDismiss={ai.clear}
      />
      <div className="mt-2.5 flex items-center justify-between">
        <motion.button
          type="button"
          onClick={onDelete}
          whileTap={{ scale: 0.9 }}
          aria-label={t.entryEditor.deleteEntry}
          className="flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-destructive"
        >
          <Trash2 className="h-4 w-4" />
          {t.common.delete}
        </motion.button>
        <div className="flex items-center gap-2">
          <motion.button
            type="button"
            onClick={onCancel}
            whileTap={{ scale: 0.9 }}
            aria-label={t.entryEditor.cancel}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-input text-muted-foreground"
          >
            <X className="h-4 w-4" />
          </motion.button>
          <Squircle asChild pill>
            <motion.button
              type="button"
              onClick={save}
              disabled={!canSave}
              whileTap={{ scale: 0.9 }}
              aria-label={t.entryEditor.saveChanges}
              className="flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity disabled:opacity-40"
            >
              <Check className="h-4 w-4" strokeWidth={2.5} />
              {t.common.save}
            </motion.button>
          </Squircle>
        </div>
      </div>
    </div>
  )
}
