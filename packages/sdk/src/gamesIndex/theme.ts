import type { Theme } from "../types"

export type ColorScheme = "light" | "dark"

/**
 * Workshop's default themes, which it shows when nobody has picked one (dovetail's theme/ThemeContext.tsx): Outlook
 * Hayesy when the OS is light and Malachite when it's dark. These are as packages/shared/themes.ts has them, with the
 * overrides on the base light and dark themes applied. theme.test.ts checks the colours the page gets from them
 * against Workshop's own.
 */
export const workshopThemes: Record<ColorScheme, Theme> = {
  light: {
    name: "Outlook Hayesy",
    type: "light",
    key: "#DAB98C",
    keyFG: "#000000",
    keyStrong: "#B99368",
    keyLight: "#DAB98C",
    g_key: "#DAB98C",
    subBrand: "#FFC000",
    subBrandFG: "#000000",
    player: "#5DBAFC",
    playerFG: "#000000",
    playerLight: "#9EDDFF",
    alt1: "#5EC386",
    alt2: "#5E93C3",
    alt3: "#C35E5E",
    fg: "#000000",
    error: "#FF3C3C",
    alwaysDark: "#5E390F",
    alwaysLight: "#FFF3E4",
    g_bg: "#FFFFFF",
    g_bgAlt: "#EBEBEB",
    g_bgDark: "#D6D6D6",
    g_textDark: "#1B1B28",
    g_textLight: "#FFFFFF",
    g_blank: "#000000",
    g_unsolved: "#C2C2C2",
    g_outline: "#1B1D29",
    a_bg: "#FEF5E8",
    a_bgAlt: "#ffffff",
    a_puzmo: "#FAC7CE",
    a_headerText: "#000000",
    a_table: "#FAE8D3",
    a_tableAlt: "#EED7BC",
    a_inlineTag: "#D9D9D9",
    a_anchor: "#B99368",
    a_infoBG: "#FFFFFF",
  },
  dark: {
    name: "Malachite",
    type: "dark",
    key: "#059669",
    keyFG: "#FFFFFF",
    keyStrong: "#047857",
    keyLight: "#34D399",
    g_key: "#059669",
    subBrand: "#059669",
    subBrandFG: "#FFFFFF",
    player: "#5DBAFC",
    playerFG: "#000000",
    playerLight: "#9EDDFF",
    alt1: "#34D399",
    alt2: "#F59E0B",
    alt3: "#D298FF",
    fg: "#F4F4F5",
    error: "#F87171",
    alwaysDark: "#14181E",
    alwaysLight: "#FFFFFF",
    g_bg: "#374351",
    g_bgAlt: "#333D49",
    g_bgDark: "#2C2F33",
    g_textDark: "#F2F2F2",
    g_textLight: "#20180E",
    g_blank: "#000000",
    g_unsolved: "#747474",
    g_outline: "#646464",
    a_bg: "#232930",
    a_bgAlt: "#2D3642",
    a_puzmo: "#FFC000",
    a_headerText: "#E5E8ED",
    a_table: "#2D3642",
    a_tableAlt: "#232930",
    a_inlineTag: "#3D4654",
    a_anchor: "#34D399",
    a_infoBG: "#1A1F27",
  },
}

/** Mixes two #rrggbb colours, `amount` of the way from a to b, as dovetail's theme/blendColors.ts does */
export function blendColors(colorA: string, colorB: string, amount: number): string {
  const partsA = colorA.match(/\w\w/g)
  const partsB = colorB.match(/\w\w/g)
  if (!partsA || !partsB) return colorA
  const [rA, gA, bA] = partsA.map((c) => parseInt(c, 16))
  const [rB, gB, bB] = partsB.map((c) => parseInt(c, 16))
  const mix = (a: number, b: number) =>
    Math.round(a + (b - a) * amount)
      .toString(16)
      .padStart(2, "0")
  return `#${mix(rA, rB)}${mix(gA, gB)}${mix(bA, bB)}`
}

/** The colours the page uses, by the names dovetail's tokens give them (`bg` is `colors.bg`), worked out as dovetail does */
export function workshopColors(theme: Theme): Record<string, string> {
  const light = theme.type === "light"
  return {
    bg: theme.a_bg,
    bgInset: blendColors(theme.a_bg, theme.alwaysDark, light ? 0.05 : 0.3),
    bgRaised: theme.a_bgAlt,
    bgMuted: theme.a_table,
    text: theme.fg,
    textSecondary: blendColors(theme.fg, theme.a_bg, 0.15),
    textMuted: blendColors(theme.fg, theme.a_bg, 0.5),
    textFaint: blendColors(theme.fg, theme.a_bg, 0.7),
    borderSoft: blendColors(theme.fg, theme.a_bg, 0.92),
    border: blendColors(theme.fg, theme.a_bg, 0.85),
    borderStrong: blendColors(theme.fg, theme.a_bg, 0.75),
    shadowInk: blendColors(theme.a_bg, theme.alwaysDark, 0.6),
    link: theme.a_anchor,
  }
}

function declarations(scheme: ColorScheme): string {
  const vars = Object.entries(workshopColors(workshopThemes[scheme])).map(([name, value]) => `--${name}: ${value};`)
  return [`color-scheme: ${scheme};`, ...vars].join(" ")
}

/** Defines `--bg`, `--text` and the rest of the page's colours, following the OS between light and dark */
export function workshopThemeCSS(): string {
  return `:root { ${declarations("light")} }\n@media (prefers-color-scheme: dark) { :root { ${declarations("dark")} } }`
}
