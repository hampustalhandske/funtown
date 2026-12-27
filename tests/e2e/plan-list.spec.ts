import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { enter, field, line, NAMED, nextButton, openPane, pane, prompt, ready, row, sending, start } from "./next-keys.ts";
import { fresh, stubStream, town } from "./stream.ts";

// The plan's specs under line 2 of What next: the button and P that show them, their rows, and what the list leaves alone.

const DAY = 86_400_000;
/** A plan of a spec per `states` ("" for none), named "Spec 1" and on unless `names` says, written `ago` ms ago. */
const plan = (states: string[], { ago = 60_000, name = "stretch", names = [] as string[] } = {}) => ({
  name,
  specs: states.map((state, i) => ({ name: names[i] ?? `Spec ${i + 1}`, ...(state && { state }) })),
  at: Date.now() - ago,
});
const FOUR = ["merged", "building", "todo", "dropped"];
const planned = (states = FOUR) => ({ plan: plan(states) });
/** A plan of 24 specs, the one at `current` (from 1) the first left. */
const long = (current: number, over: { name?: string } = {}) => plan(Array.from({ length: 24 }, (_, i) => (i + 1 < current ? "merged" : "todo")), over);

const button = (page: Page) => pane(page).getByRole("button", { name: "P plan" });
const list = (page: Page) => pane(page).getByRole("list", { name: "The plan's specs" });
const rows = (page: Page) => list(page).getByRole("listitem");
const words = (page: Page) => rows(page).evaluateAll((items) => items.map((li) => li.textContent!.replace(/\s+/g, " ").trim()));
const scrolled = (page: Page) => list(page).evaluate((el) => el.scrollTop);

