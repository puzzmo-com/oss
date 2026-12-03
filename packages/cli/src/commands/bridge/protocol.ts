// The messages between `puzzmo connect` and a Workshop page. Workshop keeps its own copy in
// apps/workshop.puzzmo.com/src/lib/agentBridge/protocol.ts: the CLI is published on its own.

/** What the bridge streams to the page, one JSON object per line */
export type BridgeEvent =
  | { type: "welcome"; agent: { name: string; cwd: string }; bridgeVersion: number }
  | { type: "request"; id: string; op: string; args: Record<string, unknown> }
  | { type: "say"; text: string }
  | { type: "activity"; activity: AgentActivity }
  | { type: "ping" }

/**
 * What the agent is up to, as far as the bridge can tell from its commands. Times are milliseconds since the epoch, on
 * the same machine as the page. `last` is the op or "say" the agent ran most recently while working.
 */
export type AgentActivity =
  | { state: "listening" }
  | { state: "working"; since: number; lastHeard: number; last: string | null; queued: number }
  | { state: "away"; since: number; queued: number }

/** What the page posts to the bridge */
export type PageMessage =
  | { type: "hello"; page: PageInfo }
  | { type: "message"; text: string; context: unknown }
  | { type: "reply"; id: string; ok: true; result: unknown }
  | { type: "reply"; id: string; ok: false; error: string }

export type PageInfo = { title: string; url: string; ops: string[] }

/** Where the bridge listens, the secret it shares with the page, and the one site allowed to reach it */
export type Pairing = { port: number; secret: string; origin: string }

export const bridgeVersion = 1

/**
 * Reads a pairing code from Workshop: "pzb1." then base64url JSON. Only a Puzzmo Workshop, or one running on this
 * machine, may pair: a code naming any other site would hand it a line into the user's agent.
 */
export const parsePairingCode = (code: string): Pairing => {
  const match = /^pzb1\.([A-Za-z0-9_-]+)$/.exec(code.trim())
  if (!match) throw new Error("That isn't a pairing code from Workshop: it starts with pzb1.")
  let parsed: Partial<Pairing>
  try {
    parsed = JSON.parse(Buffer.from(match[1], "base64url").toString("utf8"))
  } catch {
    throw new Error("The pairing code is damaged: copy it from Workshop again")
  }
  const { port, secret, origin } = parsed
  if (!Number.isInteger(port) || port! < 1024 || port! > 65535) throw new Error("The pairing code's port is out of range")
  if (typeof secret !== "string" || secret.length < 32) throw new Error("The pairing code's secret is too short")
  if (typeof origin !== "string" || !isWorkshopOrigin(origin))
    throw new Error(`The pairing code names ${origin}, which isn't a Puzzmo Workshop`)
  return { port: port!, secret, origin }
}

/** https://*.puzzmo.com, or a Workshop dev server on this machine */
export const isWorkshopOrigin = (origin: string) => {
  try {
    const url = new URL(origin)
    if (url.origin !== origin) return false
    if (url.protocol === "https:") return url.hostname === "puzzmo.com" || url.hostname.endsWith(".puzzmo.com")
    return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")
  } catch {
    return false
  }
}
