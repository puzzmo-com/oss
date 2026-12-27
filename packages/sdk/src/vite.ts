import type { Plugin, ResolvedConfig } from "vite"
import { build } from "vite"
import path from "path"
import fs from "fs"
import { bundleChecks, pageBundleLimits, type BundleLimits } from "./bundleChecks"
import { isGamesIndexPage } from "./gamesIndex/page"
import type { HostContext } from "./types"
import type { HostContextPreset, SimulatorIntegrations } from "./simulator/types"

export { puzzmoPico8, type PuzzmoPico8PluginOptions } from "./pico8/vitePlugin"
export { puzzmoGamesIndex, type PuzzmoGamesIndexOptions } from "./gamesIndex/vitePlugin"

export type PuzzmoSimulatorPluginOptions = {
  /** Whether to auto-start the game after READY (default: true) */
  autoStart?: boolean
  /** Initial collapsed state (default: true) */
  collapsed?: boolean
  /**
   * Glob pattern for fixture files, passed to import.meta.glob which is relative to the closest puzzmo.json. Defaults
   * to `"/fixtures/puzzles/**\/*.{json,toml}"`. Fixtures are loaded as raw strings (any text format works — JSON,
   * TOML, or a custom format) and delivered to the game verbatim, so the game parses them itself. Pass false to disable.
   */
  fixturesGlob?: string | false
  /**
   * Glob pattern for repeat play's pool, relative to the closest puzzmo.json like `fixturesGlob`. Defaults to
   * `"/pool/*\/*.{txt,json,toml}"`, a folder per bucket holding numbered puzzles: the folder `puzzmo repeat-play upload`
   * sends. The simulator starts on one with `?mode=repeatable`, and answers `sdk.requestPuzzle()` from them. Pass false to
   * disable.
   */
  poolGlob?: string | false
  /**
   * Glob pattern for remixes' puzzles, relative to the closest puzzmo.json. Defaults to
   * `"/remixes/**\/*.{txt,json,toml}"`: each remix has its own `remixes/<slug>/fixtures/` and `remixes/<slug>/pool/`,
   * which the simulator opens with `?remix=<slug>`. Pass false to disable.
   */
  remixesGlob?: string | false
  /**
   * Whether READY_DATA carries a play session (default: true). Set to false to run the game the way
   * a host will for a mode with no puzzle. Ignored for games built on an SDK from before runtime contract "1.1".
   */
  session?: boolean
  /**
   * The `hostContext` array the simulator sends in READY_DATA, so host-context-dependent features
   * (embed settings, sandbox mode, mobile layout, …) can be exercised locally. Must be
   * JSON-serializable. Defaults to a single desktop "app" context; the simulator's Host tab can
   * override it at runtime (persisted per-browser, applied on restart).
   *
   * @internal
   */
  hostContext?: HostContext[]
  /**
   * Extra named `hostContext` presets for the simulator's Host tab, alongside the generic
   * built-ins — how a game ships its own scenarios (e.g. crossword's partner-embed toolbar
   * settings). Must be JSON-serializable.
   *
   * @internal
   */
  hostContextPresets?: HostContextPreset[]
  /**
   * Plugin-provided simulator tabs, named rather than passed directly because this config is
   * serialized into a virtual module. Each entry is imported and called with no arguments, so the
   * export must be a `() => SimulatorView` factory — e.g.
   * `{ module: "@puzzmo-com/shared/sdkPlugins", export: "createCollabSimulatorView" }`.
   */
  viewFactories?: { module: string; export: string }[]
}

const simulatorURL = "/@puzzmo-simulator-init.js"
const virtualID = "virtual:puzzmo-simulator"

/** @internal */
export type GameInfo = {
  /** Directory containing the puzzmo.json */
  dir: string
  slug: string
  displayName: string
  /** Vite-root-relative path to app bundle entry, if it exists */
  appBundlePath: string | null
  /** Vite-root-relative path to the pmmg bundle entry, if it exists, for the simulator's Pmmg tab */
  pmmgBundlePath?: string | null
  /** `integrations` from the puzzmo.json, passed to simulator tabs that preview them */
  integrations?: SimulatorIntegrations
}

/**
 * Discover all games from puzzmo.json files under a root directory.
 *
 * @internal
 */
