import type { DecodedIdToken } from "firebase-admin/auth"
import type { Firestore } from "firebase-admin/firestore"

import {
  checkAuthorize,
  createCode,
  disconnect,
  exchangeCode,
  listConnections,
  OAuthError,
  refreshTokens,
  revokeToken,
  SCOPE,
  verifyAccess,
  type AuthorizeParams,
} from "./oauth.js"

// Yaffle's Claude connection over HTTP (ADR 0016), as one web-standard
// Request → Response function so the tests can call it without a server.
// Firebase Hosting sends these yaffleapp.com paths here (firebase.json):
//
//   /mcp                                      Claude reads the log
//   /.well-known/oauth-protected-resource     where to sign in
//   /.well-known/oauth-authorization-server   how to sign in
//   /oauth/token, /oauth/revoke               Claude's token requests
//   /oauth/check, /oauth/approve,
//   /oauth/connections, /oauth/disconnect     the consent page, /claude

const MAX_BODY = 100_000
/** An approval needs a Google sign-in this fresh, in seconds. */
const FRESH_SIGN_IN_S = 15 * 60

export interface ConnectorDeps {
  db: Firestore
  /** The site's own address, without a trailing slash. */
  baseUrl: string
  verifyIdToken: (token: string) => Promise<DecodedIdToken>
  /** Whether this Google address may connect Claude at all. */
  mayConnect: (email: string) => boolean
  now?: () => Date
}

const json = (
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...headers,
    },
  })

/** A refusal the consent page shows in its own words. */
class PageError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

