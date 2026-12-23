/**
 * Theme info provided by Puzzmo. We have scoped prefixes for domain specific areas.
 * The comments in JSDoc are based on Puzzmo's light theme colour scheme.
 */
export type Theme = {
  /** Themes display name */
  name: string
  /** How should it be bucketed? */
  type: "light" | "dark"
  /** The bright Pink */
  key: string // "#FFAAAC"
  /** The color to draw on a key */
  keyFG: string // "#000000",
  /** A bolder version of the bright pink */
  keyStrong: string // "#F7868B"
  /** A lighter version of the bright pink */
  keyLight: string // "#FFD2D3"
  /**
   * A variant of the key which is always above a certain level of brightness so that you
   * can show dark text on it for games
   */
  g_key: string // "#FFAAAC"

  /** A secondary color for the brand, in Puzzmo's case this is the puzzmo yellow */
  subBrand: string
  /** Foreground color for the secondary */
  subBrandFG: string

  /** The blue you traditionally see around a user avatar and selection */
  player: string //"#5DBAFC"
  /** A lighter variant on the user's blue */
  playerLight: string //"#9EDDFF"
  /** Text for on a background of player */
  playerFG: string // "#000000",

  /** Alt color, this one is an earthy green in the main theme */
  alt1: string // "#98B389"
  /** Alt color 2, this one is a faded yellow which looks quite like the puzmo yellow */
  alt2: string // "#FAC16C"
  /** Alt color 3, this one is a cute purple */
  alt3: string // "#D298FF"

  /** The foreground body text color */
  fg: string // "#000000"
  /** The red for showing errors */
  error: string // "#FF3C3C"

  /** Stays dark regardless of being in light/dark mode */
  alwaysDark: string // "#1B1D29"
  /** Stays light regardless of being in light/dark mode */
  alwaysLight: string // "#FFFFFF"

  /** The 'tile' usually */
  g_bg: string // "#FFFFFF"
  /** The 'tile' alternative in checkered patterns */
  g_bgAlt: string // "#EBEBEB"
  /** Sorta useful for content layers on the existing bg, a darker version */
  g_bgDark: string // "#D6D6D6"
  /** When _the text_ is on a light background, this is basically black */
  g_textDark: string // "#1B1B28"
  /** When _the text_ is dark background, this is white */
  g_textLight: string // "#FFFFFF"
  /** For voids in a game, this is black */
  g_blank: string // "#000000"
  /** For when a tile is not yet solved, this is a lighter grey */
  g_unsolved: string // "#C2C2C2"
  /** Border for a game frame, for example the crossword edge */
  g_outline: string // "#1B1D29"

  /** The light grey you see as the background for most pages */
  a_bg: string // "#F2F2F2"
  /** The darker grey which usually is seen as borders in the background */
  a_bgAlt: string // "#ECECEC"
  /** Used in the info bar BG */
  a_infoBG: string // "#FFFFFF"
  /** The yellow shade of the puzmonaut */
  a_puzmo: string // "#FFC000"
  /** Header colors */
  a_headerText: string // "#000000"
  /** When tabulating results, the background color for an even table row */
  a_table: string // "#EDEDED"
  /** When tabulating results, the background color for an odd table row */
  a_tableAlt: string // "#F4F4F4"
  /** Inline tag bg - used in the tagged friends */
  a_inlineTag: string // "#D9D9D9"
  /** Used to indicate a link */
  a_anchor: string // "#1F97EE"
}

/** Gameplay metrics sent to the host */
export type GamePlay = {
  /** The player's serialized progress. Game-facing APIs call this `inputString`; `boardState` is the wire/database name. */
  boardState: string
  elapsedTimeSecs: number
  additionalTimeAddedSecs: number
  pointsAwarded: number
  completed?: boolean
}

/** The play a game reports to `gameCompleted()` — pass progress as `inputString`. */
export type GameCompletedPlay = Omit<GamePlay, "boardState" | "elapsedTimeSecs" | "additionalTimeAddedSecs"> &
  Partial<Pick<GamePlay, "elapsedTimeSecs" | "additionalTimeAddedSecs">> & { inputString: string }

/** Things the server uses for meta-game augmentations */
export type AugmentationConfig = {
  deeds?: Deed[] | Readonly<Deed[]>
  /**
   * StableIDs of leaderboards declared with `hidden: true` that this play should surface. Lets a game pick which of
   * its extra leaderboards are worth showing for a given play. Only read at completion — ignored at checkpoints.
   *
   * Each stableID must belong to a leaderboard this game declared as `hidden: true` in its augmentations; anything
   * else is dropped server-side, as is anything past the first 12.
   */
  showLeaderboards?: string[] | readonly string[]
}

export type CheckpointConfig = {
  /** Can the system show ads at this checkpoint */
  interruptible: boolean
  /** Has the game gone on enough to auto-complete */
  complete: boolean
  /** Which parts of the completion pipeline to process at this checkpoint (e.g. `["leaderboards"]`). Empty means nothing is processed. */
  process: "leaderboards"[]
}

export type Deed = PipelineDeed | PersistedDeed

/** A deed only used inside the completion pipeline for the play it came from */
export type PipelineDeed = {
  id: string
  value: any
  textRepresentation?: string | null
  persist?: never
}

/**
 * A deed stored on the player's long-term history — persisted values must be numbers (and they will be persisted as ints after being
 * floored.)
 */
export type PersistedDeed = {
  id: string
  value: number
  textRepresentation?: string | null
  /** Store this deed on the player's long-term history, not just this play's completion pipeline */
  persist: true
}

/** A UI component the game asks the host to render in the post-game completion sidebar */
export type GameOverMessageUIComponent =
  | { type: "md"; text: string }
  | { type: "streak" }
  | { type: "augmentation"; value: string | number; display: string }

