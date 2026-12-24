import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { addRepeatPlayPuzzles } from "../queries/repeatPlay.js"
import { findTokenForGame } from "../util/tokenForGame.js"
import { repeatPlayUpload } from "./repeatPlay.js"

vi.mock("../queries/repeatPlay.js", () => ({ addRepeatPlayPuzzles: vi.fn() }))
vi.mock("../util/tokenForGame.js", () => ({ findTokenForGame: vi.fn() }))

const options = { game: "my-game", poolVersion: "v1" }
const tempDirs: string[] = []
let output: string[] = []

beforeEach(() => {
  output = []
  const counts: Record<string, number> = {}
  vi.mocked(addRepeatPlayPuzzles)
    .mockReset()
    .mockImplementation(async (_apiURL, { bucket, from, puzzles }) => {
      counts[bucket] = from + puzzles.length - 1
      return { ...counts }
    })
  vi.mocked(findTokenForGame).mockReset().mockResolvedValue({ source: "api.puzzmo.com", token: "pzt-test" })
  vi.spyOn(process, "exit").mockImplementation((code) => {
    throw new Error(`process.exit(${code})`)
  })
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void output.push(args.join(" ")))
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => void output.push(args.join(" ")))
})

afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe(repeatPlayUpload.name, () => {
  it("sends each bucket in number order, in batches that say where they start", async () => {
    const easy = Object.fromEntries(Array.from({ length: 1201 }, (_, i) => [`easy/${i + 1}.txt`, `easy ${i + 1}`]))
    const dir = makePool({ ...easy, "hard/1.txt": "hard 1", "hard/2.txt": "hard 2", ".DS_Store": "", "README.md": "notes" })

    await repeatPlayUpload(dir, options)

    expect(sent().map(({ bucket, from, puzzles }) => [bucket, from, puzzles.length])).toEqual([
      ["easy", 1, 500],
      ["easy", 501, 500],
      ["easy", 1001, 201],
      ["hard", 1, 2],
    ])
    expect(sent().flatMap(({ puzzles }) => puzzles)).toEqual([...Object.values(easy), "hard 1", "hard 2"])
    expect(sent()[0]).toMatchObject({ token: "pzt-test", gameSlug: "my-game", poolVersion: "v1" })
    expect(output.join("\n")).toContain("v1 now holds easy: 1201, hard: 2.")
  })

  it("splits batches by size too, as the API takes 1MiB a request", async () => {
    const big = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`1/${i + 1}.txt`, "x".repeat(99_000)]))

    await repeatPlayUpload(makePool(big), options)

    expect(sent().map(({ from, puzzles }) => [from, puzzles.length])).toEqual([
      [1, 9],
      [10, 9],
      [19, 2],
    ])
  })

  it.each([
    ["a gap in the numbers", { "easy/1.txt": "a", "easy/3.txt": "c" }, "has 3.txt where 2 should be"],
    ["a number used twice", { "easy/1.txt": "a", "easy/01.txt": "b" }, "where 2 should be"],
    ["a file with no number", { "easy/1.txt": "a", "easy/notes.txt": "b" }, "easy/notes.txt isn't named with its number"],
    ["an empty puzzle", { "easy/1.txt": "a", "easy/2.txt": " \n" }, "easy/2.txt is empty"],
    ["a puzzle that's too big", { "easy/1.txt": "x".repeat(100_001) }, "over 100KB"],
    ["a bucket name the API refuses", { "very easy/1.txt": "a" }, "very easy/ has to be named"],
    ["versions of pools in place of buckets", { "v1/easy/1.txt": "a" }, "v1/ has no puzzles in it"],
    ["puzzles outside a bucket", { "1.txt": "a" }, "No bucket folders"],
  ])("uploads nothing from a folder with %s", async (_, files, message) => {
    await expect(repeatPlayUpload(makePool({ "alright/1.txt": "fine", ...files }, "1.txt" in files), options)).rejects.toThrow(
      "process.exit(1)",
    )

    expect(output.join("\n")).toContain(message)
    expect(sent()).toEqual([])
  })

  it("only checks the folder on a dry run, without needing a token", async () => {
    await repeatPlayUpload(makePool({ "easy/1.txt": "a", "easy/2.txt": "b" }), { ...options, dryRun: true })

    expect(output.join("\n")).toContain("Found 2 puzzles for v1 (easy: 2)")
    expect(findTokenForGame).not.toHaveBeenCalled()
    expect(sent()).toEqual([])
  })

  it("stops at the first batch that fails, and says how to carry on", async () => {
    vi.mocked(addRepeatPlayPuzzles)
      .mockResolvedValueOnce({ a: 1 })
      .mockRejectedValueOnce(new Error("Acme can't make repeat play games yet"))

    const dir = makePool({ "a/1.txt": "a", "b/1.txt": "b", "c/1.txt": "c" })
    await expect(repeatPlayUpload(dir, options)).rejects.toThrow("process.exit(1)")

    expect(sent()).toHaveLength(2)
    expect(output.join("\n")).toContain("Stopped after 1 of 3 puzzles: Acme can't make repeat play games yet")
    expect(output.join("\n")).toContain("run the same command again")
  })
})

/** What each request to the API held */
const sent = () => vi.mocked(addRepeatPlayPuzzles).mock.calls.map(([, variables]) => variables)

/** Writes a pool folder to a temp dir. `flat` leaves out the files in folders, for a pool with no buckets */
const makePool = (files: Record<string, string>, flat = false) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "puzzmo-pool-"))
  tempDirs.push(dir)
  for (const [name, content] of Object.entries(files)) {
    if (flat && name.includes("/")) continue
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), content)
  }
  return dir
}
