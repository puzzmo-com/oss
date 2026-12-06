import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createRequire } from "node:module"
import * as p from "@clack/prompts"

import { agentNames } from "../../agents/index.js"
import { detectAgent } from "../../wizard/agent-detect.js"
import { downloadPage } from "../../download/page-downloader.js"
import { runCommand, gitCommit, isGitInstalled, resolveBuildCommand, type PackageManagerName } from "../../util/exec.js"
import { runAgentWithBuildLoop, runSelectedSkills } from "../../skills/runner.js"
import { runPipelineTUI } from "../../tui/pipeline.js"
import { newSession, type PipelineContext } from "../../skills/step.js"
import { importPipeline, optionalPromptSkills, type SkillDefinition } from "../../skills/registry.js"
import { seedImportedGame, importedSourceDir, referenceDir } from "./seedImport.js"
import { login } from "../login.js"
import { decodeTokenPayload, getTokens, tokenHelp, type TokenEntry } from "../../util/config.js"
import { slugify } from "../../util/slugify.js"
import { detectRepoContext, type RepoContext, type RepoType } from "./detectRepo.js"

export type Strategy = "import" | "blank" | "prompt" | "pico8"

export type CreateOptions = {
  name?: string
  slug?: string
  teamID?: string
  url?: string
  agent?: string
  accessToken?: string
  pm?: string
  strategy?: Strategy
  prompt?: string
  /** An existing .p8 to start a PICO-8 game from */
  cart?: string
}

/** Writes .mcp.json pointing at the Workshop MCP server */
const writeMcpConfig = (dir: string) => {
  const mcpConfig = {
    mcpServers: {
      "workshop.puzzmo.com": {
        type: "http",
        url: "https://workshop.puzzmo.com/api/mcp",
      },
    },
  }
  fs.writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify(mcpConfig, null, 2) + "\n")
}

/** Sets up a standalone new repo for the game */
const setupNewRepo = (gameDir: string) => {
  fs.writeFileSync(path.join(gameDir, ".gitignore"), ["node_modules", "dist", ".DS_Store", ".yarn", ".pnp.*", ".puzzmo", ""].join("\n"))
  writeMcpConfig(gameDir)

  if (!fs.existsSync(path.join(gameDir, ".git"))) {
    runCommand("git init", { cwd: gameDir })
    runCommand("git add -A", { cwd: gameDir })
    gitCommit("Initial game import", { cwd: gameDir })
  }
}

/** Places a game inside an existing repo's parent folder (games/, packages/, etc.) */
const setupRepoGame = (tmpDir: string, slug: string, repoRoot: string, parentFolder: string): string => {
  const parentDir = path.join(repoRoot, parentFolder)
  if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true })

  const gameDir = path.join(parentDir, slug)
  if (fs.existsSync(gameDir)) fs.rmSync(gameDir, { recursive: true })
  fs.renameSync(tmpDir, gameDir)

  // Write .mcp.json at repo root if not already present
  const mcpPath = path.join(repoRoot, ".mcp.json")
  if (!fs.existsSync(mcpPath)) writeMcpConfig(repoRoot)

  runCommand("git add -A", { cwd: repoRoot })
  gitCommit(`New game: ${slug}`, { cwd: repoRoot })

  return gameDir
}

/** Files/dirs that stay at the repo root during a standalone→multi-game conversion */
const rootKeepList = new Set([
  ".git",
  ".gitignore",
  ".mcp.json",
  "node_modules",
  "dist",
  ".puzzmo",
  ".puzzmo-import-tmp",
  ".DS_Store",
  "package.json",
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  ".yarnrc.yml",
  ".yarn",
  ".pnp.cjs",
  ".pnp.loader.mjs",
  "tsconfig.json",
  "vite.config.ts",
  "vite.config.js",
  ".prettierrc",
  ".prettierrc.json",
  "prettier.config.js",
  ".eslintrc",
  ".eslintrc.json",
  "eslint.config.js",
])

/**
 * Converts a standalone single-game repo into a multi-game repo by moving existing files into games/<name>/.
 * Returns the moved game's name, or null when the repo has no game files to move (e.g. a freshly-init'd repo).
 */
