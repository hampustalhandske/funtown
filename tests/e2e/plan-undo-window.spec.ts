import { expect, test, type Page } from "@playwright/test";
import { enter, nextButton, openPane, openTownPane, pane, plan, planList as list, ready, sending, startsNothing } from "./next-keys.ts";

// Enter's undo window stays in view under the plan's specs, on both pages: the line that says Esc stops the start.

const specs = (count: number) => ({ plan: plan(Array.from({ length: count }, (_, i) => (i === 0 ? "building" : "todo"))) });

/** The step with the reason and the last merge a phase file and GitHub usually give, which push the row down. */
const stepAndPlan = (count: number) =>
  ready({ why: "The first ticket is merged, so the next one can start now. ".repeat(2).trim() }, { ...specs(count), lastMerged: { number: 70, title: "The plan and the next step, read from the phase file", url: "https://example.test/pull/70", at: Date.now() - 3_600_000 } });
/** The step's recipe and enough others that the pane scrolls on past its row. */
const RECIPES = [{ label: "Build one ticket", prompt: "Build {spec} ticket {ticket}" }, ...Array.from({ length: 12 }, (_, i) => ({ label: `Other step ${i + 1}`, prompt: "Do the other thing" }))];

/** Opens What next on `where` with the plan of `count` specs, `shown` or folded, closes it and opens it again. */
async function reopened(page: Page, where: "town" | "work", count: number, shown: boolean) {
  const { bodies } = await (where === "work" ? openPane : openTownPane)(page, stepAndPlan(count), RECIPES);
  const again = where === "work" ? () => nextButton(page).click() : () => page.keyboard.press("n");
  if (shown) await page.keyboard.press("p");
  await page.keyboard.press("Escape");
  await expect(pane(page)).toHaveCount(0);
  await again();
  await expect(pane(page)).toContainText("From /r/recipes.json");
  await expect(list(page)).toHaveCount(shown ? 1 : 0);
  return bodies;
}

/** How much of the undo window's line is inside the pane's box and the window, from 0 to its whole height (1). */
const inPane = (page: Page) =>
  sending(page).evaluate((el) => {
    const line = el.getBoundingClientRect();
    const box = el.closest(".what-next")!.getBoundingClientRect();
    return (Math.min(line.bottom, box.bottom, innerHeight) - Math.max(line.top, box.top, 0)) / line.height;
  });

/** Where all that could scroll besides the pane stands: the window and the plan's list. */
const elsewhere = (page: Page) => page.evaluate(() => [window.scrollX, window.scrollY, document.querySelector(".plan-list ol")?.scrollTop ?? 0]);

async function seenAndStopped(page: Page, bodies: unknown[]) {
  const before = await elsewhere(page);
  await enter(page);
  await expect.poll(() => inPane(page), { timeout: 300 }).toBeGreaterThan(0.999);
  await expect(sending(page)).toBeInViewport({ ratio: 1, timeout: 300 });
  // The prompt sits right above the line: its end is in view with it.
  const prompt = pane(page).getByRole("textbox", { name: "Prompt" });
  await expect(prompt).toBeInViewport();
  expect(await elsewhere(page)).toEqual(before);
  await page.keyboard.press("Escape");
  await expect(sending(page)).toHaveCount(0);
  await startsNothing(page, bodies);
}

for (const where of ["work", "town"] as const) {
  for (const [width, height, shown] of [[1280, 800, true], [390, 844, true], [1280, 500, false]] as const) {
    for (const count of [7, 24]) {
      test(`the_undo_window_is_in_view_on_the_${where}_page_at_${width}x${height}_with_${count}_specs_${shown ? "shown" : "folded"}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await seenAndStopped(page, await reopened(page, where, count, shown));
      });
    }
  }
  test(`the_undo_window_comes_into_view_on_the_${where}_page_when_the_pane_was_scrolled_past_it`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    const bodies = await reopened(page, where, 7, true);
    await pane(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
    await seenAndStopped(page, bodies);
  });
}