export type BootstrapGameData = {
  /** Per-user state scoped to this game (settings and identity). */
  userState: {
    /** Player's saved settings for all games, keyed by game slug; each value's shape is owned by that game. */
    gameSettings: any
    /** ID of the UserState record. */
    id: string
    /** ID of the user who owns this UserState record. */
    ownerID: string
  }
  /** The currently signed-in Puzzmo user, or null when the viewer is anonymous. */
  currentUser: BootstrapCurrentUser | null
  /** The game being run, and the one version of it this player is served. */
  game: BootstrapGame
  /** The play session: the gameplay and the puzzle it is for. Absent for play which has no session. */
  session?: BootstrapSession
  /** Server-computed per-player data for this game, also available via `getViewerMetadata()`. */
  viewerMetadata?: unknown
  /** The game's own per-player state, as last written via `sdk.storage.set()`. Null until the game first writes. */
  viewerStorage?: { state: string | null; stateVersion: number } | null
  /** Set by a host booting the game for repeat play, which brings no session. */
  repeatable?: boolean
  /** For a repeatable game whose puzzles come from the host: the first one, drawn at boot. */
  repeatablePuzzle?: { key: string; puzzle: string } | null
  /**
   * Dialogs the host draws over its whole page for the game, so they cover what it draws around the game as well:
   * `confirm` answers `REQUEST_CONFIRM` (`sdk.confirm()`). Absent where the host draws none; the game then uses its own.
   */
  hostDialogs?: { confirm?: boolean }
  /**
   * Set by a host which shows the game's editor beside it, and passes `EDITOR_INFO` on to that editor. Absent elsewhere,
   * where `sdk.sendEditorInfo()` sends nothing.
   */
  editorInfo?: boolean
  /**
   * The deal the player left mid-way: the repeat-play round the server has open for them, with its pool key and puzzle
   * (null for a game that makes its own), its log and the resets before it. The round is the only copy of a deal in
   * progress, so the game rebuilds its board from this (`sdk.rounds.inProgress()`). Null when none is open, and absent
   * when the host can't say, such as on a second READY.
   */
  repeatableOpenRound?: {
    puzzleKey: string | null
    puzzle: string | null
    events: (readonly [number, ...(number | boolean | string | null)[]])[]
    resets: number
  } | null
  /** Color scheme and design tokens the game should render with. */
  theme: Theme
  /** Structured context the host provides to the game. */
  hostContext: HostContext[]
  /** The partner sub-site the game is played on (e.g. a puzzmo.com/+/sfgate page), unset on plain puzzmo.com. */
  partnerSlug?: string
  /** The host<->game runtime contract the host agreed to, answering the one the game declared in READY. */
  appRuntimeContract: string
  /**
   * Physical safe-area insets (CSS px) of the host viewport, e.g. the iOS home-indicator gap. Games render
   * full-bleed in the app, so inset your own content by these while your background paints to the screen
   * edge. `env(safe-area-inset-*)` reads 0 inside the game iframe, so the host measures and passes them here.
   */
  safeAreaInsets?: { top: number; right: number; bottom: number; left: number }
}

/**
 * The game being run. Mirrors how Puzzmo stores it: a game, the version of it this player is served,
 * the runtime that version pins, and the build of that runtime.
 */
export type BootstrapGame = {
  /** Game row ID. */
  id: string
  /** URL slug, e.g. "typeshift". */
  slug: string
  /** Immutable, globally unique identifier for the game. */
  stableSlug: string
  /** Display name, e.g. "Typeshift". */
  displayName: string
  /** The game version served to this player: the staged one for your team, the live one for everyone else. */
  version: {
    /** GameVersion row ID. */
    id: string
    /** Optional human-readable label for the version. */
    label: string | null
    /** Capability bits for the game's features. */
    featuresArr: readonly number[]
    /** Bitwise game flags. */
    flagsArr: readonly number[]
    /** The runtime this version pins. */
    runtime: {
      /** GameRuntime row ID. */
      id: string
      /** The build served from this runtime, null when nothing has been uploaded. */
      version: {
        /** GameRuntimeVersion row ID. */
        id: string
        /** The git SHA the build was made from. */
        assetsSha: string
        /** URL prefix the build's files are served from. */
        assetsBaseURL: string
      } | null
    }
  }
}

/** The gameplay and the puzzle it is for. */
export type BootstrapSession = {
  /** The GamePlay record to bootstrap the game with. */
  gameplay: {
    /** Serialized game-specific board state. */
    boardState: string
    /** ID of the user who owns this gameplay. */
    ownerID: string
    /** True when the viewer owns the underlying puzzle (vs. viewing someone else's). */
    viewerOwnsPuzzle: boolean
    /** Whether the player has finished the puzzle. */
    completed: boolean
    /** When this GamePlay was created. */
    createdAt: string

    /** Points awarded for this gameplay (0 until completion). */
    pointsAwarded: number
    /** Seconds added to the clock (e.g. from hint penalties or time bonuses). */
    additionalTimeAddedSecs: number
    /** ElapsedTimeSecs + additionalTimeAddedSecs, precomputed for convenience. */
    combinedTimeSecs: number
    /** Seconds the player has spent solving (clock time, excluding penalties/bonuses). */
    elapsedTimeSecs: number

    /** GamePlay db row ID. */
    id: string
    /** URL-safe identifier for this gameplay. */
    slug: string
  }
  /** The puzzle being played. */
  puzzle: {
    /** Puzzle row ID. */
    id: string
    /** Editor-assigned name; null for untitled puzzles. */
    name?: string | null
    /** Serialized puzzle definition; opaque to the host and parsed by the game bundle. */
    puzzle: string
    /** Most recent daily schedule entry that uses this puzzle, if any. */
    mostRecentDaily?: {
      daily?: {
        /** A date key like "2023-04-01" */
        dateKey?: string
        /** Whether this daily is for today. If not true then its an archived game of some sort. */
        isToday?: boolean
      }
    } | null
  }
}

/** The subset of the Puzzmo user that's exposed to games at bootstrap. */
export type BootstrapCurrentUser = {
  /** Stable user ID; safe to log and correlate across systems. */
  id: string
  /** Display name chosen by the user; null when the user hasn't set one. */
  name: string | null
  /** Handle, e.g. "ortatherox". */
  username: string
  /** Disambiguator appended to username (e.g. "puz" in "orta#puz"). */
  usernameID: string
  /** Subscription tier — games may gate cosmetic/bonus features by this. */
  type: "Paid" | "Unverified" | "User"
  /** Comma-separated internal roles (e.g. "admin,moderator"); empty string for normal users. */
  roles: string
}

/** The "app" variant of hostContext — describes the runtime layout/host that's rendering the game. */
export type AppHostContext = {
  type: "app"
  /** "mobile" when the game is being rendered at a phone-sized layout, otherwise "desktop". */
  layout: "desktop" | "mobile"
  /** Which host is rendering the game; null = puzzmo.com on web. */
  host: null | string
}

/**
 * The "embed" variant — the game is running inside a partner-page embed. Per-game settings live
 * under the game's slug; their shape is owned by the game (hosts pass them through verbatim).
 */
export type EmbedHostContext = {
  type: "embed"
  /** Hide the host-provided chrome around the game. */
  noUI?: boolean
  /** The embed record driving this page, when known. */
  embedID?: string
  /** A platform outside Puzzmo's own embeds hosting the game, e.g. "msn" for MSN Play. */
  host?: "msn"
  /** Game-specific embed settings keyed by game slug (e.g. `crossword: {...}`). */
  [gameSlug: string]: unknown
}

/** The "sandbox" variant — the game is hosted in a puzzle-editing sandbox (e.g. the workshop). */
export type SandboxHostContext = {
  type: "sandbox"
  /** Game-specific sandbox settings keyed by game slug (e.g. `crossword: { fill: true }`). */
  [gameSlug: string]: unknown
}

