import { expect, test, type Locator, type Page } from "@playwright/test";
import { stubStream, waiting } from "./stream.ts";
import { asker, asks, cardIn, implementer, inTerminal, ledger, LOW, MEDIUM, MIN, NOW, permission, planned, MEDIUM_PLAN, settle, tile } from "./briefs.ts";

// A card closed by something else while its pane is open: it stays, dimmed, with a foot that says what happened. The
// clock is paused once the list is in, so nothing but `clock.runFor` moves the page.

const LOW_CARD = asks([LOW], ["low"], [0]);
/** The closed foot's box, a status (an open card's key line is a status too, so it is picked by its class). */
const box = (brief: Locator) => brief.locator('[role="status"].closed-box');
/** What the foot says under its box. */
const next = (brief: Locator) => brief.locator(".closed-next");
const PERMISSION = { ...permission({ command: "git push origin main" }, { level: "high", reason: "pushes to main", source: "rule" }), agent: null };

type Closed = { card: string; by: string; answers?: Record<string, string>; at: number };
const TERMINAL = inTerminal({ app: "Terminal", tab: true });
/** The lead the cards belong to, working on once its card is gone; `over` makes it another kind. */
const lead = (over: Record<string, unknown> = {}) => asker({ ...TERMINAL, stage: "working", needs: undefined, ...over });
/** The ledger after the asker stopped waiting: no card is held, and `closed` says why the card left (when it does). */
const after = (leads: unknown[] = [lead()], closed?: Closed[]) => ({ ...ledger(leads, []), ...(closed ? { closed } : {}) });
/** One entry, closed `at` ms after the card (which has waited since NOW - 4 MIN). */
const entry = (by: string, answers?: Record<string, string>, card = "q1"): Closed => ({ card, by, ...(answers ? { answers } : {}), at: NOW - MIN });
/** A background lead (no `terminal`) waiting on the card, and what it is once the card is gone. */
const BACKGROUND = { kind: "background", shortId: "abcd1234", terminal: undefined };

/**
 * Opens the town's work page on a stubbed stream with the clock paused, the pane of `name` open when `name` is given;
 * records each POST /answer and /word body and replies to /answer with `status` (or what it resolves to).
 */
async function open(page: Page, initial: unknown, name = "csv-export", status: number | Promise<number> = 204) {
  const answers: unknown[] = [];
  const words: unknown[] = [];
  const stream = await stubStream(page, initial);
  await page.route("**/answer", async (r) => {
    answers.push(r.request().postDataJSON());
    return r.fulfill({ status: await status, contentType: "text/plain", body: "" });
  });
  await page.route("**/word", (r) => {
    words.push(r.request().postDataJSON());
    return r.fulfill({ status: 204, contentType: "text/plain", body: "" });
  });
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.clock.install();
  await page.goto("/work.html");
  await expect(page.locator("section[aria-label]").first()).toBeVisible();
  const brief = name ? await cardIn(page, name) : page.locator(".answer-card");
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  return { answers, words, send: stream.send, brief };
}
const dialog = (page: Page, name = "csv-export") => page.getByRole("dialog", { name: `${name} details` });

test("a_card_closed_by_the_terminal_stays_dimmed_in_its_pane_and_its_foot_says_what_was_answered", async ({ page }) => {
  // Catches the card vanishing from under the user, and a foot that doesn't say who answered what.
  const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  await expect(brief.getByRole("button", { name: /^Send/ })).toBeVisible();
  send(after(undefined, [entry("terminal", { [LOW.question]: "prefs (Recommended)" })]));
  await expect(box(brief)).toHaveText("Answered in Terminal: prefs");
  await expect(brief.getByRole("status").filter({ hasText: "Answered in Terminal" })).toHaveCount(1);
  await expect(brief.getByRole("button", { name: /^Send/ })).toHaveCount(0);
  await expect(brief.locator(".who")).toContainText("waited 3m");
  await expect(brief.locator(".who")).not.toContainText("waiting");
  // Dimmed: the brief fades, the foot doesn't.
  await expect(brief.locator(".ask")).toHaveCSS("opacity", /^0\.\d+$/);
  await expect(brief.locator(".foot")).toHaveCSS("opacity", "1");
});

