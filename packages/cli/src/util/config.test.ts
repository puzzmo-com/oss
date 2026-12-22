import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { afterEach, beforeEach, expect, it, vi } from "vitest"

let home: string
let config: typeof import("./config.js")

beforeEach(async () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "puzzmo-cli-config-"))
  // The config path is worked out on import, so the module has to load after HOME changes
  vi.stubEnv("HOME", home)
  vi.stubEnv("USERPROFILE", home)
  vi.resetModules()
  config = await import("./config.js")
})

afterEach(() => {
  vi.unstubAllEnvs()
  fs.rmSync(home, { recursive: true, force: true })
})

it("keeps another team's token on the same server", () => {
  const acme = tokenFor("acme:team")
  const zenith = tokenFor("zenith:team")
  config.addToken("https://api.puzzmo.com", acme, "Acme")
  config.addToken("https://api.puzzmo.com", zenith, "Zenith")

  expect(config.readConfig().tokens).toEqual([
    { source: "api.puzzmo.com", token: acme, teamName: "Acme" },
    { source: "api.puzzmo.com", token: zenith, teamName: "Zenith" },
  ])
})

it("replaces the same team's token on the same server", () => {
  const renewed = tokenFor("acme:team", 2)
  config.addToken("https://api.puzzmo.com", tokenFor("acme:team", 1))
  config.addToken("api.puzzmo.com/", renewed)

  expect(config.readConfig().tokens).toEqual([{ source: "api.puzzmo.com", token: renewed }])
})

it("keeps the same team's token on a different server", () => {
  config.addToken("https://api.puzzmo.com", tokenFor("acme:team"))
  config.addToken("http://localhost:8911", tokenFor("acme:team"))

  expect(config.readConfig().tokens.map((t) => t.source)).toEqual(["api.puzzmo.com", "localhost:8911"])
})

/** Builds an unsigned token with the payload the CLI reads */
const tokenFor = (teamID: string, iat = 1) => `pzt-header.${Buffer.from(JSON.stringify({ teamID, iat })).toString("base64url")}.signature`
