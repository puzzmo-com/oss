import type { GameSettingsUIComponents, HostContext, MessagesReceived, Theme, ThumbnailConfig } from "../types"
import type { SimulatorMode } from "./modes"

/** Raw fixture strings keyed by path from Vite's import.meta.glob (eager, ?raw). Each value is the file's text. */
export type FixtureImports = Record<string, string | { default?: string }>

export interface SimulatorConfig {
  /** Whether to auto-start the game after READY (default: true) */
  autoStart?: boolean
  /** Initial collapsed state (default: true) */
  collapsed?: boolean
  /** Raw fixture strings from Vite's import.meta.glob (loaded with `?raw`); the game parses them itself. The daily's puzzles. */
  fixtures?: FixtureImports
  /**
   * Repeat play's pool, globbed from `pool/<bucket>/<n>.txt`: the folder `puzzmo repeat-play upload` sends. `?mode=repeatable`
   * starts the game on one of these, and `sdk.requestPuzzle()` draws from them. Leave it out for a game that makes its own
   * puzzles; requests are then answered from `fixtures`.
   */
  pool?: FixtureImports
  /** Every file under `remixes/`: `remixes/<slug>/fixtures/…` and `remixes/<slug>/pool/…`, opened with `?remix=<slug>` */
  remixes?: FixtureImports
  /** Game slug for API features (e.g. "crossword", "ribbit") */
  slug?: string
  /**
   * Whether READY_DATA carries a play session (default: true). Set to false to run the game the way
   * a host will for a mode with no puzzle. Ignored for games built on an SDK from before runtime contract "1.1".
   */
  session?: boolean
  /**
   * The `hostContext` array sent in READY_DATA, so host-context-dependent features (embed
   * settings, sandbox mode, mobile layout, …) can be exercised locally. Defaults to a single
   * desktop "app" context. The Host tab can override this at runtime (persisted per-browser,
   * applied on restart).
   */
  hostContext?: HostContext[]
  /**
   * Extra named `hostContext` presets shown in the Host tab alongside the generic built-ins —
   * how a game ships its own scenarios (e.g. crossword's partner-embed toolbar settings).
   */
  hostContextPresets?: HostContextPreset[]
  /**
   * Extra views (tabs) appended after the built-in ones. This is how a plugin ships its own
   * host-side mock — e.g. a Sound view that lists `SENSORY_EVENT`s, or a Collab view that fakes
   * a second player. Each view's `id` becomes its tab id, so keep them unique.
   */
  views?: SimulatorView[]
  /** The game's puzzmo.json `integrations`, for tabs that preview them (e.g. Cklst renders `checklists`) */
  integrations?: SimulatorIntegrations
  /**
   * Imports the game's pmmg bundle (`src/pmmgBundle`). The Vite plugin sets it when the game has one, and the Pmmg tab,
   * which draws the bundle's table board with its sprites and scene, only shows when it's set.
   */
  pmmgBundle?: () => Promise<unknown>
}

/** Loosely typed puzzmo.json `integrations`; only the parts a simulator tab reads are spelled out. */
export interface SimulatorIntegrations {
  checklists?: SimulatorChecklist[]
  [key: string]: unknown
}

/** Mirrors `ChecklistAugmentation` in packages/shared/hostAPI.d.ts, kept local because the SDK is standalone. */
export interface SimulatorChecklist {
  stableID: string
  type: string
  title?: string
  instructionsVisibleFromItemIndex?: number
  items: SimulatorChecklistItem[]
}

/** Mirrors `ChecklistAugmentationItem` in packages/shared/hostAPI.d.ts. */
export interface SimulatorChecklistItem {
  title?: string
  subtitle?: string
  expandMD?: string
  targetCount?: number
  incrementExp?: string
  filterExp?: string
  liveUpdate?: boolean
}

export type TabName = string

/**
 * Which bundle export the Thumb view previews. `image` calls `renderThumbnail`;
 * `text` calls `getShareString`. Purely a simulator UI concept — the game never sees it.
 */
export type PreviewKind = "image" | "text"

/** A named `hostContext` scenario selectable in the Host tab. */
export interface HostContextPreset {
  name: string
  context: HostContext[]
}

/** The viewport corner the simulator panel sits in, chosen by dragging its handle. */
export type SimulatorCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right"

export interface SimulatorState {
  isCollapsed: boolean
  /** Persisted across reloads; the panel grows away from this corner when expanded */
  corner: SimulatorCorner
  isPaused: boolean
  hasStarted: boolean
  activeTab: TabName
  /** The active puzzle as a raw string (file contents), sent to the game verbatim for it to parse */
  puzzleData: string | null
  originalPuzzle: string
  currentInputStr: string
  /** The game's own per-player payload, as the real host would hold it. Null until the game writes one. */
  userStorage: { state: string; stateVersion: number } | null
  /** The puzzle string applied from the Data tab, persisted across reloads. Null when unset. */
  appliedPuzzleOverride: string | null
  /** The board state applied from the Data tab, persisted across reloads. Null when unset. */
  appliedInputOverride: string | null
  completionData: any
  selectedTheme: Theme
  selectedCategory: string | null
  selectedPuzzle: string | null
  renderHost: ThumbnailConfig["renderHost"]
  renderContext: ThumbnailConfig["renderContext"]
  /** Which bundle export the Thumb view previews (image ↔ text). */
  previewKind: PreviewKind
  /** The player's settings for this game, persisted to localStorage and sent in READY_DATA */
  gameSettings: Record<string, any>
  /** True when the Kbd tab is drawing the on-screen keyboard under the game at production size */
  keyboardDocked: boolean
  /** The settings UI description from the game's INITIALIZE_SETTINGS, null until received */
  settingsComponents: GameSettingsUIComponents[] | null
  /** The resolved `hostContext` sent in READY_DATA: Host-tab override > config > default app context */
  hostContext: HostContext[]
  /** True when the Host tab's persisted override (not the vite config) is providing `hostContext` */
  hostContextIsOverridden: boolean
}

export interface MessageLogEntry {
  type: string
  data: any
  time: string
  direction: "in" | "out"
}

export interface SimulatorContext {
  state: SimulatorState
  /** What the URL opened: a daily ("puzzle"), or repeat play with `?mode=repeatable`, where `fixtures` holds the pool */
  mode: SimulatorMode
  getElement: <T extends HTMLElement>(selector: string) => T | null
  sendToGame: (type: keyof MessagesReceived, data: any) => void
  logMessage: (type: string, data: any, direction: "in" | "out") => void
  loadPuzzle: () => Promise<any>
  updateStatus: (text: string, className: string) => void
  updateTimer: (display: string, penalty?: string) => void
  setCollapsed: (collapsed: boolean) => void
  switchTab: (tab: TabName) => void
  updateThumbnail: () => void
  /** Update the badge count for a tab. Pass 0 or undefined to hide the badge. */
  updateBadge: (tabId: TabName, count: number | undefined) => void
  fixtures: Map<string, Map<string, any>> | null
  fixtureCategories: string[]
  /** Game slug for API features */
  gameSlug: string | null
}

export interface SimulatorView {
  /** Tab identifier */
  id: TabName
  /** Display label for tab button */
  label: string
  /** Returns HTML for the tab content */
  render(): string
  /** Bind event listeners after render */
  bind(context: SimulatorContext): void
  /** Called when tab becomes active */
  onActivate?(context: SimulatorContext): void
  /** Handle incoming messages from game */
  onMessage?(type: string, data: any, context: SimulatorContext): void
}
