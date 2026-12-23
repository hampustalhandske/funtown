import { expect, test, type Locator, type Page } from "@playwright/test";
import { stubStream } from "./stream.ts";
import { asker, asks, cardIn, EXTRAS, HIGH, implementer, ledger, MEDIUM, MEDIUM_PLAN, NOW, permission, planned, question, settle, tile } from "./briefs.ts";

// The Queen's slot on a card: her word from the card's `word` field, asked for by the button or Q. The page's clock is
// paused once the list is in, so the 1 s arm and the 1.5 s undo window pass only on `clock.runFor`.

const WORD_TEXT = ["Pick: Migrate now", "Why: Step 3 says the nightly report must keep working, and only the old table feeds it.", "Check first: That the report reads **only** invoices_v1."].join("\n");
/** The listed steward (the Queen's session), working unless `stage` says otherwise. */
const queen = (stage = "working") => ({
  id: "st1", name: "steward", stage, activity: null, step: null, needs: null, tty: null, termProgram: null, kind: "background", shortId: "st1", subagents: [], steward: true,
});
/** The ledgerline state with `cards`, and the Queen's own house when `steward` is given. */
const town = (cards: unknown[], steward?: unknown, leads: unknown[] = [asker()]) => {
  const base = ledger(leads, cards);
  return steward ? { ...base, houses: [...base.houses, { project: "steward", cwd: "/home/me/.funtown/steward", leads: [steward] }] } : base;
};
/** A medium question card whose `word` is as given (absent when `word` is undefined). */
const withWord = (word?: Record<string, unknown>, questions = MEDIUM, level = "medium") =>
  asks([questions], [level], [0], word ? { word } : {});

/**
 * Opens the plain list on a stubbed stream with the clock paused. Records each POST /answer and POST /word body; /word
 * replies `wordStatus`, and GET /letters?lead=&id= gives her word text for id "w1" and records its query.
 */
async function open(page: Page, initial: unknown, wordStatus = 204) {
  const answers: unknown[] = [];
  const words: unknown[] = [];
  const fetched: string[] = [];
  const stream = await stubStream(page, initial);
  await page.route("**/answer", (r) => {
    answers.push(r.request().postDataJSON());
    return r.fulfill({ status: 204, contentType: "text/plain", body: "" });
  });
  await page.route("**/word", (r) => {
    words.push(r.request().postDataJSON());
    return r.fulfill({ status: wordStatus, contentType: "text/plain", body: "" });
  });
  await page.route("**/letters?*", (r) => {
    const url = new URL(r.request().url());
    if (url.searchParams.get("id") === null) return r.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    fetched.push(url.search);
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: "w1", from: "st1", name: "steward", text: WORD_TEXT, at: NOW }]) });
  });
  await page.clock.install();
  await page.goto("/work.html");
  await expect(page.locator("section[aria-label]").first()).toBeVisible();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  return { answers, words, fetched, send: stream.send };
}

/** The Queen's slot on a card. */
const slot = (brief: Locator) => brief.getByRole("region", { name: "The Queen" });
/** Opens the card and waits out its first second, so Enter and Q would act on it. */
async function armed(page: Page) {
  const brief = await cardIn(page, "csv-export");
  await page.clock.runFor(1000);
  await expect(brief.getByRole("button", { name: "Ask the Queen" }).locator("kbd")).toHaveText("Q");
  return brief;
}

test("a_card_without_a_word_has_no_queen_slot", async ({ page }) => {
  // Catches a button for a word that is off (or the steward's own card), which could only be refused.
  await open(page, town([withWord()]));
  const brief = await cardIn(page, "csv-export");
  await expect(brief.getByRole("button", { name: /Raw detail/ })).toBeVisible();
  await expect(slot(brief)).toHaveCount(0);
  await expect(brief.getByRole("button", { name: /Ask the Queen/ })).toHaveCount(0);
});

