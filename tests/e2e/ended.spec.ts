import { expect, test, type Page } from "@playwright/test";
import { house, item, lead, noDialog, panel, stubStream, town } from "./stream.ts";

// Ended terminal sessions on the pages: the town's greyed figure and hidden list, the plain list's row and the panel they
// open, and the line a live terminal session's panel says. What the pure tests can't catch: the panel turning in place,
// the keys, and the words on the page. Continue here itself is `continue.spec.ts`'s (the stream is stubbed here, nothing is served).

const HOUR = 3_600_000;
/** The terminal session `s1` that left the list two hours ago, in a subfolder of its house `alpha`. */
const gone = (over: Record<string, unknown> = {}) => ({ sessionId: "s1", name: "lead-1", cwd: "/work/alpha/packages/web", endedAt: Date.now() - 2 * HOUR, letter: 1, ...over });
/** The house `alpha` with `leads`, and its ended sessions when there are any. */
const alpha = (leads: unknown[], ended?: unknown[]) => ({ ...house("alpha", leads), ...(ended ? { ended } : {}) });

/** Serves one letter of `s1`'s, and the stream `initial`; gives the stream's `send`. */
async function serve(page: Page, initial: unknown) {
  await page.route("**/letters?*", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: "L1", from: "s1", name: "lead-1", text: "Everything is wired up.", at: Date.now() - 2 * HOUR }]) }));
  return stubStream(page, initial);
}

test("a_terminal_leads_open_panel_turns_into_the_ended_panel_in_place_and_the_ended_session_is_never_walked_to", async ({ page }) => {
  // Catches a panel that closes when its lead leaves the list, one that keeps its Go to terminal line, a box that takes the focus, and Space reaching an ended session.
  const stream = await serve(page, town([alpha([lead({})])]));
  await page.goto("/");
  await expect(page.locator("canvas")).toHaveCount(1);
  await item(page, /^lead-1,/).click();
  const live = panel(page, "lead-1");
  await expect(live.getByRole("button", { name: "Go to terminal" })).toBeVisible();
  await expect(live.getByText("To bring it here: type /exit in its terminal, then Continue here keeps its id and letters.")).toBeVisible();

  stream.send(town([alpha([], [gone()])]));
  const ended = panel(page, "lead-1");
  await expect(ended.getByText("Ended in its terminal 2 h ago")).toBeVisible();
  await expect(ended.getByText("Folder: packages/web")).toBeVisible();
  await expect(ended.getByText("Everything is wired up.")).toBeVisible();
  for (const name of ["Go to terminal", "Terminal-only", "Close session"]) await expect(ended.getByRole("button", { name })).toHaveCount(0);
  await expect(ended.getByText("/exit")).toHaveCount(0);
  await expect(ended.locator(".attach-line")).toHaveCount(0);
  await expect(ended.getByText("Runs it again here under the same id, with your message first. Its terminal must be closed.")).toBeVisible();
  // The box takes no focus by itself; the button waits for a message.
  const box = ended.getByRole("textbox", { name: "Its next message" });
  await expect(box).not.toBeFocused();
  // The box says what it is in words on the page, not only to a screen reader.
  await expect(ended.locator("label.next-message-label").getByText("Its next message", { exact: true })).toBeVisible();
  const go = ended.getByRole("button", { name: "Continue here" });
  await expect(go).toBeDisabled();
  await expect(ended.getByText("Write its next message first.")).toBeVisible();
  await box.click();
  await page.keyboard.type("first");
  await page.keyboard.press("Enter");
  await page.keyboard.type("second");
  await expect(box).toHaveValue("first\nsecond");
  await expect(go).toBeEnabled();
  await expect(ended.getByText("Write its next message first.")).toHaveCount(0);

  // The town keeps it by its door in the hidden list, and no key walks to it.
  // The first Escape leaves the text box, the second closes the panel.
  await page.keyboard.press("Escape");
  await expect(box).not.toBeFocused();
  await page.keyboard.press("Escape");
  await expect(ended).toHaveCount(0);
  await expect(item(page, /^lead-1, alpha, terminal session, ended in its terminal 2 h ago$/)).toBeVisible();
  await page.keyboard.press("Space");
  await page.keyboard.press("Shift+Space");
  await noDialog(page);
});

