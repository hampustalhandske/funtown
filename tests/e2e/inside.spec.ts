import { expect, test, type Page } from "@playwright/test";
import { frameCount, framesFrom, untilDrawn, watchFrames } from "./frames.ts";
import { house, item, lead, panel, stubStream, town, waiting } from "./stream.ts";

// Nobody works in front of a house: a working lead or helper is inside, not drawn. The town is a canvas, so these read the
// hidden list that says what the picture shows, and the draw calls a frame makes.

const NAMES = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"];
/** Six houses, each with a lead `lead-<project>` (with a helper `helper-<project>` when `helpers`), all working or all resting by their doors. */
function state(resting: boolean, helpers = false) {
  return town(
    NAMES.map((project, i) => {
      const id = `${project.slice(0, 1)}${i}`;
      const subagents = helpers ? [{ id: `x${i}`, name: `helper-${project}`, stage: "working", activity: null, role: "implementer" }] : [];
      return house(project, [resting ? waiting(id, `lead-${project}`, Date.now() - 5 * 60_000, { needs: "turn ended", subagents }) : lead({ id, name: `lead-${project}`, subagents })]);
    }),
  );
}

test("a_working_character_is_inside_its_list_button_says_so_and_still_opens_its_panel", async ({ page }) => {
  // Catches a working character dropped from the list because it is not drawn, or one left saying nothing about where it is.
  await stubStream(page, state(false, true));
  await page.goto("/");
  await expect(item(page, /^lead-alpha,/)).toHaveAccessibleName(/, inside$/);
  await expect(item(page, /^helper-alpha,/)).toHaveAccessibleName(/, inside$/);
  await item(page, /^lead-alpha,/).click();
  await expect(panel(page, "lead-alpha")).toBeVisible();
});

test("a_resting_character_stands_by_its_door_and_says_nothing_of_being_inside", async ({ page }) => {
  await stubStream(page, state(true));
  await page.goto("/");
  await expect(item(page, /^lead-alpha,/)).toBeVisible();
  await expect(item(page, /^lead-alpha,/)).not.toHaveAccessibleName(/inside/);
});

/** The fewest draw calls in any frame over the next 2 s: a folk bobbing in and out of the view changes one frame by a few. */
async function fewestDraws(page: Page) {
  const from = await frameCount(page);
  await page.waitForTimeout(2000);
  return Math.min(...(await framesFrom(page, from)).map((f) => f.draws));
}

test("the_town_draws_fewer_calls_when_its_characters_work_than_when_they_rest_by_their_doors", async ({ page }) => {
  // Catches working characters still drawn outside: a part kind with no instance draws nothing, so folk inside save calls.
  test.setTimeout(60_000);
  await watchFrames(page);
  const stream = await stubStream(page, state(true));
  await page.goto("/");
  await untilDrawn(page);
  await expect(item(page, /^lead-alpha,/)).toBeVisible();
  const resting = await fewestDraws(page);
  stream.send(state(false));
  await expect(item(page, /^lead-alpha,/)).toHaveAccessibleName(/, inside$/, { timeout: 10_000 });
  // The walks in end a few seconds after the change: wait them out, then count.
  await page.waitForTimeout(8_000);
  const working = await fewestDraws(page);
  // Drawn at their doors the same six would draw about as many; inside, each saves the calls of the parts only it has.
  expect(resting - working, `working ${working} draw calls, resting ${resting}`).toBeGreaterThanOrEqual(NAMES.length * 2);
});
