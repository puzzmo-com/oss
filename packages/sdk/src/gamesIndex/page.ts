import { fontFiles } from "../fontFiles.gen"
import { tileTeams, type IndexGame, type ModeLink } from "./games"
import { workshopThemeCSS, workshopThemes } from "./theme"

export type IndexPageOptions = {
  title: string
  /** The Workshop team whose pages the footer links to, by the slug in its Workshop address */
  workshopTeam?: string
  /** The version of the SDK this server runs, for the footer, or null when it runs from the SDK's source */
  sdkVersion: string | null
}

const workshop = "https://workshop.puzzmo.com/dashboard"
const sdkDocs = "https://sdk.puzzmo.com"

/** The SDK's public docs, by their addresses on sdk.puzzmo.com */
const docLinks: [string, string][] = [
  ["Docs", sdkDocs],
  ["Puzzle data & fixtures", `${sdkDocs}/docs/building/puzzle-data`],
  ["App bundle & thumbnails", `${sdkDocs}/docs/building/app-bundle`],
  ["Vite plugins", `${sdkDocs}/docs/sdk-reference/vite`],
  ["SDK reference", `${sdkDocs}/docs/sdk-reference/sdk`],
  ["CLI & MCP", `${sdkDocs}/docs/managing/cli-mcp`],
  ["Changelog", `${sdkDocs}/docs/changelog/latest`],
]

/** Workshop's pages for the team, or its dashboard, which opens on your last team, when the team isn't known */
export function workshopLinks(team: string | undefined): [string, string][] {
  if (!team) return [["Dashboard", workshop]]
  const base = `${workshop}/${encodeURIComponent(team)}`
  return [
    ["Dashboard", base],
    ["Games", `${base}/games`],
    ["Puzzles", `${base}/puzzles`],
    ["Achievements", `${base}/achievements`],
    ["Settings", `${base}/settings`],
  ]
}

/** Marks the index page, so puzzmoSimulator leaves it out when it adds the simulator to the server's pages */
const marker = '<meta name="puzzmo-games-index" />'

export const isGamesIndexPage = (html: string) => html.includes(marker)

export function escapeHTML(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/** Up to two letters standing in for a missing thumbnail, as Workshop's placeholder game icons do */
function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)
  return letters.toUpperCase()
}

function gameTile(game: IndexGame, team: string | undefined): string {
  const thumb = game.appBundle
    ? ` data-game="${escapeHTML(game.name)}" data-bundle="${escapeHTML(game.appBundle)}"${game.fixture ? ` data-fixture="${escapeHTML(game.fixture)}"` : ""}`
    : " data-empty"
  return `
      <div class="tile">
        <a class="tile-link" href="${escapeHTML(game.page)}">
          <div class="tile-thumb"${thumb}>
            <img alt="" />
            <div class="tile-empty">
              <span class="tile-initials" aria-hidden="true">${escapeHTML(initials(game.name))}</span>
              <span>No thumbnail</span>
            </div>
          </div>
          <h2 class="tile-name">${escapeHTML(game.name)}</h2>
          ${game.oneliner ? `<p class="tile-oneliner">${escapeHTML(game.oneliner)}</p>` : ""}
        </a>
        ${modeRow(game)}
        <div class="tile-foot">
          <span class="tile-folder">${escapeHTML(game.folder)}</span>
          <span class="tile-tags">
            ${game.hasPuzzmoJSON ? "" : `<span>No puzzmo.json</span>`}
            ${team ? `<span class="tile-tag" title="The Workshop team that owns it">${escapeHTML(team)}</span>` : ""}
          </span>
        </div>
      </div>`
}

/** The daily, which the tile opens, then each other mode, for a game that has more than the daily */
function modeRow(game: IndexGame): string {
  if (!game.modes.length) return ""
  const daily: ModeLink = { label: "Daily", href: game.page, title: "The daily, from fixtures/puzzles/" }
  const links = [daily, ...game.modes].map(
    (link) =>
      `<a class="tile-mode" href="${escapeHTML(link.href)}" title="${escapeHTML(link.title)}"${link.external ? " data-external" : ""}>${escapeHTML(link.label)}</a>`,
  )
  return `<nav class="tile-modes" aria-label="Ways to open ${escapeHTML(game.name)}">${links.join("")}</nav>`
}

