import { randomUUID, timingSafeEqual } from "node:crypto"
import http from "node:http"

import { type AgentActivity, type BridgeEvent, bridgeVersion, type PageInfo, type PageMessage } from "./protocol.js"
import { type BridgeState, writeBridgeState } from "./state.js"

/** A message the user sent from the page, waiting for the agent's `wait` */
export type UserMessage = { type: "message"; text: string; context: unknown; page: PageInfo | null; at: string }

const maxBody = 20 * 1024 * 1024
const idleLimitMs = 12 * 60 * 60 * 1000

/**
 * The bridge between a Workshop page and the user's agent. It listens on 127.0.0.1 only and answers only its own
 * Host, the paired Workshop's origin (or its own, for the connection window), and requests carrying the secret.
 * The page holds a stream open for the agent's requests and words; the agent's commands are short HTTP calls.
 */
export const serveBridge = (state: BridgeState) => {
  const ownOrigin = `http://127.0.0.1:${state.port}`
  const secret = Buffer.from(state.secret)
  const streams = new Set<http.ServerResponse>()
  const waiting = new Map<string, (reply: Extract<PageMessage, { type: "reply" }>) => void>()
  const inbox: UserMessage[] = []
  const waiters = new Set<(message: UserMessage) => void>()
  let page: PageInfo | null = null
  let lastActive = Date.now()

  const broadcast = (event: BridgeEvent) => {
    for (const stream of streams) stream.write(JSON.stringify(event) + "\n")
  }
  const welcome: BridgeEvent = { type: "welcome", agent: state.agent, bridgeVersion }

  // The agent is working from when it takes a message until it next waits
  let working: { since: number; last: string | null } | null = null
  let awaySince = Date.now()
  let lastHeard = Date.now()
  const activity = (): AgentActivity => {
    if (waiters.size) return { state: "listening" }
    if (working) return { state: "working", since: working.since, lastHeard, last: working.last, queued: inbox.length }
    return { state: "away", since: awaySince, queued: inbox.length }
  }
  const activityEvent = (): BridgeEvent => ({ type: "activity", activity: activity() })
  const announce = () => broadcast(activityEvent())
  const heard = (last?: string) => {
    lastHeard = Date.now()
    if (working && last) working.last = last
  }
  const tookMessage = () => {
    working = { since: Date.now(), last: null }
  }

  const server = http.createServer(async (req, res) => {
    lastActive = Date.now()
    const url = new URL(req.url ?? "/", ownOrigin)
    const origin = req.headers.origin

    // A page elsewhere could point a hostname it owns at 127.0.0.1; only our own address gets an answer
    if (req.headers.host !== `127.0.0.1:${state.port}` && req.headers.host !== `localhost:${state.port}`)
      return json(res, 421, { error: "Wrong host" })
    if (origin && origin !== state.origin && origin !== ownOrigin)
      return json(res, 403, { error: "This bridge is paired with another site" })
    if (origin === state.origin) {
      res.setHeader("access-control-allow-origin", origin)
      res.setHeader("vary", "origin")
      res.setHeader("access-control-allow-headers", "authorization, content-type")
      res.setHeader("access-control-allow-methods", "GET, POST")
      res.setHeader("access-control-max-age", "600")
      // Chrome's preflight for a public page reaching a private address
      if (req.headers["access-control-request-private-network"]) res.setHeader("access-control-allow-private-network", "true")
    }
    if (req.method === "OPTIONS") return res.writeHead(204).end()

    // The connection window holds no secret until the page's link hands it one in the fragment
    if (req.method === "GET" && url.pathname === "/connect") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" })
      return res.end(connectionWindowHTML(state.origin))
    }

    const given = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer /, ""))
    if (given.length !== secret.length || !timingSafeEqual(given, secret)) return json(res, 401, { error: "Wrong or missing secret" })

    try {
      const route = `${req.method} ${url.pathname}`
      switch (route) {
        case "GET /page/health":
          return json(res, 200, { ok: true })

        case "GET /page/stream": {
          res.writeHead(200, { "content-type": "application/x-ndjson", "cache-control": "no-store" })
          res.write(JSON.stringify(welcome) + "\n")
          res.write(JSON.stringify(activityEvent()) + "\n")
          streams.add(res)
          const ping = setInterval(() => res.write(JSON.stringify({ type: "ping" }) + "\n"), 15_000)
          req.on("close", () => {
            clearInterval(ping)
            streams.delete(res)
          })
          return
        }

        case "POST /page/send": {
          const message = (await readJSON(req)) as PageMessage
          if (message.type === "hello") {
            page = message.page
            broadcast(welcome)
            announce()
          } else if (message.type === "message") {
            const userMessage: UserMessage = { ...message, page, at: new Date().toISOString() }
            const waiter = waiters.values().next().value
            if (waiter) waiter(userMessage)
            else inbox.push(userMessage)
            announce()
          } else if (message.type === "reply") waiting.get(message.id)?.(message)
          return json(res, 200, { ok: true })
        }

        case "GET /agent/wait": {
          heard()
          working = null
          const queued = inbox.shift()
          if (queued) {
            tookMessage()
            announce()
            return json(res, 200, queued)
          }
          const seconds = Math.min(600, Math.max(1, Number(url.searchParams.get("timeout")) || 110))
          const message = await new Promise<UserMessage | null>((resolve) => {
            const timer = setTimeout(() => done(null), seconds * 1000)
            const done = (value: UserMessage | null) => {
              if (!waiters.delete(done)) return
              clearTimeout(timer)
              if (value) tookMessage()
              else if (!waiters.size) awaySince = Date.now()
              resolve(value)
            }
            waiters.add(done)
            announce()
            req.on("close", () => {
              done(null)
              announce()
            })
          })
          announce()
          return json(res, 200, message ?? { type: "timeout", pageConnected: streams.size > 0 })
        }

        case "POST /agent/request": {
          const { op, args, timeoutMs } = (await readJSON(req)) as { op: string; args?: Record<string, unknown>; timeoutMs?: number }
          heard(op)
          announce()
          if (!streams.size) return json(res, 409, { error: "The Workshop page isn't connected. Ask the user to open it and connect." })
          const id = randomUUID()
          const reply = await new Promise<Extract<PageMessage, { type: "reply" }> | null>((resolve) => {
            const timer = setTimeout(() => resolve(null), Math.min(timeoutMs ?? 60_000, 300_000))
            waiting.set(id, (message) => {
              clearTimeout(timer)
              resolve(message)
            })
            broadcast({ type: "request", id, op, args: args ?? {} })
          })
          waiting.delete(id)
          if (!reply) return json(res, 504, { error: `The page didn't answer "${op}" in time. Is its tab still open?` })
          return reply.ok ? json(res, 200, { result: reply.result }) : json(res, 422, { error: reply.error })
        }

        case "POST /agent/say": {
          const { text } = (await readJSON(req)) as { text: string }
          heard("say")
          broadcast({ type: "say", text: String(text) })
          announce()
          return json(res, 200, { delivered: streams.size })
        }

        case "GET /agent/status":
          return json(res, 200, { origin: state.origin, agent: state.agent, pageConnected: streams.size > 0, page, unread: inbox.length })

        case "POST /agent/stop":
          json(res, 200, { stopped: true })
          return shutDown()

        default:
          return json(res, 404, { error: `No ${route}` })
      }
    } catch (error) {
      return json(res, 400, { error: error instanceof Error ? error.message : String(error) })
    }
  })

  const shutDown = () => {
    for (const stream of streams) stream.end()
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 1000).unref()
  }

  // A forgotten bridge goes away by itself
  setInterval(() => {
    if (!streams.size && Date.now() - lastActive > idleLimitMs) shutDown()
  }, 60_000).unref()

  server.listen(state.port, "127.0.0.1", () => {
    writeBridgeState({ ...state, pid: process.pid })
    console.log(`Bridge listening on ${ownOrigin} for ${state.origin}`)
  })
  server.on("error", (error) => {
    console.error(`Bridge failed: ${error.message}`)
    process.exit(1)
  })
  return server
}