export function discoverGames(viteRoot: string): Map<string, GameInfo> {
  const games = new Map<string, GameInfo>()
  const candidates = findPuzzmoJsonDirs(viteRoot, 3)
  if (fs.existsSync(path.join(viteRoot, "puzzmo.json"))) {
    candidates.unshift(viteRoot)
  }
  for (const dir of candidates) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(dir, "puzzmo.json"), "utf-8"))
      if (!data?.game?.slug) continue
      const integrations = data.integrations && typeof data.integrations === "object" ? data.integrations : undefined
      games.set(data.game.slug, {
        dir,
        slug: data.game.slug,
        displayName: data.game.displayName,
        appBundlePath: viteRootPath(viteRoot, resolveBundleEntry(dir, "src/appBundle")),
        pmmgBundlePath: viteRootPath(viteRoot, resolveBundleEntry(dir, "src/pmmgBundle")),
        integrations,
      })
    } catch {
      // skip invalid files
    }
  }
  return games
}

/**
 * Resolve which game a request belongs to using the referer URL.
 *
 * @internal
 */
export function resolveGameFromReferer(referer: string | undefined, games: Map<string, GameInfo>, viteRoot: string): GameInfo | undefined {
  if (referer) {
    try {
      const refPath = new URL(referer).pathname
      for (const g of games.values()) {
        const relDir = "/" + path.relative(viteRoot, g.dir).split(path.sep).join("/")
        if (refPath.startsWith(relDir + "/") || refPath === relDir) return g
      }
    } catch {
      // ignore malformed referer
    }
  }
  if (games.size === 1) return games.values().next().value
  return undefined
}

/**
 * Generate the virtual module code for the simulator.
 *
 * @internal
 */
export function generateSimulatorCode(options: PuzzmoSimulatorPluginOptions, game: GameInfo | undefined): string {
  const { fixturesGlob: fixturesOpt, poolGlob: poolOpt, remixesGlob: remixesOpt, viewFactories, ...config } = options
  const fixturesGlob = fixturesOpt === false ? null : (fixturesOpt ?? "/fixtures/puzzles/**/*.{json,toml}")
  // The daily's puzzles, then repeat play's and every remix's, each loaded the same way
  const globs = {
    fixtures: fixturesGlob,
    pool: poolOpt === false ? null : (poolOpt ?? "/pool/*/*.{txt,json,toml}"),
    remixes: remixesOpt === false ? null : (remixesOpt ?? "/remixes/**/*.{txt,json,toml}"),
  }

  const lines = [`import { createSimulator } from "@puzzmo/sdk/simulator"`]
  for (const view of viewFactories ?? []) {
    lines.push(`import { ${view.export} } from ${JSON.stringify(view.module)}`)
  }

  // Load puzzles as raw strings so any text format reaches the game verbatim; the game does its own parsing.
  for (const [name, glob] of Object.entries(globs)) {
    if (glob) lines.push(`const ${name} = import.meta.glob(${JSON.stringify(glob)}, { query: "?raw", import: "default", eager: true })`)
  }

  if (game?.appBundlePath) {
    lines.push(`import(${JSON.stringify(game.appBundlePath)}).then(m => {`)
    lines.push(`  if (m.renderThumbnail) globalThis.renderThumbnail = m.renderThumbnail`)
    lines.push(`  if (m.getShareString) globalThis.getShareString = m.getShareString`)
    lines.push(`}).catch(() => {})`)
  }

  const simConfig = {
    ...config,
    ...(game?.slug ? { slug: game.slug } : {}),
    ...(game?.integrations ? { integrations: game.integrations } : {}),
  }
  const configEntries = Object.entries(simConfig).filter(([, v]) => v !== undefined)
  const configParts = configEntries.map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
  for (const [name, glob] of Object.entries(globs)) if (glob) configParts.push(name)
  // Loaded when the Pmmg tab opens, so a game page that never looks at it never imports it
  if (game?.pmmgBundlePath) configParts.push(`pmmgBundle: () => import(${JSON.stringify(game.pmmgBundlePath)})`)
  if (viewFactories?.length) configParts.push(`views: [${viewFactories.map((v) => `${v.export}()`).join(", ")}]`)

  lines.push(`createSimulator({ ${configParts.join(", ")} })`)

  return lines.join("\n")
}

