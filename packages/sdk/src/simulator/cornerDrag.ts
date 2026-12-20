import type { SimulatorCorner } from "./types"

/** Pixels the pointer must travel before a press on the handle counts as a drag rather than a click. */
const dragThreshold = 3

/**
 * Lets the simulator be dragged around the page by its handle. On release it settles into the corner of the
 * quadrant the pointer is in, so a panel too tall to move in a short window can still change corner.
 */
export function attachCornerDrag(container: HTMLElement, handle: HTMLElement, onDrop: (corner: SimulatorCorner) => void): void {
  let press: { pointerID: number; x: number; y: number; rect: DOMRect } | null = null
  let dragging = false
  let swallowClick = false

  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    press = { pointerID: e.pointerId, x: e.clientX, y: e.clientY, rect: container.getBoundingClientRect() }
    handle.setPointerCapture(e.pointerId)
  })

  handle.addEventListener("pointermove", (e) => {
    if (!press || e.pointerId !== press.pointerID) return
    const dx = e.clientX - press.x
    const dy = e.clientY - press.y
    if (!dragging && Math.hypot(dx, dy) < dragThreshold) return

    dragging = true
    container.classList.add("dragging")
    Object.assign(container.style, {
      left: `${press.rect.left + dx}px`,
      top: `${press.rect.top + dy}px`,
      right: "auto",
      bottom: "auto",
    })
  })

  const release = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.pointerID) return
    press = null
    if (!dragging) return
    dragging = false

    const dropped = e.type === "pointerup"
    const from = container.getBoundingClientRect()
    const corner = dropped ? quadrantCorner(e.clientX, e.clientY) : (container.dataset.corner as SimulatorCorner)
    container.classList.remove("dragging")
    for (const side of ["left", "top", "right", "bottom"]) container.style.removeProperty(side)
    container.dataset.corner = corner
    glideFrom(container, from)
    if (!dropped) return

    onDrop(corner)
    // The release still fires a click, which the collapsed header would take as "expand"
    swallowClick = true
    setTimeout(() => (swallowClick = false), 0)
  }
  handle.addEventListener("pointerup", release)
  handle.addEventListener("pointercancel", release)

  container.addEventListener(
    "click",
    (e) => {
      if (!swallowClick) return
      swallowClick = false
      e.stopPropagation()
    },
    true,
  )
}

/** The viewport corner nearest to a point, by which quadrant of the window it falls in. */
function quadrantCorner(x: number, y: number): SimulatorCorner {
  const vertical = y < window.innerHeight / 2 ? "top" : "bottom"
  const horizontal = x < window.innerWidth / 2 ? "left" : "right"
  return `${vertical}-${horizontal}`
}

/** Slides the container from where it was dropped into the corner it now sits in. */
function glideFrom(container: HTMLElement, from: DOMRect): void {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
  const to = container.getBoundingClientRect()
  const offset = `translate(${from.left - to.left}px, ${from.top - to.top}px)`
  container.animate?.([{ transform: offset }, { transform: "none" }], { duration: 160, easing: "ease-out" })
}
