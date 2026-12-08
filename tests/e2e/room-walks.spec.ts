import { expect, test, type Page } from "@playwright/test";
import { Vector3 } from "three";
import { DOOR, placeOf } from "../../web/src/town/interior.ts";
import { SEAT } from "../../web/src/town/room.ts";
import { roomRoute } from "../../web/src/town/room-walks.ts";
import { WALK_SPEED } from "../../web/src/town/folk.ts";
import { routeLength } from "../../web/src/town/walk.ts";
import { kingsView } from "../../web/src/town/view.ts";
import { fewest, frameCount, watchFrames } from "./frames.ts";
import { house, item, lead, stubStream, town } from "./stream.ts";

// The room's walks. The room is a canvas: these point at where a figure stands (a hover shows its name plate), read the hidden
// list that says who is in the room, and count what the frames draw.

const ROOM = `/#in=${encodeURIComponent("/work/demo-app")}`;
const worker = (over: Record<string, unknown> = {}) => ({ id: "w1", name: "Planner-1", stage: "working", activity: null, step: null, role: "Plan", ...over });
/** The demo house with lead-1 and `workers`. */
const state = (...workers: unknown[]) => town([house("demo-app", [lead({ subagents: workers })])]);

/**
 * Where the planner sits: its stool at the planning table; and a point of its way in from the door, on the corridor along the
 * right wall, behind the bench, where the king sees it. The door itself is past the camera's edge, out of view.
 */
const SEATED = { ...placeOf("planning", 0).at, y: SEAT + 0.3 };
const ON_THE_LANE = { x: roomRoute(DOOR, placeOf("planning", 0).at)[1].x, y: 0.5, z: -1 };
/** How long the planner's walk between the door and its stool takes, and a little more. */
const WALK_MS = (routeLength(roomRoute(DOOR, placeOf("planning", 0).at)) / WALK_SPEED) * 1000 + 500;

let jiggle = 0;
/** Whether the pointer on the screen spot of `p` (a point in the room, `y` up) finds `name`'s plate. */
async function plateAt(page: Page, p: { x: number; y: number; z: number }, name: string) {
  const { width, height } = page.viewportSize()!;
  const at = new Vector3(p.x, p.y, p.z).project(kingsView(width / height).camera);
  // A pointer that stays put gives the scene no event, so it moves a pixel each time; the plate takes a frame to show.
  await page.mouse.move(((at.x + 1) / 2) * width + (jiggle = 1 - jiggle), ((1 - at.y) / 2) * height);
  await page.waitForTimeout(30);
  return (await page.locator(".plate", { hasText: name }).count()) > 0;
}
async function open(page: Page, initial: unknown) {
  const stream = await stubStream(page, initial);
  await page.goto(ROOM);
  await expect(item(page, /lead-1/)).toBeVisible();
  return stream;
}
const quick = { timeout: 15_000, intervals: [30] };

/** The room opened on `initial`, then the page's clock stopped: it goes on only as far as `page.clock.runFor` says. */
async function openStill(page: Page, initial: unknown) {
  const start = new Date(2026, 10, 28, 14, 0, 0);
  await page.clock.install({ time: start });
  const stream = await open(page, initial);
  await page.clock.pauseAt(new Date(start.getTime() + 60_000));
  return stream;
}
/** Lets the room's clock run `ms` in steps of 50, the pointer on `p` after each: whether `name`'s plate showed at some step. */
const debugSteps: string[] = [];
async function seenOnWhile(page: Page, p: { x: number; y: number; z: number }, name: string, ms: number) {
  let seen = false;
  for (let t = 0; t < ms; t += 50) {
    await page.clock.runFor(50);
    seen = (await plateAt(page, p, name)) || seen;
    // Debug for the CI-only failure: what the page shows at each step.
    debugSteps.push(`${t} ${await page.evaluate(() => `${document.body.style.cursor || "-"} [${[...document.querySelectorAll(".plate")].map((e) => e.textContent).join("|")}]`)}`);
  }
  const steps = debugSteps.splice(0);
  if (!seen) console.log(steps.join("\n"));
  return seen;
}

test("a_worker_added_after_the_room_opened_walks_in_by_the_lane_from_the_door_and_reaches_its_place", async ({ page }) => {
  // Catches a newcomer that appears at its place. The door is past the camera's edge, so where the walk starts is checked on
  // `roomWalksAfter`; here it is seen on its way in, on the corridor along the right wall, and then on its stool, the walk over.
  const stream = await openStill(page, state());
  stream.send(state(worker()));
  await expect(item(page, /Planner-1/)).toHaveCount(1);
  expect(await seenOnWhile(page, ON_THE_LANE, "Planner-1", WALK_MS), "it was on the lane").toBe(true);
  await expect.poll(() => plateAt(page, SEATED, "Planner-1"), quick).toBe(true);
});

test("a_worker_in_the_room_when_it_first_shows_is_at_its_place_with_no_walk", async ({ page }) => {
  // Catches a first view that walks everyone in from the door: a walker is on the lane a second or so after the room opens.
  await openStill(page, state(worker()));
  expect(await seenOnWhile(page, ON_THE_LANE, "Planner-1", WALK_MS), "it was on the lane").toBe(false);
  await expect.poll(() => plateAt(page, SEATED, "Planner-1"), quick).toBe(true);
});

test("a_finished_workers_key_leaves_the_list_at_once_and_its_figure_is_gone_after_its_walk_to_the_door", async ({ page }) => {
  // Catches a leaver that vanishes where it sat, one that is dropped by a clock before it reaches the door, and one that stays after.
  test.setTimeout(60_000);
  await watchFrames(page);
  const stream = await open(page, state());
  await page.waitForTimeout(1000);
  const empty = await fewest(page, "instances", 1500);
  stream.send(state(worker()));
  await expect.poll(() => plateAt(page, SEATED, "Planner-1"), quick).toBe(true);
  const seated = await fewest(page, "instances", 1500);
  expect(seated, "the worker's parts are drawn").toBeGreaterThan(empty);

  stream.send(state(worker({ stage: "done" })));
  await expect(item(page, /Planner-1/)).toHaveCount(0, { timeout: 2000 });
  expect(await fewest(page, "instances", 1000), "it is still drawn, walking to the door").toBeGreaterThan(empty);
  await page.waitForTimeout(WALK_MS);
  expect(await fewest(page, "instances", 1000), "it is gone once it has walked").toBe(empty);
});

test("the_room_draws_at_60_while_a_worker_walks_and_at_30_once_it_has_sat_down", async ({ page }) => {
  // Catches a walk that does not set `motion.walking`, and a calm room kept at the fast pace.
  test.skip(!!process.env.CI, "the CI runner draws under 30 fps; run locally, like bench:frames");
  test.setTimeout(60_000);
  await watchFrames(page);
  const stream = await open(page, state());
  await page.waitForTimeout(3000);
  const rate = async () => {
    const from = await frameCount(page);
    await page.waitForTimeout(1000);
    return (await frameCount(page)) - from;
  };
  expect(await rate(), "a calm room").toBeLessThan(40);
  stream.send(state(worker()));
  await expect(item(page, /Planner-1/)).toHaveCount(1);
  expect(await rate(), "while it walks in").toBeGreaterThan(45);
  await expect.poll(() => plateAt(page, SEATED, "Planner-1"), quick).toBe(true);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(1500);
  expect(await rate(), "once it sits").toBeLessThan(40);
});
