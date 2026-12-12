import { expect, test, type Locator, type Page } from "@playwright/test";
import { stubStream } from "./stream.ts";
import { asker, asks, cardIn, EXTRAS, FOCUS, HIGH, implementer, ledger, line, LOW, MEDIUM, MEDIUM_PLAN, NO_PICK, ORDER, permission, planned, question, settle, SIZE, tile, TRIAL, type Q } from "./briefs.ts";

// The foot of a card: the picks, the Send button, the key line. The page's clock is paused once the list is in, so the
// arm second, the undo window and the key line's 4 s pass only on `clock.runFor`.

/** The heavy card of four questions with Size unchosen. */
const FOUR = () => asks([FOCUS, ORDER, SIZE, TRIAL], ["high", "medium", "low", "medium"], [0, 1, null, 0]);
/** The same four questions on a light card, every one chosen. */
const FOUR_LIGHT = () => asks([ORDER, SIZE, TRIAL, LOW], ["medium", "low", "medium", "low"], [1, 0, 0, 0]);

const GREEN = "rgb(47, 111, 79)";
const RED = "rgb(156, 52, 52)";

/** Opens the plain list on a stubbed stream with the clock paused; records each POST /answer body, replying after `hold` when given. */
async function open(page: Page, initial: unknown, hold?: Promise<unknown>) {
  const answers: unknown[] = [];
  const stream = await stubStream(page, initial);
  await page.route("**/answer", async (r) => {
    answers.push(r.request().postDataJSON());
    await hold;
    return r.fulfill({ status: 204, contentType: "text/plain", body: "" });
  });
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.clock.install();
  await page.goto("/work.html");
  await expect(page.locator("section[aria-label]").first()).toBeVisible();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  return { answers, send: stream.send };
}
const send = (brief: Locator, name: string | RegExp = /^(Send|Approve plan|Keep planning)/) => brief.getByRole("button", { name });

