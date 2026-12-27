import type { MessagesReceived, MessagesSentFromEmbed } from "../types"
import { parseFixtures } from "./fixtures"
import type { FixtureImports, SimulatorConfig } from "./types"

/**
 * Which way Puzzmo hands the game its puzzles, as `gameReady()` reports it: "puzzle" for a daily, "repeatable" for repeat
 * play. Documented in docs/sdk/sdk-puzzle-data.mdx ("Opening each mode in the simulator"), keep the two in step.
 */
export type SimulatorMode = "puzzle" | "repeatable"

/** Puzzles by folder, then by name: a fixture category or a pool bucket, holding the files' text */
export type PuzzleFolders = Map<string, Map<string, any>>

/** A puzzle named by its folder and its file name without the extension */
export interface PuzzleRef {
  folder: string
  name: string
}

/** What the page's URL asks the simulator to open */
export interface SimulatorURLMode {
  mode: SimulatorMode
  /** `?remix=<slug>`, the remix whose folders to use in place of the game's own */
  remix: string | null
  /** `?puzzle=<folder>/<name>`, the puzzle to start on. The folder is null when only a name was given. */
  puzzle: { folder: string | null; name: string } | null
}

/** Reads `?mode=`, `?remix=` and `?puzzle=` from a page's query string. Anything else in it is left to the game. */
export function readSimulatorMode(search: string, warn: (message: string) => void = console.warn): SimulatorURLMode {
  const params = new URLSearchParams(search)

  const requested = params.get("mode")
  let mode: SimulatorMode = "puzzle"
  if (requested === "repeatable") mode = "repeatable"
  // "daily" is what people call it, "puzzle" is what gameReady() calls it
  else if (requested && requested !== "puzzle" && requested !== "daily")
    warn(`Simulator: ?mode=${requested} isn't a mode, so opening a daily. ?mode=repeatable opens repeat play.`)

  const remix = params.get("remix")?.trim() || null

  const path =
    params
      .get("puzzle")
      ?.trim()
      .replace(/^\/+|\/+$/g, "") || null
  let puzzle: SimulatorURLMode["puzzle"] = null
  if (path) {
    const slash = path.lastIndexOf("/")
    puzzle = slash === -1 ? { folder: null, name: path } : { folder: path.slice(0, slash), name: path.slice(slash + 1) }
  }

  return { mode, remix, puzzle }
}

/** A remix's two folders, holding the same files as the game's own `fixtures/` and `pool/` */
export interface RemixFiles {
  fixtures: FixtureImports
  pool: FixtureImports
}

/** Sorts files globbed from `remixes/` by the remix they belong to: `remixes/<slug>/fixtures/…` and `remixes/<slug>/pool/…` */
export function splitRemixes(files: FixtureImports): Map<string, RemixFiles> {
  const remixes = new Map<string, RemixFiles>()
  for (const [path, file] of Object.entries(files)) {
    const match = path.match(/(?:^|\/)remixes\/([^/]+)\/(fixtures|pool)\/.+$/)
    if (!match) continue
    const [, slug, folder] = match as unknown as [string, string, "fixtures" | "pool"]
    if (!remixes.has(slug)) remixes.set(slug, { fixtures: {}, pool: {} })
    remixes.get(slug)![folder][path] = file
  }
  return remixes
}

/** Where this page's puzzles come from, once the URL has picked a mode and maybe a remix */
export interface PuzzleSources {
  /** The daily's puzzles, from `fixtures/` */
  fixtures: PuzzleFolders | null
  /** Repeat play's pool, from `pool/`. Null for a game that makes its own puzzles. */
  pool: PuzzleFolders | null
  /** What the Ctrl tab's picker chooses between: the fixtures for a daily, the pool for repeat play */
  picker: PuzzleFolders | null
  /** The puzzle `?puzzle=` asked to start on, found in `picker` */
  start: PuzzleRef | null
  /** A pool key's start: "local", or "<remix>:local" in a remix, the way Puzzmo puts a remix's slug before its keys */
  keyPrefix: string
  /** Why the page can't open as asked. The simulator says so instead of booting the game. */
  problem: string | null
}

const folders = (files: FixtureImports | undefined): PuzzleFolders | null =>
  files && Object.keys(files).length ? parseFixtures(files) : null

const refText = (ref: { folder: string | null; name: string }) => (ref.folder ? `${ref.folder}/${ref.name}` : ref.name)

