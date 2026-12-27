import { defineConfig } from "vite"
import { readFileSync } from "fs"
import { resolve } from "path"

const { version } = JSON.parse(readFileSync(resolve(import.meta.dirname, "package.json"), "utf-8"))

export default defineConfig({
  // For the games index's footer (src/gamesIndex/vitePlugin.ts)
  define: { __PUZZMO_SDK_VERSION__: JSON.stringify(version) },
  build: {
    lib: {
      entry: {
        index: resolve(import.meta.dirname, "src/index.ts"),
        contracts: resolve(import.meta.dirname, "src/contracts.ts"),
        bundles: resolve(import.meta.dirname, "src/bundles.ts"),
        "inputs/index": resolve(import.meta.dirname, "src/inputs/index.ts"),
        "simulator/index": resolve(import.meta.dirname, "src/simulator/index.ts"),
        "simulator/standalone": resolve(import.meta.dirname, "src/simulator/standalone.ts"),
        fonts: resolve(import.meta.dirname, "src/fonts.ts"),
        svgJSX: resolve(import.meta.dirname, "src/svgJSX.ts"),
        "pico8/index": resolve(import.meta.dirname, "src/pico8/index.ts"),
        vite: resolve(import.meta.dirname, "src/vite.ts"),
        tableBoard: resolve(import.meta.dirname, "src/tableBoard.ts"),
      },
      formats: ["es", "cjs"],
      fileName: (format, entryName) => {
        const ext = format === "es" ? "js" : "cjs"
        return `${entryName}.${ext}`
      },
    },
    rolldownOptions: {
      external: ["vite", "lz-string", "path", "fs", "child_process"],
      output: {
        globals: {},
      },
    },
    sourcemap: true,
    target: "es2015",
  },
})