test("an_idle_word_offers_the_button_and_one_click_posts_the_card_to_word", async ({ page }) => {
  // Catches a button that does nothing, or one that posts the wrong card.
  const { words } = await open(page, town([withWord({ state: "idle" })]));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("Her second opinion, when you ask.");
  await slot(brief).getByRole("button", { name: "Ask the Queen" }).click();
  await expect.poll(() => words).toEqual([{ card: "q1" }]);
});

test("a_word_that_is_queued_says_starting_without_a_steward_busy_with_a_working_one_and_first_with_an_idle_one", async ({ page }) => {
  // Catches a user told to wait for a session that isn't there, or told she is busy when she isn't working.
  const { send } = await open(page, town([withWord({ state: "queued" })]));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("The Queen is coming");
  await expect(slot(brief)).toContainText("Starting her session. Your card is first.");
  await expect(slot(brief).getByRole("button")).toHaveCount(0);
  send(town([withWord({ state: "queued" })], queen()));
  await expect(slot(brief)).toContainText("The Queen is busy", { timeout: 10_000 });
  await expect(slot(brief)).toContainText("Your card is next.");
  send(town([withWord({ state: "queued" })], queen("needs_you")));
  await expect(slot(brief)).toContainText("Queued for the Queen", { timeout: 10_000 });
  await expect(slot(brief)).toContainText("Your card is first.");
  await expect(slot(brief)).not.toContainText("busy");
});

test("a_word_being_written_says_so_and_offers_no_button", async ({ page }) => {
  // Catches a second press while her word is on its way (the cost the ADR guards).
  await open(page, town([withWord({ state: "writing" })], queen()));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("The Queen is writing");
  await expect(slot(brief)).toContainText("Usually under a minute.");
  await expect(slot(brief).getByRole("button")).toHaveCount(0);
});

