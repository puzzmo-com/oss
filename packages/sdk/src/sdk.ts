import { normalizeReadyData } from "./bootstrapPayload"
import { createGameAnalytics, setupLinkTracking, type GameAnalyticsTracker } from "./analytics"
import type { PluginAPIs, SDKPlugin, SDKPluginContext } from "./plugins"
import type {
  MessagesSentFromEmbed,
  MessagesReceived,
  GamePlay,
  GameCompletedPlay,
  AugmentationConfig,
  CheckpointConfig,
  Theme,
  Deed,
  GameOverMessageUIComponent,
  KeyboardConfig,
  GameSettingsUIComponents,
  SettingsUIOverride,
  AvailableHaptics,
  TableNeighbor,
} from "./types"

export type SDK = PuzzmoSDK

export interface PuzzmoSDKOptions<Plugins extends readonly SDKPlugin[] = []> {
  /** Optional timeout in ms to wait for READY_DATA (default: 5000) */
  timeout?: number
  /** Plugins to extend the SDK with; each contributes a namespaced API at `sdk.plugins[name]`. */
  plugins?: Plugins
}

/** The bootstrap info a game needs to set up its board, returned by `sdk.gameReady()`. */
export type GameReadyResult = {
  /**
   * "puzzle" when the host booted a puzzle session, "repeatable" when it booted the game alone for repeat
   * play. A repeatable game either makes its own boards or is handed one from its pool, and keeps its
   * state in `storage`.
   */
  mode: "puzzle" | "repeatable"
  /**
   * The serialized puzzle, in the game's own format. Null when the host sent none: a repeatable game
   * that makes its own boards, or another mode with no puzzle. In repeatable mode it is the first
   * puzzle from the game's pool.
   */
  puzzleString: string | null
  /** The pool key of a repeatable game's puzzle, to pass back with `completeRepeatableRun`. Null otherwise. */
  puzzleKey: string | null
  /** The player's saved in-progress board state from a previous session, or null when starting fresh. */
  inputString: string | null
  /** The host's current display theme, so the game can match the surrounding page. */
  theme: Theme | null
  /** True when the player has already finished this puzzle (e.g. re-opening a completed daily). False without a session. */
  completed: boolean
  /** The raw bootstrap payload from the host: user state, the gameplay record, host context, etc. */
  readyData: MessagesReceived["READY_DATA"] | null
}

/** The question `sdk.confirm()` asks. */
export type SDKConfirmOptions = {
  title: string
  /** The explanation under the title. */
  text?: string
  /** The confirming button's text. Defaults to the host's "OK". */
  confirmLabel?: string
  /** The cancelling button's text. Defaults to the host's "Cancel". */
  cancelLabel?: string
}

/** Another puzzle from the game's pool, as `sdk.requestPuzzle()` resolves it. */
export type SDKPoolPuzzle = { puzzleKey: string; puzzleString: string }

/** What `sdk.storage.get()` hands back: the payload as the game last wrote it, with the version it wrote it under. */
export type SDKStoredState = { state: string; stateVersion: number }

/**
 * The game's own per-player store: unlocks, meta progression, an in-flight repeatable run. Opaque to
 * the host, whole-document, last write wins, 64 KB serialised. Not tied to a puzzle or a gameplay, so
 * it is there for play that has neither. Settings stay in `settings`; this is for durable game state.
 * Only kept in repeatable mode for now: a puzzle session's host does not save it, so writes there last
 * only until the page reloads.
 */
export interface SDKStorage {
  /** The payload the host handed over at boot, or null when this player has never written one. */
  get: () => SDKStoredState | null
  /**
   * Replace the stored payload. The host throttles the write and flushes on page hide, so calling
   * this on every move is fine; what the player loses in a crash is a couple of seconds. The
   * `stateVersion` is the game's own schema number, for migrating old payloads on read. Throws for a
   * state over 64 KB or a `stateVersion` below 1, which the host would refuse.
   */
  set: (state: string, stateVersion?: number) => void
}

/** A value a round event carries after its time */
export type SDKRoundEventValue = number | boolean | string | null

/**
 * One entry in a round's log: its time in ms since the round started, then up to 7 values for the server bundle's
 * replay to read. Strings hold at most 64 characters: a pile name or an op, not a payload. The host drops an event
 * that breaks these rules, which leaves the round's log short of what happened, so its replay won't verify.
 *
 * An event whose kind (its first value) starts with "@" is something the game saw rather than something the player
 * did, such as a neighbour's board from `tableNeighbors`. The replay reads it as any other, but Puzzmo leaves it out of
 * the times it reads off the log: the gaps between moves, sittings, and when a round left open last moved.
 */
export type SDKRoundEvent = readonly [number, ...SDKRoundEventValue[]]

/**
 * Repeat-play rounds, which the server replays through the game's achievements parser to decide what the
 * player unlocked. A round runs from `start()` to `completeRepeatableRun()`; one the player walks away
 * from closes as abandoned when the next starts, or after a quiet day. While the page is open Puzzmo keeps the round
 * open, and if it closes anyway (a device asleep for over a day) Puzzmo boots the game again from the server.
 */
export interface SDKRounds {
  /**
   * A round begins: a fresh deal (`new`) or the same deal again from the top (`reset`). A pool game passes
   * the key of the puzzle the host drew for it; the server only verifies a round on a key it handed out.
   */
  start: (opts: { reason: "new" | "reset"; puzzleKey?: string }) => void
  /** Adds events to the round's log, in the order they happened. The host sends them on in batches. */
  log: (...events: SDKRoundEvent[]) => void
  /**
   * Picks the round back up for a deal resumed after a reload, instead of `start()`: `events` is the round's whole log
   * (`inProgress().events`, not a copy the game saved), and later `log()` calls carry on from it. When the round closed
   * after the boot, or `events` is shorter than the server's log, the SDK emits `roundLost`: drop the deal and `start()`
   * a new one, as nothing played on it can unlock anything.
   */
  resume: (opts: { puzzleKey?: string; events: readonly SDKRoundEvent[] }) => void
  /**
   * The deal the player left mid-way, as the server holds it: the round it has open, with its pool key and puzzle (null
   * for a game that makes its own), its log so far and the resets before it. The round is the only copy of a deal in
   * progress, so don't save one: rebuild the board by replaying `events` on the puzzle, then `resume()` with them. Null
   * when no round is open, or the open one has gone quiet for a day, and then the deal `gameReady()` handed over plays.
   */
  inProgress: () => SDKRoundInProgress | null
}

/** A deal left mid-way, as `rounds.inProgress()` hands it back */
export type SDKRoundInProgress = {
  puzzleKey: string | null
  puzzleString: string | null
  events: readonly SDKRoundEvent[]
  /** Resets of this deal before the round began */
  resets: number
}

/**
 * The table: other players playing alone together see this player's game beside theirs, drawn by the host from the
 * game's own thumbnail renderer, as anywhere else Puzzmo shows a thumbnail.
 */