/** The "server-config" variant — infrastructure endpoints the host wants the game to use. */
export type ServerConfigHostContext = {
  type: "server-config"
  /** The URL of the multiplayer server */
  multiplayerServerURL?: string
  /**
   * The print app the crossword embed's Print button opens, e.g. https://print.puzzmo.com.
   * https://games-u7ii.onrender.com keeps the legacy print link
   */
  printServerURL?: string
}

/** Host-provided context the SDK surfaces to games. Extend as more variants are needed. */
export type HostContext = AppHostContext | EmbedHostContext | SandboxHostContext | ServerConfigHostContext

/** An SVG thumbnail plus its intrinsic pixel dimensions, so consumers can size it without parsing the SVG. */
export type ThumbnailResult = {
  svg: string
  width: number
  height: number
}

export type AppBundle = {
  /** Renders a puzzle and optional state string into an SVG and its dimensions */
  renderThumbnail(puzzleString: string, inputString?: string, config?: ThumbnailConfig): ThumbnailResult

  /** Takes an input string, and backtracks to a version somewhere between 0-1 for its completion */
  interpolateInputString?: (
    inputString: string,
    puzzleString: string,
    // 0-1
    value: number,
  ) => {
    // The returned property stays `inputStr` — hosts read it at runtime, renaming it is a protocol change
    inputStr: string
    display: string
    time?: number
  }

  /** Gives you an indication of how many possible steps are available for interpolation */
  getInterpolatedStepCount?: (inputString: string) => { count: number }

  /** Gets a share-able string representation of the puzzle */
  getShareString?: (
    inputString: string,
    title: string,
    extraData?: { puzzleString: string; dateKey: string; gameplaySlug: string; partnerSlug?: string },
  ) => {
    str: string
  }
}

/**
 * Server-only code Puzzmo runs for a game, built by `serverBundlePlugin` and never served to players.
 * The app bundle's private twin: each member is a capability, Puzzmo calls the ones it knows, and a
 * missing one is a feature the game doesn't offer. Write it with `createServerBundle`.
 *
 * Every call runs in a sandbox with no network or filesystem, within 2 seconds and 128 MB. `Date`
 * reads a fixed time and `Math.random` is seeded, so a call made again later answers the same.
 * Whatever the bundle writes with `console.log` is kept with the call for the game's team to read
 * in Workshop, and is never shown to players.
 */
export type ServerBundle = {
  /** Achievements in repeat play: measures each round the game logs, for Puzzmo's achievement rules to read */
  achievements?: AchievementsServerCapability
}

/** Passed last to every server bundle method, as `ThumbnailConfig` is to `renderThumbnail` */
export type ServerCallConfig = {
  /** The uploaded build this bundle came with */
  buildID: string
  /** Why Puzzmo is calling: a player's round closing, someone debugging in Workshop, or the checks an upload runs */
  purpose: "live" | "debug" | "check"
}

/**
 * Achievements in repeat play. The game logs each round with `sdk.rounds`; when the round closes,
 * Puzzmo replays the log here to measure it, and its achievement rules read those measurements.
 */
export type AchievementsServerCapability = {
  /** What `replayRound` reports and what Puzzmo should total from it. Called when a build is uploaded. */
  describe(config: ServerCallConfig): AchievementsDescription
  /** Replays one round's log to measure it. It must give the same answer every time for the same round. */
  replayRound(round: RoundReplayInput, config: ServerCallConfig): RoundReplayResult
}

export type AchievementsDescription = {
  /** The version of this contract the bundle implements */
  contract: 1
  /** Every fact `replayRound` can report, by name. Rules read them as `round.<name>`. */
  facts: Record<string, AchievementFactDescription>
  /** Totals Puzzmo keeps across rounds, by name. Rules read them as `game.player.lifetime.<name>` and so on. */
  counters?: Record<string, AchievementCounterDescription>
  /**
   * The events that can move a `duringRound` fact, matched against each event's first value after its time (the
   * `"move"` in `[1200, "move", 3, 7]`). When a batch of the log holds one, Puzzmo replays the round so far and
   * checks the achievements that unlock during a round. List the rare ones that matter rather than every move: each
   * listed event costs a replay. Required when a fact is `duringRound`.
   */
  duringRoundEvents?: string[]
  /**
   * What each kind of event in the log means, by its kind (the `"move"` in `[1200, "move", 3, 7]`), so Workshop can
   * show a round's log in words. Optional, and only shown to the game's team.
   */
  events?: Record<string, AchievementEventDescription>
}

/** One kind of event the game logs with `sdk.rounds.log`, as Workshop names it */
export type AchievementEventDescription = {
  /** One line for the game's team, shown beside each event of this kind in Workshop, e.g. "Moved cards" */
  about: string
  /** A name for each value after the kind, in order, e.g. `["from", "to", "count"]`. At most six. */
  values?: string[]
}

export type AchievementFactDescription = {
  type: "number" | "boolean" | "string"
  /** One line for the game's team, shown beside the fact in Workshop */
  about: string
  /**
   * Measured partway through a round too, so an achievement can unlock while the player is still playing. Only for a
   * fact that never takes back what it said as the round goes on: a boolean that stays true once true, a number that
   * only grows, a string that never changes once set. "Witnessed a misclick" qualifies; "hasn't used undo" doesn't.
   */
  duringRound?: boolean
}

/** A total Puzzmo keeps from one fact, round after round. The game measures; Puzzmo counts. */
export type AchievementCounterDescription = {
  /** The fact each round feeds in */
  from: string
  /**
   * How a round's value joins the total: `sum` adds, `max` and `min` keep the extreme, `latest` and `first`
   * keep one value, `streak` counts rounds in a row where the fact was true, and `distinct` counts different values
   */
  op: "sum" | "max" | "min" | "latest" | "first" | "streak" | "distinct"
  /**
   * Which totals to keep: across all time, for Puzzmo's day (as the daily), for each puzzle, and for the player's
   * sitting, their rounds with no half hour gone quiet between moves. Defaults to `["lifetime"]`. A sitting is one
   * player's, so an `everyone` counter keeps the other windows only.
   */
  windows?: ("lifetime" | "today" | "puzzle" | "sitting")[]
  /**
   * Also keep the total across everyone who plays the game, read as `game.everyone.*`. Defaults to false. Not for a
   * `distinct` counter: an upload with one is refused, since everyone's totals are numbers rather than sets. Its
   * lifetime and puzzle windows also come for this week, from midnight on Monday, Puzzmo's time, read as
   * `game.everyone.week.*` and `game.everyone.puzzleWeek.*`.
   */
  everyone?: boolean
  /** Only count rounds where this boolean fact is true */
  when?: string
  about?: string
}

