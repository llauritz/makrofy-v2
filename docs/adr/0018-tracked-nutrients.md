---
status: accepted
---

# Tracked nutrients: a synced choice over seven label nutrients

An Entry could carry protein, fat and carbs, and every screen showed all three.
Users now choose what is shown beside the calories: one to four nutrients out
of protein, fat, carbs, fiber, sugar, saturated fat and salt. That is what a
European food label prints. All are optional gram fields on the Entry
(`fiber`, `sugar`, `saturatedFat`, `salt`), extending ADR 0003.

- **It is a display choice, never a data choice.** Forms hold every nutrient
  and show the tracked ones, so an edit passes hidden values through
  untouched. Untracking and tracking again brings everything back.
- **It syncs**, in its own doc `/users/{uid}/settings/nutrients`
  (`{ tracked: [...] }`). It is not a Goal field: `setGoal` replaces the Goal
  whole, and an older cached app version would drop a field it doesn't know.
  The boot mirror carries it (ADR 0011), so a launch paints the right fields
  in its first frame. A union merge keeps the existing account's choice.
- **At most four**, because the day's totals sit beside the ring: four fit as
  two rows of two without growing the card.
- **Marks are the same in every language**, like P/F/C. The extras take two
  letters (Fi, Su, Sf, Sa): by first letter alone, fat and fiber would share F,
  and sugar, saturated fat and salt would share S.
- **The AI fill is unchanged.** It returns kcal, protein, fat and carbs, and
  the prompt and schema are untouched; the extras are typed, or come back with
  a Suggestion. Asking the model for more needs a benchmark first.
- **Statistics still split calories by protein, fat and carbs.** The extras
  are parts of those (or, for salt, carry no calories), so they have no share.
- Salt keeps two decimals where others keep one: 0.04 g is a real figure.
