import fs from "fs"
import path from "path"

import { findPuzzmoJsonDirs, resolveBundleEntry } from "../vite"

/** A game the index lists */
export type IndexGame = {
  /** Its folder, relative to the Vite root: "." when the root is the game */
  folder: string
  /** Where the dev server serves its page */
  page: string
  name: string
  oneliner: string | null
  slug: string | null
  /** False for a folder with no puzzmo.json, which can't be uploaded to Puzzmo yet */
  hasPuzzmoJSON: boolean
  /** The puzzmo.json's teamID: the Workshop team that owns the game */
  teamID: string | null
  /** The puzzmo.json's teamName, which the CLI writes beside teamID for people reading the file */
  teamName: string | null
  /** Where the dev server serves its app bundle, whose renderThumbnail draws the tile */
  appBundle: string | null
  /** Where the dev server serves its first daily fixture, the puzzle the thumbnail shows */
  fixture: string | null
  /** The ways to open it other than the daily the tile itself opens */
  modes: ModeLink[]
}

export type ModeLink = {
  label: string
  href: string
  /** What the link opens, for its tooltip */
  title: string
  /** Opened on puzzmo.com, not this server */
  external?: true
}

/**
 * Where repeat play's table is. With ?dev, puzzmo.com loads the game from its Dev runtime server (set in the game's
 * Workshop page) for anyone on its team, and from the CDN otherwise
 */
const puzzmoOrigin = "https://www.puzzmo.com"

/** The extensions a fixture can have, as the simulator's fixtures, pool and remixes globs take them */
const fixtureExtensions = new Set([".json", ".txt", ".toml"])

/**
 * The games under a Vite root which have an index.html to open: every folder holding a puzzmo.json, as the simulator
 * finds them, then each folder in `gamesDir` when it's given, puzzmo.json or not. Sorted by name.
 */
export function listGames(root: string, gamesDir?: string): IndexGame[] {
  const dirs = new Set<string>()
  if (fs.existsSync(path.join(root, "puzzmo.json"))) dirs.add(root)
  for (const dir of findPuzzmoJsonDirs(root, 3)) dirs.add(dir)
  if (gamesDir) {
    const parent = path.resolve(root, gamesDir)
    for (const entry of readDir(parent)) {
      if (entry.isDirectory() && !entry.name.startsWith(".")) dirs.add(path.join(parent, entry.name))
    }
  }
  return [...dirs]
    .filter((dir) => fs.existsSync(path.join(dir, "index.html")))
    .map((dir) => readGame(root, dir))
    .sort((a, b) => a.name.localeCompare(b.name))
}

function readGame(root: string, dir: string): IndexGame {
  const folder = posixPath(path.relative(root, dir)) || "."
  const page = folder === "." ? "/" : `/${encodePath(folder)}/`
  const json = readPuzzmoJSON(dir)
  const game = json?.game && typeof json.game === "object" ? (json.game as Record<string, unknown>) : {}
  const slug = text(game.slug)
  const appBundle = resolveBundleEntry(dir, "src/appBundle")
  const fixture = firstFixture(dir)
  return {
    folder,
    page,
    name: text(game.displayName) ?? formatName(path.basename(dir)),
    oneliner: text(game.oneliner),
    slug,
    hasPuzzmoJSON: !!json,
    teamID: text(game.teamID),
    teamName: text(game.teamName),
    appBundle: appBundle && servedPath(root, appBundle),
    fixture: fixture && servedPath(root, fixture),
    modes: modeLinks(dir, page, slug, !!resolveBundleEntry(dir, "src/pmmgBundle")),
  }
}

/**
 * The game's other modes, from the folders the simulator reads them from (see the sdk-puzzle-data doc): repeat play
 * when it has a pool/, each remix by the folders it has, and the table on puzzmo.com when it has a pmmg bundle
 */
export function modeLinks(dir: string, page: string, slug: string | null, hasPmmgBundle: boolean): ModeLink[] {
  const links: ModeLink[] = []
  if (fs.existsSync(path.join(dir, "pool"))) {
    links.push({ label: "Repeat play", href: `${page}?mode=repeatable`, title: "Repeat play, dealing from pool/" })
  }

  const remixesDir = path.join(dir, "remixes")
  const remixes = readDir(remixesDir)
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b))
  for (const remix of remixes) {
    const daily = fs.existsSync(path.join(remixesDir, remix, "fixtures"))
    const pool = fs.existsSync(path.join(remixesDir, remix, "pool"))
    const label = formatName(remix)
    const query = encodeURIComponent(remix)
    if (daily) {
      links.push({
        label: pool ? `${label} daily` : label,
        href: `${page}?remix=${query}`,
        title: `The ${remix} remix's daily, from remixes/${remix}/fixtures/`,
      })
    }
    if (pool) {
      links.push({
        label: daily ? `${label} repeat play` : label,
        href: `${page}?mode=repeatable&remix=${query}`,
        title: `The ${remix} remix in repeat play, dealing from remixes/${remix}/pool/`,
      })
    }
  }

  if (hasPmmgBundle && slug) {
    links.push({
      label: "Puzzmo.com",
      href: `${puzzmoOrigin}/land/${encodeURIComponent(slug)}/play?dev`,
      title: "Repeat play at the table on puzzmo.com, loading the game from its Dev runtime server when you're on its team",
      external: true,
    })
  }
  return links
}

/** A team's name: the puzzmo.json's teamName, else its ID */
export function teamName(teamID: string, named: string | null = null): string {
  return named || teamID.replace(/:team$/, "")
}

/** The team each game belongs to, for its tile, by folder: none when every game with a team has the same one */
export function tileTeams(games: Pick<IndexGame, "folder" | "teamID" | "teamName">[]): Map<string, string> {
  const teams = new Set(games.map((game) => game.teamID).filter((id) => id !== null))
  if (teams.size < 2) return new Map()
  return new Map(games.flatMap((game) => (game.teamID ? [[game.folder, teamName(game.teamID, game.teamName)] as const] : [])))
}

/** The first of the game's daily fixtures, in path order, or null when it has none. Dotfiles are left out, as globs do */
export function firstFixture(dir: string): string | null {
  const files: string[] = []
  const walk = (folder: string) => {
    for (const entry of readDir(folder)) {
      if (entry.name.startsWith(".")) continue
      const file = path.join(folder, entry.name)
      if (entry.isDirectory()) walk(file)
      else if (fixtureExtensions.has(path.extname(entry.name).toLowerCase())) files.push(file)
    }
  }
  const puzzles = path.join(dir, "fixtures", "puzzles")
  walk(puzzles)
  const sorted = files.map((file) => posixPath(path.relative(puzzles, file))).sort()
  return sorted.length ? path.join(puzzles, sorted[0]) : null
}

function readPuzzmoJSON(dir: string): Record<string, unknown> | null {
  try {
    const json: unknown = JSON.parse(fs.readFileSync(path.join(dir, "puzzmo.json"), "utf-8"))
    return json && typeof json === "object" ? (json as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function readDir(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

function text(value: unknown): string | null {
  return typeof value === "string" && value ? value : null
}

function formatName(folder: string): string {
  const words = folder.replace(/-/g, " ")
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const posixPath = (file: string) => file.split(path.sep).join("/")

const encodePath = (file: string) => file.split("/").map(encodeURIComponent).join("/")

/** A file under the Vite root as the address the dev server serves it at */
const servedPath = (root: string, file: string) => `/${encodePath(posixPath(path.relative(root, file)))}`