export type RoundReplayInput = {
  /** The puzzle the round was played on, as the game's pool holds it; null for a game that makes its own puzzles */
  puzzle: string | null
  /** Everything the game passed to `sdk.rounds.log` during the round, in order */
  log: unknown[][]
  /**
   * How the round ended. An abandoned round is one the player walked away from, or replaced with another. When it's
   * `completed` but the log doesn't reach a finished puzzle, answer `{ valid: false }`: a page reload loses the rest of
   * a round's log, and Puzzmo closes that round as completed when the resumed win arrives, so it counts nothing
   * rather than counting a loss.
   *
   * `inProgress` is the round so far, still being played, for achievements that unlock during a round. Measure the log
   * as it stands; only the facts `describe()` marks `duringRound` are read from it.
   */
  outcome: "completed" | "failed" | "abandoned" | "inProgress"
  /** How many times the player restarted this puzzle before this attempt */
  resets: number
}

/** A round's measurements, or why its log can't be trusted. An invalid round earns nothing. */
export type RoundReplayResult = { valid: true; facts: Record<string, number | boolean | string> } | { valid: false; reason: string }

/**
 * Code Puzzmo's own pages run for a game's passively massively multiplayer side (pmmg), such as its boards at the
 * table, built by `pmmgBundlePlugin` into dist/pmmg-bundle.js. It's
 * public like the app bundle, but runs in a stricter sandbox: a worker in an opaque-origin frame, with no network and
 * no page to reach. Each member is a capability, Puzzmo calls the ones it knows, and a missing one is a feature the
 * game doesn't offer. Write it with `createPmmgBundle`.
 */
export type PmmgBundle = {
  /** Neighbours' boards at the table: a player's latest input as a scene Puzzmo draws and animates */
  table?: TableBoardCapability
}

/**
 * Draws a neighbour's board at the table. Puzzmo calls `render` when the neighbour's input changes and the board is
 * due to show it; it never calls it per frame. The scene says what's on the board and how the change from `previous`
 * animates, and Puzzmo does the animating, for every board at the table at once.
 */
export type TableBoardCapability = {
  /** The version of this contract the bundle implements */
  contract: 1
  /** Puzzmo fonts the sprites draw text with, by name from `@puzzmo/sdk/fonts`; they're loaded before the first render */
  fonts?: string[]
  /**
   * The board after one update. Make any sprites it uses with `sprites` before returning. Where the update says
   * `sequences`, a change can be several scenes Puzzmo shows in turn, like a game finishing itself
   */
  render(update: TableBoardUpdate, sprites: TableBoardSprites): TableBoardRender
}

/** What a table bundle's render returns: one scene, or a sequence of them where the host plays one */
export type TableBoardRender = TableBoardScene | TableBoardSequence

/**
 * A seat neighbour, whatever they're playing, as `TABLE_NEIGHBORS` hands them over: their board is the `puzzle` and
 * `input` their game last sent the table, the same pair its pmmg bundle draws. Only a neighbour on the same game
 * (`sameGame`) has a board this game's input codec can read; another game's is in that game's own format. Like the
 * board itself, it's only as true as the neighbour's client.
 */
export type TableNeighbor = {
  /** Steady for as long as they sit beside the player */
  seat: string
  /** The game they're playing, as Puzzmo identifies it: opaque, but the same for everyone playing that game */
  gameID: string
  /** Whether they're playing this game, so `puzzle` and `input` are in its own format */
  sameGame: boolean
  /**
   * Whether they're on the same remix of this game as the player (the game itself counting as one), for a game whose
   * neighbour achievements only compare like with like. Never true when `sameGame` isn't. Missing from older hosts
   */
  sameRemix?: boolean
  puzzle: string
  input: string
  /** Grows with each newer board, so a game can tell a new one from a repeat */
  seq: number
  /** Whether they wear the player's own avatar; an anonymous player wears one of the free ones, and counts too */
  sameAvatar: boolean
  /**
   * The avatar they wear, as its image URL: the same for everyone wearing it, so a game can tell two neighbours in the
   * same emoji. An anonymous neighbour's is one of the free ones. Missing from older hosts, so two neighbours without
   * one are unknown, not the same
   */
  avatarURL?: string
}

export type TableBoardUpdate = {
  /** Steady for as long as this board is on the table, for the renderer's own caches. Opaque. */
  board: string
  puzzle: string
  input: string
  /** What the board is showing now, which the change animates from; absent the first time it's drawn */
  previous?: { puzzle: string; input: string }
  /** Updates Puzzmo passed over between `previous` and this one, because the board was behind or out of sight */
  skipped: number
  theme: Theme
  /**
   * How much detail the board is shown with: "high" for a neighbour beside the player, "low" for a board seen in passing,
   * like an ambient table or the lobby's. A low board might drop illustrations for line art, say.
   */
  fidelity: TableBoardFidelity
  /** Whether what's behind the board is dark or light. That's the theme's unless the game paints a felt of its own. */
  backgroundStyle: TableBoardBackgroundStyle
  /** Device pixels per board unit: the resolution sprites are made at */
  pixelsPerUnit: number
  /**
   * The shape of the box the board is shown in, its width over its height: 20 / 19 beside the game on a wide screen, 2
   * on a phone, where the board sits above the game. Puzzmo draws the board at the box's full width from the top, and
   * a scene taller than the box is cut off at the bottom, so a game that ignores this shows its board's top. A change
   * draws the board again with no `previous`, so it snaps to the new layout. Missing from older hosts
   */
  aspectRatio?: number
  /** Whether render can return a `TableBoardSequence`. Missing from older hosts, which refuse one, so return a scene there */
  sequences?: boolean
}

export type TableBoardFidelity = "high" | "low"

export type TableBoardBackgroundStyle = "dark" | "light"

export type TableBoardScene = {
  /** The board's size in board units; it can change between updates */
  width: number
  height: number
  /**
   * A size in board units that should land on whole device pixels, like a tile's in a grid of tiles. Puzzmo draws the
   * board a little smaller where it must so that it does, which keeps tiles that meet in line with no seam between them
   */
  grid?: number
  /** Everything on the board, drawn in this order */
  nodes: TableBoardNode[]
  /** How a change to a node animates when it doesn't say. Without one, changes are instant. */
  transition?: TableBoardTiming
  /** One-off animations this change sets off, like a pulse when a tile locks */
  effects?: TableBoardEffect[]
}

/**
 * A change shown as scenes one after another, for a move that's many moves to watch. Each step animates from what's on
 * screen as a new scene would, so a node keeps its key from step to step to move, and one already on its way to where
 * a step puts it carries on rather than starting again. Under reduced motion, or out of sight, only the last step shows.
 * A sequence holds the board for up to 10s before a newer update can cut it short. It plays the change from `previous`,
 * so with no `previous`, or one the same as the input, return a scene: Puzzmo shows only the last step of a sequence
 * for a board it's drawing again
 */
export type TableBoardSequence = {
  steps: TableBoardStep[]
}

export type TableBoardStep = {
  scene: TableBoardScene
  /** When the next step shows, in ms after this one; by default once this step's animations end, loops aside. Sooner overlaps them */
  next?: number
}

/**
 * One thing on the board. A node keeps its key from update to update, and that's what animates: when its position,
 * rotation, scale, opacity, tint or brightness changes, it moves from the old value to the new one.
 */
