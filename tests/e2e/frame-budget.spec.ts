import { expect, test, type Page } from "@playwright/test";
import { busyTown } from "./busy-town.ts";
import { stubStream } from "./stream.ts";

// The frame budget: the work each drawn frame of a busy town asks of the GPU at a pixel ratio of 2, counted rather than
// timed, so it passes or fails the same way on any machine (docs/specs/town-speed.md, "The frame budget"). It counts from
// outside the page, by wrapping the GL context: which framebuffer each draw call lands in, and how large and how
// multisampled that framebuffer is.

/** Full-window passes a frame may draw, each weighted by its samples per pixel: the scene, two blur passes and the output. */
const MAX_WEIGHTED_PASSES = 5;
/** Draw calls a frame may make: the busy town's 209 (measured by the frame-time benchmark) plus 30 for new parts. */
const MAX_DRAW_CALLS = 209 + 30;

type Frame = { passes: number; bigMultisampled: number; draws: number };

/**
 * Wraps the GL context so `window.__budget` holds one entry per drawn frame: its full-window passes weighted by samples, its
 * multisampled targets larger than a quarter of the canvas, and its draw calls. A pass is a run of draw calls into one
 * framebuffer; it is full-window when that framebuffer's colour has the canvas's drawing-buffer size, or is the canvas (the
 * shadow map, a fixed square, is not).
 * The canvas counts as one sample: its own antialiasing is the browser's, which the spec keeps (the classroom uses it).
 */
async function countBudget(page: Page) {
  await page.addInitScript(() => {
    const frames: { passes: number; bigMultisampled: number; draws: number }[] = [];
    (window as unknown as { __budget: typeof frames }).__budget = frames;
    const P = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const wrap = (name: string, before: (gl: WebGL2RenderingContext, a: unknown[]) => void) => {
      const real = P[name];
      P[name] = function (this: WebGL2RenderingContext, ...a: unknown[]) {
        before(this, a);
        return real.apply(this, a);
      };
    };

    type Size = { w: number; h: number; samples: number };
    const storage = new Map<object, Size>();
    const sizeOf = new Map<object | null, Size>();
    let boundRenderbuffer: object | null = null;
    let unit = 0;
    const boundTexture = new Map<number, object | null>();
    let drawTarget: object | null = null;
    let readTarget: object | null = null;

    wrap("bindRenderbuffer", (_gl, [, rb]) => (boundRenderbuffer = rb as object | null));
    wrap("renderbufferStorage", (_gl, [, , w, h]) => {
      if (boundRenderbuffer) storage.set(boundRenderbuffer, { w: w as number, h: h as number, samples: 1 });
    });
    wrap("renderbufferStorageMultisample", (_gl, [, samples, , w, h]) => {
      if (boundRenderbuffer) storage.set(boundRenderbuffer, { w: w as number, h: h as number, samples: Math.max(1, samples as number) });
    });
    wrap("activeTexture", (gl, [u]) => (unit = (u as number) - gl.TEXTURE0));
    wrap("bindTexture", (gl, [target, tex]) => {
      if (target === gl.TEXTURE_2D) boundTexture.set(unit, tex as object | null);
    });
    wrap("texStorage2D", (gl, [target, , , w, h]) => {
      const tex = boundTexture.get(unit);
      if (target === gl.TEXTURE_2D && tex) storage.set(tex, { w: w as number, h: h as number, samples: 1 });
    });
    wrap("texImage2D", (gl, a) => {
      const tex = boundTexture.get(unit);
      // Only the form that gives a width and a height; an image's size is its own and is never a framebuffer's here.
      if (a[0] === gl.TEXTURE_2D && tex && a.length >= 9 && typeof a[3] === "number") storage.set(tex, { w: a[3], h: a[4] as number, samples: 1 });
    });
    wrap("bindFramebuffer", (gl, [target, fb]) => {
      if (target === gl.FRAMEBUFFER || target === gl.DRAW_FRAMEBUFFER) drawTarget = fb as object | null;
      if (target === gl.FRAMEBUFFER || target === gl.READ_FRAMEBUFFER) readTarget = fb as object | null;
    });
    // A framebuffer's size is its colour attachment's.
    const attach = (gl: WebGL2RenderingContext, target: unknown, attachment: unknown, thing: unknown) => {
      const fb = target === gl.READ_FRAMEBUFFER ? readTarget : drawTarget;
      const size = thing ? storage.get(thing as object) : undefined;
      if (fb && size && attachment === gl.COLOR_ATTACHMENT0) sizeOf.set(fb, size);
    };
    wrap("framebufferRenderbuffer", (gl, [target, attachment, , rb]) => attach(gl, target, attachment, rb));
    wrap("framebufferTexture2D", (gl, [target, attachment, , tex]) => attach(gl, target, attachment, tex));

    let frame: { passes: number; bigMultisampled: number; draws: number; last: object | null | undefined; seen: Set<object> } | null = null;
    let inFrame = false;
    const fresh = () => ({ passes: 0, bigMultisampled: 0, draws: 0, last: undefined, seen: new Set<object>() });
    const close = () => {
      if (frame && frame.draws) frames.push({ passes: frame.passes, bigMultisampled: frame.bigMultisampled, draws: frame.draws });
      frame = null;
    };
    const draw = (gl: WebGL2RenderingContext) => {
      if (!frame) {
        frame = fresh();
        // A draw outside a requestAnimationFrame callback (a resize's) is its own frame, ended with the tick.
        if (!inFrame) queueMicrotask(close);
      }
      frame.draws++;
      if (frame.last === drawTarget) return;
      frame.last = drawTarget;
      const canvas = { w: gl.drawingBufferWidth, h: gl.drawingBufferHeight };
      const size = drawTarget ? sizeOf.get(drawTarget) : { ...canvas, samples: 1 };
      if (!size) return;
      if (size.w === canvas.w && size.h === canvas.h) frame.passes += size.samples;
      if (drawTarget && size.samples > 1 && size.w * size.h > (canvas.w * canvas.h) / 4 && !frame.seen.has(drawTarget)) {
        frame.seen.add(drawTarget);
        frame.bigMultisampled++;
      }
    };
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) wrap(name, (gl) => draw(gl));

    const rAF = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      rAF((t) => {
        inFrame = true;
        frame = null;
        try {
          cb(t);
        } finally {
          inFrame = false;
          close();
        }
      });
  });
}

