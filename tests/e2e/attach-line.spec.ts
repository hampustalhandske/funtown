import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { E2E_FAKE_DIR, FakeClaude, listedBg } from "../fake-claude.ts";
import { addProjectFolder, house, lead, removeProjectFolder, showTerminal, stubStream, town } from "./stream.ts";

const fake = FakeClaude.at(E2E_FAKE_DIR);
const NAME_FILE = join(E2E_FAKE_DIR, "attach-name.txt");
const WIDTH = "The session takes the size of the terminal that opened or was resized last. If yours gets too narrow, resize it. If the one here looks wrong, close this panel and open it again.";
const HINT = "Run this to open the same session there. Ctrl+Z leaves (/exit doesn't); the session keeps running.";
const FAILED = "Couldn't copy. It's selected: press Cmd+C.";

type Written = { copied: string[] };

/** Every test's page gets a clipboard stand-in that records what is written, so no test writes the Mac's real clipboard. `how` makes it refuse, or takes it away. */
async function clipboard(page: Page, how: "records" | "refuses" | "none" = "records") {
  await page.addInitScript((how) => {
    const written = { copied: [] as string[] };
    (window as unknown as { written: Written }).written = written;
    const stand =
      how === "none" ? undefined
      : how === "refuses" ? { writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")) }
      : { writeText: async (text: string) => void written.copied.push(text) };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: stand });
  }, how);
}
test.beforeEach(({ page }) => clipboard(page));
test.afterEach(() => rmSync(NAME_FILE, { force: true }));

/** What the stand-in recorded. */
const recorded = (page: Page) => page.evaluate(() => (window as unknown as { written: Written }).written.copied);
/** The text the page has selected. */
const selected = (page: Page) => page.evaluate(() => window.getSelection()?.toString());

const bg = (id: string, name: string, over: Record<string, unknown> = {}) => lead({ id, name, kind: "background", shortId: id.slice(0, 8), tty: null, termProgram: null, ...over });
const line = (panel: Locator) => panel.getByRole("region", { name: "Also in your own terminal" });
const row = (page: Page, project: string, name: string) => page.locator(`section[aria-label="${project}"] .character`).filter({ hasText: name }).first();

/** The plain list with a lead, a run, a terminal session with a subagent, and the Queen. */
async function openList(page: Page) {
  const queen = bg("steward-0000", "steward", { steward: true });
  await stubStream(page, town([
    house("demo-app", [
      bg("ab12cd34-aaaa", "lead-1", { subagents: [{ id: "x1", name: "Explore-1", stage: "working", activity: "Read", step: "Read" }] }),
      bg("cd34ef56-bbbb", "run-2"),
      lead({ id: "t1", name: "term-3", subagents: [{ id: "x2", name: "Explore-2", stage: "working", activity: "Read", step: "Read" }] }),
    ]),
    { project: "steward", cwd: "/home/me/.funtown/steward", leads: [queen] },
  ]));
  await page.goto("/work.html");
}

test("a_leads_a_runs_and_the_queens_panel_show_the_line_with_their_own_short_id_and_none_show_a_bg_hint", async ({ page }) => {
  await openList(page);
  for (const [project, name, id] of [["demo-app", "lead-1", "ab12cd34"], ["demo-app", "run-2", "cd34ef56"], ["steward", "steward", "steward-"]] as const) {
    await row(page, project, name).click({ position: { x: 5, y: 5 } });
    const panel = page.getByRole("dialog", { name: `${name} details` });
    await expect(line(panel).locator("code")).toHaveText(`claude attach ${id}`);
    await expect(panel).not.toContainText("/bg");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
  }
});

test("a_terminal_sessions_panel_and_a_subagents_panel_show_no_line_and_no_bg_hint", async ({ page }) => {
  await openList(page);
  await row(page, "demo-app", "term-3").click({ position: { x: 5, y: 5 } });
  const panel = page.getByRole("dialog", { name: "term-3 details" });
  await expect(panel.getByRole("button", { name: "Go to terminal" })).toBeVisible();
  await expect(line(panel)).toHaveCount(0);
  await expect(panel).not.toContainText("/bg");
  await page.keyboard.press("Escape");
  // a subagent of a background lead has its own panel, which has no line either
  await page.getByRole("button", { name: /Explore-1/ }).first().click();
  const sub = page.getByRole("dialog", { name: "Explore-1 details" });
  await expect(sub).toBeVisible();
  await expect(line(sub)).toHaveCount(0);
  await expect(sub).not.toContainText("/bg");
});

test("the_line_says_how_to_leave_and_the_width_rule_word_for_word", async ({ page }) => {
  await openList(page);
  await row(page, "demo-app", "lead-1").click({ position: { x: 5, y: 5 } });
  const l = line(page.getByRole("dialog", { name: "lead-1 details" }));
  await expect(l.getByRole("heading", { name: "Also in your own terminal" })).toBeVisible();
  await expect(l).toContainText(`${HINT} ${WIDTH}`);
});

