# Puzzmo Game Infra

Over the years we have a pretty refined route for making web games: prototype in HTML with no concern for code quality, share with people you like, then migrate it to a "real" codebase.

LLMs have changed this, and we're finding that the 'prototype in HTML' phase is getting close enough to production quality that it does not always warrant a a multi-month conversion to React/TypeScript/Redux to ensure the codebase can live forever.

So, after shipping two full games with this pipeline, we've knocked enough kinks out that it's ready for a more public space.

So, how do you make a game? Well first, you need a game idea - we can't help there! However, once you do, then you can start migrating it to run on Puzzmo by: `yarn create puzzmo game`.

## @puzzmo/sdk

This repo is the SDK for building games on the Puzzmo platform. Handles communication between your game and Puzzmo.

There are a few parts here!

1. The SDK, e.g. the runtime API for launching a game, completing it and other essentials
2. The simulator, which provides the same message sending infrastructure Puzzmo.com will send to your game
3. App integration information, e.g. how to make custom thumbnails for your puzzles (and more)
4. Vite plugins which can help you get up and running faster

## Install

```bash
npm install @puzzmo/sdk

yarn add @puzzmo/sdk
```

## Quick Start

```ts
import { createPuzzmoSDK } from "@puzzmo/sdk"

const sdk = createPuzzmoSDK()

// 1. Wait for puzzle data from Puzzmo
const { puzzleString, inputString, theme, completed } = await sdk.gameReady()

// 2. Set up your game with the puzzle data
const puzzle = JSON.parse(puzzleString)
initializeGame(puzzle)
if (inputString) restoreState(inputString)

// 3. Signal that you're ready
sdk.gameLoaded()

// 4. Listen for lifecycle events
sdk.on("start", () => startGameLoop())
sdk.on("pause", () => pauseGameLoop())
sdk.on("resume", () => resumeGameLoop())
sdk.on("retry", () => resetGame())
```

## API

### `createPuzzmoSDK(options?)`

Creates an SDK instance. Options:

- `timeout` - Timeout in ms waiting for puzzle data (default: 5000)

### Lifecycle

| Method                    | Description                                                               |
| ------------------------- | ------------------------------------------------------------------------- |
| `sdk.gameReady()`         | Async. Signals readiness, returns the boot mode, puzzle data and theme.   |
| `sdk.gameLoaded(state?)`  | Signals game UI is ready. Host will send `start`.                         |
| `sdk.on(event, handler)`  | Listen for events: `start`, `pause`, `resume`, `retry`, `settingsUpdate`. |
| `sdk.off(event, handler)` | Remove an event listener.                                                 |

### Repeat play

A game opted into repeat play is booted with no puzzle session. `gameReady()` then resolves with
`mode: "repeatable"`. A game that makes its own boards gets an empty `puzzleString`; a game whose puzzles come
from a pool gets the first one, with its `puzzleKey`, and asks the host for more. Games never fetch puzzles
themselves.

| Method                                    | Description                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `sdk.storage.get()`                       | The game's own per-player payload from boot, or null. Repeat play only for now.       |
| `sdk.storage.set(state, stateVersion?)`   | Replace that payload (64 KB, whole document, last write wins).                        |
| `sdk.completeRepeatableRun(run, config?)` | Report a finished run; the timer keeps going for the next one.                        |
| `sdk.requestPuzzle({ buckets, exclude })` | Another puzzle from the pool, or from `buckets`; `exclude` is the game's recent keys. |

Repeat play's host sits the game on a table with other players' boards around it, so it can ask the game's
questions over its whole page, dimming the table too. Check first, and use the game's own dialog where it can't
(the daily, embeds). Settings need nothing from the game: the host shows the ones from `sdk.settings.initialize`.

| Method                         | Description                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------- |
| `sdk.canConfirm()`             | Whether the host draws `sdk.confirm()`'s question.                              |
| `sdk.confirm({ title, text })` | A yes/no question over the host's page; resolves true when the player confirms. |

Others at the table see the board the game shows with `sdk.table.updateGameState(input, { puzzleString?, stat? })`,
and a status line under the player's name: the round's clock, which the SDK adds itself from its timer (pausing with it), and
`stat`, one number the game chooses to share with its label ready to show, e.g. `{ value: 34, label: "moves" }`
reads "3:12 · 34 moves". Send the stat with every call; a label is at most 16 characters.

### Game State

