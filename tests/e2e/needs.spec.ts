import { expect, test, type Locator, type Page } from "@playwright/test";
import { house, lead, panel, red, stubStream, town, waiting, withPrs } from "./stream.ts";

const NOW = Date.now();

/** Counts what the page asks of Web Audio and of the Notification API; `notificationPermission` is what the page is told. */
const stubs = (permission: string) => `
  window.__starts = 0; window.__notes = [];
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  class AudioContext {
    constructor() { this.currentTime = 0; this.destination = {}; this.state = "running"; }
    resume() { return Promise.resolve(); }
    createGain() { return { gain: param(), connect: (x) => x, disconnect() {} }; }
    createOscillator() { return { frequency: param(), detune: param(), type: "sine", connect: (x) => x, disconnect() {}, start() { window.__starts++; }, stop() {}, addEventListener() {} }; }
  }
  window.AudioContext = AudioContext; window.webkitAudioContext = AudioContext;
  class Notification {
    constructor(title, opts = {}) { this.title = title; this.body = opts.body; this.handlers = []; window.__notes.push(this); }
    addEventListener(t, f) { if (t === "click") this.handlers.push(f); }
    close() {}
    click() { if (this.onclick) this.onclick({}); this.handlers.forEach((f) => f({})); }
    static requestPermission() { Notification.permission = "granted"; window.__asked = (window.__asked || 0) + 1; return Promise.resolve("granted"); }
  }
  Notification.permission = ${JSON.stringify(permission)};
  window.Notification = Notification;
`;

/** Opens the page on a stubbed stream whose state `send` replaces. */
async function open(page: Page, initial: unknown, permission = "granted") {
  await page.addInitScript(stubs(permission));
  const stream = await stubStream(page, initial);
  await page.goto("/work.html");
  await expect(page.locator("section[aria-label]").first()).toBeVisible(); // the first state is in before a test sends the next
  return stream;
}
/** The list of what waits, under either of its names. */
const queue = (page: Page) => page.getByRole("region", { name: /^(Needs you|Waiting)$/ });
const rows = (page: Page) => queue(page).getByRole("button");
const sounds = (page: Page) => page.evaluate(() => (window as unknown as { __starts: number }).__starts);
const popups = (page: Page) =>
  page.evaluate(() => (window as unknown as { __notes: { title: string; body: string }[] }).__notes.map((n) => ({ title: n.title, body: n.body })));
const active = (page: Page) => page.evaluate(() => `${document.activeElement?.tagName}:${(document.activeElement as HTMLInputElement | null)?.value ?? ""}`);

const three = () =>
  town([
    house("zeta", [waiting("s1", "lead-1", NOW - 60_000, { needs: "permission" })]),
    house("alpha", [
      waiting("s2", "lead-2", NOW - 300_000, { needs: "stuck", reason: "rate limit" }),
      lead({ id: "s3", name: "lead-3", subagents: [{ id: "x1", name: "Explore-1", stage: "needs_you", activity: null, needs: "question", since: NOW - 120_000 }] }),
    ]),
  ]);

test("the_needs_you_list_has_every_waiting_character_cards_first_then_oldest_first_and_replaces_the_banner", async ({ page }) => {
  await open(page, three());
  await expect(rows(page)).toHaveCount(3);
  const text = await rows(page).allInnerTexts();
  // Cards first, oldest first: the question (2m) then the permission (1m); the 5m stuck one comes after them.
  expect(text[0]).toMatch(/Explore-1/);
  expect(text[0]).toMatch(/question/);
  expect(text[1]).toMatch(/zeta.*lead-1.*permission/s);
  expect(text[2]).toMatch(/alpha/);
  expect(text[2]).toMatch(/lead-2/);
  expect(text[2]).toMatch(/rate limit/);
  expect(text[2]).toMatch(/5\s?m/);
  await expect(page.getByText(/sessions? need you/i)).toHaveCount(0);

  await rows(page).nth(0).click();
  await expect(panel(page, "Explore-1")).toBeVisible();
});