test.describe("at 1280 x 600", () => {
  test.use({ viewport: { width: 1280, height: 600 } });

  test("a_heavy_card_of_four_questions_keeps_a_red_send_4_answers_in_view_and_lists_the_picks_and_the_gap", async ({ page }) => {
    // Catches a heavy card whose way to send is below the window or reads as nothing chosen.
    const { answers } = await open(page, ledger([asker()], [FOUR()]));
    const brief = await cardIn(page, "csv-export");
    const button = send(brief, "Send 4 answers");
    const lines = page.getByRole("dialog", { name: "csv-export details" }).locator(".lines");
    expect(await lines.evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect(button).toHaveCSS("background-color", RED);
    await expect(button).toBeEnabled();
    await expect(brief.getByText("3 of 4 chosen")).toBeVisible();
    const picks = brief.getByRole("list").filter({ hasText: "not chosen yet" });
    await expect(picks.getByRole("listitem")).toHaveText(["Focus Asks", "Order Alongside", "Size not chosen yet", "Test Yes"]);
    await expect(picks.getByRole("listitem").nth(2)).toHaveCSS("color", "rgb(160, 44, 44)");
    await lines.evaluate((e) => (e.scrollTop = e.scrollHeight));
    await expect(button).toBeInViewport({ ratio: 1 });
    await expect(picks).toBeInViewport({ ratio: 1 });
    await lines.evaluate((e) => (e.scrollTop = 0));
    await expect(button).toBeInViewport({ ratio: 1 });
    await tile(brief, "Nine").click();
    await expect(brief.getByText("4 of 4 chosen")).toHaveCount(0);
    await expect(brief.getByText("High stakes: click to send")).toHaveCSS("color", RED);
    await button.click();
    await expect.poll(() => answers).toEqual([{
      card: "q1", decision: "allow",
      answers: { [FOCUS.question]: "Asks", [ORDER.question]: "Alongside", [SIZE.question]: "Nine", [TRIAL.question]: "Yes" },
    }]);
  });

  test("the_foot_wears_a_top_rule_you_can_tell_from_the_cards_own_edges_on_the_paper_ground", async ({ page }) => {
    // Catches a stuck foot whose top rule is the same tan as the tile edge above it, so the foot looks cut off from nothing.
    await open(page, ledger([asker()], [FOUR()]));
    const brief = await cardIn(page, "csv-export");
    const look = await brief.locator(".foot").evaluate((foot) => {
      const own = getComputedStyle(foot);
      return { width: parseFloat(own.borderTopWidth), style: own.borderTopStyle, rule: own.borderTopColor, paper: own.backgroundColor, edge: getComputedStyle(foot.parentElement!.querySelector(".tile:not(.on)")!).borderTopColor };
    });
    expect(look.style).toBe("solid");
    expect(look.width).toBeGreaterThanOrEqual(2);
    expect(look.paper).toBe("rgb(255, 250, 240)");
    expect(look.rule).not.toBe(look.edge);
  });

  test("the_foot_of_a_heavy_card_of_four_questions_takes_no_more_than_120_px_of_the_pane", async ({ page }) => {
    // Catches a foot so roomy that a 600 px window shows hardly any of the card above it.
    await open(page, ledger([asker()], [FOUR()]));
    const brief = await cardIn(page, "csv-export");
    const box = await brief.locator(".foot").boundingBox();
    expect(box!.height).toBeLessThanOrEqual(120);
  });

  test("the_panes_close_button_stays_on_top_of_a_scrolled_card", async ({ page }) => {
    // Catches the card's tiles painting over the close button once the pane scrolls.
    await open(page, ledger([asker()], [FOUR()]));
    await cardIn(page, "csv-export");
    const pane = page.getByRole("dialog", { name: "csv-export details" });
    await pane.locator(".lines").evaluate((e) => (e.scrollTop = 400));
    const close = pane.getByRole("button", { name: "Close" });
    const hit = await close.evaluate((button) => {
      const { left, top, width, height } = button.getBoundingClientRect();
      return document.elementFromPoint(left + width / 2, top + height / 2) === button;
    });
    expect(hit).toBe(true);
  });
});

test("a_one_question_card_reads_send_with_the_answer_in_green_and_is_never_greyed", async ({ page }) => {
  // Catches a button that says nothing of what it sends, or one that looks dead.
  const { answers } = await open(page, ledger([asker()], [asks([NO_PICK], ["low"], [null])]));
  const brief = await cardIn(page, "csv-export");
  const button = send(brief, "Send");
  await expect(button).toHaveText("Send");
  await expect(button).toHaveCSS("background-color", GREEN);
  await expect(button).toBeEnabled();
  await expect(brief.getByText("Choose an answer to send")).toBeVisible();
  await expect(brief.getByText("of 1 chosen")).toHaveCount(0);
  await tile(brief, "The anonymised export").click();
  await expect(send(brief, "Send: The anonymised export")).toBeEnabled();
  await expect(brief.getByText("Choose an answer to send")).toHaveCount(0);
  await brief.getByRole("textbox", { name: `Other: ${NO_PICK.question}` }).fill("Neither");
  await expect(send(brief, "Send: Neither")).toBeVisible();
  await send(brief, "Send: Neither").click();
  await expect.poll(() => answers).toEqual([{ card: "q1", decision: "allow", answers: { [NO_PICK.question]: "Neither" } }]);
});

test("a_multi_select_names_its_labels_joined_by_commas_and_a_medium_card_is_green", async ({ page }) => {
  // Catches the join that the old button wrote with semicolons, and a medium card that borrows the high red.
  await open(page, ledger([asker()], [asks([EXTRAS], ["medium"], [null])]));
  const brief = await cardIn(page, "csv-export");
  await tile(brief, "Card limit").click();
  await tile(brief, "Fraud score").click();
  await expect(send(brief, "Send: Card limit, Fraud score")).toHaveCSS("background-color", GREEN);
});

test("an_unstated_card_sends_with_the_high_red_and_a_heavy_one_says_click_to_send_only_when_complete", async ({ page }) => {
  // Catches the unstated level's grey on the button, and the high-stakes note beside a card that is not ready.
  await open(page, ledger([asker()], [asks([{ ...HIGH, header: "Library" }], ["unstated"], [null])]));
  const brief = await cardIn(page, "csv-export");
  await expect(send(brief, "Send")).toHaveCSS("background-color", RED);
  await expect(brief.getByText("High stakes: click to send")).toHaveCount(0);
  await tile(brief, "Run it now").click();
  await expect(brief.getByText("High stakes: click to send")).toBeVisible();
});

test("a_plan_offers_approve_plan_then_keep_planning_by_the_chosen_tile_and_a_heavy_plan_says_click_to_send", async ({ page }) => {
  // Catches a plan button that names the wrong answer, and a heavy plan with no word on its weight.
  const { answers } = await open(page, ledger([asker({ needs: "plan" })], [planned(MEDIUM_PLAN)]));
  const brief = await cardIn(page, "csv-export");
  await expect(send(brief, "Approve plan")).toHaveCSS("background-color", GREEN);
  await expect(brief.getByText("High stakes")).toHaveCount(0);
  await tile(brief, "Keep planning").click();
  await expect(send(brief, "Approve plan")).toHaveCount(0);
  await send(brief, "Keep planning").click();
  await expect.poll(() => answers).toEqual([{ card: "p1", decision: "deny" }]);
});

const LANDINGS: [string | undefined, string][] = [
  ["default", "Approve plan, back to manual"],
  ["auto", "Approve plan, back to auto"],
  ["acceptEdits", "Approve plan, back to accept edits"],
  ["dontAsk", "Approve plan, back to don't ask"],
  [undefined, "Approve plan, then manual"],
  ["bypassPermissions", "Approve plan, then manual"],
];
for (const [restores, words] of LANDINGS) {
  test(`a_plan_with_restores_${restores ?? "none"}_says_${words.replace(/\W+/g, "_")}_and_the_undo_window_follows`, async ({ page }) => {
    // Catches a button that hides which mode approving puts the session in, or an undo line that names another one.
    const { answers } = await open(page, ledger([asker({ needs: "plan" })], [planned(MEDIUM_PLAN, restores)]));
    const brief = await cardIn(page, "csv-export");
    await expect(send(brief, words)).toHaveText(words);
    await tile(brief, "Keep planning").click();
    await expect(send(brief)).toHaveText("Keep planning");
    await tile(brief, "Approve").click();
    await page.clock.runFor(1000);
    await page.keyboard.press("Enter");
    await expect(line(brief)).toHaveText(`Sending ${words}... Esc to undo`);
    await page.clock.runFor(1500);
    await expect.poll(() => answers).toEqual([{ card: "p1", decision: "allow" }]);
  });
}

test("a_high_plan_wears_the_red_and_the_high_stakes_note", async ({ page }) => {
  await open(page, ledger([asker({ needs: "plan" })], [planned({ level: "high", reason: "the agent's word: high; drops a table", source: "agent" })]));
  const brief = await cardIn(page, "csv-export");
  await expect(send(brief, "Approve plan")).toHaveCSS("background-color", RED);
  await expect(brief.getByText("High stakes: click to send")).toBeVisible();
});

test("a_permission_has_allow_as_the_primary_button_deny_outlined_and_says_it_is_a_click", async ({ page }) => {
  // Catches a permission with two look-alike buttons, or the old "Click to answer" hint.
  const medium = { level: "medium", reason: "Funtown's rule: not on the high or low list", source: "rule" };
  const high = { level: "high", reason: "Funtown's rule: git push leaves this Mac", source: "rule" };
  const { answers, send: restate } = await open(page, ledger([asker({ stage: "working", subagents: [implementer] })], [permission({ command: "npm test" }, medium)]));
  const brief = await cardIn(page, "implementer-1");
  await expect(brief.getByRole("button", { name: "Allow", exact: true })).toHaveCSS("background-color", GREEN);
  await expect(brief.getByRole("button", { name: "Deny" })).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(brief.getByText("A permission is a click")).toBeVisible();
  await expect(brief.getByText("Allow runs it once; Deny tells the agent no.")).toBeVisible();
  await expect(brief).not.toContainText("Click to answer");
  await brief.getByRole("button", { name: "Deny" }).click();
  await expect.poll(() => answers).toEqual([{ card: "c1", decision: "deny" }]);
  restate(ledger([asker({ stage: "working", subagents: [implementer] })], [permission({ command: "git push" }, high)]));
  await page.reload();
  const heavy = await cardIn(page, "implementer-1");
  await expect(heavy.getByRole("button", { name: "Allow once" })).toHaveCSS("background-color", RED);
  await expect(heavy.getByText("Allow runs it once; Deny tells the agent no.")).toBeVisible();
});

test("a_click_on_send_of_an_incomplete_card_posts_nothing_and_the_key_line_goes_after_4_s_or_a_choice", async ({ page }) => {
  // Catches a dead click, a line that stays for good, and one that outlives the choice it asked for.
  const { answers } = await open(page, ledger([asker()], [FOUR()]));
  const brief = await cardIn(page, "csv-export");
  await expect(line(brief)).toHaveText("");
  await send(brief, "Send 4 answers").click();
  await expect(line(brief)).toHaveText("1 left: choose an answer for Size first.");
  await page.clock.runFor(3999);
  await expect(line(brief)).toHaveText("1 left: choose an answer for Size first.");
  await page.clock.runFor(1);
  await expect(line(brief)).toHaveText("");
  await send(brief, "Send 4 answers").click();
  await expect(line(brief)).not.toHaveText("");
  await tile(brief, "Seven").click();
  await expect(line(brief)).toHaveText("");
  await settle(page);
  expect(answers).toEqual([]);
});

// Both places that show a key line: a card's own (click Send, then a number past the options) and a two-card pane's (Enter, then a number).
type Step = { text: string; act: (page: Page, brief: Locator) => Promise<unknown> };
const NEWER: { caller: string; cards: () => unknown[]; first: Step; second: Step; where: (brief: Locator, pane: Locator) => Locator }[] = [
  {
    caller: "a_card", cards: () => [asks([FOCUS, ORDER], ["high", "medium"], [null, null])],
    first: { text: "2 left: choose an answer for Focus first.", act: (_, brief) => send(brief, "Send 2 answers").click() },
    second: { text: "Focus has 3 options.", act: (page) => page.keyboard.press("4") },
    where: (brief) => line(brief),
  },
  {
    caller: "a_two_card_pane", cards: () => [asks([MEDIUM], ["medium"], [0]), planned(MEDIUM_PLAN)],
    first: { text: "Two cards here: click the one to answer.", act: (page) => page.keyboard.press("Enter") },
    second: { text: "Two cards here: click the one to answer.", act: (page) => page.keyboard.press("2") },
    where: (_, pane) => pane.locator("> .column > .lines > .keyline"),
  },
];
for (const { caller, cards, first, second, where } of NEWER) {
  test(`a_newer_key_line_from_${caller}_replaces_the_old_one_and_starts_its_4_s_again`, async ({ page }) => {
    // Catches lines piling up, or a second line leaving the first one's clock running.
    await open(page, ledger([asker()], cards()));
    await page.locator(".character").filter({ hasText: "csv-export" }).first().click({ position: { x: 5, y: 5 } });
    const pane = page.getByRole("dialog", { name: "csv-export details" });
    const brief = pane.getByRole("group", { name: /request$/ }).first();
    const said = where(brief, pane);
    await page.clock.runFor(1000); // the arm second: after it a card's keys act or say their own line
    await first.act(page, brief);
    await expect(said).toHaveText(first.text);
    await page.clock.runFor(3000);
    await second.act(page, brief);
    await expect(said).toHaveText(second.text);
    await page.clock.runFor(3999);
    await expect(said).toHaveText(second.text);
    await page.clock.runFor(1);
    await expect(said).toHaveText("");
  });
}

test("a_one_question_card_with_nothing_chosen_says_choose_an_answer_first_when_clicked", async ({ page }) => {
  const { answers } = await open(page, ledger([asker()], [asks([NO_PICK], ["medium"], [null])]));
  const brief = await cardIn(page, "csv-export");
  await send(brief, "Send").click();
  await expect(line(brief)).toHaveText("Choose an answer first.");
  await settle(page);
  expect(answers).toEqual([]);
});

test("a_question_with_no_topic_is_named_by_its_number_in_the_key_line_and_the_picks", async ({ page }) => {
  // Catches a blank where a topic should be.
  const bare = (text: string): Q => ({ ...question("", text, ["A", "B"]) });
  await open(page, ledger([asker()], [asks([bare("First?"), bare("Second?")], ["unstated", "unstated"], [0, null])]));
  const brief = await cardIn(page, "csv-export");
  await expect(brief.getByRole("listitem").filter({ hasText: "Question 2" })).toHaveText("Question 2 not chosen yet");
  await send(brief, "Send 2 answers").click();
  await expect(line(brief)).toHaveText("1 left: choose an answer for question 2 first.");
});

test("the_foot_is_the_last_block_before_the_tail_and_the_queens_slot_comes_before_it_on_every_card", async ({ page }) => {
  // Catches the slot under the Send button, where the sticky foot would hide it.
  const word = { word: { state: "idle" } };
  const { send: restate } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0], word)]));
  const before = (brief: Locator) =>
    brief.evaluate((card) => {
      const queen = card.querySelector(".queen")!;
      const foot = card.querySelector(".foot")!;
      return { slotFirst: !!(queen.compareDocumentPosition(foot) & Node.DOCUMENT_POSITION_FOLLOWING), footBeforeTail: foot.nextElementSibling?.className === "tail" };
    });
  expect(await before(await cardIn(page, "csv-export"))).toEqual({ slotFirst: true, footBeforeTail: true });
  restate(ledger([asker()], [asks([HIGH], ["high"], [0], word)]));
  await page.reload();
  expect(await before(await cardIn(page, "csv-export"))).toEqual({ slotFirst: true, footBeforeTail: true });
});