export interface SDKTable {
  /**
   * What other players at the table see of this game: the same strings your thumbnail renderer takes, the input as
   * `updateGameState()` takes it. Nothing is stored, so keep saving as you do. Call it once the board is built, before
   * `gameLoaded()`, then on every change: neighbours only see a player once it has been called, so a game that waits
   * for the first move hides its player until then. Pass `puzzleString` on the first call and whenever the puzzle
   * changes (a new deal), and leave it out otherwise; the host sends the latest at most once a second.
   *
   * Others see a status line under the player's name: the round's clock, which the SDK adds itself, and `stat`, one
   * number the game chooses to share with its label ready to show, e.g. `{ value: 34, label: "moves" }`. Send it with
   * every call; a label is at most 16 characters.
   */
  updateGameState: (inputString: string, opts?: { puzzleString?: string; stat?: SDKTableStat }) => void
}

/** The one number a game shares at the table beside the round's clock, its label ready to show */
export type SDKTableStat = { value: number; label: string }

/** A seat neighbour, whatever they're playing, with their latest board, as the `tableNeighbors` event hands them over */
export type SDKTableNeighbor = TableNeighbor

/** An achievement the server decided a round unlocked, as the `achievementsUnlocked` event hands it over */
export type SDKUnlockedAchievement = {
  stableID: string
  name: string
  description: string
  icon: string
  /** How hard it is to earn */
  tier: "Basic" | "Fancy" | "Rare" | "Mythic"
  /** A Puzzmo achievement any game can offer, rather than one of this game's own */
  isSiteAchievement: boolean
}

/** Player-facing game settings, rendered by the host's settings panel and persisted per-user, per-game. */
export interface SDKSettings {
  /**
   * Register the game's settings UI with the host. Component `defaultValue`s are merged
   * underneath the player's saved values, the host shows the components in its settings panel,
   * and the resolved settings object is returned. Listen for the `settingsUpdate` event to
   * react to the player changing values. Call after `gameReady()`.
   *
   * In an embed, the partner's `settingsUIOverrides` for this game are applied first: an override
   * replaces fields of the component with its `id` (a new `defaultValue`, say), and `omit` hides
   * the component and locks the setting to its default, over anything the player saved.
   */
  initialize: (components: GameSettingsUIComponents[]) => any
  /** Get the current resolved settings object. */
  get: () => any
  /** Merge changes into the current settings and persist them to the host. Returns the updated settings. */
  update: (changes: any) => any
  /**
   * The components from `initialize()` with the embed's overrides applied, omitted ones marked
   * `hidden`. Draw an in-game settings UI from these rather than from your own list.
   */
  components: () => GameSettingsUIComponents[]
}

/** The host-rendered on-screen keyboard, for games that take text or symbol input on touch devices. */
export interface SDKKeyboard {
  /** Show the on-screen keyboard with the given config. Call again to update state (e.g. to change disabled keys). */
  show: (config: KeyboardConfig) => void
  /** Hide the on-screen keyboard. */
  hide: () => void
}

/** Device haptics. The host owns the player's setting and the device bridge; a game only asks. */
export interface SDKHaptics {
  /**
   * Ask the host to fire a haptic. Fire-and-forget: it is never awaited, never reports back, and
   * is a no-op wherever the host can't deliver one, so a game can call it freely.
   *
   * Where it actually fires:
   *
   * - **Puzzmo's iOS app** — real UIKit haptics, via the native bridge.
   * - **puzzmo.com on Android/desktop** — approximated with `navigator.vibrate` by the page, which is why this goes to the host rather than
   *   vibrating from the game. Chrome blocks `navigator.vibrate` outright in cross-origin iframes (since Chrome 55), and games run in one,
   *   so a game calling it directly is silently ignored with no way to opt in — there is no Permissions-Policy feature for it.
   * - **Embeds** — no haptic. Our frame is cross-origin to the host page, so the block above applies to the host too, and there is no native
   *   bridge. The cue is still forwarded to the host page on the private message stream, so a partner can action it themselves.
   *
   * Haptics are also off entirely when the player has turned them off, and the OS may drop them
   * in silent/DND or on hardware without a motor.
   *
   * @param haptic Which feel to ask for. Named after the iOS generators; other hosts approximate.
   * @param options `id` names the cue this haptic belongs to, for host logs and the simulator.
   */
  play: (haptic: AvailableHaptics, options?: { id?: string }) => void
}

/**
 * The SDK instance returned by `createPuzzmoSDK` — a game's API surface for talking to whichever
 * host is embedding it (puzzmo.com, a partner embed, or the native apps): bootstrapping the
 * puzzle, syncing progress, reporting completion, and driving host UI like settings and the
 * on-screen keyboard.
 *
 * The expected lifecycle is: `gameReady()` → build your board from the result → `gameLoaded()` →
 * play, persisting via `updateGameState()` → `gameCompleted()` → `showCompletionScreen()`.
 */
export interface PuzzmoSDK<Plugins extends readonly SDKPlugin[] = []> {
  /**
   * The play clock. The SDK manages it for you: it starts when the host starts the game, pauses
   * and resumes with the host UI, and its display is mirrored into the host chrome twice a
   * second. Most games only need `addPenalty()` for hint or mistake costs.
   */
  timer: SDKTimer

  /** APIs contributed by the plugins passed to `createPuzzmoSDK`, keyed by plugin name. */
  plugins: PluginAPIs<Plugins>

  /**
   * Announce that the game is ready to receive data. Sends `READY` to the host and resolves with
   * the bootstrap info once the host replies: the puzzle to load, any saved in-progress state,
   * and the host theme. Call this first — every other API assumes it has resolved. Rejects when
   * the host doesn't reply within `PuzzmoSDKOptions.timeout` (default 5s).
   */
  gameReady: () => Promise<GameReadyResult>

  /**
   * Tell the host the game has parsed the puzzle, rendered, and is ready to be revealed. The
   * host dismisses its loading UI and replies with a start signal — listen via `on("start")` to
   * begin play; the timer starts then too.
   */
  gameLoaded: (state?: any) => void

  /**
   * Subscribe to a host lifecycle event: `start`, `pause`, `resume`, `retry`, `settingsUpdate`,
   * or the on-screen `keyboard*` events. Returns an unsubscribe function.
   */
  on: <T extends SDKEventType>(event: T, listener: (data?: SDKEventMap[T]) => void) => () => void

  /** Remove an event listener previously registered with `on`. */
  off: <T extends SDKEventType>(event: T, listener: (data?: SDKEventMap[T]) => void) => void

  /**
   * Save the player's in-progress state to the server so play can resume later, on any
   * device. `inputString` is the game's own serialized format — it comes back as `inputString`
   * from `gameReady()`. Call whenever the player makes a meaningful move; elapsed time is filled
   * in from the SDK timer unless provided in `play`. Ignored, with a console warning, when there is
   * no gameplay to save to: the host sent no play session, or `gameReady()` hasn't resolved yet.
   */
  updateGameState: (inputString: string, play?: Partial<GamePlay>) => void

  /**
   * Report the game as finished. Concludes the timer, fills in elapsed/penalty time when not
   * provided, and uploads the final play plus its deeds — the host uses these for scoring,
   * leaderboards, stats, and other augmentations. Pass progress as `inputString` (the same
   * string `updateGameState()` takes). Follow with `showCompletionScreen()`. Without a play session
   * the result is still reported, with no gameplay ID, when the host negotiated contract "1.1" —
   * older hosts can't record one, so the message is dropped with a console warning.
   */
  gameCompleted: (play: GameCompletedPlay, config?: AugmentationConfig) => void

