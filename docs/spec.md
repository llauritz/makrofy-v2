# Yaffle V2 — build spec

The consolidated output of the [V2 wayfinder map](https://github.com/llauritz/makrofy-v2/issues/1) (all decisions 2026-07-10). Every section gists a locked decision and links where the full rationale lives — the ADRs in `docs/adr/`, the research notes in `docs/research/`, and the closed decision tickets. Domain vocabulary is normative in [CONTEXT.md](../CONTEXT.md) (Entry, Day, Goal, Guest, Suggestion, Frecency, AI fill, Flagged value, Source, Meal type, Backfill, Union merge).

**The prime directive: the app is easy.** Mobile-first, no onboarding ceremony, nothing interrupts logging food.

## Product

A one-person calorie/macro tracker. Screens:

- **Main**: header (Fraunces wordmark, cloud sync button, settings) · Day strip · add card · entry list · floating summary card (ink progress ring, Remaining, macro pills, stats button).
- **Statistics dashboard** (from the stats button) with a **week report subpage**; a **morning glance strip** appears on the main screen once per morning.
- **Food glossary** (from Settings): the browsable, alphabetical Product index and the home of all curation — correct/pin/delete Readings, merge/delete Products (#40).
- **Onboarding**: a welcome screen, then a goal screen (prefilled, with an optional daily-need calculator).
- **Settings**: goal, theme, language, sign-in, food glossary, install app, export/import.

## Stack

Vite SPA + PWA — React 19, TypeScript, Tailwind 4 (scaffold in place; no Next.js). Firebase: Firestore, Auth, Hosting, AI Logic (Gemini). Keep the build **Capacitor-wrappable** — no server-side rendering, standard web APIs — so the V3 Health Connect effort ([#8](https://github.com/llauritz/makrofy-v2/issues/8), `docs/research/health-connect-go-no-go.md`) can wrap it.

## Data & sync

Normative: **ADRs 0001–0009** (`docs/adr/`). Gist:

- **The Firestore SDK is the store** (ADR 0001): `persistentLocalCache` + multi-tab manager; no local DB, no custom sync layer. Offline use, queued writes, and last-write-wins come from the SDK. The service worker never caches Firestore traffic.
- **Entry schema** (ADR 0003), one flat collection `/users/{uid}/entries/{autoId}`:

  ```
  date:      'YYYY-MM-DD'   — device-local Day it counts toward
  label:     string         — the user's text; AI never rewrites it
  kcal:      number
  protein?, fat?, carbs?:   number (grams) — optional; most entries are kcal-only
  mealType:  'breakfast'|'lunch'|'dinner'|'snack'|'unknown'   — clock-derived on today, 'unknown' on Backfill, no UI (Health Connect hook)
  source:    'manual'|'history'|'ai'       — 'ai' drives the ✨ marker
  flagged?:  ('kcal'|'protein'|'fat'|'carbs')[] — values still unsure at commit; persists past commit
  createdAt, updatedAt: Timestamp (server)
  ```

- **Settings**: one synced `/users/{uid}/settings/goal` doc (the ring must agree across devices). Theme and language are device-local. Nothing else syncs.
- **Per-Day metadata sidecar** (ADR 0006): a `days` collection `/users/{uid}/days/{YYYY-MM-DD}` holds user-authored per-Day annotations — first field **Coverage**. A non-authoritative overlay: absence means no metadata, never no Day; stats still range-query Entries; it never holds cached aggregates.
- **Deletes are native** (ADR 0004): real document deletes, LWW, no tombstones; undo is an in-memory deferred delete.
- **Typeahead index is derived** (ADR 0005): built in memory from the entries listener; no history/favorites collection.
- **Glossary curation overlay** (ADR 0009): the Product index stays derived, but the user's corrections — Reading edits/deletions, Pins, Aliases, Product deletes — persist in a `products` collection `/users/{uid}/products/{key}` and apply as the derivation's final step. Logged Entries are never touched; corrections carry a timestamp and reach only the votes logged at or before them.
- **Security rules**: `/users/{userId}/{document=**}` UID-match (`docs/research/firebase-backend-validation.md`).
- **No weights collection** — weight tracking is out of V2 entirely (arrives scale-fed with Health Connect in V3).

## Identity

Normative: **ADR 0002**. Guest = Anonymous Auth minted silently on first launch (silent retry whenever the app opens without an identity; no designed first-run-offline UX). Google sign-in **links** onto the same UID; collision (account already has data) triggers an **automatic union merge** — copy-first, guest Entries batch-written into the existing account, existing settings win, no prompt. **Firebase's anonymous auto-cleanup must stay OFF** (load-bearing).

## Design direction — "Warm Market"

Normative: [#4](https://github.com/llauritz/makrofy-v2/issues/4) (full token spec + rationale); record screenshots `docs/design/v2-design-direction-{light,dark}.png`; reference implementation on branch `prototype/design-directions` (Variant B).

- **Type**: Fraunces Variable for the **wordmark only**; Public Sans Variable for everything else **including all numbers**. `tabular-nums` in lists/columns; proportional figures on hero numbers.
- **Surfaces** — light: bg `#f6f1e6` · card `#fffdf7` · ink `#2b2015` · muted `#7d7060` · border `#eee5d2` · input tint `#f3ecdd`; dark: bg `#17110c` · card `#2a211a` · text `#f3ece2` · muted `#a5988a` · border `#3a2f22` · input tint `#211a12`.
- **No accent hue**: primary CTA and the progress ring are ink. Shape: `rounded-full` pills, `rounded-2xl/3xl` cards.
- **Macro coding, fixed order P/F/C = blue/yellow/red** (CVD-validated). Marks light `#2f6bc4`/`#b8830a`/`#c03b2e`, dark `#5b91e4`/`#b98a20`/`#cf6152`; text-grade light `#2f6bc4`/`#96690a`/`#c03b2e`, dark `#5b91e4`/`#b98a20`/`#e07d6e`.
- **Conventions**: no entry times; 0-kcal entries dashed + muted; exactly one future day visible in the Day strip (the dashed + dimmed frontier); ring is a plain single-hue kcal meter (segmented plate-ring rejected); both modes designed together; keep `color-scheme: light`/`dark` on `:root`/`.dark` in `src/index.css`.

## Motion — "space and fade"

Normative: **ADR 0007**. Tokens live in `src/screens/main/anim.ts`; the card primitive is `FadeSwap`.

- **The law (layout content):** motion means making space; appearing means fading. Boxes animate their **real size** (height — never a scale transform), neighbors **translate** to open/close the space, and content **fades in place**. No element both moves and fades.
- **Nothing ever stretches**: non-uniform scaling is banned everywhere, including Motion's layout-scale size interpolation — `layout` is only ever used as `layout="position"` (ADR 0007). Uniform scale stays legal (tap-shrink, ≤2 % enter/exit garnish).
- **Content swaps are fade-throughs**: old content fades out fast (~80 ms) at the old size → the box springs to the new size, **top edge anchored, growing downward**, pushing lower cards in lockstep → new content fades in (~150 ms) as the box settles. Cards above never move; no custom scrolling (the keyboard's scroll-into-view covers focused inputs).
- **Overlays** (undo snackbar, sheets) float above the layout, so space-making doesn't apply: they may enter with a directional slide + fade.
- **Indicators** (Day-strip selection pill, summary arc) may **travel/sweep** — continuity is their message. Travel is only legal between same-size anchors; if anchors diverge in size it must degrade to a cross-fade.
- **Reduced motion**: `MotionConfig reducedMotion="user"` app-wide — movement snaps, fades remain.

## Add flow — "Inline fill"

Normative: [#5](https://github.com/llauritz/makrofy-v2/issues/5); screenshots `docs/design/v2-add-flow-*.png`; reference on branch `prototype/add-flow` (Variant A).

- **Only Add commits.** History picks and AI fills write into the form; nothing enters the day log except through Add.
- **One response zone below the P/F/C pills** inside the add card hosts everything reactive: history results, AI thinking, interpretation + flag help + attribution, question chips, hints.
- **Typeahead** (Suggestions): word-by-word sticky search (only the word being typed searches; previous results linger until new matches), min 2 chars/word, max 4 rows, frecency ranking (~3-week half-life decay), normalized-label dedup keeping freshest macros and summing counts. Rows: label, kcal, grams, ×use-count. Tap fills, never commits.
- **Everything animates — no sudden layout jumps** when zones appear/disappear. Standing requirement across the whole app; choreography in § Motion.

## AI macro-fill

Normative: [#3](https://github.com/llauritz/makrofy-v2/issues/3) + `docs/research/gemini-firebase-ai-logic-macro-fill.md` (schema, worked examples, pricing). Surfaces beyond the add card: [#53](https://github.com/llauritz/makrofy-v2/issues/53) + ADR 0010.

- **Model**: `gemini-3.5-flash-lite` at `thinkingLevel: LOW` via Firebase AI Logic with Google Search grounding (owner chose it 2026-11-01 over `gemini-3.1-flash-lite`: newer, stronger, same grounding fee; LOW thinking because thinking time is user wait. Earlier: owner reverted a brief 2026-07-16 `gemini-3.5-flash` escalation as too pricey; never 2.5 — no single-call grounded structured output, pricier grounding). Dev bench at `/ai-bench.html` times model configs against the production request.
- **Four tiers**, one flat `status`-enum response: *confident* → fill · *unsure* → fill + 2px-dashed flagged fields (tap to accept/fix) · *ambiguous* → exactly one question with answer chips (chip = second and **final** round trip) · *hopeless* → refusal + usable hint.
- **The AI never rewrites the label**; interpretation shows in the info row; committed AI entries carry ✨ (`source: 'ai'`).
- **Three surfaces, one choreography** (#53, ADR 0010): the add card (fill overwrites the draft; only Add commits) · the inline editor (✨ in the label input; fill completes only blank fields under Save; dashed outlines seed from the Entry's persisted flags and Save persists the survivors) · the dashed 0-kcal row (✨ left of the muted number; responses answer inside that same card; a confident answer commits the missing fields directly with ✨ provenance).
- **On a logged Entry the fill writes only missing fields** — logged values are never overwritten; they anchor the prompt ("porridge (12 g protein)") so the estimate stays consistent with them; kcal 0 counts as missing.
- **Two-speed conditional grounding**: staples ungrounded ~0.5 s, silent; branded/variable foods grounded 1.8–3.8 s and **must show the Google Search Suggestions chip** at response time (Google's terms — compliance). The heuristic is prompt design.
- **Safety**: App Check (reCAPTCHA Enterprise) enforced; AI button requires a Firebase identity (Guests count); per-plan 30-day fill allowance app-side (ADR 0013; the old daily quota gates until billing goes live); budget alert as backstop (alerts don't cap spend).
- **Offline**: AI button dims; tap shows "AI fill needs a connection" in the response zone. Manual entry and typeahead never wait on the AI.
- **Before building**: the SDK spike ([#20](https://github.com/llauritz/makrofy-v2/issues/20)) must confirm grounding + `responseSchema` on this exact model; fallback is the documented two-step.

## Stats

Normative: [#7](https://github.com/llauritz/makrofy-v2/issues/7); screenshots `docs/design/v2-stats-*.png`; reference on branch `prototype/stats` (Variant D).

- **Placement**: dashboard from the summary-card stats button; This-week tile opens the **week report subpage** (pill selector + swipe paging between 7-day windows); **morning glance strip** above the summary card on first open each morning (also hosts the Coverage label/revise chips when yesterday's Coverage ≠ Everything), dismissed by ✕ or the day's first log.
- **In**: this-week columns (dashed goal line) · 7-day average (+sparkline+delta) · *in range* (80–110% of Goal, dot row; gated behind ≥5 of 7 *assessable* days — Coverage Everything/unlabelled) · 30-day trend (daily tan line + 7-day ink line) · macro share stacked columns. **Out**: goal-difference bars, monthly calendar, streak, best day, weight trend.
- **Rules**: untracked days are gaps never zeros; averages over tracked days only; today is a lighter "now" bar, excluded until complete; future days get no marks; calorie charts monochrome ink (P/F/C hues reserved).
- **Coverage gates admission** (ADR 0006, CONTEXT.md): *Some* Days are excluded from every aggregate and drawn as a distinct marker (not a blank gap); *Most* Days count everywhere except the in-range measure and render approximate; *Everything*/unlabelled Days count fully. Coverage never scales a Day's numbers — its only lever is per-metric admission.

## PWA & offline

Normative: [#10](https://github.com/llauritz/makrofy-v2/issues/10).

- **Install**: quiet "Install app" settings entry (`beforeinstallprompt` native prompt on Chromium; iOS instruction sheet). On phones and tablets, a browser visit also shows one small dismissible card above the summary card ("Add Yaffle to your home screen"), never once installed; ✕ or an answer in the browser's install dialog hides it for good on that device.
- **Icon**: Fraunces "M", ink on flour — standard, maskable, monochrome, apple-touch. Android splash from manifest `background_color: #f6f1e6`; per-mode `theme-color` `#f6f1e6`/`#17110c`; `display: standalone`.
- **Cloud sync button** (header, left of the gear): signed out, a crossed-out cloud with a faint outlined "Sync data" text button on its left (or "Log in again" once a Google session lapsed without a sign-out); the text button goes straight to Google sign-in. Once the user has tapped it, or opened Settings, without signing in, the crossed-out cloud stands alone, bare on the background (no pill), and opens Settings. Signed in, the header shows nothing while synced or uploading; only a real offline stretch (after the sync settle) brings back the crossed-out cloud.
- **Sync settle**: the cloud's sync state (fed by snapshot metadata) only counts once it lasts: offline-pending and auth trouble after ~1 s; pending while the browser reports a connection only after 10 s, so a slow launch or write ack never flashes anything.
- **Updating spinner**: a quiet spinner under the log while the selected Day is on screen from the cache but not yet confirmed by the server (launch, return to the app, Day switch). Online only; appears only after 500 ms, in its own space below the last card, and fades out when confirmed; gives up after 10 s. Returning to the app after 30 s+ hidden cycles Firestore's network so a silently dropped stream can't hold the log on stale data.
- **Updates**: `vite-plugin-pwa` silent auto-update. Service worker precaches the app shell only.

## Subscription

Normative: [#58](https://github.com/llauritz/makrofy-v2/issues/58) map + ADR 0012 (entitlement) + ADR 0013 (AI allowance). Setup and go-live: `docs/runbooks/paddle.md`.

- **Plans**: Free 10 AI fills · Pro 1,000 per 30 days ($3.99/mo, $29.99/yr) · Unlimited 10,000 per 30 days ($9.99/mo, $79.99/yr). AI fill is the only gate.
- **Paddle** is the Merchant of Record: overlay checkout (Paddle.js) carrying the uid as custom data; purchases need a Google-linked account; Manage opens Paddle's customer portal; a payer changes plan in place.
- **One server writer**: the `paddleWebhook` Cloud Function writes `/users/{uid}/settings/subscription`; rules let the owner read it, never write it.
- **Billing switch**: dark until `paddle-config.ts` says `production`; `?paywall` turns it on for the tab to test the sandbox.
- **Public pages** for Paddle's domain review: `/pricing`, `/terms`, `/privacy`, `/refunds` (static HTML in `public/`).
- **Claude connection** (ADR 0016): `/claude` (consent page and list of connections, `claude.html`), `/mcp`, `/oauth/**` and `/.well-known/oauth-*` (the `claude` function, through Hosting rewrites). None of them is served by the service worker.

## Deploy & environments

Normative: [#10](https://github.com/llauritz/makrofy-v2/issues/10) + `docs/research/firebase-backend-validation.md`.

- Primary domain **`yaffleapp.com`** (ADR 0015); `goyaffle.web.app` and `goyaffle.firebaseapp.com` forward every visit there. `authDomain` = the serving domain (`goyaffle.web.app` on preview channels), each with its `/__/auth/handler` authorized. Console setup: `docs/runbooks/domain.md`.
- **GitHub Actions**: live channel on merge to `main`; preview channel per PR. `firebase.json`: SPA rewrite, immutable hashed assets, `no-cache` for `sw.js`/`manifest.webmanifest`/`index.html`.
- **One Firebase project**; local dev on the Emulator Suite (Auth + Firestore, never real data); AI calls gated by App Check debug tokens in dev; previews hit prod as throwaway guest UIDs.

## Onboarding & settings

First run ([#35](https://github.com/llauritz/makrofy-v2/issues/35)): a **welcome** screen (the animated wordmark, what the app does, the real add card as a read-only example, Google sign-in for returning users), then a **goal** screen **prefilled 2000 kcal** with ± steps and an optional daily-need calculator (Mifflin–St Jeor × activity, weekly paces; the inputs are never stored). Two taps into the app. The launch splash (the logo as inline SVG in index.html, so it paints before any script loads; hidden on returning launches, which paint from the boot mirror) holds until the fonts and the wordmark animation have loaded (capped at 6 s, spinner after 0.6 s), so the welcome screen appears in its final form: no font-swap reflow, no static logo before the animation. Profiles that logged Entries before onboarding existed skip it. Settings: goal edit · theme (system default, device-local) · language (device-local) · sign-in · food glossary (#40) · install app · export/import.

## Export / import

V2 JSON only (`"format": "yaffle/2"`): all Entries (full schema) + Goal + the `days` (ADR 0006) and `products` curation overlays (ADR 0009), or those annotations are lost on migration. Import previews new-vs-duplicate by Entry id, writes through the normal entries module. **No V1 support** — no V1 data survives and V2 carries zero V1 requirements ([#11](https://github.com/llauritz/makrofy-v2/issues/11)).

## i18n

Decided at spec time (swept from the map's fog): **en + es** (V1 parity), English the source of truth. Typed TS dictionary modules + a `t()` hook via a Language context — no i18n framework for a two-language app; a new language is one new module. Language device-local, defaults to browser language; dates/numbers via `Intl`.

## Cross-cutting build requirements

- **Everything animates; no layout jumps** — anywhere in the app, not just the add card. Vocabulary and choreography: § Motion.
- Dark and light designed together; verify every screen in both at 390×844.
- **Health Connect hooks** (cheap, honour now): `mealType` on every Entry, kcal + gram fields, nutrition authoritative in Firestore, Capacitor-wrappable build.
- **V1 failure classes not to repeat** (full catalog on the [map](https://github.com/llauritz/makrofy-v2/issues/1)): sync that drops deletes/swallows errors, materialized favorites drift, dubious stat definitions with NaN/timezone edges, future-nav asymmetry, inconsistent dark mode, missing PWA icons, decimal-vs-integer macro truncation.

## Out of scope for V2

Weight tracking · Health Connect implementation (V3 effort, own map) · classical favorites · keyboard shortcuts · V1 import · Supabase in any form.

## Build order

Wired with native GitHub issue dependencies; a ticket is takeable when everything blocking it is closed. Walking skeleton first — after ticket 04 the app is usable and deployable.

| # | Ticket | Blocked by |
|---|--------|------------|
| [#12](https://github.com/llauritz/makrofy-v2/issues/12) | 01 Provision Firebase + Google Cloud (human, console) | — |
| [#13](https://github.com/llauritz/makrofy-v2/issues/13) | 02 App shell: Warm Market tokens + static layout | — |
| [#14](https://github.com/llauritz/makrofy-v2/issues/14) | 03 Firestore store + Guest identity | #12 |
| [#15](https://github.com/llauritz/makrofy-v2/issues/15) | 04 Manual entry vertical slice (walking skeleton) | #13, #14 |
| [#16](https://github.com/llauritz/makrofy-v2/issues/16) | 05 Deploy pipeline: Hosting + GitHub Actions | #12, #13 |
| [#17](https://github.com/llauritz/makrofy-v2/issues/17) | 06 Onboarding goal screen + settings surface | #15 |
| [#18](https://github.com/llauritz/makrofy-v2/issues/18) | 07 History typeahead | #15 |
| [#19](https://github.com/llauritz/makrofy-v2/issues/19) | 08 Google sign-in, linking, union merge + sync indicator | #17 |
| [#20](https://github.com/llauritz/makrofy-v2/issues/20) | 09 Gemini SDK spike | #12 |
| [#21](https://github.com/llauritz/makrofy-v2/issues/21) | 10 AI macro-fill | #15, #20 |
| [#22](https://github.com/llauritz/makrofy-v2/issues/22) | 11 Stats: dashboard, week report, morning strip | #15 |
| [#23](https://github.com/llauritz/makrofy-v2/issues/23) | 12 PWA: manifest, icons, SW, install entry | #16 |
| [#24](https://github.com/llauritz/makrofy-v2/issues/24) | 13 Export / import | #17 |
| [#25](https://github.com/llauritz/makrofy-v2/issues/25) | 14 i18n: en + es | #17 |
