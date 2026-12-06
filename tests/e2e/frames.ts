import type { Page } from "@playwright/test";

/** What one drawn frame asked of the GPU, as `watchFrames` records it. */
export type Frame = {
  draws: number;
  /** The things those calls drew: each instanced call's instances, one for any other call. */
  instances: number;
  /** Full-window passes, each weighted by its framebuffer's samples per pixel. */
  passes: number;
  /** Multisampled targets larger than a quarter of the canvas. */
  bigMultisampled: number;
  /** Each colour target drawn into whose size no wrapped call set, named; its passes can't be counted. */
  untracked: string[];
  /** How long the GPU took to finish the frame, in ms, while timing is on (`timeGpu`). */
  gpu?: number;
};
type Watched = { __gpu: { frames: Frame[]; timing: boolean } };

/**
 * Records every frame the page draws in `window.__gpu`, from outside the product, by wrapping the GL context: a frame is the
 * draw calls of one task (a requestAnimationFrame callback, or a resize's draw), ended in a microtask. For each it counts the
 * draw calls, the instances they drew and the passes, a pass being a run of draw calls into one framebuffer, full-window when a colour target of it has
 * the canvas's drawing-buffer size or it is the canvas (which counts as one sample: its antialiasing is the browser's). While
 * timing is on it also waits for the GPU to finish each frame (reads one pixel back) and records that wait, timed by the
 * page's `performance.now`, which must be the browser's own (Playwright's `page.clock` gives whole milliseconds).
 */
