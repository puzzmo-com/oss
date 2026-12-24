#!/usr/bin/env node

import { defineCommand, runMain } from "citty"

import { agentTest } from "./commands/agent-test.js"
import * as bridge from "./commands/bridge/agent.js"
import { connect, serve, stopRunningBridge } from "./commands/bridge/connect.js"
import { type ChangedAgainst, changed } from "./commands/changed.js"
import { gameCreate } from "./commands/game/create.js"
import { login } from "./commands/login.js"
import { migrate } from "./commands/migrate.js"
import { puzzlesUpload } from "./commands/puzzles.js"
import { repeatPlayUpload } from "./commands/repeatPlay.js"
import { roundsPull } from "./commands/rounds.js"
import { upload } from "./commands/upload.js"
import { validate } from "./commands/validate.js"
import { defaultSource } from "./util/config.js"

const loginCommand = defineCommand({
  meta: {
    name: "login",
    description: "Save a CLI auth token. Multiple tokens can be stored, one per team on each --source server.",
  },
  args: {
    token: { type: "positional", description: "The pzt- token from workshop.puzzmo.com", required: true },
    source: { type: "string", description: "Server this token belongs to", default: defaultSource },
  },
  run: ({ args }) => login(args.token, args.source),
})

const uploadCommand = defineCommand({
  meta: {
    name: "upload",
    description: "Discover puzzmo.json files and upload each game's build and sync the puzzmo.json.",
  },
  args: {
    dir: { type: "positional", description: "Directory to scan", required: false, default: "." },
    verbose: { type: "boolean", description: "Print request URLs and full error bodies", alias: "v" },
    "create-missing": {
      type: "boolean",
      description: "Create games that don't exist yet without an interactive prompt (for CI).",
    },
  },
  run: ({ args }) => upload(args.dir, { verbose: args.verbose, createMissing: args["create-missing"] }),
})

const validateCommand = defineCommand({
  meta: { name: "validate", description: "Validate every puzzmo.json under [dir]" },
  args: {
    dir: { type: "positional", description: "Directory to scan", required: false, default: "." },
  },
  run: ({ args }) => validate(args.dir),
})

const changedCommand = defineCommand({
  meta: { name: "changed", description: "Report which games changed since their last deployed build (for CI)." },
  args: {
    dir: { type: "positional", description: "Directory to scan", required: false, default: "." },
    json: { type: "boolean", description: "Output a JSON report for every discovered game" },
    list: { type: "boolean", description: "Output only the changed game folders, one per line" },
    matrix: { type: "boolean", description: "Output a GitHub Actions matrix of the changed games" },
    ref: { type: "string", description: "Git ref to compare against (default HEAD)" },
    against: {
      type: "enum",
      options: ["latest", "next", "previous"],
      description: "Which deployed build to use as the baseline (default latest)",
    },
    "include-uncommitted": { type: "boolean", description: "Also count uncommitted working-tree changes" },
  },
  run: ({ args }) =>
    changed(args.dir, {
      json: args.json,
      list: args.list,
      matrix: args.matrix,
      ref: args.ref,
      against: args.against as ChangedAgainst | undefined,
      includeUncommitted: args["include-uncommitted"],
    }),
})

// Commands that operate across every puzzmo.json in a repo live under `puzzmo games`.
const gamesCommand = defineCommand({
  meta: { name: "games", description: "Commands that run across all the games in your repo" },
  subCommands: { changed: changedCommand, upload: uploadCommand, validate: validateCommand },
})

const puzzlesUploadCommand = defineCommand({
  meta: { name: "upload", description: "Add puzzle files to the end of a game's puzzle pool" },
  args: {
    path: { type: "positional", description: "A puzzle file, or a directory of them", required: true },
    game: { type: "string", description: "The game slug to upload puzzles for", required: true },
    "dry-run": { type: "boolean", description: "Validate the files without uploading them" },
  },
  run: ({ args }) => puzzlesUpload(args.path, { game: args.game, dryRun: args["dry-run"] }),
})

