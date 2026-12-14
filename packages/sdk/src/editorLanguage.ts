// The part of Monaco's API which an editor bundle's `registerLanguage` gets. It is written out here so the SDK does not
// depend on monaco-editor. Names and shapes follow Monaco's, and Workshop's tests check that its own Monaco matches them.

/**
 * The stand-in for Monaco which a bundle's `registerLanguage` gets. Workshop runs it in a sandbox of its own and copies
 * each registration onto its real Monaco, so providers can only answer with plain data, and any functions in their
 * answers are dropped. Highlighting has to be a Monarch grammar, and the models handed to providers are read-only.
 */
export type EditorMonaco = {
  languages: {
    /** Workshop uses the `id` and `aliases`, and ignores the rest */
    register: (language: LanguageExtensionPoint) => void
    getLanguages: () => LanguageExtensionPoint[]
    setMonarchTokensProvider: (languageID: string, grammar: MonarchLanguage | PromiseLike<MonarchLanguage>) => Disposable
    setLanguageConfiguration: (languageID: string, configuration: LanguageConfiguration) => Disposable
    registerCompletionItemProvider: (selector: LanguageSelector, provider: CompletionItemProvider) => Disposable
    registerHoverProvider: (selector: LanguageSelector, provider: HoverProvider) => Disposable
    registerCodeActionProvider: (
      selector: LanguageSelector,
      provider: CodeActionProvider,
      metadata?: CodeActionProviderMetadata,
    ) => Disposable
    registerDefinitionProvider: (selector: LanguageSelector, provider: DefinitionProvider) => Disposable
    registerReferenceProvider: (selector: LanguageSelector, provider: ReferenceProvider) => Disposable
    registerRenameProvider: (selector: LanguageSelector, provider: RenameProvider) => Disposable
    registerDocumentHighlightProvider: (selector: LanguageSelector, provider: DocumentHighlightProvider) => Disposable
    registerDocumentSymbolProvider: (selector: LanguageSelector, provider: DocumentSymbolProvider) => Disposable
    registerFoldingRangeProvider: (selector: LanguageSelector, provider: FoldingRangeProvider) => Disposable
    registerInlayHintsProvider: (selector: LanguageSelector, provider: InlayHintsProvider) => Disposable
    registerCodeLensProvider: (selector: LanguageSelector, provider: CodeLensProvider) => Disposable
    CompletionItemKind: Enum<
      | "Method"
      | "Function"
      | "Constructor"
      | "Field"
      | "Variable"
      | "Class"
      | "Struct"
      | "Interface"
      | "Module"
      | "Property"
      | "Event"
      | "Operator"
      | "Unit"
      | "Value"
      | "Constant"
      | "Enum"
      | "EnumMember"
      | "Keyword"
      | "Text"
      | "Color"
      | "File"
      | "Reference"
      | "Customcolor"
      | "Folder"
      | "TypeParameter"
      | "User"
      | "Issue"
      | "Snippet"
    >
    CompletionItemInsertTextRule: Enum<"None" | "KeepWhitespace" | "InsertAsSnippet">
    CompletionItemTag: Enum<"Deprecated">
    CompletionTriggerKind: Enum<"Invoke" | "TriggerCharacter" | "TriggerForIncompleteCompletions">
    SymbolKind: Enum<
      | "File"
      | "Module"
      | "Namespace"
      | "Package"
      | "Class"
      | "Method"
      | "Property"
      | "Field"
      | "Constructor"
      | "Enum"
      | "Interface"
      | "Function"
      | "Variable"
      | "Constant"
      | "String"
      | "Number"
      | "Boolean"
      | "Array"
      | "Object"
      | "Key"
      | "Null"
      | "EnumMember"
      | "Struct"
      | "Event"
      | "Operator"
      | "TypeParameter"
    >
    SymbolTag: Enum<"Deprecated">
    DocumentHighlightKind: Enum<"Text" | "Read" | "Write">
    InlayHintKind: Enum<"Type" | "Parameter">
  }
  editor: {
    /** Markers are only kept for models in the game's language. Once set, they replace the validator's squiggles */
    setModelMarkers(model: TextModel, owner: string, markers: MarkerData[]): void
    /** The code editors' models which are in the game's language */
    getModels: () => TextModel[]
    onDidCreateModel: (listener: (model: TextModel) => void) => Disposable
    onWillDisposeModel: (listener: (model: TextModel) => void) => Disposable
    onDidChangeModelLanguage: (listener: (event: { readonly model: TextModel; readonly oldLanguage: string }) => void) => Disposable
    /** Lets the game's results run a command: Workshop's Monaco passes an accessor first, which here is always empty */
    registerCommand: (id: string, handler: (accessor: unknown, ...args: any[]) => void) => Disposable
    EndOfLinePreference: Enum<"TextDefined" | "LF" | "CRLF">
  }
  MarkerSeverity: Enum<"Hint" | "Info" | "Warning" | "Error">
  MarkerTag: Enum<"Unnecessary" | "Deprecated">
}