/** Works out which folders a page opens with, from the files the simulator was given and what the URL asks for */
export function puzzleSources(config: Pick<SimulatorConfig, "fixtures" | "pool" | "remixes">, url: SimulatorURLMode): PuzzleSources {
  const keyPrefix = url.remix ? `${url.remix}:local` : "local"
  let fixtures = folders(config.fixtures)
  let pool = folders(config.pool)
  let problem: string | null = null

  if (url.remix) {
    const remixes = splitRemixes(config.remixes ?? {})
    const remix = remixes.get(url.remix)
    fixtures = folders(remix?.fixtures)
    pool = folders(remix?.pool)
    const others = remixes.size ? ` The remixes here are ${[...remixes.keys()].sort().join(", ")}.` : ""
    if (!remix)
      problem = `There's no "${url.remix}" remix: its puzzles go in remixes/${url.remix}/fixtures/ or remixes/${url.remix}/pool/.${others}`
    else if (url.mode === "puzzle" && !fixtures)
      problem = `The ${url.remix} remix is only in repeat play, since it has a pool/ and no fixtures/. Open it with ?mode=repeatable.`
    else if (url.mode === "repeatable" && !pool)
      problem = `The ${url.remix} remix is only a daily, since it has fixtures/ and no pool/. Open it without ?mode=repeatable.`
  }

  const picker = url.mode === "repeatable" ? pool : fixtures
  let start: PuzzleRef | null = null
  if (url.puzzle && !problem) {
    start = findPuzzle(picker, url.puzzle)
    const where = url.mode === "repeatable" ? "pool/" : "fixtures/"
    if (!start) problem = `?puzzle=${refText(url.puzzle)} isn't a puzzle in ${url.remix ? `remixes/${url.remix}/` : ""}${where}`
  }

  return { fixtures, pool, picker, start, keyPrefix, problem }
}

/** Finds a puzzle by folder and name, or by name alone in the first folder that has it. The name may keep its extension. */
export function findPuzzle(source: PuzzleFolders | null, want: { folder: string | null; name: string }): PuzzleRef | null {
  if (!source) return null
  const names = [want.name, want.name.replace(/\.[^.]+$/, "")]
  const searched = want.folder === null ? [...source.keys()].sort() : [want.folder]
  for (const folder of searched) {
    const name = names.find((candidate) => source.get(folder)?.has(candidate))
    if (name !== undefined) return { folder, name }
  }
  return null
}

/**
 * Answers `REQUEST_PUZZLE` the way Puzzmo draws from a pool: from the buckets asked for (all of them when none are),
 * avoiding the keys in `exclude` until every puzzle has been played. A key is `<prefix>/<bucket>/<name>`.
 */
export function drawPuzzle(
  source: PuzzleFolders,
  keyPrefix: string,
  request: MessagesSentFromEmbed["REQUEST_PUZZLE"],
  where: string,
  random: () => number = Math.random,
): MessagesReceived["PUZZLE_DATA"] {
  const buckets = request.buckets?.length ? request.buckets : [...source.keys()].sort()
  const missing = buckets.find((bucket) => !source.get(bucket)?.size)
  if (missing !== undefined) return { nonce: request.nonce, error: `There's no "${missing}" bucket in ${where}`, failed: true }
  if (!buckets.length) return { nonce: request.nonce, error: `There are no puzzles in ${where}`, failed: true }

  const puzzles = buckets.flatMap((bucket) =>
    [...source.get(bucket)!].map(([name, puzzle]) => ({ key: `${keyPrefix}/${bucket}/${name}`, puzzle: String(puzzle) })),
  )
  const unplayed = puzzles.filter(({ key }) => !request.exclude?.includes(key))
  const from = unplayed.length ? unplayed : puzzles
  const pick = from[Math.min(from.length - 1, Math.floor(random() * from.length))]
  return { nonce: request.nonce, puzzle: pick }
}

/** The pool key for a puzzle picked in the Ctrl tab */
export const poolKey = (keyPrefix: string, ref: PuzzleRef) => `${keyPrefix}/${ref.folder}/${ref.name}`

/**
 * What the simulator's header says it opened, or null for the plain daily it opens with no query: "Repeat play",
 * "Daily · short-deck", "Repeat play · short-deck".
 */
export function modeLabel(url: SimulatorURLMode): string | null {
  if (url.mode === "puzzle" && !url.remix) return null
  return [url.mode === "repeatable" ? "Repeat play" : "Daily", url.remix].filter(Boolean).join(" · ")
}

/**
 * Keeps each mode's and remix's picked puzzle apart in localStorage, so opening repeat play doesn't lose the daily that
 * was picked. The plain daily keeps the unscoped keys it always had.
 */
export function selectionScope(url: SimulatorURLMode): string {
  if (url.mode === "puzzle" && !url.remix) return ""
  return [url.mode, url.remix].filter(Boolean).join(":")
}
