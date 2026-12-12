import { spawn } from "node:child_process"
import fs from "node:fs"
import { fileURLToPath } from "node:url"

import { parsePairingCode } from "./protocol.js"
import { serveBridge } from "./server.js"
import { bridgeLogPath, callBridge, clearBridgeState, cliInvocation, isRunning, readBridgeState, writeBridgeState } from "./state.js"

/**
 * Pairs the agent running this with a Workshop page: starts the bridge in the background on the port the page's code
 * names, waits for it to listen, then prints how the agent works with the page. Replaces any bridge already running.
 */
export const connect = async (code: string, opts: { agent?: string }) => {
  const pairing = parsePairingCode(code)
  await stopRunningBridge()

  writeBridgeState({
    ...pairing,
    agent: { name: opts.agent?.trim() || detectAgentName(), cwd: process.cwd() },
    startedAt: new Date().toISOString(),
  })
  const log = fs.openSync(bridgeLogPath, "a")
  const entry = fileURLToPath(new URL("../../index.js", import.meta.url))
  const child = spawn(process.execPath, [entry, "bridge", "serve"], { detached: true, stdio: ["ignore", log, log] })
  child.unref()

  for (let tries = 0; tries < 50; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 100))
    if (child.exitCode !== null) break
    const started = await callBridge<{ origin: string }>("/agent/status", { timeoutMs: 1000 }).catch(() => null)
    if (started) return console.log(instructions(pairing.origin, pairing.port))
  }
  clearBridgeState()
  throw new Error(`The bridge didn't start: is port ${pairing.port} in use? Make a new prompt in Workshop. Its log is ${bridgeLogPath}`)
}

/** Runs the bridge in this process: `connect` starts it in the background with this */
export const serve = () => {
  const state = readBridgeState()
  if (!state) throw new Error("No pairing to serve: run connect with the code from Workshop")
  serveBridge(state)
}

/** Stops the bridge this machine is running, if any */
export const stopRunningBridge = async () => {
  const state = readBridgeState()
  if (!state) return false
  await callBridge("/agent/stop", { body: {}, timeoutMs: 2000 }).catch(() => {})
  if (isRunning(state.pid)) process.kill(state.pid!)
  clearBridgeState()
  return true
}

/** Which agent is running this, from what each sets in its shell; `--agent` says so when none of these match */
const detectAgentName = () => {
  const env = process.env
  if (env.CLAUDECODE) return "Claude Code"
  if (env.CODEX_SANDBOX || env.CODEX_MANAGED_BY_NPM) return "Codex"
  if (env.GEMINI_CLI) return "Gemini CLI"
  if (env.OPENCODE) return "opencode"
  if (env.CURSOR_AGENT) return "Cursor"
  return "a coding agent"
}

/** What the agent needs to know to work with the page, printed once the bridge is up */
const instructions = (origin: string, port: number) => {
  const cli = cliInvocation()
  const commands = [
    [
      "bridge wait",
      "Waits up to ~2 minutes for the user's next message from the page, and prints it with what they were looking at. Run it again whenever nothing came.",
    ],
    ['bridge say "<text>"', "Shows your reply in the page's chat, as markdown. Or pipe the text in on stdin."],
    ["bridge view", "Prints what's on the page: its filters, the selected row, unsaved changes."],
    ["bridge pull <file> [--game <slug>]", 'Writes the page\'s editable data to a JSON file. Its "about" says how to edit it.'],
    ["bridge push <file>", "Applies your edited file on the page as one undo step. Nothing is saved until the user saves."],
    [
      "bridge show [--game <slug>] [--genre <name>] [--concept <key>] [--search <text>]",
      "Narrows the page to what you want the user to look at.",
    ],
    ["bridge stop", "Ends the session."],
  ]
  return [
    `Puzzmo bridge running on 127.0.0.1:${port}, paired with ${origin}.`,
    "",
    'The user now connects from the Workshop page (Safari needs one click on "Open connection window"), which then shows',
    '"Connected to" you. Work with the page through these commands:',
    "",
    ...commands.flatMap(([command, about]) => [`  ${cli} ${command}`, `      ${about}`]),
    "",
    "Work in a loop: wait, then answer with say, then wait again. The page shows the user whether you're listening, and how",
    "long you've been working on their message. When a task will take more than a minute, say a one-line plan first.",
    "For questions about a game, read this repo's code. For sweeping changes: pull, edit the file, push, then say what you",
    "changed and why, as the user reviews it before saving. Start with wait.",
  ].join("\n")
}
