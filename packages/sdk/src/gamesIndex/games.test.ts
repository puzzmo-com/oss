import { afterEach, describe, expect, it } from "vitest"
import fs from "fs"
import os from "os"
import path from "path"

import { firstFixture, listGames, modeLinks, teamName, tileTeams } from "./games"

const made: string[] = []
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

/** A folder holding these files, with their contents */
function tree(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "games-index-"))
  made.push(root)
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), content)
  }
  return root
}

const puzzmoJSON = (game: Record<string, string>) => JSON.stringify({ game })
const summary = (links: ReturnType<typeof modeLinks>) => links.map((link) => `${link.label} ${link.href}`)

describe("listGames", () => {
  it("lists the folders with a puzzmo.json and a page, by name, with what the tiles need", () => {
    const root = tree({
      "games/freecell/puzzmo.json": puzzmoJSON({ slug: "freecell", displayName: "FreeCell", teamID: "c-a:team", oneliner: "Cells" }),
      "games/freecell/index.html": "",
      "games/freecell/src/appBundle.ts": "",
      "games/freecell/fixtures/puzzles/b/2.txt": "",
      "games/freecell/fixtures/puzzles/a/9.txt": "",
      "games/draw-2/puzzmo.json": puzzmoJSON({ slug: "draw-2-solitaire", displayName: "Draw 2 Solitaire" }),
      "games/draw-2/index.html": "",
      "games/unbuilt/puzzmo.json": puzzmoJSON({ slug: "unbuilt" }),
      "games/sketch/index.html": "",
    })
    const games = listGames(root)
    expect(games.map((game) => game.name)).toEqual(["Draw 2 Solitaire", "FreeCell"])
    expect(games[1]).toMatchObject({
      folder: "games/freecell",
      page: "/games/freecell/",
      slug: "freecell",
      oneliner: "Cells",
      hasPuzzmoJSON: true,
      teamID: "c-a:team",
      appBundle: "/games/freecell/src/appBundle.ts",
      fixture: "/games/freecell/fixtures/puzzles/a/9.txt",
    })
    expect(games[0]).toMatchObject({ appBundle: null, fixture: null })
  })

  it("adds every folder in gamesDir with a page, puzzmo.json or not", () => {
    const root = tree({
      "games/freecell/puzzmo.json": puzzmoJSON({ slug: "freecell", displayName: "FreeCell" }),
      "games/freecell/index.html": "",
      "games/52-pickup/index.html": "",
      "games/notes/README.md": "",
    })
    const games = listGames(root, "games")
    expect(games.map((game) => [game.name, game.hasPuzzmoJSON])).toEqual([
      ["52 pickup", false],
      ["FreeCell", true],
    ])
  })

  it("lists a game at the Vite root itself", () => {
    const root = tree({ "puzzmo.json": puzzmoJSON({ slug: "solo", displayName: "Solo" }), "index.html": "" })
    expect(listGames(root).map((game) => [game.folder, game.page])).toEqual([[".", "/"]])
  })
})

describe("modeLinks", () => {
  it("opens repeat play from a pool, and each remix by the folders it has", () => {
    const root = tree({
      "pool/1/1.txt": "",
      "remixes/short-deck/pool/1/1.txt": "",
      "remixes/big-board/fixtures/puzzles/1.txt": "",
      "remixes/mirror/fixtures/1.txt": "",
      "remixes/mirror/pool/1/1.txt": "",
    })
    expect(summary(modeLinks(root, "/games/freecell/", "freecell", true))).toEqual([
      "Repeat play /games/freecell/?mode=repeatable",
      "Big board /games/freecell/?remix=big-board",
      "Mirror daily /games/freecell/?remix=mirror",
      "Mirror repeat play /games/freecell/?mode=repeatable&remix=mirror",
      "Short deck /games/freecell/?mode=repeatable&remix=short-deck",
      "Puzzmo.com https://www.puzzmo.com/land/freecell/play?dev",
    ])
  })

  it("goes to puzzmo.com's table by slug, only for a game with a pmmg bundle and a slug", () => {
    const root = tree({ "fixtures/puzzles/1.txt": "" })
    const links = modeLinks(root, "/games/2-draw-solitaire/", "draw-2-solitaire", true)
    expect(summary(links)).toEqual(["Puzzmo.com https://www.puzzmo.com/land/draw-2-solitaire/play?dev"])
    expect(links[0].external).toBe(true)
    expect(modeLinks(root, "/", null, true)).toEqual([])
    expect(modeLinks(root, "/", "solo", false)).toEqual([])
  })
})

describe("teams", () => {
  it("names no team when every game with one shares it", () => {
    const games = [
      { folder: "a", teamID: "c-a:team", teamName: null },
      { folder: "b", teamID: "c-a:team", teamName: "A" },
      { folder: "c", teamID: null, teamName: null },
    ]
    expect([...tileTeams(games)]).toEqual([])
  })

  it("names each game's team once there are two, by teamName, else ID", () => {
    const games = [
      { folder: "a", teamID: "c-a:team", teamName: "Team A" },
      { folder: "b", teamID: "c-b:team", teamName: null },
      { folder: "c", teamID: null, teamName: null },
    ]
    expect([...tileTeams(games)]).toEqual([
      ["a", "Team A"],
      ["b", "c-b"],
    ])
    expect(teamName("c-b:team")).toBe("c-b")
  })
})

describe("firstFixture", () => {
  it("takes the first puzzle in path order, of the formats fixtures come in", () => {
    const root = tree({
      "fixtures/puzzles/.1-star-sample.json": "",
      "fixtures/puzzles/.drafts/1.txt": "",
      "fixtures/puzzles/2-star/1.json": "",
      "fixtures/puzzles/1-star/b.toml": "",
      "fixtures/puzzles/1-star/a.zip": "",
      "fixtures/puzzles/1-star/c.txt": "",
    })
    expect(firstFixture(root)).toBe(path.join(root, "fixtures/puzzles/1-star/b.toml"))
    expect(firstFixture(tree({ "index.html": "" }))).toBeNull()
  })
})
