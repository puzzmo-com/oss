import { afterEach, describe, expect, it } from "vitest"
import fs from "fs"
import { createServer as createHttpServer, type Server } from "http"
import type { AddressInfo } from "net"
import os from "os"
import path from "path"
import { createServer, type ViteDevServer } from "vite"

import { puzzmoSimulator } from "../vite"
import { indexPaths, puzzmoGamesIndex } from "./vitePlugin"

const made: string[] = []
let server: ViteDevServer | undefined
let http: Server | undefined
afterEach(async () => {
  http?.close()
  await server?.close()
  server = http = undefined
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

function tree(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "games-index-"))
  made.push(root)
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), content)
  }
  return root
}

/** A dev server for the folder with the index, and the address it answers at */
async function serve(root: string, options: Parameters<typeof puzzmoGamesIndex>[0] = {}): Promise<string> {
  server = await createServer({
    configFile: false,
    root,
    logLevel: "silent",
    plugins: [puzzmoSimulator(), puzzmoGamesIndex(options)],
    server: { middlewareMode: true, ws: false },
  })
  // Bound to the address fetched below: on macOS a wildcard bind loses the port to any server on 127.0.0.1
  http = createHttpServer(server.middlewares).listen(0, "127.0.0.1")
  await new Promise((resolve) => http!.once("listening", resolve))
  return `http://127.0.0.1:${(http.address() as AddressInfo).port}`
}

describe("indexPaths", () => {
  it("answers at / unless the root has a page, then at the games folder when it has none", () => {
    expect([...indexPaths(tree({}), {})]).toEqual(["/", "/index.html"])
    expect([...indexPaths(tree({ "index.html": "" }), {})]).toEqual(["/@puzzmo/games/", "/@puzzmo/games/index.html", "/@puzzmo/games"])
    expect([...indexPaths(tree({}), { gamesDir: "./games/" })]).toEqual(["/", "/index.html", "/games/", "/games/index.html", "/games"])
    expect([...indexPaths(tree({ "games/index.html": "" }), { gamesDir: "games" })]).toEqual(["/", "/index.html"])
    expect([...indexPaths(tree({}), { path: "/all" })]).toEqual(["/all/", "/all/index.html", "/all"])
  })
})

describe("puzzmoGamesIndex", () => {
  it("serves a tile per game, with its modes, thumbnail sources and the footer's links", async () => {
    const root = tree({
      "games/freecell/puzzmo.json": JSON.stringify({ game: { slug: "freecell", displayName: "Free<Cell>" } }),
      "games/freecell/index.html": "",
      "games/freecell/src/appBundle.ts": "",
      "games/freecell/src/pmmgBundle.ts": "",
      "games/freecell/fixtures/puzzles/1.txt": "",
      "games/freecell/pool/1/1.txt": "",
      "games/52-pickup/index.html": "",
    })
    const base = await serve(root, { gamesDir: "games", title: "Prototypes", workshopTeam: "puzzmo" })

    const response = await fetch(`${base}/games/`)
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/html")
    const html = await response.text()
    expect(html).toContain("<title>Prototypes</title>")
    expect(html).toContain("Free&#60;Cell&#62;")
    expect(html).toContain('data-bundle="/games/freecell/src/appBundle.ts" data-fixture="/games/freecell/fixtures/puzzles/1.txt"')
    expect(html).toContain('href="/games/freecell/?mode=repeatable"')
    expect(html).toContain('href="https://www.puzzmo.com/land/freecell/play?dev"')
    expect(html).toContain("No puzzmo.json")
    expect(html).toContain('href="https://workshop.puzzmo.com/dashboard/puzzmo/games"')
    expect(html).toContain('href="https://sdk.puzzmo.com/docs/building/puzzle-data"')
    expect(html).toContain("This server runs @puzzmo/sdk from source")
    // A page like any other, with the server's client, but not the simulator a game's page gets
    expect(html).toContain("/@vite/client")
    expect(html).not.toContain("@puzzmo-simulator-init")
  })

  it("leaves a root with its own page alone", async () => {
    const root = tree({ "index.html": "<!doctype html><title>The game</title>", "puzzmo.json": JSON.stringify({ game: { slug: "solo" } }) })
    const base = await serve(root)
    const game = await (await fetch(`${base}/`)).text()
    expect(game).toContain("The game")
    expect(game).toContain("@puzzmo-simulator-init")
    expect(await (await fetch(`${base}/@puzzmo/games/`)).text()).toContain('<a class="tile-link" href="/">')
  })
})
