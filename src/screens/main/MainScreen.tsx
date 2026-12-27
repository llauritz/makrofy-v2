import * as React from "react"
import { AnimatePresence } from "motion/react"

import { clearCoverage, setCoverage, type CoverageLevel } from "@/data/days"
import {
  addEntry,
  applyAiFill,
  deleteEntry,
  updateEntry,
  type Entry,
  type EntryAiFill,
  type EntryEdit,
  type EntrySource,
} from "@/data/entries"
import { DEFAULT_GOAL_KCAL } from "@/data/goal"
import {
  useCoverage,
  useDay,
  useDaySyncing,
  useGoal,
  useIdentity,
  useLoggedDays,
  useProductIndex,
  useSyncStatus,
} from "@/data/hooks"
import { localDay, stepDay } from "@/lib/day"
import { db } from "@/lib/firebase"
import { useDaySwipe } from "@/lib/useDaySwipe"
import {
  SettingsSheet,
  type SettingsHighlight,
} from "@/screens/settings/SettingsSheet"
import { AddCard } from "./AddCard"
import { CalendarSheet } from "./CalendarSheet"
import { CoverageControl } from "./CoverageControl"
import { CoverageSheet } from "./CoverageSheet"
import { DayStrip } from "./DayStrip"
import { DaySyncSpinner } from "./DaySyncSpinner"
import { EntryList } from "./EntryList"
import type { EntryDraft } from "./fields"
import { Header } from "./Header"
import { InstallCard } from "./InstallCard"
import { MORNING_STRIP_ENABLED } from "./morning"
import { MorningStrip } from "./MorningStrip"
import { SummaryCard } from "./SummaryCard"
import { summarize } from "./summary"
import { UndoSnackbar } from "./UndoSnackbar"

// Undo window for a deleted Entry (ADR 0004 — in-memory, deferred).
const DELETE_UNDO_MS = 6000

