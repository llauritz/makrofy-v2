// Seam: the Claude connection end to end (ADR 0016), minus Google and Hosting.
// The official MCP client finds the sign-in, gets its tokens and calls the
// tools against the real request handler and the Firestore emulator; only the
// check of the Google ID token is stubbed. The refusals are tested by hand.
import {
  Client,
  StreamableHTTPClientTransport,
  type OAuthClientProvider,
  type OAuthTokens,
} from "@modelcontextprotocol/client"
import { deleteApp, initializeApp, type App } from "firebase-admin/app"
import type { DecodedIdToken } from "firebase-admin/auth"
import { getFirestore, type Firestore } from "firebase-admin/firestore"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import {
  CLAUDE_CALLBACK,
  CLAUDE_CLIENT_ID,
  CLAUDE_CODE_CLIENT_ID,
  clientFor,
} from "../functions/src/claude/clients"
import { allowList, createConnector } from "../functions/src/claude/http"
import {
  ACCESS_TTL_MS,
  GRANT_IDLE_MS,
  REFRESH_GRACE_MS,
} from "../functions/src/claude/oauth"
import { clearFirestoreData } from "./emulator"

const BASE = "https://yaffleapp.com"
const MCP = `${BASE}/mcp`

let app: App
let db: Firestore
let clock: Date
let signedIn: Partial<DecodedIdToken>

beforeAll(() => {
  app = initializeApp({ projectId: "goyaffle" }, "claude-test")
  db = getFirestore(app)
})
afterAll(() => deleteApp(app))

beforeEach(async () => {
  await clearFirestoreData()
  clock = new Date("2026-12-14T15:00:00Z")
  signedIn = google("alice")
  const put = (path: string, data: object) => db.doc(path).set(data)
  await Promise.all([
    put("users/alice/settings/goal", { kcal: 2000, protein: 120 }),
    put("users/alice/days/2026-12-11", { coverage: "some" }),
    put("users/alice/entries/a", food("2026-12-10", "Porridge", 400, 12)),
    put("users/alice/entries/b", food("2026-12-10", "Lentil soup", 1500, 60)),
    put("users/alice/entries/c", food("2026-12-11", "Coffee", 50)),
    put("users/alice/entries/d", food("2026-12-12", "Lentil curry", 2500, 80)),
    put("users/alice/entries/e", food("2026-12-14", "Toast", 200, 6)),
    put("users/bob/entries/x", food("2026-12-10", "Bob's secret cake", 900)),
  ])
})

const food = (date: string, label: string, kcal: number, protein?: number) => ({
  date,
  label,
  kcal,
  mealType: "lunch",
  source: "manual",
  createdAt: new Date(`${date}T12:00:00Z`),
  ...(protein !== undefined && { protein }),
})

const google = (uid: string): Partial<DecodedIdToken> => ({
  uid,
  email: `${uid}@example.com`,
  email_verified: true,
  auth_time: new Date("2026-12-14T14:59:00Z").getTime() / 1000,
  firebase: { sign_in_provider: "google.com", identities: {} },
})

const connector = (request: Request) =>
  createConnector({
    db,
    baseUrl: BASE,
    verifyIdToken: async (token) => {
      if (token !== "id-token") throw new Error("bad token")
      return signedIn as DecodedIdToken
    },
    mayConnect: allowList("Alice@example.com, bob@example.com"),
    now: () => clock,
  })(request)

const pass = (ms: number) => {
  clock = new Date(clock.getTime() + ms)
}

const page = async (path: string, body: object, token = "id-token") => {
  const res = await connector(
    new Request(BASE + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    })
  )
  return { status: res.status, body: await res.json() }
}

const form = async (path: string, params: Record<string, string>) => {
  const res = await connector(
    new Request(BASE + path, {
      method: "POST",
      body: new URLSearchParams(params),
    })
  )
  return { status: res.status, body: await res.json() }
}

const listTools = (accessToken?: string) =>
  connector(
    new Request(MCP, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })
  )
const mcpStatus = async (accessToken?: string) =>
  (await listTools(accessToken)).status

