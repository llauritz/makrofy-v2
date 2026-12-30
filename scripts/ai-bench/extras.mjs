#!/usr/bin/env node
// Extras bench: can the AI fill return fibre, sugar, saturated fat and salt
// beside kcal, protein, fat and carbs, and does asking cost the fill any
// quality, time or money? (ADR 0018, issue raised in PR #140.)
//
//   gcloud auth login            # an account with Vertex AI on goyaffle
//   node scripts/ai-bench/extras.mjs --name extras --rounds 3
//
// Options: --name, --rounds (3), --project (goyaffle), --concurrency (6),
// --only "Big Mac,sandwich", --usda <SR Legacy JSON>, --mock (fake replies,
// writes to the temp folder), --report <raw file> (rebuild a report).
//
// It calls the production model with the production prompt and schema, read
// from src/lib/macro-fill.ts, so the app and the bench can't drift apart.
// Results: docs/research/ai-bench/<date>-<name>.md and runs/<date>-<name>.json.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

import {
  AI_EXTRAS,
  parseMacroFillResponse,
  SYSTEM_PROMPT,
  systemPromptFor,
} from "../../src/lib/macro-fill.ts"
import { FOODS, FOODS_VERSION } from "./extras-foods.mjs"

const { values: args } = parseArgs({
  options: {
    name: { type: "string", default: "extras" },
    rounds: { type: "string", default: "3" },
    project: { type: "string", default: "goyaffle" },
    concurrency: { type: "string", default: "6" },
    only: { type: "string" },
    usda: { type: "string" },
    mock: { type: "boolean", default: false },
    report: { type: "string" },
  },
})

const MODEL = "gemini-3.5-flash-lite" // src/lib/ai.ts
const PRICE = { input: 0.3 / 1e6, output: 2.5 / 1e6, search: 0.014 } // USD, checked 3 Nov 2026
const EXTRAS = Object.keys(AI_EXTRAS)

// ── Variants ─────────────────────────────────────────────────────────────
const VARIANTS = {
  today: {
    describe: "The live fill: today's prompt and schema, kcal and P/F/C only.",
    system: SYSTEM_PROMPT,
    schema: schemaFor(),
  },
  "extras-schema": {
    describe:
      "Today's prompt unchanged; the four extras are fields in the schema, explained in their descriptions.",
    system: SYSTEM_PROMPT,
    schema: schemaFor({ described: true }),
  },
  "extras-prompt": {
    describe:
      "The four extras in the schema, explained in one paragraph after today's prompt (systemPromptFor in macro-fill.ts).",
    system: systemPromptFor(EXTRAS),
    schema: schemaFor({ described: false }),
  },
}

/** The wire schema of buildResponseSchema in src/lib/ai.ts, as REST JSON. */
function schemaFor(extras) {
  const num = { type: "NUMBER" }
  const str = { type: "STRING" }
  const wires = extras ? EXTRAS.map((e) => AI_EXTRAS[e].wire) : []
  const foodProps = {
    label: str,
    servingText: str,
    grams: { type: "NUMBER", nullable: true },
    calories: num,
    protein_g: num,
    carbs_g: num,
    fat_g: num,
    ...Object.fromEntries(
      EXTRAS.filter(() => extras).map((e) => [
        AI_EXTRAS[e].wire,
        extras.described
          ? {
              ...num,
              description: `Grams for the described portion: ${AI_EXTRAS[e].ask}`,
            }
          : num,
      ])
    ),
  }
  return {
    type: "OBJECT",
    properties: {
      status: {
        type: "STRING",
        enum: ["confident", "unsure", "ambiguous", "hopeless"],
      },
      food: {
        type: "OBJECT",
        properties: foodProps,
        required: Object.keys(foodProps).filter((k) => k !== "grams"),
      },
      uncertainFields: {
        type: "ARRAY",
        items: {
          type: "STRING",
          enum: [
            "servingText",
            "grams",
            "calories",
            "protein_g",
            "carbs_g",
            "fat_g",
            ...wires,
          ],
        },
      },
      question: str,
      answerChips: { type: "ARRAY", items: str },
      hint: str,
    },
    required: ["status"],
  }
}

