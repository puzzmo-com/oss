import { describe, expect, it, beforeEach, vi } from "vitest"

// Minimal window stub so the SDK module can load in node and round-trip messages synchronously.
// Must be set up before the sdk module is imported, as it wires its listener at import time.
const listeners: ((event: { data: any }) => void)[] = []
const sentToHost: { type: string; json: any }[] = []

const windowStub: any = {
  addEventListener: (_type: string, fn: (event: { data: any }) => void) => listeners.push(fn),
  postMessage: (message: any) => {
    if (message?.private) sentToHost.push({ type: message.type, json: message.json })
    listeners.forEach((fn) => fn({ data: message }))
  },
}
windowStub.parent = windowStub
;(globalThis as any).window = windowStub

const { createPuzzmoSDK } = await import("./sdk")

const sendFromHost = (type: string, data: any) => windowStub.postMessage({ type, data })
const bootWith = (hostDialogs?: { confirm?: boolean }) =>
  sendFromHost("READY_DATA", {
    game: { slug: "draw-2-solitaire", version: { flagsArr: [0], featuresArr: [0] } },
    repeatable: true,
    ...(hostDialogs ? { hostDialogs } : {}),
  })
const lastSent = (type: string) => sentToHost.filter((m) => m.type === type).pop()?.json

describe("host dialogs", () => {
  beforeEach(() => {
    sentToHost.length = 0
  })

  it("asks the host to confirm and resolves with its answer", async () => {
    const sdk = createPuzzmoSDK()
    bootWith({ confirm: true })
    expect(sdk.canConfirm()).toBe(true)

    const answer = sdk.confirm({ title: "Reset this deal?", confirmLabel: "Reset" })
    const asked = lastSent("REQUEST_CONFIRM")
    expect(asked).toMatchObject({ title: "Reset this deal?", confirmLabel: "Reset" })

    sendFromHost("CONFIRM_ANSWER", { nonce: asked.nonce, confirmed: true })
    await expect(answer).resolves.toBe(true)
  })

  it("answers an older question no when a newer one replaces it, and ignores answers to it", async () => {
    const sdk = createPuzzmoSDK()
    bootWith({ confirm: true })

    const first = sdk.confirm({ title: "First?" })
    const firstNonce = lastSent("REQUEST_CONFIRM").nonce
    const second = sdk.confirm({ title: "Second?" })
    const secondNonce = lastSent("REQUEST_CONFIRM").nonce
    await expect(first).resolves.toBe(false)

    sendFromHost("CONFIRM_ANSWER", { nonce: firstNonce, confirmed: true })
    sendFromHost("CONFIRM_ANSWER", { nonce: secondNonce, confirmed: false })
    await expect(second).resolves.toBe(false)
  })

  it("resolves no without asking a host that draws no confirm", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const sdk = createPuzzmoSDK()
    bootWith()
    expect(sdk.canConfirm()).toBe(false)
    await expect(sdk.confirm({ title: "Reset?" })).resolves.toBe(false)
    expect(lastSent("REQUEST_CONFIRM")).toBeUndefined()
    warn.mockRestore()
  })
})