/** One of Monaco's enums, whose numbers come from Workshop's Monaco */
export type Enum<Name extends string> = Readonly<Record<Name, number>>

/** Undoes a registration */
export type Disposable = { dispose(): void }

/** Subscribes a listener to an event */
export type Listenable<T> = (listener: (event: T) => void) => Disposable

/** A language ID, or a filter naming one */
export type LanguageSelector = string | { readonly language: string }

/** What a provider may answer with: undefined or null mean it has nothing to offer */
export type ProviderResult<T> = T | undefined | null | PromiseLike<T | undefined | null>

export type Uri = {
  readonly scheme: string
  readonly authority: string
  readonly path: string
  readonly query: string
  readonly fragment: string
  readonly fsPath: string
  with(change: { scheme?: string; authority?: string | null; path?: string | null; query?: string | null; fragment?: string | null }): Uri
  toString(skipEncoding?: boolean): string
  toJSON(): UriComponents
}

export type UriComponents = { scheme: string; authority?: string; path?: string; query?: string; fragment?: string }

/** One-based, like Monaco's */
export type Position = { readonly lineNumber: number; readonly column: number }

/** One-based, with an exclusive end column, like Monaco's */
export type Range = {
  readonly startLineNumber: number
  readonly startColumn: number
  readonly endLineNumber: number
  readonly endColumn: number
}

export type WordAtPosition = { readonly word: string; readonly startColumn: number; readonly endColumn: number }

/** Every change arrives as a flush of the whole text, so read the model again rather than applying changes */
export type ModelContentChangedEvent = {
  /** Always empty */
  readonly changes: readonly unknown[]
  readonly eol: string
  readonly versionId: number
  readonly isUndoing: boolean
  readonly isRedoing: boolean
  readonly isFlush: boolean
}

/** A read-only copy of a code editor's model */
export type TextModel = {
  readonly id: string
  readonly uri: Uri
  /** Pass an `EndOfLinePreference` to choose the line endings */
  getValue(eol?: number): string
  getValueLength(): number
  getLineCount(): number
  getLineContent(lineNumber: number): string
  getLineLength(lineNumber: number): number
  getLineMaxColumn(lineNumber: number): number
  getLinesContent(): string[]
  getValueInRange(range: Range): string
  getOffsetAt(position: Position): number
  getPositionAt(offset: number): Position
  getWordAtPosition(position: Position): WordAtPosition | null
  getWordUntilPosition(position: Position): WordAtPosition
  getVersionId(): number
  getAlternativeVersionId(): number
  getLanguageId(): string
  getEOL(): string
  isDisposed(): boolean
  onDidChangeContent: Listenable<ModelContentChangedEvent>
  onWillDispose: Listenable<void>
}

export type CancellationToken = {
  readonly isCancellationRequested: boolean
  readonly onCancellationRequested: Listenable<unknown>
}

/** Rendered as untrusted Markdown: it can't run commands or contain HTML */
export type MarkdownString = { readonly value: string; readonly supportThemeIcons?: boolean }

/** Runs a command the game registered, or `editor.action.triggerSuggest` / `editor.action.triggerParameterHints` */
export type Command = { id: string; title: string; tooltip?: string; arguments?: unknown[] }

