import { describe, expect, it } from "vitest"

import { isWorkshopOrigin, parsePairingCode } from "./protocol.js"

const codeFor = (payload: object) => `pzb1.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`
const secret = "a".repeat(48)

describe("parsePairingCode", () => {
  it("reads a Workshop pairing code", () => {
    expect(parsePairingCode(codeFor({ port: 47123, secret, origin: "https://workshop.puzzmo.com" }))).toEqual({
      port: 47123,
      secret,
      origin: "https://workshop.puzzmo.com",
    })
  })

  it("refuses a code naming a site other than a Workshop", () => {
    expect(() => parsePairingCode(codeFor({ port: 47123, secret, origin: "https://evil.example" }))).toThrow("isn't a Puzzmo Workshop")
    expect(() => parsePairingCode(codeFor({ port: 47123, secret, origin: "https://puzzmo.com.evil.example" }))).toThrow()
  })

  it("refuses a damaged code, a short secret or a privileged port", () => {
    expect(() => parsePairingCode("pzb1.!!!")).toThrow("starts with pzb1.")
    expect(() => parsePairingCode(codeFor({ port: 47123, secret: "short", origin: "https://workshop.puzzmo.com" }))).toThrow("too short")
    expect(() => parsePairingCode(codeFor({ port: 80, secret, origin: "https://workshop.puzzmo.com" }))).toThrow("port")
  })
})

describe("isWorkshopOrigin", () => {
  it("allows Puzzmo's sites over HTTPS and a dev server on this machine", () => {
    expect(isWorkshopOrigin("https://workshop.puzzmo.com")).toBe(true)
    expect(isWorkshopOrigin("http://localhost:5174")).toBe(true)
    expect(isWorkshopOrigin("http://workshop.puzzmo.com")).toBe(false)
    expect(isWorkshopOrigin("https://workshop.puzzmo.com/path")).toBe(false)
  })
})