const puzzlesCommand = defineCommand({
  meta: { name: "puzzles", description: "Manage the puzzles scheduled for your games" },
  subCommands: { upload: puzzlesUploadCommand },
})

const repeatPlayUploadCommand = defineCommand({
  meta: { name: "upload", description: "Add a folder of puzzles to a version of a game's repeat play pool" },
  args: {
    dir: { type: "positional", description: "A folder holding one folder per bucket, with puzzles named 1.txt, 2.txt...", required: true },
    game: { type: "string", description: "The game slug to upload puzzles for", required: true },
    "pool-version": { type: "string", description: "The pool version to add them to, e.g. v1", required: true },
    "dry-run": { type: "boolean", description: "Check the folder without uploading it" },
  },
  run: ({ args }) =>
    repeatPlayUpload(args.dir, {
      game: args.game,
      poolVersion: args["pool-version"],
      dryRun: args["dry-run"],
    }),
})

const repeatPlayCommand = defineCommand({
  meta: { name: "repeat-play", description: "Manage the puzzles your repeat-play games deal from" },
  subCommands: { upload: repeatPlayUploadCommand },
})

const roundsPullCommand = defineCommand({
  meta: { name: "pull", description: "Write your team's traced rounds of a repeat-play game as replay fixtures" },
  args: {
    game: { type: "string", description: "The game slug to pull rounds for", required: true },
    user: { type: "string", description: "Only this team member's rounds (their username)" },
    out: { type: "string", description: "Folder to write the fixtures to", default: "fixtures/rounds" },
  },
  run: ({ args }) => roundsPull({ game: args.game, user: args.user, out: args.out }),
})

const roundsCommand = defineCommand({
  meta: { name: "rounds", description: "Work with the rounds Puzzmo traced for your repeat-play games" },
  subCommands: { pull: roundsPullCommand },
})

const migrateCommand = defineCommand({
  meta: { name: "migrate", description: "List and select migration skills from workshop.puzzmo.com" },
  run: () => migrate(),
})

const gameCreateCommand = defineCommand({
  meta: { name: "create", description: "Scaffold a new Puzzmo game project" },
  args: {
    strategy: { type: "enum", options: ["import", "blank", "prompt", "pico8"], description: "How to seed the new game" },
    cart: { type: "string", description: "An existing .p8 cart to start from (used with --strategy pico8)" },
    prompt: { type: "string", description: "Game description (used with --strategy prompt)" },
    name: { type: "string", description: "Game display name" },
    slug: { type: "string", description: "Game slug (defaults to a slugified --name)" },
    teamID: { type: "string", description: "Team ID to write into puzzmo.json" },
    url: { type: "string", description: "Source URL (used with --strategy import)" },
    agent: { type: "string", description: "LLM agent id to drive scaffolding" },
    token: { type: "string", description: "Save this token before creating the game" },
    pm: { type: "enum", options: ["npm", "yarn", "pnpm"], description: "Package manager to use" },
  },
  run: ({ args }) =>
    gameCreate({
      strategy: args.strategy,
      prompt: args.prompt,
      name: args.name,
      slug: args.slug,
      teamID: args.teamID,
      url: args.url,
      agent: args.agent,
      accessToken: args.token,
      pm: args.pm,
      cart: args.cart,
    }),
})

const gameCommand = defineCommand({
  meta: { name: "game", description: "Game project commands" },
  subCommands: { create: gameCreateCommand },
})

/** Warn that a top-level command moved under `puzzmo games`, then run it anyway. */
const movedToGames = (name: string) => console.warn(`"puzzmo ${name}" is now "puzzmo games ${name}". The old form still works for now.`)

// Deprecated top-level aliases, kept hidden so existing scripts (e.g. `puzzmo upload`) keep working.
const uploadAlias = defineCommand({
  meta: { ...uploadCommand.meta, hidden: true },
  args: uploadCommand.args,
  run: ({ args }) => {
    movedToGames("upload")
    return upload(args.dir, { verbose: args.verbose })
  },
})

