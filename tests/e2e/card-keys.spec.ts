import { expect, test, type Locator, type Page } from "@playwright/test";
import { showTerminal, stubStream } from "./stream.ts";
import { asker, asks, cardIn, EXTRAS, FOCUS, HIGH, ledger, line, LOW, MEDIUM, MEDIUM_PLAN, MIN, NO_PICK, NOW, ORDER, permission, planned, question, settle, SIZE, tile, TRIAL } from "./briefs.ts";

// The keys on an open card: Enter (it sends only an armed light card, else it says why), the undo window, 1 to 4 and D.
// The page's clock is paused once the list is in, so the 1 s arm, the 1.5 s undo window, the key line's 4 s and the
// button's 1 s ring pass only on `clock.runFor`.

/**
 * Opens the plain list (or, with `town`, the town page with the first character's pane open) on a stubbed stream with the
 * clock paused; records each POST /answer body and /word card and replies with `status`.
 */
async function open(page: Page, initial: unknown, status = 204, town = false) {
  const answers: unknown[] = [];
  const words: unknown[] = [];
  const stream = await stubStream(page, initial);
  await page.route("**/answer", (r) => {
    answers.push(r.request().postDataJSON());
    return r.fulfill({ status, contentType: "text/plain", body: "" });
  });
  await page.route("**/word", (r) => {
    words.push(r.request().postDataJSON());
    return r.fulfill({ status: 204, contentType: "text/plain", body: "" });
  });
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.clock.install();
  if (town) {
    await page.goto("/#need=s1%2Fs1");
    await expect(page.getByRole("dialog", { name: "csv-export details" })).toBeVisible();
  } else {
    await page.goto("/work.html");
    await expect(page.locator("section[aria-label]").first()).toBeVisible();
  }
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  return { answers, words, send: stream.send };
}

/** The card's undo window, while it shows. */
const sending = (brief: Locator) => brief.getByRole("status").filter({ hasText: "Sending" });

test("enter_waits_for_the_cards_first_second_then_sends_the_pick_after_the_undo_window", async ({ page }) => {
  // Catches a card that arrives under a key press being answered by it, and a send with no time to undo.
  const { answers } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await cardIn(page, "csv-export");
  const act = brief.getByRole("button", { name: "Send: Keep both" });
  await page.clock.runFor(999);
  await expect(act.locator("kbd")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(act.locator("kbd")).toHaveText("Enter");
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveText("Sending Keep both... Esc to undo");
  await page.clock.runFor(1499);
  await settle(page);
  expect(answers).toEqual([]);
  await page.clock.runFor(1);
  await expect.poll(() => answers).toEqual([{ card: "q1", decision: "allow", answers: { [MEDIUM.question]: "Keep both (Recommended)" } }]);
  await expect(brief.getByRole("status")).toHaveText("Sent. The agent goes on.");
});

test("a_card_closed_elsewhere_during_the_undo_window_says_already_closed_never_sent", async ({ page }) => {
  // Catches a send to a closed ask that reads as if the agent got it.
  await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]), 404);
  const brief = await armedCard(page);
  await page.keyboard.press("Enter");
  await page.clock.runFor(1500);
  await expect(brief.getByRole("alert")).toHaveText("This request is already closed.");
  await expect(brief).not.toContainText("Sent.");
});

/** Opens `name`'s card and waits out its first second, so Enter would answer it. */
async function armedCard(page: Page, name = "csv-export") {
  const brief = await cardIn(page, name);
  await page.clock.runFor(1000);
  await expect(brief.locator(".go kbd")).toHaveText("Enter");
  return brief;
}

test("esc_in_the_undo_window_stops_the_send_and_leaves_the_pane_open", async ({ page }) => {
  // Catches a misread pick that can't be caught, or an Esc that closes the pane instead.
  const { answers } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await armedCard(page);
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sending(brief)).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "csv-export details" })).toBeVisible();
  await page.clock.runFor(3000);
  await settle(page);
  expect(answers).toEqual([]);
  await expect(brief.getByRole("button", { name: "Send: Keep both" })).toBeEnabled();
});

