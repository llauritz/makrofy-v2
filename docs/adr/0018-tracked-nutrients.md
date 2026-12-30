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
  two rows of two without growing the card. The input fields fit four on one
  line on most phones and wrap to two rows below that.
- **Marks are one letter, the same in every language**, like P/F/C. Fat and
  fiber share F; sugar, saturated fat and salt share S. The color tells them
  apart, and the fields and chips carry the full name for screen readers. Two
  letters (Fi, Su) were tried and read like the periodic table.
- **The AI fill returns what is tracked.** Tracked extras are added to the
  prompt and the schema; without any, the request is exactly the P/F/C one. An
  extra the model leaves out stays blank instead of failing the fill. This sits
  behind `FILL_EXTRAS` (`src/lib/macro-fill.ts`) until it has been compared
  with today's fill (`scripts/ai-bench/extras.mjs`); until then the extras are
  typed, or come back with a Suggestion.
- **Statistics still split calories by protein, fat and carbs.** The extras
  are parts of those (or, for salt, carry no calories), so they have no share.
- Salt keeps two decimals where others keep one: 0.04 g is a real figure.
