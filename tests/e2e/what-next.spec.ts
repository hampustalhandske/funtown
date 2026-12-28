import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { Vector3 } from "three";
import type { Town } from "../../server/types.ts";
import { groundHeight } from "../../web/src/town/island.ts";
import { layout } from "../../web/src/town/layout.ts";
import { boundsOf, viewOf } from "../../web/src/town/view.ts";
import { E2E_FAKE_DIR, FakeClaude } from "../fake-claude.ts";
import { plan, planButton, planList } from "./next-keys.ts";
import { addProjectFolder, fresh, house, note, pr, removeProjectFolder, settledTown, stubStream, town } from "./stream.ts";

const fake = FakeClaude.at(E2E_FAKE_DIR);
/** The recipes file the e2e server reads (`FUNTOWN_RECIPES` in playwright.config.ts). */
const RECIPES = join(E2E_FAKE_DIR, "recipes.json");
let cwd = "";

/** The house's phase is `build`, written a minute ago, so the recipes that name it fit. */
const phase = () => ({ phase: "build", at: Date.now() - 60_000 });

const GRILL = { label: "Grill this", prompt: "Grill me on {topic} in {house}", where: "house", phases: ["Map"], sends: [] };
const BUILD = { label: "Build one ticket", prompt: "Build {spec} ticket {ticket}, then {spec} again", phases: ["Build"], sends: ["implementer", "reviewer"] };
const PLAIN = { label: "Plain step", prompt: "Do the plain thing" };

test.beforeEach(() => {
  cwd = realpathSync(mkdtempSync(join(tmpdir(), "funtown-e2e-next-")));
  fake.reset();
  rmSync(RECIPES, { force: true });
});

test.afterEach(async () => {
  rmSync(RECIPES, { force: true });
  await removeProjectFolder(cwd);
});

/** Writes the recipes file the server reads when the pane opens. */
const recipes = (list: unknown[]) => writeFileSync(RECIPES, JSON.stringify({ recipes: list }));

/** The work view with one house "alpha" in the temp folder, an added project, its phase `build`. */
async function open(page: Page) {
  await addProjectFolder(cwd);
  await stubStream(page, town([{ project: "alpha", cwd, leads: [], phase: phase() }]));
  await page.goto("/work.html");
  await expect(page.locator("section.house")).toBeVisible();
}
const pane = (page: Page) => page.getByRole("dialog", { name: "What next" });
const nextButton = (page: Page) => page.locator("section.house").getByRole("button", { name: "Next step..." });
/** Opens the pane from the house's button. */
async function openPane(page: Page) {
  await open(page);
  await nextButton(page).click();
  // The pane names the file once it has read it, with the recipes' rows; "Your own prompt" is there before.
  await expect(pane(page)).toContainText(`From ${RECIPES}`);
}
const row = (page: Page, label: string) => pane(page).getByRole("listitem").filter({ has: page.getByRole("button", { name: label }) });
/** Waits until the pane's rows read `words` in order, each as its number, label, where it starts and who it sends. */
const expectRows = (page: Page, words: string[]) =>
  expect
    .poll(() => pane(page).getByRole("listitem").evaluateAll((items) => items.map((li) => (li.querySelector("button")?.textContent ?? "").replace(/\s+/g, " ").trim())))
    .toEqual(words);

test("next_step_replaces_background_run_and_opens_the_pane_with_the_rows_ordered_by_the_houses_phase", async ({ page }) => {
  // Catches the old button or form surviving, rows ignoring the phase, and a row hiding where it starts or who it sends.
  recipes([GRILL, PLAIN, BUILD]);
  await open(page);
  await expect(page.getByRole("button", { name: /background run/i })).toHaveCount(0);
  await nextButton(page).click();
  await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText("What next in alpha");
  await expect(pane(page)).toContainText("Fits build now");
  await expect(pane(page)).toContainText("Other steps");
  await expectRows(page, [
    "1 Build one ticket own worktree sends implementer, reviewer",
    "2 Grill this in the house sends no agents",
    "3 Plain step own worktree",
    "0 Your own prompt in the house or own worktree",
  ]);
  await expect(pane(page)).toContainText(`From ${RECIPES}, written by you or your workflow.`);
});

test("esc_closes_the_pane", async ({ page }) => {
  recipes([PLAIN]);
  await openPane(page);
  await page.keyboard.press("Escape");
  await expect(pane(page)).toHaveCount(0);
});

test("no_recipes_file_shows_only_your_own_prompt_and_a_bad_file_shows_its_problem", async ({ page }) => {
  await openPane(page);
  await expectRows(page, ["0 Your own prompt in the house or own worktree"]);
  await expect(pane(page).locator(".problem")).toHaveCount(0);
  await page.keyboard.press("Escape");
  writeFileSync(RECIPES, "{ not json");
  await nextButton(page).click();
  await expectRows(page, ["0 Your own prompt in the house or own worktree"]);
  await expect(pane(page).locator(".problem")).toContainText("recipes.json");
});

test("number_keys_pick_a_row_outside_typing_places_and_a_new_pick_starts_afresh", async ({ page }) => {
  // Catches digits ignored with the pane open, digits typed into the prompt also picking, and a stale field after a new pick.
  recipes([BUILD, PLAIN]);
  await openPane(page);
  await page.keyboard.press("1");
  await expect(row(page, "Build one ticket").getByRole("textbox", { name: "spec" })).toBeVisible();
  await row(page, "Build one ticket").getByRole("textbox", { name: "spec" }).fill("alpha-spec");
  // In a typing place a digit is typed, not a pick.
  await row(page, "Build one ticket").getByRole("textbox", { name: "spec" }).press("2");
  await expect(row(page, "Plain step").getByRole("textbox", { name: "Prompt" })).toHaveCount(0);
  await row(page, "Build one ticket").getByRole("textbox", { name: "spec" }).blur();
  await page.keyboard.press("2");
  await expect(row(page, "Plain step").getByRole("textbox", { name: "Prompt" })).toHaveValue("Do the plain thing");
  await expect(row(page, "Build one ticket").getByRole("textbox", { name: "Prompt" })).toHaveCount(0);
  await page.keyboard.press("1");
  await expect(row(page, "Build one ticket").getByRole("textbox", { name: "spec" })).toHaveValue("");
});

test("fields_fill_the_prompt_one_per_blank_and_grey_for_good_after_a_hand_edit", async ({ page }) => {
  // Catches a blank used twice needing two fields, and a field overwriting a hand edit.
  recipes([BUILD]);
  await openPane(page);
  await page.keyboard.press("1");
  const picked = row(page, "Build one ticket");
  await expect(picked.getByRole("textbox")).toHaveCount(3); // spec, ticket, the prompt
  await picked.getByRole("textbox", { name: "spec" }).fill("desk");
  await picked.getByRole("textbox", { name: "ticket" }).fill("10-log");
  await expect(picked.getByRole("textbox", { name: "Prompt" })).toHaveValue("Build desk ticket 10-log, then desk again");
  await picked.getByRole("textbox", { name: "Prompt" }).fill("Build desk ticket 10-log, then desk again, and be quick");
  await expect(picked.getByRole("textbox", { name: "spec" })).toBeDisabled();
  await expect(picked.getByRole("textbox", { name: "ticket" })).toBeDisabled();
  await expect(picked.getByRole("textbox", { name: "Prompt" })).toHaveValue("Build desk ticket 10-log, then desk again, and be quick");
});

test("house_is_filled_with_the_folder_and_has_no_field", async ({ page }) => {
  recipes([GRILL]);
  await openPane(page);
  await page.keyboard.press("1"); // no phase fits Grill this, so it is the first row
  const picked = row(page, "Grill this");
  await expect(picked.getByRole("textbox", { name: "house" })).toHaveCount(0);
  await picked.getByRole("textbox", { name: "topic" }).fill("the spec");
  await expect(picked.getByRole("textbox", { name: "Prompt" })).toHaveValue(`Grill me on the spec in ${cwd}`);
});

