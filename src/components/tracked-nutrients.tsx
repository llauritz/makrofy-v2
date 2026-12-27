/* eslint-disable react-refresh/only-export-components */
import * as React from "react"

import { useTracked } from "@/data/hooks"
import { MACROS, NUTRIENTS, type Macro } from "@/screens/main/macros"

// Which nutrients every screen shows (ADR 0018). A context, because chips and
// inputs sit deep inside the log, the typeahead and the glossary. Without a
// provider (the welcome screen's example card, tests) it is the three macros.

const TrackedNutrientsContext = React.createContext<readonly Macro[]>(MACROS)

export function TrackedNutrientsProvider({
  uid,
  children,
}: {
  uid: string | null
  children: React.ReactNode
}) {
  const tracked = useTracked(uid)
  const shown = React.useMemo(
    () => NUTRIENTS.filter((m) => tracked.includes(m.field)),
    [tracked]
  )
  return (
    <TrackedNutrientsContext.Provider value={shown}>
      {children}
    </TrackedNutrientsContext.Provider>
  )
}

/** The nutrients to show, one to four, in display order. */
export const useTrackedNutrients = () =>
  React.useContext(TrackedNutrientsContext)