const convertToMultiGame = (repoRoot: string): string | null => {
  // Anything not in the keep list (and not games/ itself) is the existing game's files
  const movable = fs.readdirSync(repoRoot).filter((entry) => !rootKeepList.has(entry) && entry !== "games")
  if (movable.length === 0) return null

  // Derive existing game name from package.json or directory name
  let existingName: string | undefined
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf-8"))
    if (pkg.name) existingName = slugify(pkg.name)
  } catch {}
  if (!existingName) existingName = path.basename(repoRoot)

  const existingGameDir = path.join(repoRoot, "games", existingName)
  fs.mkdirSync(existingGameDir, { recursive: true })

  for (const entry of movable) fs.renameSync(path.join(repoRoot, entry), path.join(existingGameDir, entry))

  runCommand("git add -A", { cwd: repoRoot })
  gitCommit(`Restructure: move existing game to games/${existingName}`, { cwd: repoRoot })

  return existingName
}

/** Resolves the bundled template directory by name. Templates ship at packages/cli/templates/<name>/ */
const resolveTemplateDir = (name: string): string => {
  const here = fileURLToPath(import.meta.url)
  // here = .../packages/cli/lib/commands/game/create.js → ../../../templates/<name>
  return path.resolve(here, "..", "..", "..", "..", "templates", name)
}

const schemaSubPath = "@puzzmo/cli/schemas/puzzmo-file-schema.json"

/** Finds @puzzmo/cli's bundled JSON schema on disk, preferring the copy installed alongside the game. */
const resolveSchemaFile = (gameDir: string, repoRoot: string): string => {
  // Prefer the project's installed copy (handles monorepo hoisting) so the hint points at what the editor loads.
  try {
    return createRequire(path.join(gameDir, "noop.js")).resolve(schemaSubPath)
  } catch {}
  // Deps may not be installed yet (fresh repo): fall back to where install will place it, at the repo root.
  return path.join(repoRoot, "node_modules", ...schemaSubPath.split("/"))
}

/** Points the game's puzzmo.json `$schema` at the installed CLI schema, as a path relative to the file. */
const writeSchemaHint = (gameDir: string, repoRoot: string) => {
  const puzzmoJsonPath = path.join(gameDir, "puzzmo.json")
  if (!fs.existsSync(puzzmoJsonPath)) return
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(fs.readFileSync(puzzmoJsonPath, "utf-8"))
  } catch {
    return // leave a hand-broken puzzmo.json alone
  }
  let rel = path.relative(gameDir, resolveSchemaFile(gameDir, repoRoot)).split(path.sep).join("/")
  if (!rel.startsWith(".")) rel = `./${rel}`
  const { $schema: _drop, ...rest } = parsed
  fs.writeFileSync(puzzmoJsonPath, JSON.stringify({ $schema: rel, ...rest }, null, 2) + "\n")
}

/** File extensions where we apply template variable substitution */
const textExtension = new Set([".md", ".json", ".html", ".css", ".ts", ".tsx", ".js", ".jsx", ".mjs"])

/** Recursively copies a template directory, substituting placeholders in text files. */
const copyTemplate = (sourceDir: string, targetDir: string, replacements: Record<string, string>) => {
  fs.mkdirSync(targetDir, { recursive: true })
  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    const src = path.join(sourceDir, entry.name)
    const dst = path.join(targetDir, entry.name)
    if (entry.isDirectory()) {
      copyTemplate(src, dst, replacements)
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name)
      if (textExtension.has(ext) || entry.name === ".gitignore") {
        let content = fs.readFileSync(src, "utf-8")
        for (const [key, value] of Object.entries(replacements)) content = content.replaceAll(key, value)
        if (entry.name === "puzzmo.json") content = dropEmptyTeamName(content)
        fs.writeFileSync(dst, content)
      } else {
        fs.copyFileSync(src, dst)
      }
    }
  }
}

/**
 * Swaps the PICO-8 template's example cart for one the player already has. The bridge needs `#include puzzmo.lua`
 * before anything calls it, so that's added at the top of the cart's code when it's missing. The calls to
 * `pz_init()` and `pz_update()` depend on how the cart is written, so those are left to the person.
 */
