import { Check, Copy } from "lucide-react"
import { AnimatePresence, motion, MotionConfig } from "motion/react"
import * as React from "react"
import type { User } from "firebase/auth"

import { LegalLinks } from "@/components/LegalLinks"
import { Button } from "@/components/ui/button"
import { OutlineButton, PrimaryButton } from "@/components/ui/pill-button"
import { Spinner } from "@/components/ui/spinner"
import { Squircle } from "@/components/ui/squircle"
import { YaffleLogo } from "@/components/ui/yaffle-logo"
import { formatShortDate } from "@/lib/i18n"
import { useI18n } from "@/lib/i18n/useI18n"
import { FADE_IN, FADE_OUT, SPRING } from "@/screens/main/anim"
import {
  ApiError,
  approve,
  authorizeQuery,
  cancelUrl,
  checkRequest,
  connections,
  disconnect,
  type AuthorizeQuery,
  type ClientKind,
  type Connection,
} from "./api"
import { endSession, resumeSession, signIn, type Session } from "./session"

// yaffleapp.com/claude (ADR 0016), a page of its own beside the app. Claude
// sends people here to approve access to their food log; opened by hand, it
// says how to connect Claude and lists the connections, each with a way to
// cut it off.

const CONNECTOR_URL = "https://yaffleapp.com/mcp"
const CLAUDE_CONNECTORS = "https://claude.ai/customize/connectors"

// Product names, the same in every language.
const CLIENT_NAMES: Record<ClientKind, string> = {
  claude: "Claude",
  "claude-code": "Claude Code",
}

type View =
  | { kind: "loading" }
  /** Claude's link is broken or out of date; nothing here can fix it. */
  | { kind: "badLink" }
  | { kind: "failed" }
  | { kind: "ready"; client: ClientKind | null; session: Session }

export function ClaudeScreen() {
  const [query] = React.useState(() => authorizeQuery(window.location.search))
  const [view, setView] = React.useState<View>({ kind: "loading" })

  React.useEffect(() => {
    let live = true
    Promise.all([query && checkRequest(query), resumeSession()]).then(
      ([checked, session]) => {
        if (!live) return
        setView({ kind: "ready", client: checked?.client ?? null, session })
      },
      (err: unknown) => {
        if (!live) return
        console.error("Claude page did not load", err)
        const refused = err instanceof ApiError && err.code !== "failed"
        setView({ kind: refused ? "badLink" : "failed" })
      }
    )
    return () => {
      live = false
    }
  }, [query])

  const useOtherAccount = async () => {
    await endSession()
    await signIn()
  }

  return (
    <MotionConfig reducedMotion="user">
      <main className="mx-auto flex min-h-svh max-w-md flex-col px-7 pt-[max(3.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <YaffleLogo height={32} className="splash-logo self-start" />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view.kind}
            className="flex flex-1 flex-col"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: FADE_IN }}
            exit={{ opacity: 0, transition: FADE_OUT }}
          >
            {view.kind === "loading" ? (
              <div className="mt-16 flex justify-center text-muted-foreground">
                <Spinner />
              </div>
            ) : view.kind === "ready" ? (
              query && view.client ? (
                <Consent
                  query={query}
                  client={view.client}
                  session={view.session}
                  onOtherAccount={useOtherAccount}
                />
              ) : (
                <Manage
                  session={view.session}
                  onOtherAccount={useOtherAccount}
                />
              )
            ) : (
              <Problem kind={view.kind} />
            )}
          </motion.div>
        </AnimatePresence>
        <LegalLinks className="pt-8" pricing={false} />
      </main>
    </MotionConfig>
  )
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <h1 className="mt-6 text-2xl leading-[1.2] font-medium text-balance">
      {children}
    </h1>
  )
}