  /**
   * Ask the host to show its post-game completion UI. `results` render in the completion
   * sidebar: markdown congratulations, the player's streak stats, and custom stat rows. Call
   * after `gameCompleted()`, typically once your own victory animation has finished. In repeat
   * play, `newRoundLabel` ("New Deal") puts a button for another round in the round complete
   * dialog, which `on("newRound")` hears.
   */
  showCompletionScreen: (results: GameOverMessageUIComponent[], options?: { newRoundLabel?: string }) => void

  /**
   * Record a named mid-game checkpoint. Uploads the current board state and play time, and can
   * run parts of the completion pipeline early (e.g. posting to leaderboards) via
   * `checkpointConfig.process`. A checkpoint is also the host's opportunity to show an ad when
   * `checkpointConfig.interruptible` is true. Ignored, with a console warning, when there is no
   * gameplay to save to: the host sent no play session, or `gameReady()` hasn't resolved yet.
   */
  hitCheckpoint: (checkpointName: string, checkpointConfig: CheckpointConfig, config?: AugmentationConfig) => void

  /** Player-facing game settings, rendered in the host's settings panel and persisted per-user, per-game. */
  settings: SDKSettings

  /** The game's own durable per-player state, opaque to the host. See `SDKStorage`. */
  storage: SDKStorage

  /**
   * Report a finished run of a repeatable (Anytime) mode. Unlike `gameCompleted()` there is no gameplay behind it: the host records the run
   * against the player's counters for this game and nothing more. One page hosts many runs, so the SDK timer is not concluded. Pass
   * `elapsedTimeSecs` for the run's time. Without it, a game that logs rounds is timed from its round's start (`rounds.start()`,
   * or for `rounds.resume()` the time the round had before a reload), and one that doesn't from the previous run's end (or the
   * timer's start, for the first).
   * `config.deeds` ride along as they do on completion.
   */
  completeRepeatableRun: (play?: { elapsedTimeSecs?: number; puzzleKey?: string }, config?: AugmentationConfig) => void

  /** The rounds of repeat play, logged for the server to replay. See `SDKRounds`. */
  rounds: SDKRounds

  /** What other players at the table see of this game. See `SDKTable`. */
  table: SDKTable

  /**
   * Whether the host draws `confirm()`'s question over its whole page. Where it doesn't, ask with the game's own
   * dialog instead. Call after `gameReady()`.
   */
  canConfirm: () => boolean

  /**
   * Ask a yes/no question in a dialog the host draws over its whole page, so it dims what the host draws around the
   * game too (the table's neighbours, say). Resolves true when the player confirms. Only where `canConfirm()`;
   * elsewhere it warns and resolves false. A second call while one is showing answers the first with false.
   *
   * @example
   *   const ok = sdk.canConfirm() ? await sdk.confirm({ title: "Reset this deal?", confirmLabel: "Reset" }) : await myOwnDialog()
   */
  confirm: (opts: SDKConfirmOptions) => Promise<boolean>

  /**
   * Tell the game's editor bundle something about the game, such as what's selected, when the host shows that editor
   * beside it, as Workshop does. The editor page gets `info` unchanged as `editorInfo`, so its shape is up to the game.
   * Elsewhere it sends nothing. Call after `gameReady()`.
   *
   * @example
   *   sdk.sendEditorInfo({ selected: { row: 2, col: 4 } })
   */
  sendEditorInfo: (info: unknown) => void

  /**
   * Ask the host for another puzzle from the game's pool, for a repeatable game whose puzzles come from
   * the host (the first arrives with `gameReady()`). Leave `buckets` out to draw from the whole pool, and
   * set it only when the game wants a particular kind of puzzle, such as difficulties chosen by the player:
   * the draw is uniform across whichever buckets it covers. `exclude` is the game's own recent keys, newest
   * last, which the host avoids while it can. Rejects when the game has no pool, a bucket does not exist,
   * or the host does not answer in time. A game that sends READY again is handed the last puzzle drawn, so
   * one that draws ahead should keep the puzzle in play in its storage rather than rely on the boot's.
   */
  requestPuzzle: (opts?: { buckets?: readonly string[]; exclude?: readonly string[] }) => Promise<SDKPoolPuzzle>

  /** The host-rendered on-screen keyboard, for games that take text or symbol input on touch devices. */
  keyboard: SDKKeyboard

  /** Device haptics, where the host can deliver them. See `SDKHaptics.play` for where that is. */
  haptics: SDKHaptics

  /**
   * The raw postMessage transport to the host — an escape hatch for protocol messages the SDK
   * doesn't wrap.
   *
   * @internal
   */
  _hostAPI: {
    sendMessage: <T extends keyof SupportedOutgoingMessages>(type: T, json: SupportedOutgoingMessages[T]) => void
    onMessage: <T extends keyof SupportedIncomingMessages>(type: T, handler: (data: SupportedIncomingMessages[T]) => void) => () => void
  }
}

export type SupportedOutgoingMessages = Pick<
  MessagesSentFromEmbed,
  | "READY"
  | "READY_GAME_LOADED"
  | "GAME_COMPLETED"
  | "SHOW_GAME_COMPLETE_SCREEN"
  | "TIMER_TICK"
  | "TIMER_SYNC"
  | "UPLOAD_NEW_GAME_STATE"
  | "UPDATE_GAME_USER_STATE"
  | "COMPLETE_REPEATABLE_RUN"
  | "START_REPEATABLE_ROUND"
  | "RESUME_REPEATABLE_ROUND"
  | "UPDATE_TABLE_GAME_STATE"
  | "APPEND_REPEATABLE_ROUND_LOG"
  | "REQUEST_PUZZLE"
  | "REQUEST_CONFIRM"
  | "EDITOR_INFO"
  | "HIT_CHECKPOINT"
  | "KEYBOARD_UPDATE_CONFIG"
  | "INITIALIZE_SETTINGS"
  | "UPDATE_SETTINGS_FROM_EMBED"
  | "SENSORY_EVENT"
>

export type SupportedIncomingMessages = Pick<
  MessagesReceived,
  | "READY_DATA"
  | "START_GAME"
  | "PAUSE_GAME"
  | "RESUME_GAME"
  | "SETTINGS_UPDATE"
  | "RETRY_PUZZLE"
  | "KEYBOARD_KEY_PRESS"
  | "KEYBOARD_CURSOR_CHANGE"
  | "KEYBOARD_CURSOR_END"
  | "PUZZLE_DATA"
  | "ACHIEVEMENTS_UNLOCKED"
  | "REPEATABLE_ROUND_LOST"
  | "NEW_REPEATABLE_ROUND"
  | "TABLE_NEIGHBORS"
  | "CONFIRM_ANSWER"
  | "PREVIEW_UPDATE"
>

type MessageHandler<T extends keyof SupportedIncomingMessages> = (data: SupportedIncomingMessages[T]) => void

