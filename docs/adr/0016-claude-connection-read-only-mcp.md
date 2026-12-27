---
status: accepted
---

# Claude reads the food log through a read-only MCP server with its own sign-in

The owner wants Claude to be able to look up their Yaffle stats by itself, from
any chat, project or scheduled task. Claude reaches outside services through
MCP servers added as connectors, so Yaffle runs one: `https://yaffleapp.com/mcp`,
served by the `claude` function (`functions/src/claude/`) behind Hosting
rewrites.

## Decisions

- **Read-only.** Three tools: averages against the goal, totals per day, single
  entries. There is no tool that writes, and one is not to be added without a
  new decision: food names are free text and could carry instructions.
- **The user signs in with Google** (owner's choice, 27 December 2026), rather
  than pasting an API key into Claude. Firebase Auth can't act as an OAuth
  server for other apps, so the function is a small one itself: one-time codes,
  tokens stored only as hashes, PKCE, rotating refresh tokens. A connection
  lasts until it is ended, or until 180 days pass without use.
- **Only Claude can connect.** Claude identifies itself with a metadata URL
  (CIMD). Its two URLs and their return addresses are pinned in `clients.ts`;
  there is no client registration and nothing is fetched from a URL a request
  names. If Anthropic changes those URLs, new sign-ins fail until the file is
  updated; existing connections fail at their next refresh.
- **The consent page, `/claude`, has its own Firebase session**, kept in that
  tab only. It shares its origin with the app, and signing in through the app's
  session would replace a Guest identity and strand its log (ADR 0002). Opened
  by hand, the page lists the connections and ends them.
- **Closed by default.** `CLAUDE_CONNECTOR_EMAILS` names the Google addresses
  that may connect; `*` opens it to everyone. Opening it needs a change to the
  privacy policy first (`docs/runbooks/claude.md`).
- **The sums follow the app's rules** (`src/lib/stats.ts`, ADR 0006): untracked
  Days are gaps, *Some* Days and unfinished Days stay out of averages. The
  functions package can't import app code, so the rules are restated in
  `functions/src/claude/stats.ts` and a test runs both over one log.

## Considered and not chosen

- **Google's ready-made Firestore MCP server.** Access goes by project role,
  not by user: it would open every user's log, with tools that edit and delete.
- **An API key in a request header.** Quicker to build, but the user would copy
  a long-lived secret around, and Claude's support for it is limited.

## Consequences

- Server-only collections `/claudeCodes` and `/claudeGrants`. Deleting a user's
  account must also delete their grants.
- A new kind of value on an Entry reaches Claude only once `stats.ts` and
  `mcp.ts` report it.
- The server doesn't know the user's time zone. Claude can pass one; without
  it, a Day counts as finished once it is over everywhere on Earth.