export type TableBoardNode = {
  key: string
  /** What it shows; none for a node that only carries its children. A new sprite shows at once: use a keyframe's to time it. */
  sprite?: string
  /** A node this one moves, turns and scales with. Its x and y are then from the parent's position. */
  parent?: string
  /** Where the sprite's anchor sits, in board units */
  x: number
  y: number
  /** Degrees clockwise about the anchor. Never wrapped: from 270 to 360 turns a quarter, where 270 to 0 turns three. */
  rotation?: number
  /** About the anchor; [1, 1] by default */
  scale?: [number, number]
  opacity?: number
  /** Multiplies the sprite's colour, so a white sprite takes any colour: CSS colour */
  tint?: string
  /** 1 draws the sprite as it is; 2 is twice as bright */
  brightness?: number
  /** How the sprite mixes with what's under it, as CSS's mix-blend-mode; normal by default */
  blend?: TableBoardBlend
  /**
   * Its children blend only with each other, not with what's under the node, as CSS's `isolation: isolate`. They're
   * drawn together first, then put down as one. They must come straight after it in the scene's nodes.
   */
  isolate?: boolean
  /** How this node's changes animate, over the scene's; false for an instant change */
  transition?: TableBoardTiming | false
  /** Plays when the node first appears, from the keyframes to its own values */
  enter?: TableBoardAnimation
  /** Plays when the node is gone from the next scene, from its last values; it's removed when this ends */
  exit?: TableBoardAnimation
}

/** CSS's blend modes, which a canvas draws the same way */
export type TableBoardBlend =
  | "normal"
  | "multiply"
  | "screen"
  | "overlay"
  | "darken"
  | "lighten"
  | "color-dodge"
  | "color-burn"
  | "hard-light"
  | "soft-light"
  | "difference"
  | "exclusion"
  | "hue"
  | "saturation"
  | "color"
  | "luminosity"

/** An animation on one node, played over whatever it's doing: see `TableBoardKeyframe` */
export type TableBoardAnimation = TableBoardTiming & { keyframes: TableBoardKeyframe[] }

export type TableBoardEffect = TableBoardAnimation & {
  /** The node it plays on */
  key: string
  /** Plays this many times; Infinity loops while the node is there (Puzzmo may pause it) */
  iterations?: number
}

/**
 * A moment in an animation, at `offset` from 0 to 1. Values are relative to the node's own, so an animation plays
 * over a move: x, y and rotation add to it, scale, opacity and brightness multiply it, and tint and sprite replace it.
 * A value missing from a keyframe is the node's own there.
 */
export type TableBoardKeyframe = {
  offset: number
  /** How the animation eases from this keyframe to the next */
  easing?: string
  x?: number
  y?: number
  rotation?: number
  scale?: [number, number]
  opacity?: number
  brightness?: number
  tint?: string
  /** Swaps the sprite from this keyframe on, like a card's face showing halfway through a flip */
  sprite?: string
}

export type TableBoardTiming = {
  duration: number
  delay?: number
  /** A CSS easing: a keyword, cubic-bezier() or linear() */
  easing?: string
}

/**
 * Makes the sprites a scene draws, in the sandbox, as pictures Puzzmo keeps. A sprite is made once per resolution and
 * kept for as long as the game is on the table, so an ID must always mean the same picture: put anything that changes
 * the picture, like theme colours, fidelity or background style, into it.
 */
export type TableBoardSprites = {
  /** Whether a sprite has been made at this resolution already, so its picture needn't be worked out again */
  has(id: string): boolean
  /** Paints a sprite on a canvas, in board units */
  draw(id: string, box: TableBoardSpriteBox, paint: (ctx: OffscreenCanvasRenderingContext2D) => void): void
  /**
   * A sprite from SVG markup in board units, drawn from (0, 0). The fonts named in `fonts` work in it. `defs` is markup
   * the sprite refers to (clip paths, filters, a `<style>` with the game's own `@font-face`), sent and decoded once for
   * every sprite passing the same string, so it can be large.
   */
  svg(id: string, box: TableBoardSpriteBox, svg: string, defs?: string): void
}

export type TableBoardSpriteBox = {
  width: number
  height: number
  /** The point placed at a node's x and y, and turned and scaled about, from the sprite's top left; its centre by default */
  anchor?: [number, number]
}

/** Configuration passed to thumbnail renderers */
export type ThumbnailConfig = {
  theme: Theme
  viewerIsOwner: boolean
  optForReadability?: boolean
  strict?: true
  /** @deprecated check for gameplay.completed instead */
  completed?: boolean
  gameplay?: Partial<GamePlay>
  renderHost?: "game" | "app" | "opengraph"
  renderContext?: "preview" | "share" | "completed" | "timeline" | "print"
  viewerMetadata?: any | null
}

/**
 * CSS overrides for one key face. `text` is applied to the key's label, `background` to the key
 * itself, so a rule can recolor a key, fade it back, or animate it with a `transition`.
 */
export type KeyStyles = {
  /** CSS applied to the key's label — color, fontSize, opacity, textTransform. */
  text?: Record<string, string>
  /** CSS applied to the key face — backgroundColor, border, boxShadow, transform, transition. */
  background?: Record<string, string>
}

/**
 * A styling rule for a set of keys. Pass rules through `keyStylesFromRules` to build the
 * `individualKeyStyles` map a `KeyboardConfig` carries; every key named in `keys` gets the rule's
 * `text` and `background` CSS, and where two rules name the same key the later one wins, property
 * by property.
 *
 * @example
 *   // Pull attention to the hint key, fade the letters the player has spent
 *   sdk.keyboard.show({
 *     ...config,
 *     individualKeyStyles: keyStylesFromRules([
 *       { keys: ["?"], background: { backgroundColor: "#ffd54a", transition: "background-color 120ms" } },
 *       { keys: usedLetters, text: { opacity: "0.4" } },
 *     ]),
 *   })
 */
export type KeyStyleRule = KeyStyles & {
  /** The layout characters this rule styles. */
  keys: string[]
}

