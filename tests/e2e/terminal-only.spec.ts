import { expect, test, type Locator, type Page } from "@playwright/test";
import { asker, asks, implementer, inTerminal, ledger, LOW, NOW, MIN } from "./briefs.ts";
import { after, BACKGROUND, box, dialog, entry, lead, LOW_CARD, next, open, TERMINAL } from "./closed-cards.ts";
import { waiting } from "./stream.ts";

// The Terminal-only button, on a card and on a panel, and the card it leaves in its pane. The clock is paused, so
// nothing but a click or `clock.runFor` moves the page.

/** The mark's own button: its name is the whole word, so "Open Terminal" is not it. */
const button = (where: Locator | Page) => where.getByRole("button", { name: "Terminal-only", exact: true });

/** The marks route's reply, one per request in order, each sent once `after` resolves; the last repeats. */
type Reply = { status: number; body?: string; after?: Promise<void> };

/** Opens the page as `open` does, and records each POST /sessions/terminal-only (its body and whether it carried the page token). */
async function openMarked(page: Page, initial: unknown, name = "", replies: Reply[] = [{ status: 204 }]) {
  const posts: { body: unknown; token: boolean }[] = [];
  const jumps: unknown[] = [];
  const opened = await open(page, initial, name);
  await page.route("**/sessions/terminal-only", async (r) => {
    const reply = replies[Math.min(posts.length, replies.length - 1)];
    posts.push({ body: r.request().postDataJSON(), token: !!(await r.request().headerValue("x-funtown-token")) });
    await reply.after;
    return r.fulfill({ status: reply.status, contentType: "text/plain", body: reply.body ?? "" });
  });
  await page.route("**/jump", (r) => {
    jumps.push(r.request().postDataJSON());
    return r.fulfill({ status: 204, body: "" });
  });
  return { ...opened, posts, jumps };
}
const bodies = (posts: { body: unknown }[]) => posts.map((p) => p.body);
const list = (page: Page) => page.locator('section[aria-label="ledgerline"]');
/** A terminal lead the State has marked terminal-only. */
const MARKED = { ...TERMINAL, terminalOnly: true };
const SUB = { ...asker({ ...TERMINAL, subagents: [implementer] }), needs: "question" };

test("the_button_on_a_card_posts_on_for_an_unmarked_session_and_off_for_a_marked_one_and_shows_the_state", async ({ page }) => {
  // Catches a button that posts the wrong side, shows what was clicked, or is missing the page token.
  const { posts, send } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  const card = list(page).getByRole("group", { name: /request$/ });
  await expect(button(card)).toHaveAttribute("aria-pressed", "false");
  await expect(button(card)).toHaveAccessibleDescription("keep its asks in its terminal");
  await button(card).click();
  await expect.poll(() => bodies(posts)).toEqual([{ session: "s1", on: true }]);
  expect(posts[0].token).toBe(true);
  // Not pressed until the State says so.
  await expect(button(card)).toHaveAttribute("aria-pressed", "false");
  send(ledger([asker(MARKED)], [LOW_CARD]));
  await expect(button(card)).toHaveAttribute("aria-pressed", "true");
  await expect(button(card)).toHaveAccessibleDescription("its asks stay in its terminal");
  await button(card).click();
  await expect.poll(() => bodies(posts)).toEqual([{ session: "s1", on: true }, { session: "s1", on: false }]);
});

test("the_button_on_the_panel_sits_beside_go_to_terminal_and_a_subagents_panel_posts_its_leads_id", async ({ page }) => {
  const { posts } = await openMarked(page, ledger([SUB], []));
  await page.locator(".character").filter({ hasText: "implementer-1" }).first().click({ position: { x: 5, y: 5 } });
  const panel = dialog(page, "implementer-1");
  await expect(panel.getByRole("button", { name: "Go to terminal" })).toBeVisible();
  await expect(button(panel)).toHaveAttribute("aria-pressed", "false");
  // On one row, though the button's small words don't fit beside them.
  const [go, mark] = await Promise.all([panel.getByRole("button", { name: "Go to terminal" }).boundingBox(), button(panel).boundingBox()]);
  expect(Math.abs(go!.y - mark!.y)).toBeLessThan(5);
  await button(panel).click();
  await expect.poll(() => bodies(posts)).toEqual([{ session: "s1", on: true }]);
});

