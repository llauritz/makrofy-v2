import { useTrackedNutrients } from "@/components/tracked-nutrients"
import { useIdentity } from "@/data/hooks"
import { setTracked } from "@/data/tracked"
import { db } from "@/lib/firebase"
import { useI18n } from "@/lib/i18n/useI18n"
import { FILL_EXTRAS } from "@/lib/macro-fill"
import { canToggle, MAX_TRACKED, toggleTracked } from "@/lib/nutrients"
import { NUTRIENTS } from "@/screens/main/macros"
import { NutrientToggle } from "@/screens/main/MacroPills"

// Which nutrients the app shows beside the calories, one to four (ADR 0018).
// A tap saves at once and every screen follows. Turning one off only hides it:
// logged values stay on their Entries and return with the nutrient.
export function TrackedNutrientsSetting() {
  const { t, n } = useI18n()
  const uid = useIdentity()
  const tracked = useTrackedNutrients().map((m) => m.field)
  return (
    <div
      role="group"
      aria-labelledby="settings-nutrients"
      className="flex flex-col gap-2"
    >
      <div className="flex items-baseline justify-between text-xs font-medium text-muted-foreground">
        <span id="settings-nutrients" className="tracking-wide uppercase">
          {t.settings.nutrients}
        </span>
        <span className="tabular-nums">
          {t.settings.nutrientsCount(n(tracked.length), n(MAX_TRACKED))}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {NUTRIENTS.map((m) => (
          <NutrientToggle
            key={m.key}
            macro={m}
            on={tracked.includes(m.field)}
            disabled={!uid || !canToggle(tracked, m.field)}
            onToggle={() =>
              uid && setTracked(db, uid, toggleTracked(tracked, m.field))
            }
          />
        ))}
      </div>
      {!FILL_EXTRAS && (
        <p className="text-xs text-muted-foreground">
          {t.settings.nutrientsNote}
        </p>
      )}
    </div>
  )
}