| Method                                                    | Description                                          |
| --------------------------------------------------------- | ---------------------------------------------------- |
| `sdk.updateGameState(stateString, play?)`                 | Save current game state for persistence.             |
| `sdk.gameCompleted(play, config?)`                        | Signal game completion with metrics and deeds.       |
| `sdk.showCompletionScreen(results, gameplay, showRetry?)` | Show the Puzzmo completion UI.                       |
| `sdk.hitCheckpoint(name, config, augConfig?)`             | Signal a gameplay milestone (for ads, leaderboards). |

### Timer

The SDK manages a timer automatically (starts on `start`, pauses on `pause`, resets on `retry`).

```ts
sdk.timer.timeMs() // Elapsed time in ms
sdk.timer.timeSecs() // Elapsed time in seconds
sdk.timer.display() // ["1:23", "0:05"] (elapsed, penalty)
sdk.timer.addPenalty(5000) // Add 5s penalty
sdk.timer.isPaused() // Check if paused
sdk.timer.isRunning() // Check if running
```

### Haptics

```ts
sdk.haptics.play("selection") // on placing a letter
sdk.haptics.play("success", { id: "puzzle-solved" }) // `id` names the cue in host logs
```

Names are the iOS feedback generators: `selection`, `light`, `medium`, `heavy`, `soft`, `rigid`, `success`, `warning`, `error`.

Fire-and-forget — it never reports back, and it is a no-op wherever the host can't deliver one, so never make gameplay depend on a haptic landing:

| Where                         | What happens                             |
| ----------------------------- | ---------------------------------------- |
| Puzzmo's iOS app              | Real UIKit haptics via the native bridge |
| puzzmo.com on Android/desktop | Approximated with `navigator.vibrate`    |
| Partner embeds                | No haptic — see below                    |

The call goes to the host rather than vibrating from your game because Chrome has blocked `navigator.vibrate` in cross-origin iframes since Chrome 55, and games run in one. There is no Permissions-Policy opt-in, so calling it yourself is silently ignored. Partner embeds fire no haptic for the same reason: our frame is cross-origin to the partner's page, so the host is blocked too and there is no native bridge to fall back on. The cue is still forwarded to the partner page on the private message stream, so a partner can action it themselves.

Haptics are also off entirely when the player has turned them off in their Puzzmo settings, and the OS drops them in silent/DND or on hardware with no motor.

## Theme

The `theme` object from `gameReady()` contains color tokens for the current Puzzmo theme:

```ts
const { theme } = await sdk.gameReady()

// Key colors
theme.g_bg // Game background
theme.fg // Foreground text
theme.key // Primary accent
theme.player // Player color (blue)
theme.alt1 // Accent green
theme.alt2 // Accent yellow
theme.alt3 // Accent purple
theme.type // "light" or "dark"
```

See the `Theme` type export for the full list of tokens.

## Deeds

Deeds are gameplay statistics sent on completion:

```ts
sdk.gameCompleted(metrics, {
  deeds: [
    { id: "moves", value: 42 },
    { id: "accuracy", value: 95 },
    { id: "hit-streak", value: 8 },
  ],
})
```

The SDK automatically adds `points` and `time` deeds.

## On-Screen Keyboard

For games that need text input on touch devices, the SDK can show Puzzmo's on-screen keyboard.
The keyboard is only visible on touch devices — calling these methods on desktop is a no-op.

```ts
import { createPuzzmoSDK, defaultKeyboardConfig } from "@puzzmo/sdk"

const sdk = createPuzzmoSDK()

// Show the keyboard when the player selects an input
sdk.keyboard.show(defaultKeyboardConfig)

// Listen for key presses
sdk.on("keyboardKeyPress", ({ key }) => {
  if (key === "⌫") handleBackspace()
  else if (key === "↵") handleEnter()
  else handleLetter(key)
})

// Hide when input is dismissed
sdk.keyboard.hide()
```

`defaultKeyboardConfig` is a standard QWERTY layout with Enter and Backspace. Customize it by spreading:

```ts
sdk.keyboard.show({ ...defaultKeyboardConfig,
// Disable letters that are no longer valid given the current game state
disabled: usedLetters })
// Override inidividual keys with their own styles for emphasis
individualKeyStyles: keyStylesFromRules([
    { keys: ["?"], background: { backgroundColor: "#ffd54a" } },
    { keys: usedLetters, text: { opacity: "0.4", transition: "opacity 200ms ease-out" } },
  ]),
```

For games with a spatial input model (e.g. selecting a grid cell by dragging across the keyboard),
enable drag cursor support and listen for the additional events:

```ts
sdk.keyboard.show({ ...defaultKeyboardConfig, supportsDragCursor: true })

sdk.on("keyboardCursorChange", ({ position }) => highlightCellAtPosition(position))
sdk.on("keyboardCursorEnd", () => confirmCellSelection())
```