test("no_button_shows_on_a_background_leads_card_or_panel", async ({ page }) => {
  await openMarked(page, ledger([asker({ ...BACKGROUND, cwd: "/work/funtown" })], [LOW_CARD]), "csv-export");
  await expect(dialog(page).getByRole("group", { name: /request$/ })).toBeVisible();
  await expect(button(page)).toHaveCount(0);
});

for (const refusal of [
  { name: "404_with_a_text", status: 404, body: "", shown: "Terminal-only failed (404)." },
  { name: "500_with_its_reason", status: 500, body: "Couldn't save the terminal-only mark: disk full", shown: "Couldn't save the terminal-only mark: disk full" },
]) {
  test(`a_refused_mark_${refusal.name}_shows_beside_the_button_and_a_second_click_goes_on`, async ({ page }) => {
    const { posts } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]), "", [refusal, { status: 204 }]);
    const card = list(page).getByRole("group", { name: /request$/ });
    await button(card).click();
    await expect(card.getByRole("alert")).toHaveText(refusal.shown);
    await expect(button(card)).toHaveAttribute("aria-pressed", "false");
    await button(card).click();
    await expect(card.getByRole("alert")).toHaveCount(0);
    expect(posts).toHaveLength(2);
  });
}

test("a_mark_that_cannot_reach_the_server_says_so", async ({ page }) => {
  await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  await page.route("**/sessions/terminal-only", (r) => r.abort("connectionrefused"));
  const card = list(page).getByRole("group", { name: /request$/ });
  await button(card).click();
  await expect(card.getByRole("alert")).toHaveText("Couldn't reach Funtown.");
});

test("a_second_click_while_one_is_posting_posts_nothing_and_enter_presses_the_focused_button", async ({ page }) => {
  // Catches a double post, and a disabled button that drops the keyboard's place.
  let reply = () => {};
  const held = new Promise<void>((done) => (reply = done));
  const { posts } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]), "", [{ status: 204, after: held }]);
  const card = list(page).getByRole("group", { name: /request$/ });
  await button(card).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => posts.length).toBe(1);
  await expect(button(card)).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Enter");
  await expect(button(card)).toBeEnabled();
  await expect(button(card)).toBeFocused();
  // A mouse click takes the focus off a button (keys.ts), so it comes last.
  await button(card).click();
  reply();
  await expect(button(card)).toHaveAttribute("aria-busy", "false");
  expect(bodies(posts)).toEqual([{ session: "s1", on: true }]);
});

test("a_card_closed_by_the_mark_stays_plain_with_its_jump_and_the_pressed_button", async ({ page }) => {
  // Catches a card that vanishes with the mark, a foot that says who answered, or a dimmed way to the dialog.
  const { posts, jumps, send, brief } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export");
  await expect(button(brief)).toHaveAttribute("aria-pressed", "false");
  send(after([lead({ terminalOnly: true })], [entry("terminal-only")]));
  await expect(box(brief)).toHaveText("Left to Terminal: its answer is given there.");
  await expect(box(brief)).toHaveClass(/\bplain\b/);
  await expect(next(brief)).toContainText("Nothing to do here.");
  await expect(brief.getByRole("button", { name: /^Send/ })).toHaveCount(0);
  await expect(brief.locator(".ask")).toHaveCSS("opacity", /^0\.\d+$/);
  await expect(brief.locator(".term-line")).toHaveCSS("opacity", "1");
  await expect(brief.locator(".term-words")).toHaveText("Waiting in Terminal, the tab in funtown");
  await brief.getByRole("button", { name: "Go to its tab" }).click();
  await expect.poll(() => jumps).toEqual([{ lead: "s1" }]);
  await expect(button(brief)).toHaveAttribute("aria-pressed", "true");
  await button(brief).click();
  await expect.poll(() => bodies(posts)).toEqual([{ session: "s1", on: false }]);
  await page.clock.runFor(70_000);
  await expect(box(brief)).toHaveText("Left to Terminal: its answer is given there.");
});

test("a_closed_card_of_an_unknown_app_says_the_terminal_and_has_the_button_but_no_jump", async ({ page }) => {
  const { brief, send } = await openMarked(page, ledger([asker(inTerminal(null))], [LOW_CARD]), "csv-export");
  await expect(button(brief)).toBeVisible();
  send(after([lead({ ...inTerminal(null), terminalOnly: true })], [entry("terminal-only")]));
  await expect(box(brief)).toHaveText("Left to the terminal: its answer is given there.");
  await expect(button(brief)).toHaveAttribute("aria-pressed", "true");
});