test("space_opens_the_first_in_the_list_then_the_next_and_wraps_and_does_nothing_with_nothing_waiting", async ({ page }) => {
  const stream = await open(page, town([house("alpha", [lead({})])]));
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  stream.send(three());
  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  // Catches the jump firing on any other plain key.
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(panel(page, "Explore-1")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(panel(page, "lead-1")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(panel(page, "lead-2")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(panel(page, "Explore-1")).toBeVisible();
});

test("space_in_a_card_text_box_opens_nothing_and_is_text_and_a_new_card_or_waiting_character_leaves_focus_and_text_alone", async ({ page }) => {
  const plan = {
    id: "p1", lead: "b1", agent: null, kind: "plan", tool: "ExitPlanMode", input: { plan: "1. Do it" }, cwd: "/work/alpha", at: NOW - 1000,
    severity: { level: "medium", reason: "Funtown's rule: every plan is medium", source: "kind" },
  };
  const bg = waiting("b1", "bg-1", NOW - 1000, { kind: "background", shortId: "b1b1b1b1", needs: "plan", tty: null, termProgram: null });
  const stream = await open(page, town([house("alpha", [bg])], [plan]));
  // Keep planning opens the plan card's note box.
  await page.locator('section[aria-label="alpha"]').getByRole("radio", { name: "Keep planning" }).check();
  const box = page.locator('section[aria-label="alpha"]').getByRole("textbox").first();
  await box.click();
  await page.keyboard.type("ab");
  await page.keyboard.press("Space");
  await expect(box).toHaveValue("ab ");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  stream.send(town([house("alpha", [bg, waiting("s2", "lead-2", NOW)]), house("beta", [waiting("s3", "lead-3", NOW)])], [plan, { ...plan, id: "p2", at: NOW }]));
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByRole("status").getByText("lead-3 needs you")).toBeVisible();
  expect(await active(page)).toBe("TEXTAREA:ab ");
  await page.keyboard.type("c");
  await expect(box).toHaveValue("ab c");
  // Catches the jump key firing while the user types in a text box.
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a_character_that_joins_plays_the_sound_shows_the_toast_and_system_pop_up_and_both_open_its_panel", async ({ page }) => {
  const stream = await open(page, town([house("alpha", [waiting("s1", "lead-1", NOW - 5000)]), house("beta", [lead({ id: "s2", name: "lead-2" })])]));
  await expect(rows(page)).toHaveCount(1);
  await page.waitForTimeout(400); // the stream re-sends the same state a few times
  expect(await sounds(page)).toBe(0);
  expect(await popups(page)).toEqual([]);
  await expect(page.getByRole("status").getByText("needs you")).toHaveCount(0);

  stream.send(town([house("alpha", [waiting("s1", "lead-1", NOW - 5000)]), house("beta", [waiting("s2", "lead-2", NOW, { needs: "permission" })])]));
  const toast = page.getByRole("status").getByText("lead-2 needs you");
  await expect(toast).toBeVisible();
  await expect(page.getByRole("status")).toContainText("beta: permission");
  await expect.poll(() => sounds(page)).toBeGreaterThan(0);
  expect(await popups(page)).toEqual([{ title: "lead-2 needs you", body: "beta: permission" }]);
  expect(await active(page)).toMatch(/^BODY/);

  await toast.click();
  await expect(panel(page, "lead-2")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __notes: { click(): void }[] }).__notes[0].click());
  await expect(panel(page, "lead-2")).toBeVisible();
});

test("a_character_whose_since_changes_joins_again_and_one_that_stays_the_same_does_not", async ({ page }) => {
  const stream = await open(page, town([house("alpha", [lead({})])]));
  stream.send(town([house("alpha", [waiting("s1", "lead-1", NOW)])]));
  await expect.poll(() => popups(page).then((p) => p.length)).toBe(1);
  await page.waitForTimeout(400);
  expect(await popups(page)).toHaveLength(1);
  stream.send(town([house("alpha", [waiting("s1", "lead-1", NOW + 5000, { needs: "permission" })])]));
  await expect.poll(() => popups(page).then((p) => p.length)).toBe(2);
});

