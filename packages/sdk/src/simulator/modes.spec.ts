import { describe, expect, it } from "vitest"
import { drawPuzzle, findPuzzle, modeLabel, poolKey, puzzleSources, readSimulatorMode, selectionScope, splitRemixes } from "./modes"

// Paths as import.meta.glob hands them over, relative to the game's puzzmo.json
const fixtures = { "/fixtures/puzzles/monday.txt": "monday", "/fixtures/puzzles/hard/sunday.txt": "sunday" }
const pool = { "/pool/easy/1.txt": "easy 1", "/pool/easy/2.txt": "easy 2", "/pool/easy/10.txt": "easy 10", "/pool/hard/1.txt": "hard 1" }
const remixes = {
  "/remixes/short-deck/pool/easy/1.txt": "short easy 1",
  "/remixes/short-deck/pool/easy/2.txt": { default: "short easy 2" },
  "/remixes/mirror/fixtures/puzzles/monday.txt": "mirror monday",
}
const daily = readSimulatorMode("")
const repeatable = readSimulatorMode("?mode=repeatable")

describe("readSimulatorMode", () => {
  it("opens a daily with no query", () => {
    expect(readSimulatorMode("")).toEqual({ mode: "puzzle", remix: null, puzzle: null })
  })

  it("opens repeat play with ?mode=repeatable, and a daily by either of its names", () => {
    expect(readSimulatorMode("?mode=repeatable").mode).toBe("repeatable")
    expect(readSimulatorMode("?mode=daily").mode).toBe("puzzle")
    expect(readSimulatorMode("?mode=puzzle").mode).toBe("puzzle")
  })

  it("warns about a mode it doesn't know and opens a daily", () => {
    const warnings: string[] = []
    expect(readSimulatorMode("?mode=pmmg", (message) => warnings.push(message)).mode).toBe("puzzle")
    expect(warnings).toEqual([expect.stringContaining("?mode=pmmg isn't a mode")])
  })

  it("reads the remix and the puzzle to start on, splitting the puzzle at its last slash", () => {
    expect(readSimulatorMode("?mode=repeatable&remix=short-deck&puzzle=easy/3")).toEqual({
      mode: "repeatable",
      remix: "short-deck",
      puzzle: { folder: "easy", name: "3" },
    })
    expect(readSimulatorMode("?puzzle=/a/b/c/").puzzle).toEqual({ folder: "a/b", name: "c" })
    expect(readSimulatorMode("?puzzle=monday").puzzle).toEqual({ folder: null, name: "monday" })
    expect(readSimulatorMode("?puzzle=&remix=").puzzle).toBeNull()
  })
})

describe("splitRemixes", () => {
  it("sorts files by remix, then into its fixtures and pool", () => {
    const split = splitRemixes(remixes)
    expect([...split.keys()].sort()).toEqual(["mirror", "short-deck"])
    expect(Object.keys(split.get("short-deck")!.pool)).toEqual([
      "/remixes/short-deck/pool/easy/1.txt",
      "/remixes/short-deck/pool/easy/2.txt",
    ])
    expect(split.get("short-deck")!.fixtures).toEqual({})
    expect(Object.keys(split.get("mirror")!.fixtures)).toEqual(["/remixes/mirror/fixtures/puzzles/monday.txt"])
  })

  it("skips files outside a remix's two folders", () => {
    expect(splitRemixes({ "/remixes/README.md": "", "/remixes/short-deck/notes.txt": "" }).size).toBe(0)
  })
})