See the `KeyboardConfig` type export and the `add-keyboard-support` skill for full field documentation.

## App Integration

For games to show a dynamic thumbnail, you will need an App Bundle

```ts
import type { EditorBundle, ValidationReport } from "@puzzmo/sdk"
import { puzzleToSVG } from "./src/puzzleToSVG"

export const AppBundle = {
  renderThumbnail(puzzleString, inputString, config) {
    return puzzleToSVG(puzzleString, inputString, config)
  },
} satisfies EditorBundle
```

This and the editor bundle are separate JavaScript files from your main game.

There are Vite plugins to make this easy, but otherwise, they should be files in your upload named `app-bundle.js` and `editor-bundle.js` with ESM exports which match the shapes of the TypeScript types.

### Thumbnail JSX

We have found over time that using JSX for thumbnails makes it a lot easier to ensure correct SVG output, but React/Preact are big runtimes, so we have a smaller JSX runtime built just for non-interactive SVGs based on [understated](https://github.com/callmecavs/understated).

To use it, point your tsconfig's JSX factory at `h`. Your `.tsx` files then compile to the SVG runtime instead of to React:

```json
{
  "compilerOptions": {
    "jsx": "react",
    "jsxFactory": "h",
    "jsxFragmentFactory": "Fragment"
  }
}
```

A classic factory has to be in scope, so import `h` in every file that writes JSX even though nothing calls it by hand — and `Fragment` too, if you use `<>…</>`, which becomes a `<g>` since `render` produces a single node. Attribute names can be SVG's own (`stroke-width`) or React's (`strokeWidth`): camelCase is kebab-cased for you, bar the few SVG spells that way itself, like `viewBox`.

```tsx
import { h, render } from "@puzzmo/sdk/svgJSX"

export function renderThumbnail(puzzleString: string, inputString?: string, config?: ThumbnailConfig): ThumbnailResult {
  const puzzle = JSON.parse(puzzleString)
  const size = 200

  const svg = (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${size} ${size}`}>
      <rect width={size} height={size} fill={config?.theme?.g_bg ?? "#1a1a2e"} />
      <text x={size / 2} y={size / 2} textAnchor="middle" fill={config?.theme?.fg ?? "#fff"} fontSize="24">
        {puzzle.title}
      </text>
    </svg>
  )

  const el = render(svg)
  // Duck-typed rather than `instanceof Element`: the server-side renderer runs bundles against a
  // minimal SVG DOM that has no such global.
  if (!el || !("outerHTML" in el)) throw new Error("Could not render the thumbnail")
  return { svg: el.outerHTML, width: size, height: size }
}
```

The `h` function is a JSX factory that creates virtual DOM nodes, and `render` converts them into real DOM elements. Since thumbnails can run server-side or in a DOM-shimmed environment, the SVG is serialized via `outerHTML` and returned alongside its `width`/`height` so the host can size the thumbnail without parsing it.

## Editor Integration

An editor bundle tells Puzzmo Workshop two things about your game: how to check that a puzzle is valid, and which settings an embed can change.

Create `src/editorBundle.ts` in your game, next to the rest of its source, and make an `EditorBundle` its default export:

```ts
// src/editorBundle.ts
import type { EditorBundle } from "@puzzmo/sdk"

const bundle: EditorBundle = {
  // Required. Workshop runs this on every puzzle someone edits or uploads.
  validator: {
    validate(data) {
      return { success: true, issues: [] }
    },
  },
  // Optional. The form shown on an embed's settings page, and each setting's starting value.
  settings: {
    components: [{ id: "my-game-hard-mode", type: "boolean", name: "hardMode", title: "Hard mode", defaultValue: false }],
    defaults: { hardMode: false },
  },
}

export default bundle
```

Then add `editorBundlePlugin` to your Vite config. After the main build it compiles that file into `dist/editor-bundle.js`:

```ts
// vite.config.ts
import { editorBundlePlugin } from "@puzzmo/sdk/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [editorBundlePlugin()],
})
```

The source file's name is only the plugin's default: it looks for `src/editorBundle.js`, then `.ts`, in the folder you run the build from. To keep it somewhere else, pass `editorBundlePlugin({ entry: "path/to/file.ts" })`.

The output name is not flexible. Workshop finds the bundle by looking for `editor-bundle.js` at the top of the build you upload, so leave `outputFile` alone. There is nothing else to set up: upload a build containing that file and Workshop loads it.

While `vite` runs, the plugin also serves `/editor-bundle.js` on your dev server, built from source on each request. Workshop with `?dev=true` loads it from your game's **Dev runtime server**, so you can work on the editor without uploading a build.
