import { expect, test, type Locator } from "@playwright/test";
import { asker, asks, inTerminal, ledger, LOW, MIN, settle } from "./briefs.ts";
import { after, BACKGROUND, box, dialog, entry, lead, LOW_CARD, open, sized, TERMINAL, waitingOn } from "./closed-cards.ts";

// A card something else closes while the user's own answer is on its way: in the undo window, or posted and waiting for
// its reply. The foot then says the answer was not sent, or that it was. The clock is paused once the list is in, so
// nothing but `clock.runFor` moves the page.

const ANSWERED = { [LOW.question]: "settings" };

// What the foot says of a card the terminal-only mark closed while the answer was on its way.
const LEFT = "Left to Terminal: its answer is given there.";
const MARKED_LINE = "Your answer here was not sent: the session is terminal-only now.";

// The added line by who closed the card, with the box's own words.
const CANCELLED: { name: string; leads: Record<string, unknown>; by: string; words: string; line: string }[] = [
  { name: "the_terminal", leads: TERMINAL, by: "terminal", words: "Answered in Terminal: settings", line: "Your answer here was not sent: the terminal's came first." },
  { name: "a_terminal_of_an_unknown_app", leads: inTerminal(null), by: "terminal", words: "Answered in the terminal: settings", line: "Your answer here was not sent: the terminal's came first." },
  { name: "a_dropped_hook", leads: TERMINAL, by: "dropped", words: "Closed in Terminal without an answer (Esc, or the session ended).", line: "Your answer here was not sent: the dialog closed first." },
  { name: "elsewhere", leads: BACKGROUND, by: "elsewhere", words: "Answered elsewhere: settings", line: "Your answer here was not sent: another came first." },
  { name: "a_leads_terminal", leads: BACKGROUND, by: "terminal", words: "Answered elsewhere: settings", line: "Your answer here was not sent: another came first." },
  { name: "another_funtown_page", leads: TERMINAL, by: "funtown", words: "Answered on another Funtown page.", line: "Your answer here was not sent: another came first." },
  { name: "the_terminal_only_mark", leads: TERMINAL, by: "terminal-only", words: LEFT, line: MARKED_LINE },
];
for (const row of CANCELLED) {
  test(`closed_by_${row.name}_in_the_undo_window_the_yellow_foot_says_why_my_answer_was_not_sent`, async ({ page }) => {
    // Catches an undo window that vanishes without a word, or still sends on Space or at its end.
    const { answers, send, brief } = await open(page, ledger([asker(row.leads)], [LOW_CARD]));
    await page.clock.runFor(1000);
    await page.keyboard.press("Enter");
    await expect(brief.getByRole("status")).toContainText("Sending prefs");
    send(after([lead(row.leads)], [entry(row.by, row.by === "dropped" ? undefined : ANSWERED)]));
    await expect(box(brief)).toHaveText(row.words);
    await expect(box(brief)).toHaveClass(/\byellow\b/);
    await expect(brief.getByRole("status").filter({ hasText: "not sent" })).toHaveText(row.line);
    await page.keyboard.press("Space");
    await page.clock.runFor(2000);
    await settle(page);
    expect(answers).toEqual([]);
    await expect(brief.getByRole("status").filter({ hasText: "not sent" })).toHaveText(row.line);
  });
}

const CLOSED = "This request is already closed.";
const LATE = "Your answer here was not sent: the terminal's came first.";
/** A reply to /answer that waits until `reply(status)` is called. */
function held() {
  let reply!: (status: number) => void;
  return { status: new Promise<number>((go) => (reply = go)), reply: (status: number) => reply(status) };
}
/** The line that says the answer was not sent. */
const unsent = (brief: Locator) => brief.getByRole("status").filter({ hasText: "not sent" });