test("space_in_the_undo_window_sends_at_once_and_opens_the_next_item", async ({ page }) => {
  // Catches Space dropping the waiting send when it walks on, or holding it for the rest of the window.
  const other = asker({ id: "s2", name: "report-page", needs: "waiting", since: NOW - MIN });
  const { answers } = await open(page, ledger([asker(), other], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await armedCard(page);
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toBeVisible();
  await page.keyboard.press("Space");
  await expect.poll(() => answers).toEqual([{ card: "q1", decision: "allow", answers: { [MEDIUM.question]: "Keep both (Recommended)" } }]);
  await expect(page.getByRole("dialog", { name: "report-page details" })).toBeVisible();
});

test("enter_typed_in_a_cards_text_box_leaves_the_box_keeps_the_text_says_typed_and_starts_the_second_again", async ({ page }) => {
  // Catches the Enter that ends a typed answer, or the next one a moment later, answering the card.
  const { answers } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await armedCard(page);
  const other = brief.getByRole("textbox", { name: `Other: ${MEDIUM.question}` });
  await other.fill("Drop it");
  await other.press("Enter");
  await expect(other).not.toBeFocused();
  await expect(other).toHaveValue("Drop it");
  await expect(line(brief)).toHaveText("Typed. Press Enter again to send.");
  await expect(sending(brief)).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText("One moment: Enter sends a second after the card shows.");
  await page.clock.runFor(1000);
  await expect(brief.locator(".go kbd")).toHaveText("Enter");
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveText("Sending Drop it... Esc to undo");
  await settle(page);
  expect(answers).toEqual([]);
});

test("enter_typed_in_an_other_box_of_an_incomplete_card_says_what_is_left_and_never_promises_a_send", async ({ page }) => {
  // Catches "Press Enter again to send" on a card where Enter would only say another question is open.
  const { answers } = await open(page, ledger([asker()], [asks([FOCUS, ORDER, SIZE], ["medium", "medium", "low"], [null, null, null])]));
  const brief = await cardIn(page, "csv-export");
  await page.clock.runFor(1000);
  await brief.getByRole("textbox", { name: `Other: ${FOCUS.question}` }).fill("Neither");
  await brief.getByRole("textbox", { name: `Other: ${FOCUS.question}` }).press("Enter");
  await expect(line(brief)).toHaveText("Typed. 2 left: choose an answer for Order first.");
  await currentIs(brief, 1);
  await settle(page);
  expect(answers).toEqual([]);
});

test("enter_typed_on_a_heavy_card_says_to_click_the_send_button", async ({ page }) => {
  // Catches a line that promises an Enter a heavy card never takes.
  const { answers } = await open(page, ledger([asker()], [asks([HIGH], ["high"], [0])]));
  const brief = await cardIn(page, "csv-export");
  const other = brief.getByRole("textbox", { name: `Other: ${HIGH.question}` });
  await other.fill("Not today");
  await other.press("Enter");
  await expect(other).not.toBeFocused();
  await expect(other).toHaveValue("Not today");
  await expect(line(brief)).toHaveText("Typed. Click the Send button to send.");
  await settle(page);
  expect(answers).toEqual([]);
});

test("enter_in_a_plans_note_is_a_new_line_and_sends_nothing", async ({ page }) => {
  // Catches the note's Enter being taken by the card, which would send the plan or swallow the line break.
  const { answers } = await open(page, ledger([asker({ needs: "plan" })], [planned(MEDIUM_PLAN)]));
  const brief = await cardIn(page, "csv-export");
  await tile(brief, "Keep planning").click();
  await page.clock.runFor(1000);
  const note = brief.getByRole("textbox", { name: "Note to the agent" });
  await note.fill("First");
  await note.press("Enter");
  await note.pressSequentially("Second");
  await expect(note).toHaveValue("First\nSecond");
  await expect(note).toBeFocused();
  await page.clock.runFor(1500);
  await settle(page);
  expect(answers).toEqual([]);
});

test("leaving_the_terminal_starts_the_cards_second_again", async ({ page }) => {
  // Catches an Enter meant for Claude, pressed as the user leaves the terminal, answering the card beside it.
  await page.routeWebSocket(/\/term/, () => {}); // a socket that stays open and says nothing
  await open(page, ledger([asker({ kind: "background", shortId: "abcd1234" })], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await armedCard(page);
  await page.getByRole("button", { name: "Show terminal" }).click();
  const typing = page.locator(".terminal textarea");
  await expect(typing).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Meta+Escape");
  await expect(typing).not.toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveCount(0);
  await page.clock.runFor(1000);
  await expect(brief.locator(".go kbd")).toHaveText("Enter");
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toBeVisible();
});

test("the_window_coming_to_the_front_starts_the_cards_second_again", async ({ page }) => {
  // Catches an Enter typed while switching back from another app answering the card.
  await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await armedCard(page);
  const cap = brief.locator(".go kbd");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(cap).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveCount(0);
  await page.clock.runFor(1000);
  await expect(cap).toHaveText("Enter");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(cap).toHaveCount(0);
});

test("a_held_enter_sends_once_and_a_repeat_never_arms", async ({ page }) => {
  // Catches a key held as the card arrives answering it, or a held key sending twice.
  const { answers } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await cardIn(page, "csv-export");
  await page.keyboard.down("Enter");
  await page.clock.runFor(1000);
  await expect(brief.locator(".go kbd")).toHaveText("Enter");
  await page.keyboard.down("Enter"); // a second down with no up is a repeat
  await page.keyboard.up("Enter");
  await expect(sending(brief)).toHaveCount(0);
  await page.keyboard.down("Enter");
  await expect(sending(brief)).toBeVisible();
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.clock.runFor(1500);
  await expect.poll(() => answers.length).toBe(1);
  await settle(page);
  expect(answers.length).toBe(1);
});

const RULED_MEDIUM = { level: "medium", reason: "Funtown's rule: not on the high or low list", source: "rule" };
const RULED_HIGH = { level: "high", reason: "Funtown's rule: git push leaves this Mac", source: "rule" };
const HIGH_STAKES = "High stakes: Enter doesn't send this card. Click the Send button.";
const A_CLICK = "A permission is answered by a click: Allow or Deny.";
const SAYS_WHY: [string, unknown, string, string][] = [
  ["a_high_question", asks([HIGH], ["high"], [0]), HIGH_STAKES, "High stakes: click to send"],
  ["a_high_plan", planned({ level: "high", reason: "the agent's word: high; drops a table", source: "agent" }), HIGH_STAKES, "High stakes: click to send"],
  ["a_medium_permission", { ...permission({ command: "npm install papaparse@5.4.1" }, RULED_MEDIUM), agent: null }, A_CLICK, "A permission is a click"],
  ["a_high_permission", { ...permission({ command: "git push" }, RULED_HIGH), agent: null }, A_CLICK, "A permission is a click"],
];
for (const [name, card, said, hint] of SAYS_WHY) {
  test(`enter_never_answers_${name}_and_says_why`, async ({ page }) => {
    // Catches a serious ask, or one with nothing picked by the agent, answered by a habit key, and a refused key that says nothing.
    const { answers } = await open(page, ledger([asker()], [card]));
    const brief = await cardIn(page, "csv-export");
    await page.clock.runFor(1000);
    await expect(brief).toContainText(hint);
    await expect(brief.locator(".act kbd")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(line(brief)).toHaveText(said);
    await page.clock.runFor(1500);
    await settle(page);
    expect(answers).toEqual([]);
    await expect(sending(brief)).toHaveCount(0);
  });
}

test("a_permission_says_the_click_line_in_the_first_second_too_and_allow_still_answers", async ({ page }) => {
  // Catches a permission that says "One moment" for a key that will never answer it.
  const { answers } = await open(page, ledger([asker()], [{ ...permission({ command: "npm test" }, RULED_MEDIUM), agent: null }]));
  const brief = await cardIn(page, "csv-export");
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText(A_CLICK);
  await brief.getByRole("button", { name: "Allow", exact: true }).click();
  await expect.poll(() => answers).toEqual([{ card: "c1", decision: "allow" }]);
});

test("enter_on_a_high_card_rings_the_send_button_for_a_second_and_the_button_still_sends_at_once", async ({ page }) => {
  // Catches a heavy card that refuses Enter without showing where to click, or a Send the refusal left dead.
  const { answers } = await open(page, ledger([asker()], [asks([HIGH], ["high"], [0])]));
  const brief = await cardIn(page, "csv-export");
  const button = brief.getByRole("button", { name: "Send: Dry run first" });
  await page.clock.runFor(1000);
  await expect(button).toHaveCSS("outline-style", "none");
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText(HIGH_STAKES);
  await expect(button).toHaveCSS("outline-style", "solid");
  await page.clock.runFor(999);
  await expect(button).toHaveCSS("outline-style", "solid");
  await page.clock.runFor(1);
  await expect(button).toHaveCSS("outline-style", "none");
  await button.click();
  await expect.poll(() => answers).toEqual([{ card: "q1", decision: "allow", answers: { [HIGH.question]: "Dry run first (Recommended)" } }]);
});

test("enter_in_the_first_second_says_one_moment_then_the_same_enter_sends_after_the_second", async ({ page }) => {
  // Catches the arm rule going silent: the first-second Enter must say why, then the same Enter works.
  const { answers } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await cardIn(page, "csv-export");
  await page.clock.runFor(500);
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText("One moment: Enter sends a second after the card shows.");
  await expect(sending(brief)).toHaveCount(0);
  await page.clock.runFor(500);
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveText("Sending Keep both... Esc to undo");
  await page.clock.runFor(1500);
  await expect.poll(() => answers.length).toBe(1);
});

test("enter_on_a_one_question_card_with_nothing_chosen_says_choose_an_answer_first_even_in_the_first_second", async ({ page }) => {
  // Catches the arm line hiding the more useful news that nothing is chosen (incomplete is checked first).
  const { answers } = await open(page, ledger([asker()], [asks([NO_PICK], ["medium"], [null])]));
  const brief = await cardIn(page, "csv-export");
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText("Choose an answer first.");
  await page.clock.runFor(1000);
  await expect(brief.locator(".go kbd")).toHaveCount(0); // the Enter cap shows only while Enter would send
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText("Choose an answer first.");
  await settle(page);
  expect(answers).toEqual([]);
});

test("enter_on_a_card_with_several_questions_names_the_first_unanswered_by_its_topic", async ({ page }) => {
  // Catches a count or topic that is stale, and an Enter that sends a card with a question left.
  const { answers } = await open(page, ledger([asker()], [asks([MEDIUM, LOW], ["medium", "low"], [0, null])]));
  const brief = await cardIn(page, "csv-export");
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText("1 left: choose an answer for naming first.");
  await expect(sending(brief)).toHaveCount(0);
  await tile(brief, "settings").click();
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveText("Sending 2 answers... Esc to undo");
  await page.clock.runFor(1500);
  await expect.poll(() => answers.length).toBe(1);
});

test("a_high_card_of_several_questions_says_the_high_stakes_line_only_once_complete_and_settled", async ({ page }) => {
  // Catches the order of Enter's checks: incomplete, then not settled, then heavy.
  const { answers } = await open(page, ledger([asker()], [asks([HIGH, MEDIUM], ["high", "medium"], [null, 0])]));
  const brief = await cardIn(page, "csv-export");
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText("1 left: choose an answer for data first.");
  await tile(brief, "Run it now").click();
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText(HIGH_STAKES);
  await expect(brief.getByRole("button", { name: "Send 2 answers" })).toHaveCSS("outline-style", "solid");
  await expect(brief.locator(".go kbd")).toHaveCount(0);
  await settle(page);
  expect(answers).toEqual([]);
});

test("a_heavy_card_complete_in_its_first_second_says_one_moment_before_the_high_stakes_line", async ({ page }) => {
  // Catches the heavy line being the first thing a user pressing Enter at once reads, when the arm rule applies to every level.
  await open(page, ledger([asker()], [asks([HIGH], ["high"], [0])]));
  const brief = await cardIn(page, "csv-export");
  await page.clock.runFor(500);
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText("One moment: Enter sends a second after the card shows.");
  await expect(brief.getByRole("button", { name: "Send: Dry run first" })).toHaveCSS("outline-style", "none");
  await page.clock.runFor(500);
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText(HIGH_STAKES);
});

test("a_card_with_no_pick_arms_once_a_number_key_chooses_and_the_number_never_sends", async ({ page }) => {
  // Catches Enter sending nothing chosen, or a number key that answers instead of choosing.
  const { answers } = await open(page, ledger([asker()], [asks([NO_PICK], ["medium"], [null])]));
  const brief = await cardIn(page, "csv-export");
  await expect(brief.locator(".tile .lab kbd")).toHaveText(["1", "2"]);
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveCount(0);
  await page.keyboard.press("2");
  await expect(brief.getByRole("radio", { name: "The anonymised export" })).toBeChecked();
  await page.keyboard.press("1");
  await expect(brief.getByRole("radio", { name: "The 20-row sample" })).toBeChecked();
  await page.clock.runFor(3000);
  await settle(page);
  expect(answers).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveText("Sending The 20-row sample... Esc to undo");
});

test("enter_approves_a_medium_plan_after_the_undo_window", async ({ page }) => {
  // Catches the one card kind Enter answers before agents write level words being left out.
  const { answers } = await open(page, ledger([asker({ needs: "plan" })], [planned(MEDIUM_PLAN)]));
  const brief = await armedCard(page);
  await page.keyboard.press("Enter");
  await expect(sending(brief)).toHaveText("Sending Approve plan, then manual... Esc to undo");
  await page.clock.runFor(1500);
  await expect.poll(() => answers).toEqual([{ card: "p1", decision: "allow" }]);
});

const TWO_CARDS = "Two cards here: click the one to answer.";
for (const town of [false, true]) {
  const where = town ? "the_town_page" : "the_work_view";
  test(`two_cards_in_one_pane_on_${where}_say_so_on_each_card_key_and_answer_nothing`, async ({ page }) => {
    // Catches Enter, a number, Q or D landing on one of two cards the user can't tell apart by the key, and a refused key that says nothing.
    const { answers, words } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0]), planned(MEDIUM_PLAN)]), 204, town);
    const pane = page.getByRole("dialog", { name: "csv-export details" });
    if (!town) await page.locator(".character").filter({ hasText: "csv-export" }).first().click({ position: { x: 5, y: 5 } });
    await expect(pane.getByRole("group", { name: /request$/ })).toHaveCount(2);
    const said = pane.locator("> .column > .lines > .keyline");
    await expect(said).toHaveText("");
    await page.clock.runFor(1000);
    await expect(pane.locator(".answer-card kbd")).toHaveCount(0);
    for (const key of ["Enter", "1", "2", "4", "q", "d"]) {
      await page.keyboard.press(key);
      await expect(said).toHaveText(TWO_CARDS);
      await page.clock.runFor(4000);
      await expect(said).toHaveText("");
    }
    await settle(page);
    expect(answers).toEqual([]);
    expect(words).toEqual([]);
    await expect(pane.getByRole("radio", { name: "Keep both" })).toBeChecked();
    await expect(pane.locator("pre.raw")).toHaveCount(0);
    await expect(pane.locator(".answer-card .keyline:not(:empty)")).toHaveCount(0);
  });
}