test("p_and_the_button_show_and_hide_the_list_and_leave_the_focus_as_any_button_does", async ({ page }) => {
  // Catches a list kept hidden in the page, aria-controls naming nothing, a mouse click that leaves a button focused and a grey button.
  await openPane(page, { plan: plan(FOUR, { ago: 4 * DAY }) });
  await expect(button(page)).toHaveAttribute("aria-expanded", "false");
  await expect(button(page)).not.toHaveAttribute("aria-controls");
  await expect(list(page)).toHaveCount(0);
  await expect(button(page)).toHaveCSS("color", "rgb(43, 34, 48)");
  await page.keyboard.press("p");
  await expect(list(page)).toBeVisible();
  await expect(pane(page)).toBeFocused();
  await expect(button(page)).toHaveAttribute("aria-expanded", "true");
  const block = (await button(page).getAttribute("aria-controls"))!;
  await expect(page.locator(`[id="${block}"]`)).toContainText("Spec 1");
  await page.keyboard.press("p");
  await expect(list(page)).toHaveCount(0);
  await expect(pane(page).locator(".plan-list")).toHaveCount(0);
  await button(page).click();
  await expect(list(page)).toBeVisible();
  await expect(page.locator("button:focus")).toHaveCount(0);
  await button(page).focus();
  await page.keyboard.press("Enter");
  await expect(list(page)).toHaveCount(0);
  await expect(button(page)).toBeFocused();
  await page.keyboard.press("p");
  await expect(list(page)).toBeVisible();
  await expect(button(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(pane(page)).toHaveCount(0);
});

test("the_rows_read_number_name_tag_and_state_with_the_current_one_marked_and_a_foot_that_says_the_files_age", async ({ page }) => {
  // Catches a row in the wrong order, a mark on a done plan or on one with no known state, and a recipe row's look or digit on these rows.
  const { send } = await openPane(page, { plan: plan(["merged", "building", "todo", "dropped", ""], { ago: 2 * 3_600_000, names: ["<b>bold</b>"] }) });
  await page.keyboard.press("p");
  expect(await words(page)).toEqual(["1 <b>bold</b> merged", "2 Spec 2 now building", "3 Spec 3 not written", "4 Spec 4 dropped", "5 Spec 5 state unknown"]);
  await expect(list(page).locator("b")).toHaveCount(0);
  await expect(list(page).locator('[aria-current="step"]')).toHaveText(/Spec 2/);
  await expect(list(page).locator("[aria-current]")).toHaveCount(1);
  await expect(list(page).locator("kbd")).toHaveCount(0);
  await expect(rows(page).first()).toHaveCSS("border-top-width", "0px");
  await expect(pane(page).locator(".plan-from")).toHaveText("From alpha's phase file, written 2 h ago. P folds it.");
  await expect(pane(page).locator(".plan-from kbd")).toHaveText("P");
  await page.keyboard.press("1");
  await expect(prompt(page)).toHaveValue("Do the plain thing");
  await expect(pane(page).locator("li.on")).toHaveCount(1);
  // The name of a dropped spec alone is struck through.
  await expect(rows(page).nth(3).locator(".name")).toHaveCSS("text-decoration-line", "line-through");
  await expect(rows(page).nth(3)).toHaveCSS("text-decoration-line", "none");
  for (const states of [["merged", "dropped"], ["", ""]]) {
    send(planned(states));
    await expect(rows(page)).toHaveCount(2);
    await expect(list(page).locator("[aria-current]")).toHaveCount(0);
  }
  send({ plan: plan(FOUR, { ago: 6 * DAY }) });
  await expect(pane(page).locator(".plan-from")).toHaveText("From alpha's phase file, old: 6 days. P folds it.");
  await expect(rows(page).nth(1)).toHaveText("2 Spec 2 last known building");
});

test("p_is_a_letter_in_a_field_and_nothing_with_a_modifier_held_down_or_composed", async ({ page }) => {
  await openPane(page, ready({}, planned()));
  for (const chord of ["Meta+p", "Control+p", "Alt+p", "Shift+P"]) await page.keyboard.press(chord);
  await page.evaluate(() => {
    for (const init of [{ repeat: true }, { isComposing: true }]) window.dispatchEvent(new KeyboardEvent("keydown", { key: "p", bubbles: true, ...init }));
  });
  await expect(list(page)).toHaveCount(0);
  await field(page, "ticket").fill("");
  await page.keyboard.press("p");
  await expect(field(page, "ticket")).toHaveValue("p");
  await prompt(page).fill("");
  await page.keyboard.press("p");
  await expect(prompt(page)).toHaveValue("p");
  await expect(list(page)).toHaveCount(0);
  // A click takes the focus out of the field, which keeps its text.
  await button(page).click();
  await expect(prompt(page)).toHaveValue("p");
  await expect(page.locator(":focus")).toHaveCount(0);
});

test("in_the_undo_window_p_does_nothing_and_the_button_works_and_stops_nothing", async ({ page }) => {
  const { bodies, held } = await openPane(page, ready({}, planned()));
  await enter(page);
  await page.keyboard.press("p");
  await expect(list(page)).toHaveCount(0);
  await button(page).click();
  await expect(list(page)).toBeVisible();
  await button(page).focus();
  await page.keyboard.press("Enter");
  await expect(list(page)).toHaveCount(0);
  await expect(sending(page)).toBeVisible();
  await page.clock.runFor(1500);
  await expect.poll(() => bodies).toEqual([NAMED]);
  // The run is on its way: both work.
  await page.keyboard.press("p");
  await expect(list(page)).toBeVisible();
  await button(page).click();
  await expect(list(page)).toHaveCount(0);
  expect(held).toHaveLength(1);
});

test("while_a_lead_is_on_its_way_p_goes_to_the_lead", async ({ page }) => {
  let typed = "";
  let terminal: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/term/, (ws) => {
    terminal = ws;
    ws.onMessage((m) => {
      const frame = JSON.parse(String(m)) as { t: string; d?: string };
      if (frame.t === "in") typed += frame.d;
    });
  });
  const { held, send } = await openPane(page, planned());
  await page.keyboard.press("0");
  await start(page).click();
  await expect.poll(() => held.length).toBe(1);
  await page.keyboard.press("p");
  await expect(list(page)).toHaveCount(0);
  await held[0].fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ id: "abcd1234" }) });
  send({ leads: [fresh()], ...planned() });
  await expect.poll(() => terminal !== undefined).toBe(true);
  terminal!.send(JSON.stringify({ t: "out", d: "\x1b[?2004h" }));
  await page.clock.runFor(1500);
  await expect.poll(() => typed.replaceAll("\x1b[200~", "").replaceAll("\x1b[201~", "")).toBe("p");
});