test("the_toast_goes_after_8_seconds", async ({ page }) => {
  await page.clock.install();
  const stream = await open(page, town([house("alpha", [lead({})])]));
  stream.send(town([house("alpha", [waiting("s1", "lead-1", NOW)])]));
  await page.clock.runFor(200);
  await expect(page.getByRole("status").getByText("lead-1 needs you")).toBeVisible();
  await page.clock.runFor(7000);
  await expect(page.getByRole("status").getByText("lead-1 needs you")).toBeVisible();
  await page.clock.runFor(2000);
  await expect(page.getByRole("status").getByText("lead-1 needs you")).toHaveCount(0);
});

test("mute_silences_the_sound_not_the_toast_and_is_still_on_after_a_reload", async ({ page }) => {
  const stream = await open(page, town([house("alpha", [lead({})])]));
  await page.getByRole("button", { name: /^mute$/i }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: /^unmute$/i })).toBeVisible();

  stream.send(town([house("alpha", [waiting("s1", "lead-1", NOW)])]));
  await expect(page.getByRole("status").getByText("lead-1 needs you")).toBeVisible();
  await page.waitForTimeout(300);
  expect(await sounds(page)).toBe(0);
});

test("the_pop_up_button_asks_for_permission_only_when_clicked_and_nothing_is_shown_without_it", async ({ page }) => {
  const stream = await open(page, town([house("alpha", [lead({})])]), "default");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __asked?: number }).__asked ?? 0)).toBe(0);
  stream.send(town([house("alpha", [waiting("s1", "lead-1", NOW)])]));
  await expect(page.getByRole("status").getByText("lead-1 needs you")).toBeVisible();
  expect(await popups(page)).toEqual([]);

  await page.getByRole("button", { name: /pop-?ups?|notifications?/i }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __asked?: number }).__asked ?? 0)).toBe(1);
});

