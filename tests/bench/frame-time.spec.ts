import { expect, test, type Page } from "@playwright/test";
import { busyTown } from "../e2e/busy-town.ts";
import { stubStream } from "../e2e/stream.ts";

// The frame-time benchmark: how long the GPU takes to draw a busy town, and how many frames a second the town reaches, at
// pixel ratios of 1 and 2. Run by `npm run bench:frames` on a quiet Mac, never by `npm test` or CI. It measures from outside
// the page: it wraps requestAnimationFrame and the GL context's draw calls, and after each drawn frame waits for the GPU to
// finish (reads one pixel back) and times that wait.

/** What a pixel ratio's numbers must reach (docs/specs/town-speed.md, "Frame targets"), in ms of GPU time per frame. */
const TARGETS = {
  1: { median: 12, p95: 16.7 },
  2: { median: 16.7, p95: 25 },
} as const;
/** The frame pace's rates (30 calm, 60 moving) are reached when the town draws at least this share of them. */
const REACHED = 0.9;
const CALM_FPS = 30 * REACHED;
const MOVING_FPS = 60 * REACHED;
/** The drawn frames timed for the GPU numbers. */
const TIMED_FRAMES = 300;

/** Wraps requestAnimationFrame and the draw calls; `window.__bench` holds what a drawn frame cost. */
async function watchGpu(page: Page) {
  await page.addInitScript(() => {
    const b = ((window as unknown as { __bench: unknown }).__bench = { draws: 0, timing: false, frames: [] as { draws: number; gpu: number }[], drawn: 0 });
    let inFrame = 0;
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"] as const) {
      const real = WebGL2RenderingContext.prototype[name] as (...a: unknown[]) => void;
      (WebGL2RenderingContext.prototype as unknown as Record<string, unknown>)[name] = function (this: WebGL2RenderingContext, ...a: unknown[]) {
        b.draws++;
        inFrame++;
        return real.apply(this, a);
      };
    }
    const rAF = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      rAF((t) => {
        inFrame = 0;
        cb(t);
        if (!inFrame) return;
        b.drawn++;
        if (!b.timing) return;
        // The page's own context: asking a canvas for the type it already has gives that one back.
        const ctx = document.querySelector("canvas")?.getContext("webgl2");
        if (!ctx) return;
        const draws = inFrame;
        const start = performance.now();
        ctx.finish();
        ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, new Uint8Array(4));
        b.frames.push({ draws, gpu: performance.now() - start });
      });
  });
}

type Bench = { draws: number; timing: boolean; frames: { draws: number; gpu: number }[]; drawn: number };

/** Moves the pointer back and forth over the town for `ms`, or until `done` says so, which holds the frame pace at 60. */
async function moveOver(page: Page, ms: number, done: () => Promise<boolean> = async () => false) {
  const end = Date.now() + ms;
  let x = 300;
  while (Date.now() < end && !(await done())) {
    x = x > 1100 ? 300 : x + 7;
    await page.mouse.move(x, 450);
    await page.waitForTimeout(16);
  }
}

/** The frames a second the town drew over `ms`, the pointer still or moving. */
async function fps(page: Page, ms: number, moving: boolean) {
  const read = () => page.evaluate(() => (window as unknown as { __bench: Bench }).__bench.drawn);
  const before = await read();
  const start = Date.now();
  if (moving) await moveOver(page, ms);
  else await page.waitForTimeout(ms);
  return ((await read()) - before) / ((Date.now() - start) / 1000);
}

/** The value `p` (0 to 1) of the way up the sorted `values`. */
const quantile = (values: number[], p: number) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];

for (const ratio of [1, 2] as const) {
  test.describe(`pixel_ratio_${ratio}`, () => {
    test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: ratio });

    test("the_busy_town_draws_within_its_frame_targets", async ({ page }) => {
      test.setTimeout(240_000);
      await watchGpu(page);
      await stubStream(page, busyTown());
      await page.goto("/");
      await page.waitForFunction(() => (window as unknown as { __bench: Bench }).__bench.draws > 0, null, { timeout: 30_000 });
      // The camera eases onto the town and the first frames compile what they need.
      await page.waitForTimeout(5_000);

      const calm = await fps(page, 8_000, false);
      const moving = await fps(page, 5_000, true);

      await page.evaluate(() => {
        const b = (window as unknown as { __bench: Bench }).__bench;
        b.frames = [];
        b.timing = true;
      });
      await moveOver(page, 120_000, async () => (await page.evaluate(() => (window as unknown as { __bench: Bench }).__bench.frames.length)) >= TIMED_FRAMES);
      const frames = await page.evaluate(() => (window as unknown as { __bench: Bench }).__bench.frames);
      expect(frames.length, "frames timed").toBeGreaterThanOrEqual(TIMED_FRAMES);

      const gpu = frames.map((f) => f.gpu);
      const draws = frames.map((f) => f.draws);
      const target = TARGETS[ratio];
      const median = quantile(gpu, 0.5);
      const p95 = quantile(gpu, 0.95);
      const verdict = (ok: boolean) => (ok ? "met" : "MISSED");
      const rows = [
        { what: "GPU frame time, median (ms)", value: median, goal: `<= ${target.median}`, ok: median <= target.median },
        { what: "GPU frame time, p95 (ms)", value: p95, goal: `<= ${target.p95}`, ok: p95 <= target.p95 },
        { what: "frames a second, calm", value: calm, goal: `>= ${CALM_FPS}`, ok: calm >= CALM_FPS },
        { what: "frames a second, pointer moving", value: moving, goal: `>= ${MOVING_FPS}`, ok: moving >= MOVING_FPS },
      ];
      const lines = rows.map((r) => `  ${r.what.padEnd(34)} ${r.value.toFixed(1).padStart(6)}   target ${r.goal.padEnd(8)} ${verdict(r.ok)}`);
      lines.push(`  ${"draw calls a frame, median".padEnd(34)} ${String(quantile(draws, 0.5)).padStart(6)}   max ${Math.max(...draws)}`);
      console.log(`\npixel ratio ${ratio} (${frames.length} frames timed)\n${lines.join("\n")}`);
      // A missed target fails the test and says which.
      expect(rows.filter((r) => !r.ok).map((r) => `${r.what} ${r.value.toFixed(1)}, target ${r.goal}`), "targets missed").toEqual([]);
    });
  });
}
