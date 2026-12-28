import { expect, test } from "@playwright/test";
import { settle } from "./briefs.ts";
import { enter, field, left, line, NAMED, nextButton, open, openPane, pane, pause, prompt, ready, row, sending, start, startsNothing, step } from "./next-keys.ts";
import { pr } from "./stream.ts";

// A key on the What next pane that starts nothing says why, and where the keyboard goes: Enter, the digits and Cmd+Enter.

const DAY = 86_400_000;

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

test("enter_on_a_label_with_nothing_that_shows_says_that", async ({ page }) => {
  await openPane(page, ready({ recipe: "\u200b\u2060" }, { recommended: undefined }));
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("No step is picked: the next step's label has no visible characters.");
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
  const { bodies } = await openPane(page, ready({ at: Date.now() - 6 * DAY - 60_000 }, { recommended: { started: Date.now() - 5 * DAY - 60_000 } }));
  await expect(step(page).locator(".tags")).toHaveText("last known, 6 days old started 5 days ago");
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
  await expect(step(page).locator(".wait")).toHaveText(words);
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

test("a_folded_step_on_its_way_from_another_page_says_so_after_its_tag_and_enter_says_nothing", async ({ page }) => {
  // Catches an Enter that does nothing beside a row that says nothing.
  const started = Date.now() - 5 * 60_000 - 5_000;
  const { bodies, send } = await openPane(page, ready({}, { recommended: { started } }));
  await expect(step(page).locator(".tags")).toHaveText("started 5 min ago");
  send(ready({}, { recommended: { started, starting: true } }));
  await expect(step(page).locator(".tags")).toHaveText("started 5 min ago Starting...");
  await expect(start(page)).toHaveCount(0);
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("");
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
