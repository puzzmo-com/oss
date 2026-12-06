import fs from "node:fs"
import path from "node:path"

/** The schema for a puzzmo.json file - mirrors PuzzmoFile from @puzzmo-com/shared/hostAPI */
export type PuzzmoFile = {
  /** Editor hint pointing at this JSON schema (path or URL). Ignored by the CLI. */
  $schema?: string
  game: {
    displayName: string
    slug: string
    teamID: string
    teamName?: string
    oneliner?: string
    description?: string
    highlightColor?: string
    iconPath?: string
    helpPath?: string
  }
  // This is what we're calling 'augmentations' publicly
  integrations?: Record<string, unknown>
  output?: {
    dir: string
    /** The built server bundle, relative to puzzmo.json. Defaults to dist-server/server-bundle.js beside the dist folder */
    serverBundle?: string
  }
}

const batchSize = 10

/** Thrown when /cliUpload init returns a 404 because the game slug isn't registered yet. */
export class GameNotFoundError extends Error {
  constructor(
    public readonly slug: string,
    message: string,
  ) {
    super(message)
    this.name = "GameNotFoundError"
  }
}

type InitResponse = {
  sessionID: string
  basePath: string
  integrationsChanged?: boolean
  iconChanged?: boolean
  helpChanged?: boolean
  gameURL?: string
  versionsURL?: string
  error?: string
}
type FileResponse = { path: string; error?: string }
type CompleteResponse = {
  assetsBase: string
  versionID: string
  integrationsChanged: boolean
  iconChanged: boolean
  helpChanged: boolean
  gameURL: string | null
  versionsURL: string | null
  /** What each capability of the build's server bundle offers, by name, when one was uploaded */
  serverBundle: Record<string, string> | null
  /** What Puzzmo noticed about the server bundle without refusing it, such as a live rule reading a fact it dropped */
  serverBundleWarnings: string[]
  error?: string
}

/** Callback for reporting batch upload progress */
export type UploadProgress = (batch: number, totalBatches: number, uploaded: number) => void

/** Options for uploadFiles */
export type UploadFilesOptions = {
  verbose?: boolean
  /** Commit message subject for the new GameRuntimeVersion */
  description?: string | null
  /** HTTPS repo URL to set on the GameRuntime */
  repoURL?: string | null
  /** Contents of the SVG named by `game.iconPath`, synced onto the game */
  iconSVG?: string | null
  /** Contents of the Markdown named by `game.helpPath`, synced onto the game's in-game help */
  helpMD?: string | null
  /** The build's private server bundle (`output.serverBundle`, or dist-server/server-bundle.js), checked by Puzzmo then kept apart */
  serverBundle?: string | null
}

/** Wraps fetch to surface the underlying network cause (DNS, ECONNREFUSED, TLS, etc.) */
const fetchWithContext = async (url: string, init: RequestInit, step: string, verbose: boolean): Promise<Response> => {
  if (verbose) console.log(`  → ${init.method ?? "GET"} ${url} [${step}]`)
  try {
    const res = await fetch(url, init)
    if (verbose) console.log(`  ← ${res.status} ${res.statusText} [${step}]`)
    return res
  } catch (e) {
    const cause = (e as { cause?: unknown }).cause
    const causeMsg = cause instanceof Error ? cause.message : cause ? String(cause) : (e as Error).message
    if (verbose && e instanceof Error && e.stack) console.error(e.stack)
    throw new Error(`Network error during ${step} (${url}): ${causeMsg}`)
  }
}

/** Reads a response body, parsing JSON when possible and including status + body in errors */
const readResponse = async (res: Response, url: string, step: string, verbose: boolean) => {
  const text = await res.text()
  let json: unknown
  try {
    json = text ? JSON.parse(text) : {}
  } catch {
    if (!res.ok) {
      const snippet = verbose ? text : text.slice(0, 200).replace(/\s+/g, " ").trim()
      throw new Error(`Server error during ${step} (${res.status} ${res.statusText} from ${url}): ${snippet || "no body"}`)
    }
    throw new Error(`Invalid JSON response during ${step} (${url}): ${verbose ? text : text.slice(0, 200)}`)
  }
  if (!res.ok) {
    const body = json as { error?: string; validationErrors?: string[]; logs?: string[] }
    const serverMsg = body.error || res.statusText || "Unknown error"
    const validation = body.validationErrors?.length ? `\n  - ${body.validationErrors.join("\n  - ")}` : ""
    // A server bundle that fails its checks sends back what it logged, which is usually the clue
    const logs = body.logs?.length ? `\n  It logged:\n    ${body.logs.join("\n    ")}` : ""
    const detail = verbose ? `\n${JSON.stringify(json, null, 2)}` : ""
    throw new Error(`Server error during ${step} (${res.status} from ${url}): ${serverMsg}${validation}${logs}${detail}`)
  }
  return json
}