// ── References ───────────────────────────────────────────────────────────
const USDA_ZIP =
  "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip"
const USDA_NUM = {
  kcal: "208",
  p: "203",
  f: "204",
  c: "205",
  fi: "291",
  su: "269",
  sf: "606",
  sa: "307",
}

async function withReferences(foods) {
  if (args.mock) {
    return foods.map((f) => ({
      ...f,
      ref:
        f.label ??
        (f.parts && {
          kcal: 200,
          p: 10,
          f: 8,
          c: 20,
          fi: 3,
          su: 5,
          sf: 2,
          sa: 0.3,
        }),
    }))
  }
  let file = args.usda
  if (!file) {
    const dir = mkdtempSync(join(tmpdir(), "usda-"))
    const res = await fetch(USDA_ZIP)
    if (!res.ok) throw new Error(`USDA download failed: ${res.status}`)
    writeFileSync(join(dir, "sr.zip"), Buffer.from(await res.arrayBuffer()))
    execFileSync("unzip", ["-q", join(dir, "sr.zip"), "-d", dir])
    file = join(
      dir,
      readdirSync(dir).find((f) => f.endsWith(".json"))
    )
  }
  const byDesc = new Map(
    JSON.parse(readFileSync(file, "utf8")).SRLegacyFoods.map((f) => [
      f.description,
      f,
    ])
  )
  const missing = []
  const out = foods.map((f) => {
    if (!f.parts) return { ...f, ref: f.label }
    const ref = {}
    for (const [k, number] of Object.entries(USDA_NUM)) {
      let sum = 0
      for (const [description, grams] of f.parts) {
        const food = byDesc.get(description)
        if (!food) {
          if (k === "kcal") missing.push(`${f.text}: "${description}"`)
          continue
        }
        const hit = food.foodNutrients.find(
          (n) => n.nutrient?.number === number
        )
        sum += hit ? (hit.amount * grams) / 100 : NaN
      }
      // Sodium in mg to salt in g. A nutrient USDA lacks is not scored.
      if (!Number.isNaN(sum)) ref[k] = k === "sa" ? (sum * 2.5) / 1000 : sum
    }
    return { ...f, ref }
  })
  if (missing.length)
    throw new Error(`Not in USDA SR Legacy:\n${missing.join("\n")}`)
  return out
}

// ── Calls ────────────────────────────────────────────────────────────────
let token = null
let tokenAt = 0
function vertexToken() {
  if (!token || Date.now() - tokenAt > 40 * 60_000) {
    token = execFileSync("gcloud", ["auth", "print-access-token"], {
      encoding: "utf8",
    }).trim()
    tokenAt = Date.now()
  }
  return token
}

async function call(variant, food) {
  if (args.mock) return mockCall(variant, food)
  const t0 = performance.now()
  try {
    const res = await fetch(
      `https://aiplatform.googleapis.com/v1/projects/${args.project}/locations/global/publishers/google/models/${MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${vertexToken()}`,
          "x-goog-user-project": args.project,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: variant.system }] },
          contents: [{ role: "user", parts: [{ text: food.text }] }],
          tools: [{ googleSearch: {} }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: variant.schema,
            thinkingConfig: { thinkingLevel: "LOW" },
          },
        }),
      }
    )
    const json = await res.json().catch(() => ({}))
    const ms = Math.round(performance.now() - t0)
    if (!res.ok)
      return { ms, error: `${res.status} ${json?.error?.message ?? ""}`.trim() }
    const cand = json.candidates?.[0]
    const u = json.usageMetadata ?? {}
    return {
      ms,
      text: (cand?.content?.parts ?? [])
        .filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text)
        .join(""),
      queries: cand?.groundingMetadata?.webSearchQueries?.length ?? 0,
      input: (u.promptTokenCount ?? 0) + (u.toolUsePromptTokenCount ?? 0),
      output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
    }
  } catch (e) {
    return { ms: Math.round(performance.now() - t0), error: String(e) }
  }
}

