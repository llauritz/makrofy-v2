import { Utensils } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"

import { AiSparkle } from "@/components/AiSparkle"
import { useTrackedNutrients } from "@/components/tracked-nutrients"
import { Squircle } from "@/components/ui/squircle"
import type { Entry, EntryAiFill, EntryEdit } from "@/data/entries"
import { useI18n } from "@/lib/i18n/useI18n"
import { entryFillFrom, knownFromEntry, promptFrom } from "@/lib/macro-fill"
import { useOnline } from "@/lib/useOnline"
import { AiZone } from "./AiZone"
import { SPRING } from "./anim"
import { EntryEditor } from "./EntryEditor"
import { FadeSwap } from "./FadeSwap"
import { extrasToFill } from "./macros"
import { MacroChips } from "./MacroPills"
import { aiZoneStateOf, useAiFill } from "./useAiFill"

// The day's Entries, newest first (the parent reverses log order) with the
// deferred-deletes already hidden. Spec conventions: no times; macro chips
// only for macros actually logged; 0-kcal Entries dashed with a muted number
// (#a5988a in BOTH modes, per the record screenshots, issue #4). Tapping a row
// fade-throughs to the inline editor: the card's box makes the space, the
// content fades, the rows below are pushed in lockstep (spec § Motion). The
// card chrome lives on the FadeSwap box so the card persists across the swap;
// `layout` is position-only — size interpolation would stretch (ADR 0007).
export function EntryList({
  entries,
  editingId,
  uid = null,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onAiFill,
}: {
  entries: Entry[]
  editingId: string | null
  /** The identity behind the ✨ surfaces (Guests count); null disables them. */
  uid?: string | null
  onStartEdit: (id: string) => void
  onSaveEdit: (id: string, edit: EntryEdit) => void
  onCancelEdit: () => void
  onDelete: (entry: Entry) => void
  /** A row-level AI fill landing on a logged Entry (#53). */
  onAiFill: (id: string, fill: EntryAiFill) => void
}) {
  const { t } = useI18n()
  return (
    <div className="mx-4 mt-4 pb-3">
      <AnimatePresence mode="popLayout" initial={false}>
        {entries.length === 0 ? (
          <motion.div
            key="empty"
            layout="position"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <Squircle
              radius="2xl"
              outline="dashed"
              outlineClassName="text-[#cbbfa4] dark:text-[#4a3e2e]"
              className="px-4 py-8 text-center"
            >
              <Utensils
                aria-hidden
                className="mx-auto h-5 w-5 text-muted-foreground opacity-50"
              />
              <div className="mt-2 text-xs text-muted-foreground">
                {t.entryList.emptyTitle}
              </div>
            </Squircle>
          </motion.div>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {entries.map((entry) => {
              const editing = editingId === entry.id
              // A 0-kcal row is dashed; the editor is always a solid card. The
              // chrome flips at the swap, while the contents are mid-fade.
              const dashed = entry.kcal === 0 && !editing
              return (
                <motion.li
                  key={entry.id}
                  layout="position"
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={SPRING}
                >
                  {/* Chrome hangs on the squircle rather than on FadeSwap, so
                    the clipped box persists while its contents swap. */}
                  <Squircle
                    radius="2xl"
                    outline={dashed ? "dashed" : "solid"}
                    outlineClassName={
                      dashed ? "text-[#cbbfa4] dark:text-[#4a3e2e]" : undefined
                    }
                    className={dashed ? undefined : "bg-card"}
                  >
                    <FadeSwap swapKey={editing ? "editor" : "row"}>
                      {editing ? (
                        <EntryEditor
                          entry={entry}
                          uid={uid}
                          onSave={(edit) => onSaveEdit(entry.id, edit)}
                          onCancel={onCancelEdit}
                          onDelete={() => onDelete(entry)}
                        />
                      ) : (
                        <EntryRow
                          entry={entry}
                          uid={uid}
                          onEdit={() => onStartEdit(entry.id)}
                          onAiFill={(fill) => onAiFill(entry.id, fill)}
                        />
                      )}
                    </FadeSwap>
                  </Squircle>
                </motion.li>
              )
            })}
          </ul>
        )}
      </AnimatePresence>
    </div>
  )
}