/** Sends a JSON POST request */
const jsonPost = async (url: string, token: string, body: object, step: string, verbose: boolean) => {
  const res = await fetchWithContext(
    url,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    step,
    verbose,
  )
  return readResponse(res, url, step, verbose)
}

/**
 * Uploads a single file with filename in query param. The body is base64-encoded: game builds are
 * arbitrary code and regularly contain byte sequences that WAF content rules in front of the API
 * block as attack payloads (e.g. security-scanner signatures like Log4Shell's \${jndi:).
 */
const uploadFile = async (url: string, token: string, filePath: string, baseDir: string, verbose: boolean): Promise<FileResponse> => {
  const relativePath = path.relative(baseDir, filePath)
  const content = fs.readFileSync(filePath)
  const step = `file upload (${relativePath})`

  const fullURL = `${url}?name=${encodeURIComponent(relativePath)}&encoding=base64`
  const res = await fetchWithContext(
    fullURL,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/octet-stream",
      },
      body: content.toString("base64"),
    },
    step,
    verbose,
  )
  if (res.status === 413) throw new Error(`File ${relativePath} is too large to upload (${formatBytes(content.length)})`)
  const result = (await readResponse(res, fullURL, step, verbose)) as FileResponse
  if (verbose && result.path) console.log(`    stored at ${result.path} [${step}]`)
  return result
}

/** Formats a byte count as a human-readable string (e.g. "1.6 MB") */
const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Multi-step upload: init -> batched file uploads -> complete */
export const uploadFiles = async (
  apiURL: string,
  token: string,
  gameSlug: string,
  sha: string,
  filePaths: string[],
  baseDir: string,
  puzzmoFile: PuzzmoFile,
  onProgress?: UploadProgress,
  options: UploadFilesOptions = {},
): Promise<CompleteResponse> => {
  const { verbose = false, description, repoURL, iconSVG, helpMD, serverBundle } = options
  if (verbose) console.log(`  API URL: ${apiURL}`)

  // Step 1: Init session (includes puzzmo.json metadata)
  let init: InitResponse
  try {
    init = (await jsonPost(
      `${apiURL}/cliUpload`,
      token,
      { gameSlug, sha, puzzmoFile, description, repoURL, iconSVG, helpMD },
      "upload init",
      verbose,
    )) as InitResponse
  } catch (e) {
    if (e instanceof Error && e.message.includes("Game not found:")) throw new GameNotFoundError(gameSlug, e.message)
    throw e
  }

  // Step 2: Upload files in concurrent batches
  const fileURL = `${apiURL}/cliUpload/${init.sessionID}/file`
  const totalBatches = Math.ceil(filePaths.length / batchSize)
  let totalUploaded = 0

  for (let i = 0; i < filePaths.length; i += batchSize) {
    const batch = filePaths.slice(i, i + batchSize)
    const batchNum = Math.floor(i / batchSize) + 1
    await Promise.all(batch.map((fp) => uploadFile(fileURL, token, fp, baseDir, verbose)))
    totalUploaded += batch.length
    onProgress?.(batchNum, totalBatches, totalUploaded)
  }

  // Step 3: The server bundle, before completing, so a bundle Puzzmo refuses fails the upload rather than live play
  let serverBundleResult: Record<string, string> | null = null
  let serverBundleWarnings: string[] = []
  if (serverBundle) {
    const step = "server bundle upload"
    const bundleURL = `${apiURL}/cliUpload/${init.sessionID}/serverBundle?encoding=base64`
    const res = await fetchWithContext(
      bundleURL,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" },
        body: Buffer.from(serverBundle).toString("base64"),
      },
      step,
      verbose,
    )
    const checked = (await readResponse(res, bundleURL, step, verbose)) as { capabilities: Record<string, string>; warnings?: string[] }
    serverBundleResult = checked.capabilities
    serverBundleWarnings = checked.warnings ?? []
  }

  // Step 4: Complete
  const complete = (await jsonPost(`${apiURL}/cliUpload/${init.sessionID}/complete`, token, {}, "upload complete", verbose)) as Omit<
    CompleteResponse,
    "integrationsChanged" | "iconChanged" | "helpChanged" | "gameURL" | "versionsURL" | "serverBundle" | "serverBundleWarnings"
  >
  if (verbose) console.log(`  Assets base: ${complete.assetsBase}`)
  return {
    ...complete,
    integrationsChanged: !!init.integrationsChanged,
    iconChanged: !!init.iconChanged,
    helpChanged: !!init.helpChanged,
    gameURL: init.gameURL ?? null,
    versionsURL: init.versionsURL ?? null,
    serverBundle: serverBundleResult,
    serverBundleWarnings,
  }
}