function mockCall(variant, food) {
  const k = () => 0.9 + Math.random() * 0.2
  const r = food.ref
  const withExtras = variant !== VARIANTS.today
  const body = r
    ? {
        status: "confident",
        food: {
          label: food.text,
          servingText: "1 portion",
          calories: r.kcal * k(),
          protein_g: r.p * k(),
          carbs_g: r.c * k(),
          fat_g: r.f * k(),
          ...(withExtras && {
            fiber_g: (r.fi ?? 0) * k(),
            sugar_g: (r.su ?? 0) * k(),
            saturated_fat_g: (r.sf ?? 0) * k(),
            salt_g: (r.sa ?? 0) * k(),
          }),
        },
      }
    : { status: "ambiguous", question: "What kind?", answerChips: ["A", "B"] }
  return {
    ms: 2000 + Math.random() * 1000,
    text: JSON.stringify(body),
    queries: Math.random() < 0.5 ? 1 : 0,
    input: 700,
    output: 100,
  }
}

// ── Scoring ──────────────────────────────────────────────────────────────
const WIRE = {
  p: "protein_g",
  f: "fat_g",
  c: "carbs_g",
  fi: "fiber_g",
  su: "sugar_g",
  sf: "saturated_fat_g",
  sa: "salt_g",
}
const NAME = { fi: "Fibre", su: "Sugar", sf: "Saturated fat", sa: "Salt" }
// Close enough: within 20%, or within this many grams for small amounts
// (EU labels are themselves allowed about ±2 g on macros, ±0.375 g on salt).
const FLOOR = { fi: 1, su: 1, sf: 0.5, sa: 0.1 }

function score(rec, food) {
  const parsed = rec.text ? parseMacroFillResponse(rec.text) : null
  const est = parsed && "food" in parsed ? parsed.food : null
  const cost =
    (rec.input ?? 0) * PRICE.input +
    (rec.output ?? 0) * PRICE.output +
    (rec.queries ?? 0) * PRICE.search
  const s = {
    failed: !parsed,
    cost,
    ms: rec.ms,
    queries: rec.queries ?? 0,
    output: rec.output ?? 0,
    status: parsed?.status ?? "failed",
    kindOk:
      food.kind === "vague" ? parsed?.status === "ambiguous" : est !== null,
  }
  if (!food.ref) return s
  s.hit =
    est !== null &&
    Math.abs(est.calories - food.ref.kcal) <=
      Math.max(food.ref.kcal * food.tol, 3)
  if (!est) return s
  s.kcalErr = Math.abs(est.calories - food.ref.kcal) / food.ref.kcal
  s.macroErr = mean(
    ["p", "f", "c"].map((k) => Math.abs(est[WIRE[k]] - food.ref[k]))
  )
  s.x = {}
  for (const k of Object.keys(NAME)) {
    if (food.ref[k] === undefined) continue
    const got = est[WIRE[k]]
    s.x[k] =
      got === undefined
        ? { missing: true }
        : {
            got,
            err: Math.abs(got - food.ref[k]),
            ok:
              Math.abs(got - food.ref[k]) <=
              Math.max(food.ref[k] * 0.2, FLOOR[k]),
          }
  }
  return s
}

function mean(xs) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN
}
function quantile(xs, q) {
  const v = [...xs].sort((a, b) => a - b)
  return v.length ? v[Math.min(v.length - 1, Math.floor(q * v.length))] : NaN
}

/** Mean difference per food against the baseline, 95% bootstrap over foods. */
function paired(rows, base, pick) {
  const byFood = (rs) => {
    const m = new Map()
    for (const r of rs) {
      const v = pick(r.s)
      if (v === undefined || Number.isNaN(v)) continue
      m.set(r.food.text, [...(m.get(r.food.text) ?? []), Number(v)])
    }
    return m
  }
  const A = byFood(rows)
  const B = byFood(base)
  const d = [...A.keys()]
    .filter((k) => B.has(k))
    .map((k) => mean(A.get(k)) - mean(B.get(k)))
  if (!d.length) return null
  let seed = 42
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const boots = Array.from({ length: 4000 }, () =>
    mean(d.map(() => d[Math.floor(rnd() * d.length)]))
  )
  return {
    diff: mean(d),
    lo: quantile(boots, 0.025),
    hi: quantile(boots, 0.975),
  }
}