const validateAlias = defineCommand({
  meta: { ...validateCommand.meta, hidden: true },
  args: validateCommand.args,
  run: ({ args }) => {
    movedToGames("validate")
    return validate(args.dir)
  },
})

const connectCommand = defineCommand({
  meta: {
    name: "connect",
    description: "Pair the coding agent running this with a Workshop page, using the code in the prompt Workshop gave you",
  },
  args: {
    code: { type: "positional", description: "The pairing code from Workshop, starting pzb1.", required: true },
    agent: { type: "string", description: "Your agent's name, as the page shows it (e.g. Claude Code)" },
  },
  run: ({ args }) => connect(args.code, { agent: args.agent }),
})

const bridgeCommand = defineCommand({
  meta: { name: "bridge", description: "Work with the Workshop page `puzzmo connect` paired with" },
  subCommands: {
    wait: defineCommand({
      meta: { name: "wait", description: "Wait for the user's next message from the page" },
      args: { timeout: { type: "string", description: "Seconds to wait before giving up (default 110)" } },
      run: ({ args }) => bridge.wait({ timeout: args.timeout }),
    }),
    say: defineCommand({
      meta: { name: "say", description: "Show your words in the page's chat (or pipe them in)" },
      run: ({ args }) => bridge.say(args._.map(String)),
    }),
    view: defineCommand({
      meta: { name: "view", description: "Print what the page is showing" },
      run: () => bridge.view(),
    }),
    pull: defineCommand({
      meta: { name: "pull", description: "Write the page's editable data to a JSON file" },
      args: {
        file: { type: "positional", description: "Where to write it", required: true },
        game: { type: "string", description: "Only these games' rows: slugs, comma separated (site for site rows)" },
      },
      run: ({ args }) => bridge.pull(args.file, { game: args.game }),
    }),
    push: defineCommand({
      meta: { name: "push", description: "Apply an edited file on the page, as one undo step for the user to review and save" },
      args: { file: { type: "positional", description: "The edited file", required: true } },
      run: ({ args }) => bridge.push(args.file),
    }),
    show: defineCommand({
      meta: { name: "show", description: "Narrow what the page shows" },
      args: {
        search: { type: "string" },
        game: { type: "string", description: "A game's slug, or site for Puzzmo's rows" },
        genre: { type: "string", description: "Puzzmo's rows for a genre of games, e.g. cards" },
        tier: { type: "string" },
        status: { type: "string" },
        category: { type: "string" },
        tag: { type: "string" },
      },
      run: ({ args }) =>
        bridge.show({
          search: args.search,
          game: args.game,
          genre: args.genre,
          tier: args.tier,
          status: args.status,
          category: args.category,
          tag: args.tag,
        }),
    }),
    call: defineCommand({
      meta: { name: "call", description: "Run any op the page offers, with JSON arguments" },
      args: {
        op: { type: "positional", required: true },
        json: { type: "positional", required: false },
      },
      run: ({ args }) => bridge.call(args.op, args.json),
    }),
    status: defineCommand({
      meta: { name: "status", description: "Say whether the page is connected" },
      run: () => bridge.status(),
    }),
    stop: defineCommand({
      meta: { name: "stop", description: "Stop the bridge" },
      run: async () => console.log((await stopRunningBridge()) ? "Stopped the bridge." : "No bridge was running."),
    }),
    serve: defineCommand({
      meta: { name: "serve", description: "Run the bridge in this process (connect starts it in the background)", hidden: true },
      run: () => serve(),
    }),
  },
})

const main = defineCommand({
  meta: { name: "puzzmo", description: "Puzzmo CLI" },
  subCommands: {
    login: loginCommand,
    connect: connectCommand,
    bridge: bridgeCommand,
    games: gamesCommand,
    puzzles: puzzlesCommand,
    "repeat-play": repeatPlayCommand,
    rounds: roundsCommand,
    migrate: migrateCommand,
    game: gameCommand,
    upload: uploadAlias,
    validate: validateAlias,
    "agent-test": defineCommand({
      meta: { name: "agent-test", description: "Run the agent test harness", hidden: true },
      run: () => agentTest(),
    }),
  },
})

runMain(main)