test("copy_puts_exactly_the_command_on_the_clipboard_and_says_copied_for_two_seconds", async ({ page }) => {
  await page.clock.install();
  await openList(page);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await row(page, "demo-app", "lead-1").click({ position: { x: 5, y: 5 } });
  const l = line(page.getByRole("dialog", { name: "lead-1 details" }));
  await expect(l.getByRole("button", { name: "Copy" })).toBeVisible();
  await l.getByRole("button", { name: "Copy" }).click();
  expect(await recorded(page)).toEqual(["claude attach ab12cd34"]);
  await expect(l.getByRole("button", { name: "Copied" })).toBeVisible();
  await expect(l.getByRole("status")).toHaveText("Copied");
  await page.clock.runFor(1900);
  await expect(l.getByRole("button", { name: "Copied" })).toBeVisible();
  await page.clock.runFor(200);
  await expect(l.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
  await expect(l.getByRole("status")).toHaveText("");
});

for (const how of ["refuses", "none"] as const) {
  test(`copy_with_a_clipboard_that_${how === "none" ? "is_missing" : "refuses"}_selects_the_command_and_says_so`, async ({ page }) => {
    await clipboard(page, how);
    await openList(page);
    await row(page, "demo-app", "lead-1").click({ position: { x: 5, y: 5 } });
    const l = line(page.getByRole("dialog", { name: "lead-1 details" }));
    await l.getByRole("button", { name: "Copy" }).click();
    await expect(l.getByRole("status")).toHaveText(FAILED);
    expect(await selected(page)).toBe("claude attach ab12cd34");
    await expect(l.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
  });
}

test("the_name_in_the_attach_name_file_is_in_the_line_and_the_copy", async ({ page }) => {
  writeFileSync(NAME_FILE, "claude-mine\n");
  await openList(page);
  await row(page, "demo-app", "lead-1").click({ position: { x: 5, y: 5 } });
  const l = line(page.getByRole("dialog", { name: "lead-1 details" }));
  await expect(l.locator("code")).toHaveText("claude-mine attach ab12cd34");
  await l.getByRole("button", { name: "Copy" }).click();
  expect(await recorded(page)).toEqual(["claude-mine attach ab12cd34"]);
});

/** Whether the command's box shows all of it on one line: no scrolling inside it, and no more than one line tall. */
async function wholeOnOneLine(code: Locator) {
  const box = await code.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, height: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }));
  expect(box.scroll).toBeLessThanOrEqual(box.client);
  expect(box.height).toBeLessThan(box.line * 2);
}

test.describe("a session started here, on both pages, with its terminal hidden and shown", () => {
  let cwd = "";
  let project = "";
  test.beforeEach(async () => {
    cwd = realpathSync(mkdtempSync(join(tmpdir(), "funtown-e2e-attach-")));
    project = basename(cwd);
    fake.reset();
    await addProjectFolder(cwd);
    fake.list([listedBg("abcd1234-0000-4000-8000-000000000000", cwd, { name: "beta" })]);
  });
  test.afterEach(() => removeProjectFolder(cwd));

  for (const where of ["work view", "town"] as const) {
    test(`the_line_is_whole_on_one_line_on_the_${where.replace(" ", "_")}_with_the_terminal_hidden_and_shown`, async ({ page }) => {
      if (where === "town") {
        await page.goto("/");
        await expect(page.locator("canvas")).toHaveCount(1);
        await page.getByRole("button", { name: /^beta,/ }).click();
      } else {
        await page.goto("/work.html");
        await page.locator(`section[aria-label="${project}"] .character`).filter({ hasText: "beta" }).first().click({ position: { x: 5, y: 5 } });
      }
      const panel = page.getByRole("dialog", { name: "beta details" });
      const l = line(panel);
      await expect(l.locator("code")).toHaveText("claude attach abcd1234");
      await wholeOnOneLine(l.locator("code"));
      await expect(l.getByRole("button", { name: "Copy" })).toBeVisible();
      await showTerminal(panel);
      await expect(panel.locator(".xterm-rows")).toContainText("attached abcd1234");
      await expect(l.locator("code")).toHaveText("claude attach abcd1234");
      await wholeOnOneLine(l.locator("code"));
      await expect(l.getByRole("button", { name: "Copy" })).toBeVisible();
      // the line is at the end of the panel's lines, above the buttons, inside the 19rem column
      const column = await panel.locator(".column").boundingBox();
      expect(column!.width).toBeLessThanOrEqual(19 * 16 + 1);
      const inside = await l.boundingBox();
      expect(inside!.x + inside!.width).toBeLessThanOrEqual(column!.x + column!.width);
    });
  }
});
