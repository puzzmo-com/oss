// For now, we will keep these types in here but not mark them as something which should appear in the public SDK docs

import type { EditorMonaco } from "./editorLanguage"
import type { Theme } from "./types"

/**
 * The theme passed to an editor bundle. The host sends its full {@link Theme} so editors derive
 * their colors from it rather than making their own theme decisions. Use `theme.type` for
 * light/dark bucketing.
 *
 * The bare `"light" | "dark"` string form is deprecated and will be removed in a future SDK
 * release — editors should handle the full `Theme` object.
 */
export type EditorTheme = Theme | "light" | "dark"

/** Severity level for validation issues */
export type ValidationLevel = "error" | "warning" | "info"

/** Represents a single validation issue found during puzzle validation */
export interface ValidationIssue {
  level: ValidationLevel
  message: string
  line?: number
  col?: number
  length?: number
}

/** Complete validation report for a puzzle */
export interface ValidationReport {
  success: boolean
  issues: ValidationIssue[]
}

export type ImportErrorType = "invalid_format" | "parsing_error" | "unknown"

/** Custom error class for workshop import failures */
export class EditorImportError extends Error {
  constructor(
    public type: ImportErrorType,
    message: string,
    public originalError?: unknown,
  ) {
    super(message)
    this.name = "EditorImportError"
  }
}

/** Result of a successful puzzle import operation */
export interface ImportResult {
  data: string
  warnings?: ValidationIssue[]
  title?: string
  authors?: string[]
  editors?: string[]
}

/** Settings UI descriptor returned by an editor bundle */
export interface EditorBundleSettings<TComponent = unknown> {
  components: TComponent[]
  defaults: Record<string, unknown>
}

/** A preceding/following phrase for a word, returned by the getRelatedWords editor callback */
export interface RelatedWord {
  word: string
  frequency: number
  position: "preceding" | "following"
}

/** One redirect followed while fetching a URL from within the editor */
export interface EditorFetchURLRedirect {
  /** The redirect's status code (301, 302, 307, ...) */
  status: number
  /** The URL which answered with the redirect */
  url: string
}

/**
 * Result of fetching a URL from within the editor. It resolves for any HTTP status, so check
 * `status` before trusting `body`; it only rejects when no response arrived at all.
 */
export interface EditorFetchURLResult {
  status: number
  body: string
  /** The reason phrase sent with the status, often empty over HTTP/2 */
  statusText?: string
  /** Response headers, with lower-cased names */
  headers?: Record<string, string>
  /** The URL which answered, after any redirects */
  url?: string
  /** Each redirect followed on the way to `url`, in order */
  redirects?: EditorFetchURLRedirect[]
  /** Milliseconds from the first request to the end of the body */
  durationMs?: number
  /** Size of the response body in bytes */
  bodyBytes?: number
}

/** Config passed to an editor bundle's mount() */
export interface EditorMountConfig {
  puzzleString: string
  onChange: (puzzleString: string) => void
  theme: EditorTheme
  width: number
  height: number
  /**
   * Optional function for making chat completions from the editor (e.g. for AI-assisted puzzle
   * editing). This needs to be enabled for a team explicitly.
   */
  chatCompletion?: (prompt: string) => Promise<string>
  /**
   * Optional function for fetching URLs from the editor (e.g. for fetching article content).
   * This needs to be enabled for a team explicitly.
   */
  fetchURL?: (url: string) => Promise<EditorFetchURLResult>
  /** Optional function for looking up a word's preceding/following phrases from wordvault. */
  getRelatedWords?: (word: string, limit?: number) => Promise<RelatedWord[]>
  /** Pre-configured editor settings values from the queue's editorSettings. */
  settings?: Record<string, unknown>
  /**
   * The last thing the game sent with `sdk.sendEditorInfo()` from the preview beside the editor, such as what's selected
   * in it. Its shape is the game's own. Absent until the game sends some, or where no preview runs beside the editor.
   */
  editorInfo?: unknown
  /**
   * Tells the game in the preview beside the editor something, which it hears with `sdk.on("previewUpdate")`. Absent where
   * no preview runs beside the editor.
   *
   * The preview starts over with each puzzle from `onChange`. To skip that, send the puzzle here first for the game to
   * show by itself. Only do so once the game has answered with `sdk.sendEditorInfo()`, as one which doesn't listen would
   * be left showing the old puzzle. The game gets a null `info` when the page closes.
   */
  updatePreview?: (update: EditorPreviewUpdate) => void
}

/** What an editor page sends to the game in the preview beside it */
export interface EditorPreviewUpdate {
  /** The puzzle as it is now, if the game is to show a change to it */
  puzzleString?: string
  /** Anything else for the game. Its shape is the game's own */
  info: unknown
}

/** Handle returned by an editor bundle's mount() */
export interface EditorMountHandle {
  unmount: () => void
  /**
   * Called whenever the puzzle string is updated in the editor from the outside, or when the theme, dimensions or
   * `editorInfo` update. Workshop will rely on the validator to reject / accept updates.
   */
  update: (config: { puzzleString?: string; theme?: EditorTheme; width?: number; height?: number; editorInfo?: unknown }) => void
}

/** One page of a custom puzzle editor, shown in Workshop as a tab beside its code editor */
export interface EditorPage {
  /** Identifies the page, unique within the bundle */
  id: string
  /** The page's tab label in Workshop */
  title: string
  /** Called each time Workshop shows the page. Switching pages unmounts the previous one first. */
  mount(element: HTMLElement, config: EditorMountConfig): Promise<EditorMountHandle>
}

/** Main interface for a Workshop editor bundle */
export interface EditorBundle<TSettingsComponent = unknown> {
  /** Required validator for puzzle data validation */
  validator: {
    validate(data: string): Promise<ValidationReport> | ValidationReport
  }
  /** Optional importer for converting external puzzle file formats */
  importer?: {
    onImport(filename: string, contents: string | ArrayBuffer): Promise<ImportResult> | ImportResult
  }
  /** Embed-level settings UI, populated from the bundle's declared settings */
  settings?: EditorBundleSettings<TSettingsComponent>
  /** Editor-level settings UI, populated from the bundle's declared editor settings */
  editorSettings?: EditorBundleSettings<TSettingsComponent>
  /** Custom puzzle editor pages, in tab order. The first one opens by default. */
  editorPages?: EditorPage[]
  /**
   * A custom puzzle editor with a single page. Workshop ignores it when `editorPages` is set.
   *
   * @deprecated Use `editorPages`. Remove after 2026-12-21.
   */
  editor?: {
    /** Called when first visiting a puzzle page. */
    mount(element: HTMLElement, config: EditorMountConfig): Promise<EditorMountHandle>
  }
  /**
   * Gives Workshop's code editor the game's puzzle language: highlighting, diagnostics as markers, completions, hovers,
   * quick fixes and the rest. Register the language and its providers on `monaco` as you would on Monaco itself; the
   * code editor uses the first language registered. The validator's issues show as squiggles until the language sets
   * markers of its own, which replace them.
   */
  registerLanguage?: (monaco: EditorMonaco) => void
}