for (const [by, words, why] of [
  ["terminal", "Answered in Terminal: settings", LATE],
  ["funtown", "Answered on another Funtown page.", "Your answer here was not sent: another came first."],
  ["terminal-only", LEFT, MARKED_LINE],
] as const) {
  test(`a_404_after_the_${by}_entry_came_turns_the_waiting_card_into_the_yellow_foot_at_once`, async ({ page }) => {
    // Catches a foot that shows before the reply decides, and a late answer that reads as sent or as nothing of mine.
    const { status, reply } = held();
    const { answers, send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", status);
    await brief.getByRole("button", { name: /^Send/ }).click();
    await expect.poll(() => answers.length).toBe(1);
    const frame = page.waitForResponse(/\/stream$/);
    send(after(undefined, [entry(by, ANSWERED)]));
    await frame;
    await settle(page);
    await expect(brief).toHaveCount(1);
    await expect(box(brief)).toHaveCount(0);
    reply(404);
    await expect(box(brief)).toHaveText(words);
    await expect(box(brief)).toHaveClass(/\byellow\b/);
    await expect(unsent(brief)).toHaveText(why);
    await expect(page.getByText(CLOSED)).toHaveCount(0);
    await expect(page.getByText("Sent.")).toHaveCount(0);
    expect(answers.length).toBe(1);
  });
}

for (const code of [204, 404] as const) {
  test(`in_a_pane_with_two_cards_a_${code}_after_the_entry_came_still_decides_the_foot`, async ({ page }) => {
    // Catches a pane that makes its cards anew as it drops to one open card, so the answer in flight is forgotten: the
    // user's own answer then reads as another page's, or a late one as nothing of the user's.
    const { status, reply } = held();
    const other = sized("q2", 3 * MIN);
    const { answers, send, brief } = await open(page, waitingOn([LOW_CARD, other]), "csv-export", status);
    await brief.first().getByRole("button", { name: /^Send/ }).click();
    await expect.poll(() => answers.length).toBe(1);
    const frame = page.waitForResponse(/\/stream$/);
    send(waitingOn([other], [entry(code === 204 ? "funtown" : "terminal", ANSWERED)]));
    await frame;
    await settle(page);
    await expect(brief).toHaveCount(2);
    await expect(box(brief)).toHaveCount(0);
    reply(code);
    if (code === 204) {
      await expect(dialog(page).getByRole("status").filter({ hasText: "Sent." })).toBeVisible();
      await expect(brief).toHaveCount(1);
      await expect(box(brief)).toHaveCount(0);
    } else {
      await expect(box(brief.first())).toHaveClass(/\byellow\b/);
      await expect(unsent(brief.first())).toHaveText(LATE);
    }
  });
}

test("in_a_pane_that_drops_to_one_open_card_a_window_the_close_stopped_still_says_not_sent", async ({ page }) => {
  // Catches the undo window dropped without a word as a second card arrives, or forgotten as the pane goes back to one.
  const { answers, send, brief } = await open(page, waitingOn([LOW_CARD]));
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(brief.getByRole("status")).toContainText("Sending prefs");
  const other = sized("q2", 3 * MIN);
  send(waitingOn([LOW_CARD, other]));
  await expect(brief).toHaveCount(2);
  await expect(brief.first().locator(".sending")).toBeVisible();
  send(waitingOn([other], [entry("terminal", ANSWERED)]));
  await expect(box(brief.first())).toHaveClass(/\byellow\b/);
  await expect(unsent(brief.first())).toHaveText(LATE);
  await page.clock.runFor(2000);
  await settle(page);
  expect(answers).toEqual([]);
});

for (const [by, words, why] of [["terminal", "Answered in Terminal: settings", LATE], ["terminal-only", LEFT, MARKED_LINE]] as const) {
  test(`a_404_before_the_${by}_entry_says_already_closed_and_turns_into_the_yellow_foot_when_it_comes`, async ({ page }) => {
    // Catches a late answer whose foot says nothing of it because the stream was slower than the reply.
    const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", 404);
    await brief.getByRole("button", { name: /^Send/ }).click();
    await expect(brief.getByRole("alert")).toHaveText(CLOSED);
    await expect(box(brief)).toHaveCount(0);
    send(after(undefined, [entry(by, by === "terminal" ? ANSWERED : undefined)]));
    await expect(box(brief)).toHaveText(words);
    await expect(box(brief)).toHaveClass(/\byellow\b/);
    await expect(unsent(brief)).toHaveText(why);
    await expect(brief.getByRole("alert")).toHaveCount(0);
  });
}

test("my_answer_taken_just_before_the_mark_reads_sent_and_not_left_to_the_terminal", async ({ page }) => {
  // Catches the mark in the State deciding over the reply: the answer was taken, so nothing is left for the terminal.
  const { status, reply } = held();
  const { answers, send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", status);
  await brief.getByRole("button", { name: /^Send/ }).click();
  await expect.poll(() => answers.length).toBe(1);
  const frame = page.waitForResponse(/\/stream$/);
  send(after([lead({ terminalOnly: true })], [entry("funtown", ANSWERED)]));
  await frame;
  await settle(page);
  await expect(box(brief)).toHaveCount(0);
  reply(204);
  await expect(dialog(page).getByRole("status").filter({ hasText: "Sent." })).toBeVisible();
  await expect(box(brief)).toHaveCount(0);
  await expect(unsent(brief)).toHaveCount(0);
});

test("a_404_with_no_entry_ever_leaves_the_already_closed_message", async ({ page }) => {
  const { brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", 404);
  await brief.getByRole("button", { name: /^Send/ }).click();
  await expect(brief.getByRole("alert")).toHaveText(CLOSED);
  await page.clock.runFor(70_000);
  await expect(brief.getByRole("alert")).toHaveText(CLOSED);
  await expect(box(brief)).toHaveCount(0);
});

for (const then of ["nothing", "a_404_on_a_retry", "a_retry_stopped_in_its_window"] as const) {
  test(`my_answer_that_got_no_reply_and_was_taken_reads_answered_in_funtown_after_${then}`, async ({ page }) => {
    // Catches the user's own answer read as another page's, or as not sent, because the connection dropped before the reply.
    const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", 0);
    const button = brief.getByRole("button", { name: /^Send/ });
    await button.click();
    await expect(brief.getByRole("alert")).toHaveText("Couldn't reach Funtown.");
    if (then === "a_404_on_a_retry") {
      await page.route("**/answer", (r) => r.fulfill({ status: 404, body: "" }));
      await button.click();
      await expect(brief.getByRole("alert")).toHaveText(CLOSED);
    } else if (then === "a_retry_stopped_in_its_window") {
      await page.clock.runFor(1000);
      await page.keyboard.press("Enter");
      await expect(brief.locator(".sending")).toBeVisible();
    }
    send(after(undefined, [entry("funtown")]));
    await expect(box(brief)).toHaveText("Answered in Funtown.");
    await expect(box(brief)).toHaveClass(/\bgreen\b/);
    await expect(unsent(brief)).toHaveCount(0);
    await expect(brief.getByRole("alert")).toHaveCount(0);
  });
}

test("my_answer_whose_connection_drops_after_the_entry_came_reads_answered_in_funtown", async ({ page }) => {
  // Catches the same misreading when the server's close reaches the page before the lost reply does.
  const { status, reply } = held();
  const { answers, send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", status);
  await brief.getByRole("button", { name: /^Send/ }).click();
  await expect.poll(() => answers.length).toBe(1);
  const frame = page.waitForResponse(/\/stream$/);
  send(after(undefined, [entry("funtown")]));
  await frame;
  await settle(page);
  await expect(box(brief)).toHaveCount(0);
  reply(0);
  await expect(box(brief)).toHaveText("Answered in Funtown.");
  await expect(unsent(brief)).toHaveCount(0);
});

test("a_send_with_no_reply_before_the_card_came_back_open_does_not_claim_a_later_close", async ({ page }) => {
  // Catches another page's answer claimed as the user's: the card came back open, so their send was never taken.
  const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", 0);
  await brief.getByRole("button", { name: /^Send/ }).click();
  await expect(brief.getByRole("alert")).toHaveText("Couldn't reach Funtown.");
  send(after(undefined, [entry("dropped")]));
  await expect(box(brief)).toBeVisible();
  send(ledger([asker(TERMINAL)], [LOW_CARD]));
  await expect(box(brief)).toHaveCount(0);
  send(after(undefined, [entry("funtown")]));
  await expect(box(brief)).toHaveText("Answered on another Funtown page.");
});

test("a_failed_send_that_was_no_404_adds_no_line_when_the_terminal_answers_later", async ({ page }) => {
  // Catches an old failure (a stale token, the server down) read as an answer that came too late.
  const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", 403);
  await brief.getByRole("button", { name: /^Send/ }).click();
  await expect(brief.getByRole("alert")).toHaveText("Answer failed (403).");
  send(after(undefined, [entry("terminal", ANSWERED)]));
  await expect(box(brief)).toHaveClass(/\bgreen\b/);
  await expect(unsent(brief)).toHaveCount(0);
});

for (const way of ["window", "404"] as const) {
  test(`a_card_back_open_after_my_answer_was_stopped_by_the_${way}_starts_clean`, async ({ page }) => {
    // Catches a card that comes back with "already closed" on it, its old window running again, or a later close
    // blamed on the answer of before.
    const { answers, send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", 404);
    await page.clock.runFor(1000);
    if (way === "window") await page.keyboard.press("Enter");
    else await brief.getByRole("button", { name: /^Send/ }).click();
    await expect(brief.locator(way === "window" ? ".sending" : ".error")).toBeVisible();
    send(after(undefined, [entry("dropped")]));
    await expect(unsent(brief)).toHaveText("Your answer here was not sent: the dialog closed first.");
    send(ledger([asker(TERMINAL)], [LOW_CARD]));
    await expect(brief.getByRole("button", { name: /^Send/ })).toBeVisible();
    await expect(brief.getByRole("alert")).toHaveCount(0);
    await page.clock.runFor(2000);
    await settle(page);
    expect(answers.length).toBe(way === "window" ? 0 : 1);
    send(after(undefined, [entry("terminal", ANSWERED)]));
    await expect(box(brief)).toHaveClass(/\bgreen\b/);
    await expect(unsent(brief)).toHaveCount(0);
  });
}

for (const [by, foot, colour] of [["terminal", "Answered in Terminal: settings", /\bgreen\b/], ["terminal-only", LEFT, /\bplain\b/]] as const) {
  test(`an_ask_the_queen_window_cancelled_by_a_${by}_close_posts_nothing_and_adds_no_line`, async ({ page }) => {
    // Catches a question to the Queen read as an answer that was not sent.
    const card = asks([LOW], ["low"], [0], { word: { state: "idle" } });
    const { words, answers, send, brief } = await open(page, ledger([asker(TERMINAL)], [card]));
    await page.clock.runFor(1000);
    await page.keyboard.press("q");
    await expect(brief.getByRole("status").filter({ hasText: "Asking the Queen" })).toBeVisible();
    send(after(undefined, [entry(by, by === "terminal" ? ANSWERED : undefined)]));
    await expect(box(brief)).toHaveText(foot);
    await expect(box(brief)).toHaveClass(colour);
    await page.keyboard.press("Space");
    await page.clock.runFor(2000);
    await settle(page);
    await expect(unsent(brief)).toHaveCount(0);
    expect([...words, ...answers]).toEqual([]);
  });
}

// "Sent" on each kind of session: while the card is still in the State, and as the note left in its place.
for (const [name, leads, words] of [
  ["a_terminal_session", TERMINAL, "Sent. The agent goes on. Its dialog in Terminal closes by itself; nothing to do there."],
  ["a_session_in_an_unknown_app", inTerminal(null), "Sent. The agent goes on. Its dialog in the terminal closes by itself; nothing to do there."],
  ["a_background_lead", BACKGROUND, "Sent. The agent goes on."],
] as const) {
  test(`sent_on_${name}_says_${name === "a_background_lead" ? "nothing_of" : "what_becomes_of"}_a_terminals_dialog`, async ({ page }) => {
    // Catches the user going to the terminal to check a dialog that closes by itself, or a lead's note naming one.
    const { send, brief } = await open(page, ledger([asker(leads)], [LOW_CARD]));
    await brief.getByRole("button", { name: /^Send/ }).click();
    await expect(brief.getByRole("status")).toHaveText(words);
    send(after([lead(leads)], [entry("funtown", ANSWERED)]));
    await expect(brief).toHaveCount(0);
    const note = dialog(page).getByRole("status");
    await expect(note).toHaveText(words);
    await page.clock.runFor(2900);
    await expect(note).toHaveText(words);
    await page.clock.runFor(100);
    await expect(note).toHaveCount(0);
  });
}