/**
 * Configuration for the Puzzmo on-screen keyboard shown on touch devices.
 *
 * Keys in the layout are single characters. Special/action keys should use non-alphabet
 * Unicode characters (e.g. `"⌫"` for backspace, `"↵"` for enter) so they don't conflict
 * with letter input. Map those characters to display labels via `symbols`.
 *
 * @example
 *   // Simple QWERTY keyboard — a good starting point for word games
 *
 *   const config: KeyboardConfig = {
 *     layout: ["qwertyuiop", "asdfghjkl", "↵zxcvbnm⌫", undefined],
 *     symbols: { "↵": "enter", "⌫": "bsp" },
 *     highlight: ["↵", "⌫"],
 *     disabled: [],
 *     xl: [],
 *     l: ["↵", "⌫"],
 *     supportsDragCursor: false,
 *   }
 *
 * @example
 *   // Crossword keyboard — complex layout with two panels, direction controls, and drag cursor.
 *   // Special characters are used as action key tokens; symbols maps them to display labels.
 *   // The "∂" key flips cursor direction; "≤"/"≥" move between cells; "✱" switches panels.
 *
 *   const crosswordConfig: KeyboardConfig = {
 *     layout: ["qwertyuiop", "∂asdfghjkl⟳", "≤✱zxcvbnm⌫≥"],
 *     symbols: {
 *       "∂": "flip-down", // switches cursor direction (emitted as key press "∂")
 *       "⟳": "flip-across", // alternate direction flip
 *       "≤": "prev", // move cursor to previous cell
 *       "≥": "next", // move cursor to next cell
 *       "✱": "123", // switch to number/rebus panel
 *       "⌫": "bsp", // backspace
 *     },
 *     highlight: ["∂", "⟳", "≤", "≥", "✱", "⌫"],
 *     disabled: [],
 *     xl: [],
 *     l: [],
 *     supportsDragCursor: true, // enables the drag-to-position cursor feature
 *   }
 */
export type KeyboardConfig = {
  /**
   * The key rows to render. Up to 4 rows — pass `undefined` for the 4th row to omit it.
   * Each string is one row; each character is one key. Use non-letter Unicode characters
   * for action keys (backspace, enter, panel-switch, etc.) to avoid input conflicts.
   *
   * Accepts either a 4-tuple `[row1, row2, row3, row4 | undefined]` or a plain array of
   * strings/nulls (null renders an empty row).
   *
   * @example
   *   ;["qwertyuiop", "asdfghjkl", "↵zxcvbnm⌫", undefined]
   */
  layout: [string, string, string, string | undefined] | (string | null)[]

  /**
   * Maps action-key tokens to the label string displayed on the key face.
   * The token character is what the game receives in a `keyboardKeyPress` event;
   * the label is purely visual.
   *
   * @example
   *   { "⌫": "bsp", "↵": "Enter", "✱": "123" }
   */
  symbols: Record<string, string>

  /**
   * Keys that should render with the highlight/accent background color.
   * Typically used for action keys (backspace, enter, direction keys) so they
   * stand out from the letter keys.
   *
   * @example
   *   ;["↵", "⌫"]
   */
  highlight: string[]

  /**
   * Keys that are non-interactive and visually dimmed.
   * Update this array dynamically to disable letters that are no longer valid
   * for the current game state (e.g. letters already placed in a word game).
   *
   * @example
   *   ;["q", "z", "x"] // letters unavailable given current board state
   */
  disabled: string[]

  /**
   * Keys that should render at extra-large width (~17.85% of the keyboard row).
   * Use for high-priority action keys like spacebar or a main confirm key.
   *
   * @example
   *   ;["␣"]
   */
  xl: string[]

  /**
   * Keys that should render at large width (~14.7% of the keyboard row).
   * Use for secondary action keys like Enter and Backspace that need more touch area.
   *
   * @example
   *   ;["↵", "⌫"]
   */
  l: string[]

  /**
   * When `true`, the keyboard renders a drag cursor — the player can press-and-hold then
   * drag across the keys to position a cursor before releasing to confirm a character.
   * Listen for `keyboardCursorChange` and `keyboardCursorEnd` events to handle this.
   *
   * Only enable if your game has a spatial input model that benefits from drag-cursor
   * positioning (e.g. selecting a cell in a grid).
   */
  supportsDragCursor: boolean

  /**
   * Controls horizontal alignment for each row. Index matches the `layout` row index.
   * Defaults to `"center"` for any row not listed.
   *
   * @example
   *   ;["center", "center", "end", "center"]
   */
  rowPositioning?: ("end" | "start" | "center" | undefined)[]

  /**
   * Keys that expand to fill remaining horizontal space in their row (flex-grow).
   * Useful for a spacebar key that should stretch across the bottom row.
   *
   * @example
   *   ;["␣"]
   */
  flexGrowSymbols?: string[]

  /**
   * CSS properties applied to every key face. Use for font overrides or color tweaks
   * that apply uniformly across the keyboard. To style particular keys instead, set
   * `individualKeyStyles`.
   *
   * @example
   *   { textTransform: "lowercase", color: "#888" }
   */
  keyStyles?: Record<string, string>

  /**
   * CSS for particular keys, keyed by the layout character: `text` lands on the key's label,
   * `background` on the key face. Like `disabled`, this travels in the config, so update it by
   * calling `show` again with the new map. `keyStylesFromRules` builds one from key-set rules.
   *
   * @example
   *   { "?": { background: { backgroundColor: "#ffd54a" } }, a: { text: { opacity: "0.4" } } }
   */
  individualKeyStyles?: Record<string, KeyStyles>

  /**
   * CSS properties applied to the keyboard container element. Use for positioning or
   * background tweaks that apply to the whole keyboard.
   */
  kbdStyles?: Record<string, string>
}

/**
 * Declarative description of a game's settings UI. The game sends these to the host via
 * `sdk.settings.initialize` and the host renders them in its settings panel. Components with a
 * `name` are value-producing (their `defaultValue` seeds the settings object); the rest are
 * presentational (titles, paragraphs, separators). Any component may set `hidden: true` to keep
 * seeding its `defaultValue` while removing it from the host's settings panel.
 */
export type GameSettingsUIComponents =
  /** A section heading, rendered with a rule underneath. */
  | { id: string; type: "title"; value: string; hidden?: boolean }
  /** A smaller sub-heading. */
  | { id: string; type: "subtitle"; value: string; hidden?: boolean }
  /** A block of explanatory body text. */
  | { id: string; type: "paragraph"; value: string; hidden?: boolean }
  /** A free-text field writing `name`; set `textarea` for a multi-line box. */
  | {
      id: string
      type: "text"
      name: string
      defaultValue: string
      title: string
      subtitle?: string
      textarea?: true
      hidden?: boolean
    }
  /** A numeric picker writing `name`, offering `values` as the choices. */
  | { id: string; type: "number"; name: string; defaultValue: number; values: number[]; title: string; subtitle?: string; hidden?: boolean }
  /** An on/off toggle writing `name`. */
  | { id: string; type: "boolean"; name: string; defaultValue: boolean; title: string; subtitle?: string; hidden?: boolean }
  /** A pick-one dropdown writing `name`. `displays` are the human labels, parallel to `values`. */
  | {
      id: string
      type: "enum"
      name: string
      defaultValue: string
      values: string[]
      displays: string[]
      title: string
      subtitle?: string
      hidden?: boolean
    }
  /** A pick-many toggle row writing `name` as a string array. `displays` are the human labels, parallel to `values`. */
  | {
      id: string
      type: "multiselect"
      name: string
      /** The subset of `values` selected by default. */
      defaultValue: string[]
      values: string[]
      displays: string[]
      title: string
      subtitle?: string
      hidden?: boolean
    }
  /** A horizontal rule between components. */
  | { id: string; type: "separator"; key: string; hidden?: boolean }
  /** Lays out its `content` components side by side in one row. */
  | { id: string; type: "split"; content: GameSettingsUIComponents[]; hidden?: boolean }

