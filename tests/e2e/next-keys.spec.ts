import { expect, test, type Page, type Route } from "@playwright/test";
import { settle } from "./briefs.ts";
import { fresh, note, pr, settledTown, stubStream, town, waiting } from "./stream.ts";

// The keys of the What next pane on a stubbed State: Enter starts the recommended step, else says why; a pick puts the
// keyboard in the first empty blank; Cmd+Enter starts from any field. The page's clock is paused once the pane is open, so
// the 1 s arm, the 1.5 s undo window and the key line's 4 s pass only on `clock.runFor`.

const DAY = 86_400_000;
const BUILD = { label: "Build one ticket", prompt: "Build {spec} ticket {ticket}", phases: ["Build"] };
const LEAD = { label: "Plan it", prompt: "Plan {topic}", where: "house" };
const PLAIN = { label: "Plain step", prompt: "Do the plain thing" };
const FILE = "/r/recipes.json";

/** House "alpha" whose phase file, a minute old, names "Build one ticket" with both blanks filled; `over` is laid on the step, `more` on the house. */
const ready = (over: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({
  phase: { phase: "build", at: Date.now() - 60_000 },
  next: { recipe: "Build one ticket", blanks: { spec: "keys", ticket: "06" }, at: Date.now() - 60_000, ...over },
  recommended: {},
  ...more,
});
/** The same with the blank `ticket` left to the user. */
const left = (more: Record<string, unknown> = {}) => ready({ blanks: { spec: "keys" } }, more);
const alpha = (over: Record<string, unknown>) => ({ project: "alpha", cwd: "/work/alpha", leads: [], ...over });

/** The work view with `over` as house alpha and the recipes `list` (null: they can't be read), its starts held unanswered. */
async function open(page: Page, over: Record<string, unknown>, list: object[] | null = [PLAIN, BUILD, LEAD], extra: unknown[] = []) {
  const bodies: Record<string, unknown>[] = [];
  const held: Route[] = [];
  const recipes: Route[] = [];
  let hold = false;
  const answer = (r: Route) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(list ? { recipes: list, file: FILE } : { recipes: [], problem: "It isn't JSON.", file: FILE }) });
  const stream = await stubStream(page, town([alpha(over), ...extra]));
  await page.route("**/recipes", (r) => (hold ? void recipes.push(r) : answer(r)));
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route(/\/(runs|sessions)$/, (r) => {
    bodies.push(r.request().postDataJSON());
    held.push(r);
  });
  await page.clock.install();
  return {
    bodies,
    held,
    send: (o: Record<string, unknown>) => stream.send(town([alpha(o), ...extra])),
    holdRecipes: () => void (hold = true),
    giveRecipes: () => Promise.all(recipes.splice(0).map(answer)),
  };
}
const pause = async (page: Page) => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
const pane = (page: Page) => page.getByRole("dialog", { name: "What next" });
const nextButton = (page: Page) => page.locator('section[aria-label="alpha"]').getByRole("button", { name: "Next step..." });
/** Opens the pane on the work view and stops the clock before its row's second has passed. */
async function openPane(page: Page, over: Record<string, unknown>, list?: object[] | null, extra?: unknown[]) {
  const all = await open(page, over, list, extra);
  await page.goto("/work.html");
  await expect(nextButton(page)).toBeVisible();
  await pause(page);
  await nextButton(page).click();
  await expect(pane(page)).toContainText(`From ${FILE}`);
  return all;
}
const row = (page: Page, label: string) => pane(page).getByRole("listitem").filter({ has: page.getByRole("button", { name: label }) });
const step = (page: Page) => row(page, "Build one ticket");
const field = (page: Page, name: string) => pane(page).getByRole("textbox", { name, exact: true });
const prompt = (page: Page) => pane(page).getByRole("textbox", { name: "Prompt" });
const start = (page: Page) => pane(page).locator(".start");
const line = (page: Page) => pane(page).locator(".keyline");
const sending = (page: Page) => pane(page).locator(".sending");
/** What Enter does once the row has shown for its second: the undo window opens. */
async function enter(page: Page) {
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(sending(page)).toHaveText("Starting Build one ticket... Esc to undo");
}
/** Passes when nothing starts, not even after the undo window. */
async function startsNothing(page: Page, bodies: unknown[]) {
  await page.clock.runFor(1500);
  await settle(page);
  expect(bodies).toEqual([]);
}
const NAMED = { cwd: "/work/alpha", prompt: "Build keys ticket 06", where: "run", recipe: "Build one ticket", step: { row: "recommended", sent: "named", blanks: { spec: "keys", ticket: "06" } } };