// The walking skeleton (#15): the shell wired to live data for the full manual
// loop — add, edit, delete+undo, Backfill and Day navigation — all offline
// capable through the Firestore cache (ADR 0001). `onOpenGlossary` and
// `onOpenStats` lift to the app-level screen switch (#40, #22); Settings and
// the summary card's stats button host the entry points.
export function MainScreen({
  onOpenGlossary,
  onOpenStats,
}: {
  onOpenGlossary: () => void
  onOpenStats: () => void
}) {
  const uid = useIdentity()
  const [selectedDay, setSelectedDay] = React.useState(() =>
    localDay(new Date())
  )
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  // The row Settings blinks as it opens: the header's sign-in invitation
  // opens it onto the sign-in row. Cleared on close, so the gear never blinks.
  const [settingsHighlight, setSettingsHighlight] =
    React.useState<SettingsHighlight>(null)
  const [calendarOpen, setCalendarOpen] = React.useState(false)
  const [coverageSheetOpen, setCoverageSheetOpen] = React.useState(false)
  // The Entry awaiting a deferred delete — hidden from the log while its undo
  // snackbar is up; the real delete fires only when the window lapses.
  const [pending, setPending] = React.useState<Entry | null>(null)
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )

  const dayEntries = useDay(uid, selectedDay)
  const coverage = useCoverage(uid, selectedDay)
  const goal = useGoal(uid)
  const loggedDays = useLoggedDays(uid)
  const productIndex = useProductIndex(uid)
  const syncStatus = useSyncStatus(uid)
  const daySyncing = useDaySyncing(uid, selectedDay)

  const clearTimer = () => {
    if (timer.current !== undefined) {
      clearTimeout(timer.current)
      timer.current = undefined
    }
  }

  React.useEffect(() => clearTimer, [])

  // A pending Entry is optimistically gone: excluded from the log and the ring
  // until undone, restored the instant it is.
  const visible = pending
    ? dayEntries.filter((e) => e.id !== pending.id)
    : dayEntries
  const goalKcal = goal?.kcal ?? DEFAULT_GOAL_KCAL
  const summary = summarize(visible, goalKcal)
  const newestFirst = React.useMemo(() => [...visible].reverse(), [visible])

  // Commit any pending delete, then move to another Day — closing the editor
  // so nothing edits across a Day switch.
  const goToDay = (day: string) => {
    clearTimer()
    if (pending && uid) deleteEntry(db, uid, pending.id)
    setPending(null)
    setEditingId(null)
    setSelectedDay(day)
  }
  // The swipe steps ±1 Day, unbounded (#34): drifting past the strip's reach
  // is fine — the selection then lives on the calendar button, not a chip.
  const swipe = useDaySwipe((delta) => goToDay(stepDay(selectedDay, delta)))

  const handleAdd = (draft: EntryDraft, source: EntrySource) => {
    if (!uid) return
    addEntry(db, uid, { date: selectedDay, source, ...draft })
  }

  const handleSave = (id: string, edit: EntryEdit) => {
    if (uid) updateEntry(db, uid, id, edit)
    setEditingId(null)
  }

  // A row-level ✨ fill: the missing fields land on the logged Entry (#53).
  const handleAiFill = (id: string, fill: EntryAiFill) => {
    if (uid) applyAiFill(db, uid, id, fill)
  }

  // A Coverage chip tap (#42): re-tapping the stored label removes it — the
  // Day returns to the trusted default (ADR 0006) — any other level replaces it.
  const handleCoverage = (level: CoverageLevel) => {
    if (!uid) return
    if (level === coverage) clearCoverage(db, uid, selectedDay)
    else setCoverage(db, uid, selectedDay, level)
  }

  const requestDelete = (entry: Entry) => {
    setEditingId(null)
    // Finalize a prior pending delete before deferring this one.
    if (pending && uid) deleteEntry(db, uid, pending.id)
    clearTimer()
    setPending(entry)
    timer.current = setTimeout(() => {
      if (uid) deleteEntry(db, uid, entry.id)
      timer.current = undefined
      setPending(null)
    }, DELETE_UNDO_MS)
  }

  const undo = () => {
    clearTimer()
    setPending(null)
  }

  const openSettings = () => setSettingsOpen(true)
  const openSignInSettings = () => {
    setSettingsHighlight("signIn")
    setSettingsOpen(true)
  }
  const setSettings = (open: boolean) => {
    setSettingsOpen(open)
    if (!open) setSettingsHighlight(null)
  }

  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col">
      <Header
        onOpenSettings={openSettings}
        onOpenSignIn={openSignInSettings}
        syncStatus={syncStatus}
      />
      <main className="flex flex-1 flex-col">
        <DayStrip
          selectedDay={selectedDay}
          loggedDays={loggedDays}
          onSelect={goToDay}
          onOpenCalendar={() => setCalendarOpen(true)}
        />
        {/* The log is the swipe surface: touch-pan-y lets the browser own
            vertical scroll while horizontal gestures reach the pointer
            handlers un-cancelled — the fix for the dead V1 swipe (#33). It
            grows to fill the column (flex-1 + an inner spacer) so the empty
            gap below the log swipes too, not just the content itself. The Day
            strip owns its own horizontal scroll, so it stays outside. */}
        <div {...swipe} className="flex flex-1 touch-pan-y flex-col">
          <AddCard onAdd={handleAdd} index={productIndex} uid={uid} />
          <EntryList
            entries={newestFirst}
            editingId={editingId}
            uid={uid}
            onStartEdit={setEditingId}
            onSaveEdit={handleSave}
            onCancelEdit={() => setEditingId(null)}
            onDelete={requestDelete}
            onAiFill={handleAiFill}
          />
          <DaySyncSpinner active={daySyncing} />
          <CoverageControl
            day={selectedDay}
            entryCount={visible.length}
            consumedKcal={summary.consumed}
            goalKcal={goalKcal}
            level={coverage}
            onSelect={handleCoverage}
            onExplain={() => setCoverageSheetOpen(true)}
          />
          <div className="flex-1" />
        </div>
        <div className="sticky bottom-(--dock-inset) px-3 pb-3">
          <AnimatePresence initial={false}>
            {pending && <UndoSnackbar key="undo" onUndo={undo} />}
          </AnimatePresence>
          <InstallCard />
          {MORNING_STRIP_ENABLED && (
            <MorningStrip uid={uid} goalKcal={goalKcal} />
          )}
          {/* Logged rows slide behind the card, never out below it: a page-
              coloured backdrop sits under the card from just below its top
              edge down to the screen's bottom edge, side gutters included
              (in an Android browser tab that runs on under the navigation
              bar, so the bar shows the page colour: --dock-inset).
              Its top fades in over 2rem, so rows passing the card's sides
              dissolve instead of meeting a hard line. It is a static layer
              (no animation, no scroll listener), so nothing can flicker. */}
          <div className="relative isolate">
            <div
              aria-hidden
              className="pointer-events-none absolute -inset-x-3 top-4 -bottom-[calc(0.75rem+var(--dock-inset))] -z-10 bg-[linear-gradient(to_bottom,transparent,var(--background)_2rem)]"
            />
            <SummaryCard
              summary={summary}
              onOpenSettings={openSettings}
              onOpenStats={onOpenStats}
            />
          </div>
        </div>
      </main>
      <CalendarSheet
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        selectedDay={selectedDay}
        loggedDays={loggedDays}
        onPick={(day) => {
          goToDay(day)
          setCalendarOpen(false)
        }}
      />
      <CoverageSheet
        open={coverageSheetOpen}
        onOpenChange={setCoverageSheetOpen}
      />
      <SettingsSheet
        open={settingsOpen}
        onOpenChange={setSettings}
        highlight={settingsHighlight}
        onOpenGlossary={() => {
          setSettings(false)
          onOpenGlossary()
        }}
      />
    </div>
  )
}