test("a_ready_word_shows_her_letter_fetched_by_id_as_written_with_no_raw_html", async ({ page }) => {
  // Catches the wrong letter (the newest instead of hers), a flattened word, and raw HTML getting through.
  const { fetched } = await open(page, town([withWord({ state: "ready", letter: "w1" })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("The Queen's word");
  await expect(slot(brief)).toContainText("Pick: Migrate now");
  await expect(slot(brief).locator("strong")).toHaveText("only");
  // The card shows in the list row and in the pane, so it is fetched once for each.
  expect([...new Set(fetched)]).toEqual(["?lead=st1&id=w1"]);
  await expect(slot(brief).getByRole("button")).toHaveCount(0);
  // The three parts stay on their own lines.
  const lines = await slot(brief).locator(".q-word p").evaluate((p) => (p as HTMLElement).innerText.split("\n").map((l) => l.split(":")[0]));
  expect(lines).toEqual(["Pick", "Why", "Check first"]);
});

test("a_ready_word_with_no_picks_marks_nothing_on_the_options_and_says_nothing_about_ribbons", async ({ page }) => {
  // Catches a Queen's ribbon drawn from a word that carries no `picks` (an old frame, a word the server could not read): no mark is the safe failure.
  await open(page, town([withWord({ state: "ready", letter: "w1" })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("Pick: Migrate now");
  await expect(brief.locator(".ribbon")).toHaveCount(1);
  await expect(brief.locator(".tile").filter({ hasText: "Keep both" }).locator(".ribbon")).toHaveText("Agent's pick");
  await expect(slot(brief)).not.toContainText("ribbon");
  await expect(brief.locator(".tile.on")).toHaveCount(1);
  await expect(brief.locator(".tile.on")).toContainText("Keep both");
});

// Three questions with the agent's pick on the first option of each: Q1 she agrees, Q2 she picks the second option, Q3
// her pick is not one of the options.
const FOCUS3 = question("medium: Focus", "Which focus should we take?", ["Asks", "Play", "Houses"]);
const ORDER3 = question("medium: Order", "Which goes first?", ["Fixes", "Alongside", "Parallel"]);
const SIZE3 = question("low: Size", "How many specs?", ["Five", "Seven", "Nine"]);
const three = (word: Record<string, unknown>) => asks([FOCUS3, ORDER3, SIZE3], ["medium", "medium", "low"], [0, 0, 0], { word });
const ribbon = (brief: Locator, label: string, which: "Queen's pick" | "Agent's pick") => tile(brief, label).locator(".ribbon", { hasText: which });
const PICKED = { state: "ready", letter: "w1", picks: [[0], [1], null] };

test("her_picks_wear_a_purple_ribbon_at_the_top_left_of_their_tiles_one_per_question_beside_the_agents_green_one", async ({ page }) => {
  // Catches a pick on the wrong question's tile, a missing ribbon where both agree, and the two ribbons sharing a side.
  await open(page, town([three(PICKED)], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(ribbon(brief, "Asks", "Queen's pick")).toBeVisible();
  await expect(ribbon(brief, "Asks", "Agent's pick")).toBeVisible();
  await expect(ribbon(brief, "Alongside", "Queen's pick")).toBeVisible();
  await expect(ribbon(brief, "Fixes", "Agent's pick")).toBeVisible();
  await expect(brief.locator(".ribbon.queens")).toHaveCount(2);
  await expect(brief.locator(".ribbon:not(.queens)")).toHaveCount(3);
  // Left and right: her ribbon ends left of the tile's middle, the agent's starts right of it, both on its top edge.
  const box = async (l: Locator) => (await l.boundingBox())!;
  const both = tile(brief, "Asks");
  const [t, q, a] = [await box(both), await box(both.locator(".ribbon.queens")), await box(both.locator(".ribbon:not(.queens)"))];
  expect(q.x + q.width).toBeLessThan(t.x + t.width / 2);
  expect(a.x).toBeGreaterThan(t.x + t.width / 2);
  expect(q.y).toBeLessThan(t.y);
  await expect(both.locator(".ribbon.queens")).toHaveCSS("background-color", "rgb(107, 74, 138)");
  await expect(both.locator(".ribbon:not(.queens)")).not.toHaveCSS("background-color", "rgb(107, 74, 138)");
});

test("a_tile_she_picked_is_described_to_a_screen_reader_as_the_queens_pick", async ({ page }) => {
  // Catches a ribbon that is only colour.
  await open(page, town([three(PICKED)], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(brief.getByRole("radio", { name: "Alongside" })).toHaveAccessibleDescription(/The Queen's pick/);
  await expect(brief.getByRole("radio", { name: "Parallel" })).not.toHaveAccessibleDescription(/The Queen's pick/);
});

test("her_slot_names_the_question_her_pick_is_no_option_of_and_does_not_claim_all_are_marked", async ({ page }) => {
  // Catches a slot that claims all picks are marked when one question matched nothing.
  await open(page, town([three(PICKED)], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("Her pick for question 3 isn't marked: read her word.");
  await expect(slot(brief)).not.toContainText("Her pick for question 1");
  await expect(slot(brief)).not.toContainText("Her picks are marked on the options");
});

test("her_slot_says_her_picks_are_marked_when_every_question_matched", async ({ page }) => {
  // Catches a slot that says nothing about where to look.
  await open(page, town([three({ state: "ready", letter: "w1", picks: [[0], [1], [2]] })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("Her picks are marked on the options with a purple ribbon.");
  await expect(slot(brief)).not.toContainText("isn't marked");
});

test("a_one_question_card_has_the_singular_line_for_her_pick", async ({ page }) => {
  // Catches the several-questions wording on a card that has one.
  await open(page, town([withWord({ state: "ready", letter: "w1", picks: [[2]] })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("Her pick is marked on its option with a purple ribbon.");
  await expect(ribbon(brief, "Migrate now", "Queen's pick")).toBeVisible();
});

test("a_one_question_card_whose_pick_matched_nothing_says_so_and_marks_nothing", async ({ page }) => {
  // Catches a mark drawn from a pick that matched nothing.
  await open(page, town([withWord({ state: "ready", letter: "w1", picks: [null] })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("Her pick isn't marked: read her word.");
  await expect(brief.locator(".ribbon.queens")).toHaveCount(0);
});

test("a_multi_select_question_marks_every_option_she_named", async ({ page }) => {
  // Catches only the first of her options being marked.
  await open(page, town([asks([EXTRAS], ["low"], [null], { word: { state: "ready", letter: "w1", picks: [[0, 1]] } })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(ribbon(brief, "Card limit", "Queen's pick")).toBeVisible();
  await expect(ribbon(brief, "Fraud score", "Queen's pick")).toBeVisible();
});

test("her_pick_on_a_plan_is_marked_on_keep_planning_beside_the_agents_on_approve", async ({ page }) => {
  // Catches a plan with no mark for her.
  const plan = { ...planned(MEDIUM_PLAN), word: { state: "ready", letter: "w1", picks: [[1]] } };
  await open(page, town([plan], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(ribbon(brief, "Keep planning", "Queen's pick")).toBeVisible();
  await expect(ribbon(brief, "Approve", "Agent's pick")).toBeVisible();
  await expect(brief.locator(".ribbon.queens")).toHaveCount(1);
});

test("a_permission_card_has_no_ribbon_with_her_word_ready", async ({ page }) => {
  // Catches a ribbon on a card whose answers are buttons.
  const card = permission({ command: "npm test" }, { level: "medium", reason: "Funtown's rule: unknown command", source: "rule" });
  await open(page, town([{ ...card, word: { state: "ready", letter: "w1" } }], queen("idle"), [asker({ stage: "working", subagents: [implementer] })]));
  const brief = await cardIn(page, "implementer-1");
  await expect(slot(brief)).toContainText("Pick: Migrate now");
  await expect(brief.locator(".ribbon")).toHaveCount(0);
});

test("her_ribbon_never_chooses_a_tile_and_enter_after_the_arm_sends_the_agents_picks", async ({ page }) => {
  // Catches Funtown answering from her word (ADR 0003): her picks are marked, the tiles stay on the agent's.
  const { answers } = await open(page, town([three(PICKED)], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(ribbon(brief, "Alongside", "Queen's pick")).toBeVisible();
  await expect(brief.locator(".tile.on")).toHaveCount(3);
  await expect(tile(brief, "Alongside")).not.toHaveClass(/\bon\b/);
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await page.clock.runFor(1500);
  await expect.poll(() => answers).toEqual([{
    card: "q1", decision: "allow", answers: { [FOCUS3.question]: "Asks", [ORDER3.question]: "Fixes", [SIZE3.question]: "Five" },
  }]);
});

test("a_failed_word_with_no_reply_says_so_in_one_plain_line_and_offers_ask_again", async ({ page }) => {
  // Catches the technical wording, a title that blames an incomplete reply, and a retry that is not one deliberate press.
  const { words } = await open(page, town([withWord({ state: "failed", reason: "She didn't answer within 5 minutes." })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("No answer from the Queen");
  await expect(slot(brief)).toContainText("She didn't answer within 5 minutes.");
  await expect(slot(brief)).not.toContainText("incomplete");
  await slot(brief).getByRole("button", { name: "Ask again" }).click();
  await expect.poll(() => words).toEqual([{ card: "q1" }]);
});

test("an_incomplete_reply_is_titled_so_says_what_she_left_out_shows_her_reply_as_written_and_offers_ask_again", async ({ page }) => {
  // Catches an incomplete reply thrown away, and the two failures sharing a title.
  const reason = "She answered, but left out her pick, so nothing is marked on the options. Her reply is below as she wrote it.";
  const { fetched, words } = await open(page, town([withWord({ state: "failed", reason, letter: "w1" })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("The Queen's answer came back incomplete");
  await expect(slot(brief)).not.toContainText("No answer from the Queen");
  await expect(slot(brief)).toContainText(reason);
  await expect(slot(brief)).toContainText("Pick: Migrate now");
  expect([...new Set(fetched)]).toEqual(["?lead=st1&id=w1"]);
  await expect(brief.locator(".ribbon.queens")).toHaveCount(0);
  await slot(brief).getByRole("button", { name: "Ask again" }).click();
  await expect.poll(() => words).toEqual([{ card: "q1" }]);
});

test("a_refused_ask_shows_its_reason_in_the_slot", async ({ page }) => {
  // Catches a press that fails with no word on screen (the server's 409 and 404 carry no body, so the page words them).
  await open(page, town([withWord({ state: "idle" })]), 409);
  const brief = await cardIn(page, "csv-export");
  await slot(brief).getByRole("button", { name: "Ask the Queen" }).click();
  await expect(slot(brief).getByRole("alert")).toHaveText("The Queen's word is off, or this is her own card.");
});

test("a_permission_card_has_the_slot_too", async ({ page }) => {
  // Catches a slot built only into the question branch.
  const card = permission({ command: "npm test", description: "Run the tests" }, { level: "medium", reason: "Funtown's rule: unknown command", source: "rule" });
  await open(page, town([{ ...card, word: { state: "idle" } }], undefined, [asker({ stage: "working", subagents: [implementer] })]));
  const brief = await cardIn(page, "implementer-1");
  await expect(slot(brief).getByRole("button", { name: "Ask the Queen" })).toBeVisible();
});

test("q_waits_the_cards_first_second_then_asks_after_the_undo_window", async ({ page }) => {
  // Catches a Q that arrives with the card being sent, and an ask with no time to undo.
  const { words } = await open(page, town([withWord({ state: "idle" })]));
  const brief = await cardIn(page, "csv-export");
  const button = brief.getByRole("button", { name: "Ask the Queen" });
  await page.clock.runFor(999);
  await expect(button.locator("kbd")).toHaveCount(0);
  await page.keyboard.press("q");
  await expect(slot(brief)).not.toContainText("Asking the Queen");
  await page.clock.runFor(1);
  await expect(button.locator("kbd")).toHaveText("Q");
  await page.keyboard.press("q");
  await expect(slot(brief)).toContainText("Asking the Queen... Esc to undo");
  await page.clock.runFor(1499);
  await settle(page);
  expect(words).toEqual([]);
  await page.clock.runFor(1);
  await expect.poll(() => words).toEqual([{ card: "q1" }]);
});

test("esc_in_the_asking_window_stops_the_ask_and_leaves_the_pane_open", async ({ page }) => {
  // Catches an ask that can't be caught, or an Esc that closes the pane instead.
  const { words } = await open(page, town([withWord({ state: "idle" })]));
  const brief = await armed(page);
  await page.keyboard.press("q");
  await expect(slot(brief)).toContainText("Asking the Queen");
  await page.keyboard.press("Escape");
  await expect(slot(brief)).not.toContainText("Asking the Queen");
  await expect(slot(brief)).toContainText("Her second opinion, when you ask.");
  await expect(page.getByRole("dialog", { name: "csv-export details" })).toBeVisible();
  await page.clock.runFor(3000);
  await settle(page);
  expect(words).toEqual([]);
});

test("space_in_the_asking_window_sends_the_ask_at_once", async ({ page }) => {
  // Catches a Space that moves on and leaves the ask hanging, or waits out the rest of the window.
  const { words } = await open(page, town([withWord({ state: "idle" })]));
  await armed(page);
  await page.keyboard.press("q");
  await page.keyboard.press(" ");
  await expect.poll(() => words).toEqual([{ card: "q1" }]);
});

test("q_on_a_failed_word_asks_again", async ({ page }) => {
  // Catches a retry that needs the mouse.
  const { words } = await open(page, town([withWord({ state: "failed", reason: "She didn't answer within 5 minutes." })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await page.clock.runFor(1000);
  await expect(brief.getByRole("button", { name: "Ask again" }).locator("kbd")).toHaveText("Q");
  await page.keyboard.press("q");
  await page.clock.runFor(1500);
  await expect.poll(() => words).toEqual([{ card: "q1" }]);
});

/** The card's key line: where Q says why it won't ask. */
const keyline = (brief: Locator) => brief.locator(".keyline");

for (const [word, says] of [
  [{ state: "queued" }, "The Queen is already on it."],
  [{ state: "writing" }, "The Queen is already on it."],
  [{ state: "ready", letter: "w1" }, "Her word is on the card."],
  [undefined, "The Queen's word is off for this card."],
] as const) {
  test(`q_asks_nothing_and_says_why_when_her_word_is_${word?.state ?? "off"}`, async ({ page }) => {
    // Catches a press that costs usage while her word is queued, writing or ready, and one with the word off, or one that does it silently.
    const { words } = await open(page, town([withWord(word)], queen()));
    const brief = await cardIn(page, "csv-export");
    await page.clock.runFor(1000);
    await expect(brief.getByRole("button", { name: /Raw detail/ })).toBeVisible();
    await expect(keyline(brief)).toHaveText("");
    await page.keyboard.press("q");
    await expect(keyline(brief)).toHaveText(says);
    await page.clock.runFor(1500);
    await settle(page);
    expect(words).toEqual([]);
    await expect(page.getByText("Asking the Queen")).toHaveCount(0);
  });
}

const HEAVY = asks([HIGH], ["high"], [0], { word: { state: "idle" } });
const UNCHOSEN = asks([MEDIUM], ["medium"], [null], { word: { state: "idle" } });
const PERMISSION = { ...permission({ command: "npm test" }, { level: "medium", reason: "Funtown's rule: unknown command", source: "rule" }), lead: "s1", agent: null, word: { state: "idle" } };
for (const [name, card] of [["a_heavy_card", HEAVY], ["a_permission", PERMISSION], ["a_card_with_nothing_chosen", UNCHOSEN]] as const) {
  test(`q_asks_on_${name}_after_the_second_through_the_undo_window`, async ({ page }) => {
    // Catches a Q that follows Enter's arm rule, so the cards that most need her word get no key for it.
    const { words } = await open(page, town([card]));
    const brief = await cardIn(page, "csv-export");
    const button = brief.getByRole("button", { name: "Ask the Queen" });
    await page.clock.runFor(1000);
    await expect(button.locator("kbd")).toHaveText("Q");
    await page.keyboard.press("q");
    await expect(slot(brief)).toContainText("Asking the Queen... Esc to undo");
    await page.clock.runFor(1499);
    await settle(page);
    expect(words).toEqual([]);
    await page.clock.runFor(1);
    await expect.poll(() => words).toEqual([{ card: card.id }]);
  });
}

test("q_on_a_heavy_card_at_half_a_second_says_one_moment_and_posts_nothing", async ({ page }) => {
  // Catches a Q that asks before the card has settled, and one that stays silent there.
  const { words } = await open(page, town([HEAVY]));
  const brief = await cardIn(page, "csv-export");
  await page.clock.runFor(500);
  await page.keyboard.press("q");
  await expect(keyline(brief)).toHaveText("One moment: Q asks a second after the card shows.");
  await expect(page.getByText("Asking the Queen")).toHaveCount(0);
  await page.clock.runFor(3000);
  await settle(page);
  expect(words).toEqual([]);
});

test("a_second_q_in_the_asking_window_says_the_queen_is_already_on_it_and_one_ask_goes", async ({ page }) => {
  // Catches a second press that restarts the window or posts twice (ADR 0003: one ask per press).
  const { words } = await open(page, town([withWord({ state: "idle" })]));
  const brief = await armed(page);
  await page.keyboard.press("q");
  await expect(slot(brief)).toContainText("Asking the Queen");
  await page.keyboard.press("q");
  await expect(keyline(brief)).toHaveText("The Queen is already on it.");
  await page.clock.runFor(1500);
  await expect.poll(() => words).toEqual([{ card: "q1" }]);
  await page.clock.runFor(3000);
  await settle(page);
  expect(words).toHaveLength(1);
});

test("a_held_q_asks_once_and_says_nothing_more", async ({ page }) => {
  // Catches key repeat counting as presses.
  const { words } = await open(page, town([withWord({ state: "idle" })]));
  const brief = await armed(page);
  await page.keyboard.down("q");
  await page.keyboard.down("q");
  await page.keyboard.down("q");
  await page.keyboard.up("q");
  await expect(keyline(brief)).toHaveText("");
  await page.clock.runFor(1500);
  await expect.poll(() => words).toEqual([{ card: "q1" }]);
  await page.clock.runFor(3000);
  await settle(page);
  expect(words).toHaveLength(1);
});

test("the_q_keycap_is_on_ask_the_queen_only_while_q_would_ask", async ({ page }) => {
  // Catches a keycap that promises a key that would only explain itself.
  const { send } = await open(page, town([HEAVY]));
  const brief = await cardIn(page, "csv-export");
  const cap = brief.getByRole("button", { name: "Ask the Queen" }).locator("kbd");
  await expect(cap).toHaveCount(0);
  await page.clock.runFor(1000);
  await expect(cap).toHaveText("Q");
  await page.keyboard.press("q");
  await expect(cap).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(cap).toHaveText("Q");
  send(town([{ ...HEAVY, word: { state: "queued" } }], queen()));
  await expect(slot(brief)).toContainText("The Queen is busy", { timeout: 10_000 });
  await expect(brief.locator(".q-btn kbd")).toHaveCount(0);
});

test("q_is_not_armed_with_two_cards_in_the_pane", async ({ page }) => {
  // Catches a Q that could ask about the wrong card of two (ADR 0004's rule, shared).
  const { words } = await open(page, town([withWord({ state: "idle" }), { ...withWord({ state: "idle" }), id: "q2" }]));
  await cardIn(page, "csv-export");
  await page.clock.runFor(1000);
  await page.keyboard.press("q");
  await page.clock.runFor(3000);
  await settle(page);
  expect(words).toEqual([]);
});

test("enter_still_sends_the_agents_pick_when_her_word_is_ready", async ({ page }) => {
  // Catches Funtown answering from her word (ADR 0003): her pick is Migrate now, the agent's is Keep both.
  const { answers } = await open(page, town([withWord({ state: "ready", letter: "w1" })], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  await expect(slot(brief)).toContainText("Pick: Migrate now");
  await page.clock.runFor(1000);
  await expect(brief.getByRole("button", { name: "Send: Keep both" }).locator("kbd")).toHaveText("Enter");
  await page.keyboard.press("Enter");
  await page.clock.runFor(1500);
  await expect.poll(() => answers).toEqual([{ card: "q1", decision: "allow", answers: { [MEDIUM.question]: "Keep both (Recommended)" } }]);
});


test("both_ribbons_on_a_narrow_tile_of_a_low_cards_row_never_cover_each_other", async ({ page }) => {
  // Catches the agent's green ribbon laid over her purple one on a tile a third of the panel wide, so hers read "QUEEN'".
  const low = asks([FOCUS3, ORDER3, SIZE3].map((q) => ({ ...q, header: q.header.replace("medium", "low") })), ["low", "low", "low"], [0, 0, 0], { word: { state: "ready", letter: "w1", picks: [[0], [0], [0]] } });
  await open(page, town([low], queen("idle")));
  const brief = await cardIn(page, "csv-export");
  const box = async (l: Locator) => (await l.boundingBox())!;
  for (const label of ["Asks", "Fixes", "Five"]) {
    const both = tile(brief, label);
    const [t, q, a] = [await box(both), await box(both.locator(".ribbon.queens")), await box(both.locator(".ribbon:not(.queens)"))];
    expect(t.width, `${label} sits in a row of three`).toBeLessThan(200);
    expect(q.x + q.width, `${label}: her ribbon ends before the agent's starts`).toBeLessThan(a.x);
    expect(a.x + a.width, `${label}: the agent's ribbon stays on the tile`).toBeLessThanOrEqual(t.x + t.width);
  }
});