// A fixed PKCE pair (RFC 7636, appendix B).
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
const REQUEST = {
  response_type: "code",
  client_id: CLAUDE_CLIENT_ID,
  redirect_uri: CLAUDE_CALLBACK,
  code_challenge: CHALLENGE,
  code_challenge_method: "S256",
  resource: MCP,
  state: "s1",
}

async function getCode(): Promise<string> {
  const { body } = await page("/oauth/approve", REQUEST)
  return new URL(body.redirect).searchParams.get("code")!
}
const swap = (code: string, over: Record<string, string> = {}) =>
  form("/oauth/token", {
    grant_type: "authorization_code",
    code,
    code_verifier: VERIFIER,
    client_id: CLAUDE_CLIENT_ID,
    redirect_uri: CLAUDE_CALLBACK,
    resource: MCP,
    ...over,
  })
const refresh = (token: string, over: Record<string, string> = {}) =>
  form("/oauth/token", {
    grant_type: "refresh_token",
    refresh_token: token,
    client_id: CLAUDE_CLIENT_ID,
    ...over,
  })
const connect = async () => (await swap(await getCode())).body as OAuthTokens

describe("the official MCP client", () => {
  // Plays Claude: it knows only the /mcp address. The "browser" is the consent
  // page's own approve call, with whatever query the client sent it to.
  async function signInAndConnect() {
    const saved: { tokens?: OAuthTokens; verifier?: string; asked?: URL } = {}
    const provider: OAuthClientProvider = {
      clientMetadataUrl: CLAUDE_CLIENT_ID,
      redirectUrl: CLAUDE_CALLBACK,
      clientMetadata: { redirect_uris: [CLAUDE_CALLBACK] },
      clientInformation: () => undefined,
      saveClientInformation: () => {},
      tokens: () => saved.tokens,
      saveTokens: (tokens) => void (saved.tokens = tokens),
      redirectToAuthorization: (url) => void (saved.asked = url),
      saveCodeVerifier: (verifier) => void (saved.verifier = verifier),
      codeVerifier: () => saved.verifier!,
    }
    // The client must be told who it is on the way back from the browser too.
    let client: { client_id: string } | undefined
    provider.clientInformation = () => client
    provider.saveClientInformation = (info) => void (client = info)

    const transport = () =>
      new StreamableHTTPClientTransport(new URL(MCP), {
        authProvider: provider,
        fetch: (url, init) => connector(new Request(url, init)),
      })
    const first = transport()
    await expect(
      new Client({ name: "test", version: "1" }).connect(first)
    ).rejects.toThrow()
    expect(saved.asked!.origin + saved.asked!.pathname).toBe(`${BASE}/claude`)

    const { body } = await page(
      "/oauth/approve",
      Object.fromEntries(saved.asked!.searchParams)
    )
    const back = new URL(body.redirect)
    expect(back.origin + back.pathname).toBe(CLAUDE_CALLBACK)
    await first.finishAuth(back.searchParams)

    const client2 = new Client({ name: "test", version: "1" })
    await client2.connect(transport())
    return client2
  }

  it("signs in from nothing but the address and reads the log", async () => {
    const client = await signInAndConnect()
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args })
      const [content] = result.content as { type: string; text: string }[]
      return { isError: result.isError, text: content.text }
    }

    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual([
      "get_daily_totals",
      "get_entries",
      "get_summary",
    ])
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true)

    const week = { start: "2026-12-08", end: "2026-12-14" }
    expect(JSON.parse((await call("get_summary", week)).text)).toMatchObject({
      goal: { kcal: 2000, protein: 120 },
      days_logged: 4,
      days_in_averages: 2,
      average_kcal: 2200,
      average_protein_g: 76,
      days_judged_against_goal: 2,
      days_in_goal_range: 1,
    })

    const totals = JSON.parse((await call("get_daily_totals", week)).text)
    expect(totals.days).toHaveLength(4)
    expect(totals.days[0]).toMatchObject({ kcal: 1900, entries: 2 })
    expect(totals.days[1]).toMatchObject({ coverage: "some" })
    expect(totals.days[3]).toMatchObject({ complete: false })

    const lentils = await call("get_entries", { ...week, search: "lentil" })
    expect(
      JSON.parse(lentils.text).entries.map((e: { food: string }) => e.food)
    ).toEqual(["Lentil soup", "Lentil curry"])

    // Only ever the log of whoever approved.
    const all = await call("get_entries", { start: "2026-01-01", end: "2026-12-31" })
    expect(all.text).not.toContain("Bob")

    for (const bad of [
      { start: "2026-12-14", end: "2026-12-08" },
      { start: "2020-01-01", end: "2026-12-08" },
      { start: "2026-02-31", end: "2026-12-08" },
    ]) {
      expect((await call("get_summary", bad)).isError).toBe(true)
    }
    await client.close()
  })
})