describe("puzzleSources", () => {
  it("picks from the fixtures in a daily, and from the pool in repeat play", () => {
    const asDaily = puzzleSources({ fixtures, pool }, daily)
    expect([...asDaily.picker!.keys()].sort()).toEqual(["hard", "puzzles"])
    expect(asDaily.problem).toBeNull()

    const asRepeatable = puzzleSources({ fixtures, pool }, repeatable)
    expect([...asRepeatable.picker!.keys()].sort()).toEqual(["easy", "hard"])
    expect([...asRepeatable.picker!.get("easy")!.keys()]).toEqual(["1", "2", "10"])
    expect(asRepeatable.fixtures).not.toBeNull()
    expect(asRepeatable.keyPrefix).toBe("local")
  })

  it("has no pool for a game that makes its own puzzles, which is fine in repeat play", () => {
    const sources = puzzleSources({ fixtures, pool: {} }, repeatable)
    expect(sources.pool).toBeNull()
    expect(sources.picker).toBeNull()
    expect(sources.problem).toBeNull()
  })

  it("uses a remix's folders in place of the game's own, and puts its slug before its keys", () => {
    const sources = puzzleSources({ fixtures, pool, remixes }, readSimulatorMode("?mode=repeatable&remix=short-deck"))
    expect(sources.problem).toBeNull()
    expect(sources.fixtures).toBeNull()
    expect([...sources.pool!.get("easy")!.values()]).toEqual(["short easy 1", "short easy 2"])
    expect(sources.keyPrefix).toBe("short-deck:local")
  })

  it("says when a remix isn't in the mode asked for, or isn't there at all", () => {
    expect(puzzleSources({ remixes }, readSimulatorMode("?remix=short-deck")).problem).toContain("only in repeat play")
    expect(puzzleSources({ remixes }, readSimulatorMode("?mode=repeatable&remix=mirror")).problem).toContain("only a daily")
    expect(puzzleSources({ remixes }, readSimulatorMode("?remix=tiny")).problem).toBe(
      `There's no "tiny" remix: its puzzles go in remixes/tiny/fixtures/ or remixes/tiny/pool/. The remixes here are mirror, short-deck.`,
    )
  })

  it("finds the ?puzzle= to start on in what the mode picks from", () => {
    expect(puzzleSources({ fixtures, pool }, readSimulatorMode("?puzzle=puzzles/monday")).start).toEqual({
      folder: "puzzles",
      name: "monday",
    })
    expect(puzzleSources({ fixtures, pool }, readSimulatorMode("?mode=repeatable&puzzle=hard/1")).start).toEqual({
      folder: "hard",
      name: "1",
    })

    const missing = puzzleSources({ fixtures, pool }, readSimulatorMode("?mode=repeatable&puzzle=puzzles/monday"))
    expect(missing.start).toBeNull()
    expect(missing.problem).toBe("?puzzle=puzzles/monday isn't a puzzle in pool/")
  })
})

describe("findPuzzle", () => {
  const source = puzzleSources({ pool }, repeatable).pool

  it("takes a name alone, from the first folder that has it, and a name with its extension", () => {
    expect(findPuzzle(source, { folder: null, name: "1" })).toEqual({ folder: "easy", name: "1" })
    expect(findPuzzle(source, { folder: "hard", name: "1.txt" })).toEqual({ folder: "hard", name: "1" })
    expect(findPuzzle(source, { folder: "hard", name: "2" })).toBeNull()
    expect(findPuzzle(null, { folder: "hard", name: "1" })).toBeNull()
  })
})

describe("drawPuzzle", () => {
  const source = puzzleSources({ pool }, repeatable).pool!

  it("draws from the buckets asked for, avoiding the keys excluded", () => {
    const answer = drawPuzzle(source, "local", { nonce: "n1", buckets: ["easy"], exclude: ["local/easy/1", "local/easy/2"] }, "pool/")
    expect(answer).toEqual({ nonce: "n1", puzzle: { key: "local/easy/10", puzzle: "easy 10" } })
  })

  it("draws from every bucket when none are asked for, and from them all again once every key is excluded", () => {
    const keys = ["local/easy/1", "local/easy/2", "local/easy/10", "local/hard/1"]
    const last = () => 0.999999
    expect(drawPuzzle(source, "local", { nonce: "n2" }, "pool/", last)).toEqual({
      nonce: "n2",
      puzzle: { key: "local/hard/1", puzzle: "hard 1" },
    })
    expect(drawPuzzle(source, "local", { nonce: "n3", exclude: keys }, "pool/", () => 0)).toEqual({
      nonce: "n3",
      puzzle: { key: "local/easy/1", puzzle: "easy 1" },
    })
  })

  it("fails a request for a bucket the pool hasn't got", () => {
    expect(drawPuzzle(source, "local", { nonce: "n4", buckets: ["medium"] }, "pool/")).toEqual({
      nonce: "n4",
      error: `There's no "medium" bucket in pool/`,
      failed: true,
    })
  })
})

describe("labels and keys", () => {
  it("names a pool puzzle by its prefix, bucket and name", () => {
    expect(poolKey("short-deck:local", { folder: "easy", name: "3" })).toBe("short-deck:local/easy/3")
  })

  it("labels everything but the plain daily", () => {
    expect(modeLabel(daily)).toBeNull()
    expect(modeLabel(repeatable)).toBe("Repeat play")
    expect(modeLabel(readSimulatorMode("?remix=mirror"))).toBe("Daily · mirror")
    expect(modeLabel(readSimulatorMode("?mode=repeatable&remix=short-deck"))).toBe("Repeat play · short-deck")
  })

  it("keeps the plain daily's picked puzzle where it always was, and each other mode's apart", () => {
    expect(selectionScope(daily)).toBe("")
    expect(selectionScope(repeatable)).toBe("repeatable")
    expect(selectionScope(readSimulatorMode("?remix=mirror"))).toBe("puzzle:mirror")
    expect(selectionScope(readSimulatorMode("?mode=repeatable&remix=short-deck"))).toBe("repeatable:short-deck")
  })
})