// ── Report ───────────────────────────────────────────────────────────────
function report(run) {
  const rows = run.records.map((r) => {
    const food = run.foods.find((f) => f.text === r.food)
    return { ...r, food, s: score(r, food) }
  })
  const ids = Object.keys(run.variants)
  const of = (id) => rows.filter((r) => r.variant === id)
  const line = (cells) => `| ${cells.join(" | ")} |`
  const table = (head, body) =>
    [line(head), line(head.map(() => "---")), ...body.map(line)].join("\n")
  const pct = (x) => `${(x * 100).toFixed(1)}%`
  const share = (xs) => `${xs.filter(Boolean).length}/${xs.length}`
  const g = (x, d = 1) =>
    x === undefined || Number.isNaN(x) ? "–" : x.toFixed(d)
  const ci = (p, f) => (p ? `${f(p.diff)} (${f(p.lo)} to ${f(p.hi)})` : "–")
  const sign = (f) => (x) =>
    `${x > 0 ? "+" : x < 0 ? "−" : "±"}${f(Math.abs(x))}`
  const scored = (id) => of(id).filter((r) => r.food.ref)

  const out = [
    `# AI fill bench: ${run.name} (${run.startedAt.slice(0, 10)})`,
    "",
    run.mock ? "**MOCK: synthetic replies, the numbers mean nothing.**\n" : "",
    "_Can the AI fill also return fibre, sugar, saturated fat and salt, and does asking for them cost it any quality, time or money?_",
    "",
    "## Setup",
    "",
    table(
      ["", ""],
      [
        ["Run", run.startedAt],
        [
          "Code",
          `${run.git.branch} @ ${run.git.commit}${run.git.dirty ? " (uncommitted changes)" : ""}`,
        ],
        [
          "Model",
          `${MODEL}, thinking LOW, Google Search on, Vertex \`global\` (${run.project}), called from Node`,
        ],
        [
          "Foods",
          `set ${run.foodsVersion}: ${["staple", "branded", "vague"].map((k) => `${run.foods.filter((f) => f.kind === k).length} ${k}`).join(", ")}`,
        ],
        [
          "References",
          "staples from USDA SR Legacy (salt = sodium × 2.5); brands from the label or menu page linked in `scripts/ai-bench/extras-foods.mjs`",
        ],
        ["Rounds", `${run.rounds}, variants in shuffled order per food`],
        [
          "Prices",
          "$0.30 in / $2.50 out per 1M tokens, $14 per 1,000 searches",
        ],
      ]
    ),
    "",
    "## Variants",
    "",
    table(
      ["Variant", "What it does", "Prompt sha"],
      ids.map((id) => [
        `\`${id}\``,
        run.variants[id].describe,
        run.variants[id].sha,
      ])
    ),
    "",
    "## The existing fill",
    "",
    table(
      [
        "Variant",
        "kcal within tolerance",
        "Mean kcal error",
        "Mean P/F/C error",
        "Right kind of reply",
        "Failed",
        "Median time",
        "p90",
        "Searches per fill",
        "Per 1,000 fills",
      ],
      ids.map((id) => {
        const s = of(id).map((r) => r.s)
        const ref = scored(id).map((r) => r.s)
        return [
          `\`${id}\``,
          share(ref.map((x) => x.hit)),
          pct(mean(ref.map((x) => x.kcalErr).filter((x) => x !== undefined))),
          `${g(mean(ref.map((x) => x.macroErr).filter((x) => x !== undefined)))} g`,
          share(s.map((x) => x.kindOk)),
          String(s.filter((x) => x.failed).length),
          `${g(
            quantile(
              s.map((x) => x.ms),
              0.5
            ) / 1000,
            2
          )} s`,
          `${g(
            quantile(
              s.map((x) => x.ms),
              0.9
            ) / 1000,
            2
          )} s`,
          g(mean(s.map((x) => x.queries)), 2),
          `$${g(mean(s.map((x) => x.cost)) * 1000, 2)}`,
        ]
      })
    ),
    "",
    "Right kind of reply: an estimate for staples and brands, a question for vague food.",
    "",
    "### Against `today`",
    "",
    "Mean difference per food, with a 95% bootstrap interval over foods. An interval that excludes zero is a real difference on this food set.",
    "",
    table(
      [
        "Variant",
        "kcal within tolerance",
        "kcal error",
        "P/F/C error",
        "Right kind of reply",
        "Time",
        "Searches",
        "Per 1,000 fills",
      ],
      ids
        .filter((id) => id !== "today")
        .map((id) => {
          const V = of(id)
          const B = of("today")
          return [
            `\`${id}\``,
            ci(
              paired(V, B, (s) => s.hit),
              sign(pct)
            ),
            ci(
              paired(V, B, (s) => s.kcalErr),
              sign(pct)
            ),
            ci(
              paired(V, B, (s) => s.macroErr),
              sign((x) => `${x.toFixed(2)} g`)
            ),
            ci(
              paired(V, B, (s) => s.kindOk),
              sign(pct)
            ),
            ci(
              paired(V, B, (s) => s.ms),
              sign((x) => `${(x / 1000).toFixed(2)} s`)
            ),
            ci(
              paired(V, B, (s) => s.queries),
              sign((x) => x.toFixed(2))
            ),
            ci(
              paired(V, B, (s) => s.cost * 1000),
              sign((x) => `$${x.toFixed(2)}`)
            ),
          ]
        })
    ),
    "",
    "## The extras",
    "",
    `Close enough: within 20% of the reference, or within ${Object.entries(
      FLOOR
    )
      .map(([k, v]) => `${v} g for ${NAME[k].toLowerCase()}`)
      .join(", ")}. A field the model left out counts as wrong.`,
    "",
    table(
      [
        "Variant",
        "",
        "Close enough",
        "Staples",
        "Brands",
        "Mean error",
        "Mean reference",
        "Left out",
      ],
      ids
        .filter((id) => id !== "today")
        .flatMap((id) =>
          Object.keys(NAME).map((k) => {
            const rs = scored(id).filter(
              (r) => r.food.ref[k] !== undefined && r.s.x
            )
            const xs = (kind) =>
              rs
                .filter((r) => !kind || r.food.kind === kind)
                .map((r) => r.s.x[k].ok)
            const d = k === "sa" ? 2 : 1
            return [
              `\`${id}\``,
              NAME[k],
              share(xs()),
              share(xs("staple")),
              share(xs("branded")),
              `${g(mean(rs.map((r) => r.s.x[k].err).filter((e) => e !== undefined)), d)} g`,
              `${g(mean(rs.map((r) => r.food.ref[k])), d)} g`,
              String(rs.filter((r) => r.s.x[k].missing).length),
            ]
          })
        )
    ),
    "",
    "## Per food",
    "",
    "Reference, then each round. Bold is outside the tolerance.",
    "",
  ]
  for (const id of ids) {
    const cols = id === "today" ? [] : Object.keys(NAME)
    out.push(
      `### \`${id}\``,
      "",
      table(
        ["Food", "kcal", ...cols.map((k) => NAME[k]), "Searches"],
        run.foods.map((f) => {
          const rs = of(id).filter((r) => r.food === f)
          const est = rs.map((r) =>
            r.s.status === "confident" || r.s.status === "unsure"
              ? parseMacroFillResponse(r.text).food
              : null
          )
          if (!f.ref)
            return [
              f.text,
              rs.map((r) => r.s.status).join(", "),
              ...cols.map(() => ""),
              rs.map((r) => r.s.queries).join(" "),
            ]
          return [
            f.text,
            `${Math.round(f.ref.kcal)}: ${est.map((e, i) => (e ? (rs[i].s.hit ? Math.round(e.calories) : `**${Math.round(e.calories)}**`) : `**${rs[i].s.status}**`)).join(" ")}`,
            ...cols.map((k) => {
              if (f.ref[k] === undefined) return "–"
              const d = k === "sa" ? 2 : 1
              return `${f.ref[k].toFixed(d)}: ${rs
                .map((r) => {
                  const x = r.s.x?.[k]
                  if (!x) return "·"
                  if (x.missing) return "**none**"
                  return x.ok ? x.got.toFixed(d) : `**${x.got.toFixed(d)}**`
                })
                .join(" ")}`
            }),
            rs.map((r) => r.s.queries).join(" "),
          ]
        })
      ),
      ""
    )
  }
  const errors = rows.filter((r) => r.error)
  if (errors.length)
    out.push(
      "## Failed calls",
      "",
      ...errors.map(
        (r) => `- \`${r.variant}\` ${r.food.text}, round ${r.round}: ${r.error}`
      ),
      ""
    )
  return out.join("\n")
}