test("a_pane_with_one_card_has_no_two_card_line", async ({ page }) => {
  // Catches the pane's line showing for a pane whose card does take the keys.
  await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  await page.locator(".character").filter({ hasText: "csv-export" }).first().click({ position: { x: 5, y: 5 } });
  const pane = page.getByRole("dialog", { name: "csv-export details" });
  await page.keyboard.press("Enter");
  await expect(line(pane.getByRole("group", { name: /request$/ }))).toHaveText("One moment: Enter sends a second after the card shows.");
  await expect(pane).not.toContainText("Two cards here");
  await expect(pane.locator("> .column > .lines > .keyline")).toHaveCount(0);
});

/** The heavy card of four questions with nothing chosen. */
const four = () => asks([FOCUS, ORDER, SIZE, TRIAL], ["high", "medium", "low", "medium"], [null, null, null, null]);
const fieldset = (brief: Locator, i: number) => brief.locator("fieldset").nth(i);
/** Question `i` is the card's current one, and no other is. */
async function currentIs(brief: Locator, i: number) {
  await expect(brief.locator('fieldset[aria-current="true"]')).toHaveCount(1);
  await expect(fieldset(brief, i)).toHaveAttribute("aria-current", "true");
}

test("a_four_question_heavy_card_is_answered_by_keys_with_the_current_question_moving_then_sent_by_a_click", async ({ page }) => {
  // Catches a card of several questions that a keyboard can't fill, a current question that stays put, and a changed body.
  const { answers } = await open(page, ledger([asker()], [four()]));
  const brief = await cardIn(page, "csv-export");
  await currentIs(brief, 0);
  await expect(fieldset(brief, 0).locator(".tile .lab kbd")).toHaveText(["1", "2", "3"]);
  await expect(brief.locator(".tile .lab kbd")).toHaveCount(3); // only the current question's options carry keycaps
  const chosen = [["1", 1, "Asks"], ["3", 2, "Parallel"], ["2", 3, "Seven"], ["1", 3, "Yes"]] as const;
  for (const [i, [key, nowCurrent, label]] of chosen.entries()) {
    await page.keyboard.press(key);
    await expect(fieldset(brief, i).getByRole("radio", { name: label })).toBeChecked();
    await currentIs(brief, nowCurrent); // after the last answer none is left, so it stays on the fourth
  }
  await expect(brief.getByRole("button", { name: "Send 4 answers" })).toBeVisible();
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText(HIGH_STAKES);
  await settle(page);
  expect(answers).toEqual([]);
  await brief.getByRole("button", { name: "Send 4 answers" }).click();
  await expect.poll(() => answers).toEqual([
    { card: "q1", decision: "allow", answers: { [FOCUS.question]: "Asks", [ORDER.question]: "Parallel", [SIZE.question]: "Seven", [TRIAL.question]: "Yes" } },
  ]);
});