/** Sends a JSON answer */
const json = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json" })
  res.end(JSON.stringify(body))
}

/** A request's JSON body, refusing one over the limit */
const readJSON = async (req: http.IncomingMessage) => {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > maxBody) throw new Error("Too big")
    chunks.push(chunk as Buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as unknown
}

/**
 * The small window Safari needs: it's on http://127.0.0.1, so it can reach the bridge, and as a top-level window it
 * isn't mixed content. It relays between the bridge and the Workshop page that opened it with postMessage.
 */
const connectionWindowHTML = (workshopOrigin: string) => `<!doctype html>
<meta charset="utf-8">
<title>Puzzmo agent bridge</title>
<style>
  body { font: 14px/1.5 system-ui, sans-serif; margin: 24px; color: #222; background: #fafaf7 }
  h1 { font-size: 16px; margin: 0 0 8px }
  p { margin: 0 0 8px; color: #555 }
</style>
<h1>Puzzmo agent bridge</h1>
<p id="status">Connecting…</p>
<p>Keep this window open while you work: minimise it if you like. Close it to disconnect.</p>
<script>
  const WORKSHOP = ${JSON.stringify(workshopOrigin)};
  const statusEl = document.getElementById("status");
  const setStatus = (text) => { statusEl.textContent = text };
  // The page hands the secret over in the fragment; keep it for a reload of this window, and off the address bar
  const secret = location.hash.slice(1) || sessionStorage.getItem("secret") || "";
  sessionStorage.setItem("secret", secret);
  history.replaceState(null, "", location.pathname);
  const headers = { authorization: "Bearer " + secret };
  const toPage = (message) => window.opener && window.opener.postMessage(message, WORKSHOP);

  window.addEventListener("message", (event) => {
    if (event.origin !== WORKSHOP || event.source !== window.opener) return;
    if (event.data && event.data.type === "bridge:send")
      fetch("/page/send", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(event.data.message) }).catch(() => {});
  });

  // Said again and again, so a reloaded Workshop page can pick this window back up
  toPage({ type: "bridge:hello" });
  setInterval(() => toPage({ type: "bridge:hello" }), 1500);

  (async () => {
    for (;;) {
      try {
        const response = await fetch("/page/stream", { headers });
        if (response.status === 401) {
          setStatus("This window's pairing is out of date. Start again from Workshop.");
          toPage({ type: "bridge:lost", reason: "The pairing is out of date: make a new one" });
          return;
        }
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffered = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffered += value;
          const lines = buffered.split("\\n");
          buffered = lines.pop();
          for (const line of lines) {
            if (!line.trim()) continue;
            const event = JSON.parse(line);
            if (event.type === "welcome") setStatus("Connected to " + event.agent.name + ".");
            toPage({ type: "bridge:event", event });
          }
        }
      } catch {}
      setStatus("Lost the bridge, trying again…");
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  })();
</script>
`