export const adoptPico8Cart = (source: string, target: string): { addedInclude: boolean } => {
  let cart = fs.readFileSync(source, "utf-8")
  if (!cart.includes("__lua__")) throw new Error(`${source} doesn't look like a PICO-8 cart (there's no __lua__ section)`)
  const addedInclude = !/^\s*#include\s+puzzmo\.lua/im.test(cart)
  if (addedInclude) cart = cart.replace(/__lua__\r?\n/, (lua) => `${lua}#include puzzmo.lua\n`)
  fs.writeFileSync(target, cart)
  return { addedInclude }
}

/** Picks an agent interactively, returning the agent id or "none" */
const pickAgent = async (preselected?: string): Promise<string> => {
  const supported = new Set(agentNames())
  const agents = detectAgent().filter((a) => supported.has(a.id))
  if (preselected) return preselected
  if (agents.length === 0) {
    p.log.info(`No supported LLM agents detected (checked: ${agentNames().join(", ")})`)
    return "none"
  }
  const choices = [
    ...agents.map((a) => ({ value: a.id, label: `${a.displayName} (${a.path})` })),
    { value: "none", label: "None - I'll run the steps manually" },
  ]
  const result = (await p.select({ message: "Which LLM agent do you use?", options: choices })) as string
  if (p.isCancel(result)) process.exit(0)
  return result
}

/** Presents the recommended optional skills as pre-checked tick boxes, returning the ones left on */
const pickOptionalSkills = async (): Promise<SkillDefinition[]> => {
  const result = await p.multiselect({
    message: "Apply these recommended extras? (space to toggle, enter to confirm)",
    options: optionalPromptSkills.map((s) => ({ value: s.name, label: s.label ?? s.name })),
    initialValues: optionalPromptSkills.map((s) => s.name),
    required: false,
  })
  if (p.isCancel(result)) process.exit(0)
  const chosen = result as string[]
  return optionalPromptSkills.filter((s) => chosen.includes(s.name))
}

/** Builds the repo-context lines passed to skill agents so they respect the repo layout */
const buildRepoContext = (repo: RepoContext, repoType: RepoType): string => {
  const lines = [
    `Repo type: ${repoType}`,
    `Package manager: ${repo.packageManager} (use this instead of npm/npx when running commands or adding dependencies)`,
  ]
  if (repoType === "multi-game")
    lines.push("This is a multi-game repo with a shared root package.json. Do not create a per-game package.json or vite config.")
  if (repoType === "workspace-monorepo") lines.push("This is a workspace monorepo. The game has its own package.json.")
  return lines.join("\n")
}

type PromptStrategyArgs = {
  userPrompt: string
  displayName: string
  buildCmd: string
}

/** Composes the prompt sent to the agent for the "from prompt" strategy */
const buildPromptStrategyMessage = ({ userPrompt, displayName, buildCmd }: PromptStrategyArgs): string =>
  `You are scaffolding a Puzzmo game called "${displayName}" in the current directory.
The starter is a working Vite + Puzzmo SDK Minesweeper. Replace the gameplay with the game described below.

Game description:
${userPrompt}

Constraints:
- Keep puzzmo.json valid (do not remove the slug or displayName fields).
- Use the Puzzmo SDK lifecycle: gameReady → gameLoaded → on("start"|"retry") → updateGameState → gameCompleted.
- Replace fixtures in fixtures/puzzles/ with puzzles for the new game.
- Keep the build green (\`${buildCmd}\` should succeed).`

