import { createHash, randomBytes } from "node:crypto"

import {
  Timestamp,
  type DocumentReference,
  type Firestore,
} from "firebase-admin/firestore"

import { clientFor, type ClientKind } from "./clients.js"

// Yaffle as the OAuth authorization server for its Claude connection (ADR
// 0016). The user approves on yaffleapp.com/claude; Claude swaps the one-time
// code that produces for tokens, and refreshes them from then on.
//
// Tokens are random strings, stored only as SHA-256 hashes, in server-only
// collections no security rule opens:
//   /claudeCodes/{hash}  — a one-time code, good for two minutes
//   /claudeGrants/{id}   — one connection: whose log, which app, its tokens
// Deleting a grant cuts that connection off at the next request.

export const SCOPE = "log:read"

const CODE_TTL_MS = 2 * 60_000
export const ACCESS_TTL_MS = 60 * 60_000
/** A connection nobody uses for this long has to be approved again. */
export const GRANT_IDLE_MS = 180 * 86_400_000
/**
 * A used refresh token still works this long. Claude may send the same one
 * twice, when a reply is lost or two chats refresh at once; past it, a used
 * token turning up again means it leaked, and the connection is dropped.
 */
export const REFRESH_GRACE_MS = 60_000
/** Token hashes kept per grant; older ones no longer count. */
const KEEP = 20

/** An OAuth error reply (RFC 6749 § 5.2). */
export class OAuthError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export interface AuthorizeParams {
  response_type?: unknown
  client_id?: unknown
  redirect_uri?: unknown
  code_challenge?: unknown
  code_challenge_method?: unknown
  scope?: unknown
  resource?: unknown
}

export interface AuthorizeRequest {
  client: ClientKind
  clientId: string
  redirectUri: string
  challenge: string
}

export interface Tokens {
  access_token: string
  token_type: "Bearer"
  expires_in: number
  refresh_token: string
  scope: string
}

/** One connection as the user sees it. */
export interface Connection {
  id: string
  client: ClientKind
  createdAt: number
  lastUsedAt: number
}

interface AccessEntry {
  hash: string
  expiresAt: number
}

interface RefreshEntry {
  hash: string
  /** When it was swapped for a new pair; null while it is still current. */
  usedAt: number | null
}

interface Grant {
  uid: string
  client: ClientKind
  clientId: string
  createdAt: Timestamp
  lastUsedAt: Timestamp
  expiresAt: Timestamp
  access: AccessEntry[]
  refresh: RefreshEntry[]
}

const sha256 = (text: string, encoding: "hex" | "base64url" = "hex") =>
  createHash("sha256").update(text).digest(encoding)
const secret = () => randomBytes(32).toString("base64url")

const codes = (db: Firestore) => db.collection("claudeCodes")
const grants = (db: Firestore) => db.collection("claudeGrants")

/** Check what Claude asked for before anything is shown or approved. */
export function checkAuthorize(
  params: AuthorizeParams,
  resource: string
): AuthorizeRequest {
  const client = clientFor(params.client_id, params.redirect_uri)
  if (!client) {
    throw new OAuthError("invalid_client", "Not a Claude app.")
  }
  if (params.response_type !== "code") {
    throw new OAuthError("unsupported_response_type", "Only code is supported.")
  }
  if (
    params.code_challenge_method !== "S256" ||
    typeof params.code_challenge !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(params.code_challenge)
  ) {
    throw new OAuthError("invalid_request", "PKCE with S256 is required.")
  }
  checkResource(params.resource, resource)
  return {
    client,
    clientId: params.client_id as string,
    redirectUri: params.redirect_uri as string,
    challenge: params.code_challenge,
  }
}

// RFC 8707: a token asked for another server must not come from this one.
function checkResource(asked: unknown, resource: string): void {
  if (asked == null || asked === "") return
  if (typeof asked !== "string" || asked.replace(/\/$/, "") !== resource) {
    throw new OAuthError("invalid_target", "Unknown resource.")
  }
}

/** Record the user's approval and return the one-time code for it. */
export async function createCode(
  db: Firestore,
  uid: string,
  request: AuthorizeRequest,
  now = Date.now()
): Promise<string> {
  const code = secret()
  // Codes nobody came back for: this user's old ones go as a new one arrives.
  const stale = await codes(db).where("uid", "==", uid).get()
  const batch = db.batch()
  for (const doc of stale.docs) {
    if (doc.data().expiresAt.toMillis() <= now) batch.delete(doc.ref)
  }
  batch.set(codes(db).doc(sha256(code)), {
    uid,
    ...request,
    expiresAt: Timestamp.fromMillis(now + CODE_TTL_MS),
  })
  await batch.commit()
  return code
}

/** Swap a one-time code for the connection's first tokens. */
export async function exchangeCode(
  db: Firestore,
  params: Record<string, string | undefined>,
  resource: string,
  now = Date.now()
): Promise<Tokens> {
  checkResource(params.resource, resource)
  const { code, code_verifier: verifier } = params
  if (!code || !verifier) {
    throw new OAuthError("invalid_request", "code and code_verifier needed.")
  }
  const codeRef = codes(db).doc(sha256(code))
  const grantRef = grants(db).doc()
  return db.runTransaction(async (tx) => {
    const data = (await tx.get(codeRef)).data()
    if (
      !data ||
      data.expiresAt.toMillis() <= now ||
      data.clientId !== params.client_id ||
      data.redirectUri !== params.redirect_uri ||
      data.challenge !== sha256(verifier, "base64url")
    ) {
      throw new OAuthError("invalid_grant", "The code is not valid.")
    }
    const issued = issue(grantRef, now)
    tx.delete(codeRef)
    tx.create(grantRef, {
      uid: data.uid,
      client: data.client,
      clientId: data.clientId,
      createdAt: Timestamp.fromMillis(now),
      lastUsedAt: Timestamp.fromMillis(now),
      expiresAt: Timestamp.fromMillis(now + GRANT_IDLE_MS),
      access: [issued.access],
      refresh: [issued.refresh],
    } satisfies Grant)
    return issued.tokens
  })
}