// ── Run ──────────────────────────────────────────────────────────────────
const root = join(dirname(fileURLToPath(import.meta.url)), "../..")
if (args.report) {
  const run = JSON.parse(readFileSync(args.report, "utf8"))
  const file = args.report.replace(/runs\/([^/]+)\.json$/, "$1.md")
  if (file === args.report) throw new Error("Pass a file in runs/")
  writeFileSync(file, report(run))
  console.log(file)
  process.exit(0)
}

const git = (...a) =>
  execFileSync("git", ["-C", root, ...a], { encoding: "utf8" }).trim()
const only = args.only?.split(",").map((s) => s.trim())
const foods = await withReferences(
  FOODS.filter((f) => !only || only.includes(f.text))
)
if (!args.mock) vertexToken() // fail before the first call, not on it
const rounds = Number(args.rounds)
const run = {
  name: args.name,
  mock: args.mock,
  startedAt: new Date().toISOString(),
  project: args.project,
  model: MODEL,
  rounds,
  foodsVersion: FOODS_VERSION,
  git: {
    branch: git("rev-parse", "--abbrev-ref", "HEAD"),
    commit: git("rev-parse", "--short", "HEAD"),
    dirty: git("status", "--porcelain", "--untracked-files=no") !== "",
  },
  variants: Object.fromEntries(
    Object.entries(VARIANTS).map(([id, v]) => [
      id,
      {
        describe: v.describe,
        sha: createHash("sha256")
          .update(v.system + JSON.stringify(v.schema))
          .digest("hex")
          .slice(0, 8),
      },
    ])
  ),
  foods,
  records: [],
}
const jobs = []
for (let round = 1; round <= rounds; round++) {
  for (const food of foods) {
    for (const id of Object.keys(VARIANTS).sort(() => Math.random() - 0.5))
      jobs.push({ round, food, id })
  }
}
let done = 0
async function worker() {
  for (let job; (job = jobs.shift());) {
    let reply = await call(VARIANTS[job.id], job.food)
    // Busy or a network drop says nothing about the prompt: try again.
    for (
      let i = 1;
      reply.error && /^(429|5\d\d)|fetch failed/.test(reply.error) && i <= 4;
      i++
    ) {
      await new Promise((r) => setTimeout(r, i * 5000))
      reply = await call(VARIANTS[job.id], job.food)
    }
    run.records.push({
      variant: job.id,
      food: job.food.text,
      round: job.round,
      ...reply,
    })
    if (++done % 25 === 0)
      console.log(`${done} calls done, ${jobs.length} to go`)
  }
}
await Promise.all(Array.from({ length: Number(args.concurrency) }, worker))
run.records.sort((a, b) => a.round - b.round)

const dir = args.mock
  ? mkdtempSync(join(tmpdir(), "extras-bench-"))
  : join(root, "docs/research/ai-bench")
mkdirSync(join(dir, "runs"), { recursive: true })
const stem = `${run.startedAt.slice(0, 10)}-${args.name}`
writeFileSync(join(dir, "runs", `${stem}.json`), JSON.stringify(run, null, 1))
writeFileSync(join(dir, `${stem}.md`), report(run))
console.log(join(dir, `${stem}.md`))
