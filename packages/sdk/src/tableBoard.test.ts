import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { setTableBoardEnvironment, TableBoard, type TableBoardFrame, type TableBoardRenderer } from "./tableBoard"
import type { TableBoardScene, TableBoardUpdate, Theme } from "./types"

// Node has no canvas or animation frames, so the board draws on a stub and each test calls draw() at a time it picks
beforeEach(() => {
  vi.stubGlobal("document", { hidden: false })
  vi.stubGlobal("matchMedia", () => ({ matches: false }))
  vi.stubGlobal("requestAnimationFrame", () => 1)
  vi.stubGlobal("devicePixelRatio", 1)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const stay = { duration: 300, keyframes: [{ offset: 0 }, { offset: 1 }] }

/** A pile of cards at one spot, the top one shown, the rest out of the scene, as Draw 2 covers them */
const pile = (top: number): TableBoardScene => ({
  width: 100,
  height: 100,
  transition: { duration: 300 },
  nodes: [{ key: `card:${top}`, sprite: "card", x: 10, y: 10, exit: stay }],
})

const setUp = (sceneFor: (input: string) => TableBoardScene = (input) => pile(Number(input))) => {
  const drawImages = { count: 0 }
  const ctx = new Proxy(
    { canvas: null as unknown },
    {
      get: (target, name) => {
        if (name in target) return target[name as "canvas"]
        return name === "drawImage" ? () => drawImages.count++ : () => {}
      },
    },
  )
  const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement
  ctx.canvas = canvas
  const updates: TableBoardUpdate[] = []
  const renderer: TableBoardRenderer = {
    render: async (update) => {
      updates.push(update)
      return sceneFor(update.input)
    },
    sprite: () => ({ bitmap: {} as ImageBitmap, width: 10, height: 10, anchor: [5, 5] }),
  }
  const board = new TableBoard(canvas, renderer, "test", () => {})
  let frame: TableBoardFrame | undefined
  board.onDrawn = (drawn) => (frame = drawn)
  board.resize(100, 100)
  board.setTheme({ type: "light" } as Theme)
  return {
    board,
    updates,
    drawImages,
    /** The keys drawn at `now`, exits marked */
    drawnAt: (now: number) => {
      board.draw(now)
      return frame!.nodes.map((node) => (node.exiting ? `${node.key} (exiting)` : node.key))
    },
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

/** Clears what an earlier test's refreshes left behind: a page coming back into view forgets the last ask */
const startFresh = () => {
  setTableBoardEnvironment({ hidden: true })
  setTableBoardEnvironment({ hidden: false })
  setTableBoardEnvironment({ hidden: undefined })
}

describe("TableBoard", () => {
  it("lets a node that left go once its exit has played, rather than playing it again on the next update", async () => {
    const now = vi.spyOn(performance, "now")
    const { board, drawnAt } = setUp()

    now.mockReturnValue(1000)
    board.update({ puzzle: "p", input: "1" })
    await settle()
    expect(drawnAt(1000)).toEqual(["card:1"])

    // Covered: card 1 stays while card 2 lands on it
    now.mockReturnValue(2000)
    board.update({ puzzle: "p", input: "2" })
    await settle()
    expect(drawnAt(2100)).toEqual(["card:1 (exiting)", "card:2"])
    expect(drawnAt(2400)).toEqual(["card:2"])

    // A later move shows only what's in the scene, and what that move covered
    now.mockReturnValue(3000)
    board.update({ puzzle: "p", input: "3" })
    await settle()
    expect(drawnAt(3100)).toEqual(["card:2 (exiting)", "card:3"])
    board.dispose()
  })

  it("tells the bundle where the board is shown, and draws it again when that changes", async () => {
    const { board, updates } = setUp()
    board.update({ puzzle: "p", input: "1" })
    await settle()
    // Seated, on the theme's background
    expect(updates[0]).toMatchObject({ fidelity: "high", backgroundStyle: "light" })

    board.setLook({ fidelity: "low", backgroundStyle: "dark" })
    await settle()
    expect(updates).toHaveLength(2)
    expect(updates[1]).toMatchObject({ input: "1", fidelity: "low", backgroundStyle: "dark" })

    // The same look again changes nothing
    board.setLook({ fidelity: "low", backgroundStyle: "dark" })
    await settle()
    expect(updates).toHaveLength(2)
    board.dispose()
  })

  it("lays a board out again for a new box shape at once, with nothing to animate from", async () => {
    const now = vi.spyOn(performance, "now")
    let x = 10
    const { board, updates } = setUp(() => ({
      width: 100,
      height: 100,
      transition: { duration: 300 },
      nodes: [{ key: "card", sprite: "card", x, y: 10 }],
    }))
    let frame: TableBoardFrame | undefined
    board.onDrawn = (drawn) => (frame = drawn)
    board.setLook({ fidelity: "high", aspectRatio: 20 / 19 })
    now.mockReturnValue(1000)
    board.update({ puzzle: "p", input: "1" })
    await settle()
    expect(updates[0]).toMatchObject({ aspectRatio: 20 / 19 })

    x = 50
    now.mockReturnValue(2000)
    board.setLook({ fidelity: "high", aspectRatio: 2 })
    await settle()
    expect(updates[1]).toMatchObject({ input: "1", aspectRatio: 2, previous: undefined })
    // Already in its new place, rather than sliding there
    board.draw(2001)
    expect(frame!.nodes[0].matrix[4]).toBe(50)

    // A move after it animates as ever
    x = 90
    now.mockReturnValue(3000)
    board.update({ puzzle: "p", input: "2" })
    await settle()
    expect(updates[2]).toMatchObject({ input: "2", previous: { input: "1" } })
    board.draw(3150)
    expect(frame!.nodes[0].matrix[4]).toBeGreaterThan(50)
    expect(frame!.nodes[0].matrix[4]).toBeLessThan(90)
    board.dispose()
  })

  it("caps brightness however deeply it multiplies, since each extra unit is another draw", async () => {
    // Uncapped, three nested nodes at the most brightness each draws the sprite a thousand times
    const { board, drawImages, drawnAt } = setUp(() => ({
      width: 100,
      height: 100,
      nodes: [
        { key: "a", x: 0, y: 0, brightness: 10 },
        { key: "b", parent: "a", x: 0, y: 0, brightness: 10 },
        { key: "c", parent: "b", sprite: "card", x: 10, y: 10, brightness: 10 },
      ],
    }))
    board.update({ puzzle: "p", input: "1" })
    await settle()
    drawImages.count = 0
    drawnAt(1000)
    expect(drawImages.count).toBe(10)
    board.dispose()
  })

  it("draws in a worker: no document, a canvas with no element, and its size on the page sent through onFit", async () => {
    // As a worker has it: nothing of the page but what it was told
    vi.unstubAllGlobals()
    vi.stubGlobal("requestAnimationFrame", () => 1)
    setTableBoardEnvironment({ devicePixelRatio: 2, hidden: false, reducedMotion: false })
    const ctx = new Proxy({}, { get: () => () => {} })
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as OffscreenCanvas
    const renderer: TableBoardRenderer = {
      render: async () => ({ width: 100, height: 50, nodes: [{ key: "card", sprite: "card", x: 10, y: 10 }] }),
      sprite: () => ({ bitmap: {} as ImageBitmap, width: 10, height: 10, anchor: [5, 5] }),
    }
    const board = new TableBoard(canvas, renderer, "test", () => {})
    const fits: [number, number][] = []
    board.onFit = (cssWidth, cssHeight) => fits.push([cssWidth, cssHeight])
    board.resize(200, 400)
    board.setTheme({ type: "light" } as Theme)
    board.update({ puzzle: "p", input: "1" })
    await settle()
    board.draw(1000)

    expect([canvas.width, canvas.height]).toEqual([400, 200])
    // Told once, not on every frame
    expect(fits).toEqual([[200, 100]])
    board.dispose()
    setTableBoardEnvironment({ devicePixelRatio: undefined, hidden: undefined, reducedMotion: undefined })
  })

  it("doesn't animate from the board on screen when the next scene is at another resolution, as its sprites aren't made", async () => {
    // Half the box wide and short, so the canvas wants two pixels a unit once the first scene says how wide the board is
    // Shown at once, as on a hidden page, so each move is drawn without waiting for the last one's animation
    setTableBoardEnvironment({ hidden: true })
    const { board, updates } = setUp((input) => ({ ...pile(Number(input)), width: 50, height: 10 }))
    board.update({ puzzle: "p", input: "1" })
    // A move arrives while the first scene is still being made
    board.update({ puzzle: "p", input: "2" })
    await settle()
    await settle()
    expect(updates.map((u) => [u.input, u.pixelsPerUnit, u.previous?.input])).toEqual([
      ["1", 1, undefined],
      ["2", 2, undefined],
    ])

    // At the resolution on screen, it animates from it again
    board.update({ puzzle: "p", input: "3" })
    await settle()
    expect(updates[2]).toMatchObject({ input: "3", pixelsPerUnit: 2, previous: { input: "2" } })
    board.dispose()
    setTableBoardEnvironment({ hidden: undefined })
  })

  it("reports a board that didn't draw when a refresh asked it to, once, but not on a page just back in view", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] })
    startFresh()
    const { board } = setUp()
    const stalls: string[] = []
    board.onStalled = (reason) => stalls.push(reason)
    board.update({ puzzle: "p", input: "1" })
    await vi.advanceTimersByTimeAsync(0)

    // The first refresh only asks; the stubbed frame never comes, so by the next the board hasn't drawn
    await vi.advanceTimersByTimeAsync(10_000)
    expect(stalls).toEqual([])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(stalls).toEqual(["draw"])
    // Said once
    await vi.advanceTimersByTimeAsync(20_000)
    expect(stalls).toEqual(["draw"])
    board.dispose()

    // A board that draws when asked is fine, and so is one on a page that was hidden when asked
    const drawn = setUp()
    drawn.board.onStalled = (reason) => stalls.push(reason)
    drawn.board.update({ puzzle: "p", input: "1" })
    await vi.advanceTimersByTimeAsync(10_000)
    drawn.board.draw(performance.now())
    await vi.advanceTimersByTimeAsync(10_000)
    setTableBoardEnvironment({ hidden: true })
    await vi.advanceTimersByTimeAsync(10_000)
    setTableBoardEnvironment({ hidden: false })
    // Back in view: this refresh only asks
    await vi.advanceTimersByTimeAsync(10_000)
    expect(stalls).toEqual(["draw"])
    drawn.board.dispose()
    setTableBoardEnvironment({ hidden: undefined })
  })

  it("reports a board whose draw throws, as it never finishes drawing", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] })
    startFresh()
    const { board } = setUp()
    const stalls: string[] = []
    board.onStalled = (reason) => stalls.push(reason)
    board.update({ puzzle: "p", input: "1" })
    await vi.advanceTimersByTimeAsync(10_000)
    // The last step of a draw fails, as the frame loop would catch on every frame
    board.onDrawn = () => {
      throw new Error("Out of canvas memory")
    }
    expect(() => board.draw(performance.now())).toThrow("Out of canvas memory")
    await vi.advanceTimersByTimeAsync(10_000)
    expect(stalls).toEqual(["draw"])
    board.dispose()
  })

  it("reports a board whose box has never had a width as having no room, and carries on past a report that throws", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] })
    vi.spyOn(console, "error").mockImplementation(() => {})
    startFresh()
    const ctx = new Proxy({}, { get: () => () => {} })
    const renderer: TableBoardRenderer = {
      render: async () => pile(1),
      sprite: () => ({ bitmap: {} as ImageBitmap, width: 10, height: 10, anchor: [5, 5] }),
    }
    const stalls: string[] = []
    const make = (onStalled: (reason: "draw" | "size") => void) => {
      const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement
      const board = new TableBoard(canvas, renderer, "test", () => {})
      board.onStalled = onStalled
      board.resize(0, 100)
      board.setTheme({ type: "light" } as Theme)
      board.update({ puzzle: "p", input: "1" })
      return board
    }
    const throwing = make(() => {
      throw new Error("Sentry is down")
    })
    const quiet = make((reason) => stalls.push(reason))
    await vi.advanceTimersByTimeAsync(0)
    // Drawn at once, but with no width there's nothing to draw into
    quiet.draw(performance.now())

    await vi.advanceTimersByTimeAsync(20_000)
    expect(stalls).toEqual(["size"])
    throwing.dispose()
    quiet.dispose()
  })

  it("draws a scene that came before its box had a width, once the box has one", async () => {
    const ctx = new Proxy({}, { get: () => () => {} })
    const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement
    const renderer: TableBoardRenderer = {
      render: async () => pile(1),
      sprite: () => ({ bitmap: {} as ImageBitmap, width: 10, height: 10, anchor: [5, 5] }),
    }
    const board = new TableBoard(canvas, renderer, "test", () => {})
    let drawn = 0
    board.onDrawn = () => drawn++
    board.setTheme({ type: "light" } as Theme)
    board.update({ puzzle: "p", input: "1" })
    await settle()
    // Laid out with no width yet, as a seat still coming in is
    board.resize(0, 0)
    expect(board.draw(1000)).toBe(false)

    board.resize(100, 100)
    board.draw(2000)
    expect(drawn).toBe(1)
    expect([canvas.width, canvas.height]).toEqual([100, 100])
    board.dispose()
  })

  it("tries a first render again when it fails, and only gives up on a board that fails three times in a row", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const ctx = new Proxy({}, { get: () => () => {} })
    /** A board whose renders fail on the calls `fails` picks, counted from 0 */
    const make = (fails: (call: number) => boolean) => {
      let calls = 0
      const renderer: TableBoardRenderer = {
        render: async () => {
          if (fails(calls++)) throw new Error("The pmmg bundle took over 3000 ms to render")
          return pile(1)
        },
        sprite: () => ({ bitmap: {} as ImageBitmap, width: 10, height: 10, anchor: [5, 5] }),
      }
      const broken: boolean[] = []
      const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement
      const board = new TableBoard(canvas, renderer, "test", (_error, drew) => broken.push(drew))
      let drawn = 0
      board.onDrawn = () => drawn++
      board.resize(100, 100)
      board.setTheme({ type: "light" } as Theme)
      board.update({ puzzle: "p", input: "1" })
      return { board, broken, renders: () => calls, drawn: () => drawn }
    }

    // Timed out once while the frame was slow, then drawn
    const slow = make((call) => call === 0)
    await vi.waitFor(() => {
      slow.board.draw(1000)
      expect(slow.drawn()).toBeGreaterThan(0)
    })
    expect(slow.renders()).toBe(2)
    expect(slow.broken).toEqual([])

    // A success between failures starts the count again
    const patchy = make((call) => call !== 2 && call !== 5)
    await vi.waitFor(() => expect(patchy.renders()).toBe(3))
    patchy.board.update({ puzzle: "p", input: "2" })
    await vi.waitFor(() => expect(patchy.renders()).toBe(6))
    expect(patchy.broken).toEqual([])

    const broken = make(() => true)
    await vi.waitFor(() => expect(broken.broken).toEqual([false]))
    // Given up: no more tries
    await settle()
    expect(broken.renders()).toBe(3)
    for (const { board } of [slow, patchy, broken]) board.dispose()
  })

  it("draws every board again on a fresh frame when its page comes back into view", async () => {
    const asked = vi.fn(() => 7)
    const cancelled = vi.fn()
    vi.stubGlobal("requestAnimationFrame", asked)
    vi.stubGlobal("cancelAnimationFrame", cancelled)
    const { board } = setUp()
    board.update({ puzzle: "p", input: "1" })
    await settle()
    board.dirty = false
    const asksBefore = asked.mock.calls.length

    setTableBoardEnvironment({ hidden: true })
    setTableBoardEnvironment({ hidden: false })
    // The frame asked for while hidden is let go, and a new one asked for
    expect(cancelled).toHaveBeenCalled()
    expect(asked).toHaveBeenLastCalledWith(expect.any(Function))
    expect(asked.mock.calls.length).toBeGreaterThan(asksBefore)
    expect(board.dirty).toBe(true)
    board.dispose()
    setTableBoardEnvironment({ hidden: undefined })
  })
})