test("start_waits_on_a_blank_still_in_the_text_then_posts_the_exact_argv_with_the_models_and_closes_the_pane", async ({ page }) => {
  // Catches Start working with `{spec}` in the text, the prompt sent changed or split, a Standard choice adding a flag, and the pane staying after a 201.
  recipes([BUILD]);
  await openPane(page);
  await page.keyboard.press("1");
  const picked = row(page, "Build one ticket");
  const start = picked.getByRole("button", { name: "Start" });
  await expect(start).toBeDisabled();
  await expect(picked).toContainText("Fill spec first");
  await picked.getByRole("textbox", { name: "spec" }).fill("desk");
  await expect(picked).toContainText("Fill ticket first");
  await picked.getByRole("textbox", { name: "ticket" }).fill("10-log");
  await expect(start).toBeEnabled();
  await picked.getByLabel("Run on").selectOption("sonnet");
  await picked.getByLabel("Agents on").selectOption("haiku");
  await expect(picked).toContainText("Starts a run in its own worktree.");
  await start.click();
  await expect(pane(page)).toHaveCount(0);
  const settings = { env: { CLAUDE_CODE_SUBAGENT_MODEL: "haiku", CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1" } };
  await expect.poll(() => fake.started().map((s) => ({ cwd: s.cwd, argv: s.argv }))).toEqual([
    { cwd, argv: ["--bg", "--model", "sonnet", "--settings", JSON.stringify(settings), "Build desk ticket 10-log, then desk again"] },
  ]);
});

test("a_house_recipe_starts_a_lead_with_its_settings_and_standard_adds_nothing", async ({ page }) => {
  recipes([GRILL]);
  await openPane(page);
  await page.keyboard.press("1");
  const picked = row(page, "Grill this");
  await expect(picked).toContainText("Starts a new lead in alpha's own folder.");
  await picked.getByRole("textbox", { name: "topic" }).fill("x; $HOME");
  await picked.getByRole("button", { name: "Start" }).click();
  await expect(pane(page)).toHaveCount(0);
  await expect.poll(() => fake.started().length).toBe(1);
  const { argv } = fake.started()[0];
  expect(argv.slice(0, 2)).toEqual(["--bg", "--settings"]);
  expect(JSON.parse(argv[2]).worktree).toEqual({ bgIsolation: "none" });
  expect(argv.slice(3)).toEqual([`Grill me on x; $HOME in ${cwd}`]);
});

test("cmd_enter_in_the_prompt_starts_your_own_prompt_as_a_plain_run_and_a_plain_enter_is_a_new_line", async ({ page }) => {
  await openPane(page);
  await page.keyboard.press("0");
  const own = row(page, "Your own prompt");
  const prompt = own.getByRole("textbox", { name: "Prompt" });
  await prompt.fill("fix the; bug");
  await prompt.press("Enter"); // a plain Enter is a new line, never a start
  await prompt.press("Backspace");
  expect(fake.started()).toEqual([]);
  await prompt.press("Meta+Enter");
  await expect(pane(page)).toHaveCount(0);
  await expect.poll(() => fake.started().map((s) => ({ cwd: s.cwd, argv: s.argv }))).toEqual([{ cwd, argv: ["--bg", "fix the; bug"] }]);
});

/** The `--settings` word of a lead's `--bg` call, parsed. */
const settingsOf = (argv: string[]) => JSON.parse(argv[argv.indexOf("--settings") + 1]);
const where = (own: ReturnType<typeof row>, name: string) => own.getByRole("button", { name, exact: true });
const FOLDER = "Starts a plain lead in alpha's own folder.";
const WORKTREE = "Starts a run in its own worktree.";

test("the_place_follows_the_prompt_until_a_click_and_a_click_holds_it_for_the_rows_life", async ({ page }) => {
  // Catches a place that sticks after typing and deleting, one that a click on the pressed button doesn't hold, an empty start (spaces are empty) that waits for a prompt, and an empty worktree start that goes through.
  await openPane(page);
  await page.keyboard.press("0");
  let own = row(page, "Your own prompt");
  const prompt = own.getByRole("textbox", { name: "Prompt" });
  const start = own.getByRole("button", { name: "Start" });
  await prompt.fill("  \n ");
  await expect(where(own, "in the house")).toHaveAttribute("aria-pressed", "true");
  await expect(where(own, "own worktree")).toHaveAttribute("aria-pressed", "false");
  await expect(start).toBeEnabled();
  await prompt.fill("x");
  await expect(where(own, "own worktree")).toHaveAttribute("aria-pressed", "true");
  await expect(own.locator(".starts")).toHaveText(WORKTREE);
  await prompt.fill("");
  await expect(where(own, "in the house")).toHaveAttribute("aria-pressed", "true");
  await expect(own.locator(".starts")).toHaveText(`${FOLDER} With a prompt it starts a run in its own worktree, unless you pick where.`);
  // Own worktree, chosen, with nothing typed: Start can't start, and says what to do.
  await where(own, "own worktree").click();
  await expect(start).toBeDisabled();
  await expect(own).toContainText("Write a prompt first, or pick in the house");
  await expect(own.locator(".starts")).toHaveText(WORKTREE);
  await where(own, "in the house").click();
  await expect(start).toBeEnabled();
  await expect(own.locator(".starts")).toHaveText(FOLDER);
  // The click holds: a prompt typed afterwards is sent to a lead in the house.
  await prompt.fill("plan it");
  await expect(where(own, "in the house")).toHaveAttribute("aria-pressed", "true");
  await expect(own.locator(".starts")).toHaveText("Starts a plain lead in alpha's own folder, with this prompt as its first message.");
  await start.click();
  await expect(pane(page)).toHaveCount(0);
  await expect.poll(() => fake.started().length).toBe(1);
  const { argv } = fake.started()[0];
  expect(argv.slice(0, 2)).toEqual(["--bg", "--settings"]);
  expect(settingsOf(argv).worktree).toEqual({ bgIsolation: "none" });
  expect(argv.slice(3)).toEqual(["plan it"]);
  // Picking the row anew resets the place.
  await nextButton(page).click();
  own = row(page, "Your own prompt");
  await page.keyboard.press("0");
  await own.getByRole("textbox", { name: "Prompt" }).fill("again");
  await expect(where(own, "own worktree")).toHaveAttribute("aria-pressed", "true");
});

test("run_on_and_agents_on_reach_claude_on_an_empty_and_a_typed_start_and_are_standard_when_the_row_is_picked_anew", async ({ page }) => {
  // Catches the models dropped on either call, and a choice that carries over to the next pick.
  recipes([PLAIN]);
  await openPane(page);
  await page.keyboard.press("0");
  let own = row(page, "Your own prompt");
  await own.getByLabel("Run on").selectOption("haiku");
  await own.getByLabel("Agents on").selectOption("haiku");
  await own.getByRole("button", { name: "Start" }).click();
  await expect(pane(page)).toHaveCount(0);
  await expect.poll(() => fake.started().length).toBe(1);
  const env = { CLAUDE_CODE_SUBAGENT_MODEL: "haiku", CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1" };
  const first = fake.started()[0].argv;
  expect(first.slice(0, 3)).toEqual(["--bg", "--model", "haiku"]);
  expect(settingsOf(first).env).toEqual(env);
  expect(first).toHaveLength(5); // no prompt
  // The same row again: Standard, then a typed prompt in its own worktree on Haiku.
  await nextButton(page).click();
  own = row(page, "Your own prompt");
  await page.keyboard.press("0");
  await expect(own.getByLabel("Run on")).toHaveValue("");
  await expect(own.getByLabel("Agents on")).toHaveValue("");
  await own.getByLabel("Run on").selectOption("haiku");
  await own.getByLabel("Agents on").selectOption("haiku");
  await own.getByRole("textbox", { name: "Prompt" }).fill("fix it");
  await own.getByRole("button", { name: "Start" }).click();
  await expect(pane(page)).toHaveCount(0);
  await expect.poll(() => fake.started().length).toBe(2);
  const second = fake.started()[1].argv;
  expect(second).toEqual(["--bg", "--model", "haiku", "--settings", JSON.stringify({ env }), "fix it"]);
});

test("the_own_rows_fields_come_in_order_where_run_on_agents_on_the_prompt_the_line_and_start", async ({ page }) => {
  // Catches a prompt placed before the choices: one Shift+Tab from Start must reach it.
  await openPane(page);
  await page.keyboard.press("0");
  const own = row(page, "Your own prompt");
  const start = own.getByRole("button", { name: "Start" });
  const prompt = own.getByRole("textbox", { name: "Prompt" });
  await start.focus();
  for (const before of [prompt, own.getByLabel("Agents on"), own.getByLabel("Run on"), where(own, "own worktree"), where(own, "in the house")]) {
    await page.keyboard.press("Shift+Tab");
    await expect(before).toBeFocused();
  }
  const top = async (el: Locator) => (await el.boundingBox())!.y;
  const line = await top(own.getByText(FOLDER));
  expect(line).toBeGreaterThan(await top(prompt));
  expect(line).toBeLessThan(await top(start));
});

test("n_0_enter_on_the_marked_house_starts_a_plain_lead_and_my_next_key_is_in_its_terminal", async ({ page }) => {
  // Catches a fast 0 lost before the recipes are read, an Enter that isn't Start's, and a lead that opens without the keyboard.
  recipes([PLAIN]);
  fake.modesAttach();
  await addProjectFolder(cwd);
  await page.goto("/");
  await settledTown(page);
  await page.keyboard.press("ArrowLeft");
  await expect(plate(page)).toHaveText(basename(cwd));
  const reply = page.waitForResponse("**/sessions");
  await page.keyboard.press("n");
  await page.keyboard.press("0");
  await page.keyboard.press("Enter");
  const { id } = (await (await reply).json()) as { id: string };
  expect(fake.started()).toHaveLength(1);
  const { cwd: at, argv } = fake.started()[0];
  expect(at).toBe(cwd);
  expect(settingsOf(argv).worktree).toEqual({ bgIsolation: "none" });
  expect(argv).toEqual(["--bg", "--settings", argv[2]]); // no prompt, no model
  // the next poll can take longer than the default 5 s on a busy Mac
  await expect(page.getByRole("dialog", { name: `fresh-${id} details` }).locator(".terminal textarea")).toBeFocused({ timeout: 10_000 });
  await expect(pane(page)).toHaveCount(0);
  await page.keyboard.type("hello");
  // Typed before Claude reads keys it goes as a paste, after that as typed.
  await expect.poll(() => fake.attachInput(id).replaceAll("\x1b[200~", "").replaceAll("\x1b[201~", "")).toBe("hello");
});

for (const [what, status, body, rows] of [
  ["two_recipes", 200, JSON.stringify({ recipes: [PLAIN, BUILD], file: RECIPES }), ["1 Build one ticket own worktree sends implementer, reviewer", "2 Plain step own worktree"]],
  ["a_failed_read", 500, "no", []],
] as const) {
  test(`the_own_row_is_there_before_the_recipes_and_${what}_leaves_what_i_typed_and_chose_in_it`, async ({ page }) => {
    // Catches an own row that waits for the file, and one mounted again, emptied, without the keyboard or pushed out of view when the rows above it come.
    await page.setViewportSize({ width: 1280, height: 300 });
    const held: Route[] = [];
    await page.route("**/recipes", (r) => void held.push(r));
    await open(page);
    await nextButton(page).click();
    await page.keyboard.press("0");
    const own = row(page, "Your own prompt");
    await where(own, "in the house").click();
    await own.getByLabel("Run on").selectOption("haiku");
    await own.getByLabel("Agents on").selectOption("sonnet");
    const prompt = own.getByRole("textbox", { name: "Prompt" });
    await prompt.fill("my words");
    await expectRows(page, ["0 Your own prompt in the house or own worktree"]);
    await expect.poll(() => held.length).toBe(1);
    await held[0].fulfill({ status, body });
    await expect(pane(page).locator(status === 200 ? "h3" : ".problem").first()).toBeVisible();
    await expectRows(page, [...rows, "0 Your own prompt in the house or own worktree"]);
    await expect(prompt).toBeFocused();
    await expect(prompt).toHaveValue("my words");
    await expect(prompt).toBeInViewport();
    await expect(where(own, "in the house")).toHaveAttribute("aria-pressed", "true");
    await expect(own.getByLabel("Run on")).toHaveValue("haiku");
    await expect(own.getByLabel("Agents on")).toHaveValue("sonnet");
    // 0 shows the Start it goes to, also when that has the keyboard already.
    await page.keyboard.press("Escape");
    await page.keyboard.press("0");
    const start = own.getByRole("button", { name: "Start" });
    await expect(start).toBeFocused();
    await pane(page).evaluate((el) => el.scrollTo(0, 0));
    await expect(start).not.toBeInViewport();
    await page.keyboard.press("0");
    await expect(start).toBeInViewport();
  });
}

test("0_puts_the_keyboard_on_start_or_in_the_prompt_start_waits_for_and_a_click_moves_no_focus", async ({ page }) => {
  // Catches a 0 that only opens the row, one that empties it when pressed again, and one taken from the prompt.
  await openPane(page);
  const own = row(page, "Your own prompt");
  const prompt = own.getByRole("textbox", { name: "Prompt" });
  const start = own.getByRole("button", { name: "Start" });
  await page.getByRole("button", { name: "Your own prompt" }).click();
  await expect(prompt).toBeVisible();
  await expect(page.locator(":focus")).toHaveCount(0);
  await page.keyboard.press("0");
  await expect(start).toBeFocused();
  // An empty prompt in its own worktree can't start: the keyboard goes where the words go.
  await where(own, "own worktree").click();
  await page.keyboard.press("0");
  await expect(prompt).toBeFocused();
  await page.keyboard.type("fix issue 10");
  await expect(prompt).toHaveValue("fix issue 10");
  await page.keyboard.press("Escape"); // leaves the text box
  await page.keyboard.press("0");
  await expect(start).toBeFocused();
  await expect(prompt).toHaveValue("fix issue 10");
  await expect(where(own, "own worktree")).toHaveAttribute("aria-pressed", "true");
  expect(fake.started()).toEqual([]);
});

test("1_to_9_pick_recipes_only_and_a_tenth_has_no_number", async ({ page }) => {
  // Catches the own row still answering to the number after the last recipe.
  await openPane(page);
  await page.keyboard.press("1");
  await expect(pane(page).getByRole("textbox")).toHaveCount(0);
  await page.keyboard.press("Escape");
  const ten = Array.from({ length: 10 }, (_, i) => ({ label: `Step ${"abcdefghij"[i]}`, prompt: `Do ${i}` }));
  recipes(ten);
  await nextButton(page).click();
  await expectRows(page, [
    ...ten.map(({ label }, i) => `${i < 9 ? `${i + 1} ` : ""}${label} own worktree`),
    "0 Your own prompt in the house or own worktree",
  ]);
  await page.keyboard.press("9");
  await expect(row(page, "Step i").getByRole("textbox", { name: "Prompt" })).toHaveValue("Do 8");
});

test("a_failed_start_shows_the_servers_reason_and_keeps_everything_for_a_retry", async ({ page }) => {
  recipes([BUILD]);
  await openPane(page);
  await page.keyboard.press("1");
  const picked = row(page, "Build one ticket");
  await picked.getByRole("textbox", { name: "spec" }).fill("desk");
  await picked.getByRole("textbox", { name: "ticket" }).fill("10-log");
  await picked.getByLabel("Agents on").selectOption("opus");
  fake.failBg();
  await picked.getByRole("button", { name: "Start" }).click();
  await expect(picked.getByRole("alert")).toContainText("bg failed");
  await expect(pane(page)).toBeVisible();
  await expect(picked.getByRole("textbox", { name: "spec" })).toHaveValue("desk");
  await expect(picked.getByLabel("Agents on")).toHaveValue("opus");
  await expect(picked.getByRole("button", { name: "Start" })).toBeEnabled();
  fake.failBg(false);
  await picked.getByRole("button", { name: "Start" }).click();
  await expect(pane(page)).toHaveCount(0);
  await expect.poll(() => fake.started().length).toBe(1);
});

test("a_bad_request_shows_its_reason_too", async ({ page }) => {
  // A prompt starting with a dash is refused with a 400 and a text reason.
  await openPane(page);
  await page.keyboard.press("0");
  const own = row(page, "Your own prompt");
  await own.getByRole("textbox", { name: "Prompt" }).fill("-not allowed");
  await own.getByRole("button", { name: "Start" }).click();
  await expect(own.getByRole("alert")).toHaveText(/\S/);
  await expect(pane(page)).toBeVisible();
  expect(fake.started()).toEqual([]);
});

test("the_setup_hint_shows_under_the_reason_only_after_a_500_and_goes_when_the_next_start_is_tried", async ({ page }) => {
  // Catches a pane that drops the first-time hint a failed start has shown, one that shows it for a refused prompt (400), and one that keeps it into the next try.
  await openPane(page);
  await page.keyboard.press("0");
  const own = row(page, "Your own prompt");
  const hint = own.getByText(/First time here\?.*Shell tab.*trust prompt/s);
  await own.getByRole("textbox", { name: "Prompt" }).fill("do it");
  fake.failBg();
  await own.getByRole("button", { name: "Start" }).click();
  await expect(own.getByRole("alert")).toContainText("bg failed");
  await expect(hint).toBeVisible();
  await own.getByRole("textbox", { name: "Prompt" }).fill("-refused");
  await own.getByRole("button", { name: "Start" }).click();
  await expect(own.getByRole("alert")).toContainText("can't start with -");
  await expect(hint).toHaveCount(0);
});

for (const [width, height] of [[390, 800], [1280, 800]] as const) {
  test(`at_${width}_px_the_pane_stays_inside_the_window_with_a_recipe_picked_and_start_can_be_clicked`, async ({ page }) => {
    recipes([BUILD, PLAIN]);
    await page.setViewportSize({ width, height });
    await openPane(page);
    await page.keyboard.press("1");
    const picked = row(page, "Build one ticket");
    await picked.getByRole("textbox", { name: "spec" }).fill("desk");
    await picked.getByRole("textbox", { name: "ticket" }).fill("10-log");
    const box = (await pane(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await pane(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await picked.getByRole("button", { name: "Start" }).click();
    await expect(pane(page)).toHaveCount(0);
    await expect.poll(() => fake.started().length).toBe(1);
  });
}

test("one_pane_on_the_right_at_a_time_a_characters_panel_and_what_next_replace_each_other", async ({ page }) => {
  // Catches two panes stacked on the right, and What next staying under a panel opened over it.
  recipes([PLAIN]);
  await addProjectFolder(cwd);
  const resting = { id: "r1", name: "rester", stage: "done", activity: null, step: null, tty: null, termProgram: null, kind: "terminal", shortId: null, subagents: [] };
  await stubStream(page, town([{ project: "alpha", cwd, leads: [resting], phase: phase() }]));
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.goto("/work.html");
  await nextButton(page).click();
  await expect(pane(page)).toBeVisible();
  await page.locator("section.house .character").filter({ hasText: "rester" }).first().click({ position: { x: 5, y: 5 } });
  await expect(page.getByRole("dialog", { name: "rester details" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await nextButton(page).click();
  await expect(pane(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
});

/** The town with house "alpha" in the temp folder: a resting lead and a green PR #13, its phase `build`. Gives its stream. */
async function openTown(page: Page, path = "/", over: Record<string, unknown> = {}) {
  recipes([PLAIN]);
  await addProjectFolder(cwd);
  const resting = { id: "r1", name: "rester", stage: "done", activity: null, step: null, tty: null, termProgram: null, kind: "terminal", shortId: null, subagents: [] };
  const stream = await stubStream(page, town([{ project: "alpha", cwd, leads: [resting], phase: phase(), parcels: [pr(13)], parcelsAt: Date.now(), ...over }]));
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.goto(path);
  await settledTown(page);
  return stream;
}
const plate = (page: Page) => page.locator(".plate");
const townButton = (page: Page, name: RegExp) => page.getByRole("list", { name: "Town" }).getByRole("button", { name });

test("n_opens_what_next_for_the_marked_house_and_does_nothing_without_a_mark", async ({ page }) => {
  // Catches N opening a pane for no house, and N ignoring the mark.
  await openTown(page);
  await page.keyboard.press("n");
  await expect(pane(page)).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(plate(page)).toHaveText("alpha");
  await page.keyboard.press("n");
  await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText("What next in alpha");
  // Esc closes the pane and leaves the mark.
  await page.keyboard.press("Escape");
  await expect(pane(page)).toHaveCount(0);
  await expect(plate(page)).toHaveText("alpha");
});

test("n_in_a_room_opens_the_rooms_house_over_the_room_and_esc_closes_the_pane_then_the_press_then_the_room", async ({ page }) => {
  // Catches N ignoring the room, the pane closing the room or the press on open, and Esc skipping a layer.
  await openTown(page, `/#in=${encodeURIComponent(cwd)}`);
  const board = page.getByRole("button", { name: "alpha board" });
  await expect(board).toBeAttached();
  await page.keyboard.press("Enter");
  await expect(board).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("n");
  await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText("What next in alpha");
  await expect(board).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(pane(page)).toHaveCount(0);
  await expect(board).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(board).toHaveAttribute("aria-pressed", "false");
  expect(new URL(page.url()).hash).toBe(`#in=${encodeURIComponent(cwd)}`);
  await page.keyboard.press("Escape");
  expect(new URL(page.url()).hash).toBe("");
});

test("with_a_pane_open_n_and_the_arrows_do_nothing_and_in_a_room_enter_does_not_press_the_board", async ({ page }) => {
  // Catches N opening over a panel, the PR pane, Settings or the key sheet, and a key acting under What next.
  await openTown(page);
  await page.keyboard.press("ArrowLeft");
  await expect(plate(page)).toHaveText("alpha");
  await townButton(page, /^rester/).click();
  await expect(page.getByRole("dialog", { name: "rester details" })).toBeVisible();
  await page.keyboard.press("n");
  await expect(pane(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await townButton(page, /^#13/).click();
  await expect(page.getByRole("dialog", { name: "Pull request 13" })).toBeVisible();
  await page.keyboard.press("n");
  await expect(pane(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.keyboard.press("n");
  await expect(pane(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("?");
  await page.keyboard.press("n");
  await expect(pane(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  // With What next open the arrows leave the mark, and Enter does not go into the house.
  await page.keyboard.press("n");
  await expect(pane(page)).toBeVisible();
  await page.keyboard.press("Enter");
  expect(new URL(page.url()).hash).toBe("");
  // In the room the board stays unpressed under it.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await expect.poll(() => new URL(page.url()).hash).toBe(`#in=${encodeURIComponent(cwd)}`);
  await page.keyboard.press("n");
  await expect(pane(page)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "alpha board" })).toHaveAttribute("aria-pressed", "false");
});

test("settings_a_prs_pane_and_a_characters_panel_each_close_what_next", async ({ page }) => {
  // Catches two panes on the right, whichever opened last.
  await openTown(page);
  await page.keyboard.press("ArrowLeft");
  for (const open of [
    () => page.getByRole("button", { name: "Settings" }).click(),
    () => townButton(page, /^#13/).click(),
    () => townButton(page, /^rester/).click(),
  ]) {
    await page.keyboard.press("n");
    await expect(pane(page)).toBeVisible();
    await open();
    await expect(pane(page)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

const planned = () => ({ plan: plan(["building"]) });

test("p_opens_what_next_for_the_marked_house_with_the_plan_shown_also_after_i_folded_it", async ({ page }) => {
  // Catches P opening a pane for no house, a folded list left folded, and a pane that hasn't the keyboard.
  await openTown(page, "/", planned());
  await page.keyboard.press("p");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("p");
  await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText("What next in alpha");
  await expect(planList(page)).toBeVisible();
  await expect(pane(page)).toBeFocused();
  await page.keyboard.press("p");
  await expect(planList(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.keyboard.press("p");
  await expect(planList(page)).toBeVisible();
});

test("p_in_a_room_with_its_board_pressed_opens_the_rooms_house_with_the_plan_shown", async ({ page }) => {
  await openTown(page, `/#in=${encodeURIComponent(cwd)}`, planned());
  const board = page.getByRole("button", { name: "alpha board" });
  await expect(board).toBeAttached();
  await page.keyboard.press("Enter");
  await expect(board).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("p");
  await expect(planList(page)).toBeVisible();
  await expect(pane(page)).toBeFocused();
});

test("p_in_a_room_with_its_board_not_pressed_opens_the_rooms_house_with_the_plan_shown", async ({ page }) => {
  await openTown(page, `/#in=${encodeURIComponent(cwd)}`, planned());
  const board = page.getByRole("button", { name: "alpha board" });
  await expect(board).toBeAttached();
  await page.keyboard.press("p");
  await expect(planList(page)).toBeVisible();
  await expect(pane(page)).toBeFocused();
  await expect(board).toHaveAttribute("aria-pressed", "false");
});

test("with_another_pane_or_the_key_sheet_open_p_does_nothing", async ({ page }) => {
  // Catches P opening over a panel, the PR pane, Settings, Morning or the key sheet, or showing the list behind them.
  await openTown(page, "/", planned());
  await page.keyboard.press("ArrowLeft");
  for (const [open, name] of [
    [() => townButton(page, /^rester/).click(), "rester details"],
    [() => townButton(page, /^#13/).click(), "Pull request 13"],
    [() => page.getByRole("button", { name: "Settings" }).click(), "Settings"],
    [() => page.getByRole("button", { name: "Morning", exact: true }).click(), "Morning"],
    [() => page.keyboard.press("?"), "Key sheet"],
  ] as const) {
    await open();
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await page.keyboard.press("p");
    await expect(pane(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.keyboard.press("n");
  await expect(planButton(page)).toHaveAttribute("aria-expanded", "false");
});

test("p_in_a_house_without_a_plan_opens_what_next_as_n_does_and_leaves_the_list_folded", async ({ page }) => {
  // Catches P doing nothing there, and a list shown later by a press that had nothing to show.
  const { send } = await openTown(page);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("p");
  await expect(pane(page)).toBeFocused();
  await expect(planButton(page)).toHaveCount(0);
  await expect(planList(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  send(town([{ project: "alpha", cwd, leads: [], ...planned() }]));
  await page.keyboard.press("n");
  await expect(planButton(page)).toHaveAttribute("aria-expanded", "false");
});

test("on_the_work_view_p_does_nothing_with_no_pane_and_works_after_next_step", async ({ page }) => {
  // Catches P picking some house of the list.
  await addProjectFolder(cwd);
  await stubStream(page, town([{ project: "alpha", cwd, leads: [], ...planned() }]));
  await page.goto("/work.html");
  await expect(nextButton(page)).toBeVisible();
  await page.keyboard.press("p");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await nextButton(page).click();
  await expect(planButton(page)).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("p");
  await expect(planList(page)).toBeVisible();
});

test("while_a_lead_i_started_is_on_its_way_p_is_the_leads_and_opens_nothing", async ({ page }) => {
  await openTown(page, "/", planned());
  const starts = await holdStarts(page);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("n");
  await page.keyboard.press("0");
  await page.keyboard.press("Enter");
  await starts.answer(201, JSON.stringify({ id: "abcd1234" }));
  await expect(pane(page)).toHaveCount(0);
  await page.keyboard.press("p");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a_start_from_the_town_posts_the_run_and_closes_the_pane", async ({ page }) => {
  await openTown(page);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("n");
  await expect(row(page, "Plain step")).toBeVisible(); // the rows come with the recipes file
  await page.keyboard.press("1");
  await row(page, "Plain step").getByRole("button", { name: "Start" }).click();
  await expect(pane(page)).toHaveCount(0);
  await expect.poll(() => fake.started().map((s) => ({ cwd: s.cwd, argv: s.argv }))).toEqual([{ cwd, argv: ["--bg", "Do the plain thing"] }]);
});

/** Holds every start's request: `count` says how many wait, `answer` answers the oldest. */
async function holdStarts(page: Page) {
  const held: Route[] = [];
  await page.route(/\/(runs|sessions)$/, (r) => void held.push(r));
  return {
    count: () => held.length,
    answer: async (status: number, body: string) => {
      await expect.poll(() => held.length).toBeGreaterThan(0);
      await held.shift()!.fulfill({ status, body });
    },
  };
}
const CREATED = JSON.stringify({ id: "abcd1234" });

/** The work view with the houses alpha and beta and one recipe, a run. */
async function openTwo(page: Page) {
  recipes([PLAIN]);
  await addProjectFolder(cwd);
  const stream = await stubStream(page, town([house("alpha", []), house("beta", [])]));
  await page.goto("/work.html");
  await expect(page.locator("section.house")).toHaveCount(2);
  return stream;
}
/** Opens What next of `project` and picks the plain recipe; gives its row. */
async function pickPlain(page: Page, project: string) {
  await page.locator(`section[aria-label="${project}"]`).getByRole("button", { name: "Next step..." }).click();
  await page.getByRole("button", { name: "Plain step" }).click();
  return row(page, "Plain step");
}

for (const other of ["beta", "alpha"]) {
  for (const [what, status, body, words] of [
    ["201", 201, CREATED, "Starting a run in alpha..."],
    ["failure", 500, "no login", "Couldn't start a run in alpha: no login"],
  ] as const) {
    test(`a_${what}_after_esc_leaves_what_next_on_${other}_and_its_text_alone_and_says_so_in_a_note`, async ({ page }) => {
      // Catches a late answer closing a pane opened since, and a failure nobody hears of.
      const starts = await holdStarts(page);
      await openTwo(page);
      await (await pickPlain(page, "alpha")).getByRole("button", { name: "Start" }).click();
      await page.keyboard.press("Escape");
      await expect(note(page, "Starting a run in alpha...")).toBeVisible();
      const prompt = (await pickPlain(page, other)).getByRole("textbox", { name: "Prompt" });
      await prompt.fill("my words");
      const answered = page.waitForResponse("**/runs");
      await starts.answer(status, body);
      await answered;
      await expect(note(page, words)).toBeVisible();
      await expect(prompt).toBeFocused();
      await expect(prompt).toHaveValue("my words");
      await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText(`What next in ${other}`);
      if (status === 201) return;
      await expect(pane(page).getByRole("alert")).toHaveCount(0);
      await note(page, words).getByRole("button", { name: "Close note" }).click();
      await expect(note(page, words)).toHaveCount(0);
      await expect(prompt).toBeFocused();
    });
  }
}

test("start_keeps_the_focus_while_it_starts_takes_no_second_press_and_enter_tries_again_after_a_failure", async ({ page }) => {
  // Catches a disabled Start, which drops the keyboard focus, and a start posted twice.
  const starts = await holdStarts(page);
  await openTwo(page);
  const picked = await pickPlain(page, "alpha");
  await picked.getByRole("textbox", { name: "Prompt" }).fill("my words");
  const start = picked.getByRole("button", { name: "Start" });
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(picked.getByText("Starting...")).toBeVisible();
  await expect(start).toHaveAttribute("aria-disabled", "true");
  await expect(start).not.toHaveAttribute("disabled");
  await page.keyboard.press("Enter");
  await start.dispatchEvent("click");
  // A real click on a row that is off: a press there would take the focus from Start.
  const off = (await page.getByRole("button", { name: "Your own prompt" }).boundingBox())!;
  await page.mouse.click(off.x + 10, off.y + 5);
  await starts.answer(500, "no login");
  await expect(picked.getByRole("alert")).toHaveText("no login");
  expect(starts.count()).toBe(0);
  await expect(page.getByRole("status").getByRole("group")).toHaveCount(0);
  await expect(picked.getByRole("textbox", { name: "Prompt" })).toHaveValue("my words");
  await expect(start).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(picked.getByRole("alert")).toHaveCount(0);
  await starts.answer(201, CREATED);
  await expect(pane(page)).toHaveCount(0);
});

test("while_a_row_starts_no_other_row_can_be_picked_and_a_failure_leaves_all_i_typed", async ({ page }) => {
  // Catches a second start under the first one's, and a start whose row, words and text go with a pick.
  const starts = await holdStarts(page);
  await openTwo(page);
  const picked = await pickPlain(page, "alpha");
  await picked.getByRole("textbox", { name: "Prompt" }).fill("my words");
  await picked.getByLabel("Run on").selectOption("haiku");
  await picked.getByRole("button", { name: "Start" }).click();
  const own = page.getByRole("button", { name: "Your own prompt" });
  await expect(own).toHaveAttribute("aria-disabled", "true");
  await own.dispatchEvent("click");
  await page.keyboard.press("0");
  await expect(picked.getByText("Starting...")).toBeVisible();
  await expect(page.locator(":focus")).toHaveCount(0);
  await starts.answer(500, "no login");
  await expect(picked.getByRole("alert")).toHaveText("no login");
  await expect(picked.getByRole("textbox", { name: "Prompt" })).toHaveValue("my words");
  await expect(picked.getByLabel("Run on")).toHaveValue("haiku");
  // The other way round: the own row's start holds off a recipe's number.
  await page.keyboard.press("0");
  await page.keyboard.press("Enter");
  await expect(row(page, "Your own prompt").getByText("Starting...")).toBeVisible();
  await page.keyboard.press("1");
  await expect(row(page, "Your own prompt").getByText("Starting...")).toBeVisible();
  await expect(page.getByRole("button", { name: "Plain step" })).toHaveAttribute("aria-disabled", "true");
  await starts.answer(201, CREATED);
  await expect(pane(page)).toHaveCount(0);
});

test("long_reasons_scroll_inside_their_notes_so_every_note_can_be_closed", async ({ page }) => {
  // Catches notes that grow with their reasons until the first ones, and their close buttons, are above the window.
  await page.setViewportSize({ width: 1024, height: 700 });
  const starts = await holdStarts(page);
  await openTwo(page);
  for (let i = 0; i < 5; i++) {
    await (await pickPlain(page, "alpha")).getByRole("button", { name: "Start" }).click();
    await page.keyboard.press("Escape");
    await starts.answer(500, `no ${i}: ${"the workspace at /a/very/long/path/that/never/breaks could not be trusted. ".repeat(6)}`);
    await expect(note(page, `no ${i}`)).toBeVisible();
  }
  for (const close of await page.getByRole("button", { name: "Close note" }).all()) await expect(close).toBeInViewport({ ratio: 1 });
  expect(await note(page, "no 4").locator("span").evaluate((el) => el.scrollHeight > el.clientHeight && getComputedStyle(el).overflowY === "auto")).toBe(true);
});

test("a_run_listed_before_its_201_opens_without_its_terminal_though_i_started_it_from_the_prompt", async ({ page }) => {
  // Catches the focus left in the starting pane's own prompt taken for moving on, and a run that takes the keyboard.
  const starts = await holdStarts(page);
  const stream = await openTwo(page);
  const picked = await pickPlain(page, "alpha");
  await picked.getByRole("textbox", { name: "Prompt" }).press("Meta+Enter");
  await expect(picked.getByText("Starting...")).toBeVisible();
  stream.send(town([house("alpha", [fresh()]), house("beta", [])]));
  await expect(page.locator("section.house .character").filter({ hasText: "fresh" })).toBeVisible();
  await expect(pane(page)).toBeVisible();
  await starts.answer(201, CREATED);
  const panel = page.getByRole("dialog", { name: "fresh details" });
  await expect(panel.getByRole("button", { name: "Show terminal" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(page.locator(":focus")).toHaveCount(0);
  await expect(page.getByRole("status").getByRole("group")).toHaveCount(0);
});

test("a_house_recipes_lead_opens_with_its_terminal_shown_and_the_keyboard_in_it", async ({ page }) => {
  recipes([{ label: "Plan it", prompt: "Plan the thing", where: "house" }]);
  await addProjectFolder(cwd);
  await page.goto("/work.html");
  await page.locator(`section.house[title="${cwd}"]`).getByRole("button", { name: "Next step..." }).click();
  await page.getByRole("button", { name: "Plan it" }).click();
  await row(page, "Plan it").getByRole("button", { name: "Start" }).click();
  // the next poll can take longer than the default 5 s on a busy Mac
  await expect(page.getByRole("dialog", { name: /^fresh-/ }).locator(".terminal textarea")).toBeFocused({ timeout: 10_000 });
  await expect(pane(page)).toHaveCount(0);
});

test("on_the_town_a_start_closes_the_pane_at_its_201_and_the_panel_opens_at_the_listing_or_by_the_notes_open", async ({ page }) => {
  // Catches a town page whose starts go round the shared place, and a note that takes the keyboard.
  const starts = await holdStarts(page);
  const stream = await openTown(page);
  const listing = (...leads: unknown[]) => town([{ project: "alpha", cwd, leads, phase: phase() }]);
  /** N on the marked house, the recipe, Start and its 201, all by keys. */
  const startOne = async (id: string) => {
    await page.keyboard.press("n");
    await expect(row(page, "Plain step")).toBeVisible(); // the rows come with the recipes file
    await page.keyboard.press("1");
    await row(page, "Plain step").getByRole("button", { name: "Start" }).focus();
    await page.keyboard.press("Enter");
    await expect(pane(page).getByText("Starting...")).toBeVisible();
    await starts.answer(201, JSON.stringify({ id }));
    await expect(pane(page)).toHaveCount(0);
    await expect(note(page, "Starting a run in alpha...")).toBeVisible();
    await expect(page.locator(":focus")).toHaveCount(0);
  };
  await page.keyboard.press("ArrowLeft");
  await startOne("abcd1234");
  stream.send(listing(fresh()));
  await expect(page.getByRole("dialog", { name: "fresh details" })).toBeVisible();
  await expect(note(page, "alpha")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await startOne("beef5678");
  await page.keyboard.press("?");
  stream.send(listing(fresh(), fresh({ id: "s3", name: "later", shortId: "beef5678" })));
  const ready = note(page, "The new run in alpha is ready");
  await expect(ready).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Key sheet");
  await expect(page.locator(":focus")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await ready.getByRole("button", { name: "Open" }).click();
  await expect(page.getByRole("dialog", { name: "later details" }).getByRole("button", { name: "Show terminal" })).toBeVisible();
  await expect(ready).toHaveCount(0);
});

test("every_start_says_which_row_it_came_from", async ({ page }) => {
  // Catches a start that leaves the starts log unable to tell a recipe, my own prompt and New session apart.
  recipes([PLAIN]);
  const posted: unknown[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (r.method() === "POST" && (path === "/runs" || path === "/sessions")) posted.push([path, r.postDataJSON().step]);
  });
  await openPane(page);
  await page.keyboard.press("1");
  await row(page, "Plain step").getByRole("button", { name: "Start" }).click();
  await expect(pane(page)).toHaveCount(0);
  await nextButton(page).click();
  await page.keyboard.press("0");
  await row(page, "Your own prompt").getByRole("button", { name: "Start" }).click();
  await expect(pane(page)).toHaveCount(0);
  await nextButton(page).click();
  await page.keyboard.press("0");
  await row(page, "Your own prompt").getByRole("textbox", { name: "Prompt" }).fill("mine");
  await row(page, "Your own prompt").getByRole("button", { name: "Start" }).click();
  await expect(pane(page)).toHaveCount(0);
  await page.locator("section.house").getByRole("button", { name: "New session" }).click();
  await expect.poll(() => posted).toEqual([
    ["/runs", { row: "other" }],
    ["/sessions", { row: "own" }],
    ["/runs", { row: "own" }],
    ["/sessions", { row: "new" }],
  ]);
});

/** The pane of a house "alpha" the stub gives as `over`, opened from the work view; `read` is false when the recipes can't be read. Gives what sends the house's next State. */
async function openHouse(page: Page, over: Record<string, unknown>, read = true) {
  await addProjectFolder(cwd);
  const state = (o: Record<string, unknown>) => town([{ project: "alpha", cwd, leads: [], ...o }]);
  const stream = await stubStream(page, state(over));
  await page.goto("/work.html");
  await nextButton(page).click();
  await expect(pane(page)).toContainText(read ? `From ${RECIPES}` : "recipes.json");
  return (o: Record<string, unknown>) => stream.send(state(o));
}
const reviewPlan = () => ({ name: "stretch", specs: [{ name: "What next", state: "review" }], at: Date.now() - 60_000 });
const merge = () => ({ number: 68, title: "Continue here", url: "https://example.test/pull/68", at: Date.now() - 3 * 3_600_000 - 60_000 });
const headings = (page: Page) => pane(page).getByRole("heading", { level: 3 });

test("two_lines_under_the_title_say_what_last_happened_and_where_the_plan_stands", async ({ page }) => {
  // Catches a line gone missing, a merged number that isn't a link a click follows, and the rule with no plan to show.
  recipes([PLAIN]);
  await openHouse(page, { plan: reviewPlan(), phase: phase(), lastMerged: merge(), ...{ parcels: [], parcelsAt: Date.now() } });
  await expect(pane(page).locator(".lines p")).toHaveText(["Merged #68 Continue here, 3 h ago", "stretch spec 1 of 1 · What next · PR open P plan"]);
  const link = pane(page).locator(".lines").getByRole("link", { name: "#68" });
  await expect(link).toHaveAttribute("href", "https://example.test/pull/68");
  await expect(link).toHaveAttribute("target", "_blank");
});

test("a_plan_with_no_next_step_says_why_under_recommended_and_a_pr_button_opens_its_pane_in_place", async ({ page }) => {
  // Catches the section missing or under the rows, "Other steps" missing, and a PR press that leaves the page or both panes open.
  recipes([PLAIN]);
  await openHouse(page, { plan: reviewPlan(), phase: phase(), parcels: [74, 73, 72, 71].map((n) => pr(n)), parcelsAt: Date.now() });
  await expect(headings(page)).toHaveText(["Recommended", "Other steps"]);
  await expect(pane(page).locator(".no-step")).toContainText("What next: its PR waits for you.");
  await expect(pane(page).locator(".no-step")).toContainText("and 1 more");
  await expect(pane(page).locator(".no-step button")).toHaveText(["#74 PR 74, checks passed", "#73 PR 73, checks passed", "#72 PR 72, checks passed"]);
  await expectRows(page, ["1 Plain step own worktree", "0 Your own prompt in the house or own worktree"]);
  await pane(page).getByRole("button", { name: "#73 PR 73" }).click();
  await expect(page.getByRole("dialog", { name: "Pull request 73" })).toBeVisible();
  await expect(pane(page)).toHaveCount(0);
});

test("a_pr_button_on_the_town_opens_the_prs_pane_too", async ({ page }) => {
  recipes([PLAIN]);
  await addProjectFolder(cwd);
  await stubStream(page, town([{ project: "alpha", cwd, leads: [], plan: reviewPlan(), parcels: [pr(71)], parcelsAt: Date.now() }]));
  await page.goto("/");
  await settledTown(page);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("n");
  // The town's own buttons are plain clay: the pane keeps its look, the same as on the work view.
  await page.keyboard.press("0");
  const look = (part: string) => pane(page).locator(part).evaluate((b) => { const { backgroundColor, borderTopWidth, boxShadow } = getComputedStyle(b); return [backgroundColor, borderTopWidth, boxShadow]; });
  expect(await look(".start")).toEqual(["rgb(240, 194, 106)", "2px", "none"]);
  expect(await look("li.on .pick")).toEqual(["rgba(0, 0, 0, 0)", "0px", "none"]);
  await pane(page).getByRole("button", { name: "#71 PR 71" }).click();
  await expect(page.getByRole("dialog", { name: "Pull request 71" })).toBeVisible();
  await expect(pane(page)).toHaveCount(0);
});

test("recipes_that_cant_be_read_leave_the_lines_and_no_recommended_section", async ({ page }) => {
  writeFileSync(RECIPES, "{ not json");
  await openHouse(page, { plan: reviewPlan() }, false);
  await expect(pane(page).locator(".problem")).toBeVisible();
  await expect(pane(page).locator(".lines p")).toHaveCount(1);
  await expect(headings(page)).toHaveCount(0);
});

test("before_the_recipes_are_read_the_pane_shows_the_lines_and_your_own_prompt_only", async ({ page }) => {
  recipes([PLAIN]);
  const held: Route[] = [];
  await page.route("**/recipes", (r) => void held.push(r));
  await addProjectFolder(cwd);
  await stubStream(page, town([{ project: "alpha", cwd, leads: [], plan: reviewPlan() }]));
  await page.goto("/work.html");
  await nextButton(page).click();
  await expect(pane(page).locator(".lines p")).toHaveCount(1);
  await expectRows(page, ["0 Your own prompt in the house or own worktree"]);
  await expect(headings(page)).toHaveCount(0);
  await expect.poll(() => held.length).toBe(1);
  await held[0].continue();
  await expect(headings(page)).toHaveText(["Recommended", "Other steps"]);
});

test("a_house_with_no_phase_file_shows_no_lines_and_no_section", async ({ page }) => {
  recipes([PLAIN]);
  await openHouse(page, { leads: [], lastMerged: merge() });
  await expect(pane(page).locator(".lines")).toHaveCount(0);
  await expect(headings(page)).toHaveCount(0);
  await expectRows(page, ["1 Plain step own worktree", "0 Your own prompt in the house or own worktree"]);
});

/** A house whose phase file, a minute old, names the next step "Build one ticket" with `spec` filled and `ticket` refused; `over` is laid on the step, `more` on the house. */
const ready = (over: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({
  phase: phase(),
  next: { recipe: "Build one ticket", blanks: { spec: "alpha" }, refused: ["ticket"], why: "It is next on the plan.", at: Date.now() - 60_000, ...over },
  recommended: {},
  ...more,
});
const filled = { blanks: { spec: "alpha", ticket: "05" }, refused: undefined };
/** Holds every `/runs` the page posts unanswered, and gives their bodies. */
async function watchRuns(page: Page) {
  const bodies: Record<string, unknown>[] = [];
  await page.route("**/runs", (r) => void bodies.push(r.request().postDataJSON()));
  return bodies;
}
const inSection = (page: Page) => row(page, "Build one ticket");
const promptOf = (page: Page) => inSection(page).getByRole("textbox", { name: "Prompt" });

test("the_town_lists_a_ready_houses_signpost_after_the_house_and_it_opens_what_next_there", async ({ page }) => {
  // Catches a signpost the list leaves out or names wrong, and a press that opens nothing or the classroom.
  recipes([BUILD]);
  await addProjectFolder(cwd);
  await stubStream(page, town([{ project: "alpha", cwd, leads: [], ...ready() }]));
  await page.goto("/");
  await settledTown(page);
  const list = page.getByRole("list", { name: "Town" });
  await expect(list.getByRole("listitem").filter({ hasText: /^alpha,/ })).toHaveText([/^alpha, house/, "alpha, signpost, next step ready"]);
  await list.getByRole("button", { name: "alpha, signpost, next step ready" }).press("Enter");
  await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText("What next in alpha");
});

test("a_hovered_signpost_names_the_step_on_one_line_and_a_click_on_it_opens_what_next", async ({ page }) => {
  // Catches a plate with the house's name or the label's line breaks, and a post that takes no click.
  recipes([BUILD]);
  await addProjectFolder(cwd);
  const state = town([{ project: "alpha", cwd, leads: [], ...ready({ recipe: "Build\none ticket" }) }]);
  await stubStream(page, state);
  await page.goto("/");
  await settledTown(page);
  const placed = layout(state as unknown as Town, [], Date.now(), false);
  const { at } = placed.find((p) => p.kind === "signpost")!;
  const { width, height } = page.viewportSize()!;
  const { x, y } = new Vector3(at.x, groundHeight(at.x, at.z) + 0.5, at.z).project(viewOf(boundsOf(placed), width / height).camera);
  await page.mouse.move(((x + 1) / 2) * width, ((1 - y) / 2) * height);
  await expect(page.locator(".plate")).toHaveText("Next step: Build one ticket");
  await page.mouse.down();
  await page.mouse.up();
  await expect(pane(page).getByRole("heading", { level: 2 })).toHaveText("What next in alpha");
});

test("the_next_step_is_the_first_row_open_and_filled_and_start_says_it_was_filled", async ({ page }) => {
  // Catches the step listed twice, its digit or the ones after it wrong, a field that hides where its value came from, and a start that doesn't say how it was sent.
  recipes([GRILL, PLAIN, BUILD]);
  const bodies = await watchRuns(page);
  await openHouse(page, ready());
  await expect(headings(page)).toHaveText(["Recommended", "Other steps"]);
  await expectRows(page, [
    "1 Build one ticket next step own worktree sends implementer, reviewer",
    "2 Grill this in the house sends no agents",
    "3 Plain step own worktree",
    "0 Your own prompt in the house or own worktree",
  ]);
  const picked = inSection(page);
  await expect(picked).toContainText("It is next on the plan.");
  await expect(pane(page)).toContainText("The next step is from alpha's phase file.");
  const [spec, ticket] = [picked.getByRole("textbox", { name: "spec", exact: true }), picked.getByRole("textbox", { name: "ticket", exact: true })];
  await expect(spec).toHaveValue("alpha");
  await expect(spec).toHaveAccessibleDescription("from the next step");
  await expect(ticket).toHaveAttribute("placeholder", "type ticket");
  await expect(ticket).toHaveAccessibleDescription("left for you: its value wasn't one short word");
  await expect(picked.getByRole("button", { name: "Start", exact: true })).toBeDisabled();
  await spec.fill("beta");
  await expect(spec).toHaveAccessibleDescription("");
  await spec.fill("alpha");
  await expect(spec).toHaveAccessibleDescription("from the next step");
  await ticket.fill("05");
  await expect(promptOf(page)).toHaveValue("Build alpha ticket 05, then alpha again");
  await picked.getByRole("button", { name: "Start", exact: true }).click();
  await expect.poll(() => bodies).toEqual([
    { cwd, prompt: "Build alpha ticket 05, then alpha again", where: "run", recipe: "Build one ticket", step: { row: "recommended", sent: "filled", blanks: { spec: "alpha", ticket: "05" } } },
  ]);
});

test("a_field_of_another_recipe_row_says_nothing_of_the_next_step", async ({ page }) => {
  recipes([GRILL, BUILD]);
  await openHouse(page, ready());
  await page.keyboard.press("2");
  const topic = row(page, "Grill this").getByRole("textbox", { name: "topic" });
  await expect(topic).toHaveAccessibleDescription("");
  await expect(topic).not.toHaveAttribute("placeholder");
});

test("a_started_step_arrives_folded_says_a_merge_the_file_lacks_and_opens_and_starts_by_click", async ({ page }) => {
  recipes([BUILD]);
  const bodies = await watchRuns(page);
  const started = { recommended: { started: Date.now() - 5 * 60_000 - 5_000 }, lastMerged: { ...merge(), number: 71, at: Date.now() - 60_000 } };
  await openHouse(page, ready({ ...filled, at: Date.now() - 10 * 60_000 }, started));
  await expect(inSection(page)).toContainText("started 5 min ago");
  await expect(inSection(page)).toContainText("#71 merged since, and the phase file hasn't caught up. It moves when a session starts here or main is pulled.");
  await expect(promptOf(page)).toHaveCount(0);
  await inSection(page).getByRole("button", { name: "Build one ticket" }).click();
  await inSection(page).getByRole("button", { name: "Start", exact: true }).click();
  await expect.poll(() => bodies.map((b) => b.step)).toEqual([{ row: "recommended", sent: "named", blanks: { spec: "alpha", ticket: "05" } }]);
});

test("a_label_that_matches_no_recipe_gives_a_note_and_picks_nothing", async ({ page }) => {
  recipes([BUILD]);
  await openHouse(page, ready({ recipe: "Build <b>two</b>" }, { recommended: undefined }));
  await expect(headings(page)).toHaveText(["Recommended", "Fits build now", "Other steps"]);
  await expect(pane(page).locator(".unmatched")).toHaveText(`The next step names "Build <b>two</b>", which isn't in ${RECIPES}. Nothing is picked.`);
  await expect(pane(page).getByRole("textbox")).toHaveCount(0);
});

test("a_row_picked_before_the_recipes_come_stays_open_with_its_text_and_the_step_arrives_folded", async ({ page }) => {
  recipes([BUILD]);
  const held: Route[] = [];
  await page.route("**/recipes", (r) => void held.push(r));
  await addProjectFolder(cwd);
  await stubStream(page, town([{ project: "alpha", cwd, leads: [], ...ready() }]));
  await page.goto("/work.html");
  await nextButton(page).click();
  await page.keyboard.press("0");
  const own = row(page, "Your own prompt").getByRole("textbox", { name: "Prompt" });
  await own.fill("mine");
  await expect.poll(() => held.length).toBe(1);
  await held[0].continue();
  await expect(inSection(page)).toContainText("next step");
  await expect(promptOf(page)).toHaveCount(0);
  await expect(own).toHaveValue("mine");
  await expect(own).toBeFocused();
});

test("untouched_the_row_follows_the_file_and_reads_the_recipes_again", async ({ page }) => {
  // Catches yesterday's step left in a pane open overnight, a recipe added since that stays unknown, and a started step that stays folded once ready.
  recipes([BUILD]);
  const send = await openHouse(page, ready({}, { recommended: { started: Date.now() } }));
  await expect(inSection(page)).toContainText("started just now");
  await expect(promptOf(page)).toHaveCount(0);
  send(ready());
  await expect(promptOf(page)).toBeVisible();
  send(ready({}, { recommended: { started: Date.now() } }));
  await expect(inSection(page)).toContainText("started just now");
  await expect(promptOf(page)).toBeVisible();
  recipes([BUILD, PLAIN]);
  send(ready({ recipe: "Plain step", blanks: undefined, refused: undefined }));
  await expect(row(page, "Plain step").getByRole("textbox", { name: "Prompt" })).toHaveValue("Do the plain thing");
  await expect(promptOf(page)).toHaveCount(0);
});

test("untouched_a_recipe_the_server_comes_to_know_replaces_the_note", async ({ page }) => {
  recipes([PLAIN]);
  const send = await openHouse(page, ready({}, { recommended: undefined }));
  await expect(pane(page).locator(".unmatched")).toBeVisible();
  recipes([PLAIN, BUILD]);
  send(ready());
  await expect(promptOf(page)).toBeVisible();
  await expect(pane(page).locator(".unmatched")).toHaveCount(0);
});

test("the_keyboard_in_a_field_holds_the_row_and_its_text_and_the_row_says_the_step_changed", async ({ page }) => {
  recipes([BUILD, PLAIN]);
  const send = await openHouse(page, ready());
  await inSection(page).getByRole("textbox", { name: "ticket" }).fill("mine");
  await inSection(page).getByRole("textbox", { name: "ticket" }).blur();
  send(ready({ recipe: "Plain step" }));
  await expect(inSection(page)).toContainText("The phase file now names another next step. Close and open this pane to see it.");
  await expect(inSection(page).getByRole("textbox", { name: "ticket" })).toHaveValue("mine");
  send({ phase: phase() });
  await expect(inSection(page)).toContainText("The phase file no longer names this step.");
  await expect(promptOf(page)).toHaveValue("Build alpha ticket mine, then alpha again");
});

test("a_step_that_first_comes_after_a_pick_arrives_folded_and_leaves_the_open_row_of_its_recipe_alone", async ({ page }) => {
  // Catches typed text lost when the recipe I am filling turns out to be the next step.
  recipes([BUILD, PLAIN]);
  const send = await openHouse(page, { phase: phase() });
  await page.keyboard.press("1");
  await promptOf(page).fill("my own words");
  send(ready());
  await expect(headings(page).first()).toHaveText("Recommended");
  await expect(pane(page).locator("li").first()).toContainText("next step");
  await expect(pane(page).getByRole("textbox", { name: "Prompt" })).toHaveCount(1);
  await expect(promptOf(page).last()).toHaveValue("my own words");
  await expect(promptOf(page).last()).toBeFocused();
});

test("a_start_on_its_way_from_another_page_stands_in_starts_place_and_no_click_starts", async ({ page }) => {
  recipes([BUILD]);
  const bodies = await watchRuns(page);
  const send = await openHouse(page, ready(filled, { recommended: { starting: true } }));
  const picked = inSection(page);
  await expect(picked).toContainText("next step");
  await expect(picked.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
  await picked.getByRole("button", { name: "Starting..." }).click({ force: true });
  send(ready(filled));
  await expect(picked.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
  expect(bodies).toEqual([]);
});
