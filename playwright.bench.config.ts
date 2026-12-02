import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

// The frame-time benchmark's own config, run by `npm run bench:frames` and never by `npm test` or CI: it takes the e2e
// config's server, fake `claude` and GPU browser (and its warm-up, so the shader compile isn't timed), and looks only in
// tests/bench. One at a time, on a quiet Mac.
export default defineConfig({
  ...base,
  testDir: "tests/bench",
  reporter: "list",
  // A test times 300 frames and, at a pixel ratio of 2 on slow code, each takes 70 ms.
  timeout: 240_000,
  retries: 0,
});