export type SDKEventMap = {
  start: void
  pause: void
  resume: void
  retry: void
  /** The player changed a setting in the host UI. The payload is the full resolved settings object. */
  settingsUpdate: any
  /** A key on the on-screen keyboard was tapped. */
  keyboardKeyPress: { key: string }
  /** The drag cursor moved across the keyboard. Only fires when `supportsDragCursor` is true. */
  keyboardCursorChange: { position: [number, number] }
  /** The drag cursor was released. Only fires when `supportsDragCursor` is true. */
  keyboardCursorEnd: void
  /** The repeat-play round in progress or just finished unlocked these. The host shows them over the game; a game need not. */
  achievementsUnlocked: { achievements: SDKUnlockedAchievement[] }
  /**
   * The deal passed to `rounds.resume()` has no round on the server, so nothing played on it can unlock an achievement.
   * Drop the deal and start a new one with `rounds.start({ reason: "new" })`. Not sent once the game has started a round.
   */
  roundLost: void
  /**
   * The player pressed the round complete dialog's button for another round, which `showCompletionScreen`'s
   * `newRoundLabel` put there. Deal as the game's own New Deal does.
   */
  newRound: void
  /**
   * The player's seat neighbours, whatever they're playing, with their latest boards, whenever one changes: at most
   * about once a second each, and empty once nobody is beside them. Only a `sameGame` neighbour's board is in this
   * game's format. To measure a race against them, log what you saw to the round (`sdk.rounds.log`), so the server
   * bundle replays it with the player's own moves and Puzzmo decides the unlock.
   */
  tableNeighbors: { neighbors: SDKTableNeighbor[] }
  /**
   * The editor page beside the game called its `updatePreview()`, where a host shows one, as Workshop does. Show it
   * without starting over: `puzzleString` is the puzzle as it is now, when that changed, and `info` is whatever the page
   * sent, or null once it closes. The other direction is `sendEditorInfo()`.
   */
  previewUpdate: { puzzleString?: string; info: unknown }
}

export type SDKEventType = keyof SDKEventMap

export interface SDKTimer {
  /** Get elapsed time in milliseconds */
  timeMs: () => number
  /** Get elapsed time in seconds */
  timeSecs: () => number
  /** Get added/penalty time in milliseconds */
  addedTimeMs: () => number
  /** Get added/penalty time in seconds */
  addedTimeSecs: () => number
  /** Get elapsed time without penalties in seconds */
  timeWithoutPenaltySecs: () => number
  /** Get formatted display strings [elapsed, added] */
  display: () => [string, string]
  /** Add penalty time in milliseconds */
  addPenalty: (ms: number) => void
  /** Set the total penalty time in milliseconds, for games which derive it from their state */
  setPenalty: (ms: number) => void
  /** Check if timer is paused */
  isPaused: () => boolean
  /** Check if timer has been started */
  isRunning: () => boolean
  /** Pause the timer (same as a host-sent PAUSE_GAME); emits "pause" on an actual transition. */
  pause: () => void
  /** Resume the timer (same as a host-sent RESUME_GAME); emits "resume" on an actual transition. */
  resume: () => void
}

function formatTime(timeMs: number): string {
  const isAnHourOrMore = timeMs >= 60 * 60 * 1000
  return new Date(timeMs)
    .toISOString()
    .slice(isAnHourOrMore ? 11 : 14, -1)
    .split(".")[0]
}

function createTimer(
  initialTimeMs = 0,
  initialAddedTimeMs = 0,
): Omit<SDKTimer, "pause" | "resume"> & {
  _init: () => void
  _pause: () => void
  _resume: () => void
  _reset: (initialTimeMs?: number, initialAddedTimeMs?: number) => void
  _conclude: () => void
} {
  let baseTime = initialTimeMs
  let addedTime = initialAddedTimeMs
  let pausedTime = 0
  let concludeTime: number | undefined

  let startDate: number | undefined = undefined
  let pausedDate: number | undefined = undefined

  const getTime = (): number => {
    if (startDate === undefined) return baseTime + addedTime
    if (concludeTime !== undefined) return concludeTime
    const now = pausedDate ?? performance.now()
    const elapsed = now - startDate - pausedTime
    return baseTime + addedTime + elapsed
  }

  return {
    _init: () => {
      if (startDate === undefined) {
        startDate = performance.now()
        pausedDate = undefined
      }
    },
    _pause: () => {
      if (pausedDate !== undefined || startDate === undefined) return
      pausedDate = performance.now()
    },
    _resume: () => {
      if (pausedDate === undefined) return
      pausedTime += performance.now() - pausedDate
      pausedDate = undefined
    },
    _reset: (newInitialTimeMs = 0, newInitialAddedTimeMs = 0) => {
      baseTime = newInitialTimeMs
      addedTime = newInitialAddedTimeMs
      pausedTime = 0
      concludeTime = undefined
      startDate = undefined
      pausedDate = undefined
    },
    _conclude: () => {
      if (pausedDate !== undefined) {
        concludeTime = getTime()
        return
      }
      if (startDate === undefined) {
        concludeTime = baseTime + addedTime
        return
      }
      concludeTime = getTime()
    },
    timeMs: () => getTime(),
    timeSecs: () => getTime() / 1000,
    addedTimeMs: () => addedTime,
    addedTimeSecs: () => addedTime / 1000,
    timeWithoutPenaltySecs: () => (getTime() - addedTime) / 1000,
    addPenalty: (ms: number) => {
      addedTime += ms
    },
    setPenalty: (ms: number) => {
      addedTime = ms
    },
    isPaused: () => pausedDate !== undefined || startDate === undefined,
    isRunning: () => startDate !== undefined && pausedDate === undefined,
    display: () => {
      const elapsed = getTime() - addedTime
      const elapsedStr = formatTime(Math.max(0, elapsed))
      const addedStr = addedTime === 0 ? "" : formatTime(addedTime)
      return [elapsedStr, addedStr]
    },
  }
}

function createHostAPI() {
  const messageHandlers = new Map<string, Set<(data: any) => void>>()
  const sendWatchers = new Map<string, Set<(json: any) => void>>()

  const sendMessage = <T extends keyof SupportedOutgoingMessages>(type: T, json: SupportedOutgoingMessages[T]) => {
    const message = { type, json, _: "p", __: "mp", private: true }

    if ("parent" in window && window.parent !== window) window.parent.postMessage(message, "*")

    window.postMessage(message, "*")

    if ("webkit" in window && (window as any).webkit?.messageHandlers?.app) (window as any).webkit.messageHandlers.app.postMessage(message)

    if ("puzzmoMessageString" in window) (window as any).puzzmoMessageString(JSON.stringify(message))

    if ("ReactNativeWebView" in window && (window as any).ReactNativeWebView?.postMessage)
      (window as any).ReactNativeWebView.postMessage(JSON.stringify(message))

    if (type !== "TIMER_TICK" && type !== "TIMER_SYNC") console.log("[Puzzmo SDK] sent:", type, json)

    // A watcher runs inside the game's own call, so one that throws must not break it.
    sendWatchers.get(type)?.forEach((watcher) => {
      try {
        watcher(json)
      } catch (error) {
        console.error(`[Puzzmo SDK] a watcher of ${type} threw:`, error)
      }
    })
  }

  const onMessage = <T extends keyof SupportedIncomingMessages>(type: T, handler: MessageHandler<T>) => {
    if (!messageHandlers.has(type)) messageHandlers.set(type, new Set())
    messageHandlers.get(type)!.add(handler)

    return () => {
      messageHandlers.get(type)?.delete(handler)
    }
  }

  /** Runs `watcher` synchronously each time a message of `type` is sent. Returns an unsubscribe function. */
  const onSend = (type: string, watcher: (json: any) => void) => {
    if (!sendWatchers.has(type)) sendWatchers.set(type, new Set())
    sendWatchers.get(type)!.add(watcher)

    return () => {
      sendWatchers.get(type)?.delete(watcher)
    }
  }

  if (typeof window !== "undefined") {
    window.addEventListener("message", (event) => {
      if (!event?.data?.type) return
      const msgType = event.data.type as string
      const handlers = messageHandlers.get(msgType)
      if (handlers) {
        const msgData = event.data.data ?? event.data.json ?? {}
        if (msgType !== "TIMER_TICK" && msgType !== "TIMER_SYNC") console.log("[Puzzmo SDK] received:", msgType, msgData)
        handlers.forEach((handler) => handler(msgData))
      }
    })
  }

  return { sendMessage, onMessage, onSend }
}