test("a_state_from_a_restarted_server_shows_a_reload_banner_and_the_same_server_does_not", async ({ page }) => {
  // Catches a page left with a stale token after a restart, whose terminals and answers fail without a word.
  const stream = await open(page, { ...town([house("alpha", [lead({})])]), started: 1 });
  stream.send({ ...town([house("alpha", [waiting("s1", "lead-1", NOW)])]), started: 1 });
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText(/Funtown restarted/)).toHaveCount(0);

  stream.send({ ...town([house("alpha", [lead({})])]), started: 2 });
  await expect(page.getByRole("alert").filter({ hasText: "Funtown restarted" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reload" })).toBeVisible();
});

const resting = (id: string, name: string, since: number) => waiting(id, name, since, { needs: "turn ended" });
const limited = (id: string, name: string, since: number) => waiting(id, name, since, { needs: "stuck", reason: "rate limit" });

test("a_resting_lead_and_a_rate_limited_one_join_the_list_last_without_a_toast_a_sound_or_a_pop_up", async ({ page }) => {
  const stream = await open(page, town([house("alpha", [lead({})])]));
  stream.send(
    town([
      house("alpha", [lead({}), resting("s2", "lead-2", NOW - 600_000), limited("s3", "lead-3", NOW - 300_000)]),
      house("beta", [waiting("s4", "lead-4", NOW, { needs: "permission" })]),
    ]),
  );
  // The loud one comes first although it waited least; a rate limit comes before a resting lead.
  await expect(rows(page)).toHaveCount(3);
  const text = await rows(page).allInnerTexts();
  expect(text[0]).toMatch(/lead-4/);
  expect(text[1]).toMatch(/lead-3/);
  expect(text[2]).toMatch(/lead-2/);
  await expect(page.getByRole("status").getByText("lead-4 needs you")).toBeVisible();
  await expect.poll(() => sounds(page)).toBeGreaterThan(0);
  expect(await popups(page)).toEqual([{ title: "lead-4 needs you", body: "beta: permission" }]);
  await expect(page.getByRole("status").getByText(/lead-[23] needs you/)).toHaveCount(0);

  // Quiet rows are drawn quieter than the loud one.
  const style = (row: number) =>
    rows(page).nth(row).evaluate((el) => ({ size: parseFloat(getComputedStyle(el).fontSize), colour: getComputedStyle(el.querySelector(".need")!).color }));
  const [loud, rate, rest] = [await style(0), await style(1), await style(2)];
  expect(rate.size).toBeLessThan(loud.size);
  expect(rest.size).toBeLessThan(loud.size);
  expect(rate.colour).not.toBe(loud.colour);
  expect(rest.colour).not.toBe(loud.colour);
});

test("a_resting_lead_that_starts_asking_alerts_then_and_one_that_stays_resting_never_does", async ({ page }) => {
  const stream = await open(page, town([house("alpha", [resting("s1", "lead-1", NOW - 5000)])]));
  stream.send(town([house("alpha", [resting("s1", "lead-1", NOW - 5000), resting("s2", "lead-2", NOW)])]));
  await expect(rows(page)).toHaveCount(2);
  await page.waitForTimeout(400);
  expect(await sounds(page)).toBe(0);
  expect(await popups(page)).toEqual([]);

  stream.send(town([house("alpha", [waiting("s1", "lead-1", NOW + 10, { needs: "question" }), resting("s2", "lead-2", NOW)])]));
  await expect(page.getByRole("status").getByText("lead-1 needs you")).toBeVisible();
  expect(await popups(page)).toEqual([{ title: "lead-1 needs you", body: "alpha: question" }]);
  await expect(page.getByRole("status").getByText("lead-2 needs you")).toHaveCount(0);
});

test("a_resting_lead_stays_at_its_house_in_the_town_and_raises_no_toast_while_an_asker_does", async ({ page }) => {
  await page.addInitScript(stubs("granted"));
  const stream = await stubStream(page, town([house("alpha", [lead({ id: "s2", name: "rester" })])]));
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.goto("/");
  await expect(page.locator("canvas")).toHaveCount(1);
  // Only a change alerts, and the stream can open after the canvas shows: change the town once its first frame has arrived.
  await expect(page.getByRole("button", { name: /^rester, alpha, lead, working/ })).toBeVisible();
  stream.send(
    town([house("alpha", [waiting("s1", "asker", NOW - 1000, { needs: "permission" }), waiting("s2", "rester", NOW, { needs: "turn ended", letter: NOW })])]),
  );
  // The town's hidden list keeps the resting lead in its house; only the asker is loud.
  await expect(page.getByRole("button", { name: /rester, alpha, lead, finished \d+s ago/ })).toBeVisible();
  await expect(page.getByRole("status").getByText("asker needs you")).toBeVisible();
  await expect(page.getByRole("status").getByText("rester needs you")).toHaveCount(0);
  expect(await popups(page)).toEqual([{ title: "asker needs you", body: "alpha: permission" }]);
});

test("a_terminal_only_ask_is_a_grey_row_that_says_terminal_only_with_its_need_and_the_town_list_says_it_after_the_role_and_space_opens_it", async ({ page }) => {
  // Catches a marked ask drawn as loud, the word "terminal" on its row, and the town's list missing the word.
  const asking = (over: Record<string, unknown> = {}) => waiting("s1", "lead-1", NOW - 60_000, { needs: "question", terminalOnly: true, ...over });
  const stream = await open(page, town([house("alpha", [lead({ terminalOnly: true })]), house("beta", [lead({ id: "s2", name: "lead-2" })])]));
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  // Only a change alerts: both ask once the page is up.
  stream.send(town([house("alpha", [asking()]), house("beta", [waiting("s2", "lead-2", NOW + 10, { needs: "permission" })])]));
  await expect(rows(page)).toHaveCount(2);
  // The loud ask comes first and the marked one after it, in grey with its need.
  const style = (row: number) =>
    rows(page).nth(row).evaluate((el) => ({ size: parseFloat(getComputedStyle(el).fontSize), colour: getComputedStyle(el.querySelector(".need")!).color }));
  const [loud, quiet] = [await style(0), await style(1)];
  expect(await rows(page).nth(0).innerText()).toMatch(/lead-2/);
  expect(await rows(page).nth(1).innerText()).toMatch(/lead-1[\s\S]*question/);
  expect(quiet.size).toBeLessThan(loud.size);
  expect(quiet.colour).not.toBe(loud.colour);
  expect(await rows(page).nth(1).innerText()).toMatch(/terminal-only/);
  expect(await rows(page).nth(0).innerText()).not.toMatch(/terminal-only/);
  // The house's own row says terminal-only where it says terminal, and keeps the need.
  const row = page.getByRole("button", { name: /^lead-1, terminal-only, / });
  await expect(row).toBeVisible();
  await expect(row).toContainText("terminal-only");
  await expect(row).toContainText("waiting in its terminal: question");
  await expect(page.getByRole("button", { name: /^lead-2, terminal, / })).toBeVisible();
  // Only the loud ask's house and row are marked as needing me.
  const section = (project: string) => page.locator(`section.house[aria-label="${project}"]`);
  await expect(section("alpha")).not.toHaveClass(/needs_you/);
  await expect(section("beta")).toHaveClass(/needs_you/);
  await expect(row).not.toHaveClass(/needs_you/);
  // Only the loud ask chimed and toasted.
  await expect(page.getByRole("status").getByText("lead-2 needs you")).toBeVisible();
  await expect(page.getByRole("status").getByText("lead-1 needs you")).toHaveCount(0);
  expect(await popups(page)).toEqual([{ title: "lead-2 needs you", body: "beta: permission" }]);

  // With only the marked ask left, Space reaches it.
  stream.send(town([house("alpha", [asking()])]));
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await page.keyboard.press("Space");
  await expect(panel(page, "lead-1")).toContainText("waiting in its terminal: question");
  await expect(panel(page, "lead-1").locator(".dot").first()).toHaveClass(/quiet/);

  // Stuck is as loud as any.
  stream.send(town([house("alpha", [asking({ needs: "stuck", reason: "loop" })])]));
  await expect(panel(page, "lead-1")).toContainText("waiting for you: stuck");
  await expect(section("alpha")).toHaveClass(/needs_you/);
  await expect(section("alpha").locator(".character").filter({ hasText: "lead-1" })).toHaveClass(/needs_you/);

  // The town's hidden list adds the word after the role and keeps the need.
  stream.send(town([house("alpha", [asking()])]));
  await page.goto("/");
  await expect(page.locator("canvas")).toHaveCount(1);
  await expect(page.getByRole("list", { name: "Town" }).getByRole("button", { name: /^lead-1, alpha, lead, terminal-only, needs you: question/ })).toBeVisible();
});

const RED = "rgb(211, 47, 47)";
const section = (page: Page, project: string) => page.locator(`section.house[aria-label="${project}"]`);
const rowIn = (page: Page, project: string, name: string) => section(page, project).locator(".character").filter({ hasText: name });
const box = (page: Page) => page.locator("section.needs-list");
const colour = (of: Locator, property: "border-top-color" | "background-color" | "color") =>
  of.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property);
/** Passes when the house's border, the row and its dot are not red. */
async function quietRow(page: Page, project: string, name: string) {
  await expect(rowIn(page, project, name)).toHaveClass(/(^| )quiet( |$)/);
  await expect(section(page, project)).not.toHaveClass(/needs_you/);
  expect(await colour(rowIn(page, project, name).locator(".stage"), "color")).not.toBe(RED);
  expect(await colour(rowIn(page, project, name).locator(".dot"), "background-color")).not.toBe(RED);
}

test("a_finished_lead_is_a_grey_row_saying_finished_with_its_age_and_an_ask_in_its_house_turns_row_house_and_box_red", async ({ page }) => {
  // Catches red that means nothing: a finished turn looking like an ask, in the row, the house, the panel or the box.
  const finished = waiting("s1", "lead-1", NOW - 300_000, { needs: "turn ended" });
  const stream = await open(page, town([house("alpha", [finished])]));
  await quietRow(page, "alpha", "lead-1");
  await expect(rowIn(page, "alpha", "lead-1").locator(".stage")).toHaveText("finished");
  await expect(rowIn(page, "alpha", "lead-1").locator(".activity")).toHaveText(/^finished 5m ago$/);
  await expect(page.getByRole("button", { name: "lead-1, terminal, finished" })).toBeVisible();

  const waitingBox = page.getByRole("region", { name: "Waiting" });
  await expect(waitingBox.getByRole("heading")).toHaveText("Waiting Space: next");
  await expect(waitingBox.getByRole("button")).toHaveText(/lead-1\s+finished\s*5m/);
  expect(await colour(box(page), "border-top-color")).not.toBe(RED);
  expect(await colour(box(page).getByRole("heading"), "color")).not.toBe(RED);

  await page.keyboard.press("Space");
  await expect(panel(page, "lead-1")).toContainText("finished 5m ago");
  await expect(panel(page, "lead-1")).not.toContainText(/needs you|turn ended/);
  await page.keyboard.press("Escape");

  stream.send(town([house("alpha", [finished, waiting("s2", "lead-2", NOW, { needs: "permission" })])]));
  await expect(page.getByRole("region", { name: "Needs you" })).toBeVisible();
  await expect(section(page, "alpha")).toHaveClass(/needs_you/);
  await expect(rowIn(page, "alpha", "lead-2")).toHaveClass(/needs_you/);
  await expect(rowIn(page, "alpha", "lead-1")).not.toHaveClass(/needs_you/);
  expect(await colour(box(page), "border-top-color")).toBe(RED);
  expect(await colour(box(page).getByRole("heading"), "color")).toBe(RED);
});

test("a_burning_house_has_the_red_border_and_a_rate_limited_lead_is_a_grey_row_that_keeps_its_words", async ({ page }) => {
  // Catches a fire quieter than a finished turn, and a rate limit still red in the rows.
  await open(page, town([
    withPrs("alpha", [waiting("s1", "lead-1", NOW, { needs: "turn ended" })], [red(12)]),
    house("beta", [limited("s2", "lead-2", NOW)]),
  ]));
  await expect(section(page, "alpha")).toHaveClass(/needs_you/);
  expect(await colour(section(page, "alpha"), "border-top-color")).toBe(RED);
  await quietRow(page, "beta", "lead-2");
  await expect(rowIn(page, "beta", "lead-2")).toContainText("needs you");
  await expect(rowIn(page, "beta", "lead-2")).toContainText("waiting for you: stuck");
});

test("the_resting_queen_is_listed_nowhere_and_space_never_goes_to_her_while_her_house_stays", async ({ page }) => {
  // Catches Space taking me to the Queen when she needs nothing.
  const queen = (over: Record<string, unknown>) => waiting("st1", "steward", NOW, { steward: true, kind: "background", shortId: "st1short", ...over });
  const stream = await open(page, town([house("steward", [queen({ needs: "turn ended" })])]));
  await quietRow(page, "steward", "steward");
  await expect(box(page)).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  stream.send(town([house("steward", [queen({ needs: "permission" })])]));
  await expect(rows(page)).toHaveCount(1);
  await expect(section(page, "steward")).toHaveClass(/needs_you/);
});