test("the_current_question_wraps_to_an_earlier_unanswered_one_so_a_key_still_reaches_it", async ({ page }) => {
  // Catches a current question that looks only forward: question 3 left empty while 4 is clicked would then be out of the keys' reach.
  await open(page, ledger([asker()], [four()]));
  const brief = await cardIn(page, "csv-export");
  await page.keyboard.press("1");
  await page.keyboard.press("1");
  await currentIs(brief, 2);
  await tile(fieldset(brief, 3), "Never").click();
  await currentIs(brief, 2);
  await page.keyboard.press("2");
  await expect(fieldset(brief, 2).getByRole("radio", { name: "Seven" })).toBeChecked();
  await currentIs(brief, 3); // none is left, so it moves one on
});

test("with_a_pick_on_each_question_every_number_moves_one_on_and_the_last_keeps_the_keys", async ({ page }) => {
  // Catches keys that only ever reach the first question of a card the agent filled in, and a confirmed pick that keeps them there.
  const { answers } = await open(page, ledger([asker()], [asks([FOCUS, ORDER, SIZE], ["medium", "low", "medium"], [0, 0, 0])]));
  const brief = await cardIn(page, "csv-export");
  await currentIs(brief, 0);
  await page.keyboard.press("1"); // confirms the pick
  await currentIs(brief, 1);
  await page.keyboard.press("2");
  await currentIs(brief, 2);
  await page.keyboard.press("1");
  await currentIs(brief, 2);
  await page.keyboard.press("2"); // past the last there is none: it stays and chooses there
  await currentIs(brief, 2);
  await brief.getByRole("button", { name: "Send 3 answers" }).click();
  await expect.poll(() => answers).toEqual([
    { card: "q1", decision: "allow", answers: { [FOCUS.question]: FOCUS.options[0].label, [ORDER.question]: ORDER.options[1].label, [SIZE.question]: SIZE.options[1].label } },
  ]);
});

