import type { Page } from "@playwright/test";
import { watchFrames } from "./frames.ts";
import { askCard, lead, pr, red, stubStream, town, waiting, withPrs } from "./stream.ts";

const MIN = 60_000;

/**
 * A town like a busy day at `now`, for the tests that measure what the page asks of the GPU: twelve houses with invented names, a
 * question card (the ask) from the first, a line of three at the castle (that ask and two more waiting leads), a burning house
 * (a failed PR, no lead working on it), a signpost by a house whose next step is ready and a pile of four finished PRs on the forecourt (stacked, as a pile from three is).
 * The rest of the houses have a working lead, or none, and every house's PR list has been read. Every name is made up and every folder is under `/work`.
 */
function busyTown(now: number) {
  const names = ["harbour", "lantern", "orchard", "mill", "quarry", "willow", "cedar", "ember", "maple", "pebble", "thistle", "juniper"];
  const working = (n: number) => lead({ id: `w${n}`, name: `lead-w${n}`, kind: "background", shortId: `w${n}short` });
  const read = { parcelsAt: now };
  const houses = names.map((project, i) => {
    // The line of three: harbour's asking lead, lantern's and orchard's waiting ones.
    if (i === 0) return withPrs(project, [waiting("a0", "lead-a0", now - 14 * MIN, { needs: "question" })], [], read);
    if (i < 3) return withPrs(project, [waiting(`a${i}`, `lead-a${i}`, now - (14 - 5 * i) * MIN, { needs: "turn ended" })], [], read);
    // The pile: four finished PRs from two working houses.
    if (i === 3) return withPrs(project, [working(i)], [pr(31), pr(32, { checks: "none" })], read);
    if (i === 4) return withPrs(project, [working(i)], [pr(41), pr(42)], read);
    // The fire: a failed PR, with no lead working on it.
    if (i === 5) return withPrs(project, [], [{ ...red(51), redAt: now - 12 * MIN }], read);
    // A signpost: cedar's next step is ready and nobody works there.
    const ready = i === 6 ? { next: { recipe: "Build one ticket", at: now }, recommended: {} } : {};
    return withPrs(project, i % 3 === 0 ? [] : [working(i)], [], { ...read, ...ready });
  });
  return town(houses, [{ ...askCard("a0", "harbour"), at: now }]);
}

/** The hours the busy town is measured at: noon, and 23:00, when the stars and the lamps' glow are drawn as well. */
export const HOURS = { day: 12, night: 23 } as const;

/**
 * Moves the page's `Date` (which the light and the walks read) to run from `time`, at the real pace. Only `Date` moves:
 * requestAnimationFrame, the timers and `performance.now` stay the browser's own, so the frame loop measured is the real one.
 * (Playwright's `page.clock`, `setFixedTime` too, replaces those as well, with a 16 ms timer for requestAnimationFrame.)
 */
async function startDateAt(page: Page, time: number) {
  await page.addInitScript((start) => {
    const RealDate = Date;
    const offset = start - RealDate.now();
    const now = () => RealDate.now() + offset;
    globalThis.Date = new Proxy(RealDate, {
      construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [now()], newTarget),
      apply: () => new RealDate(now()).toString(),
      get: (target, key) => (key === "now" ? now : Reflect.get(target, key)),
    });
  }, time);
}

/**
 * Opens the busy town with its frames watched (`watchFrames`) and the page's `Date`, which the light follows, running from
 * `hour` o'clock on a fixed day; the town's times are set from that clock, so only the light differs between hours.
 */
export async function openBusyTown(page: Page, hour: number) {
  const time = new Date(2026, 10, 28, hour).getTime();
  await watchFrames(page);
  await startDateAt(page, time);
  await stubStream(page, busyTown(time));
  await page.goto("/");
}

/** Moves the pointer back and forth over the town for `ms`, or until `done` says so, which holds the frame pace at 60. */
export async function moveOver(page: Page, ms: number, done: () => Promise<boolean> = async () => false) {
  const end = Date.now() + ms;
  let x = 300;
  while (Date.now() < end && !(await done())) {
    x = x > 1100 ? 300 : x + 7;
    await page.mouse.move(x, 450);
    await page.waitForTimeout(16);
  }
}