/** Vite plugin that injects the Puzzmo simulator in dev mode and handles OAuth callbacks. */
export function puzzmoSimulator(options: PuzzmoSimulatorPluginOptions = {}): Plugin {
  let games = new Map<string, GameInfo>()
  let viteRoot: string

  return {
    name: "puzzmo-simulator",
    apply: "serve",

    configResolved(config: ResolvedConfig) {
      viteRoot = config.root
      games = discoverGames(viteRoot)

      if (games.size === 0) {
        config.logger.info(`\x1b[33m\x1b[1m  PUZZMO \x1b[22m\x1b[39m\x1b[2m no puzzmo.json files found\x1b[22m`)
      } else {
        const names = [...games.values()].map((g) => `\x1b[36m${g.slug}\x1b[39m`)
        const label = games.size === 1 ? "game" : "games"
        config.logger.info(`\x1b[33m\x1b[1m  PUZZMO \x1b[22m\x1b[39m found ${games.size} ${label}: ${names.join("\x1b[2m, \x1b[22m")}`)
      }
    },

    resolveId(id) {
      if (id === virtualID || id.startsWith(virtualID + "?")) return "\0" + id
    },

    load(id) {
      if (!id.startsWith("\0" + virtualID)) return
      const params = new URLSearchParams(id.split("?")[1] || "")
      const gameSlug = params.get("game")
      const game = gameSlug ? games.get(gameSlug) : games.size === 1 ? games.values().next().value : undefined
      return generateSimulatorCode(options, game)
    },

    configureServer(server) {
      // Re-read puzzmo.json on edit and reload the page so the simulator picks up its changes
      for (const g of games.values()) server.watcher.add(path.join(g.dir, "puzzmo.json"))
      server.watcher.on("change", (file) => {
        if (path.basename(file) !== "puzzmo.json") return
        games = discoverGames(viteRoot)
        for (const mod of server.moduleGraph.idToModuleMap.values()) {
          if (mod.id?.startsWith("\0" + virtualID)) server.moduleGraph.invalidateModule(mod)
        }
        server.ws.send({ type: "full-reload" })
      })

      server.middlewares.use("/oauth/callback", (_req, res) => {
        res.setHeader("Content-Type", "text/html")
        res.end(`<!DOCTYPE html>
<html><head><title>Puzzmo OAuth</title></head>
<body><script>
var params = new URLSearchParams(window.location.search);
var returnUrl = sessionStorage.getItem("oauth_return_url") || "/";
var url = new URL(returnUrl);
params.forEach(function(v, k) { url.searchParams.set(k, v); });
window.location.href = url.toString();
</script></body></html>`)
      })

      // Serve the simulator init module, resolving the game from the referer
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split("?")[0] !== simulatorURL) return next()

        const game = resolveGameFromReferer(req.headers.referer, games, viteRoot)
        const moduleID = virtualID + (game ? `?game=${game.slug}` : "")
        const result = await server.transformRequest(moduleID)
        if (!result) return next()
        res.setHeader("Content-Type", "application/javascript")
        res.end(result.code)
      })
    },

    transformIndexHtml(html) {
      // The games index lists the games rather than being one
      if (isGamesIndexPage(html)) return
      return [
        {
          tag: "script",
          attrs: { type: "module", src: simulatorURL },
          injectTo: "head",
        },
      ]
    },
  }
}

type BundlePluginOptions = {
  /** Entry file for the bundle */
  entry: string
  /** Output file name */
  outputFile: string
  /** Folder the bundle is written to */
  outDir: string
}

function createBundlePlugin(pluginName: string, defaults: BundlePluginOptions, limits: BundleLimits = {}) {
  return (options: Partial<BundlePluginOptions> = {}): Plugin => {
    const { entry, outputFile, outDir } = { ...defaults, ...options }
    const fileName = path.relative(process.cwd(), path.resolve(outDir, outputFile))
    return {
      name: pluginName,
      apply: "build",
      async closeBundle() {
        // If the caller overrode `entry`, honor it as-is. Otherwise try `.js` first, then `.ts`.
        const resolvedEntry = options.entry
          ? path.isAbsolute(entry)
            ? entry
            : path.resolve(process.cwd(), entry)
          : (resolveBundleEntry(process.cwd(), stripBundleExt(entry)) ?? path.resolve(process.cwd(), entry))
        const checks = bundleChecks(fileName, limits)
        try {
          await build({
            configFile: false,
            logLevel: "warn",
            define: bundleDefine,
            plugins: [checks],
            build: {
              lib: {
                entry: resolvedEntry,
                formats: ["es"],
                fileName: () => outputFile,
              },
              outDir,
              emptyOutDir: false,
            },
          })
        } catch (error) {
          // A failed check explains itself, so it goes up alone rather than inside rolldown's stack
          if (checks.api.failure) throw messageOnlyError(`[${pluginName}] ${checks.api.failure}`)
          console.error(`[${pluginName}] build failed:`, error)
          throw error
        }
      },
    }
  }
}

