// Which apps may connect to a Yaffle account (ADR 0016): Claude, and only
// Claude. An OAuth client names itself with the URL of a metadata document
// (CIMD); rather than fetch whatever URL a request names, the two Claude
// publishes are pinned here together with the only addresses a sign-in may
// return to. No client can register itself, so nobody can point Yaffle's
// consent page at an address of their own.

export type ClientKind = "claude" | "claude-code"

/** The hosted apps' one callback: claude.ai, desktop, mobile and Cowork. */
export const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback"

export const CLAUDE_CLIENT_ID =
  "https://claude.ai/oauth/mcp-oauth-client-metadata"
export const CLAUDE_CODE_CLIENT_ID =
  "https://claude.ai/oauth/claude-code-client-metadata"

/** The Claude app a request comes from; null for any other client or address. */
export function clientFor(
  clientId: unknown,
  redirectUri: unknown
): ClientKind | null {
  if (typeof redirectUri !== "string") return null
  if (clientId === CLAUDE_CLIENT_ID) {
    return redirectUri === CLAUDE_CALLBACK ? "claude" : null
  }
  if (clientId === CLAUDE_CODE_CLIENT_ID) {
    return isLoopbackCallback(redirectUri) ? "claude-code" : null
  }
  return null
}

// Claude Code listens on the user's own computer, on a port that changes with
// every sign-in, so the port is the one part not compared (RFC 8252 § 7.3).
function isLoopbackCallback(uri: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/callback$/.test(uri)
}