/** Main game create wizard */
export const gameCreate = async (opts: CreateOptions) => {
  const require = createRequire(import.meta.url)
  const { version } = require("../../../package.json")
  p.intro(`Puzzmo Game Creator v${version}`)

  // git is required throughout (per-step commits, repo setup) — fail fast rather than half-scaffolding and crashing
  if (!isGitInstalled()) {
    p.log.error("git is required to create a game, but no `git` was found on your PATH.")
    p.log.info("Install it from https://git-scm.com/downloads and try again.")
    process.exit(1)
  }

  // Step 1: Pick strategy
  let strategy: Strategy
  if (opts.strategy) {
    strategy = opts.strategy
  } else {
    const choice = await p.select({
      message: "How would you like to create your game?",
      options: [
        { value: "blank" as const, label: "Blank game (Minesweeper template)" },
        { value: "pico8" as const, label: "PICO-8 game (a cart, plus the bridge to Puzzmo)" },
        { value: "import" as const, label: "Import from an existing URL (uses an LLM to migrate)" },
        { value: "prompt" as const, label: "From a prompt (Builds on template + LLM customizations)" },
      ],
    })
    if (p.isCancel(choice)) process.exit(0)
    strategy = choice as Strategy
  }

  // Step 2: Detect repo and pick placement
  const repo = detectRepoContext()
  const canAddToRepo = repo.repoType === "multi-game" || repo.repoType === "workspace-monorepo" || repo.repoType === "standalone"

  const placementOptions = [
    { value: "new-repo" as const, label: "Create game in a new repo" },
    ...(canAddToRepo ? [{ value: "add-to-repo" as const, label: "Add a game to this repo" }] : []),
  ]
  if (canAddToRepo && repo.repoType !== "none") placementOptions.reverse()

  let mode: "new-repo" | "add-to-repo"
  if (placementOptions.length === 1) {
    mode = placementOptions[0].value
  } else {
    const selected = await p.select({ message: "Where should the game live?", options: placementOptions })
    if (p.isCancel(selected)) process.exit(0)
    mode = selected as "new-repo" | "add-to-repo"
  }

  // Step 3: Acquire source content into tmpDir
  const tmpDir = path.resolve(".puzzmo-import-tmp")
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true })

  let importedTitle: string | undefined
  let userPrompt: string | undefined
  let cartPath: string | undefined

  if (strategy === "import") {
    let url = opts.url
    if (!url) {
      url = (await p.text({ message: "Source URL to import", validate: (v) => (!v ? "URL is required" : undefined) })) as string
      if (p.isCancel(url)) process.exit(0)
    }
    const s = p.spinner()
    s.start(`Downloading ${url}`)
    const { title } = await downloadPage(url, tmpDir)
    s.stop("Download complete.")
    importedTitle = title
  } else if (strategy === "pico8") {
    cartPath = opts.cart
    if (cartPath === undefined && !opts.strategy) {
      const answer = (await p.text({
        message: "Path to a .p8 cart you already have (leave empty to start from an example)",
        placeholder: "~/pico-8/carts/mygame.p8",
        validate: (v) => (v && !fs.existsSync(expandHome(v)) ? "Can't find that file" : undefined),
      })) as string
      if (p.isCancel(answer)) process.exit(0)
      cartPath = answer || undefined
    }
    if (cartPath) {
      cartPath = path.resolve(expandHome(cartPath))
      if (!fs.existsSync(cartPath)) {
        p.log.error(`Can't find the cart at ${cartPath}`)
        process.exit(1)
      }
      importedTitle = path
        .basename(cartPath, ".p8")
        .replace(/[-_]+/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
    }
  } else if (strategy === "prompt") {
    userPrompt = opts.prompt
    if (!userPrompt) {
      userPrompt = (await p.text({
        message: "Describe the game you want to build",
        placeholder: "A word search where letters appear in waves...",
        validate: (v) => (!v ? "Prompt is required" : undefined),
      })) as string
      if (p.isCancel(userPrompt)) process.exit(0)
    }
  }

  // Step 4: Game name
  let name: string
  if (opts.name) {
    name = opts.name
  } else {
    const result = (await p.text({
      message: "Game name",
      initialValue: importedTitle || "My Game",
      validate: (v) => (!v ? "Game name is required" : undefined),
    })) as string
    if (p.isCancel(result)) process.exit(0)
    name = result
  }

  const slug = opts.slug ?? slugify(name)

  // Step 5: Login if token provided, then pick the team the game belongs to
  if (opts.accessToken) {
    p.log.step("Logging in...")
    await login(opts.accessToken)
  }
  const team = await pickTeam(opts.teamID)

  // Materialize the starter (after we know the slug/name). Imports get it too — porting a
  // downloaded game into a project that already builds beats rebuilding the project by hand.
  const templateDir = resolveTemplateDir(strategy === "pico8" ? "pico8" : "minesweeper")
  if (!fs.existsSync(templateDir)) {
    p.log.error(`Bundled template not found at ${templateDir}`)
    process.exit(1)
  }
  const replacements = {
    __SLUG__: slug,
    __DISPLAY_NAME__: name,
    __TEAM_ID__: team?.teamID ?? "REPLACE_ME",
    __TEAM_NAME__: team?.teamName ?? "",
    // Prettier rewrites __DISPLAY_NAME__ to bold syntax in markdown, so match that form too.
    "**DISPLAY_NAME**": name,
  }
  const materialize = (from: string, to: string) => copyTemplate(from, to, replacements)
  if (strategy === "import") seedImportedGame(tmpDir, templateDir, materialize)
  else materialize(templateDir, tmpDir)

  if (cartPath) {
    const { addedInclude } = adoptPico8Cart(cartPath, path.join(tmpDir, "cart", "game.p8"))
    p.note(
      [
        ...(addedInclude ? ["Added `#include puzzmo.lua` to the top of your cart's code. Then, in cart/game.p8:"] : ["In cart/game.p8:"]),
        "  - call pz_init() in _init, and pz_update() first thing in _update",
        "  - wait for pz.ready, then build the level from pz.puzzle",
        "  - take input while pz.started is true and pz.paused is false",
        "  - pz_save(str) after each move, pz_complete(points, str) when it's solved",
        "  - pz_finished() when your victory animation is done",
        "The README walks through each of these.",
      ].join("\n"),
      "Your cart is in, a few hooks left to add",
    )
  }

  // Step 6: Place files
  let gameDir: string
  let repoType: RepoType = repo.repoType

  if (mode === "new-repo") {
    gameDir = path.resolve(slug)
    if (fs.existsSync(gameDir)) fs.rmSync(gameDir, { recursive: true })
    fs.renameSync(tmpDir, gameDir)
    setupNewRepo(gameDir)
    repoType = "standalone"
  } else {
    if (!repo.repoRoot) {
      p.log.error("Could not detect repository root. Are you inside a git repo?")
      process.exit(1)
    }

    if (repo.repoType === "standalone") {
      const existingGame = convertToMultiGame(repo.repoRoot)
      if (existingGame) p.log.step(`Moved existing game to games/${existingGame}/`)
      repoType = "multi-game"
    }

    let parentFolder: string
    if (repoType === "multi-game") {
      parentFolder = "games"
    } else {
      const hasGames = repo.workspaceFolders.includes("games")
      if (hasGames) {
        parentFolder = "games"
      } else if (repo.workspaceFolders.length === 1) {
        parentFolder = repo.workspaceFolders[0]
      } else if (repo.workspaceFolders.length === 0) {
        parentFolder = "games"
      } else {
        parentFolder = (await p.select({
          message: "Which folder should the game be added to?",
          options: repo.workspaceFolders.map((f) => ({ value: f, label: f })),
        })) as string
        if (p.isCancel(parentFolder)) process.exit(0)
      }
    }

    gameDir = setupRepoGame(tmpDir, slug, repo.repoRoot, parentFolder)
  }

  // Step 7: Strategy-specific agent work
  const pm = packageManagerFrom(opts.pm, repo.packageManager)
  const buildCmd = resolveBuildCommand(gameDir, pm)
  // One context per run: the agent keeps the same conversation across every step.
  const contextFor = (agent: string): PipelineContext => ({
    agent,
    gameDir,
    repoContext: buildRepoContext(repo, repoType),
    buildCmd,
    session: newSession(),
  })

  if (strategy === "import") {
    const selectedAgent = await pickAgent(opts.agent)
    if (selectedAgent !== "none") {
      p.log.step("Running Puzzmo migration pipeline...")
      await runPipelineTUI(contextFor(selectedAgent), importPipeline)
    } else {
      p.log.info(`The downloaded game is in ${importedSourceDir}/, and a reference game is in ${referenceDir}/.`)
    }
  } else if (strategy === "prompt") {
    const selectedAgent = await pickAgent(opts.agent)
    const message = buildPromptStrategyMessage({ userPrompt: userPrompt!, displayName: name, buildCmd })
    if (selectedAgent === "none") {
      p.log.warn("No agent selected; skipping LLM customization.")
      p.note(message, "Paste this prompt into your LLM agent:")
    } else {
      // Ask which optional extras to apply up front, then run everything unattended
      const extras = await pickOptionalSkills()
      const ctx = contextFor(selectedAgent)

      p.log.step("Running agent with your prompt...")
      const result = await runAgentWithBuildLoop(ctx, message, "from-prompt")
      if (!result.ok) {
        p.log.warn(`Agent step did not complete cleanly: ${result.reason}. The Minesweeper starter is still in place.`)
        if (result.buildError) p.note(result.buildError.trimEnd().split("\n").slice(-40).join("\n"), "Last build error")
      }
      p.log.info(`Full agent log: ${pathToFileURL(result.logPath).href}`)

      if (extras.length > 0) {
        p.log.step(`Applying optional skills: ${extras.map((s) => s.name).join(", ")}`)
        await runSelectedSkills(ctx, extras)
      }
    }
  }

  // Point puzzmo.json's $schema at the installed CLI schema now that the file is in its final home.
  const effectiveRepoRoot = mode === "new-repo" ? gameDir : repo.repoRoot!
  writeSchemaHint(gameDir, effectiveRepoRoot)

  // Done
  const runCmd = pm === "npm" ? "npx" : pm === "yarn" ? "yarn dlx" : "pnpm dlx"
  const relativePath = path.relative(process.cwd(), gameDir)

  p.note(
    [
      `cd ${relativePath}`,
      `${runCmd} vite        # Start development server`,
      `${runCmd} vite build  # Build for production`,
      ...(strategy === "pico8" ? ["", "Then open cart/game.p8 in PICO-8: saving it reloads the game in the simulator."] : []),
    ].join("\n"),
    "Next steps",
  )

  p.outro(`Done! Your game is in ./${relativePath}/`)
}

