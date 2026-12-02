import { expect, test } from "@playwright/test";
import { HOURS, moveOver, openBusyTown } from "./busy-town.ts";
import { framesFrom, untilDrawn } from "./frames.ts";

// The frame budget: the work each drawn frame of a busy town asks of the GPU at a pixel ratio of 2, counted rather than
// timed, so it passes or fails the same way on any machine (docs/specs/town-speed.md, "The frame budget"). `watchFrames`
// counts it from outside the page, by wrapping the GL context: which framebuffer each draw call lands in, and how large and
// how multisampled that framebuffer is.

/** Full-window passes a frame may draw, each weighted by its samples per pixel: the scene, two blur passes and the output. */
const MAX_WEIGHTED_PASSES = 5;
/**
 * Draw calls a frame may make: the busy town's 212 at night, its most (the stars and the lamps' glow add theirs to the
 * day's 207), plus 30 for new parts.
 */
const MAX_DRAW_CALLS = 212 + 30;

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

for (const [when, hour] of Object.entries(HOURS)) {
  test(`each_frame_of_a_busy_town_at_pixel_ratio_2_stays_within_the_frame_budget_by_${when}`, async ({ page }) => {
    // Catches a post chain that asks the GPU for much more each frame on a Retina screen: a multisampled target, an extra
    // full-window pass, many more draw calls, or a target sized by a call the count can't see.
    test.setTimeout(30_000);
    await openBusyTown(page, hour);
    await untilDrawn(page);

    // A few seconds calm, then a few with the pointer moving over the town.
    await page.waitForTimeout(3_000);
    await moveOver(page, 3_000);

    const frames = await framesFrom(page, 0);
    expect(frames.length, "frames counted").toBeGreaterThan(60);
    const untracked = [...new Set(frames.flatMap((f) => f.untracked))];
    expect(untracked, "draws into a colour target of a size the count can't see: wrap the call that sizes it").toEqual([]);
    const most = (key: "passes" | "bigMultisampled" | "draws") => Math.max(...frames.map((f) => f[key]));
    const over = [
      { budget: `full-window passes weighted by samples, at most ${MAX_WEIGHTED_PASSES}`, counted: most("passes"), ok: most("passes") <= MAX_WEIGHTED_PASSES },
      { budget: "multisampled targets larger than a quarter of the canvas, none", counted: most("bigMultisampled"), ok: most("bigMultisampled") === 0 },
      { budget: `draw calls, at most ${MAX_DRAW_CALLS}`, counted: most("draws"), ok: most("draws") <= MAX_DRAW_CALLS },
    ].filter((b) => !b.ok);
    expect(over.map((b) => `${b.budget}: counted ${b.counted}`), "frame budgets gone over").toEqual([]);
  });
}
