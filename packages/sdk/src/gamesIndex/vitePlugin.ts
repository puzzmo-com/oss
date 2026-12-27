import type { Plugin } from "vite"
import fs from "fs"
import path from "path"

import { listGames } from "./games"
import { indexPage, type IndexPageOptions } from "./page"

export type PuzzmoGamesIndexOptions = {
  /**
   * A folder, relative to the Vite root, whose subfolders are games: each one with an index.html is listed, with or
   * without a puzzmo.json. The index always lists the folders holding a puzzmo.json, as `puzzmoSimulator` finds them,
   * so this is only needed for games which don't have one yet. Its own address serves the index too, unless it has an
   * index.html.
   */
  gamesDir?: string
  /** Where the index is served (default: `/`, or `/@puzzmo/games/` when the Vite root has an index.html of its own) */
  path?: string
  /** The page's title (default: `Games`) */
  title?: string
  /**
   * The Workshop team whose pages the footer links to, by the slug in its Workshop address
   * (`workshop.puzzmo.com/dashboard/<slug>`). Without it, the footer links to Workshop's dashboard, which opens on the
   * team you last used.
   */
  workshopTeam?: string
}

/**
 * Vite plugin for a repo with several games: a dev-only page listing every game, laid out like Workshop's games page
 * and coloured by its default themes. Each tile shows the game's thumbnail, drawn in the browser by its app bundle's
 * `renderThumbnail` from its first daily fixture, and links to each way to open it: the daily, repeat play when it has
 * a `pool/`, each remix by the folders it has, and the table on puzzmo.com when it has a pmmg bundle. The footer links
 * to Workshop and the SDK's docs.
 *
 * ```ts
 * plugins: [puzzmoSimulator(), puzzmoGamesIndex({ gamesDir: "games" })]
 * ```
 */
export function puzzmoGamesIndex(options: PuzzmoGamesIndexOptions = {}): Plugin {
  let root: string
  let paths: Set<string>

  return {
    name: "puzzmo-games-index",
    apply: "serve",

    configResolved(config) {
      root = config.root
      paths = indexPaths(root, options)
    },

    configureServer(server) {
      const page: IndexPageOptions = { title: options.title ?? "Games", workshopTeam: options.workshopTeam, sdkVersion }
      const [first] = paths
      if (first !== "/") {
        server.httpServer?.once("listening", () => {
          server.config.logger.info(`\x1b[33m\x1b[1m  PUZZMO \x1b[22m\x1b[39m games index at \x1b[36m${first}\x1b[39m`)
        })
      }

      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? ""
        if (!paths.has(url.split("?")[0])) return next()
        try {
          // Listed on each load, so a game added while the server runs shows on the next one. The page goes through
          // the server's HTML transforms like any other, since an app bundle can need what a plugin adds to pages,
          // such as @vitejs/plugin-react's preamble for a thumbnail written in JSX
          const html = await server.transformIndexHtml(url, indexPage(listGames(root, options.gamesDir), page))
          res.setHeader("Content-Type", "text/html")
          res.setHeader("Cache-Control", "no-store")
          res.end(html)
        } catch (error) {
          next(error)
        }
      })
    },
  }
}

/**
 * The addresses the index answers at: `path`, or `/` unless the Vite root has a page of its own, then the games
 * folder's when it has none
 */
export function indexPaths(root: string, options: Pick<PuzzmoGamesIndexOptions, "path" | "gamesDir">): Set<string> {
  const base = options.path ?? (fs.existsSync(path.join(root, "index.html")) ? "/@puzzmo/games/" : "/")
  const paths = folderPaths(base)
  const gamesDir = options.gamesDir?.replace(/^\.?\/+|\/+$/g, "")
  if (gamesDir && !fs.existsSync(path.join(root, gamesDir, "index.html"))) {
    for (const address of folderPaths(`/${gamesDir}/`)) paths.add(address)
  }
  return paths
}

/** A folder's address with and without its trailing slash, and its index.html */
function folderPaths(address: string): Set<string> {
  const folder = address.endsWith("/") ? address : `${address}/`
  const paths = new Set([folder, `${folder}index.html`])
  if (folder !== "/") paths.add(folder.slice(0, -1))
  return paths
}

/** The SDK's version, which its build writes in (vite.config.ts), so it's missing when the plugin runs from source */
declare const __PUZZMO_SDK_VERSION__: string | undefined
const sdkVersion = typeof __PUZZMO_SDK_VERSION__ === "string" ? __PUZZMO_SDK_VERSION__ : null