// Each row of the foot's table: who closed it, on what kind of session, the words and the box.
const ROWS: { name: string; leads: Record<string, unknown>; card?: unknown; by: string; answers?: Record<string, string>; words: string; box: "green" | "plain" }[] = [
  { name: "terminal_on_a_terminal_session", leads: TERMINAL, by: "terminal", answers: { [LOW.question]: "prefs (Recommended)" }, words: "Answered in Terminal: prefs", box: "green" },
  { name: "terminal_without_answers", leads: TERMINAL, by: "terminal", words: "Answered in Terminal.", box: "green" },
  { name: "terminal_in_another_app", leads: inTerminal({ app: "iTerm", tab: false }), by: "terminal", answers: { [LOW.question]: "settings" }, words: "Answered in iTerm: settings", box: "green" },
  { name: "terminal_in_an_unknown_app", leads: inTerminal(null), by: "terminal", words: "Answered in the terminal.", box: "green" },
  { name: "terminal_on_a_lead", leads: BACKGROUND, by: "terminal", answers: { [LOW.question]: "prefs (Recommended)" }, words: "Answered elsewhere: prefs", box: "green" },
  { name: "elsewhere_on_a_lead", leads: BACKGROUND, by: "elsewhere", words: "Answered elsewhere.", box: "green" },
  { name: "dropped_on_a_terminal_session", leads: TERMINAL, by: "dropped", words: "Closed in Terminal without an answer (Esc, or the session ended).", box: "plain" },
  { name: "dropped_permission_on_a_terminal_session", leads: TERMINAL, card: { ...PERMISSION, needs: "permission" }, by: "dropped", words: "Closed in Terminal, not allowed (No, Esc, or the session ended).", box: "plain" },
  { name: "dropped_on_a_lead", leads: BACKGROUND, by: "dropped", words: "Closed without an answer (Esc, or the session ended).", box: "plain" },
  { name: "dropped_permission_on_a_lead", leads: BACKGROUND, card: PERMISSION, by: "dropped", words: "Closed, not allowed (No, Esc, or the session ended).", box: "plain" },
  { name: "funtown_not_sent_from_this_pane", leads: TERMINAL, by: "funtown", words: "Answered on another Funtown page.", box: "green" },
];
for (const row of ROWS) {
  test(`the_foot_reads_${row.name}`, async ({ page }) => {
    // Catches a foot whose words or box colour don't match its row of the spec's table.
    const card = row.card ?? LOW_CARD;
    const needs = (card as { kind: string }).kind === "permission" ? "permission" : "question";
    const { send, brief } = await open(page, ledger([asker({ ...row.leads, needs })], [card]));
    send(after([lead(row.leads)], [entry(row.by, row.answers, (card as { id: string }).id)]));
    await expect(box(brief)).toHaveText(row.words);
    await expect(box(brief)).toHaveClass(row.box === "green" ? /\bgreen\b/ : /\bplain\b/);
  });
}

test("several_answers_are_listed_one_per_line_with_their_topics_and_no_recommended", async ({ page }) => {
  // Catches a multi-question card's answers run together, or "(Recommended)" shown as part of an answer.
  const card = asks([LOW, MEDIUM], ["low", "medium"], [0, 0]);
  const { send, brief } = await open(page, ledger([asker(TERMINAL)], [card]));
  send(after(undefined, [entry("terminal", { [LOW.question]: "prefs (Recommended)", [MEDIUM.question]: "New table only" })]));
  await expect(box(brief)).toContainText("Answered in Terminal:");
  await expect(box(brief).locator("li")).toHaveText(["Naming prefs", "Data New table only"]);
  await expect(box(brief)).not.toContainText("Recommended");
});

test("nothing_to_do_next_ask_and_space_walk_on_and_close_and_esc_close_the_pane", async ({ page }) => {
  // Catches a closed card with no way on: the foot's two buttons and the keys they stand for.
  const other = waiting("s2", "other-lead", NOW - 2 * MIN);
  const { send, brief } = await open(page, ledger([asker(TERMINAL), other], [LOW_CARD]));
  send(after([lead(), other], [entry("terminal")]));
  await expect(next(brief)).toContainText("Nothing to do.");
  // Next ask is what Space does: it opens the next waiting character.
  await brief.getByRole("button", { name: "Next ask" }).click();
  await expect(dialog(page, "other-lead")).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test("space_walks_on_from_a_closed_card_as_next_ask_does", async ({ page }) => {
  const other = waiting("s2", "other-lead", NOW - 2 * MIN);
  const { send, brief } = await open(page, ledger([asker(TERMINAL), other], [LOW_CARD]));
  send(after([lead(), other], [entry("terminal")]));
  await expect(next(brief)).toContainText("Nothing to do.");
  await page.keyboard.press("Space");
  await expect(dialog(page, "other-lead")).toBeVisible();
});

for (const [name, close] of [
  ["close", (page: Page, brief: Locator) => brief.getByRole("button", { name: "Close", exact: true }).click()],
  ["esc", (page: Page) => page.keyboard.press("Escape")],
] as const) {
  test(`${name}_closes_the_pane_of_a_closed_card`, async ({ page }) => {
    const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]));
    send(after(undefined, [entry("terminal")]));
    await expect(box(brief)).toBeVisible();
    await close(page, brief);
    await expect(dialog(page)).toHaveCount(0);
  });
}