/**
 * The host<->game contract this SDK speaks, declared in READY and READY_GAME_LOADED: games read
 * `game` and `session`, and handle `session` being absent. Hosts on "1.0" always send a session.
 */
const sdkRuntimeContract = "1.1"

const hostAPI = createHostAPI()

/** A puzzle request covers a round trip to the API and a blob read, so it gets longer than READY_DATA */
const puzzleRequestTimeoutMs = 10_000

/** Creates a Puzzmo SDK instance for communicating with the Puzzmo host */
export const createPuzzmoSDK = <const Plugins extends readonly SDKPlugin[] = []>(
  options: PuzzmoSDKOptions<Plugins> = {},
): PuzzmoSDK<Plugins> => {
  let readyData: MessagesReceived["READY_DATA"] | null = null
  let readyDataResolve: ((data: MessagesReceived["READY_DATA"]) => void) | null = null

  const getGameplay = () => readyData?.session?.gameplay
  const getGameplayID = () => getGameplay()?.id ?? null
  const getPuzzleString = () => readyData?.session?.puzzle.puzzle ?? readyData?.repeatablePuzzle?.puzzle ?? null
  const getBoardState = () => getGameplay()?.boardState ?? null
  const getTheme = () => readyData?.theme ?? null
  // Mirrors what the host holds, so get() reflects the game's own writes within a session
  let storedState: SDKStoredState | null = null
  let lastRunEndedAtSecs = 0
  // Where the open round began on the timer, for the table's clock; null when the game logs no rounds
  let roundStartedAtSecs: number | null = null
  // What the game last showed the table, sent again with a new clock when the timer pauses or resumes
  let lastTableState: { inputString: string; stat?: SDKTableStat } | null = null
  // Events logged in the round in progress, so each batch says where it starts and a resend is harmless
  let roundLogLength = 0
  // A resumed deal waiting on the host to find its round, so only it can be told the round is lost
  let awaitingResume = false
  let warnedStorageUnsaved = false
  const getCompleted = () => getGameplay()?.completed ?? false

  let warnedNoSession = false
  /** Warns once that a call was dropped: before READY_DATA arrived, or the host sent no play session */
  const warnNoSession = (method: string) => {
    if (warnedNoSession) return
    warnedNoSession = true
    const reason = readyData
      ? "the host sent no play session, so there is no gameplay to save to"
      : "it was called before gameReady() resolved"
    console.warn(`[Puzzmo SDK] ${method}() was ignored: ${reason}`)
  }

  const eventListeners = new Map<SDKEventType, Set<(data?: any) => void>>()

  // The resolved settings object — seeded from READY_DATA's saved values, then component
  // defaults are merged underneath when the game calls settings.initialize
  let currentSettings: any | null = null
  // What settings.initialize registered, after an embed's overrides
  let settingsComponents: GameSettingsUIComponents[] = []
  // Settings an embed has hidden, held at these values whatever the player saved
  let lockedSettings: Record<string, unknown> = {}
  const resolvedSettings = () => ({ ...currentSettings, ...lockedSettings })

  // ClickHouse game analytics — sends the same lifecycle events the runtime tracks
  // (page_view, gameplay_active, active_30s, completed, link_click). Disabled on localhost.
  let analytics: GameAnalyticsTracker | null = null
  let analyticsCompletedAtStart = false

  const trackAnalyticsEvent = (type: string, json?: any) => {
    // Don't re-send progression events for a game that was already completed when loaded
    if (analyticsCompletedAtStart) return
    analytics?.trackEvent(type, json)
  }

  const internalTimer = createTimer()
  let timerTickInterval: ReturnType<typeof setInterval> | null = null
  let timerSyncInterval: ReturnType<typeof setInterval> | null = null

  const startTimerIntervals = () => {
    if (timerTickInterval) return

    timerTickInterval = setInterval(() => {
      if (internalTimer.isPaused()) return
      const [elapsed, added] = internalTimer.display()
      hostAPI.sendMessage("TIMER_TICK", { display: [elapsed, added] })
    }, 500)

    timerSyncInterval = setInterval(() => {
      if (internalTimer.isPaused()) return
      hostAPI.sendMessage("TIMER_SYNC", Math.floor(internalTimer.timeWithoutPenaltySecs()))
    }, 10000)
  }

  const stopTimerIntervals = () => {
    if (timerTickInterval) {
      clearInterval(timerTickInterval)
      timerTickInterval = null
    }
    if (timerSyncInterval) {
      clearInterval(timerSyncInterval)
      timerSyncInterval = null
    }
  }

  const emit = <T extends SDKEventType>(event: T, data?: SDKEventMap[T]) => {
    const listeners = eventListeners.get(event)
    if (listeners) listeners.forEach((listener) => listener(data))
  }

  hostAPI.onMessage("START_GAME", () => {
    internalTimer._init()
    startTimerIntervals()
    emit("start")
    // A game shows the table its board before it starts, so its clock only starts here
    resendTableStatus()
  })

  // Shared by the host-sent PAUSE_GAME/RESUME_GAME messages and the game-initiated
  // sdk.timer.pause()/resume() below, so both paths stop/start the same timer identically.
  const pauseTimer = () => {
    const wasPaused = internalTimer.isPaused()
    internalTimer._pause()
    if (internalTimer.isPaused() !== wasPaused) emit("pause")
  }
  const resumeTimer = () => {
    const wasPaused = internalTimer.isPaused()
    internalTimer._resume()
    if (internalTimer.isPaused() !== wasPaused) emit("resume")
  }

  // The table's clock for the round on screen, from its start, or from the last run's end for a game logging no rounds
  const tableStatus = (stat?: SDKTableStat) => {
    const timerSecs = internalTimer.timeWithoutPenaltySecs()
    const from = roundStartedAtSecs ?? lastRunEndedAtSecs
    // A timer reset since (a retry restarts it) leaves it short of the start, so the clock reads from the reset
    const secs = Math.max(0, Math.floor(timerSecs >= from ? timerSecs - from : timerSecs))
    return { secs, running: !internalTimer.isPaused(), ...(stat ? { stat: { value: stat.value, label: stat.label } } : {}) }
  }
  // Neighbours' pages count the clock on themselves, so they hear when it stops and starts
  const resendTableStatus = () => {
    if (!lastTableState) return
    hostAPI.sendMessage("UPDATE_TABLE_GAME_STATE", { inputString: lastTableState.inputString, status: tableStatus(lastTableState.stat) })
  }
  const pauseThenTell = () => {
    pauseTimer()
    resendTableStatus()
  }
  const resumeThenTell = () => {
    resumeTimer()
    resendTableStatus()
  }

  hostAPI.onMessage("PAUSE_GAME", pauseThenTell)
  hostAPI.onMessage("RESUME_GAME", resumeThenTell)

  hostAPI.onMessage("SETTINGS_UPDATE", (data) => {
    currentSettings = { ...currentSettings, ...data }
    emit("settingsUpdate", resolvedSettings())
  })

  hostAPI.onMessage("KEYBOARD_KEY_PRESS", (data) => emit("keyboardKeyPress", data))
  hostAPI.onMessage("KEYBOARD_CURSOR_CHANGE", (data) => emit("keyboardCursorChange", data))
  hostAPI.onMessage("KEYBOARD_CURSOR_END", () => emit("keyboardCursorEnd"))
  hostAPI.onMessage("ACHIEVEMENTS_UNLOCKED", (data) => emit("achievementsUnlocked", data))
  hostAPI.onMessage("TABLE_NEIGHBORS", (data) => emit("tableNeighbors", data))
  hostAPI.onMessage("PREVIEW_UPDATE", (data) => emit("previewUpdate", data))
  hostAPI.onMessage("REPEATABLE_ROUND_LOST", () => {
    // The game may have started a new deal while the host was asking, and that one has a round of its own
    if (!awaitingResume) return
    awaitingResume = false
    emit("roundLost")
  })
  hostAPI.onMessage("NEW_REPEATABLE_ROUND", () => emit("newRound"))

  // Puzzle requests in flight, by nonce, each settled by its PUZZLE_DATA or a timeout
  const puzzleRequests = new Map<string, { resolve: (puzzle: SDKPoolPuzzle) => void; reject: (error: Error) => void }>()
  let puzzleRequestCount = 0

  hostAPI.onMessage("PUZZLE_DATA", (data) => {
    const request = puzzleRequests.get(data.nonce)
    if (!request) return
    puzzleRequests.delete(data.nonce)
    if ("failed" in data) request.reject(new Error(data.error))
    else request.resolve({ puzzleKey: data.puzzle.key, puzzleString: data.puzzle.puzzle })
  })

  // The question the host is showing, settled by its CONFIRM_ANSWER
  let pendingConfirm: { nonce: string; resolve: (confirmed: boolean) => void } | null = null
  let confirmCount = 0
  hostAPI.onMessage("CONFIRM_ANSWER", (data) => {
    if (!pendingConfirm || pendingConfirm.nonce !== data.nonce) return
    const { resolve } = pendingConfirm
    pendingConfirm = null
    resolve(data.confirmed === true)
  })

  hostAPI.onMessage("RETRY_PUZZLE", () => {
    internalTimer._reset()
    stopTimerIntervals()
    emit("retry")
  })

  hostAPI.onMessage("READY_DATA", (data) => {
    const bootstrapData = normalizeReadyData(data as MessagesReceived["READY_DATA"])
    readyData = bootstrapData

    const gamePlayed = bootstrapData.session?.gameplay

    // userState.gameSettings is a map keyed by game slug; older records can hold the
    // value as a JSON string rather than an object
    if (currentSettings === null) {
      const gameSlug = bootstrapData.game.slug
      let saved = gameSlug ? bootstrapData.userState?.gameSettings?.[gameSlug] : null
      if (typeof saved === "string") {
        try {
          saved = JSON.parse(saved)
        } catch {
          saved = null
        }
      }
      currentSettings = saved ?? {}
    }
    if (gamePlayed) {
      const existingTime = (gamePlayed.elapsedTimeSecs ?? 0) * 1000
      const existingAddedTime = (gamePlayed.additionalTimeAddedSecs ?? 0) * 1000
      internalTimer._reset(existingTime, existingAddedTime)
    }

    // Wire up analytics once, from the first bootstrap payload
    if (!analytics) {
      analytics = createGameAnalytics(bootstrapData)
      analyticsCompletedAtStart = gamePlayed?.completed ?? false
      // Link clicks are tracked even for already-completed games, matching the runtime
      if (analytics) setupLinkTracking((info) => analytics!.trackLinkClick(info))
    }

    if (readyDataResolve) {
      readyDataResolve(bootstrapData)
      readyDataResolve = null
    }
  })

  const timer: SDKTimer = {
    timeMs: () => internalTimer.timeMs(),
    timeSecs: () => internalTimer.timeSecs(),
    addedTimeMs: () => internalTimer.addedTimeMs(),
    addedTimeSecs: () => internalTimer.addedTimeSecs(),
    timeWithoutPenaltySecs: () => internalTimer.timeWithoutPenaltySecs(),
    display: () => internalTimer.display(),
    addPenalty: (ms: number) => internalTimer.addPenalty(ms),
    setPenalty: (ms: number) => internalTimer.setPenalty(ms),
    isPaused: () => internalTimer.isPaused(),
    isRunning: () => internalTimer.isRunning(),
    pause: pauseThenTell,
    resume: resumeThenTell,
  }

  // Wire up plugins. Each gets the host transport (open to the full protocol), the timer, and
  // the bootstrap payload, and contributes a namespaced API onto `sdk.plugins[name]`.
  const pluginContext: SDKPluginContext = {
    send: (type, json) => hostAPI.sendMessage(type as keyof SupportedOutgoingMessages, json as never),
    on: (type, handler) => hostAPI.onMessage(type as keyof SupportedIncomingMessages, handler),
    onSend: hostAPI.onSend,
    timer,
    bootstrap: () => readyData,
  }
  const pluginAPIs: Record<string, unknown> = {}
  for (const plugin of options.plugins ?? []) pluginAPIs[plugin.name] = plugin.setup(pluginContext)

  return {
    timer,

    plugins: pluginAPIs as PluginAPIs<Plugins>,

    gameReady: async () => {
      hostAPI.sendMessage("READY", { runtimeContract: sdkRuntimeContract })

      // READY_DATA may already be here, answering an earlier READY
      if (!readyData) {
        const timeout = options.timeout ?? 5000
        await new Promise<MessagesReceived["READY_DATA"]>((resolve, reject) => {
          readyDataResolve = resolve
          setTimeout(() => {
            if (readyDataResolve) {
              readyDataResolve = null
              reject(new Error(`Timeout waiting for READY_DATA after ${timeout}ms`))
            }
          }, timeout)
        })
      }

      const inputString = getBoardState()
      const result: GameReadyResult = {
        mode: readyData?.repeatable ? "repeatable" : "puzzle",
        puzzleString: getPuzzleString(),
        puzzleKey: readyData?.repeatable ? (readyData.repeatablePuzzle?.key ?? null) : null,
        inputString,
        theme: getTheme(),
        completed: getCompleted(),
        readyData,
      }
      // boardState is the pre-rename spelling of inputString, kept for untyped callers
      return { ...result, boardState: inputString } as GameReadyResult
    },

    gameLoaded: (state: any = {}) => {
      hostAPI.sendMessage("READY_GAME_LOADED", {
        state,
        gameRuntimeContract: sdkRuntimeContract,
        embedRuntimeContract: "1.0",
      })
      trackAnalyticsEvent("READY_GAME_LOADED")
    },

    on: <T extends SDKEventType>(event: T, listener: (data?: SDKEventMap[T]) => void): (() => void) => {
      if (!eventListeners.has(event)) eventListeners.set(event, new Set())
      eventListeners.get(event)!.add(listener)
      return () => {
        eventListeners.get(event)?.delete(listener)
      }
    },

    off: <T extends SDKEventType>(event: T, listener: (data?: SDKEventMap[T]) => void) => {
      eventListeners.get(event)?.delete(listener)
    },

    updateGameState: (inputString: string, play?: Partial<GamePlay>) => {
      const gameplayID = getGameplayID()
      if (!gameplayID) return warnNoSession("updateGameState")

      hostAPI.sendMessage("UPLOAD_NEW_GAME_STATE", {
        id: gameplayID,
        input: {
          boardState: inputString,
          elapsedTimeSecs: play?.elapsedTimeSecs ?? internalTimer.timeWithoutPenaltySecs(),
          additionalTimeAddedSecs: play?.additionalTimeAddedSecs ?? internalTimer.addedTimeSecs(),
          collabUserReferences: [],
        },
      })
      trackAnalyticsEvent("UPLOAD_NEW_GAME_STATE")
    },

    gameCompleted: (play: GameCompletedPlay, config?: AugmentationConfig) => {
      internalTimer._conclude()
      stopTimerIntervals()

      // Games say inputString; the wire and database say boardState. Untyped callers
      // may still send the old boardState spelling, so keep accepting it at runtime.
      const { inputString, ...rest } = play
      const finalPlay: Partial<GamePlay> = {
        ...rest,
        boardState: inputString ?? (play as { boardState?: string }).boardState,
        elapsedTimeSecs: play.elapsedTimeSecs ?? internalTimer.timeWithoutPenaltySecs(),
        additionalTimeAddedSecs: play.additionalTimeAddedSecs ?? internalTimer.addedTimeSecs(),
      }

      const deeds: Deed[] = (config?.deeds as any) ?? []
      deeds.push({ id: "points", value: play.pointsAwarded })
      deeds.push({
        id: "time",
        value: Math.round(finalPlay.elapsedTimeSecs ?? 0) + Math.round(finalPlay.additionalTimeAddedSecs ?? 0),
      })

      const gameplayID = getGameplayID()
      // Without a session there's no gameplay ID; only hosts which negotiated "1.1" know to record
      // an id-less completion. A pre-1.1 host sending no gameplay is a host bug, not sessionless play.
      const sessionlessHost = readyData && !readyData.session && readyData.appRuntimeContract === "1.1"
      if (gameplayID || sessionlessHost) {
        hostAPI.sendMessage("GAME_COMPLETED", {
          id: gameplayID ?? undefined,
          input: finalPlay,
          config,
        })
        trackAnalyticsEvent("GAME_COMPLETED", { input: finalPlay })
      } else {
        warnNoSession("gameCompleted")
      }
    },

    showCompletionScreen: (results: GameOverMessageUIComponent[], options?: { newRoundLabel?: string }) => {
      // showRetry stays in the message contract for a future host play-again button; no host renders one yet
      const newRoundLabel = options?.newRoundLabel?.trim()
      hostAPI.sendMessage("SHOW_GAME_COMPLETE_SCREEN", { results, showRetry: true, ...(newRoundLabel ? { newRoundLabel } : {}) })
    },

    hitCheckpoint: (checkpointName: string, checkpointConfig: CheckpointConfig, config?: AugmentationConfig) => {
      const gameplayID = getGameplayID()
      if (!gameplayID) return warnNoSession("hitCheckpoint")

      const inputStr = getBoardState() ?? ""
      const play: Partial<GamePlay> = {
        elapsedTimeSecs: internalTimer.timeWithoutPenaltySecs(),
        additionalTimeAddedSecs: internalTimer.addedTimeSecs(),
      }

      hostAPI.sendMessage("HIT_CHECKPOINT", {
        checkpointName,
        gameplay: { inputStr, play },
        checkpointConfig,
        augConfig: config ?? {},
      })
    },

    completeRepeatableRun: (play?: { elapsedTimeSecs?: number; puzzleKey?: string }, config?: AugmentationConfig) => {
      // The timer runs on across runs, so a run's default time is measured from its round's start, for a game that logs
      // rounds (one resumed after a reload starts before it, as the timer restarted), else from where the last run ended
      const timerSecs = internalTimer.timeWithoutPenaltySecs()
      const from = roundStartedAtSecs ?? lastRunEndedAtSecs
      // A timer reset since (a retry restarts it) leaves it short of the start, so the run is timed from the reset
      const sinceStart = timerSecs >= from ? timerSecs - from : timerSecs
      lastRunEndedAtSecs = timerSecs
      const elapsedTimeSecs = Math.round(play?.elapsedTimeSecs ?? sinceStart)
      // The run's own time is the time deed; one the game passed would be a second, conflicting value
      const gameDeeds = ((config?.deeds as Deed[] | undefined) ?? []).filter((deed) => deed.id !== "time")
      const deedValues = [...gameDeeds, { id: "time", value: elapsedTimeSecs }]
      const puzzleKey = play?.puzzleKey
      hostAPI.sendMessage("COMPLETE_REPEATABLE_RUN", { input: { deedValues, elapsedTimeSecs, ...(puzzleKey ? { puzzleKey } : {}) } })
      trackAnalyticsEvent("COMPLETE_REPEATABLE_RUN", { elapsedTimeSecs })
    },

    rounds: {
      start: (opts) => {
        roundLogLength = 0
        roundStartedAtSecs = internalTimer.timeWithoutPenaltySecs()
        awaitingResume = false
        hostAPI.sendMessage("START_REPEATABLE_ROUND", { reason: opts.reason, ...(opts.puzzleKey ? { puzzleKey: opts.puzzleKey } : {}) })
      },
      resume: (opts) => {
        roundLogLength = opts.events.length
        // The round has run as long as its last event, in ms from its start, so the clock carries on from there
        const lastEventMs = Number(opts.events[opts.events.length - 1]?.[0]) || 0
        roundStartedAtSecs = internalTimer.timeWithoutPenaltySecs() - lastEventMs / 1000
        awaitingResume = true
        hostAPI.sendMessage("RESUME_REPEATABLE_ROUND", {
          events: opts.events.map((ev) => [...ev]),
          ...(opts.puzzleKey ? { puzzleKey: opts.puzzleKey } : {}),
        })
      },
      inProgress: () => {
        const open = readyData?.repeatableOpenRound
        if (!open || !Array.isArray(open.events)) return null
        return { puzzleKey: open.puzzleKey, puzzleString: open.puzzle, events: open.events, resets: open.resets }
      },
      log: (...events) => {
        if (!events.length) return
        hostAPI.sendMessage("APPEND_REPEATABLE_ROUND_LOG", { from: roundLogLength, events: events.map((ev) => [...ev]) })
        roundLogLength += events.length
      },
    },

    table: {
      updateGameState: (inputString, opts) => {
        lastTableState = { inputString, ...(opts?.stat ? { stat: opts.stat } : {}) }
        hostAPI.sendMessage("UPDATE_TABLE_GAME_STATE", {
          inputString,
          ...(opts?.puzzleString !== undefined ? { puzzleString: opts.puzzleString } : {}),
          status: tableStatus(opts?.stat),
        })
      },
    },

    requestPuzzle: (opts?: { buckets?: readonly string[]; exclude?: readonly string[] }) =>
      new Promise<SDKPoolPuzzle>((resolve, reject) => {
        const nonce = `puzzle-${++puzzleRequestCount}`
        const timer = setTimeout(() => {
          if (!puzzleRequests.delete(nonce)) return
          reject(new Error(`Timeout waiting for PUZZLE_DATA after ${puzzleRequestTimeoutMs}ms`))
        }, puzzleRequestTimeoutMs)
        const settle =
          <T>(fn: (value: T) => void) =>
          (value: T) => {
            clearTimeout(timer)
            fn(value)
          }
        puzzleRequests.set(nonce, { resolve: settle(resolve), reject: settle(reject) })
        hostAPI.sendMessage("REQUEST_PUZZLE", {
          nonce,
          buckets: opts?.buckets ? [...opts.buckets] : undefined,
          exclude: opts?.exclude ? [...opts.exclude] : undefined,
        })
      }),

    canConfirm: () => readyData?.hostDialogs?.confirm === true,

    sendEditorInfo: (info) => {
      if (readyData?.editorInfo === true) hostAPI.sendMessage("EDITOR_INFO", { info })
    },

    confirm: (opts: SDKConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        if (readyData?.hostDialogs?.confirm !== true) {
          console.warn("[Puzzmo SDK] confirm() was answered no: this host draws no confirm dialog, check canConfirm() first")
          resolve(false)
          return
        }
        // The host replaces a showing question with the new one, so the old one's answer is no
        pendingConfirm?.resolve(false)
        const nonce = `confirm-${++confirmCount}`
        pendingConfirm = { nonce, resolve }
        const { title, text, confirmLabel, cancelLabel } = opts
        hostAPI.sendMessage("REQUEST_CONFIRM", { nonce, title, text, confirmLabel, cancelLabel })
      }),

    storage: {
      get: () => {
        if (storedState) return storedState
        const fromHost = readyData?.viewerStorage
        return fromHost && fromHost.state != null ? { state: fromHost.state, stateVersion: fromHost.stateVersion } : null
      },
      set: (state: string, stateVersion = 1) => {
        // The host's limits, checked here so a write it would refuse fails at the call instead of looking saved
        const sizeBytes = new TextEncoder().encode(state).length
        if (sizeBytes > storageMaxBytes) throw new Error(`[sdk.storage] State is ${sizeBytes} bytes, over the ${storageMaxBytes} byte cap`)
        if (!Number.isInteger(stateVersion) || stateVersion < 1) throw new Error("[sdk.storage] stateVersion must be a positive integer")
        if (readyData && !readyData.repeatable && !warnedStorageUnsaved) {
          warnedStorageUnsaved = true
          console.warn("[sdk.storage] Only repeat play saves storage for now; this write lasts until the page reloads")
        }
        storedState = { state, stateVersion }
        hostAPI.sendMessage("UPDATE_GAME_USER_STATE", { state, stateVersion })
      },
    },

    settings: {
      initialize: (components: GameSettingsUIComponents[]) => {
        const overridden = applySettingsOverrides(components, embedSettingsOverrides(readyData))
        settingsComponents = overridden.components
        lockedSettings = overridden.locked
        currentSettings = { ...settingsDefaultsFromComponents(settingsComponents), ...currentSettings }
        const settings = resolvedSettings()
        hostAPI.sendMessage("INITIALIZE_SETTINGS", { components: settingsComponents, settings })
        return settings
      },
      get: resolvedSettings,
      update: (changes: any) => {
        // Locked values stay out of what is saved, so the player's own choice outlives the embed's
        const unlocked = Object.entries(changes ?? {}).filter(([name]) => !(name in lockedSettings))
        currentSettings = { ...currentSettings, ...Object.fromEntries(unlocked) }
        hostAPI.sendMessage("UPDATE_SETTINGS_FROM_EMBED", { settings: currentSettings })
        return resolvedSettings()
      },
      components: () => settingsComponents,
    },

    keyboard: {
      show: (config: KeyboardConfig) => {
        hostAPI.sendMessage("KEYBOARD_UPDATE_CONFIG", config)
      },
      hide: () => {
        hostAPI.sendMessage("KEYBOARD_UPDATE_CONFIG", {
          layout: [],
          symbols: {},
          highlight: [],
          disabled: [],
          xl: [],
          l: [],
          supportsDragCursor: false,
        })
      },
    },

    haptics: {
      play: (haptic, options) => {
        hostAPI.sendMessage("SENSORY_EVENT", { id: options?.id ?? haptic, haptic })
      },
    },

    _hostAPI: hostAPI,
  }
}