/** Strip the trailing extension from a default entry path so we can probe siblings. */
const stripBundleExt = (p: string) => p.replace(/\.[jt]sx?$/i, "")

/** An absolute file as the path the dev server serves it at, or null for no file */
const viteRootPath = (viteRoot: string, file: string | null) =>
  file ? "/" + path.relative(viteRoot, file).split(path.sep).join("/") : null

/**
 * Returns the absolute path to the first matching extension under `dir`, or null.
 *
 * @internal
 */
export const resolveBundleEntry = (dir: string, baseRelative: string): string | null => {
  // JSX last: a bundle written as JSX still needs the plain entry to win if both somehow exist.
  for (const ext of [".js", ".ts", ".tsx", ".jsx"]) {
    const candidate = path.join(dir, baseRelative + ext)
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

export type AppBundlePluginOptions = {
  /** Entry file for the app bundle (default: `src/appBundle.js`) */
  entry?: string
  /** Output file name (default: `app-bundle.js`) */
  outputFile?: string
}

/**
 * Vite plugin that produces dist/app-bundle.js after the main build for app-level integrations.
 *
 * The bundle exports `renderThumbnail(puzzleString, inputString?, config?)` — a pure renderer
 * returning the SVG and its dimensions (`{ svg, width, height }`), used by the Puzzmo
 * platform for puzzle previews.
 */
export const appBundlePlugin = createBundlePlugin(
  "app-bundle",
  { entry: "src/appBundle.js", outputFile: "app-bundle.js", outDir: "dist" },
  pageBundleLimits("Puzzmo's pages wherever the game's thumbnails show"),
)

export type ServerBundlePluginOptions = {
  /** Entry file for the server bundle (default: `src/serverBundle.js`, or `.ts`) */
  entry?: string
  /** Output file name (default: `server-bundle.js`) */
  outputFile?: string
}

/**
 * Vite plugin that produces dist-server/server-bundle.js after the main build: the game's private
 * server bundle (see `ServerBundle`). It goes in its own folder, never `dist`, so it can't be served to
 * players by mistake; `puzzmo games upload` finds it there and sends it to Puzzmo privately. A repo that
 * builds several games gives each its own `outputFile` and names it in that game's puzzmo.json as
 * `output.serverBundle`, since uploads refuse to send one file for more than one game.
 */
export const serverBundlePlugin = createBundlePlugin("server-bundle", {
  entry: "src/serverBundle.js",
  outputFile: "server-bundle.js",
  outDir: "dist-server",
})

export type PmmgBundlePluginOptions = {
  /** Entry file for the pmmg bundle (default: `src/pmmgBundle.js`, or `.ts`) */
  entry?: string
  /** Output file name (default: `pmmg-bundle.js`) */
  outputFile?: string
}

const buildPmmgBundle = createBundlePlugin(
  "pmmg-bundle",
  { entry: "src/pmmgBundle.js", outputFile: "pmmg-bundle.js", outDir: "dist" },
  pageBundleLimits("Puzzmo's pages for every board at the table"),
)

/**
 * Vite plugins for the game's pmmg bundle (see `PmmgBundle`), such as its boards at the table. After the main build
 * they produce dist/pmmg-bundle.js, which is public and served with the rest of `dist`. In dev, `/pmmg-bundle.js` on
 * the game's dev server is built from source on each request, so a Puzzmo page running with `?dev` draws boards from
 * the code being worked on.
 *
 * Puzzmo imports it from an opaque-origin sandbox, so that one response answers any origin. It's a whole build rather
 * than the dev server's modules, since letting `Origin: null` read those would let any page read the game's source.
 */
export const pmmgBundlePlugin = (options: PmmgBundlePluginOptions = {}): Plugin[] => [
  buildPmmgBundle(options),
  devBundleRoute("pmmg-bundle", "src/pmmgBundle", options.entry),
]

/** The pmmg bundle built as production builds it, as one file's source for the dev route */
export const buildPmmgBundleSource = (entry: string): Promise<string> => buildBundleSource(entry, "pmmg-bundle.js")

export type EditorBundlePluginOptions = {
  /** Entry file for the editor bundle (default: `src/editorBundle.js`) */
  entry?: string
  /** Output file name (default: `editor-bundle.js`) */
  outputFile?: string
}

const buildEditorBundle = createBundlePlugin("editor-bundle", {
  entry: "src/editorBundle.js",
  outputFile: "editor-bundle.js",
  outDir: "dist",
})

/**
 * Vite plugins for the game's editor bundle (see `GameEditorBundle`), which Workshop loads for puzzle validation,
 * importing and editor pages. After the main build they produce dist/editor-bundle.js. In dev, `/editor-bundle.js` on
 * the game's dev server is built from source on each request, so Workshop running with `?dev` (or locally) uses the
 * code being worked on. Like the pmmg bundle, Workshop imports it from an opaque-origin sandbox.
 */
export const editorBundlePlugin = (options: EditorBundlePluginOptions = {}): Plugin[] => [
  buildEditorBundle(options),
  devBundleRoute("editor-bundle", "src/editorBundle", options.entry),
]

/**
 * A dev server route at `/<name>.js` which answers with the bundle built from source, as production builds it.
 *
 * The page importing it is an opaque-origin sandbox, so that one response answers any origin. It's a whole build rather
 * than the dev server's modules, since letting `Origin: null` read those would let any page read the game's source.
 */
const devBundleRoute = (name: string, defaultEntry: string, entryOption: string | undefined): Plugin => ({
  name: `${name}-dev`,
  apply: "serve",
  configureServer(server) {
    const route = new RegExp(`^/${name}\\.js(?:\\?.*)?$`)
    // Requests that arrive while a build runs share it
    let building: Promise<string> | undefined
    server.middlewares.use((req, res, next) => {
      if (!route.test(req.url || "")) return next()
      const entry = entryOption ?? resolveBundleEntry(server.config.root, defaultEntry)
      if (!entry) return next()
      building ??= buildBundleSource(path.resolve(server.config.root, entry), `${name}.js`).finally(() => (building = undefined))
      building.then(
        (code) => {
          res.setHeader("Content-Type", "text/javascript")
          res.setHeader("Access-Control-Allow-Origin", "*")
          res.setHeader("Cache-Control", "no-store")
          res.end(code)
        },
        (error) => {
          server.config.logger.error(`[${name}] build failed: ${error?.message ?? error}`)
          res.statusCode = 500
          res.end()
        },
      )
    })
  },
})

/** A bundle built as production builds it, as one file's source for a dev route */
const buildBundleSource = async (entry: string, fileName: string): Promise<string> => {
  const result = await build({
    configFile: false,
    logLevel: "warn",
    define: bundleDefine,
    build: {
      write: false,
      copyPublicDir: false,
      minify: false,
      sourcemap: "inline",
      lib: { entry, formats: ["es"], fileName: () => fileName },
      // One file, as the route serves only the one
      rolldownOptions: { output: { codeSplitting: false } },
    },
  })
  const outputs = Array.isArray(result) ? result : "output" in result ? [result] : []
  const chunk = outputs.flatMap((output) => output.output).find((file) => file.type === "chunk" && file.isEntry)
  if (!chunk || chunk.type !== "chunk") throw new Error(`Building ${entry} made no bundle`)
  return chunk.code
}

/**
 * Recursively find directories containing puzzmo.json, up to `maxDepth` levels deep.
 *
 * @internal
 */
export const findPuzzmoJsonDirs = (root: string, maxDepth: number, depth = 0): string[] => {
  if (depth >= maxDepth) return []
  const results: string[] = []
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(root, { withFileTypes: true })
  } catch {
    return results
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue
    const dir = path.join(root, entry.name)
    if (fs.existsSync(path.join(dir, "puzzmo.json"))) {
      results.push(dir)
    }
    results.push(...findPuzzmoJsonDirs(dir, maxDepth, depth + 1))
  }
  return results
}

/**
 * Lib mode leaves `process.env.*` for a consumer's bundler to replace, but these bundles are run as-is in browsers and
 * isolates with no `process`, so a dependency's `NODE_ENV` check (immer, reselect, React) would throw on load
 */
const bundleDefine = { "process.env.NODE_ENV": JSON.stringify("production") }

/** An error whose stack is only its message, for a failure the bundler's internals add nothing to */
const messageOnlyError = (message: string) => Object.assign(new Error(message), { stack: message })