for (const town of [false, true]) {
  const where = town ? "the_town_page" : "the_work_view";
  test(`the_current_questions_green_rule_lies_inside_the_panes_lines_on_${where}`, async ({ page }) => {
    // Catches a rule pushed out of the lines by a negative margin, where the pane clips it.
    await open(page, ledger([asker()], [four()]), 204, town);
    if (!town) await page.locator(".character").filter({ hasText: "csv-export" }).first().click({ position: { x: 5, y: 5 } });
    const pane = page.getByRole("dialog", { name: "csv-export details" });
    const lines = (await pane.locator(".lines").boundingBox())!;
    const rule = await pane.locator("fieldset.current").evaluate((e) => {
      const box = e.getBoundingClientRect();
      const own = getComputedStyle(e);
      return { left: box.left, right: box.right, width: parseFloat(own.borderLeftWidth), colour: own.borderLeftColor };
    });
    expect(rule.left).toBeGreaterThanOrEqual(lines.x);
    expect(rule.right).toBeLessThanOrEqual(lines.x + lines.width);
    expect(rule.width).toBeGreaterThan(0);
    expect(rule.colour).toBe("rgb(47, 111, 79)");
  });
}

test("a_click_on_an_option_and_focusing_other_move_the_current_question", async ({ page }) => {
  // Catches the mouse and the keys keeping different places.
  await open(page, ledger([asker()], [four()]));
  const brief = await cardIn(page, "csv-export");
  await tile(fieldset(brief, 0), "Play").click();
  await currentIs(brief, 1);
  await expect(fieldset(brief, 1).locator(".tile .lab kbd")).toHaveCount(3);
  await expect(fieldset(brief, 0).locator(".tile .lab kbd")).toHaveCount(0);
  await brief.getByRole("textbox", { name: `Other: ${TRIAL.question}` }).focus();
  await currentIs(brief, 3);
});

test("a_multi_select_stays_the_current_question_and_toggles_while_a_single_select_moves_on", async ({ page }) => {
  // Catches a multi-select that hands the keys to the next question after its first choice.
  const { answers } = await open(page, ledger([asker()], [asks([EXTRAS, MEDIUM, LOW], ["low", "medium", "low"], [null, null, null])]));
  const brief = await cardIn(page, "csv-export");
  await currentIs(brief, 0);
  await page.keyboard.press("1");
  await page.keyboard.press("2");
  await expect(brief.getByRole("checkbox", { name: "Card limit" })).toBeChecked();
  await expect(brief.getByRole("checkbox", { name: "Fraud score" })).toBeChecked();
  await currentIs(brief, 0);
  await page.keyboard.press("1");
  await expect(brief.getByRole("checkbox", { name: "Card limit" })).not.toBeChecked();
  await currentIs(brief, 0);
  // Enter names the first question with no answer and makes it current: Q1 is answered, Q2 is the first gap.
  await page.keyboard.press("Enter");
  await expect(line(brief)).toHaveText("2 left: choose an answer for data first.");
  await currentIs(brief, 1);
  await page.keyboard.press("2");
  await currentIs(brief, 2);
  await settle(page);
  expect(answers).toEqual([]);
});