// Chrome-less (border and background live on the squircle around the
// FadeSwap box).
// A tap anywhere on the row opens the editor; a dashed 0-kcal row also
// carries the ✨ left of its muted number (#53), whose fill answers inside
// this same card through the response zone below — the add card's grammar.
// A confident answer commits the Entry's missing fields directly (the Entry
// is already logged; the ✨ tap is the intent — ADR 0010); its note and any
// Search attribution stay up, dismissible, after the fill.
function EntryRow({
  entry,
  uid,
  onEdit,
  onAiFill,
}: {
  entry: Entry
  uid: string | null
  onEdit: () => void
  onAiFill: (fill: EntryAiFill) => void
}) {
  const { t, n } = useI18n()
  const online = useOnline()
  const extras = extrasToFill(useTrackedNutrients())
  const known = knownFromEntry(entry, extras)
  const ai = useAiFill({
    uid,
    extras,
    // The fill lands on the Entry itself: only the missing fields, with the
    // model's doubts persisting as flags on what it wrote (entryFillFrom).
    apply: (food, doubts) =>
      onAiFill(entryFillFrom(known, food, doubts, extras)),
  })
  const noKcal = entry.kcal === 0

  const startAi = () => {
    if (ai.thinking) return
    ai.start(promptFrom(entry.label, known))
  }

  return (
    // The whole row is one edit target (as the old row-button was), with the
    // ✨ and the zone's own controls opting out of the bubble — real nested
    // <button>s would be invalid HTML, so only the label block is one, and
    // its Enter-key click bubbles up here too.
    <Squircle
      radius="2xl"
      onClick={onEdit}
      className="w-full cursor-pointer px-4 py-4"
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-label={t.entryList.edit(entry.label)}
          className="min-w-0 flex-1 text-left"
        >
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-medium">
              {entry.label}
            </span>
            {/* The ✨ provenance marker behind the name (spec § AI macro-fill):
                attribution showed in the card at response time, so the Entry
                carries only this quiet mark. */}
            {entry.source === "ai" && (
              <AiSparkle
                aria-label={t.entryList.aiAssisted}
                className="h-3 w-3"
              />
            )}
          </div>
          <MacroChips nutrients={entry} />
        </button>
        {noKcal && (
          <motion.button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              startAi()
            }}
            disabled={uid === null || ai.thinking}
            whileTap={{ scale: 0.9 }}
            aria-label={t.addCard.fillWithAi}
            className={
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-opacity" +
              // The spinning star is the wait itself, so it keeps full strength
              // while the button is disabled for the round trip.
              (ai.thinking ? "" : " disabled:opacity-40") +
              // Offline the button dims in place but stays tappable — the
              // tap answers with the quiet connection note in the zone.
              (online ? "" : " opacity-40")
            }
          >
            <AiSparkle spinning={ai.thinking} className="h-[18px] w-[18px]" />
          </motion.button>
        )}
        <div
          className={
            "shrink-0 text-[15px] font-semibold tabular-nums " +
            (noKcal ? "text-[#a5988a]" : "") +
            (ai.thinking ? " animate-pulse" : "")
          }
        >
          {n(entry.kcal)}
          <span className="ml-1 text-[11px] font-normal text-muted-foreground">
            {t.units.kcal}
          </span>
        </div>
      </div>
      {/* The zone's chips and dismiss are their own targets, not edit taps. */}
      <div onClick={(e) => e.stopPropagation()}>
        <AiZone
          state={aiZoneStateOf(ai, false, { dismissibleFill: true })}
          attribution={ai.attribution}
          onAnswer={ai.answer}
          onDismiss={ai.clear}
        />
      </div>
    </Squircle>
  )
}