test("a_click_on_a_plans_tile_clears_the_key_line", async ({ page }) => {
  // Catches a key line that outlives the choice it was about, on a plan as on a question.
  await open(page, ledger([asker({ needs: "plan" })], [planned(MEDIUM_PLAN)]));
  const brief = await cardIn(page, "csv-export");
  await page.keyboard.press("3");
  await expect(line(brief)).toHaveText("A plan has two answers: 1 Approve, 2 Keep planning.");
  await tile(brief, "Keep planning").click();
  await expect(line(brief)).toHaveText("");
});

for (const [name, input] of [["no_questions_field", {}], ["an_empty_question_list", { questions: [] }]] as const) {
  test(`a_question_card_with_${name}_renders_a_send_button_and_a_number_key_says_so`, async ({ page }) => {
    // Catches a card the page cannot draw: it must show Send and never throw, whatever the ask carried.
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const { answers } = await open(page, ledger([asker()], [{ ...asks([MEDIUM], ["medium"], [0]), input, questions: [] }]));
    const brief = await cardIn(page, "csv-export");
    await expect(send(brief, "Send")).toBeVisible();
    await page.keyboard.press("1");
    await expect(line(brief)).toHaveText("This card has no question to choose in.");
    await settle(page);
    expect(errors).toEqual([]);
    expect(answers).toEqual([]);
  });
}

