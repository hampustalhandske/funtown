import { expect, test, type Page } from "@playwright/test";
import { frameCount, watchFrames } from "./frames.ts";
import { house, lead, stubStream, town } from "./stream.ts";

/** Counts the town's frames (`watchFrames`) and lets a test make the page report itself hidden, as a covered window does, with `__hide(true)`. */
async function watchPage(page: Page) {
  await watchFrames(page);
  await page.addInitScript(() => {
    const w = window as unknown as { __hide: (hidden: boolean) => void };
    let hidden = false;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    w.__hide = (h) => {
      hidden = h;
      document.dispatchEvent(new Event("visibilitychange"));
    };
  });
}

const hide = (page: Page, hidden: boolean) => page.evaluate((h) => (window as unknown as { __hide: (h: boolean) => void }).__hide(h), hidden);
/** The frames drawn over the next `ms`. */
async function framesIn(page: Page, ms: number) {
  const before = await frameCount(page);
  await page.waitForTimeout(ms);
  return (await frameCount(page)) - before;
}

const calm = () => town([house("alpha", [lead({ id: "s1", name: "lead-1" })])]);

test("no_frames_are_drawn_while_the_page_reports_hidden_and_the_town_draws_and_works_again_when_it_is_visible", async ({ page }) => {
  // Catches a town that keeps drawing under a covered window, and one that stays frozen after the window comes back.
  await watchPage(page);
  await stubStream(page, calm());
  await page.goto("/");
  await expect(page.locator("canvas")).toHaveCount(1);
  await expect.poll(() => frameCount(page)).toBeGreaterThan(3);

  await hide(page, true);
  // A frame already queued may land; after a moment none follow.
  await page.waitForTimeout(300);
  expect(await framesIn(page, 1500)).toBe(0);

  await hide(page, false);
  await expect.poll(() => framesIn(page, 300)).toBeGreaterThan(0);
  // The town still answers: a click on its house opens the classroom.
  await page.getByRole("button", { name: /^alpha, house/ }).click();
  await expect(page).toHaveURL(/#in=/);
});

test("a_resize_draws_one_frame_even_while_hidden", async ({ page }) => {
  // Catches a canvas left blank by a resize under a hidden window.
  await watchPage(page);
  await stubStream(page, calm());
  await page.goto("/");
  await expect.poll(() => frameCount(page)).toBeGreaterThan(3);
  await hide(page, true);
  await page.waitForTimeout(300);
  const before = await frameCount(page);
  await page.setViewportSize({ width: 900, height: 700 });
  await page.waitForTimeout(600);
  const drawn = (await frameCount(page)) - before;
  expect(drawn).toBeGreaterThan(0);
  expect(drawn).toBeLessThanOrEqual(3);
  expect(await framesIn(page, 800)).toBe(0);
});

test("no_frames_are_drawn_while_the_page_has_lost_the_server_and_they_come_back_with_it", async ({ page }) => {
  // Catches a town that keeps drawing for a server it cannot hear, and one that stays frozen once the server is back.
  await watchPage(page);
  const stream = await stubStream(page, calm());
  await page.goto("/");
  await expect.poll(() => frameCount(page)).toBeGreaterThan(3);

  stream.lose();
  // The page calls the server lost after 3 s without it.
  await expect(page.getByRole("img", { name: /^Can't see/ })).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(300);
  expect(await framesIn(page, 1500)).toBe(0);

  stream.send(calm());
  await expect(page.getByRole("img", { name: /^Can't see/ })).toHaveCount(0);
  await expect.poll(() => framesIn(page, 300)).toBeGreaterThan(0);
});