describe("who may ask", () => {
  it("is Claude at its own addresses, and nobody else", () => {
    expect(clientFor(CLAUDE_CLIENT_ID, CLAUDE_CALLBACK)).toBe("claude")
    const code = (uri: string) => clientFor(CLAUDE_CODE_CLIENT_ID, uri)
    expect(code("http://localhost:3118/callback")).toBe("claude-code")
    expect(code("http://127.0.0.1/callback")).toBe("claude-code")
    for (const uri of [
      "http://localhost.evil.com/callback",
      "http://localhost:3118@evil.com/callback",
      "http://localhost:3118/callback?x=1",
      "http://localhost:3118/other",
      "https://evil.com/callback",
      CLAUDE_CALLBACK,
    ]) {
      expect(code(uri)).toBeNull()
    }
    expect(clientFor(CLAUDE_CLIENT_ID, "https://evil.com/")).toBeNull()
    expect(clientFor(CLAUDE_CLIENT_ID, `${CLAUDE_CALLBACK}/x`)).toBeNull()
    expect(clientFor("https://evil.com/client", CLAUDE_CALLBACK)).toBeNull()
  })

  it("must use PKCE and ask for this server", async () => {
    for (const over of [
      { code_challenge: undefined },
      { code_challenge_method: "plain" },
      { response_type: "token" },
      { resource: "https://other.example/mcp" },
      { redirect_uri: "https://evil.com/" },
    ]) {
      expect((await page("/oauth/check", { ...REQUEST, ...over })).status)
        .toBeGreaterThanOrEqual(400)
    }
    expect(await page("/oauth/check", REQUEST)).toEqual({
      status: 200,
      body: { client: "claude" },
    })
  })
})

describe("approving", () => {
  it("needs a fresh Google sign-in from an address on the list", async () => {
    const refused = async () => {
      const { status, body } = await page("/oauth/approve", REQUEST)
      return [status, body.error]
    }
    expect((await page("/oauth/approve", REQUEST, "forged")).status).toBe(401)
    signedIn = { ...google("alice"), firebase: { sign_in_provider: "anonymous", identities: {} } }
    expect(await refused()).toEqual([401, "signed_out"])
    signedIn = { ...google("alice"), auth_time: clock.getTime() / 1000 - 3600 }
    expect(await refused()).toEqual([401, "signed_out"])
    signedIn = google("mallory")
    expect(await refused()).toEqual([403, "not_available"])
    signedIn = { ...google("alice"), email_verified: false }
    expect(await refused()).toEqual([403, "not_available"])
  })

  it("sends the state back and nothing to a form post", async () => {
    const { body } = await page("/oauth/approve", REQUEST)
    expect(new URL(body.redirect).searchParams.get("state")).toBe("s1")
    expect((await form("/oauth/approve", { a: "b" })).status).toBe(415)
  })

  it("is open to nobody while the list is empty, and to all with *", () => {
    expect(allowList("")("alice@example.com")).toBe(false)
    expect(allowList("*")("alice@example.com")).toBe(true)
  })
})