/** Swap a refresh token for a new pair; the old one is then used up. */
export async function refreshTokens(
  db: Firestore,
  params: Record<string, string | undefined>,
  resource: string,
  now = Date.now()
): Promise<Tokens> {
  checkResource(params.resource, resource)
  const parsed = parseToken(params.refresh_token, "yfr")
  if (!parsed) throw invalidRefresh()
  const ref = grants(db).doc(parsed.grantId)
  // The refusal is thrown outside the transaction, so that dropping a leaked
  // grant is committed rather than rolled back with it.
  const tokens = await db.runTransaction(async (tx) => {
    const grant = (await tx.get(ref)).data() as Grant | undefined
    const entry = grant?.refresh.find((r) => r.hash === parsed.hash)
    if (!grant || !entry || grant.clientId !== params.client_id) return null
    if (
      grant.expiresAt.toMillis() <= now ||
      (entry.usedAt !== null && now - entry.usedAt > REFRESH_GRACE_MS)
    ) {
      tx.delete(ref)
      return null
    }
    const issued = issue(ref, now)
    tx.update(ref, {
      lastUsedAt: Timestamp.fromMillis(now),
      expiresAt: Timestamp.fromMillis(now + GRANT_IDLE_MS),
      access: [
        ...grant.access.filter((a) => a.expiresAt > now),
        issued.access,
      ].slice(-KEEP),
      refresh: [
        ...grant.refresh.map((r) =>
          r === entry ? { ...r, usedAt: r.usedAt ?? now } : r
        ),
        issued.refresh,
      ].slice(-KEEP),
    })
    return issued.tokens
  })
  if (!tokens) throw invalidRefresh()
  return tokens
}

const invalidRefresh = () =>
  new OAuthError("invalid_grant", "The refresh token is not valid.")

/** Whose log an access token opens; null when it opens none. */
export async function verifyAccess(
  db: Firestore,
  token: string | undefined,
  now = Date.now()
): Promise<{ uid: string; client: ClientKind } | null> {
  const parsed = parseToken(token, "yfa")
  if (!parsed) return null
  const grant = (await grants(db).doc(parsed.grantId).get()).data() as
    Grant | undefined
  const live = grant?.access.some(
    (a) => a.hash === parsed.hash && a.expiresAt > now
  )
  return grant && live ? { uid: grant.uid, client: grant.client } : null
}

/** Claude giving up its own access (RFC 7009). Unknown tokens are no error. */
export async function revokeToken(
  db: Firestore,
  token: string | undefined
): Promise<void> {
  const parsed = parseToken(token, "yfr") ?? parseToken(token, "yfa")
  if (!parsed) return
  const ref = grants(db).doc(parsed.grantId)
  const grant = (await ref.get()).data() as Grant | undefined
  const known = [...(grant?.access ?? []), ...(grant?.refresh ?? [])]
  if (known.some((t) => t.hash === parsed.hash)) await ref.delete()
}

/** The user's live connections, newest first; lapsed ones are cleared away. */
export async function listConnections(
  db: Firestore,
  uid: string,
  now = Date.now()
): Promise<Connection[]> {
  const snap = await grants(db).where("uid", "==", uid).get()
  const lapsed = snap.docs.filter((d) => d.data().expiresAt.toMillis() <= now)
  await Promise.all(lapsed.map((d) => d.ref.delete()))
  return snap.docs
    .filter((d) => !lapsed.includes(d))
    .map((d) => {
      const g = d.data() as Grant
      return {
        id: d.id,
        client: g.client,
        createdAt: g.createdAt.toMillis(),
        lastUsedAt: g.lastUsedAt.toMillis(),
      }
    })
    .sort((a, b) => b.createdAt - a.createdAt)
}

/** The user cutting one of their connections off. Someone else's is left alone. */
export async function disconnect(
  db: Firestore,
  uid: string,
  id: string
): Promise<void> {
  const ref = grants(db).doc(id)
  if ((await ref.get()).data()?.uid === uid) await ref.delete()
}

function issue(ref: DocumentReference, now: number) {
  const access = secret()
  const refresh = secret()
  return {
    access: { hash: sha256(access), expiresAt: now + ACCESS_TTL_MS },
    refresh: { hash: sha256(refresh), usedAt: null } as RefreshEntry,
    tokens: {
      access_token: `yfa_${ref.id}.${access}`,
      token_type: "Bearer",
      expires_in: ACCESS_TTL_MS / 1000,
      refresh_token: `yfr_${ref.id}.${refresh}`,
      scope: SCOPE,
    } satisfies Tokens,
  }
}

// A token carries its grant's id, so checking one is a single document read.
function parseToken(
  token: string | undefined,
  prefix: "yfa" | "yfr"
): { grantId: string; hash: string } | null {
  const match = /^(yf[ar])_([A-Za-z0-9]{1,64})\.([A-Za-z0-9_-]{43})$/.exec(
    token ?? ""
  )
  if (!match || match[1] !== prefix) return null
  return { grantId: match[2], hash: sha256(match[3]) }
}
