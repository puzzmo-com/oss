import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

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
const tableStates = () => sentToHost.filter((m) => m.type === "UPDATE_TABLE_GAME_STATE").map((m) => m.json)
const lastStatus = () => tableStates().pop()?.status

describe("the table's status line", () => {
  beforeEach(() => {
    sentToHost.length = 0
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-11-30T12:00:00Z"))
  })
  afterEach(() => vi.useRealTimers())

  // First: every test's SDK stays subscribed to the shared window, so one that had shown a board would answer this pause

  it("says nothing to the table before the game has shown it a board", () => {
    createPuzzmoSDK()
    sendFromHost("START_GAME", {})
    sendFromHost("PAUSE_GAME", {})
    expect(tableStates()).toEqual([])
  })

  it("adds the round's clock and the game's stat to each snapshot", () => {
    const sdk = createPuzzmoSDK()
    sendFromHost("START_GAME", {})
    vi.advanceTimersByTime(30_000)
    sdk.rounds.start({ reason: "new" })
    vi.advanceTimersByTime(72_000)

    sdk.table.updateGameState("board", { stat: { value: 34, label: "moves" } })
    expect(lastStatus()).toEqual({ secs: 72, running: true, stat: { value: 34, label: "moves" } })
  })

  it("tells the table when the clock stops and starts, with the board it last showed", () => {
    const sdk = createPuzzmoSDK()
    sendFromHost("START_GAME", {})
    sdk.rounds.start({ reason: "new" })
    vi.advanceTimersByTime(10_000)
    sdk.table.updateGameState("board", { stat: { value: 3, label: "moves" } })

    sendFromHost("PAUSE_GAME", {})
    expect(tableStates().pop()).toEqual({ inputString: "board", status: { secs: 10, running: false, stat: { value: 3, label: "moves" } } })
    vi.advanceTimersByTime(60_000)
    sdk.timer.resume()
    expect(lastStatus()).toEqual({ secs: 10, running: true, stat: { value: 3, label: "moves" } })
  })

  it("carries a resumed round's clock on from its last event", () => {
    const sdk = createPuzzmoSDK()
    sendFromHost("START_GAME", {})
    sdk.rounds.resume({
      puzzleKey: "v2/3/17",
      events: [
        [0, "d"],
        [95_000, "m", 1, 2],
      ],
    })
    vi.advanceTimersByTime(5_000)
    sdk.table.updateGameState("board")
    expect(lastStatus()).toEqual({ secs: 100, running: true })
  })
})
