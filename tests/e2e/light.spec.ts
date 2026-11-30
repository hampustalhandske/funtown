import { expect, test, type Page } from "@playwright/test";
import { house, lead, stubStream, town, watchProblems } from "./stream.ts";

// The town's light follows the page's clock. The town is a canvas, so these specs fake the clock and watch the page for errors
// while it draws. How bright the light is at each hour is the model's (tests/town/light.test.ts).

/** A local time on a fixed day. */
const at = (h: number, m = 0, s = 0) => new Date(2026, 10, 28, h, m, s);

/** Opens the town on a stubbed stream with the page's clock at `time`; every console error and failed request is gathered in `problems`. */
async function openTownAt(page: Page, time: Date) {
  const problems = watchProblems(page);
  await page.clock.install({ time });
  await stubStream(page, town([house("demo-app", [lead({ id: "s1", name: "lead-1" })]), house("other-app", [lead({ id: "s2", name: "lead-2" })])]));
  await page.goto("/");
  await expect(page.locator("canvas")).toHaveCount(1);
  return problems;
}

for (const [name, time] of [["a_day_clock", at(13)], ["a_night_clock", at(23)]] as const) {
  test(`the_town_draws_with_no_errors_at_${name}`, async ({ page }) => {
    // Catches a light that breaks the scene (a uniform or a glow batch that fails to build) at either end of the day.
    const problems = await openTownAt(page, time);
    await page.waitForTimeout(1500);
    expect(problems).toEqual([]);
  });
}

test("the_town_keeps_drawing_with_no_errors_as_the_evening_goes_by", async ({ page }) => {
  // Catches a light that breaks the scene when the hour moves on under an open page: the lamps and the stars coming out.
  const problems = await openTownAt(page, at(18, 59, 30));
  for (const step of ["00:30:00", "03:30:00"]) {
    await page.waitForTimeout(800);
    await page.clock.fastForward(step);
  }
  await page.waitForTimeout(800);
  expect(problems).toEqual([]);
});
