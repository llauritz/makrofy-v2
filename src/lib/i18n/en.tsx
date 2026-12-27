import type { ReactNode } from "react"

import type { QuantityKind } from "@/lib/quantity"

// The display-basis word per Quantity kind (per 100 g / 100 ml / piece), shared
// by the three glossary rate helpers so a unit reads the same everywhere.
const BASIS: Record<QuantityKind, string> = {
  mass: "100 g",
  volume: "100 ml",
  count: "each",
}

// The English dictionary — the source of truth for every user-facing string
// (spec § i18n, issue #25). `es.tsx` mirrors this shape exactly; the shared
// `Dictionary` type is `typeof en`, so a missing or mistyped key in another
// language is a compile error, and adding a language is adding one module.
//
// Entries are plain strings, or functions when a string interpolates a value
// (kept as `(x) => \`…${x}…\``, never string concatenation at the call site, so
// word order is the translation's to decide). A handful return React nodes
// where a phrase wraps an emphasised or dynamic fragment mid-sentence.
//
// Units that read the same in both languages (`kcal`, `g`, `%`) still live here
// so every rendered word comes from the dictionary and the hardcoded-string
// sweep (scripts/i18n-sweep.mjs) stays clean. Brand names (Yaffle, Google,
// Safari) are proper nouns, not translated, but are routed through here for the
// same reason. AI-generated text (the model's interpretation, questions and
// hints) is data, not UI copy, and is never in the dictionary.