test("number_keys_toggle_on_a_one_question_multi_select_and_choose_in_the_current_question_of_several", async ({ page }) => {
  // Catches a multi-select that keeps one choice, or a number key that does nothing on a card of several questions.
  const { send } = await open(page, ledger([asker()], [asks([EXTRAS], ["low"], [null])]));
  const brief = await cardIn(page, "csv-export");
  for (const key of ["1", "2", "1"]) await page.keyboard.press(key);
  await expect(brief.getByRole("checkbox", { name: "Card limit" })).not.toBeChecked();
  await expect(brief.getByRole("checkbox", { name: "Fraud score" })).toBeChecked();

  send(ledger([asker()], [asks([EXTRAS, MEDIUM], ["low", "medium"], [null, 0])]));
  await page.reload();
  const several = await cardIn(page, "csv-export");
  await expect(several.locator(".tile .lab kbd")).toHaveCount(2); // the current question's two options
  await page.keyboard.press("2");
  await expect(several.getByRole("checkbox", { name: "Fraud score" })).toBeChecked();
  await expect(several.getByRole("radio", { name: "Keep both" })).toBeChecked();
});

test("a_number_past_the_last_option_says_how_many_there_are_and_chooses_nothing", async ({ page }) => {
  // Catches a silent number key, and one that chooses the wrong question's option.
  const { answers } = await open(page, ledger([asker()], [asks([NO_PICK], ["medium"], [null])]));
  const brief = await cardIn(page, "csv-export");
  await page.keyboard.press("3");
  await expect(line(brief)).toHaveText("Tests has 2 options.");
  await expect(brief.getByRole("radio", { checked: true })).toHaveCount(0);
  await page.keyboard.press("4");
  await expect(line(brief)).toHaveText("Tests has 2 options.");
  await settle(page);
  expect(answers).toEqual([]);
});

test("on_a_card_of_several_questions_a_number_past_the_current_questions_options_names_its_topic", async ({ page }) => {
  // Catches a count taken from the wrong question, and a topicless header's fall back to its number.
  const bare = question("", "Which colour?", ["Red", "Blue"]);
  await open(page, ledger([asker()], [asks([bare, SIZE], ["unstated", "low"], [null, null])]));
  const brief = await cardIn(page, "csv-export");
  await page.keyboard.press("3");
  await expect(line(brief)).toHaveText("Question 1 has 2 options.");
  await page.keyboard.press("1");
  await currentIs(brief, 1);
  await page.keyboard.press("4");
  await expect(line(brief)).toHaveText("Size has 3 options.");
  await expect(fieldset(brief, 1).getByRole("radio", { checked: true })).toHaveCount(0);
});

test("a_plan_takes_1_for_approve_and_2_for_keep_planning_and_says_its_two_answers_for_3_and_4", async ({ page }) => {
  // Catches a plan the number keys can't reach, and a key past its two answers that goes quiet.
  const { answers } = await open(page, ledger([asker({ needs: "plan" })], [planned(MEDIUM_PLAN)]));
  const brief = await cardIn(page, "csv-export");
  await expect(brief.locator(".tile .lab kbd")).toHaveText(["1", "2"]);
  await page.keyboard.press("2");
  await expect(brief.getByRole("radio", { name: "Keep planning" })).toBeChecked();
  await expect(brief.getByRole("button", { name: "Keep planning" })).toBeVisible();
  await page.keyboard.press("1");
  await expect(brief.getByRole("radio", { name: "Approve" })).toBeChecked();
  for (const key of ["3", "4"]) {
    await page.keyboard.press(key);
    await expect(line(brief)).toHaveText("A plan has two answers: 1 Approve, 2 Keep planning.");
    await expect(brief.getByRole("radio", { name: "Approve" })).toBeChecked();
    await page.clock.runFor(4000);
    await expect(line(brief)).toHaveText("");
  }
  await page.keyboard.press("2");
  await brief.getByRole("button", { name: "Keep planning" }).click();
  await expect.poll(() => answers).toEqual([{ card: "p1", decision: "deny" }]);
});

test("a_number_on_a_permission_says_it_is_answered_by_a_click", async ({ page }) => {
  // Catches a number key that is silent on the one card it can never answer.
  const { answers } = await open(page, ledger([asker()], [{ ...permission({ command: "npm test" }, RULED_MEDIUM), agent: null }]));
  const brief = await cardIn(page, "csv-export");
  await page.keyboard.press("1");
  await expect(line(brief)).toHaveText(A_CLICK);
  await page.clock.runFor(4000);
  await page.keyboard.press("4");
  await expect(line(brief)).toHaveText(A_CLICK);
  await settle(page);
  expect(answers).toEqual([]);
});

