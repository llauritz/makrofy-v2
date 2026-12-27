import {
  BottomSheet,
  BottomSheetClose,
  BottomSheetContent,
  BottomSheetTitle,
} from "@/components/ui/bottom-sheet"
import { useI18n } from "@/lib/i18n/useI18n"
import { COVERAGE_LEVELS } from "./coverage"

// What the Coverage chips do, one line per level: the popup behind the
// question mark beside them. The lines state the admission rules in
// lib/stats.ts (countsInAverages, isAssessable), so change them together.
//
// MainScreen hosts it rather than CoverageControl: React bubbles a portal's
// pointer events to its parent component, so from inside the swipe surface a
// sideways drag on the sheet would step the Day behind it.
export function CoverageSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent>
        <div className="flex items-center justify-between">
          <BottomSheetTitle className="text-lg font-semibold">
            {t.coverage.sheetTitle}
          </BottomSheetTitle>
          <BottomSheetClose />
        </div>
        <p className="mt-1 text-[13px] text-muted-foreground">
          {t.coverage.sheetIntro}
        </p>
        <dl className="mt-4 flex flex-col gap-3">
          {COVERAGE_LEVELS.map((level) => (
            <div key={level}>
              <dt className="text-sm font-semibold">{t.coverage[level]}</dt>
              <dd className="text-[13px] text-muted-foreground">
                {t.coverage.effect[level]}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-[13px] text-muted-foreground">
          {t.coverage.sheetDefault}
        </p>
      </BottomSheetContent>
    </BottomSheet>
  )
}
