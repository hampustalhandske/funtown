import { expect, test, type Page } from "@playwright/test";
import { settle } from "./briefs.ts";
import { enter, field, line, NAMED, nextButton, open, openPane, pane, pause, ready, sending, start, startsNothing, step } from "./next-keys.ts";
import { fresh, note, settledTown, waiting } from "./stream.ts";

// Enter on the What next pane starts the recommended step, through the 1.5 s undo window: what sends it, stops it or keeps it from ending in a start.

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

const COVERED = "Not started: something else was open over this pane.";
for (const [what, button, dialog] of [["the_key_sheet", "Key sheet", "Key sheet"], ["another_pane", "Morning", "Morning"]] as const) {
  test(`a_window_that_ends_under_${what}_starts_nothing_and_says_so_once_the_pane_shows_again`, async ({ page }) => {
    // Catches a start dropped without a word, and words said while something hides them.
    const { bodies } = await openPane(page, ready());
    await enter(page);
    await page.getByRole("button", { name: button, exact: true }).evaluate((b: HTMLElement) => b.click());
    await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
    await startsNothing(page, bodies);
    await page.clock.runFor(5000);
    await expect(line(page)).toHaveText("");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: dialog })).toHaveCount(0);
    await expect(line(page)).toHaveText(COVERED);
    await page.clock.runFor(3999);
    await expect(line(page)).toHaveText(COVERED);
    await page.clock.runFor(1);
    await expect(line(page)).toHaveText("");
    await startsNothing(page, bodies);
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
  await expect(page.getByRole("dialog", { name: "Key sheet" })).toHaveCount(0);
  await expect(start(page).locator("kbd")).toHaveCount(0); // the second starts again when the pane shows
  await page.keyboard.press("Enter");
  await expect(line(page)).toHaveText("One moment: Enter starts this a second after it shows.");
  await enter(page);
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
