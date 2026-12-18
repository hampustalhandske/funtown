import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { E2E_FAKE_DIR, FakeClaude, listed } from "../fake-claude.ts";
import { addProjectFolder, hook, note, panel, removeProjectFolder } from "./stream.ts";

// Continue here on the page with the fake claude: the panel's press, Cmd+Enter, the focus and the words. Which start
// opens in which order of the 201, the listing and my own acts is `tests/starts-continue.test.ts`'s.
const fake = FakeClaude.at(E2E_FAKE_DIR);

/** The terminal session the tests end and continue; each test gives it a fresh id, as the server keeps letters by id. */
const sessionId = () => crypto.randomUUID();

let cwd = "";
test.beforeEach(async () => {
  cwd = realpathSync(mkdtempSync(join(tmpdir(), "funtown-e2e-continue-")));
  fake.reset();
  await addProjectFolder(cwd);
});
test.afterEach(() => removeProjectFolder(cwd));

/** Lists the terminal session `id` named "old chat", opens its panel in the work view, then ends it: gives the ended panel. */
async function endedPanel(page: Page, id: string) {
  fake.list([listed(id, cwd, { name: "old chat", pid: 4242 })]);
  await page.goto("/work.html");
  await page.locator(".character").filter({ hasText: "old chat" }).click();
  await expect(panel(page, "old chat").getByRole("button", { name: "Go to terminal" })).toBeVisible();
  fake.list([]);
  const ended = panel(page, "old chat");
  // the next poll can take longer than the default 5 s on a busy Mac
  await expect(ended.getByText(/^Ended in its terminal/)).toBeVisible({ timeout: 10_000 });
  return ended;
}

test("cmd_enter_continues_the_ended_session_under_its_id_and_its_leads_panel_opens_with_the_terminal_focused_and_its_letter", async ({ page }) => {
  // Catches a panel that closes before the lead is listed, a lead panel that opens with its terminal hidden (the selection was already on it), and a letter lost across the move.
  const id = sessionId();
  fake.list([listed(id, cwd, { name: "old chat", pid: 4242 })]);
  await hook(id, cwd, "Stop", { last_assistant_message: "Everything is wired up." });
  const ended = await endedPanel(page, id);
  await expect(ended.getByText("Everything is wired up.")).toBeVisible();
  const message = "Now reply with the word two.";
  await ended.getByRole("textbox", { name: "Its next message" }).fill(message);
  await page.keyboard.press("Meta+Enter");
  // The fake names a resumed session after its last argument, the message, as Claude did live.
  const lead = panel(page, message);
  await expect(lead.locator(".terminal textarea")).toBeFocused({ timeout: 10_000 });
  await expect(lead.getByText("Everything is wired up.")).toBeVisible();
  const [call, ...more] = fake.started();
  expect(more).toEqual([]);
  expect(call.cwd).toBe(cwd);
  expect(call.argv.slice(0, 4)).toEqual(["--resume", id, "--bg", "--settings"]);
  expect(call.argv.at(-1)).toBe(message);
  expect(call.argv).not.toContain("--model");
  // One session, one character: no greyed row is left, and no note was needed.
  await expect(page.locator(".character.ended")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(note(page, "old chat")).toHaveCount(0);
});

test("a_copy_is_refused_in_the_panel_with_its_words_the_message_kept_and_enter_on_the_button_tries_again", async ({ page }) => {
  // Catches a failure shown only in a corner note, a cleared message, and focus left in the box so Enter makes a new line.
  fake.copyResume();
  const ended = await endedPanel(page, sessionId());
  const box = ended.getByRole("textbox", { name: "Its next message" });
  await box.fill("go on");
  await page.keyboard.press("Meta+Enter");
  await expect(ended.getByRole("alert")).toHaveText("The terminal is still open; exit it first. The copy is stopped.");
  await expect(box).toHaveValue("go on");
  const go = ended.getByRole("button", { name: "Continue here" });
  await expect(go).toBeFocused();
  expect(fake.stopCalls()).toHaveLength(1);
  await page.keyboard.press("Enter");
  await expect.poll(() => fake.started().length).toBe(2);
  await expect(ended.getByRole("alert")).toHaveText("The terminal is still open; exit it first. The copy is stopped.");
  await expect(note(page, "old chat")).toHaveCount(0);
});

test("a_second_press_posts_nothing_and_a_second_pages_continue_shows_the_servers_409", async ({ page, context }) => {
  // Catches a button that takes a second press while its continue is on its way, and a refusal from the server shown nowhere.
  fake.unlistedBg();
  const id = sessionId();
  const ended = await endedPanel(page, id);
  await ended.getByRole("textbox", { name: "Its next message" }).fill("go on");
  const reply = page.waitForResponse("**/sessions/continue");
  await page.keyboard.press("Meta+Enter");
  await page.keyboard.press("Enter");
  expect((await reply).status()).toBe(201);
  await page.keyboard.press("Enter");
  await expect(ended.getByText("Starting...")).toBeVisible();
  // The ended record stays through the 201, so a second page still offers it, and the server refuses it.
  const other = await context.newPage();
  await other.goto("/work.html");
  await other.locator(".character.ended").filter({ hasText: "old chat" }).click();
  const second = panel(other, "old chat");
  await second.getByRole("textbox", { name: "Its next message" }).fill("go on too");
  await second.getByRole("button", { name: "Continue here" }).click();
  await expect(second.getByRole("alert")).toHaveText("It is already continuing here.");
  expect(fake.started()).toHaveLength(1);
});
