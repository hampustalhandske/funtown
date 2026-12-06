import { defineConfig } from "vitest/config";

/**
 * The status line's and the hook's tests start a script and wait for its post, which must reach the test server within
 * 800 ms of the script's start (the script's own deadline). For the status line's large input that took 300 to 580 ms among
 * the other files' workers and, on a loaded Mac, past 800; in a group of its own, about 115 ms. So they run as a second
 * group, after every other file has finished.
 */
const TIMED = ["tests/status-line*.test.ts", "tests/hook.test.ts"];

export default defineConfig({
  test: {
    globalSetup: "tests/run-temp.ts",
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/**/*.test.ts"], exclude: ["tests/e2e/**", "node_modules/**", ...TIMED], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: "timed", include: TIMED, sequence: { groupOrder: 1 } } },
    ],
  },
});