const UNDO: [string, () => unknown, string, (brief: Locator) => Promise<void>][] = [
  ["four_answers", () => ledger([asker()], [FOUR_LIGHT()]), "Sending 4 answers... Esc to undo", async () => {}],
  ["one_answer", () => ledger([asker()], [asks([LOW], ["low"], [0])]), "Sending prefs... Esc to undo", async () => {}],
  ["approve_plan", () => ledger([asker({ needs: "plan" })], [planned(MEDIUM_PLAN)]), "Sending Approve plan, then manual... Esc to undo", async () => {}],
  ["keep_planning", () => ledger([asker({ needs: "plan" })], [planned(MEDIUM_PLAN)]), "Sending Keep planning... Esc to undo", (brief) => tile(brief, "Keep planning").click()],
];
for (const [name, town, words, before] of UNDO) {
  test(`the_undo_window_names_what_it_sends_${name}_and_sent_takes_the_foots_place`, async ({ page }) => {
    // Catches an undo window that doesn't say which answer Esc would stop.
    const { answers } = await open(page, town());
    const brief = await cardIn(page, "csv-export");
    await before(brief);
    await page.clock.runFor(1000);
    await page.keyboard.press("Enter");
    await expect(line(brief)).toHaveText(words);
    await expect(send(brief)).toHaveCount(0);
    await expect(brief.locator(".foot")).toContainText(words);
    await page.clock.runFor(1500);
    await expect(line(brief)).toHaveText("Sent. The agent goes on.");
    await expect(send(brief)).toHaveCount(0);
    expect(answers.length).toBe(1);
  });
}

