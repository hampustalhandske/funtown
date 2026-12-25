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

test("the_summary_stands_in_the_notes_place_and_the_note_shows_without_one", async ({ page }) => {
  // Catches a summary shown beside the note, and a note lost when there is no summary.
  await open(page, [
    withPhase("alpha", { note: "tests first", summary: "Building the board" }),
    withPhase("beta", { note: "tests first" }),
    withPhase("delta", { note: "tests first", goal: "Ship it", spec: "house-status", summary: "Where we are" }),
  ]);
  await expect(heading(page, "alpha").locator(".phase-note")).toHaveText("Building the board");
  await expect(heading(page, "alpha")).not.toContainText("tests first");
  await expect(heading(page, "beta").locator(".phase-note")).toHaveText("tests first");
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
  // In the pressed board's order; a count the file gives as 0 shows, one it leaves out doesn't.
  await expect(chips("alpha")).toHaveText(["4 done", "3 open", "1 blocked"]);
  await expect(chips("beta")).toHaveText(["0 done", "2 open", "0 blocked"]);
  await expect(chips("gamma")).toHaveText(["5 done"]);
  await expect(chips("delta")).toHaveCount(0);

  const red = await background(heading(page, "alpha").locator(".chip", { hasText: "blocked" }));
  expect(red).toBe("rgb(211, 47, 47)");
  expect(await background(heading(page, "beta").locator(".chip", { hasText: "blocked" }))).not.toBe(red);
  expect(await background(heading(page, "alpha").locator(".chip", { hasText: "open" }))).not.toBe(red);
});

