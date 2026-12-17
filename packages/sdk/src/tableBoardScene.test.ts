import { describe, expect, it } from "vitest"

import { spritesIn, validateRender, validateScene } from "./tableBoardScene"

const card = { key: "card:1", sprite: "face:1", x: 10, y: 20 }

describe("validateScene", () => {
  it("keeps what it knows and drops the rest", () => {
    const scene = validateScene({ width: 100, height: 200, nodes: [{ ...card, extra: "<script>" }], script: "x" })
    expect(scene).toEqual({ width: 100, height: 200, nodes: [card] })
  })

  it("clamps opacity and timings into range", () => {
    const scene = validateScene({
      width: 1,
      height: 1,
      nodes: [{ ...card, opacity: 4, transition: { duration: 1e9, delay: -5 } }],
    })
    expect(scene.nodes[0]).toMatchObject({ opacity: 1, transition: { duration: 10_000, delay: 0 } })
  })

  it("refuses numbers that aren't finite", () => {
    expect(() => validateScene({ width: 1, height: 1, nodes: [{ ...card, x: NaN }] })).toThrow("Node 0's x must be a finite number")
    expect(() => validateScene({ width: Infinity, height: 1, nodes: [] })).toThrow("width")
  })

  it("refuses nodes nested past the depth limit", () => {
    const chain = (depth: number) =>
      Array.from({ length: depth }, (_, index) => ({ key: `n${index}`, x: 0, y: 0, ...(index ? { parent: `n${index - 1}` } : {}) }))
    expect(validateScene({ width: 1, height: 1, nodes: chain(16) }).nodes).toHaveLength(16)
    expect(() => validateScene({ width: 1, height: 1, nodes: chain(17) })).toThrow('Node "n16" is nested over 16 nodes deep')
  })

  it("refuses a key used twice, and a parent that comes after its child", () => {
    expect(() => validateScene({ width: 1, height: 1, nodes: [card, card] })).toThrow("used twice")
    expect(() =>
      validateScene({
        width: 1,
        height: 1,
        nodes: [
          { ...card, parent: "piece" },
          { key: "piece", x: 0, y: 0 },
        ],
      }),
    ).toThrow("must come before it")
  })

  it("refuses keyframes out of order and effects for nodes that aren't there", () => {
    const keyframes = [{ offset: 0.5 }, { offset: 0.2 }]
    expect(() => validateScene({ width: 1, height: 1, nodes: [{ ...card, enter: { duration: 100, keyframes } }] })).toThrow("in order")
    expect(() =>
      validateScene({ width: 1, height: 1, nodes: [card], effects: [{ key: "nope", duration: 100, keyframes: [{ offset: 0 }] }] }),
    ).toThrow("isn't in the scene")
  })

  it("keeps a known blend and refuses an unknown one", () => {
    const scene = validateScene({ width: 1, height: 1, nodes: [{ ...card, blend: "hard-light" }] })
    expect(scene.nodes[0].blend).toBe("hard-light")
    expect(() => validateScene({ width: 1, height: 1, nodes: [{ ...card, blend: "plus-darker" }] })).toThrow("blend must be one of")
  })

  it("refuses an isolated node's child listed after something outside it", () => {
    const group = { key: "pieces", x: 0, y: 0, isolate: true }
    const inside = { ...card, parent: "pieces" }
    const outside = { key: "frame", x: 0, y: 0 }
    expect(validateScene({ width: 1, height: 1, nodes: [group, inside, outside] }).nodes[0].isolate).toBe(true)
    expect(() => validateScene({ width: 1, height: 1, nodes: [group, outside, inside] })).toThrow(
      "must come straight after its other children",
    )
  })

  it("caps how many nodes a scene can hold", () => {
    const nodes = Array.from({ length: 5001 }, (_, i) => ({ key: `n${i}`, x: 0, y: 0 }))
    expect(() => validateScene({ width: 1, height: 1, nodes })).toThrow("at most 5000")
  })
})

describe("validateRender", () => {
  const scene = (sprite: string) => ({ width: 1, height: 1, nodes: [{ ...card, sprite }] })

  it("takes a scene, or a sequence of them with each step's timing clamped into range", () => {
    expect(validateRender(scene("face:1"))).toEqual(scene("face:1"))
    const sequence = validateRender({
      steps: [
        { scene: scene("face:1"), next: -5, extra: 1 },
        { scene: scene("face:2"), next: 1e9 },
      ],
    })
    expect(sequence).toEqual({
      steps: [
        { scene: scene("face:1"), next: 0 },
        { scene: scene("face:2"), next: 10_000 },
      ],
    })
  })

  it("refuses a sequence with no steps, or too many, and says which step's scene is wrong", () => {
    expect(() => validateRender({ steps: [] })).toThrow("at least one")
    expect(() => validateRender({ steps: Array.from({ length: 201 }, () => ({ scene: scene("face:1") })) })).toThrow("at most 200")
    expect(() => validateRender({ steps: [{ scene: scene("face:1") }, { scene: { ...scene("face:1"), width: -1 } }] })).toThrow(
      "Step 1: The scene's width",
    )
    expect(() => validateRender({ steps: [{ scene: scene("face:1"), next: "soon" }] })).toThrow("Step 0's next must be a finite number")
  })

  it("caps the nodes a sequence's scenes hold between them, though each is under a scene's cap", () => {
    const big = { width: 1, height: 1, nodes: Array.from({ length: 5000 }, (_, i) => ({ key: `n${i}`, x: 0, y: 0 })) }
    expect(() => validateRender({ steps: Array.from({ length: 4 }, () => ({ scene: big })) })).not.toThrow()
    expect(() => validateRender({ steps: Array.from({ length: 5 }, () => ({ scene: big })) })).toThrow("at most 20000 nodes")
  })

  it("caps the effects a sequence's scenes hold between them, though each is under a scene's cap", () => {
    const effect = { key: card.key, duration: 100, iterations: Infinity, keyframes: [{ offset: 0 }] }
    const busy = { width: 1, height: 1, nodes: [card], effects: Array.from({ length: 5000 }, () => effect) }
    expect(() => validateRender({ steps: Array.from({ length: 4 }, () => ({ scene: busy })) })).not.toThrow()
    expect(() => validateRender({ steps: Array.from({ length: 5 }, () => ({ scene: busy })) })).toThrow("at most 20000 effects")
  })
})

describe("spritesIn", () => {
  it("finds the sprites in every step of a sequence", () => {
    const sequence = validateRender({
      steps: ["face:1", "face:2"].map((sprite) => ({ scene: { width: 1, height: 1, nodes: [{ ...card, sprite }] } })),
    })
    expect([...spritesIn(sequence)].sort()).toEqual(["face:1", "face:2"])
  })

  it("finds sprites in nodes, enter and exit keyframes and effects", () => {
    const scene = validateScene({
      width: 1,
      height: 1,
      nodes: [{ ...card, exit: { duration: 100, keyframes: [{ offset: 1, sprite: "gone" }] } }],
      effects: [{ key: "card:1", duration: 200, keyframes: [{ offset: 0.5, sprite: "back" }] }],
    })
    expect([...spritesIn(scene)].sort()).toEqual(["back", "face:1", "gone"])
  })
})
