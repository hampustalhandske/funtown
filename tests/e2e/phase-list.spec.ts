import { expect, test, type Locator, type Page } from "@playwright/test";
import { house, lead, stubStream, town } from "./stream.ts";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

/** A house `project` whose phase file says `phase` (written `ago` ms before now, 3 minutes by default), or no file at all. */
const withPhase = (project: string, phase: Record<string, unknown> | null, ago = 3 * MIN + 5000, leads: unknown[] = []) => ({
  ...house(project, leads),
  ...(phase === null ? {} : { phase: { phase: "build", at: Date.now() - ago, ...phase } }),
});

async function open(page: Page, houses: unknown[]) {
  await stubStream(page, town(houses));
  await page.goto("/work.html");
  await expect(page.locator("section.house").first()).toBeVisible();
}
const heading = (page: Page, project: string) => page.locator(`section.house[aria-label="${project}"]`).getByRole("heading");
const background = (el: Locator) => el.evaluate((e) => getComputedStyle(e).backgroundColor);

test("the_summary_stands_in_the_notes_place_the_note_shows_without_one_and_both_are_cut_at_200_characters", async ({ page }) => {
  // Catches a summary shown beside the note, a note lost when there is no summary, and a text that runs on.
  const long = `${"y".repeat(250)}`;
  await open(page, [
    withPhase("alpha", { note: "tests first", summary: "Building the board" }),
    withPhase("beta", { note: "tests first" }),
    withPhase("gamma", { summary: long }),
    withPhase("delta", { note: "tests first", goal: "Ship it", spec: "house-status", summary: "Where we are" }),
  ]);
  await expect(heading(page, "alpha").locator(".phase-note")).toHaveText("Building the board");
  await expect(heading(page, "alpha")).not.toContainText("tests first");
  await expect(heading(page, "beta").locator(".phase-note")).toHaveText("tests first");
  await expect(heading(page, "gamma").locator(".phase-note")).toHaveText(`${"y".repeat(199)}…`);
  // The phase badge, goal and spec stay.
  await expect(heading(page, "delta").locator(".badge.phase")).toHaveText("build");
  await expect(heading(page, "delta")).toContainText("goal: Ship it");
  await expect(heading(page, "delta")).toContainText("spec: house-status");
});

test("three_count_chips_show_with_tickets_and_blocked_is_red_only_above_0_and_none_show_without_tickets", async ({ page }) => {
  await open(page, [
    withPhase("alpha", { tickets: { open: 3, blocked: 1, done: 4 } }),
    withPhase("beta", { tickets: { open: 2, blocked: 0, done: 0 } }),
    withPhase("gamma", { tickets: { done: 5 } }),
    withPhase("delta", { note: "no counts" }),
  ]);
  const chips = (project: string) => heading(page, project).locator(".chip");
  await expect(chips("alpha")).toHaveText(["3 open", "1 blocked", "4 done"]);
  await expect(chips("beta")).toHaveText(["2 open", "0 blocked", "0 done"]);
  // A count the file leaves out reads 0.
  await expect(chips("gamma")).toHaveText(["0 open", "0 blocked", "5 done"]);
  await expect(chips("delta")).toHaveCount(0);

  const red = await background(heading(page, "alpha").locator(".chip", { hasText: "blocked" }));
  expect(red).toBe("rgb(211, 47, 47)");
  expect(await background(heading(page, "beta").locator(".chip", { hasText: "blocked" }))).not.toBe(red);
  expect(await background(heading(page, "alpha").locator(".chip", { hasText: "open" }))).not.toBe(red);
});

test("the_file_says_how_long_ago_it_was_written", async ({ page }) => {
  await open(page, [
    withPhase("alpha", {}, 5000),
    withPhase("beta", {}, 3 * MIN + 5000),
    withPhase("gamma", {}, 2 * 60 * MIN + 5000),
    withPhase("delta", {}, 2 * DAY + 5000),
  ]);
  await expect(heading(page, "alpha")).toContainText("written just now");
  await expect(heading(page, "beta")).toContainText("written 3 min ago");
  await expect(heading(page, "gamma")).toContainText("written 2 h ago");
  await expect(heading(page, "delta")).toContainText("written 2 days ago");
});

test("a_file_over_3_days_old_gets_a_grey_old_badge_and_a_grey_phase_badge_and_a_fresh_one_neither", async ({ page }) => {
  await open(page, [withPhase("alpha", {}, 5 * DAY + 3_600_000), withPhase("beta", {}, 3 * DAY - 60_000)]);
  const old = heading(page, "alpha");
  await expect(old.locator(".badge", { hasText: "old: 5 days" })).toBeVisible();
  const fresh = heading(page, "beta");
  await expect(fresh).not.toContainText("old:");
  const grey = await background(old.locator(".badge", { hasText: "old: 5 days" }));
  expect(await background(old.locator(".badge.phase"))).toBe(grey);
  expect(await background(fresh.locator(".badge.phase"))).not.toBe(grey);
});

test("a_house_without_a_phase_file_says_so_in_grey_except_the_stewards_house", async ({ page }) => {
  await open(page, [
    withPhase("alpha", null),
    withPhase("beta", {}),
    withPhase("steward", null, 0, [lead({ id: "st1", name: "steward", steward: true, kind: "background", shortId: "st1short" })]),
  ]);
  const badge = heading(page, "alpha").locator(".badge", { hasText: "no phase file" });
  await expect(badge).toBeVisible();
  const grey = await background(badge);
  await expect(heading(page, "beta")).not.toContainText("no phase file");
  await expect(heading(page, "steward")).not.toContainText("no phase file");
  expect(await background(heading(page, "beta").locator(".badge.phase"))).not.toBe(grey);
});
