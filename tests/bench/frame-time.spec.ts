import { expect, test, type Page } from "@playwright/test";
import { HOURS, moveOver, openBusyTown } from "../e2e/busy-town.ts";
import { frameCount, framesFrom, timeGpu, untilDrawn } from "../e2e/frames.ts";

// The frame-time benchmark: how long the GPU takes to draw a busy town, and how many frames a second the town reaches, at
// pixel ratios of 1 and 2, by day and by night. Run by `npm run bench:frames` on a quiet Mac, never by `npm test` or CI. It
// measures from outside the page (`watchFrames`): it wraps the GL context's draw calls, and after each drawn frame waits for
// the GPU to finish (reads one pixel back) and times that wait.

/** What a pixel ratio's numbers must reach (docs/specs/town-speed.md, "Frame targets"), in ms of GPU time per frame. */
const TARGETS = {
  1: { median: 12, p95: 16.7 },
  2: { median: 16.7, p95: 25 },
} as const;
/**
 * The frame pace's rates (30 calm, 60 moving) are reached when the town draws at least this share of them: a rate counted
 * over a few seconds of ticks lands just under the pace's own.
 */
const REACHED = 0.95;
const CALM_FPS = 30 * REACHED;
const MOVING_FPS = 60 * REACHED;
/** The drawn frames timed for the GPU numbers. */
const TIMED_FRAMES = 300;

/** The frames a second the town drew over `ms`, the pointer still or moving. */
async function fps(page: Page, ms: number, moving: boolean) {
  const before = await frameCount(page);
  const start = Date.now();
  if (moving) await moveOver(page, ms);
  else await page.waitForTimeout(ms);
  return ((await frameCount(page)) - before) / ((Date.now() - start) / 1000);
}

/** The value `p` (0 to 1) of the way up the sorted `values`. */
const quantile = (values: number[], p: number) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];

for (const ratio of [1, 2] as const) {
  test.describe(`pixel_ratio_${ratio}`, () => {
    test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: ratio });

    for (const [when, hour] of Object.entries(HOURS)) {
      test(`the_busy_town_draws_within_its_frame_targets_by_${when}`, async ({ page }) => {
        await openBusyTown(page, hour);
        await untilDrawn(page);
        // The camera eases onto the town and the first frames compile what they need.
        await page.waitForTimeout(5_000);
  
        const calm = await fps(page, 8_000, false);
        const moving = await fps(page, 5_000, true);
  
        const from = await frameCount(page);
        await timeGpu(page);
        await moveOver(page, 120_000, async () => (await frameCount(page)) - from > TIMED_FRAMES);
        // The first frame may have begun before timing did.
        const frames = (await framesFrom(page, from + 1)).filter((f) => f.gpu !== undefined);
        expect(frames.length, "frames timed").toBeGreaterThanOrEqual(TIMED_FRAMES);
  
        const gpu = frames.map((f) => f.gpu!);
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
        console.log(`\npixel ratio ${ratio}, ${when} (${frames.length} frames timed)\n${lines.join("\n")}`);
        // A missed target fails the test and says which.
        expect(rows.filter((r) => !r.ok).map((r) => `${r.what} ${r.value.toFixed(1)}, target ${r.goal}`), "targets missed").toEqual([]);
      });
    }
  });
}