export async function watchFrames(page: Page) {
  await page.context().addInitScript(() => {
    const gpu: Watched["__gpu"] = { frames: [], timing: false };
    (window as unknown as Watched).__gpu = gpu;
    const now = performance.now.bind(performance);
    const P = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const wrap = (name: string, before: (gl: WebGL2RenderingContext, a: unknown[]) => void) => {
      const real = P[name];
      P[name] = function (this: WebGL2RenderingContext, ...a: unknown[]) {
        before(this, a);
        return real.apply(this, a);
      };
    };

    type Size = { w: number; h: number; samples: number };
    /** Each 2D texture's and renderbuffer's level-0 size, from the calls that set it. */
    const sizeOf = new Map<object, Size>();
    /** Each framebuffer's colour attachments: a texture or renderbuffer, or why its size can't be known. */
    const colours = new Map<object, Map<number, object | string>>();
    const ids = new Map<object, number>();
    const idOf = (fb: object) => ids.get(fb) ?? ids.set(fb, ids.size + 1).get(fb)!;
    let renderbuffer: object | null = null;
    let unit = 0;
    const textures = new Map<number, object | null>();
    let drawTarget: object | null = null;
    let readTarget: object | null = null;

    wrap("bindRenderbuffer", (_gl, [, rb]) => (renderbuffer = rb as object | null));
    wrap("renderbufferStorage", (_gl, [, , w, h]) => {
      if (renderbuffer) sizeOf.set(renderbuffer, { w: w as number, h: h as number, samples: 1 });
    });
    wrap("renderbufferStorageMultisample", (_gl, [, samples, , w, h]) => {
      if (renderbuffer) sizeOf.set(renderbuffer, { w: w as number, h: h as number, samples: Math.max(1, samples as number) });
    });
    wrap("activeTexture", (gl, [u]) => (unit = (u as number) - gl.TEXTURE0));
    wrap("bindTexture", (gl, [target, tex]) => {
      if (target === gl.TEXTURE_2D) textures.set(unit, tex as object | null);
    });
    const sized = (gl: WebGL2RenderingContext, target: unknown, level: unknown, w: unknown, h: unknown) => {
      const tex = textures.get(unit);
      if (target === gl.TEXTURE_2D && level === 0 && tex) sizeOf.set(tex, { w: w as number, h: h as number, samples: 1 });
    };
    wrap("texStorage2D", (gl, [target, , , w, h]) => sized(gl, target, 0, w, h));
    wrap("copyTexImage2D", (gl, [target, level, , , , w, h]) => sized(gl, target, level, w, h));
    wrap("texImage2D", (gl, a) => {
      // The forms with nine or more arguments give a width and a height; the six-argument one takes an image's own size.
      if (a.length >= 9) sized(gl, a[0], a[1], a[3], a[4]);
      else if (a[0] === gl.TEXTURE_2D && a[1] === 0) sizeOf.delete(textures.get(unit) as object);
    });
    wrap("bindFramebuffer", (gl, [target, fb]) => {
      if (target === gl.FRAMEBUFFER || target === gl.DRAW_FRAMEBUFFER) drawTarget = fb as object | null;
      if (target === gl.FRAMEBUFFER || target === gl.READ_FRAMEBUFFER) readTarget = fb as object | null;
    });
    const attach = (gl: WebGL2RenderingContext, target: unknown, attachment: unknown, part: object | string | null) => {
      const fb = target === gl.READ_FRAMEBUFFER ? readTarget : drawTarget;
      const n = (attachment as number) - gl.COLOR_ATTACHMENT0;
      if (!fb || n < 0 || n > 15) return;
      const parts = colours.get(fb) ?? colours.set(fb, new Map()).get(fb)!;
      if (part) parts.set(n, part);
      else parts.delete(n);
    };
    wrap("framebufferRenderbuffer", (gl, [target, attachment, , rb]) => attach(gl, target, attachment, rb as object | null));
    wrap("framebufferTexture2D", (gl, [target, attachment, , tex]) => attach(gl, target, attachment, tex as object | null));
    wrap("framebufferTextureLayer", (gl, [target, attachment, tex]) => attach(gl, target, attachment, tex ? "a layer of a 3D or array texture" : null));

    type Open = Omit<Frame, "untracked"> & { untracked: Set<string>; gl: WebGL2RenderingContext; last: object | null | undefined; seen: Set<object> };
    let frame: Open | null = null;
    const close = () => {
      const f = frame!;
      frame = null;
      const done: Frame = { draws: f.draws, instances: f.instances, passes: f.passes, bigMultisampled: f.bigMultisampled, untracked: [...f.untracked] };
      if (gpu.timing) {
        const start = now();
        f.gl.finish();
        f.gl.readPixels(0, 0, 1, 1, f.gl.RGBA, f.gl.UNSIGNED_BYTE, new Uint8Array(4));
        done.gpu = now() - start;
      }
      gpu.frames.push(done);
    };
    const draw = (gl: WebGL2RenderingContext, instances: number) => {
      if (!frame) {
        frame = { gl, draws: 0, instances: 0, passes: 0, bigMultisampled: 0, untracked: new Set(), last: undefined, seen: new Set() };
        queueMicrotask(close);
      }
      frame.draws++;
      frame.instances += instances;
      if (frame.last === drawTarget) return;
      frame.last = drawTarget;
      const canvas = { w: gl.drawingBufferWidth, h: gl.drawingBufferHeight };
      const sizes: Size[] = drawTarget ? [] : [{ ...canvas, samples: 1 }];
      for (const [n, part] of (drawTarget && colours.get(drawTarget)) || []) {
        const size = typeof part === "string" ? undefined : sizeOf.get(part);
        if (size) sizes.push(size);
        else frame.untracked.add(`framebuffer ${idOf(drawTarget!)} COLOR_ATTACHMENT${n}: ${typeof part === "string" ? part : "a texture or renderbuffer no wrapped call sized"}`);
      }
      const full = sizes.find((s) => s.w === canvas.w && s.h === canvas.h);
      if (full) frame.passes += full.samples;
      if (drawTarget && !frame.seen.has(drawTarget) && sizes.some((s) => s.samples > 1 && s.w * s.h > (canvas.w * canvas.h) / 4)) {
        frame.seen.add(drawTarget);
        frame.bigMultisampled++;
      }
    };
    for (const name of ["drawArrays", "drawElements"]) wrap(name, (gl) => draw(gl, 1));
    // The instance count is the last argument of both instanced calls.
    for (const name of ["drawArraysInstanced", "drawElementsInstanced"]) wrap(name, (gl, a) => draw(gl, a[a.length - 1] as number));
  });
}

/** How many frames the page has drawn. */
export const frameCount = (page: Page) => page.evaluate(() => (window as unknown as Watched).__gpu.frames.length);
/** The frames drawn from the `from`th on. */
export const framesFrom = (page: Page, from: number) => page.evaluate((i) => (window as unknown as Watched).__gpu.frames.slice(i), from);
/**
 * The fewest draw calls, or instances drawn, in any frame over the next `ms`: one frame alone can vary by a few, as a folk bobs
 * in and out of the view.
 */
export async function fewest(page: Page, measure: "draws" | "instances" = "draws", ms = 2000) {
  const from = await frameCount(page);
  await page.waitForTimeout(ms);
  return Math.min(...(await framesFrom(page, from)).map((f) => f[measure]));
}
/** Waits, up to 30 s, until the page has drawn a frame. */
export const untilDrawn = (page: Page) => page.waitForFunction(() => (window as unknown as Watched).__gpu.frames.length > 0, null, { timeout: 30_000 });
/** Turns on timing the GPU for each frame from now on. */
export const timeGpu = (page: Page) => page.evaluate(() => void ((window as unknown as Watched).__gpu.timing = true));