/** Walks settings UI components (recursing into split groups) collecting name → defaultValue pairs */
function settingsDefaultsFromComponents(components: GameSettingsUIComponents[]): Record<string, unknown> {
  const defaults: Record<string, unknown> = {}
  for (const component of components) {
    if (component.type === "split") Object.assign(defaults, settingsDefaultsFromComponents(component.content))
    else if ("name" in component) defaults[component.name] = component.defaultValue
  }
  return defaults
}

/** The settings overrides an embed's host context holds for this game, under the game's slug */
function embedSettingsOverrides(data: MessagesReceived["READY_DATA"] | null): SettingsUIOverride[] {
  const embed = data?.hostContext?.find((context) => context.type === "embed")
  const gameSlug = data?.game?.slug
  if (!embed || !gameSlug) return []

  const forGame = (embed as Record<string, unknown>)[gameSlug] as { settingsUIOverrides?: unknown } | undefined
  return Array.isArray(forGame?.settingsUIOverrides) ? forGame.settingsUIOverrides : []
}

/**
 * Applies an embed's overrides to the components they match by `id`, recursing into split groups.
 * `omit` marks the component `hidden`, and `locked` holds the value each omitted setting is kept at.
 */
function applySettingsOverrides(components: GameSettingsUIComponents[], overrides: SettingsUIOverride[]) {
  const locked: Record<string, unknown> = {}
  if (!overrides.length) return { components, locked }

  const apply = (component: GameSettingsUIComponents, parentOmitted: boolean): GameSettingsUIComponents => {
    const { omit, ...patch } = overrides.find((override) => override.id === component.id) ?? { id: component.id }
    const omitted = parentOmitted || Boolean(omit)
    // The cast is for the spread, which widens the discriminated union
    const patched = { ...component, ...patch, ...(omitted ? { hidden: true } : {}) } as GameSettingsUIComponents

    if (patched.type === "split") return { ...patched, content: patched.content.map((inner) => apply(inner, omitted)) }
    if (omitted && "name" in patched) locked[patched.name] = patched.defaultValue
    return patched
  }

  return { components: components.map((component) => apply(component, false)), locked }
}

/** The largest state `sdk.storage.set()` takes, matching the API's cap */
const storageMaxBytes = 64 * 1024
