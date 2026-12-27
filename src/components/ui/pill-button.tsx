import { motion } from "motion/react"
import * as React from "react"

import { Spinner } from "@/components/ui/spinner"
import { Squircle } from "@/components/ui/squircle"
import { cn } from "@/lib/utils"

// The full-width pills of the pages that ask one thing: the first run and the
// Claude connection page.

type PillButtonProps = {
  onClick: () => void
  /** Swaps the label for a spinner, keeping the button's size. */
  busy?: boolean
  children: React.ReactNode
}

export function PrimaryButton({
  onClick,
  busy = false,
  children,
}: PillButtonProps) {
  return (
    <Squircle asChild pill>
      <motion.button
        type="button"
        onClick={onClick}
        disabled={busy}
        aria-busy={busy}
        whileTap={busy ? undefined : { scale: 0.98 }}
        className="w-full rounded-full bg-primary py-3.5 text-[15px] font-semibold text-primary-foreground"
      >
        <Label busy={busy}>{children}</Label>
      </motion.button>
    </Squircle>
  )
}

// The secondary action under PrimaryButton: the same pill and type, drawn
// as an outline (the squircle strokes its own path) instead of filled. Its
// 1px border box takes 1px off each side of the padding, so the two match.
export function OutlineButton({
  onClick,
  busy = false,
  children,
}: PillButtonProps) {
  return (
    <Squircle asChild pill outline="solid">
      <motion.button
        type="button"
        onClick={onClick}
        disabled={busy}
        aria-busy={busy}
        whileTap={busy ? undefined : { scale: 0.98 }}
        className="w-full rounded-full py-[13px] text-[15px] font-semibold transition-colors hover:bg-muted disabled:hover:bg-transparent"
      >
        <Label busy={busy}>{children}</Label>
      </motion.button>
    </Squircle>
  )
}

// The label and the spinner share one cell and cross-fade, as on the
// paywall's button, so nothing jumps.
function Label({
  busy,
  children,
}: {
  busy: boolean
  children: React.ReactNode
}) {
  return (
    <span className="grid place-items-center">
      <span
        className={cn(
          "col-start-1 row-start-1 transition-opacity duration-200",
          busy && "opacity-0"
        )}
      >
        {children}
      </span>
      <Spinner
        className={cn(
          "col-start-1 row-start-1 opacity-0 transition-opacity duration-200",
          busy && "opacity-90"
        )}
      />
    </span>
  )
}