test("number_keys_register_in_the_cards_first_second_and_on_a_heavy_card", async ({ page }) => {
  // Catches a number key waiting for the arm second, when only Enter's send does.
  await open(page, ledger([asker()], [asks([HIGH], ["high"], [null])]));
  const brief = await cardIn(page, "csv-export");
  await page.keyboard.press("2");
  await expect(brief.getByRole("radio", { name: "Run it now" })).toBeChecked();
});

test.describe("at 1280 x 600", () => {
  test.use({ viewport: { width: 1280, height: 600 } });

  /** The question's heading is on screen, whole, above the sticky foot. */
  async function inSight(brief: Locator, i: number) {
    const heading = fieldset(brief, i).locator("legend");
    await expect(heading).toBeInViewport({ ratio: 0.95 });
    const bottom = await heading.evaluate((h) => h.getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual(await brief.locator(".foot").evaluate((f) => f.getBoundingClientRect().top));
  }

  test("a_number_key_that_moves_the_current_question_scrolls_it_into_view", async ({ page }) => {
    // Catches the next key answering a question the user cannot see.
    await open(page, ledger([asker()], [four()]));
    const brief = await cardIn(page, "csv-export");
    for (const next of [1, 2, 3]) {
      await page.keyboard.press("1");
      await currentIs(brief, next);
      await inSight(brief, next);
    }
  });

  test("enter_on_an_incomplete_card_scrolls_the_question_it_names_into_view", async ({ page }) => {
    // Catches a refused Enter that names Size while Size is out of sight.
    await open(page, ledger([asker()], [asks([FOCUS, ORDER, SIZE, TRIAL], ["high", "medium", "low", "medium"], [0, 0, null, 0])]));
    const brief = await cardIn(page, "csv-export");
    await page.getByRole("dialog", { name: "csv-export details" }).locator(".lines").evaluate((e) => (e.scrollTop = 0));
    await page.keyboard.press("Enter");
    await expect(line(brief)).toHaveText("1 left: choose an answer for Size first.");
    await inSight(brief, 2);
  });

  test("a_click_on_send_of_an_incomplete_card_makes_the_missing_question_current_marks_it_red_and_scrolls_to_it", async ({ page }) => {
    // Catches a click that says what is missing while the question stays out of sight, or a heading that stays red.
    const { answers } = await open(page, ledger([asker()], [asks([FOCUS, ORDER, SIZE, TRIAL], ["high", "medium", "low", "medium"], [0, 0, null, 0])]));
    const brief = await cardIn(page, "csv-export");
    const lines = page.getByRole("dialog", { name: "csv-export details" }).locator(".lines");
    await currentIs(brief, 2); // the first question with nothing chosen
    await brief.getByRole("textbox", { name: `Other: ${FOCUS.question}` }).focus();
    await currentIs(brief, 0);
    await lines.evaluate((e) => (e.scrollTop = 0));
    const heading = fieldset(brief, 2).locator("legend");
    await expect(heading).not.toBeInViewport();
    await expect(heading).toHaveCSS("color", "rgb(43, 34, 48)");
    await brief.getByRole("button", { name: "Send 4 answers" }).click();
    await expect(line(brief)).toHaveText("1 left: choose an answer for Size first.");
    await currentIs(brief, 2);
    await expect(heading).toHaveCSS("color", "rgb(160, 44, 44)");
    await expect(heading).toBeInViewport({ ratio: 0.95 }); // not cut by the pane or the viewport
    const above = await heading.evaluate((h) => h.getBoundingClientRect().bottom);
    const foot = await brief.locator(".foot").evaluate((f) => f.getBoundingClientRect().top);
    expect(above).toBeLessThanOrEqual(foot);
    await page.clock.runFor(4000);
    await expect(line(brief)).toHaveText("");
    await expect(heading).toHaveCSS("color", "rgb(43, 34, 48)");
    expect(answers).toEqual([]);
  });
});

test("d_shows_and_hides_the_raw_detail", async ({ page }) => {
  // Catches the real request being more than one key away.
  await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await cardIn(page, "csv-export");
  await expect(brief.getByRole("button", { name: "Raw detail" }).locator("kbd")).toHaveText("D");
  await page.keyboard.press("d");
  await expect(brief.locator("pre.raw")).toContainText('"label": "Keep both (Recommended)"');
  await page.keyboard.press("d");
  await expect(brief.locator("pre.raw")).toHaveCount(0);
});

const BOX_HAS_KEYS = "The keyboard is in the text box. Esc gives the card its keys.";

/** Opens the panel of a background lead with no card yet, its reply box shown; `arrive` then sends a card for it. */
async function replying(page: Page) {
  // a socket that stays open and says nothing
  await page.routeWebSocket(/\/term/, () => {});
  const lead = asker({ kind: "background", shortId: "abcd1234", stage: "working", needs: null });
  const { answers, send: restate } = await open(page, ledger([lead], []));
  await page.locator(".character").filter({ hasText: "csv-export" }).first().click({ position: { x: 5, y: 5 } });
  const panel = page.getByRole("dialog", { name: "csv-export details" });
  const reply = panel.getByRole("textbox", { name: "Reply" });
  const brief = panel.getByRole("group", { name: /request$/ });
  const arrive = async () => {
    restate(ledger([asker({ kind: "background", shortId: "abcd1234" })], [asks([MEDIUM], ["medium"], [0])]));
    await expect(brief).toBeVisible();
  };
  return { answers, panel, reply, brief, arrive };
}

/** Connects the panel's terminal, which a reply is typed into, and hides it again. */
async function connect(panel: Locator) {
  await showTerminal(panel);
  await expect(panel.locator(".terminal textarea")).toBeFocused();
  await panel.getByRole("button", { name: "Hide terminal" }).click();
}

for (const how of ["Meta+Enter", "Enter on the Send button"] as const) {
  test(`a_reply_sent_with_${how.replace(/\W+/g, "_")}_gives_the_next_card_its_keys`, async ({ page }) => {
    // Catches the keyboard staying in the reply box, where the next card's Enter and 1 to 4 would be typed.
    const { answers, panel, reply, brief, arrive } = await replying(page);
    await connect(panel);
    await reply.fill("use main");
    if (how === "Meta+Enter") await reply.press("Meta+Enter");
    else await panel.getByRole("button", { name: "Send", exact: true }).press("Enter");
    await expect(reply).toHaveValue("");
    await arrive();
    await page.clock.runFor(1000);
    await page.keyboard.press("2");
    await expect(tile(brief, "New table only").getByRole("radio")).toBeChecked();
    await page.keyboard.press("Enter");
    await page.clock.runFor(1500);
    await expect.poll(() => answers).toEqual([{ card: "q1", decision: "allow", answers: { [MEDIUM.question]: "New table only" } }]);
    await expect(reply).toHaveValue("");
  });
}

test("a_reply_that_was_not_sent_keeps_the_keyboard_and_its_text", async ({ page }) => {
  // Catches a failed send dropping the focus, so the retry would need a click.
  const { panel, reply } = await replying(page);
  await reply.fill("use main");
  await reply.press("Meta+Enter");
  await expect(panel.getByRole("alert")).toHaveText("Not sent: the terminal isn't connected.");
  await expect(reply).toBeFocused();
  await expect(reply).toHaveValue("use main");
});

test("a_card_arriving_while_a_reply_is_typed_leaves_it_says_esc_and_shows_no_enter_cap", async ({ page }) => {
  // Catches a key that goes into the box while the card promises it, with nothing saying why.
  const { reply, brief, arrive } = await replying(page);
  await reply.fill("half a thought");
  await arrive();
  await expect(line(brief)).toHaveText(BOX_HAS_KEYS);
  await page.clock.runFor(3999);
  await expect(line(brief)).toHaveText(BOX_HAS_KEYS);
  await page.clock.runFor(1);
  await expect(line(brief)).toHaveText("");
  await expect(reply).toBeFocused();
  await expect(reply).toHaveValue("half a thought");
  await expect(brief.locator(".go kbd")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.clock.runFor(1000);
  await expect(brief.locator(".go kbd")).toHaveText("Enter");
});

test("an_armed_card_drops_its_enter_cap_while_a_text_box_has_the_keyboard_and_says_nothing", async ({ page }) => {
  // Catches a cap that stays on after the user clicks into a box, and the arriving-card line said for a click.
  const { reply, brief, arrive } = await replying(page);
  await arrive();
  await page.clock.runFor(1000);
  await expect(brief.locator(".go kbd")).toHaveText("Enter");
  await reply.click();
  await expect(brief.locator(".go kbd")).toHaveCount(0);
  await expect(line(brief)).toHaveText("");
});

test("a_card_arriving_with_the_keyboard_in_the_terminal_shows_no_enter_cap_and_no_line", async ({ page }) => {
  // Catches a cap for a key that goes to Claude, or a line telling the user to press Esc, which is Claude's there.
  const { panel, brief, arrive } = await replying(page);
  await showTerminal(panel);
  await expect(panel.locator(".terminal textarea")).toBeFocused();
  await arrive();
  await page.clock.runFor(1000);
  await expect(panel.locator(".terminal textarea")).toBeFocused();
  await expect(brief.locator(".go kbd")).toHaveCount(0);
  await expect(line(brief)).toHaveText("");
});

test("no_key_cap_shows_while_a_text_box_has_the_keyboard", async ({ page }) => {
  // Catches a cap that promises a key which would type into the box.
  await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  const brief = await armedCard(page);
  const caps = brief.locator("kbd");
  await expect(caps).toHaveText(["1", "2", "3", "Enter", "D"]);
  await brief.getByRole("textbox", { name: `Other: ${MEDIUM.question}` }).focus();
  await expect(caps).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(caps).toHaveText(["1", "2", "3", "D"]); // Enter's waits for the card's second again
});

test("no_key_cap_shows_while_what_is_typed_is_kept_for_a_starting_lead", async ({ page }) => {
  // Catches a Send button that shows Enter while Enter goes to the new lead.
  const { answers } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  let refuse = () => {};
  const refused = new Promise<void>((resolve) => (refuse = resolve));
  await page.route("**/sessions", async (r) => {
    await refused;
    await r.fulfill({ status: 500, contentType: "text/plain", body: "no trust" });
  });
  const brief = await armedCard(page);
  const caps = brief.locator("kbd");
  await page.locator("section.house").first().getByRole("button", { name: "New session" }).click();
  await expect(caps).toHaveCount(0);
  await page.keyboard.press("2");
  await page.keyboard.press("Enter");
  await expect(brief.getByRole("radio", { name: "Keep both" })).toBeChecked();
  await expect(sending(brief)).toHaveCount(0);
  refuse();
  await expect(caps).toHaveText(["1", "2", "3", "Enter", "D"]);
  expect(answers).toEqual([]);
});
