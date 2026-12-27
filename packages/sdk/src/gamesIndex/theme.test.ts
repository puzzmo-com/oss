import { describe, expect, it } from "vitest"

import { workshopColors, workshopThemeCSS, workshopThemes } from "./theme"

// What Workshop's design system lists for these colours under Outlook Hayesy and Malachite, worked out by
// dovetail's processTheme. If these drift, the index no longer matches Workshop.
const expected = {
  light: {
    bg: "#fef5e8",
    bgInset: "#f6ecdd",
    bgRaised: "#ffffff",
    bgMuted: "#fae8d3",
    text: "#000000",
    textSecondary: "#262523",
    textMuted: "#7f7b74",
    textFaint: "#b2aca2",
    borderSoft: "#eae1d5",
    border: "#d8d0c5",
    borderStrong: "#bfb8ae",
    shadowInk: "#9e8466",
    link: "#b99368",
  },
  dark: {
    bg: "#232930",
    bgInset: "#1f242b",
    bgRaised: "#2d3642",
    bgMuted: "#2d3642",
    text: "#f4f4f5",
    textSecondary: "#d5d6d7",
    textMuted: "#8c8f93",
    textFaint: "#62666b",
    borderSoft: "#343940",
    border: "#42474e",
    borderStrong: "#575c61",
    shadowInk: "#1a1f25",
    link: "#34d399",
  },
}

describe("the games index's colours", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`gives Workshop's ${scheme} colours`, () => {
      const colors = workshopColors(workshopThemes[scheme])
      for (const [name, value] of Object.entries(expected[scheme])) {
        expect(colors[name]?.toLowerCase(), name).toBe(value)
      }
    })
  }

  it("only uses the dark theme when the OS asks for dark", () => {
    const [light, dark] = workshopThemeCSS().split("@media (prefers-color-scheme: dark)")
    expect(light).toMatch(/color-scheme: light;.*--bg: #FEF5E8;/)
    expect(dark).toMatch(/color-scheme: dark;.*--bg: #232930;/)
  })
})