function Problem({ kind }: { kind: "badLink" | "failed" }) {
  const { t } = useI18n()
  return (
    <>
      <Title>{t.claude.failedTitle}</Title>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        {kind === "badLink" ? t.claude.badLink : t.claude.failed}
      </p>
      {kind === "failed" && (
        <div className="mt-8">
          <PrimaryButton onClick={() => window.location.reload()}>
            {t.claude.tryAgain}
          </PrimaryButton>
        </div>
      )}
    </>
  )
}

function Consent({
  query,
  client,
  session,
  onOtherAccount,
}: {
  query: AuthorizeQuery
  client: ClientKind
  session: Session
  onOtherAccount: () => Promise<void>
}) {
  const { t } = useI18n()
  const [busy, run] = useBusy()
  const [problem, setProblem] = React.useState<string | null>(null)
  const name = CLIENT_NAMES[client]

  const allow = (user: User) =>
    run(async () => {
      setProblem(null)
      try {
        const { redirect } = await approve(query, user)
        await endSession()
        window.location.assign(redirect)
        return "leaving"
      } catch (err) {
        console.error("Claude was not connected", err)
        const code = err instanceof ApiError ? err.code : "failed"
        setProblem(
          code === "not_available"
            ? t.claude.notAvailable
            : code === "signed_out"
              ? t.claude.signInAgain
              : t.claude.failed
        )
      }
    })

  return (
    <>
      <Title>{t.claude.consentTitle(name)}</Title>
      <p className="mt-3 text-[15px] leading-relaxed">
        {t.claude.canRead(name)}
      </p>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        {t.claude.whereItGoes}
      </p>
      <div className="mt-auto pt-10">
        <Account session={session} onOtherAccount={onOtherAccount} />
        <Notice>{problem}</Notice>
        {session.kind === "signedIn" ? (
          <PrimaryButton busy={busy} onClick={() => allow(session.user)}>
            {t.claude.allow}
          </PrimaryButton>
        ) : (
          <SignIn />
        )}
        <div className="mt-3">
          <OutlineButton
            onClick={() => window.location.assign(cancelUrl(query))}
          >
            {t.claude.cancel}
          </OutlineButton>
        </div>
      </div>
    </>
  )
}

function Manage({
  session,
  onOtherAccount,
}: {
  session: Session
  onOtherAccount: () => Promise<void>
}) {
  const { t } = useI18n()
  return (
    <>
      <Title>{t.claude.manageTitle}</Title>
      <p className="mt-3 text-[15px] leading-relaxed">{t.claude.howTo}</p>
      <CopyAddress />
      <a
        href={CLAUDE_CONNECTORS}
        target="_blank"
        rel="noopener"
        className="mt-4 self-start text-[15px] font-medium underline underline-offset-4"
      >
        {t.claude.openClaude}
      </a>
      <div className="mt-10">
        <h2 className="text-[15px] font-semibold">{t.claude.connections}</h2>
        {session.kind === "signedIn" ? (
          <ConnectionList user={session.user} />
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {t.claude.signInToSee}
          </p>
        )}
      </div>
      <div className="mt-auto pt-10">
        <Account session={session} onOtherAccount={onOtherAccount} />
        {session.kind !== "signedIn" && <SignIn />}
      </div>
    </>
  )
}

function CopyAddress() {
  const { t } = useI18n()
  const [copied, setCopied] = React.useState(false)
  React.useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  const copy = () =>
    navigator.clipboard.writeText(CONNECTOR_URL).then(
      () => setCopied(true),
      (err: unknown) => console.error("Copy failed", err)
    )
  const Icon = copied ? Check : Copy
  return (
    <Squircle
      radius="2xl"
      outline="solid"
      className="mt-5 flex items-center gap-2 bg-card py-2 pr-2 pl-4"
    >
      <code className="min-w-0 flex-1 truncate font-sans text-[15px] select-all">
        {CONNECTOR_URL}
      </code>
      <Button
        variant="ghost"
        size="icon"
        aria-label={copied ? t.claude.copied : t.claude.copy}
        onClick={() => void copy()}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={copied ? "copied" : "copy"}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: FADE_IN }}
            exit={{ opacity: 0, transition: FADE_OUT }}
          >
            <Icon />
          </motion.span>
        </AnimatePresence>
      </Button>
    </Squircle>
  )
}