test("the_ended_record_going_closes_the_panel_unless_the_same_state_lists_the_session_as_a_lead", async ({ page }) => {
  const stream = await serve(page, town([alpha([], [gone()])]));
  await page.goto("/work.html");
  await page.getByRole("button", { name: /lead-1 · ended in its terminal 2 h ago/ }).click();
  await expect(panel(page, "lead-1").getByText("Ended in its terminal 2 h ago")).toBeVisible();
  // Resumed by hand and listed again: the lead's own panel, the same session.
  stream.send(town([alpha([lead({ name: "lead-1" })])]));
  await expect(panel(page, "lead-1").getByRole("button", { name: "Go to terminal" })).toBeVisible();
  await expect(panel(page, "lead-1").getByText("Ended in its terminal")).toHaveCount(0);
  // Gone from the list again, and now from the ended ones too (twelve hours, or its project removed).
  stream.send(town([alpha([], [gone()])]));
  await expect(panel(page, "lead-1").getByText("Ended in its terminal 2 h ago")).toBeVisible();
  stream.send(town([alpha([])]));
  await expect(panel(page, "lead-1")).toHaveCount(0);
});

test("the_plain_lists_greyed_row_opens_the_panel_and_holds_no_chip_no_red_and_no_need", async ({ page }) => {
  await serve(page, town([alpha([lead({ id: "s2", name: "busy" })], [gone(), gone({ sessionId: "s3", name: "older", endedAt: Date.now() - 5 * HOUR }), gone({ sessionId: "s4", name: "oldest", endedAt: Date.now() - 6 * HOUR }), gone({ sessionId: "s5", name: "fourth", endedAt: Date.now() - 7 * HOUR })])]));
  await page.goto("/work.html");
  const section = page.locator('section[aria-label="alpha"]');
  // Every ended session has a row, not only three, after the house's leads.
  await expect(section.locator(".character")).toHaveText([/busy/, /lead-1 · ended in its terminal 2 h ago/, /older · ended in its terminal 5 h ago/, /oldest · ended in its terminal 6 h ago/, /fourth · ended in its terminal 7 h ago/]);
  await expect(section.locator(".character.ended")).toHaveCount(4);
  await expect(section.locator(".chip")).toHaveCount(0);
  await expect(section).not.toHaveClass(/needs_you/);
  await expect(page.getByRole("list", { name: /needs you|waiting/i })).toHaveCount(0);
  // Space walks what needs you: nothing, and never an ended session.
  await page.keyboard.press("Space");
  await noDialog(page);
  await section.locator(".character.ended").first().click();
  await expect(panel(page, "lead-1").getByText("Ended in its terminal 2 h ago")).toBeVisible();
  await expect(panel(page, "lead-1").getByText("Folder: packages/web")).toBeVisible();
  await expect(panel(page, "lead-1").getByText("Everything is wired up.")).toBeVisible();
});

test("the_exit_line_shows_on_an_unmarked_terminal_leads_panel_only_and_bg_is_said_nowhere", async ({ page }) => {
  const marked = lead({ id: "s2", name: "marked", terminalOnly: true });
  const background = lead({ id: "s3", name: "bg-lead", kind: "background", shortId: "abcd1234", tty: null });
  const withSub = lead({ id: "s4", name: "parent", subagents: [{ id: "x1", name: "helper", stage: "working", activity: null, step: null }] });
  await serve(page, town([alpha([lead({}), marked, background, withSub], [gone({ sessionId: "s9", name: "ended-one" })])]));
  await page.goto("/work.html");
  const words = "To bring it here: type /exit in its terminal, then Continue here keeps its id and letters.";
  const open = async (name: string, row = ".character") => {
    await page.locator(`section[aria-label="alpha"] ${row}`).filter({ hasText: name }).first().click();
    return panel(page, name);
  };
  await expect(await open("lead-1")).toContainText(words);
  await expect(await open("marked")).not.toContainText("To bring it here");
  // The attach line's own hint, "Ctrl+Z leaves (/exit doesn't)", stays on a background lead's panel; the terminal line does not.
  await expect(await open("bg-lead")).not.toContainText("To bring it here");
  await expect(await open("helper", 'ul[aria-label="parent subagents"] .character')).not.toContainText("To bring it here");
  await expect(await open("parent")).toContainText(words);
  await expect(await open("ended-one")).not.toContainText("To bring it here");
  // `/bg` was taken off the page on purpose: a session joins by resume, never by it. Check the last panel and the page under it.
  expect(await page.locator("body").innerText()).not.toContain("/bg");
  for (const name of ["lead-1", "marked", "bg-lead"]) {
    await open(name);
    expect(await page.locator("body").innerText()).not.toContain("/bg");
  }
});
