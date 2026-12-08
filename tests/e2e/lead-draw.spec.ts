import { expect, test, type Page } from "@playwright/test";
import { fewest, frameCount, watchFrames } from "./frames.ts";
import { house, item, lead, stubStream, town } from "./stream.ts";

// A lead draws a step change on the board. The room is a canvas: these read the hidden list that says where each lead is, and
// count what the frames draw and how many of them.

const ROOM = `/#in=${encodeURIComponent("/work/demo-app")}`;
const STEPS = ["Goal", "Map", "Spec", "Build", "Review", "PR"];
const phase = (name: string) => ({ phase: name, steps: STEPS, at: Date.now() });
/** The demo house whose board is at `board`'s phase and whose lead-1 has its own at `own` (none when null), with `others` beside it. */
const state = (board: string, own: string | null, ...others: unknown[]) =>
  town([{ ...house("demo-app", [lead({ ...(own === null ? {} : { phase: phase(own) }) }), ...others]), phase: phase(board) }]);

async function open(page: Page, initial: unknown) {
  const stream = await stubStream(page, initial);
  await page.goto(ROOM);
  await expect(item(page, /lead-1/)).toBeVisible();
  return stream;
}

test("the_list_says_at_the_board_while_the_lead_walks_there_and_draws_and_its_place_again_when_it_is_done", async ({ page }) => {
  // Catches a lead that never goes to the board, and one that stays there.
  const stream = await open(page, state("Map", "Map"));
  await expect(item(page, /lead-1.*, at its desk$/)).toHaveCount(1);
  stream.send(state("Build", "Build"));
  await expect(item(page, /lead-1.*, at the board$/)).toHaveCount(1, { timeout: 5000 });
  await expect(item(page, /lead-1.*, at its desk$/)).toHaveCount(1, { timeout: 8000 });
});

test("a_lead_with_no_phase_of_its_own_stays_at_its_desk_when_the_boards_phase_changes", async ({ page }) => {
  // Catches a walk to the board for a phase file another lead wrote.
  const stream = await open(page, state("Map", null));
  stream.send(state("Spec", null));
  await page.waitForTimeout(2500);
  await expect(item(page, /lead-1.*, at its desk$/)).toHaveCount(1);
});

test("the_room_draws_the_same_calls_while_its_lead_draws_as_while_it_stands_at_its_desk", async ({ page }) => {
  // Catches a draw that adds a part kind: the walk, the marker and the ink on the face use what the room already draws. A second
  // lead stays at its desk with its clipboard, so the kind of part only a clipboard is made of is drawn either way.
  test.setTimeout(60_000);
  await watchFrames(page);
  const other = lead({ id: "s2", name: "lead-2" });
  const stream = await open(page, state("Map", "Map", other));
  await page.waitForTimeout(1000);
  const atDesk = await fewest(page, "draws", 1500);
  stream.send(state("Spec", "Spec", other));
  await expect(item(page, /lead-1.*, at the board$/)).toHaveCount(1, { timeout: 5000 });
  expect(await fewest(page, "draws", 700), "while it draws").toBe(atDesk);
});

test("the_room_draws_no_more_calls_while_its_only_lead_draws_than_while_it_stands_at_its_desk", async ({ page }) => {
  // With no second lead, the clipboard act's kind of part is gone while the lead draws with its marker, so the room may draw fewer calls, never more.
  test.setTimeout(60_000);
  await watchFrames(page);
  const stream = await open(page, state("Map", "Map"));
  await page.waitForTimeout(1000);
  const atDesk = await fewest(page, "draws", 1500);
  stream.send(state("Spec", "Spec"));
  await expect(item(page, /lead-1.*, at the board$/)).toHaveCount(1, { timeout: 5000 });
  expect(await fewest(page, "draws", 700), "while it draws").toBeLessThanOrEqual(atDesk);
});

test("the_room_draws_at_60_while_the_board_inks_a_step_on_and_at_30_once_it_is_done", async ({ page }) => {
  // Catches an ink that does not set `motion.drawing`: with no lead to walk, only the drawing keeps the frame pace up.
  test.skip(!!process.env.CI, "the CI runner draws under 30 fps; run locally, like bench:frames");
  test.setTimeout(60_000);
  await watchFrames(page);
  const stream = await open(page, state("Map", null));
  await page.waitForTimeout(3000);
  const rate = async (ms: number) => {
    const from = await frameCount(page);
    await page.waitForTimeout(ms);
    return ((await frameCount(page)) - from) / (ms / 1000);
  };
  expect(await rate(1000), "a calm room").toBeLessThan(40);
  stream.send(state("Spec", null));
  // The new state arrives within a moment, and the ink takes 1.5 s from then.
  await page.waitForTimeout(200);
  expect(await rate(1000), "while the ink goes on").toBeGreaterThan(45);
  await page.waitForTimeout(500);
  expect(await rate(1000), "once it is on").toBeLessThan(40);
});