function footer(options: IndexPageOptions): string {
  const list = (links: [string, string][]) =>
    links.map(([label, href]) => `<li><a href="${escapeHTML(href)}">${escapeHTML(label)}</a></li>`).join("")
  const sdk = options.sdkVersion ? escapeHTML(options.sdkVersion) : "from source"
  return `<footer class="footer">
      <nav class="footer-links" aria-label="Workshop and the SDK">
        <section><h2>Workshop</h2><ul>${list(workshopLinks(options.workshopTeam))}</ul></section>
        <section><h2>SDK</h2><ul>${list(docLinks)}</ul></section>
      </nav>
      <p class="footer-sdk">This server runs @puzzmo/sdk ${sdk}</p>
    </footer>`
}

/**
 * Draws each tile's thumbnail in the browser, where Puzzmo draws them too: the game's app bundle and its first fixture
 * are imported from the dev server, and `renderThumbnail` runs with Workshop's theme for the OS's colour scheme, again
 * whenever that changes. Each SVG goes in an <img>, so ids in one can't clash with another's
 */
const thumbnailScript = `
    const themes = ${JSON.stringify(workshopThemes)}
    const dark = matchMedia("(prefers-color-scheme: dark)")
    // An <img> only draws an SVG which declares its namespace
    const withXMLNS = (svg) => /^\\s*<svg[^>]*\\sxmlns=/.test(svg) ? svg : svg.replace(/^\\s*<svg/, '<svg xmlns="http://www.w3.org/2000/svg"')
    const fail = (thumb, error) => {
      console.warn("[games index] No thumbnail for " + thumb.dataset.game + ":", error)
      thumb.dataset.empty = ""
    }
    for (const thumb of document.querySelectorAll(".tile-thumb[data-bundle]")) {
      const img = thumb.querySelector("img")
      let url = null
      Promise.all([
        import(/* @vite-ignore */ thumb.dataset.bundle),
        thumb.dataset.fixture ? import(/* @vite-ignore */ thumb.dataset.fixture + "?raw").then((m) => m.default) : "",
      ]).then(([bundle, puzzle]) => {
        if (typeof bundle.renderThumbnail !== "function") throw new Error("its app bundle has no renderThumbnail")
        const draw = async () => {
          const result = await bundle.renderThumbnail(puzzle, undefined, { theme: themes[dark.matches ? "dark" : "light"], viewerIsOwner: false })
          const svg = typeof result === "string" ? result : result && result.svg
          if (!svg) throw new Error("renderThumbnail gave no SVG")
          if (url) URL.revokeObjectURL(url)
          url = URL.createObjectURL(new Blob([withXMLNS(svg)], { type: "image/svg+xml" }))
          img.src = url
          delete thumb.dataset.empty
        }
        dark.addEventListener("change", () => draw().catch((error) => fail(thumb, error)))
        return draw()
      }).catch((error) => fail(thumb, error))
    }`

const fontFaces = [
  ["Zodiak", 800, fontFiles["Zodiak-Extrabold-subset"]],
  ["Poppins", 400, fontFiles["Poppins-Regular-subset"]],
  ["Poppins", 500, fontFiles["Poppins-Medium-subset"]],
  ["Poppins", 600, fontFiles["Poppins-SemiBold-subset"]],
  ["Red Hat Mono", 400, fontFiles["RedHatMono-Regular-subset"]],
] as const