function ConnectionList({ user }: { user: User }) {
  const { t, language } = useI18n()
  const [list, setList] = React.useState<Connection[] | null>(null)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [cutting, setCutting] = React.useState<string | null>(null)

  const show = React.useCallback(
    async (load: Promise<{ connections: Connection[] }>) => {
      try {
        setList((await load).connections)
        setProblem(null)
      } catch (err) {
        console.error("Connections did not load", err)
        setProblem(
          err instanceof ApiError && err.code === "signed_out"
            ? t.claude.signInAgain
            : t.claude.failed
        )
      }
    },
    [t]
  )
  React.useEffect(() => {
    // The list is what the server says; this only starts the request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void show(connections(user))
  }, [show, user])

  const date = (ms: number) => formatShortDate(new Date(ms), language)

  return (
    <div className="mt-2 text-sm text-muted-foreground">
      {list === null && !problem && <Spinner />}
      <AnimatePresence initial={false}>
        {list?.map((c) => (
          <motion.div
            key={c.id}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={SPRING}
            className="overflow-hidden"
          >
            <div className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-medium text-foreground">
                  {CLIENT_NAMES[c.client]}
                </div>
                <div className="text-[13px]">
                  {t.claude.since(date(c.createdAt), date(c.lastUsedAt))}
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="text-foreground"
                disabled={cutting === c.id}
                onClick={() => {
                  setCutting(c.id)
                  void show(disconnect(c.id, user)).finally(() =>
                    setCutting(null)
                  )
                }}
              >
                {t.claude.disconnect}
              </Button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
      {list?.length === 0 && (
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={FADE_IN}
        >
          {t.claude.none}
        </motion.p>
      )}
      <Notice>{problem}</Notice>
    </div>
  )
}

function Account({
  session,
  onOtherAccount,
}: {
  session: Session
  onOtherAccount: () => Promise<void>
}) {
  const { t } = useI18n()
  const [busy, run] = useBusy()
  if (session.kind === "noAccount") {
    return <Notice>{t.claude.noAccount(session.email)}</Notice>
  }
  if (session.kind === "signedOut") {
    return (
      <p className="mb-4 text-center text-sm text-muted-foreground">
        {t.claude.whichAccount}
      </p>
    )
  }
  return (
    <div className="mb-4 flex items-center gap-3 text-sm">
      <span className="min-w-0 flex-1 truncate">{session.user.email}</span>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() =>
          run(async () => {
            await onOtherAccount()
            return "leaving"
          })
        }
      >
        {t.claude.otherAccount}
      </Button>
    </div>
  )
}

function SignIn() {
  const { t } = useI18n()
  const [busy, run] = useBusy()
  return (
    <PrimaryButton
      busy={busy}
      onClick={() =>
        run(async () => {
          await signIn()
          return "leaving"
        })
      }
    >
      {t.signIn.signInWithGoogle}
    </PrimaryButton>
  )
}

function Notice({ children }: { children: string | null }) {
  return (
    <AnimatePresence initial={false}>
      {children && (
        <motion.div
          key={children}
          role="alert"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={SPRING}
          className="overflow-hidden"
        >
          <p className="pb-4 text-sm leading-relaxed text-destructive">
            {children}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// A button's spinner while its work runs. Work that ends by leaving the page
// keeps it spinning until the page is gone; coming back from the browser's
// back/forward cache stops it.
function useBusy() {
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false)
    }
    window.addEventListener("pageshow", onShow)
    return () => window.removeEventListener("pageshow", onShow)
  }, [])
  const run = (work: () => Promise<"leaving" | void>) => {
    if (busy) return
    setBusy(true)
    work().then(
      (end) => {
        if (end !== "leaving") setBusy(false)
      },
      (err: unknown) => {
        console.error(err)
        setBusy(false)
      }
    )
  }
  return [busy, run] as const
}