test("on_a_phone_wide_window_each_count_chip_and_the_no_phase_file_badge_stay_on_one_line", async ({ page }) => {
  // Catches a chip that breaks inside itself ("4" on one line, "open" on the next) when the heading wraps.
  await page.setViewportSize({ width: 390, height: 844 });
  // Names of 3 to 12 characters, so that the badge meets the edge at some of them.
  const names = Array.from({ length: 10 }, (_, i) => "n".repeat(3 + i));
  await open(page, [withPhase("alpha", { summary: "Building the board's press and its words", spec: "house-status", tickets: { open: 4, blocked: 1, done: 12 } }), ...names.map((name) => withPhase(name, null))]);
  const chips = heading(page, "alpha").locator(".chip");
  await expect(chips).toHaveCount(3);
  const badges = page.locator(".badge", { hasText: "no phase file" });
  await expect(badges).toHaveCount(names.length);
  for (const chip of [...(await chips.all()), ...(await badges.all())]) expect(await chip.evaluate((e) => e.getClientRects().length), await chip.innerText()).toBe(1);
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

/** A plan "stretch" of three specs, the second in `state`, its file written `ago` ms before now. */
const plan = (state = "review", ago = 3 * MIN) => ({
  name: "stretch",
  specs: [{ name: "First", state: "merged" }, { name: "The second one", state }, { name: "Third", state: "todo" }],
  at: Date.now() - ago,
});
const next = (over: Record<string, unknown> = {}, ago = 3 * MIN) => ({ recipe: "Write the spec", at: Date.now() - ago, ...over });
/** The heading's lines under the house's name, badges and chips, top to bottom. */
const lines = (page: Page, project: string) => heading(page, project).locator(".phase-note, .phase-line, .plan-line");
const told = { summary: "Where we are", note: "tests first", goal: "Ship it", spec: "the-second" };
const colour = (el: Locator) => el.evaluate((e) => getComputedStyle(e).color);

test("a_fresh_plans_line_stands_where_the_summary_stood_and_the_note_and_spec_line_leave_while_the_goal_stays", async ({ page }) => {
  // Catches a planned house's heading growing instead of changing: the plan line added beside the lines it stands for.
  await open(page, [{ ...withPhase("alpha", told), plan: plan() }]);
  await expect(lines(page, "alpha")).toHaveText(["stretch spec 2 of 3 · The second one · PR open", "goal: Ship it"]);
  await expect(heading(page, "alpha").locator(".plan-line .plan-state")).toHaveText("PR open");
  await expect(heading(page, "alpha").locator(".badge.phase")).toHaveText("build");
});

test("an_old_or_done_plan_adds_one_grey_line_and_keeps_the_headings_other_lines", async ({ page }) => {
  // Catches a stale plan hiding a fresh note.
  await open(page, [
    { ...withPhase("alpha", told), plan: plan("review", 5 * DAY + 3_600_000) },
    { ...withPhase("beta", told), plan: { name: "stretch", specs: [{ name: "First", state: "merged" }, { name: "Second", state: "dropped" }], at: Date.now() } },
    { ...withPhase("gamma", told), plan: plan() },
  ]);
  const kept = ["Where we are", "goal: Ship it", "spec: the-second"];
  await expect(lines(page, "alpha")).toHaveText([...kept, "stretch spec 2 of 3 · The second one · PR open · old: 5 days"]);
  await expect(lines(page, "beta")).toHaveText([...kept, "stretch · done: 1 merged, 1 dropped"]);
  const fresh = await colour(heading(page, "gamma").locator(".plan-line"));
  for (const project of ["alpha", "beta"]) expect(await colour(heading(page, project).locator(".plan-line")), project).not.toBe(fresh);
});

test("a_next_step_adds_one_line_with_why_on_hover_and_is_grey_when_the_file_is_old", async ({ page }) => {
  await open(page, [
    { ...withPhase("alpha", told), next: next({ blanks: { spec: "the-second" }, refused: ["effort"], why: "Nothing is written yet." }) },
    { ...withPhase("beta", told), next: next({}, 5 * DAY) },
    { ...withPhase("gamma", told), plan: plan(), next: next() },
  ]);
  const kept = ["Where we are", "goal: Ship it", "spec: the-second"];
  await expect(lines(page, "alpha")).toHaveText([...kept, "next: Write the spec · the-second · effort left for you"]);
  await expect(heading(page, "alpha").locator(".next-line")).toHaveAttribute("title", "Nothing is written yet.");
  await expect(lines(page, "gamma")).toHaveText(["stretch spec 2 of 3 · The second one · PR open", "goal: Ship it", "next: Write the spec"]);
  const goal = await colour(heading(page, "alpha").locator(".phase-line", { hasText: "goal:" }));
  expect(await colour(heading(page, "alpha").locator(".next-line"))).toBe(goal);
  expect(await colour(heading(page, "beta").locator(".next-line"))).not.toBe(goal);
});

test("a_house_with_neither_a_plan_nor_a_next_step_gets_no_line_for_them", async ({ page }) => {
  // Catches an empty plan or next line, or a kept line hidden, in a house that names neither.
  await open(page, [withPhase("alpha", told)]);
  await expect(lines(page, "alpha")).toHaveText(["Where we are", "goal: Ship it", "spec: the-second"]);
});

test("a_house_with_a_plan_or_a_next_step_alone_is_never_said_to_have_no_phase_file", async ({ page }) => {
  // Catches "no phase file" said of a file that holds a plan or a next step and no phase.
  await open(page, [
    { ...withPhase("alpha", null), plan: plan() },
    { ...withPhase("beta", null), next: next() },
    withPhase("gamma", null),
  ]);
  await expect(heading(page, "gamma")).toContainText("no phase file");
  await expect(lines(page, "alpha")).toHaveText(["stretch spec 2 of 3 · The second one · PR open"]);
  await expect(lines(page, "beta")).toHaveText(["next: Write the spec"]);
  for (const project of ["alpha", "beta"]) await expect(heading(page, project)).not.toContainText("no phase file");

  const board = page.getByRole("list", { name: "Town" }).locator("li:not(:has(button))");
  for (const [project, says] of [["gamma", 1], ["alpha", 0], ["beta", 0]] as const) {
    await page.goto(`/#in=${encodeURIComponent(`/work/${project}`)}`);
    await expect(board.filter({ hasText: project })).toHaveCount(1);
    await expect(board.filter({ hasText: "No phase file." }), project).toHaveCount(says);
  }
});