describe("codes", () => {
  it("work once, for the app and verifier they were made for", async () => {
    const code = await getCode()
    const wrong: Record<string, string>[] = [
      { code_verifier: "x".repeat(43) },
      { client_id: CLAUDE_CODE_CLIENT_ID },
      { redirect_uri: "http://localhost/callback" },
    ]
    for (const over of wrong) {
      expect((await swap(code, over)).body.error).toBe("invalid_grant")
    }
    expect((await swap(code)).status).toBe(200)
    expect((await swap(code)).body.error).toBe("invalid_grant")
  })

  it("run out after two minutes", async () => {
    const code = await getCode()
    pass(2 * 60_000)
    expect((await swap(code)).body.error).toBe("invalid_grant")
  })
})

describe("tokens", () => {
  it("are asked for with the address of the sign-in", async () => {
    const res = await connector(new Request(MCP, { method: "POST" }))
    expect(res.status).toBe(401)
    expect(res.headers.get("WWW-Authenticate")).toContain(
      `resource_metadata="${BASE}/.well-known/oauth-protected-resource/mcp"`
    )
  })

  it("are never stored readable", async () => {
    const tokens = await connect()
    const stored = JSON.stringify(
      (await db.collection("claudeGrants").get()).docs.map((d) => d.data())
    )
    for (const token of [tokens.access_token, tokens.refresh_token!]) {
      expect(stored).not.toContain(token.split(".")[1])
    }
  })

  it("last an hour and are then refreshed", async () => {
    const tokens = await connect()
    expect(await mcpStatus(tokens.access_token)).toBe(200)
    // A refresh token doesn't open the log.
    expect(await mcpStatus(tokens.refresh_token)).toBe(401)
    pass(ACCESS_TTL_MS)
    expect(await mcpStatus(tokens.access_token)).toBe(401)
    const next = (await refresh(tokens.refresh_token!)).body
    expect(await mcpStatus(next.access_token)).toBe(200)
  })

  it("forgive a repeated refresh, but a late one ends the connection", async () => {
    const tokens = await connect()
    const [one, two] = await Promise.all([
      refresh(tokens.refresh_token!),
      refresh(tokens.refresh_token!),
    ])
    expect(await mcpStatus(one.body.access_token)).toBe(200)
    expect(await mcpStatus(two.body.access_token)).toBe(200)
    pass(REFRESH_GRACE_MS + 1)
    expect((await refresh(tokens.refresh_token!)).body.error).toBe("invalid_grant")
    expect(await mcpStatus(one.body.access_token)).toBe(401)
    expect((await refresh(one.body.refresh_token)).body.error).toBe("invalid_grant")
  })

  it("belong to one app and lapse when nobody uses them", async () => {
    const tokens = await connect()
    const other = await refresh(tokens.refresh_token!, {
      client_id: CLAUDE_CODE_CLIENT_ID,
    })
    expect(other.body.error).toBe("invalid_grant")
    pass(GRANT_IDLE_MS)
    expect((await refresh(tokens.refresh_token!)).body.error).toBe("invalid_grant")
  })

  it("can be given up by Claude", async () => {
    const tokens = await connect()
    const { status } = await form("/oauth/revoke", { token: tokens.refresh_token! })
    expect(status).toBe(200)
    expect(await mcpStatus(tokens.access_token)).toBe(401)
  })
})

describe("a reply from the log", () => {
  it("is never cached and leaves the connection to the web server", async () => {
    const { headers } = await listTools((await connect()).access_token)
    expect(headers.get("Cache-Control")).toBe("no-store")
    expect(headers.get("Connection")).toBeNull()
  })
})

describe("connections", () => {
  it("are listed for their owner, who alone can end them", async () => {
    const tokens = await connect()
    const { connections } = (await page("/oauth/connections", {})).body
    expect(connections).toEqual([
      expect.objectContaining({ client: "claude", createdAt: clock.getTime() }),
    ])
    const [{ id }] = connections

    signedIn = google("bob")
    expect((await page("/oauth/connections", {})).body.connections).toEqual([])
    await page("/oauth/disconnect", { id })
    expect(await mcpStatus(tokens.access_token)).toBe(200)

    signedIn = google("alice")
    expect((await page("/oauth/disconnect", { id })).body.connections).toEqual([])
    expect(await mcpStatus(tokens.access_token)).toBe(401)
  })
})