test("send_is_disabled_only_while_a_send_posts_so_a_double_click_sends_once", async ({ page }) => {
  // Catches a second answer for one ask, and a button greyed for any other reason.
  let release!: () => void;
  const { answers } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]), new Promise((go) => (release = () => go(null))));
  const brief = await cardIn(page, "csv-export");
  const button = send(brief, "Send: Keep both");
  await expect(button).toBeEnabled();
  await button.click();
  await expect(button).toBeDisabled();
  await button.click({ force: true });
  release();
  await expect(line(brief)).toHaveText("Sent. The agent goes on.");
  expect(answers.length).toBe(1);
});

/** The ledger once the server has taken the answer: the asker works on and no card is held. */
const gone = () => ledger([asker({ stage: "working", needs: undefined })], []);

for (const [name, firstGone] of [["after_the_answer_came_back", false], ["before_the_answer_came_back", true]] as const) {
  test(`sent_still_shows_when_the_server_drops_the_card_${name}`, async ({ page }) => {
    // Catches the card leaving the stream before it can say "Sent. The agent goes on.", so the user never sees it was taken.
    let release!: () => void;
    const { answers, send: serve } = await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]), firstGone ? new Promise((go) => (release = () => go(null))) : undefined);
    const brief = await cardIn(page, "csv-export");
    const panel = page.getByRole("dialog", { name: "csv-export details" });
    await send(brief, "Send: Keep both").click();
    await expect.poll(() => answers.length).toBe(1);
    serve(gone());
    // The stub brings the stream back in about 50 ms; the card is gone from the page once it has.
    await expect(brief).toHaveCount(0);
    if (firstGone) release();
    await expect(line(panel)).toHaveText("Sent. The agent goes on.");
    await page.clock.runFor(3000);
    await expect(line(panel)).toHaveCount(0);
  });
}

test("in_the_plain_list_the_foot_stays_in_the_cards_flow", async ({ page }) => {
  // Catches a sticky foot floating over the list.
  await open(page, ledger([asker()], [asks([MEDIUM], ["medium"], [0])]));
  const brief = page.locator('section[aria-label="ledgerline"]').getByRole("group", { name: /request$/ });
  await expect(brief.getByRole("button", { name: "Send: Keep both" })).toBeVisible();
  await expect(brief.locator(".foot")).toHaveCSS("position", "static");
});
