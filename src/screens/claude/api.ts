import type { User } from "firebase/auth"

// The consent page's calls to the claude function (functions/src/claude/http.ts).

export type ClientKind = "claude" | "claude-code"

export interface Connection {
  id: string
  client: ClientKind
  createdAt: number
  lastUsedAt: number
}

/** A refusal, by the function's own code; "failed" when it didn't answer. */
export class ApiError extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

async function post<T>(path: string, body: object, user?: User): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(user && { Authorization: `Bearer ${await user.getIdToken()}` }),
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw new ApiError("failed")
  }
  const data = await res.json().catch(() => null)
  if (res.ok && data) return data as T
  throw new ApiError(res.status < 500 && data?.error ? data.error : "failed")
}

/** What Claude put in the address it sent the user to. */
export type AuthorizeQuery = Record<string, string>

/** The request in this page's address; null when it was opened by hand. */
export function authorizeQuery(search: string): AuthorizeQuery | null {
  const params = new URLSearchParams(search)
  return params.has("client_id") ? Object.fromEntries(params) : null
}

export const checkRequest = (query: AuthorizeQuery) =>
  post<{ client: ClientKind }>("/oauth/check", query)

export const approve = (query: AuthorizeQuery, user: User) =>
  post<{ redirect: string }>("/oauth/approve", query, user)

export const connections = (user: User) =>
  post<{ connections: Connection[] }>("/oauth/connections", {}, user)

export const disconnect = (id: string, user: User) =>
  post<{ connections: Connection[] }>("/oauth/disconnect", { id }, user)

/**
 * Where "Cancel" goes: back to Claude with a refusal. Only for a query the
 * function has already checked, so the address is known to be Claude's.
 */
export function cancelUrl(query: AuthorizeQuery): string {
  const url = new URL(query.redirect_uri)
  url.searchParams.set("error", "access_denied")
  if (query.state) url.searchParams.set("state", query.state)
  return url.href
}