test("n_then_enter_starts_the_step_after_its_second_and_the_undo_window", async ({ page }) => {
  // Catches a step that arrives under a key press being started by it, and a start with no time to stop it.
  const { bodies } = await open(page, ready());
  await page.goto("/");
  await settledTown(page);
  await page.keyboard.press("ArrowLeft");
  await pause(page);
  await page.keyboard.press("n");
  await expect(pane(page)).toBeFocused();
  await expect(start(page)).toBeEnabled();
  await page.clock.runFor(999);
  await expect(start(page).locator("kbd")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("One moment: Enter starts this a second after it shows.");
  await expect(sending(page)).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(start(page).locator("kbd")).toHaveText("Enter");
  await expect(step(page).locator(".wait")).toHaveText("Enter starts it");
  await page.keyboard.press("Enter");
  await expect(sending(page)).toHaveText("Starting Build one ticket... Esc to undo");
  await expect(start(page)).toHaveCount(0);
  await page.clock.runFor(1499);
  await settle(page);
  expect(bodies).toEqual([]);
  await page.clock.runFor(1);
  await expect.poll(() => bodies).toEqual([NAMED]);
  await expect(step(page)).toContainText("Starting...");
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("");
  await startsNothing(page, bodies.slice(1));
});

test("opened_by_keyboard_enter_starts_the_step_and_does_not_press_the_button_again", async ({ page }) => {
  const { bodies } = await open(page, ready());
  await page.goto("/work.html");
  await nextButton(page).focus();
  await pause(page);
  await page.keyboard.press("Enter");
  await expect(start(page)).toBeEnabled();
  await enter(page);
  await page.clock.runFor(1500);
  await expect.poll(() => bodies).toEqual([NAMED]);
});

test("esc_in_the_window_stops_the_start_and_leaves_the_pane", async ({ page }) => {
  const { bodies } = await openPane(page, ready());
  await enter(page);
  await page.keyboard.press("Escape");
  await expect(start(page)).toBeVisible();
  await expect(line(page)).toHaveText("");
  await startsNothing(page, bodies);
  await expect(pane(page)).toBeVisible();
});

test("space_in_the_window_sends_at_once_and_opens_nothing_else", async ({ page }) => {
  const asks = { project: "beta", cwd: "/work/beta", leads: [waiting("s9", "asker", 1)] };
  const { bodies } = await openPane(page, ready(), undefined, [asks]);
  await enter(page);
  await page.keyboard.press("Space");
  await expect.poll(() => bodies).toEqual([NAMED]);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(pane(page)).toBeVisible();
});

test("other_keys_in_the_window_do_nothing_and_none_is_kept_for_the_new_lead", async ({ page }) => {
  // Catches L leaving the page, ? covering the pane, a digit picking, and typed keys sent to the lead that starts.
  const sent: string[] = [];
  await page.routeWebSocket(/\/term/, (ws) => {
    ws.onMessage((m) => {
      const { t, d } = JSON.parse(String(m)) as { t: string; d?: string };
      if (t === "in") sent.push(d!);
    });
    ws.send(JSON.stringify({ t: "out", d: "\x1b[?2004h" })); // as Claude does once it reads keys
  });
  const { bodies, held, send } = await openPane(page, ready({ recipe: "Plan it", blanks: { topic: "keys" } }));
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(sending(page)).toHaveText("Starting Plan it... Esc to undo");
  for (const key of ["Enter", "1", "2", "0", "?", "m", "l", "x"]) await page.keyboard.press(key);
  await expect(sending(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(line(page)).toHaveText("");
  await page.clock.runFor(1500);
  await expect.poll(() => bodies.length).toBe(1);
  await page.keyboard.type("yes");
  await held[0].fulfill({ status: 201, body: JSON.stringify({ id: "abcd1234" }) });
  await expect(pane(page)).toHaveCount(0);
  send(ready({}, { leads: [fresh()] }));
  await expect(page.locator(".terminal textarea")).toBeFocused();
  await page.clock.runFor(3000);
  await expect.poll(() => sent.join("")).toBe("\x1b[200~yes\x1b[201~");
});

test("cmd_enter_in_a_field_in_the_window_sends_at_once_and_once", async ({ page }) => {
  const { bodies } = await openPane(page, ready());
  await enter(page);
  await field(page, "spec").focus();
  await page.keyboard.press("Meta+Enter");
  await expect.poll(() => bodies).toEqual([NAMED]);
  await expect(sending(page)).toHaveCount(0);
  await startsNothing(page, bodies.slice(1));
});

const NOT_STARTED = "Not started: the row changed.";
for (const [what, act] of [
  ["another_pick", (page) => pane(page).getByRole("button", { name: "Plain step" }).click()],
  ["a_typed_field", (page) => field(page, "spec").fill("other")],
  ["another_model", (page) => pane(page).getByLabel("Run on").selectOption("haiku")],
  ["a_changed_step", (_page, send) => send(ready({ blanks: { spec: "keys", ticket: "07" } }))],
  ["a_step_no_longer_named", (_page, send) => send(ready({}, { next: undefined, recommended: undefined }))],
] as [string, (page: Page, send: (o: Record<string, unknown>) => void) => unknown][]) {
  test(`${what}_in_the_window_stops_the_start_and_says_so`, async ({ page }) => {
    const { bodies, send } = await openPane(page, ready());
    await enter(page);
    await act(page, send);
    await expect(line(page)).toHaveText(NOT_STARTED);
    await expect(sending(page)).toHaveCount(0);
    await startsNothing(page, bodies);
  });
}

test("closing_the_pane_in_the_window_stops_the_start_and_says_nothing", async ({ page }) => {
  const { bodies } = await openPane(page, ready());
  await enter(page);
  await pane(page).getByRole("button", { name: "Close" }).click();
  await startsNothing(page, bodies);
  await expect(note(page, "alpha")).toHaveCount(0);
});

for (const [what, recommended, tag, words] of [
  ["on_its_way_from_another_page", { starting: true }, "Starting...", ""],
  ["started_from_another_page", { started: Date.now() }, "started just now", "You started this step just now. Click Start to start it again."],
] as const) {
  test(`a_step_${what}_in_the_window_is_not_started_at_its_end`, async ({ page }) => {
    const { bodies, send } = await openPane(page, ready());
    await enter(page);
    // The why comes with it, so the page shows when the State is in.
    send(ready({ why: "Seen." }, { recommended: "started" in recommended ? { started: await page.evaluate(() => Date.now()) } : recommended }));
    await expect(step(page)).toContainText("Seen.");
    await startsNothing(page, bodies);
    await expect(step(page)).toContainText(tag);
    await expect(line(page)).toHaveText(words);
    await expect(sending(page)).toHaveCount(0);
  });
}

test("with_the_key_sheet_or_another_pane_over_the_pane_enter_starts_nothing", async ({ page }) => {
  // Catches a start under a sheet, one whose window the sheet came over, and an Enter cap that promises it.
  const { bodies } = await openPane(page, ready());
  await page.clock.runFor(1000);
  await expect(start(page).locator("kbd")).toHaveCount(1);
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Key sheet" })).toBeVisible();
  await expect(start(page).locator("kbd")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(sending(page)).toHaveCount(0);
  await startsNothing(page, bodies);
  await page.keyboard.press("Escape");
  await expect(start(page).locator("kbd")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(sending(page)).toBeVisible();
  await page.getByRole("button", { name: "Key sheet" }).evaluate((b: HTMLElement) => b.click());
  await expect(page.getByRole("dialog", { name: "Key sheet" })).toBeVisible();
  await startsNothing(page, bodies);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Morning", exact: true }).evaluate((b: HTMLElement) => b.click());
  await expect(page.getByRole("dialog", { name: "Morning" })).toBeVisible();
  await expect(pane(page)).toBeVisible();
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await startsNothing(page, bodies);
});

test("enter_with_no_step_to_start_says_why_for_4_s", async ({ page }) => {
  await openPane(page, ready({}, { next: undefined, recommended: undefined }));
  await page.keyboard.press("2"); // another row is open: that there is no next step comes first
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("There is no next step to start.");
  await page.clock.runFor(3999);
  await expect(line(page)).toHaveText("There is no next step to start.");
  await page.clock.runFor(1);
  await expect(line(page)).toHaveText("");
});

test("enter_before_the_recipes_are_read_starts_nothing_and_after_them_waits_its_second", async ({ page }) => {
  const { bodies, holdRecipes, giveRecipes } = await open(page, ready());
  holdRecipes();
  await page.goto("/work.html");
  await expect(nextButton(page)).toBeVisible();
  await pause(page);
  await nextButton(page).click();
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("One moment: reading your recipes.");
  await giveRecipes();
  await expect(start(page)).toBeEnabled();
  await expect(pane(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("One moment: Enter starts this a second after it shows.");
  await startsNothing(page, bodies);
});

test("enter_on_recipes_that_cant_be_read_says_so", async ({ page }) => {
  await openPane(page, ready(), null);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("Your recipes couldn't be read: the note below says why.");
});

test("enter_on_a_label_that_matches_no_recipe_names_it", async ({ page }) => {
  await openPane(page, ready({ recipe: "Build two" }, { recommended: undefined }));
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText('No step is picked: "Build two" isn\'t in your recipes file.');
});

test("enter_with_another_row_open_starts_neither", async ({ page }) => {
  const { bodies } = await openPane(page, ready());
  await page.keyboard.press("2");
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("Enter starts only the recommended step. Click Start, or press Cmd+Enter in a field.");
  await expect(step(page).locator(".wait")).toHaveCount(0);
  await expect(row(page, "Plain step").locator(".wait")).toHaveText("Cmd+Enter in a field starts too");
  await startsNothing(page, bodies);
});

test("a_held_row_is_started_by_click_only", async ({ page }) => {
  const { bodies, send } = await openPane(page, ready());
  await field(page, "spec").focus();
  send(ready({ recipe: "Plain step", blanks: undefined }));
  await expect(step(page).locator(".wait")).toHaveText("Click Start to start it");
  const changed = "The next step has changed. Close and open this pane to see it.";
  await page.keyboard.press("Meta+Enter");
  await expect(line(page)).toHaveText(changed);
  await page.clock.runFor(4000);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText(changed);
  await startsNothing(page, bodies);
  await start(page).click();
  await expect.poll(() => bodies.length).toBe(1);
});

test("an_old_step_is_started_by_click_only", async ({ page }) => {
  const { bodies } = await openPane(page, ready({ at: Date.now() - 6 * DAY - 60_000 }));
  const old = "This step is from a phase file 6 days old. Click Start to start it.";
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText(old);
  await page.clock.runFor(4000);
  await prompt(page).press("Meta+Enter");
  await expect(line(page)).toHaveText(old);
  await expect(start(page).locator("kbd")).toHaveCount(0);
  await startsNothing(page, bodies);
  await start(page).click();
  await expect.poll(() => bodies.length).toBe(1);
});

test("a_started_step_says_when_folded_and_open_and_1_opens_it", async ({ page }) => {
  const { bodies } = await openPane(page, ready({}, { recommended: { started: Date.now() - 5 * 60_000 - 5_000 } }));
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("You started this step 5 min ago. Press 1 to open it.");
  await expect(start(page)).toHaveCount(0);
  await page.keyboard.press("1");
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  const again = "You started this step 5 min ago. Click Start to start it again.";
  await expect(line(page)).toHaveText(again);
  await page.clock.runFor(4000);
  await prompt(page).press("Meta+Enter");
  await expect(line(page)).toHaveText(again);
  await startsNothing(page, bodies);
});

test("a_folded_ready_step_is_opened_by_the_first_enter_and_started_by_one_a_second_later", async ({ page }) => {
  const started = { recommended: { started: Date.now() } };
  const { bodies, send } = await openPane(page, ready({}, started));
  await pane(page).getByRole("button", { name: "Build one ticket" }).evaluate((b: HTMLElement) => b.focus()); // touched, and still folded
  send(ready());
  await expect(step(page)).toContainText("next step");
  await expect(start(page)).toHaveCount(0);
  await page.locator(":focus").evaluate((b: HTMLElement) => b.blur());
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("Opened. Enter starts it a second from now.");
  await expect(start(page)).toBeEnabled();
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("One moment: Enter starts this a second after it shows.");
  await enter(page);
  await page.clock.runFor(1500);
  await expect.poll(() => bodies).toEqual([NAMED]);
});

test("untouched_a_step_that_turns_ready_and_another_step_each_wait_their_own_second", async ({ page }) => {
  // Catches a second that ran for one step counting for the next.
  const { bodies, send } = await openPane(page, ready({}, { recommended: { started: Date.now() } }));
  await page.clock.runFor(1000);
  send(ready());
  await expect(start(page)).toBeEnabled();
  const moment = "One moment: Enter starts this a second after it shows.";
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText(moment);
  await page.clock.runFor(4000);
  await expect(start(page).locator("kbd")).toHaveCount(1);
  send(ready({ blanks: { spec: "keys", ticket: "07" } }));
  await expect(prompt(page)).toHaveValue("Build keys ticket 07");
  await expect(start(page).locator("kbd")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText(moment);
  await startsNothing(page, bodies);
});

test("a_blank_left_takes_the_keyboard_by_enter_1_and_cmd_enter_and_esc_then_enter_starts", async ({ page }) => {
  const { bodies } = await openPane(page, left());
  const fill = "Fill ticket first. The keyboard goes to that field.";
  await expect(step(page).locator(".wait")).toHaveText("Fill ticket first, then Enter starts it");
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText(fill);
  await expect(field(page, "ticket")).toBeFocused();
  await page.keyboard.press("Enter"); // in a field it never starts
  await page.keyboard.press("Escape");
  await page.keyboard.press("1");
  await expect(field(page, "ticket")).toBeFocused();
  await page.clock.runFor(4000);
  await field(page, "spec").press("Meta+Enter");
  await expect(line(page)).toHaveText(fill);
  await expect(field(page, "ticket")).toBeFocused();
  await page.keyboard.type("06");
  await page.clock.runFor(1000);
  await expect(start(page).locator("kbd")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await startsNothing(page, bodies);
  await expect(sending(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(start(page).locator("kbd")).toHaveCount(0); // the second starts again when the field is left
  await enter(page);
  await page.clock.runFor(1500);
  await expect.poll(() => bodies.map((b) => b.step)).toEqual([{ row: "recommended", sent: "filled", blanks: { spec: "keys", ticket: "06" } }]);
});

test("a_blank_left_in_a_prompt_edited_by_hand_is_selected_there", async ({ page }) => {
  const { bodies } = await openPane(page, left());
  await prompt(page).fill("Now build {ticket}, please");
  const selected = () => prompt(page).evaluate((t: HTMLTextAreaElement) => (document.activeElement === t ? t.value.slice(t.selectionStart, t.selectionEnd) : null));
  const words = "Fill {ticket} in the prompt first.";
  for (const key of ["1", "Enter", "Meta+Enter"]) {
    if (key === "Meta+Enter") await pane(page).getByLabel("Run on").focus();
    else await page.keyboard.press("Escape");
    await page.keyboard.press(key);
    await expect(line(page)).toHaveText(words);
    expect(await selected(), key).toBe("{ticket}");
    await page.clock.runFor(4000);
  }
  await startsNothing(page, bodies);
  await prompt(page).fill("  ");
  await page.keyboard.press("Meta+Enter");
  await expect(line(page)).toHaveText("Write a prompt first.");
  await page.clock.runFor(4000);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("Write a prompt first.");
  await startsNothing(page, bodies);
});

test("a_pick_puts_the_keyboard_in_the_rows_first_empty_blank_and_without_one_on_the_pane", async ({ page }) => {
  await openPane(page, ready());
  await page.keyboard.press("3");
  await expect(field(page, "topic")).toBeFocused();
  await page.keyboard.press("2"); // typed, no pick
  await expect(field(page, "topic")).toHaveValue("2");
  await page.keyboard.press("Escape");
  await page.keyboard.press("2");
  await expect(prompt(page)).toHaveValue("Do the plain thing");
  await expect(pane(page)).toBeFocused();
  await pane(page).getByRole("button", { name: "Plan it" }).click();
  await expect(field(page, "topic")).toBeFocused();
});

test("cmd_enter_starts_from_every_field_and_does_nothing_in_a_composition", async ({ page }) => {
  const { bodies, held } = await openPane(page, ready());
  for (const [i, from] of [field(page, "spec"), prompt(page), pane(page).getByLabel("Run on"), pane(page).getByLabel("Agents on")].entries()) {
    await from.focus();
    await from.evaluate((el) => void el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", metaKey: true, isComposing: true, bubbles: true })));
    await settle(page);
    expect(bodies.length).toBe(i);
    await page.keyboard.press("Meta+Enter");
    await expect.poll(() => bodies.length).toBe(i + 1);
    await held[i].fulfill({ status: 500, body: "no login" });
    await expect(step(page).getByRole("alert")).toHaveText("no login");
  }
  await page.keyboard.press("Escape");
  await page.keyboard.press("0");
  await pane(page).getByLabel("Agents on").press("Meta+Enter");
  await expect.poll(() => bodies.at(-1)).toEqual({ cwd: "/work/alpha", step: { row: "own" } });
});

test("cmd_enter_starts_nothing_while_a_start_is_on_its_way_from_another_page", async ({ page }) => {
  const { bodies } = await openPane(page, ready({}, { recommended: { starting: true } }));
  await prompt(page).press("Meta+Enter");
  await page.keyboard.press("Escape");
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("");
  await expect(sending(page)).toHaveCount(0);
  await startsNothing(page, bodies);
});

test("on_a_focused_button_enter_presses_that_button", async ({ page }) => {
  const { bodies } = await openPane(page, ready({}, { parcels: [pr(13)] }));
  await page.clock.runFor(1000);
  await pane(page).getByRole("button", { name: "Close" }).focus();
  await expect(start(page).locator("kbd")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(pane(page)).toHaveCount(0);
  await startsNothing(page, bodies);
});

test("a_house_with_no_phase_file_says_nothing_on_enter_and_the_blank_and_empty_lines_on_cmd_enter", async ({ page }) => {
  const { bodies } = await openPane(page, {});
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("");
  await page.keyboard.press("3");
  await pane(page).getByLabel("Run on").press("Meta+Enter");
  await expect(line(page)).toHaveText("Fill topic first. The keyboard goes to that field.");
  await expect(field(page, "topic")).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.press("0");
  await pane(page).getByRole("button", { name: "own worktree", exact: true }).click();
  await prompt(page).press("Meta+Enter");
  await expect(line(page)).toHaveText("Write a prompt first.");
  await startsNothing(page, bodies);
});
