import { expect, test, type Page } from "@playwright/test";
import { MIN_STAY_MS } from "../../web/src/town/interior.ts";
import { WAITING_ON } from "../../server/types.ts";
import { fewest, watchFrames } from "./frames.ts";
import { house, item, lead, stubStream, town } from "./stream.ts";

// The leads' places in a room: where each lead stands is a canvas, so these read the hidden list that says it, and count what
// the frames draw.

const ROOM = `/#in=${encodeURIComponent("/work/demo-app")}`;
const planner = lead({ id: "s1", name: "lead-1", plan: true });
const watcher = lead({ id: "s2", name: "lead-2", activity: `${WAITING_ON}2 agents` });
const resting = lead({ id: "s3", name: "lead-3", stage: "needs_you", needs: "turn ended", since: 9 });
const worker = lead({ id: "s4", name: "lead-4" });
/** The demo house's room with `leads`. */
const state = (...leads: unknown[]) => town([house("demo-app", leads)]);

async function open(page: Page, initial: unknown) {
  const stream = await stubStream(page, initial);
  await page.goto(ROOM);
  await expect(item(page, /lead-/).first()).toBeVisible();
  return stream;
}

test("the_rooms_list_says_where_each_lead_stands_at_the_planning_table_the_watch_spot_or_its_desk_and_resting", async ({ page }) => {
  await open(page, state(planner, watcher, resting, worker));
  await expect(item(page, /lead-1.*, at the planning table$/)).toHaveCount(1);
  await expect(item(page, /lead-2.*, at the watch spot$/)).toHaveCount(1);
  await expect(item(page, /lead-3.*, resting at its desk$/)).toHaveCount(1);
  await expect(item(page, /lead-4.*, at its desk$/)).toHaveCount(1);
});

test("a_lead_goes_to_the_planning_table_only_after_twenty_seconds_at_its_desk_and_a_lead_that_rests_stays_where_it_is", async ({ page }) => {
  // Catches a lead that jumps at the first plan flag, and one that walks away from where it rests.
  const start = new Date(2026, 10, 28, 14, 0, 0);
  await page.clock.install({ time: start });
  const stream = await open(page, state(worker, resting));
  await page.clock.pauseAt(new Date(start.getTime() + 1000));
  stream.send(state({ ...worker, plan: true }, { ...resting, plan: true }));
  // The new state arrives: the lead wants the table, but has stood at its desk for under 20 s.
  await page.clock.runFor(MIN_STAY_MS - 5000);
  await expect(item(page, /lead-4.*, at its desk$/)).toHaveCount(1);
  await page.clock.runFor(8000);
  await expect(item(page, /lead-4.*, at the planning table$/)).toHaveCount(1, { timeout: 15_000 });
  await expect(item(page, /lead-3.*, resting at its desk$/)).toHaveCount(1);
});

test("the_room_draws_the_same_calls_with_its_lead_at_its_desk_as_at_the_planning_table", async ({ page }) => {
  // Catches a place that adds a part kind: the desk, the table and the lead's work there all use the room's own parts.
  test.setTimeout(60_000);
  await watchFrames(page);
  const stream = await open(page, state(worker));
  await page.waitForTimeout(1000);
  const atDesk = await fewest(page, "draws", 1500);
  stream.send(state({ ...worker, plan: true }));
  await page.reload();
  await expect(item(page, /lead-4.*, at the planning table$/)).toHaveCount(1);
  await page.waitForTimeout(1000);
  expect(await fewest(page, "draws", 1500), "at the planning table").toBe(atDesk);
});
