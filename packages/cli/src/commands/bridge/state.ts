import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import type { Pairing } from "./protocol.js"

/** What `puzzmo connect` leaves for the bridge it starts, and for the `puzzmo bridge` commands that talk to it */
export type BridgeState = Pairing & {
  agent: { name: string; cwd: string }
  /** Set by the bridge once it's listening */
  pid?: number
  startedAt: string
}

const statePath = path.join(os.homedir(), ".puzzmo", "bridge.json")
export const bridgeLogPath = path.join(os.homedir(), ".puzzmo", "bridge.log")

/** The running bridge's state, or null when none was started */
export const readBridgeState = (): BridgeState | null => {
  try {
    return JSON.parse(fs.readFileSync(statePath, "utf8")) as BridgeState
  } catch {
    return null
  }
}

/** Writes the state where only this user can read it: it holds the secret */
export const writeBridgeState = (state: BridgeState) => {
  fs.mkdirSync(path.dirname(statePath), { recursive: true })
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 })
}

export const clearBridgeState = () => fs.rmSync(statePath, { force: true })

/** Whether a process is still running */
export const isRunning = (pid: number | undefined) => {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Calls the running bridge as the agent, throwing with what to do when there isn't one */
export const callBridge = async <T>(route: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> => {
  const state = readBridgeState()
  if (!state) throw new Error(`No bridge is running. Ask the user for the prompt in Workshop, which runs \`${cliInvocation()} connect\`.`)
  let response: Response
  try {
    response = await fetch(`http://127.0.0.1:${state.port}${route}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: { authorization: `Bearer ${state.secret}`, "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(init.timeoutMs ?? 120_000),
    })
  } catch {
    throw new Error(`The bridge isn't answering on 127.0.0.1:${state.port}. Ask the user for a fresh prompt from Workshop.`)
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) throw new Error(data.error ?? `The bridge answered ${response.status}`)
  return data
}

/** How the user ran this CLI, so the commands it suggests run the same one */
export const cliInvocation = () => {
  const entry = process.argv[1] ?? ""
  if (entry.includes(`${path.sep}_npx${path.sep}`)) return "npx @puzzmo/cli@latest"
  if (entry.endsWith(path.join("packages", "cli", "lib", "index.js"))) return `node ${entry}`
  return "puzzmo"
}
