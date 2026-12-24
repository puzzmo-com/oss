import fs from "node:fs"
import path from "node:path"

import { addRepeatPlayPuzzles } from "../queries/repeatPlay.js"
import { toBatches } from "../util/batches.js"
import { sourceToURL, tokenHelp } from "../util/config.js"
import { findTokenForGame } from "../util/tokenForGame.js"

type RepeatPlayUploadOptions = {
  game: string
  /** The pool version the puzzles go in, new or existing */
  poolVersion: string
  /** Check the folder without uploading any of it */
  dryRun?: boolean
}

type Bucket = { name: string; puzzles: string[] }

// These match the API's own limits
const maxBatchCount = 500
const maxPuzzleBytes = 100_000
const namePattern = /^[A-Za-z0-9_-]{1,40}$/

/**
 * CLI command: puzzmo repeat-play upload <dir> --game <slug> --pool-version <version> — adds a folder of puzzles to a
 * repeat play pool. It always sends the whole folder: the API leaves puzzles it already has alone and refuses changed
 * ones, so the same command finishes an upload that stopped partway, or adds to a folder that has grown.
 */
export const repeatPlayUpload = async (dir: string, options: RepeatPlayUploadOptions) => {
  const { game, poolVersion, dryRun } = options
  const { buckets, problems } = readBuckets(dir)
  if (!namePattern.test(poolVersion)) problems.unshift("--pool-version is up to 40 letters, numbers, - and _")
  if (problems.length) {
    for (const problem of problems) console.error(`FAIL ${problem}`)
    console.error("\nNothing was uploaded.")
    process.exit(1)
  }

  const total = buckets.reduce((sum, { puzzles }) => sum + puzzles.length, 0)
  const folderCounts = Object.fromEntries(buckets.map(({ name, puzzles }) => [name, puzzles.length]))
  if (dryRun) {
    console.log(`Found ${total} puzzles for ${poolVersion} (${describeCounts(folderCounts)}). Nothing was uploaded (--dry-run).`)
    return
  }

  const entry = await findTokenForGame(game)
  if (!entry) {
    console.error(`None of your saved tokens can manage a game with the slug "${game}".\n${tokenHelp}`)
    process.exit(1)
  }

  let sent = 0
  let counts: Record<string, number> = {}
  try {
    for (const { name, puzzles } of buckets) {
      let from = 1
      for (const batch of toBatches(puzzles, maxBatchCount)) {
        const variables = { token: entry.token, gameSlug: game, poolVersion, bucket: name, from, puzzles: batch }
        counts = await addRepeatPlayPuzzles(sourceToURL(entry.source), variables)
        from += batch.length
        sent += batch.length
        console.log(`  ${sent}/${total} (${poolVersion}/${name})`)
      }
    }
  } catch (error) {
    console.error(`Stopped after ${sent} of ${total} puzzles: ${error instanceof Error ? error.message : error}`)
    console.error("Once that's sorted, run the same command again. Puzzles already stored are left alone.")
    process.exit(1)
  }

  console.log(`${poolVersion} now holds ${describeCounts(counts)}.`)
  console.log(`To deal players from it, switch to ${poolVersion} on the game's Repeat play page in Workshop, even if it's on it already.`)
}

/** Reads `<dir>/<bucket>/<n>.txt`, in number order, with everything that would stop part of the upload listed up front */
const readBuckets = (dir: string): { buckets: Bucket[]; problems: string[] } => {
  const root = path.resolve(dir)
  const names = listDir(root, (entry) => entry.isDirectory()).sort()
  if (!names.length)
    return { buckets: [], problems: [`No bucket folders in ${dir}. Puzzles go in a folder per bucket, such as easy/1.txt`] }

  const problems: string[] = []
  const buckets = names.map((name) => {
    if (!namePattern.test(name)) problems.push(`${name}/ has to be named with up to 40 letters, numbers, - and _`)

    const files = listDir(path.join(root, name), (entry) => entry.isFile())
    const unnumbered = files.filter((file) => !/^\d+(\.\w+)?$/.test(file))
    const numbered = files.filter((file) => !unnumbered.includes(file)).sort((a, b) => parseInt(a) - parseInt(b))
    const gap = numbered.findIndex((file, i) => parseInt(file) !== i + 1)
    if (unnumbered.length) problems.push(`${name}/${unnumbered[0]} isn't named with its number, such as 1.txt`)
    else if (!files.length) problems.push(`${name}/ has no puzzles in it`)
    else if (gap !== -1)
      problems.push(`${name}/ has to run from 1 with no gaps or repeats, but has ${numbered[gap]} where ${gap + 1} should be`)

    const puzzles = numbered.map((file) => fs.readFileSync(path.join(root, name, file), "utf-8"))
    puzzles.forEach((puzzle, i) => {
      if (!puzzle.trim() || puzzle.includes("\0") || Buffer.byteLength(puzzle) > maxPuzzleBytes)
        problems.push(`${name}/${numbered[i]} is empty, binary or over ${maxPuzzleBytes / 1000}KB`)
    })
    return { name, puzzles }
  })
  return { buckets, problems }
}

/** The names of a folder's entries that match, leaving out hidden ones. Empty when the folder isn't there */
const listDir = (dir: string, matches: (entry: fs.Dirent) => boolean) => {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith(".") && matches(entry))
    .map((entry) => entry.name)
}

/** e.g. `easy: 1388, hard: 804` */
const describeCounts = (counts: Record<string, number>) =>
  Object.entries(counts)
    .map(([bucket, count]) => `${bucket}: ${count}`)
    .join(", ")