/** Expands a leading `~` in a path typed into a prompt, which the shell didn't get the chance to. */
const expandHome = (p: string) => (p.startsWith("~") ? path.join(process.env.HOME ?? "", p.slice(1)) : p)

/** `--pm` arrives as a plain string; anything unexpected falls back to the repo's own manager */
const packageManagerFrom = (value: string | undefined, fallback: PackageManagerName): PackageManagerName =>
  value === "npm" || value === "yarn" || value === "pnpm" ? value : fallback

type TeamChoice = { teamID: string; teamName?: string }

/** Resolves the game's team: --teamID if given, else the only saved team, else a prompt across saved teams */
const pickTeam = async (teamID: string | undefined): Promise<TeamChoice | null> => {
  const teams = new Map<string, TokenEntry>()
  for (const entry of getTokens()) {
    const entryTeamID = decodeTokenPayload(entry.token)?.teamID
    if (entryTeamID && !teams.has(entryTeamID)) teams.set(entryTeamID, entry)
  }

  if (teamID) return { teamID, teamName: teams.get(teamID)?.teamName }
  if (teams.size === 0) {
    p.log.warn(`Not logged in, so puzzmo.json gets a placeholder teamID you'll need to fill in.\n${tokenHelp}`)
    return null
  }
  if (teams.size === 1) {
    const [[onlyTeamID, entry]] = teams
    p.log.info(`Creating the game for team ${entry.teamName ?? onlyTeamID}.`)
    return { teamID: onlyTeamID, teamName: entry.teamName }
  }

  const selected = await p.select({
    message: "Which team is this game for?",
    options: [...teams].map(([id, entry]) => ({ value: id, label: entry.teamName ?? id, hint: `${id} on ${entry.source}` })),
  })
  if (p.isCancel(selected)) process.exit(0)
  return { teamID: selected, teamName: teams.get(selected)?.teamName }
}

/** Removes the template's `teamName` line when the team's name wasn't known, as it's only there for readers */
const dropEmptyTeamName = (content: string) => content.replace(/,\n\s*"teamName": ""/, "")