export type MarkerData = {
  code?: string | { value: string; target: Uri }
  /** A `MarkerSeverity` */
  severity: number
  message: string
  source?: string
  startLineNumber: number
  startColumn: number
  endLineNumber: number
  endColumn: number
  modelVersionId?: number
  relatedInformation?: RelatedInformation[]
  /** `MarkerTag`s */
  tags?: number[]
}

export type RelatedInformation = {
  resource: Uri
  message: string
  startLineNumber: number
  startColumn: number
  endLineNumber: number
  endColumn: number
}

export type LanguageExtensionPoint = {
  id: string
  aliases?: string[]
  extensions?: string[]
  filenames?: string[]
  filenamePatterns?: string[]
  firstLine?: string
  mimetypes?: string[]
}

export type MonarchLanguage = {
  tokenizer: { [state: string]: MonarchLanguageRule[] }
  ignoreCase?: boolean
  unicode?: boolean
  defaultToken?: string
  brackets?: { open: string; close: string; token: string }[]
  start?: string
  tokenPostfix?: string
  includeLF?: boolean
  /** Monarch grammars can define their own attributes, such as keyword lists for `@keywords` */
  [attribute: string]: unknown
}

export type MonarchLanguageRule =
  | [string | RegExp, MonarchLanguageAction]
  | [string | RegExp, MonarchLanguageAction, string]
  | { regex?: string | RegExp; action?: MonarchLanguageAction; include?: string }

export type MonarchLanguageAction = string | ExpandedMonarchLanguageAction | (string | ExpandedMonarchLanguageAction)[]

export type ExpandedMonarchLanguageAction = {
  group?: MonarchLanguageAction[]
  cases?: { [guard: string]: MonarchLanguageAction }
  token?: string
  next?: string
  switchTo?: string
  goBack?: number
  bracket?: string
  nextEmbedded?: string
  log?: string
}

export type CharacterPair = [string, string]

export type LanguageConfiguration = {
  comments?: { lineComment?: string | null; blockComment?: CharacterPair | null }
  brackets?: CharacterPair[]
  wordPattern?: RegExp
  indentationRules?: {
    decreaseIndentPattern: RegExp
    increaseIndentPattern: RegExp
    indentNextLinePattern?: RegExp | null
    unIndentedLinePattern?: RegExp | null
  }
  autoClosingPairs?: { open: string; close: string; notIn?: string[] }[]
  surroundingPairs?: { open: string; close: string }[]
  colorizedBracketPairs?: CharacterPair[]
  autoCloseBefore?: string
  folding?: { offSide?: boolean; markers?: { start: RegExp; end: RegExp } }
}

export type CompletionItemProvider = {
  triggerCharacters?: string[]
  provideCompletionItems(
    model: TextModel,
    position: Position,
    context: CompletionContext,
    token: CancellationToken,
  ): ProviderResult<CompletionList>
}

export type CompletionContext = {
  /** A `CompletionTriggerKind` */
  triggerKind: number
  triggerCharacter?: string
}

export type CompletionList = { suggestions: CompletionItem[]; incomplete?: boolean }

export type CompletionItem = {
  label: string | { label: string; detail?: string; description?: string }
  /** A `CompletionItemKind` */
  kind: number
  /** `CompletionItemTag`s */
  tags?: readonly number[]
  detail?: string
  documentation?: string | MarkdownString
  sortText?: string
  filterText?: string
  preselect?: boolean
  insertText: string
  /** A `CompletionItemInsertTextRule` */
  insertTextRules?: number
  range: Range | { insert: Range; replace: Range }
  commitCharacters?: string[]
  additionalTextEdits?: { range: Range; text: string | null; forceMoveMarkers?: boolean }[]
  command?: Command
}

export type HoverProvider = {
  provideHover(model: TextModel, position: Position, token: CancellationToken): ProviderResult<Hover>
}

export type Hover = { contents: MarkdownString[]; range?: Range }

export type CodeActionProvider = {
  provideCodeActions(model: TextModel, range: Range, context: CodeActionContext, token: CancellationToken): ProviderResult<CodeActionList>
}