/**
 * A patch an embed makes to one of a game's settings components, matched by `id`. Embeds list them
 * in their host context at `[gameSlug].settingsUIOverrides`, and `sdk.settings.initialize` applies them.
 */
export type SettingsUIOverride = {
  id: string
  /** Hides the setting from the player and locks it to its `defaultValue` */
  omit?: true
} & Partial<GameSettingsUIComponents>

/**
 * The haptics a game can ask the host for. Named after the iOS generators they map onto, since
 * that is the only platform which can render them faithfully; other hosts approximate.
 *
 * Restated from `availableHaptics` in `@puzzmo-com/shared/haptics` (the source of truth, and what
 * the hosts switch on) because the SDK carries no workspace deps — keep the two in step by hand.
 */
export type AvailableHaptics = "selection" | "error" | "warning" | "success" | "light" | "medium" | "heavy" | "soft" | "rigid"

/** Messages from the SDK to the host */
export type MessagesSentFromEmbed = {
  /** Tells the host to send back the bootstrap data (puzzle, theme, gameplay state). Send once on startup via `sdk.gameReady()`. */
  /**
   * The game is ready for its data. `runtimeContract` is the contract the game was built against,
   * which the host answers with in READY_DATA's `appRuntimeContract`. Absent means "1.0".
   */
  READY: { runtimeContract?: string }
  /** Signals that the game has finished loading and is ready to start. The host will respond with `START_GAME`. */
  READY_GAME_LOADED: { state: any; gameRuntimeContract: string; embedRuntimeContract: string }
  /**
   * A finished run of a repeatable game. Counters only: no points, streaks or boards, and nothing to
   * identify the run, since the server never saw it start. Send once per run via `sdk.completeRepeatableRun()`.
   */
  COMPLETE_REPEATABLE_RUN: {
    input: {
      deedValues: Deed[]
      elapsedTimeSecs: number
      /** The pool puzzle the run was played on, for a game whose puzzles come from the host */
      puzzleKey?: string
    }
  }

  /**
   * A repeat-play round begins: a fresh deal, or the same deal again from the top. The host opens the round on
   * the server, which closes any round still open as abandoned. Send via `sdk.rounds.start()`.
   */
  START_REPEATABLE_ROUND: {
    reason: "new" | "reset"
    /** The pool key of the deal, for a game whose puzzles come from the host */
    puzzleKey?: string
  }

  /**
   * What other players at the table see of this game, which the host draws with the game's thumbnail renderer:
   * `inputString` as `UPLOAD_NEW_GAME_STATE` carries it, and `puzzleString` on the first call and whenever the puzzle
   * changes. Send the first once the board is built, before `READY_GAME_LOADED`: neighbours only see a player once one
   * has arrived. Nothing is stored. The host sends the latest at most once a second. Send via
   * `sdk.table.updateGameState()`.
   */
  UPDATE_TABLE_GAME_STATE: {
    inputString: string
    puzzleString?: string
    /**
     * Where the player's round stands, for the status line under their name at others' tables: its clock, added by the SDK
     * to every snapshot, and the one stat the game shares (`sdk.table.updateGameState`'s `stat`).
     */
    status?: { secs: number; running: boolean; stat?: { value: number; label: string } }
  }

  /**
   * A deal resumed after a reload picks its round back up. `events` is the round's whole log as `sdk.rounds.inProgress()`
   * handed it back, not a copy the game saved; the host asks the server for the open round on `puzzleKey` and sends only
   * what the server lacks. With no such round, or a server holding more events than these, the host answers
   * `REPEATABLE_ROUND_LOST` and the game deals afresh. Send via `sdk.rounds.resume()`.
   */
  RESUME_REPEATABLE_ROUND: {
    puzzleKey?: string
    events: (readonly [number, ...(number | boolean | string | null)[]])[]
  }

  /**
   * Events for the round in progress's log, starting at index `from`, which the host batches up to the
   * server. Each is `[msSinceRoundStart, ...up to 7 numbers, booleans, nulls or strings of 64 characters]`;
   * the host drops any other. Send via `sdk.rounds.log()`.
   */
  APPEND_REPEATABLE_ROUND_LOG: {
    from: number
    events: (readonly [number, ...(number | boolean | string | null)[]])[]
  }

  /**
   * Whatever the game wants its editor bundle to know, such as what's selected in it. The host passes `info` unchanged
   * to the editor page beside the game as `editorInfo`, so its shape is the game's own. Sent only where READY_DATA's
   * `editorInfo` says the host shows an editor. Send via `sdk.sendEditorInfo()`.
   */
  EDITOR_INFO: { info: any }

  /**
   * Ask the host to put a yes/no question over its page, where READY_DATA's `hostDialogs.confirm` says it can. The host
   * answers with `CONFIRM_ANSWER` carrying the same nonce. Send via `sdk.confirm()`.
   */
  REQUEST_CONFIRM: {
    nonce: string
    title: string
    text?: string
    confirmLabel?: string
    cancelLabel?: string
  }

  /**
   * Ask the host for another puzzle from the game's pool, from `buckets` when given, else the whole pool.
   * `exclude` is the game's own recent keys, newest last; the host answers with `PUZZLE_DATA` carrying the
   * same nonce. Send via `sdk.requestPuzzle()`.
   */
  REQUEST_PUZZLE: {
    nonce: string
    buckets?: string[]
    exclude?: string[]
  }

  /**
   * Replace the game's own per-player state on the server: unlocks, meta progression, an in-flight
   * repeatable run. Whole document, last write wins, 64 KB cap. The host throttles writes, so send it
   * freely. Comes back as `viewerStorage` in READY_DATA.
   */
  UPDATE_GAME_USER_STATE: {
    state: string
    stateVersion: number
  }
  /** Persist the current in-progress game state to the API. Call this after every meaningful player action. */
  UPLOAD_NEW_GAME_STATE: {
    id: string
    input: {
      elapsedTimeSecs?: number | null
      additionalTimeAddedSecs?: number | null
      pauses?: number | null
      hintsUsed?: number | null
      resetsUsed?: number | null
      cheatsUsed?: number | null
      boardState?: string | null
      collabUserReferences: string[]
    }
  }
  /** Upload the final completed game state. Triggers scoring, deeds, and augmentations on the host. */
  GAME_COMPLETED: {
    /** The gameplay ID returned from `READY_DATA`. Absent when the host sent no play session. */
    id?: string
    /** See CompleteGamePlayedInput — elapsed time, board state, score, etc. */
    input: any
    config?: {
      /** Interesting values from the game used for scoring and stats (e.g. points, time). */
      deeds?: Deed[] | readonly Deed[]
      /** StableIDs of leaderboards declared with `hidden: true` that this play should surface. */
      showLeaderboards?: string[] | readonly string[]
    }
  }
  /** Ask the host to show the post-game completion screen. Send after `GAME_COMPLETED`. */
  SHOW_GAME_COMPLETE_SCREEN: {
    /**
     * Components to render in the completion sidebar: `md` items show as rich text under a
     * "Congrats!" section, `streak` expands into the player's streak stats, and `augmentation`
     * items become label/value rows in the stats table.
     */
    results: GameOverMessageUIComponent[]
    /** Reserved for a host play-again button — no host renders one yet. The SDK always sends true. */
    showRetry: boolean
    /**
     * Repeat play: the label of the round complete dialog's button for another round, in the game's own words ("New
     * Deal", "New Board"). The host shows the button only when given one, and sends `NEW_REPEATABLE_ROUND` when it's
     * pressed. Send via `sdk.showCompletionScreen(results, { newRoundLabel })`.
     */
    newRoundLabel?: string
  }
  /** Update the timer display string shown in the host UI. Sent automatically by the SDK every 500ms. */
  TIMER_TICK: { display: [string, string] }
  /**
   * Sync the authoritative elapsed time to the host. Used for idle detection and co-op collab state.
   * Sent automatically by the SDK every 10 seconds.
   */
  TIMER_SYNC: number
  /**
   * Show or update the on-screen keyboard. Pass the full config each time — the host replaces its entire state. To hide, call
   * `sdk.keyboard.hide()`.
   */
  KEYBOARD_UPDATE_CONFIG: KeyboardConfig
  /**
   * Register the game's settings UI with the host. The host renders `components` in its settings
   * panel and replies with `SETTINGS_UPDATE` whenever the player changes a value.
   */
  INITIALIZE_SETTINGS: {
    /** The current resolved settings values (component defaults merged with the player's saved values). */
    settings: any
    /** The declarative description of the settings UI. */
    components: GameSettingsUIComponents[]
    /** Settings forced by the host/puzzle which the player cannot change. */
    forceSettings?: any | null
  }
  /** The game changed settings itself (e.g. an in-game settings screen). The host persists them for the player. */
  UPDATE_SETTINGS_FROM_EMBED: {
    settings: any
  }
  /**
   * Ask the host to fire a haptic. The host owns the player's haptics setting and the device
   * bridge, so this is a request, not a guarantee — see `sdk.haptics.play()`.
   */
  SENSORY_EVENT: {
    /** The cue this haptic belongs to, for host logs and the simulator. */
    id: string
    haptic?: AvailableHaptics
  }
  /** Notify the host that a named checkpoint was reached (e.g. completing a sub-puzzle or bonus round). */
  HIT_CHECKPOINT: {
    checkpointName: string
    gameplay: { inputStr: string; play: Partial<GamePlay> }
    checkpointConfig: CheckpointConfig
    augConfig: AugmentationConfig
  }
}

