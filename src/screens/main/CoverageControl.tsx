import * as React from "react"
import { AnimatePresence, motion } from "motion/react"

import type { CoverageLevel } from "@/data/days"
import { isToday } from "@/lib/day"
import { useI18n } from "@/lib/i18n/useI18n"
import { FADE_IN, FADE_OUT, SPRING } from "./anim"
import {
  COVERAGE_LEVELS,
  nextCoverageGateChange,
  showCoverageControl,
} from "./coverage"
import { Squircle } from "@/components/ui/squircle"

// The Coverage control (issue #42): the Some / Most / Everything chips at the
// bottom of a Day's Entry list — today's from the evening hour or once most of
// the Goal is logged, any past Day's whenever it holds Entries (the gate lives
// in coverage.ts). Keyed off the selected Day alone, so it is
// navigator-agnostic. The stored label reads as the one outlined chip; tapping
// reports the level and the parent decides what the tap means (set, or clear on
// the already-stored label). The question mark beside the chips asks the parent
// for the sheet that explains them (CoverageSheet).
export function CoverageControl({
  day,
  entryCount,
  consumedKcal,
  goalKcal,
  level,
  onSelect,
  onExplain,
}: {
  day: string
  entryCount: number
  /** The Day's logged kcal against the Goal — a mostly full Day asks early. */
  consumedKcal: number
  goalKcal: number
  /** The Day's stored label; null while unlabelled (the trusted default). */
  level: CoverageLevel | null
  onSelect: (level: CoverageLevel) => void
  onExplain: () => void
}) {
  const { t } = useI18n()
  const visible = showCoverageControl(day, {
    entryCount,
    consumedKcal,
    goalKcal,
    labelled: level !== null,
  })

  // The one gate flip that must happen without a tap: today's control
  // appearing at the evening hour while the app sits open. A re-render at the
  // boundary is enough — the gate itself recomputes above.
  const gateMs = nextCoverageGateChange(day, entryCount)?.getTime() ?? null
  const [, rerender] = React.useReducer((n: number) => n + 1, 0)
  React.useEffect(() => {
    if (gateMs === null) return
    const timer = setTimeout(rerender, Math.max(0, gateMs - Date.now()))
    return () => clearTimeout(timer)
  }, [gateMs])

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="coverage"
          layout="position"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={SPRING}
          className="mx-4 pb-3"
        >
          {/* A quiet, centered afterthought to the list, not a card: the
              caption whispers, unselected chips are bare outlines with
              softened text, and the stored label is a plain ink outline —
              never a fill. */}
          <div className="px-1 text-center text-[11px] text-muted-foreground/70">
            {/* Fades between Days, where "Today" and "That day" trade places. */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={isToday(day) ? "today" : "past"}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: FADE_IN }}
                exit={{ opacity: 0, transition: FADE_OUT }}
              >
                {isToday(day) ? t.coverage.captionToday : t.coverage.captionPast}
              </motion.div>
            </AnimatePresence>
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5 px-1">
            {COVERAGE_LEVELS.map((chip) => (
              <Squircle
                asChild
                pill
                outline="solid"
                outlineClassName={
                  level === chip ? "text-foreground" : undefined
                }
                key={chip}
              >
                <motion.button
                  type="button"
                  aria-pressed={level === chip}
                  onClick={() => onSelect(chip)}
                  whileTap={{ scale: 0.95 }}
                  className={
                    "rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-150 " +
                    (level === chip ? "" : "text-muted-foreground")
                  }
                >
                  {t.coverage[chip]}
                </motion.button>
              </Squircle>
            ))}
            <Squircle asChild pill outline="solid">
              <motion.button
                type="button"
                aria-label={t.coverage.explain}
                aria-haspopup="dialog"
                onClick={onExplain}
                whileTap={{ scale: 0.95 }}
                className="flex size-[30px] items-center justify-center rounded-full text-xs font-medium text-muted-foreground"
              >
                ?
              </motion.button>
            </Squircle>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