const counted = (page: Page) => page.evaluate(() => (window as unknown as { __budget: Frame[] }).__budget.length);

/** Moves the pointer back and forth over the town for `ms`, which holds the frame pace at 60 and brings hover plates. */
async function moveOver(page: Page, ms: number) {
  const end = Date.now() + ms;
  let x = 300;
  while (Date.now() < end) {
    x = x > 1100 ? 300 : x + 9;
    await page.mouse.move(x, 450);
    await page.waitForTimeout(16);
  }
}

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

test("each_frame_of_a_busy_town_at_pixel_ratio_2_stays_within_the_frame_budget", async ({ page }) => {
  // Catches a post chain that asks the GPU for much more each frame on a Retina screen: a multisampled target, an extra
  // full-window pass, or many more draw calls.
  test.setTimeout(30_000);
  await countBudget(page);
  await stubStream(page, busyTown());
  await page.goto("/");
  await expect.poll(() => counted(page)).toBeGreaterThan(3);

  // A few seconds calm, then a few with the pointer moving over the town.
  await page.waitForTimeout(3_000);
  await moveOver(page, 3_000);

  const frames = await page.evaluate(() => (window as unknown as { __budget: Frame[] }).__budget);
  expect(frames.length, "frames counted").toBeGreaterThan(60);
  const most = (key: keyof Frame) => Math.max(...frames.map((f) => f[key]));
  const over = [
    { budget: `full-window passes weighted by samples, at most ${MAX_WEIGHTED_PASSES}`, counted: most("passes"), ok: most("passes") <= MAX_WEIGHTED_PASSES },
    { budget: "multisampled targets larger than a quarter of the canvas, none", counted: most("bigMultisampled"), ok: most("bigMultisampled") === 0 },
    { budget: `draw calls, at most ${MAX_DRAW_CALLS}`, counted: most("draws"), ok: most("draws") <= MAX_DRAW_CALLS },
  ].filter((b) => !b.ok);
  expect(over.map((b) => `${b.budget}: counted ${b.counted}`), "frame budgets gone over").toEqual([]);
});
