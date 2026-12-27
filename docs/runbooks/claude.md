# The Claude connection

Lets Claude read a user's own food log (ADR 0016). Code:
`functions/src/claude/` (server), `src/screens/claude/` (the page
yaffleapp.com/claude).

## First deploy

Deploy the function before merging: the merge deploys the website, whose `/mcp`
and `/oauth` addresses point at it.

1. On the pull request's branch: `pnpm install`, then
   `npx firebase deploy --only functions:claude`
2. The first time, the command asks for `CLAUDE_CONNECTOR_EMAILS`. Enter the
   Google address you use in Yaffle. The answer is saved in
   `functions/.env.goyaffle`, which git ignores.
3. Merge the pull request and wait for the website deploy.
4. Check: `https://yaffleapp.com/.well-known/oauth-authorization-server` shows
   a page of JSON.

## Connect Claude

1. Open yaffleapp.com once and close it, so the browser picks up the new
   version. Until then it may show the app in place of the consent page;
   reloading fixes that.
2. In Claude: Customize → Connectors → Add custom connector. Address:
   `https://yaffleapp.com/mcp`. If Claude asks how it identifies itself, choose
   Claude's own published identity (CIMD).
3. Press Connect, sign in with Google, press Allow access.
4. Try it: "What did I eat on average last week, according to Yaffle?"

## End a connection

yaffleapp.com/claude → sign in → Disconnect. It works at once. Removing the
connector in Claude stops Claude from using it too.

For someone else, or when deleting an account: delete the documents in
`/claudeGrants` whose `uid` is theirs (Firebase console → Firestore).

## Open it to every user

1. Update `public/privacy.html`: that a user can connect Claude, what it then
   reads, and that this goes to Anthropic at the user's request. Section 10
   promises notice of changes that matter.
2. Set `CLAUDE_CONNECTOR_EMAILS=*` in `functions/.env.goyaffle` and deploy
   `functions:claude` again.
3. Link yaffleapp.com/claude from Settings.

Taking an address off the list stops new connections only; end the existing
ones as above.

## When it doesn't work

- **"Connecting Claude isn't available for this account"**: the address isn't
  in `CLAUDE_CONNECTOR_EMAILS`.
- **Claude can't reach the server**: check step 4 of the first deploy. If it
  shows the app instead of JSON, the website deploy hasn't run.
- **"That didn't work" as soon as Claude opens the page**: Claude may have
  changed its published identity. Compare the `client_id` in the page's address
  with `functions/src/claude/clients.ts`.
- Errors are in Google Cloud → Logging, function `claude`, "Claude connection
  failed".

## Run it locally

`functions/.env.local` with `CLAUDE_CONNECTOR_EMAILS` and `YAFFLE_URL` (the
local address), then `npx firebase emulators:start --only
auth,firestore,functions` and a Vite server on `vite.claude.config.ts` that
proxies `/oauth`, `/mcp` and `/.well-known` to the function.
`tests/claude-connector.test.ts` covers the whole exchange without any of that.