/** Messages from the host to the SDK */
export type MessagesReceived = {
  /** The host's answer to `REQUEST_PUZZLE`: a puzzle from the game's pool, or why there isn't one. */
  PUZZLE_DATA: { nonce: string; puzzle: { key: string; puzzle: string } } | { nonce: string; error: string; failed: true }
  /** Achievements the round in progress or just finished unlocked, in the shape `sdk.on("achievementsUnlocked")` hands over */
  ACHIEVEMENTS_UNLOCKED: {
    achievements: {
      stableID: string
      name: string
      description: string
      icon: string
      tier: "Basic" | "Fancy" | "Rare" | "Mythic"
      isSiteAchievement: boolean
    }[]
  }
  /**
   * The deal the game resumed with `RESUME_REPEATABLE_ROUND` has no round the server can carry on: it closed after a
   * quiet day, another deal started since, or the game resumed with fewer events than the server holds. Nothing
   * played on it could unlock an achievement, so the game drops the deal and starts a new one. `sdk.on("roundLost")`
   * hears it.
   */
  REPEATABLE_ROUND_LOST: object
  /**
   * The player pressed the round complete dialog's button for another round, which the host only shows when the game's
   * `SHOW_GAME_COMPLETE_SCREEN` named it (`newRoundLabel`). The game deals as its own New Deal would: a pool game asks
   * for a puzzle, which the host may refuse at the player's daily game limit. `sdk.on("newRound")` hears it.
   */
  NEW_REPEATABLE_ROUND: object
  /**
   * The player's seat neighbours at the table, whatever they're playing, each with their latest board, whether it's
   * this game and the avatar they wear (`avatarURL`, with `sameAvatar` when it's the player's), whenever one of them
   * changes: at most about once a second each, and empty once nobody is beside them. `sdk.on("tableNeighbors")` hears it.
   */
  TABLE_NEIGHBORS: { neighbors: TableNeighbor[] }
  /** The host's answer to `REQUEST_CONFIRM`: whether the player confirmed. */
  CONFIRM_ANSWER: { nonce: string; confirmed: boolean }
  /**
   * An update from the game's editor page beside it, which `updatePreview()` sent, to show without starting over. `info`
   * is unchanged, so its shape is the game's own, and null once that page closes. `puzzleString` is there when the
   * puzzle changed: the host won't send that change again with `RESET_DATA`. `sdk.on("previewUpdate")` hears it.
   */
  PREVIEW_UPDATE: { puzzleString?: string; info: any }
  /** The bootstrap payload containing puzzle data, theme, and existing gameplay state. Received in response to `READY`. */
  READY_DATA: BootstrapGameData
  /** Sent by REPLs and dev tooling to reset the game with a revised puzzle string without a full reload. */
  RESET_DATA: { data: any }
  /** The player requested a fresh attempt at the same puzzle. Reset all game state and restart. */
  RETRY_PUZZLE: object
  /** The host is ready — start the game clock and begin accepting player input. */
  START_GAME: undefined
  /** The host paused the game (e.g. player switched tabs or app moved to background). Freeze input and pause the timer. */
  PAUSE_GAME: object
  /** The host resumed the game after a pause. Restore input and resume the timer. */
  RESUME_GAME: object
  /** The player changed a game setting. The payload is the full updated settings object for this game. */
  SETTINGS_UPDATE: any
  /** A key on the on-screen keyboard was tapped. `key` is the raw character token from the layout. */
  KEYBOARD_KEY_PRESS: { key: string }
  /** The drag cursor moved to a new position while the player holds on the keyboard. Only fires when `supportsDragCursor` is `true`. */
  KEYBOARD_CURSOR_CHANGE: { position: [number, number] }
  /** The player lifted their finger, ending a drag-cursor gesture. Only fires when `supportsDragCursor` is `true`. */
  KEYBOARD_CURSOR_END: object
  /**
   * Whether the player's settings allow audio. Games boot muted and stay that way until this
   * arrives, so a host which never sends it (an embed) keeps them silent.
   */
  SOUND_ENABLED: { enabled: boolean }
}