export type CodeActionContext = {
  readonly markers: MarkerData[]
  readonly only?: string
  readonly trigger: number
}

/** Monaco requires `dispose`, which Workshop supplies itself: the game's is never called */
export type CodeActionList = { readonly actions: readonly CodeAction[]; dispose(): void }

export type CodeAction = {
  title: string
  command?: Command
  edit?: WorkspaceEdit
  diagnostics?: MarkerData[]
  kind?: string
  isPreferred?: boolean
  disabled?: string
}

export type CodeActionProviderMetadata = {
  readonly providedCodeActionKinds?: readonly string[]
  readonly documentation?: readonly { readonly kind: string; readonly command: Command }[]
}

export type WorkspaceEdit = { edits: WorkspaceTextEdit[] }

export type WorkspaceTextEdit = {
  resource: Uri
  textEdit: TextEdit & { insertAsSnippet?: boolean }
  versionId: number | undefined
}

export type TextEdit = { range: Range; text: string }

export type Location = { uri: Uri; range: Range }

export type LocationLink = { originSelectionRange?: Range; uri: Uri; range: Range; targetSelectionRange?: Range }

export type DefinitionProvider = {
  provideDefinition(model: TextModel, position: Position, token: CancellationToken): ProviderResult<Location | Location[] | LocationLink[]>
}

export type ReferenceProvider = {
  provideReferences(
    model: TextModel,
    position: Position,
    context: { includeDeclaration: boolean },
    token: CancellationToken,
  ): ProviderResult<Location[]>
}

export type RenameProvider = {
  provideRenameEdits(
    model: TextModel,
    position: Position,
    newName: string,
    token: CancellationToken,
  ): ProviderResult<WorkspaceEdit & Rejection>
  resolveRenameLocation?(model: TextModel, position: Position, token: CancellationToken): ProviderResult<RenameLocation & Rejection>
}

export type RenameLocation = { range: Range; text: string }

export type Rejection = { rejectReason?: string }

export type DocumentHighlightProvider = {
  provideDocumentHighlights(model: TextModel, position: Position, token: CancellationToken): ProviderResult<DocumentHighlight[]>
}

export type DocumentHighlight = {
  range: Range
  /** A `DocumentHighlightKind` */
  kind?: number
}

export type DocumentSymbolProvider = {
  displayName?: string
  provideDocumentSymbols(model: TextModel, token: CancellationToken): ProviderResult<DocumentSymbol[]>
}

export type DocumentSymbol = {
  name: string
  detail: string
  /** A `SymbolKind` */
  kind: number
  /** `SymbolTag`s */
  tags: readonly number[]
  containerName?: string
  range: Range
  selectionRange: Range
  children?: DocumentSymbol[]
}

export type FoldingRangeProvider = {
  provideFoldingRanges(model: TextModel, context: Record<string, never>, token: CancellationToken): ProviderResult<FoldingRange[]>
}

export type FoldingRange = {
  start: number
  end: number
  /** Monaco's kinds are "comment", "imports" and "region" */
  kind?: { value: string }
}

export type InlayHintsProvider = {
  displayName?: string
  provideInlayHints(model: TextModel, range: Range, token: CancellationToken): ProviderResult<InlayHintList>
}

/** Monaco requires `dispose`, which Workshop supplies itself: the game's is never called */
export type InlayHintList = { hints: InlayHint[]; dispose(): void }

export type InlayHint = {
  label: string | InlayHintLabelPart[]
  tooltip?: string | MarkdownString
  textEdits?: TextEdit[]
  position: Position
  /** An `InlayHintKind` */
  kind?: number
  paddingLeft?: boolean
  paddingRight?: boolean
}

export type InlayHintLabelPart = { label: string; tooltip?: string | MarkdownString; command?: Command; location?: Location }

export type CodeLensProvider = {
  provideCodeLenses(model: TextModel, token: CancellationToken): ProviderResult<CodeLensList>
}

/** Monaco requires `dispose`, which Workshop supplies itself: the game's is never called */
export type CodeLensList = { lenses: CodeLens[]; dispose(): void }

export type CodeLens = { range: Range; id?: string; command?: Command }
