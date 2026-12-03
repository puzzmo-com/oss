import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    // A developer can cap the test workers with VITEST_MAX_WORKERS (a count, or a percentage of cores); unset is Vitest's default
    maxWorkers: process.env.VITEST_MAX_WORKERS,
    environment: "node",
    // Quiet output: console only shown for failing tests, no redrawn task summary
    silent: "passed-only",
    reporters: [["default", { summary: false }]],
  },
})
