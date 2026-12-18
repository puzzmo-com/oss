// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"

import { createPuzzmoSDK } from "./sdk"

/** The elapsedTimeSecs of each COMPLETE_REPEATABLE_RUN the SDK posts while `play` runs */
const runTimes = (play: (sdk: ReturnType<typeof createPuzzmoSDK>) => void) => {
  const posted = vi.spyOn(window, "postMessage").mockImplementation(() => {})
  vi.spyOn(console, "log").mockImplementation(() => {})
  play(createPuzzmoSDK())
  return posted.mock.calls.flatMap(([message]) => {
    const { type, json } = message as { type: string; json: { input: { elapsedTimeSecs: number } } }
    return type === "COMPLETE_REPEATABLE_RUN" ? [json.input.elapsedTimeSecs] : []
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("completeRepeatableRun's time", () => {
  it("counts a round resumed after a reload from its start, not from the reload", () => {
    // Five minutes in when the page reloaded, by the round's last logged event; the new page's timer starts from nothing
    const times = runTimes((sdk) => {
      sdk.rounds.resume({
        puzzleKey: "v2/3/17",
        events: [
          [1_000, 1],
          [300_000, 2],
        ],
      })
      sdk.completeRepeatableRun({ puzzleKey: "v2/3/17" })
    })
    expect(times).toEqual([300])
  })

  it("keeps a time the game passes, and times a fresh round from its start", () => {
    const times = runTimes((sdk) => {
      sdk.rounds.start({ reason: "new", puzzleKey: "v2/3/18" })
      sdk.completeRepeatableRun({ puzzleKey: "v2/3/18" })
      sdk.completeRepeatableRun({ elapsedTimeSecs: 42 })
    })
    expect(times).toEqual([0, 42])
  })
})