export const en = {
  app: {
    name: "Yaffle",
  },

  units: {
    kcal: "kcal",
    g: "g",
  },

  common: {
    undo: "Undo",
    delete: "Delete",
    cancel: "Cancel",
    save: "Save",
    close: "Close",
    back: "Back",
    soon: "Soon",
  },

  header: {
    settings: "Settings",
  },

  summary: {
    remaining: (kcal: string) => `Remaining: ${kcal}`,
    over: (kcal: string) => `Over: ${kcal}`,
    pctOfGoal: (pct: string, goal: string) => `${pct}% of ${goal} goal`,
    openSettings: "Open settings",
    statistics: "Statistics",
  },

  entryList: {
    emptyTitle: "Nothing logged yet",
    edit: (label: string) => `Edit ${label}`,
    aiAssisted: "AI-assisted",
  },

  coverage: {
    // The Coverage control's caption (issue #42): asks about the log↔intake
    // relationship, deliberately day-neutral so it reads the same on today's
    // evening control and any closed Day.
    question: "How much of what you ate made it into the log?",
    some: "Some",
    most: "Most",
    everything: "Everything",
  },

  stats: {
    title: "Statistics",
    thisWeek: "This week",
    thisWeekSub: "Daily calories · tap for the week report",
    weekReport: "Week report",
    goalLine: (goal: string) => `goal ${goal}`,
    now: "now",
    sevenDayAverage: "7-day average",
    kcalPerDay: "kcal / day",
    trackedDaysOnly: "tracked days only",
    // The stat tile's delta note; the sign rides on the number ("−18").
    vsWeekBefore: (pct: string) => `${pct}% vs week before`,
    upOnWeekBefore: (pct: string) => `up ${pct}% on the week before`,
    downOnWeekBefore: (pct: string) => `down ${pct}% on the week before`,
    inRange: "In range",
    daysUnit: "days",
    ofCount: (a: string, b: string) => `${a} of ${b}`,
    rangeBand: (lo: string, hi: string) => `${lo}–${hi} kcal (80–110% of goal)`,
    // The quiet placeholder while the band hasn't earned its place: a 7-day
    // window needs ≥5 assessable days (Coverage Everything or unlabelled).
    rangeGateNote: "shows after a week of near-daily tracking",
    rangeGateBody: (assessable: string) =>
      `Shows after a week of near-daily tracking — ${assessable} of 7 days assessable in this window.`,
    daysInRange: (a: string, b: string) => `${a} of ${b} days in range`,
    trend: "Trend",
    last30Days: "Last 30 days",
    legendDaily: "daily",
    legendAverage: "7-day average",
    macros: "Macros",
    macrosSub: "Share of calories per day",
    untrackedNote: "Untracked days are left out of averages.",
    olderWeek: "Older week",
    newerWeek: "Newer week",
    // Axis tick in thousands — "2k" / "2.5k"; the number is already localized.
    kTick: (value: string) => `${value}k`,
    // The morning glance strip (also hosts the Coverage nudge chips).
    last7Days: "Last 7 days",
    inRangeShort: (a: string, b: string) => `${a} of ${b} in range`,
    kcalAvg: "kcal avg",
    stripDeltaUp: (pct: string) => `↑ ${pct}% vs week before`,
    stripDeltaDown: (pct: string) => `↓ ${pct}% vs week before`,
    dismissStrip: "Dismiss until tomorrow",
    // The nudge caption names the Day it asks about ("Yesterday", "Tue 8 Jul").
    nudgeQuestion: (day: string) => `${day} — how much made it into the log?`,
    // Screen-reader equivalents of the charts (the a11y table views).
    chartDay: "Day",
    chartKcal: "kcal",
    chartValueGap: "untracked",
    chartValueApprox: (kcal: string) => `about ${kcal}`,
    chartValueExcluded: "excluded (Coverage: Some)",
    chartValueToday: (kcal: string) => `${kcal} so far today`,
    macroShareRow: (p: string, f: string, c: string) =>
      `protein ${p}%, fat ${f}%, carbs ${c}%`,
    dotIn: "in range",
    dotOut: "out of range",
  },

  entryEditor: {
    deleteEntry: "Delete entry",
    cancel: "Cancel",
    saveChanges: "Save changes",
  },

  undoBar: {
    entryDeleted: "Entry deleted",
  },

  addCard: {
    placeholder: "What did you eat?",
    food: "Food",
    fillWithAi: "Fill with AI",
    calories: "Calories",
    addEntry: "Add entry",
    use: (label: string) => `Use ${label}`,
    aiOffline: "AI fill needs a connection.",
    aiLimit: "Daily AI limit reached — more tomorrow.",
    aiError: "Couldn't reach the AI — try again in a moment.",
    aiNoEstimate: "Couldn't estimate that — try rewording it.",
    aiHopeless: (hint: string) => `Can't estimate this one. ${hint}`,
  },

  aiZone: {
    estimating: "Estimating…",
    bestGuess: "Best guess — tap a dashed value to adjust.",
    dismissQuestion: "Dismiss question",
    dismissHint: "Dismiss hint",
    dismissNote: "Dismiss note",
  },

  macros: {
    // The macro names, keyed by the Entry field (ADR 0003). Used to build the
    // per-input aria-labels ("Protein grams"); the P/F/C letters on chips are
    // language-neutral and stay in the macro table (screens/main/macros.ts).
    protein: "Protein",
    fat: "Fat",
    carbs: "Carbs",
    grams: (macro: string) => `${macro} grams`,
  },

  cloud: {
    syncData: "Sync data",
    loginAgain: "Log in again",
    offAria: "Sync is off. Open settings",
    offlineAria: "Offline, changes saved on this device. Open settings",
  },

  settings: {
    title: "Settings",
    foodGlossary: "Food glossary",
    exportImport: "Export / import",
    dailyGoal: "Daily goal",
    dailyGoalAria: "Daily calorie goal",
    theme: "Theme",
    themeSystem: "System",
    themeLight: "Light",
    themeDark: "Dark",
    language: "Language",
    // Language names are endonyms — each shown in its own language, the same in
    // both dictionaries by convention, so the toggle reads the same everywhere.
    languageEnglish: "English",
    languageSpanish: "Español",
    legalLinks: "Legal",
    pricing: "Pricing",
    terms: "Terms",
    privacy: "Privacy",
    refunds: "Refunds",
  },

  signIn: {
    signedInFallback: "Signed in",
    signOut: "Sign out",
    signInWithGoogle: "Sign in with Google",
    signInSubtitle: "Back up and sync across devices",
  },

  install: {
    iosTitle: "Install Yaffle",
    iosBody:
      "Add Yaffle to your home screen for a full-screen, offline-ready app.",
    iosStep1: (
      <>
        Tap <span className="font-medium text-foreground">Share</span> in the
        browser&rsquo;s toolbar. In Safari on iOS 26, open the{" "}
        <span className="font-medium text-foreground">&middot;&middot;&middot;</span>{" "}
        menu first.
      </>
    ),
    iosStep2: (
      <>
        Scroll down and choose{" "}
        <span className="font-medium text-foreground">Add to Home Screen</span>.
      </>
    ),
    iosStep3: (
      <>
        Tap <span className="font-medium text-foreground">Add</span>.
      </>
    ),
    cardTitle: "Add to home screen",
    cardBody: "Opens full screen.",
    cardInstall: "Install",
    cardShowHow: "Show how",
    cardDismiss: "Dismiss",
  },

  backup: {
    export: "Export data",
    exportHint: "Download",
    import: "Import data",
    importHint: "Restore",
    previewTitle: "Import backup",
    previewBody:
      "Restores your goal, day coverage and food glossary, and adds any entries not already in your log.",
    newEntries: (count: string) => `${count} entries to add`,
    duplicatesSkipped: (count: string) => `${count} already logged — skipped`,
    confirm: "Import",
    cancel: "Cancel",
    invalidFile: "That file isn’t a Yaffle backup.",
    importing: "Importing…",
    doneTitle: "Import complete",
    doneBody: (count: string) => `Added ${count} entries to your log.`,
    done: "Done",
  },

  onboarding: {
    headline: "Track calories the way you want",
    points: [
      {
        title: "Type what you know",
        body: "Food and amount, in any unit. No database to search or maintain.",
      },
      {
        title: "AI fills in the rest",
        body: "Ask AI to look up or estimate calories and macros.",
      },
      {
        title: "Remembers your foods",
        body: "Type a new amount and it recalculates from what you logged before.",
      },
    ],
    // The example add card: the real card, filled and read-only.
    exampleLabel: "100g aldi greek yogurt",
    exampleAria: "Example: 100 g greek yogurt, 120 kcal, filled in by Yaffle",
    getStarted: "Get started",

    back: "Back",
    goalTitle: "Daily goal",
    goalSubtitle: "You can change it later in Settings.",
    dailyGoalAria: "Daily calorie goal",
    decrease: (step: number) => `Lower the goal by ${step} kcal`,
    increase: (step: number) => `Raise the goal by ${step} kcal`,
    calculate: "Calculate my daily need",
    startTracking: "Start tracking",

    needTitle: "Your daily need",
    detailsNote: "Your details aren't saved.",
    sex: "Sex",
    female: "Female",
    male: "Male",
    otherSex: "Other",
    age: "Age",
    years: "years",
    height: "Height",
    weight: "Weight",
    cm: "cm",
    kg: "kg",
    activity: "Activity",
    activityLow: "Lightly active",
    activityModerate: "Active",
    activityHigh: "Very active",
    activityHintLow: "Desk job and little exercise.",
    activityHintModerate: "On your feet a lot, or exercise 2–3 times a week.",
    activityHintHigh: "Physical job, or exercise most days.",
    aim: "Goal",
    lose: "Lose",
    maintain: "Maintain",
    gain: "Gain",
    calculateButton: "Calculate",
    maintenance: (kcal: string) =>
      `About ${kcal} kcal a day keeps your weight steady.`,
    howFast: "How fast?",
    losePace: (kg: string) => `${kg} kg less a week`,
    gainPace: (kg: string) => `${kg} kg more a week`,
    useGoal: (kcal: string) => `Use ${kcal} kcal`,
    changeDetails: "Change details",
    estimateNote: "A rough estimate, not medical advice.",
  },

  glossary: {
    title: "Food glossary",
    search: "Search foods",
    emptyTitle: "No foods yet",
    emptyBody: "Foods you log show up here once you’ve added a few.",
    noMatchesTitle: "No matches",
    noMatchesBody: "No food matches that search.",
    mergedInto: (label: string) => `Merged into ${label}`,
    fallbackFood: "food",
    curate: (label: string) => `Curate ${label}`,
    // The Rate's display basis word: mass per 100 g, volume per 100 ml, a count
    // per single piece.
    basis: (kind: QuantityKind): string => BASIS[kind],
    rateNone: "—",
    // The Glossary row's one-line kcal string: "78 kcal each" for a piece,
    // "380 kcal / 100 g" otherwise.
    rateLine: (kcal: string, kind: QuantityKind): string =>
      kind === "count" ? `${kcal} kcal each` : `${kcal} kcal / ${BASIS[kind]}`,
    // The unit caption beside a Reading's kcal.
    kcalBasis: (kind: QuantityKind): string =>
      kind === "count" ? "kcal each" : `kcal / ${BASIS[kind]}`,
  },

  productDetail: {
    readings: "Readings",
    noCalories: "No calories yet — enter a value",
    alsoKnownAs: "Also known as",
    unmerge: (label: string) => `Unmerge ${label}`,
    mergeIn: "Merge in…",
    deleteProduct: "Delete product",
    mergePrompt: (product: ReactNode) => (
      <>
        Pick a food to merge into <b>{product}</b>. Its entries and counts join
        this one.
      </>
    ),
    unpin: "Unpin",
    pinAsRate: "Pin as rate",
    editReading: "Edit reading",
    deleteReading: "Delete reading",
    caloriesPer: (basis: string) => `Calories per ${basis}`,
    gramsPer: (macro: string, basis: string) => `${macro} grams per ${basis}`,
    saveReading: "Save reading",
  },

  // The subscription paywall prototype (#65). Allowances and prices arrive
  // formatted; "Pro" reads the same in both languages, "Unlimited" translates.
  paywall: {
    planFree: "Free",
    planPro: "Pro",
    planUnlimited: "Unlimited",
    titleExhaustedFree: "That was your last free AI fill",
    bodyExhaustedFree:
      "AI fill looks up what you ate with Google Search and fills in the numbers. Pro and Unlimited come with more fills.",
    titleExhaustedPro: "You’ve used this cycle’s fills",
    bodyExhaustedPro: (date: string) =>
      `Pro refills on ${date}. Unlimited comes with more fills.`,
    titleBrowseFree: "More AI fills",
    bodyBrowseFree: (left: string, limit: string) =>
      `AI fill looks up what you ate with Google Search and fills in the numbers. ${left} of ${limit} free fills left.`,
    titleBrowsePaid: "Your plan",
    bodyBrowsePaid: (date: string) => `Your AI fills refill on ${date}.`,
    billing: "Billing",
    billingAnnual: "Yearly",
    billingMonthly: "Monthly",
    save: (pct: string) => `Save up to ${pct}%`,
    freeLine: (limit: string) => `${limit} free AI fills`,
    paidLine: (limit: string) => `${limit} AI fills / 30 days`,
    supportsDev: "Supports development",
    bestValue: "Best value",
    currentPlan: "Your plan",
    perMonth: (price: string) => `${price}/mo`,
    billedYearly: (price: string) => `${price} billed yearly`,
    billedMonthly: "billed monthly",
    continueWith: (plan: string) => `Continue with ${plan}`,
    // A subscriber's plans sheet (Settings → Manage).
    switchTo: (plan: string) => `Switch to ${plan}`,
    chargeNow: (amount: string) =>
      `You’ll pay ${amount} now for the rest of this period.`,
    creditNow: (amount: string) =>
      `${amount} of unused time goes towards your next payments.`,
    manageBilling: "Payment and cancellation",
    checkoutStub: "Checkout isn’t set up yet.",
    // Checkout, plan change or the Paddle portal didn't open.
    billingError: "That didn’t work. Check your connection and try again.",
    footnote: "Includes tax · Cancel anytime",
    // The free counter under the add card's macros, after an AI use.
    usageMeter: (used: string, limit: string) =>
      `${used}/${limit} free AI fills used`,
    // The ✨ refusal at cycle exhaustion — the paywall's front door (#64).
    exhaustedFree: (limit: string) => `You’ve used all ${limit} free AI fills.`,
    exhaustedPro: (limit: string, date: string) =>
      `You’ve used this cycle’s ${limit} AI fills. More on ${date}.`,
    exhaustedUnlimited: (limit: string, date: string) =>
      `You’ve reached the fair-use limit of ${limit} AI fills. More on ${date}.`,
    seePlans: "See plans",
    getUnlimited: "Get Unlimited",
    // The Settings row: where the plan, the counter and the reset date live.
    aiFill: "AI fill",
    freeStatus: (left: string, limit: string) =>
      `${left} of ${limit} free fills left`,
    proStatus: (left: string, limit: string, date: string) =>
      `${left} of ${limit} fills left · refills ${date}`,
    unlimitedStatus: (used: string, date: string) =>
      `${used} fills this cycle · refills ${date}`,
    // A renewal payment failed; Paddle keeps retrying meanwhile.
    pastDueStatus: "Payment failed. Update your card in Manage.",
    // Cancelled, running to the end of the paid period.
    endingStatus: (left: string, date: string) =>
      `${left} fills left · ends ${date}`,
    upgrade: "Upgrade",
    manage: "Manage",
    // The one-time notice to existing users (no grandfathering, #59).
    noticeTitle: "AI fill has plans now",
    noticeBody: (limit: string) =>
      `Everyone gets ${limit} free AI fills. Pro and Unlimited come with more and support Yaffle’s development. Everything else in Yaffle stays free.`,
    noticeDismiss: "Got it",
  },

  // yaffleapp.com/claude: connecting Claude to the food log (ADR 0016).
  // `app` is the product asking, "Claude" or "Claude Code".
  claude: {
    consentTitle: (app: string) => `Connect ${app} to Yaffle`,
    canRead: (app: string) =>
      `${app} will be able to read what you logged: your food entries with calories and macros, your daily goal, and how completely you logged each day. It can’t add, change or delete anything.`,
    whereItGoes:
      "What it reads is sent to Anthropic, the company that makes Claude. You can disconnect at any time on yaffleapp.com/claude.",
    whichAccount: "Use the Google account you use in Yaffle.",
    otherAccount: "Other account",
    allow: "Allow access",
    cancel: "Cancel",
    manageTitle: "Yaffle and Claude",
    howTo:
      "Claude can read your food log and use it in your chats and projects. Add this address as a custom connector in Claude, then press Connect there.",
    copy: "Copy address",
    copied: "Copied",
    openClaude: "Open Claude’s connector settings",
    connections: "Connections",
    signInToSee: "Sign in to see and end your connections.",
    none: "Claude isn’t connected to this account.",
    since: (connected: string, used: string) =>
      `Connected ${connected} · last used ${used}`,
    disconnect: "Disconnect",
    noAccount: (email: string) =>
      `${email} has no Yaffle account. Sign in with it in Yaffle’s settings first, or use another account.`,
    notAvailable: "Connecting Claude isn’t available for this account.",
    signInAgain: "The sign-in has expired. Choose “Other account” and sign in again.",
    failedTitle: "That didn’t work",
    badLink:
      "The link from Claude is incomplete or out of date. Go back to Claude and press Connect again.",
    failed: "Yaffle’s server didn’t answer. Check your connection and try again.",
    tryAgain: "Try again",
  },

  day: {
    today: "Today",
    yesterday: "Yesterday",
    tomorrow: "Tomorrow",
  },

  calendar: {
    openCalendar: "Open calendar",
    openCalendarOn: (date: string) => `Open calendar, ${date}`,
    previousMonth: "Previous month",
    nextMonth: "Next month",
  },
}

export type Dictionary = typeof en
