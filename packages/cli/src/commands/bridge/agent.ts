import fs from "node:fs"
import path from "node:path"

import type { UserMessage } from "./server.js"
import { callBridge, cliInvocation } from "./state.js"

/** Prints the user's next message from the page, or that none came in time */
export const wait = async (opts: { timeout?: string }) => {
  const seconds = Number(opts.timeout) || 110
  const message = await callBridge<UserMessage | { type: "timeout"; pageConnected: boolean }>(`/agent/wait?timeout=${seconds}`, {
    timeoutMs: (seconds + 10) * 1000,
  })
  const cli = cliInvocation()
  if (message.type === "timeout") {
    const page = message.pageConnected ? "" : " The page isn't connected yet: the user may still be connecting."
    return console.log(`No message yet.${page} Run \`${cli} bridge wait\` again to keep listening.`)
  }
  console.log(`The user wrote${message.page ? ` on "${message.page.title}"` : ""}:\n\n${indent(message.text)}\n`)
  if (message.context) console.log(`What they were looking at:\n${JSON.stringify(message.context, null, 2)}\n`)
  console.log(`Answer with \`${cli} bridge say "…"\`, then run \`${cli} bridge wait\` again.`)
}

/** Shows the agent's words in the page's chat, from the arguments or stdin */
export const say = async (words: string[]) => {
  const text = words.length ? words.join(" ") : await readStdin()
  if (!text.trim()) throw new Error("Nothing to say: pass the text, or pipe it in")
  const { delivered } = await callBridge<{ delivered: number }>("/agent/say", { body: { text } })
  console.log(delivered ? "Shown on the page." : "The page isn't connected, so nobody saw that.")
}

/** Prints what the page is showing */
export const view = async () => {
  const { result } = await request("view")
  console.log(JSON.stringify(result, null, 2))
}

/** Writes the page's editable data to a file */
export const pull = async (file: string, opts: { game?: string }) => {
  const games = opts.game
    ?.split(",")
    .map((game) => game.trim())
    .filter(Boolean)
  const { result } = await request("pull", games?.length ? { games } : {})
  const target = path.resolve(file)
  fs.writeFileSync(target, JSON.stringify(result, null, 2) + "\n")
  const rows = (result as { achievements?: unknown[] })?.achievements
  console.log(
    `Wrote ${Array.isArray(rows) ? `${rows.length} rows` : "the page's data"} to ${target}. Edit it, then run \`${cliInvocation()} bridge push ${file}\`.`,
  )
}

/** Sends an edited file back to the page, which applies it as one undo step */
export const push = async (file: string) => {
  const document = JSON.parse(fs.readFileSync(path.resolve(file), "utf8")) as unknown
  const { result } = await request("push", { document })
  const { applied, problems, next } = result as { applied: number; problems: string[]; next?: string }
  console.log(`Applied changes to ${applied} row${applied === 1 ? "" : "s"} on the page.`)
  if (problems.length) console.log(`\nSkipped, fix and push again:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`)
  if (next) console.log(`\n${next}`)
}

/** Narrows what the page shows */
export const show = async (opts: Record<string, string | boolean | undefined>) => {
  const args = Object.fromEntries(Object.entries(opts).filter(([key, value]) => key !== "_" && value !== undefined))
  const { result } = await request("show", args)
  console.log(JSON.stringify(result))
}

/** Runs any op the page offers, with JSON arguments */
export const call = async (op: string, json: string | undefined) => {
  const { result } = await request(op, json ? (JSON.parse(json) as Record<string, unknown>) : {})
  console.log(JSON.stringify(result, null, 2))
}

/** Says whether the page is connected, and what it offers */
export const status = async () => {
  const state = await callBridge<{
    origin: string
    agent: { name: string }
    pageConnected: boolean
    page: { title: string; url: string; ops: string[] } | null
    unread: number
  }>("/agent/status")
  if (!state.pageConnected) return console.log(`The bridge is running for ${state.origin}, but no page is connected.`)
  console.log(`Connected to "${state.page?.title ?? "a Workshop page"}" (${state.page?.url ?? state.origin}).`)
  if (state.page?.ops.length) console.log(`It offers: ${state.page.ops.join(", ")}`)
  if (state.unread) console.log(`${state.unread} message${state.unread === 1 ? "" : "s"} waiting: run \`${cliInvocation()} bridge wait\`.`)
}

/** Asks the page to run one of its ops */
const request = (op: string, args: Record<string, unknown> = {}) =>
  callBridge<{ result: unknown }>("/agent/request", { body: { op, args, timeoutMs: 60_000 }, timeoutMs: 70_000 })

const indent = (text: string) =>
  text
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n")

/** Everything piped in, or nothing when stdin is a terminal */
const readStdin = async () => {
  if (process.stdin.isTTY) return ""
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString("utf8")
}