test("next_ask_is_absent_when_nothing_else_waits", async ({ page }) => {
  // Catches a button that walks to nowhere.
  const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  send(after(undefined, [entry("terminal")]));
  await expect(next(brief)).toContainText("Nothing to do.");
  await expect(brief.getByRole("button", { name: "Next ask" })).toHaveCount(0);
  await expect(brief.getByRole("button", { name: "Close", exact: true })).toBeVisible();
});

test("enter_1_to_4_and_q_do_nothing_on_a_closed_card_while_d_and_raw_detail_still_toggle", async ({ page }) => {
  // Catches a key that seems to answer an ask that is gone, and a Raw detail that died with the card.
  const withWord = asks([LOW], ["low"], [0], { word: { state: "idle" } });
  const { answers, words, send, brief } = await open(page, ledger([asker(TERMINAL)], [withWord]));
  await page.clock.runFor(1000);
  send(after(undefined, [entry("terminal", { [LOW.question]: "prefs (Recommended)" })]));
  await expect(box(brief)).toContainText("Answered in Terminal");
  for (const key of ["Enter", "2", "3", "q", "Q"]) await page.keyboard.press(key);
  await page.clock.runFor(2000);
  await settle(page);
  expect(answers).toEqual([]);
  expect(words).toEqual([]);
  await expect(box(brief)).toHaveText("Answered in Terminal: prefs");
  await expect(tile(brief, "prefs")).toHaveClass(/\bon\b/);
  await expect(tile(brief, "settings")).not.toHaveClass(/\bon\b/);
  await expect(brief.locator(".queen")).toHaveCount(0);
  await expect(brief.locator(".raw")).toHaveCount(0);
  await page.keyboard.press("d");
  await expect(brief.locator(".raw")).toBeVisible();
  await brief.getByRole("button", { name: "Hide raw detail" }).click();
  await expect(brief.locator(".raw")).toHaveCount(0);
  await brief.getByRole("button", { name: "Raw detail" }).click();
  await expect(brief.locator(".raw")).toBeVisible();
});

test("the_terminal_line_is_dimmed_and_its_button_hidden_in_place_on_a_closed_card", async ({ page }) => {
  const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  await expect(brief.getByRole("button", { name: "Go to its tab" })).toBeVisible();
  send(after(undefined, [entry("terminal")]));
  await expect(box(brief)).toBeVisible();
  await expect(brief.locator(".term-words")).toHaveText("Also waiting in Terminal, the tab in funtown");
  await expect(brief.getByRole("button", { name: "Go to its tab" })).toBeHidden();
  await expect(brief.getByRole("button", { name: "Go to its tab", includeHidden: true })).toHaveCount(1);
});

for (const [state, shown] of [["idle", false], ["writing", false], ["ready", true]] as const) {
  test(`the_queens_slot_on_a_closed_card_with_her_word_${state}_is_${shown ? "shown" : "gone"}`, async ({ page }) => {
    const card = asks([LOW], ["low"], [0], { word: { state, ...(state === "ready" ? { letter: "l1" } : {}) } });
    const { send, brief } = await open(page, ledger([asker(TERMINAL)], [card]));
    send(after(undefined, [entry("terminal")]));
    await expect(box(brief)).toContainText("Answered in Terminal");
    await expect(brief.getByRole("region", { name: "The Queen" })).toHaveCount(shown ? 1 : 0);
  });
}

test("space_typed_in_an_other_box_as_the_card_closes_stays_there_and_the_focus_stays", async ({ page }) => {
  // Catches a half-typed sentence that walks to another card on its Space, or loses its text.
  const other = waiting("s2", "other-lead", NOW - 2 * MIN);
  const { send, brief } = await open(page, ledger([asker(TERMINAL), other], [LOW_CARD]));
  const field = brief.getByRole("textbox", { name: `Other: ${LOW.question}` });
  await field.click();
  await field.pressSequentially("my own");
  send(after([lead(), other], [entry("terminal", { [LOW.question]: "prefs (Recommended)" })]));
  await expect(box(brief)).toContainText("Answered in Terminal");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("my own");
  await expect(field).toHaveAttribute("readonly", "");
  await page.keyboard.press("Space");
  await page.keyboard.type("x");
  await expect(field).toHaveValue("my own");
  await expect(field).toBeFocused();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page, "other-lead")).toHaveCount(0);
});

test("the_closed_card_is_still_there_after_a_minute_when_closed_no_longer_has_it", async ({ page }) => {
  // Catches a card that leaves with the server's 60 s entry.
  const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  send(after(undefined, [entry("terminal")]));
  await expect(box(brief)).toBeVisible();
  send(after());
  await page.clock.runFor(70_000);
  await expect(box(brief)).toHaveText("Answered in Terminal.");
  await expect(brief.locator(".who")).toContainText("waited 3m");
});