test("a_card_closed_another_way_has_no_button", async ({ page }) => {
  const { brief, send } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export");
  send(after(undefined, [entry("terminal")]));
  await expect(box(brief)).toHaveText("Answered in Terminal.");
  await expect(button(brief)).toBeHidden();
});

test("unmarking_does_not_bring_the_closed_card_back", async ({ page }) => {
  const { brief, send } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export");
  send(after([lead({ terminalOnly: true })], [entry("terminal-only")]));
  await expect(box(brief)).toBeVisible();
  send(after([lead()], [entry("terminal-only")]));
  await expect(button(brief)).toHaveAttribute("aria-pressed", "false");
  await expect(box(brief)).toHaveText("Left to Terminal: its answer is given there.");
  await expect(brief.getByRole("button", { name: /^Send/ })).toHaveCount(0);
});

test("two_cards_in_one_pane_both_close_and_stay", async ({ page }) => {
  const second = asks([LOW], ["low"], [0], { id: "q2", at: NOW - 2 * MIN });
  const { send } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD, second]), "csv-export");
  send(after([lead({ terminalOnly: true })], [entry("terminal-only", undefined, "q1"), entry("terminal-only", undefined, "q2")]));
  await expect(dialog(page).locator(".closed-box")).toHaveCount(2);
  await expect(dialog(page).locator(".closed-box")).toHaveText(["Left to Terminal: its answer is given there.", "Left to Terminal: its answer is given there."]);
  await expect(button(dialog(page).locator(".answer-card").first())).toHaveAttribute("aria-pressed", "true");
});

test("a_card_not_in_a_pane_leaves_the_list_at_once_when_the_mark_closes_it", async ({ page }) => {
  const { send } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  await expect(list(page).getByRole("group", { name: /request$/ })).toBeVisible();
  send(after([lead({ terminalOnly: true })], [entry("terminal-only")]));
  await expect(list(page).getByRole("group", { name: /request$/ })).toHaveCount(0);
  await expect(page.getByText("Left to Terminal")).toHaveCount(0);
});

test("the_pressed_button_keeps_its_focus_when_the_card_closes_and_enter_on_it_posts_the_off", async ({ page }) => {
  // Catches a button that is a new element after the close, which would drop the keyboard's place.
  const { posts, send, brief } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export");
  await button(brief).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => bodies(posts)).toEqual([{ session: "s1", on: true }]);
  send(after([lead({ terminalOnly: true })], [entry("terminal-only")]));
  await expect(box(brief)).toBeVisible();
  await expect(button(brief)).toHaveAttribute("aria-pressed", "true");
  await expect(button(brief)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => bodies(posts)).toEqual([{ session: "s1", on: true }, { session: "s1", on: false }]);
  await expect(button(brief)).toBeFocused();
});

test("marking_from_the_keyboard_in_the_undo_window_stops_my_answer_and_keeps_the_button_focused_for_the_undo", async ({ page }) => {
  // Catches the yellow foot taking the keyboard's place from the button that undoes the mark.
  const { answers, posts, send, brief } = await openMarked(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export");
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(brief.locator(".sending")).toBeVisible();
  await button(brief).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => bodies(posts)).toEqual([{ session: "s1", on: true }]);
  send(after([lead({ terminalOnly: true })], [entry("terminal-only")]));
  await expect(box(brief)).toHaveClass(/\byellow\b/);
  await expect(button(brief)).toHaveAttribute("aria-pressed", "true");
  await expect(button(brief)).toBeFocused();
  await page.clock.runFor(2000);
  expect(answers).toEqual([]);
  await page.keyboard.press("Enter");
  await expect.poll(() => bodies(posts)).toEqual([{ session: "s1", on: true }, { session: "s1", on: false }]);
  await expect(button(brief)).toBeFocused();
});

test("space_on_the_focused_button_walks_on_and_does_not_press_it", async ({ page }) => {
  // Why it is a button and not a checkbox: Space walks the urgency list everywhere.
  const other = waiting("s2", "other-lead", NOW - 2 * MIN);
  const { posts, brief } = await openMarked(page, ledger([asker(TERMINAL), other], [LOW_CARD]), "csv-export");
  await button(brief).focus();
  await page.keyboard.press("Space");
  await expect(dialog(page, "other-lead")).toBeVisible();
  expect(posts).toEqual([]);
});