test("showing_the_list_is_not_touching_the_step_its_second_or_a_key_line", async ({ page }) => {
  // Catches a pane held to yesterday's step once the plan was looked at, and Enter made to wait again.
  const { bodies, send } = await openPane(page, ready({}, planned()));
  await page.keyboard.press("p");
  send(ready({ blanks: { spec: "keys", ticket: "07" } }, planned()));
  await expect(field(page, "ticket")).toHaveValue("07");
  send(ready({}, planned()));
  await expect(field(page, "ticket")).toHaveValue("06");
  await page.keyboard.press("Enter");
  await expect(line(page)).not.toHaveText("");
  const said = await line(page).textContent();
  await page.keyboard.press("p");
  await expect(line(page)).toHaveText(said!);
  await page.clock.runFor(1000);
  await button(page).click();
  await page.keyboard.press("p");
  await page.keyboard.press("Enter");
  await expect(sending(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await field(page, "ticket").focus();
  await button(page).click();
  await page.keyboard.press("Enter");
  await expect(sending(page)).toHaveCount(0);
  await page.clock.runFor(1500);
  expect(bodies).toEqual([]);
});

test("p_stays_the_panes_key_under_the_key_sheet", async ({ page }) => {
  await openPane(page, planned());
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Key sheet" })).toBeVisible();
  await page.keyboard.press("p");
  await expect(list(page)).toBeVisible();
});

test("the_list_follows_the_file_and_a_plan_that_goes_takes_it_until_it_comes_back", async ({ page }) => {
  const { send } = await openPane(page, planned());
  await page.keyboard.press("p");
  send(planned(["merged", "review", "todo", "dropped"]));
  await expect(rows(page).nth(1)).toHaveText("2 Spec 2 now PR open");
  send({ plan: plan(["written"], { name: "next one" }) });
  await expect(rows(page)).toHaveText(["1 Spec 1 now spec written"]);
  await button(page).focus();
  send({ phase: { phase: "build", at: Date.now() } });
  await expect(button(page)).toHaveCount(0);
  await expect(pane(page).locator(".plan-list")).toHaveCount(0);
  await expect(page.locator(":focus")).toHaveCount(0);
  await page.keyboard.press("p");
  await page.keyboard.press("1");
  await expect(row(page, "Plain step").getByRole("textbox", { name: "Prompt" })).toBeVisible();
  send(planned());
  await expect(rows(page)).toHaveCount(4);
  // The clock alone turns the file old.
  await page.clock.runFor(4 * DAY);
  await expect(rows(page).nth(1)).toContainText("last known");
});

test("a_long_plan_scrolls_in_itself_to_its_current_spec_and_leaves_my_scroll_alone", async ({ page }) => {
  // Catches a list that pushes the step out of view, one scrolled back at every frame, and one the keyboard can't reach.
  await page.setViewportSize({ width: 1280, height: 800 });
  const { send } = await openPane(page, { plan: long(15) });
  await page.keyboard.press("p");
  const current = list(page).locator('[aria-current="step"]');
  await expect(current).toBeInViewport();
  expect(await list(page).evaluate((el) => el.clientHeight)).toBe(240);
  await list(page).evaluate((el) => (el.scrollTop = 0));
  send({ plan: long(15), lastMerged: { number: 1, title: "A new frame", url: "https://example.test/pull/1", at: Date.now() } });
  await expect(pane(page)).toContainText("A new frame");
  expect(await scrolled(page)).toBe(0);
  send({ plan: long(20) });
  await expect(current).toHaveText(/Spec 20/);
  await expect(current).toBeInViewport();
  await list(page).evaluate((el) => (el.scrollTop = 0));
  send({ plan: long(20, { name: "another" }) });
  await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
  send({ plan: long(25, { name: "another" }) });
  await expect.poll(() => scrolled(page)).toBe(0);
  await button(page).focus();
  await page.keyboard.press("Tab");
  await expect(list(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
});

test("seven_specs_dont_scroll_and_a_short_window_gives_the_list_35_percent", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { send } = await openPane(page, planned(["merged", "merged", "building", "todo", "todo", "todo", "dropped"]));
  await page.keyboard.press("p");
  expect(await list(page).evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  send({ plan: long(1) });
  await page.setViewportSize({ width: 1280, height: 500 });
  await expect.poll(() => list(page).evaluate((el) => el.clientHeight)).toBe(175);
});

test("the_list_is_in_the_tab_order_only_while_it_scrolls", async ({ page }) => {
  // Catches a long list the keyboard reaches in Chromium alone, and a short one that takes a Tab for nothing.
  await page.setViewportSize({ width: 1280, height: 800 });
  const { send } = await openPane(page, { plan: long(1) });
  await page.keyboard.press("p");
  await expect(list(page)).toHaveAttribute("tabindex", "0");
  send(planned(["building", "todo", "todo"]));
  await expect(rows(page)).toHaveCount(3);
  await expect(list(page)).not.toHaveAttribute("tabindex");
  await button(page).focus();
  await page.keyboard.press("Tab");
  await expect(list(page)).not.toBeFocused();
  // A shorter window alone makes it scroll.
  await page.setViewportSize({ width: 1280, height: 150 });
  await expect(list(page)).toHaveAttribute("tabindex", "0");
});

test("showing_it_brings_it_into_view_and_hiding_it_scrolls_the_pane_nowhere", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 400 });
  await openPane(page, ready({}, planned()));
  const top = () => pane(page).evaluate((el) => el.scrollTop);
  const toEnd = () => pane(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
  await toEnd();
  await page.keyboard.press("p");
  await expect(button(page)).toBeInViewport();
  await expect(list(page)).toBeInViewport({ ratio: 1 });
  await toEnd();
  const end = await top();
  await page.keyboard.press("p");
  // Only as far back as the shorter pane forces.
  expect(await top()).toBe(Math.min(end, await pane(page).evaluate((el) => el.scrollHeight - el.clientHeight)));
  await page.keyboard.press("p");
  await page.keyboard.press("Escape");
  await nextButton(page).click();
  await expect(list(page)).toBeVisible();
  expect(await top()).toBe(0);
});

test("a_200_character_name_widens_nothing_at_390_px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPane(page, { plan: plan(["building"], { names: ["x".repeat(200)] }) });
  await page.keyboard.press("p");
  await expect(rows(page)).toContainText("x".repeat(200));
  for (const box of [pane(page), list(page)]) expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await expect(list(page).locator(".chip")).toBeInViewport({ ratio: 1 });
});

test("it_stays_shown_for_every_house_until_a_reload_and_a_house_without_a_plan_has_none", async ({ page }) => {
  const beta = { project: "beta", cwd: "/work/beta", leads: [], plan: plan(["todo"]) };
  const gamma = { project: "gamma", cwd: "/work/gamma", leads: [], phase: { phase: "build", at: Date.now() } };
  await openPane(page, planned(), undefined, [beta, gamma]);
  const openFor = async (project: string) => {
    await page.keyboard.press("Escape");
    await page.locator(`section[aria-label="${project}"]`).getByRole("button", { name: "Next step..." }).click();
    await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText(`What next in ${project}`);
  };
  await page.keyboard.press("p");
  await openFor("beta");
  await expect(rows(page)).toHaveText(["1 Spec 1 now not written"]);
  await openFor("gamma");
  await expect(button(page)).toHaveCount(0);
  await page.keyboard.press("p");
  await expect(list(page)).toHaveCount(0);
  await expect(line(page)).toHaveText("");
  await openFor("alpha");
  await expect(list(page)).toBeVisible();
  await page.unrouteAll();
  await stubStream(page, town([{ project: "alpha", cwd: "/work/alpha", leads: [], ...planned() }]));
  await page.reload();
  await nextButton(page).click();
  await expect(button(page)).toHaveAttribute("aria-expanded", "false");
});