/** The index page: every game as a tile, laid out like Workshop's games page and coloured by its default themes */
export function indexPage(games: IndexGame[], options: IndexPageOptions): string {
  const teams = tileTeams(games)
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${marker}
  <title>${escapeHTML(options.title)}</title>
  <style>
    ${fontFaces.map(([family, weight, url]) => `@font-face { font-family: "${family}"; src: url("${url}") format("woff2"); font-weight: ${weight}; font-display: swap; }`).join("\n    ")}

    ${workshopThemeCSS()}

    :root {
      --font-display: "Zodiak", "Canela", Georgia, serif;
      --font-body: "Poppins", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      --font-mono: "Red Hat Mono", "SF Mono", Monaco, "Cascadia Code", Consolas, monospace;
    }

    * { box-sizing: border-box; }
    html, body { margin: 0; }
    body {
      font-family: var(--font-body);
      font-size: 14px;
      background: var(--bg);
      color: var(--text);
      -webkit-font-smoothing: antialiased;
      min-height: 100vh;
    }
    :focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }

    /* Workshop's main column, with no side rail */
    main { max-width: 1200px; margin: 0 auto; padding: 28px 36px 48px; }

    /* The page's one heading, for screen readers: the grid speaks for itself on screen */
    .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

    /* Workshop's game cards straight on the page, with their lift and ink shadow on the thumbnail */
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 28px 24px; }
    .tile { display: flex; flex-direction: column; }
    .tile-link { display: block; margin-bottom: 10px; color: var(--text); text-decoration: none; border-radius: 8px; }

    .tile-thumb {
      position: relative;
      aspect-ratio: 1;
      margin-bottom: 12px;
      padding: 12px;
      background: var(--bgInset);
      border: 1px solid var(--borderSoft);
      border-radius: 8px;
      transition: transform 0.12s ease, box-shadow 0.12s ease;
    }
    .tile-link:hover .tile-thumb { transform: translate(-2px, -2px); box-shadow: 5px 5px 0 0 var(--shadowInk); }
    .tile-link:active .tile-thumb { transform: translate(1px, 1px); box-shadow: 1px 1px 0 0 var(--shadowInk); }
    @media (prefers-reduced-motion: reduce) {
      .tile-thumb { transition: none; }
      .tile-link:hover .tile-thumb, .tile-link:active .tile-thumb { transform: none; }
    }
    .tile-thumb img { display: block; width: 100%; height: 100%; object-fit: contain; }
    .tile-thumb img:not([src]) { visibility: hidden; }
    .tile-empty {
      display: none;
      position: absolute;
      inset: 0;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 6px;
      color: var(--textMuted);
      font-size: 13px;
    }
    .tile-thumb[data-empty] img { display: none; }
    .tile-thumb[data-empty] .tile-empty { display: flex; }
    .tile-initials { font-family: var(--font-display); font-weight: 800; font-size: 40px; line-height: 1; color: var(--textFaint); }

    .tile-name { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: 1rem; line-height: 1.2; }
    .tile-oneliner { margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: var(--textSecondary); }

    /* The daily and the game's other modes, as small pills between the name and the rule */
    .tile-modes { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
    .tile-mode {
      padding: 3px 9px;
      border: 1px solid var(--border);
      border-radius: 9999px;
      color: var(--textSecondary);
      font-size: 12px;
      line-height: 1.4;
      text-decoration: none;
    }
    .tile-mode:hover { background: var(--bgMuted); color: var(--text); }
    .tile-mode[data-external]::after { content: " ↗"; }

    .tile-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: auto;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      font-size: 12px;
      color: var(--textMuted);
    }
    .tile-folder { font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.02em; overflow-wrap: anywhere; }
    .tile-tags { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .tile-tag {
      padding: 2px 7px;
      border-radius: 9999px;
      background: var(--bgMuted);
      color: var(--textSecondary);
      font-family: var(--font-mono);
      font-size: 10px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    /* Workshop's pages and the SDK's docs, under a rule, with the tiles' tag type for headings */
    .footer { margin-top: 48px; padding-top: 20px; border-top: 1px solid var(--border); font-size: 13px; color: var(--textMuted); }
    .footer-links { display: flex; flex-wrap: wrap; gap: 24px 64px; }
    .footer h2 {
      margin: 0 0 10px;
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 400;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--textMuted);
    }
    .footer ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
    .footer a { color: var(--textSecondary); text-decoration: none; }
    .footer a:hover { color: var(--text); text-decoration: underline; }
    .footer-sdk { margin: 24px 0 0; font-size: 12px; }

    @media (max-width: 768px) {
      main { padding: 20px 14px 32px; }
    }
  </style>
</head>
<body>
  <main>
    <h1 class="visually-hidden">${escapeHTML(options.title)}</h1>
    <div class="grid">${games.map((game) => gameTile(game, teams.get(game.folder))).join("")}
    </div>
    ${footer(options)}
  </main>
  <script type="module">${thumbnailScript}
  </script>
</body>
</html>`
}