export function createConnector(deps: ConnectorDeps) {
  const { db, baseUrl } = deps
  const resource = `${baseUrl}/mcp`
  const now = deps.now ?? (() => new Date())

  // The Google account signed in on the consent page. The page signs in on
  // its own for this, so the token must be a Google one and recent: a guest,
  // or a session left open for weeks, can't hand out access.
  async function pageUser(request: Request): Promise<DecodedIdToken> {
    const token = bearer(request)
    let user: DecodedIdToken
    try {
      if (!token) throw new Error("no token")
      user = await deps.verifyIdToken(token)
    } catch {
      throw new PageError(401, "signed_out")
    }
    if (
      user.firebase?.sign_in_provider !== "google.com" ||
      now().getTime() / 1000 - user.auth_time > FRESH_SIGN_IN_S
    ) {
      throw new PageError(401, "signed_out")
    }
    return user
  }

  async function page(path: string, request: Request): Promise<Response> {
    if (request.method !== "POST") throw new PageError(405, "method")
    // JSON only: another site can't send it here without a CORS go-ahead,
    // which this function never gives.
    if (!/^application\/json\b/.test(request.headers.get("content-type") ?? ""))
      throw new PageError(415, "content_type")
    const body = await readJson(request)
    if (path === "/oauth/check") {
      const { client } = checkAuthorize(body as AuthorizeParams, resource)
      return json({ client })
    }
    const user = await pageUser(request)
    if (path === "/oauth/connections") {
      return json({ connections: await listConnections(db, user.uid) })
    }
    if (path === "/oauth/disconnect") {
      const id = body.id
      if (typeof id !== "string" || !/^[A-Za-z0-9]{1,64}$/.test(id))
        throw new PageError(400, "id")
      await disconnect(db, user.uid, id)
      return json({ connections: await listConnections(db, user.uid) })
    }
    const asked = checkAuthorize(body as AuthorizeParams, resource)
    if (!user.email || !user.email_verified || !deps.mayConnect(user.email)) {
      throw new PageError(403, "not_available")
    }
    const back = new URL(asked.redirectUri)
    back.searchParams.set(
      "code",
      await createCode(db, user.uid, asked, now().getTime())
    )
    if (typeof body.state === "string") {
      back.searchParams.set("state", body.state)
    }
    back.searchParams.set("iss", baseUrl)
    return json({ redirect: back.href })
  }

  async function token(request: Request): Promise<Response> {
    const params = await readForm(request)
    const at = now().getTime()
    switch (params.grant_type) {
      case "authorization_code":
        return json(await exchangeCode(db, params, resource, at))
      case "refresh_token":
        return json(await refreshTokens(db, params, resource, at))
      default:
        throw new OAuthError("unsupported_grant_type", "Unknown grant type.")
    }
  }

  async function mcp(request: Request): Promise<Response> {
    const user = await verifyAccess(db, bearer(request), now().getTime())
    if (!user) {
      // The 401 and this header are what start Claude's sign-in.
      return json({ error: "invalid_token" }, 401, {
        "WWW-Authenticate": `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource/mcp", scope="${SCOPE}"`,
      })
    }
    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, { Allow: "POST" })
    }
    // Loaded on first use, so the payment functions in this package don't
    // start slower for it.
    const { serveMcp } = await import("./mcp.js")
    const response = await serveMcp(db, user.uid, request, now)
    response.headers.set("Cache-Control", "no-store")
    return response
  }

  async function route(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname.replace(/\/$/, "")
    switch (path) {
      case "/mcp":
        return mcp(request)
      case "/.well-known/oauth-protected-resource":
      case "/.well-known/oauth-protected-resource/mcp":
        return json({
          resource,
          resource_name: "Yaffle",
          authorization_servers: [baseUrl],
          scopes_supported: [SCOPE],
          bearer_methods_supported: ["header"],
        })
      case "/.well-known/oauth-authorization-server":
        return json({
          issuer: baseUrl,
          authorization_endpoint: `${baseUrl}/claude`,
          token_endpoint: `${baseUrl}/oauth/token`,
          revocation_endpoint: `${baseUrl}/oauth/revoke`,
          scopes_supported: [SCOPE],
          response_types_supported: ["code"],
          response_modes_supported: ["query"],
          grant_types_supported: ["authorization_code", "refresh_token"],
          // Both are needed for Claude to introduce itself by its metadata
          // URL instead of registering (see clients.ts).
          token_endpoint_auth_methods_supported: ["none"],
          client_id_metadata_document_supported: true,
          revocation_endpoint_auth_methods_supported: ["none"],
          code_challenge_methods_supported: ["S256"],
          authorization_response_iss_parameter_supported: true,
        })
      case "/oauth/token":
        if (request.method !== "POST") throw new PageError(405, "method")
        return token(request)
      case "/oauth/revoke":
        if (request.method !== "POST") throw new PageError(405, "method")
        await revokeToken(db, (await readForm(request)).token)
        return json({})
      case "/oauth/check":
      case "/oauth/approve":
      case "/oauth/connections":
      case "/oauth/disconnect":
        return page(path, request)
      default:
        return json({ error: "not_found" }, 404)
    }
  }

  /** Answer any request to the connection's paths. Unexpected errors throw. */
  return async function connector(request: Request): Promise<Response> {
    try {
      return await route(request)
    } catch (err) {
      if (err instanceof OAuthError) {
        return json(
          { error: err.code, error_description: err.message },
          err.code === "invalid_client" ? 401 : 400
        )
      }
      if (err instanceof PageError) return json({ error: err.code }, err.status)
      throw err
    }
  }
}

function bearer(request: Request): string | undefined {
  return /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]
}

async function readBody(request: Request): Promise<string> {
  const text = await request.text()
  if (text.length > MAX_BODY) throw new PageError(413, "too_large")
  return text
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = JSON.parse(await readBody(request))
    if (body && typeof body === "object") return body as Record<string, unknown>
  } catch (err) {
    if (err instanceof PageError) throw err
  }
  throw new PageError(400, "body")
}

async function readForm(
  request: Request
): Promise<Record<string, string | undefined>> {
  return Object.fromEntries(new URLSearchParams(await readBody(request)))
}

/**
 * The CLAUDE_CONNECTOR_EMAILS setting: Google addresses separated by commas,
 * or * for every Yaffle user. Empty means nobody.
 */
export function allowList(setting: string): (email: string) => boolean {
  const allowed = setting
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  return (email) =>
    allowed.includes("*") || allowed.includes(email.toLowerCase())
}