test("a_card_outside_a_pane_leaves_as_today", async ({ page }) => {
  const { send } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "");
  const list = page.locator('section[aria-label="ledgerline"]');
  await expect(list.getByRole("group", { name: /request$/ })).toBeVisible();
  send(after(undefined, [entry("terminal")]));
  await expect(list.getByRole("group", { name: /request$/ })).toHaveCount(0);
  await expect(page.getByText("Answered in Terminal")).toHaveCount(0);
});

test("a_card_that_leaves_with_no_entry_goes_as_today", async ({ page }) => {
  const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  send(after());
  await expect(brief).toHaveCount(0);
});

test("a_pane_opened_after_the_close_shows_no_closed_card", async ({ page }) => {
  const { send } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "");
  send(after(undefined, [entry("terminal")]));
  await expect(page.getByRole("group", { name: /request$/ })).toHaveCount(0);
  await page.locator(".character").filter({ hasText: "csv-export" }).first().click({ position: { x: 5, y: 5 } });
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByRole("group", { name: /request$/ })).toHaveCount(0);
});

test("an_answer_in_flight_from_this_pane_when_closed_says_funtown_ends_in_sent", async ({ page }) => {
  // Catches the user's own answer read as another page's.
  let release!: () => void;
  const { answers, send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]), "csv-export", new Promise((go) => (release = () => go(204))));
  await brief.getByRole("button", { name: /^Send/ }).click();
  await expect.poll(() => answers.length).toBe(1);
  // The stream's next frame carries the close: wait for it to have been read, so the reply comes after it.
  const frame = page.waitForResponse(/\/stream$/);
  send(after(undefined, [entry("funtown", { [LOW.question]: "prefs (Recommended)" })]));
  await frame;
  await settle(page);
  await expect(brief).toHaveCount(1);
  await expect(page.getByText("another Funtown page")).toHaveCount(0);
  await expect(box(brief)).toHaveCount(0);
  release();
  await expect(dialog(page).getByRole("status")).toHaveText("Sent. The agent goes on.");
  await expect(page.getByText("another Funtown page")).toHaveCount(0);
  await page.clock.runFor(3000);
  await expect(dialog(page).getByRole("status")).toHaveCount(0);
  await expect(page.getByRole("group", { name: /request$/ })).toHaveCount(0);
});

for (const kind of ["send", "queen"] as const) {
  for (const by of ["Space", "timer"] as const) {
    test(`a_close_during_the_${kind}_undo_window_posts_nothing_${by === "timer" ? "when_the_window_ends" : "on_space"}`, async ({ page }) => {
      // Catches a second answer (or a Queen's ask) going out for a card that is already closed: the guard keeping the
      // card on screen takes away what used to drop the window.
      const card = asks([LOW], ["low"], [0], { word: { state: "idle" } });
      const { answers, words, send, brief } = await open(page, ledger([asker(TERMINAL)], [card]));
      await page.clock.runFor(1000);
      await page.keyboard.press(kind === "send" ? "Enter" : "q");
      await expect(page.getByRole("status").filter({ hasText: kind === "send" ? "Sending" : "Asking the Queen" })).toBeVisible();
      send(after(undefined, [entry("terminal", { [LOW.question]: "settings" })]));
      await expect(box(brief)).toHaveText("Answered in Terminal: settings");
      if (by === "Space") await page.keyboard.press("Space");
      await page.clock.runFor(2000);
      await settle(page);
      expect(answers).toEqual([]);
      expect(words).toEqual([]);
      await expect(box(brief)).toHaveText("Answered in Terminal: settings");
    });
  }
}

test("a_plans_card_closed_by_the_terminal_stays_with_its_tiles_off", async ({ page }) => {
  // Catches a plan's Approve and Keep planning tiles that still answer once the ask is gone.
  const { send, brief } = await open(page, ledger([asker({ ...TERMINAL, needs: "plan" })], [planned(MEDIUM_PLAN)]));
  send(after(undefined, [entry("terminal", undefined, "p1")]));
  await expect(box(brief)).toHaveText("Answered in Terminal.");
  await expect(brief.getByRole("radio", { name: "Keep planning" })).toBeDisabled();
});

test("a_subagents_closed_card_stays_in_its_own_pane", async ({ page }) => {
  const sub = { ...permission({ command: "git push origin main" }, PERMISSION.severity), id: "c1" };
  const lead1 = asker({ ...TERMINAL, subagents: [implementer] });
  const { send, brief } = await open(page, ledger([lead1], [sub]), "implementer-1");
  send(after([asker({ ...TERMINAL, stage: "working", needs: undefined, subagents: [{ ...implementer, stage: "working", needs: undefined }] })], [entry("dropped", undefined, "c1")]));
  await expect(box(brief)).toHaveText("Closed in Terminal, not allowed (No, Esc, or the session ended).");
});
