import { expect, test, type Page } from "@playwright/test";
import { asker, asks, ledger, LOW, MIN, NO_PICK, SIZE, settle, tile } from "./briefs.ts";
import { after, box, dialog, entry, LOW_CARD, open, sized, TERMINAL, waitingOn } from "./closed-cards.ts";

// How long a closed card stays in its pane: until a newer ask of the same character takes its place, until the same
// card comes back open, beside a card still open, and across a server restart. The clock is paused once the list is in,
// so nothing but `clock.runFor` moves the page.

const withStart = (state: object, started: number) => ({ ...state, started });
const restarted = (page: Page) => page.getByRole("alert").filter({ hasText: "Funtown restarted" });

test("a_newer_card_of_the_same_character_in_the_frame_the_old_one_closes_takes_its_place", async ({ page }) => {
  // Catches the closed card shown beside the new ask, which would be two answers on screen for one agent.
  const { send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  send(waitingOn([sized("q2", MIN / 2)], [entry("terminal")]));
  await expect(brief.getByRole("button", { name: /^Send/ })).toBeVisible();
  await expect(brief).toHaveCount(1);
  await expect(brief).toContainText(SIZE.question);
  await expect(brief).not.toContainText(LOW.question);
  await expect(box(brief)).toHaveCount(0);
});

test("a_newer_card_arriving_after_the_closed_one_was_shown_takes_its_place_with_its_own_choices", async ({ page }) => {
  // Catches a closed card that outstays the next ask, and a new card that starts with the old card's choices.
  const { answers, send, brief } = await open(page, ledger([asker(TERMINAL)], [LOW_CARD]));
  send(after(undefined, [entry("terminal", { [LOW.question]: "prefs (Recommended)" })]));
  await expect(box(brief)).toHaveText("Answered in Terminal: prefs");
  send(waitingOn([sized("q2", MIN / 2)], [entry("terminal")]));
  await expect(brief).toContainText(SIZE.question);
  await expect(brief).toHaveCount(1);
  await expect(box(brief)).toHaveCount(0);
  await expect(tile(brief, "Five")).toHaveClass(/\bon\b/);
  await expect(tile(brief, "Seven")).not.toHaveClass(/\bon\b/);
  // The arm second guards a stray Enter on the card that just appeared; once it has passed, Enter sends this card.
  await page.keyboard.press("Enter");
  await settle(page);
  expect(answers).toEqual([]);
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await page.clock.runFor(2000);
  await expect.poll(() => answers.length).toBe(1);
  expect(answers[0]).toMatchObject({ card: "q2" });
});

test("the_same_card_coming_back_open_keeps_its_choices_and_typed_text_and_loses_its_foot", async ({ page }) => {
  // Catches a card that comes back as a fresh one (its choices lost) or that keeps its closed foot and dimmed keys.
  const card = asks([LOW, NO_PICK], ["low", "medium"], [0, null]);
  const { answers, send, brief } = await open(page, ledger([asker(TERMINAL)], [card]));
  const field = brief.getByRole("textbox", { name: `Other: ${NO_PICK.question}` });
  await tile(brief, "settings").click();
  await field.click();
  await field.pressSequentially("my own");
  send(after(undefined, [entry("dropped")]));
  await expect(box(brief)).toHaveText("Closed in Terminal without an answer (Esc, or the session ended).");
  await expect(field).toHaveAttribute("readonly", "");
  // The hook re-posted after a lost connection: the entry is gone and the same card is open again.
  send(waitingOn([card]));
  await expect(box(brief)).toHaveCount(0);
  await expect(brief.getByRole("button", { name: /^Send/ })).toBeVisible();
  await expect(brief).toHaveCount(1);
  await expect(tile(brief, "settings")).toHaveClass(/\bon\b/);
  await expect(tile(brief, "prefs")).not.toHaveClass(/\bon\b/);
  await expect(field).toHaveValue("my own");
  await expect(field).not.toHaveAttribute("readonly", "");
  // It answers again, with the choices it kept.
  await brief.getByRole("button", { name: /^Send/ }).click();
  await expect.poll(() => answers.length).toBe(1);
  expect(answers[0]).toMatchObject({ card: "q1", answers: { [LOW.question]: "settings", [NO_PICK.question]: "my own" } });
});

test("in_a_pane_with_two_cards_the_one_that_closes_stays_dimmed_and_the_other_takes_the_keys", async ({ page }) => {
  // Catches a pane that goes on saying "Two cards here" for one open card, or leaves its keys with the closed one; and the
  // open card, which opened before the close, taking the closed one's place.
  const other = sized("q2", 3 * MIN);
  const { answers, send, brief } = await open(page, waitingOn([LOW_CARD, other]));
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(page.getByText("Two cards here: click the one to answer.")).toBeVisible();
  send(waitingOn([other], [entry("terminal", { [LOW.question]: "settings" })]));
  const closed = brief.first();
  const open2 = brief.last();
  await expect(box(closed)).toHaveText("Answered in Terminal: settings");
  await expect(closed.locator(".who")).toContainText("waited 3m");
  await expect(open2.getByRole("button", { name: /^Send/ })).toBeVisible();
  await expect(box(open2)).toHaveCount(0);
  await expect(page.getByText("Two cards here")).toHaveCount(0);
  // The open card takes D, 1 to 4 and Enter; the closed one takes none of them but D, which goes to the only open card.
  await page.keyboard.press("d");
  await expect(open2.locator(".raw")).toBeVisible();
  await expect(closed.locator(".raw")).toHaveCount(0);
  await page.keyboard.press("2");
  await expect(tile(open2, "Seven")).toHaveClass(/\bon\b/);
  await expect(tile(closed, "prefs")).toBeDisabled();
  // Enter waits for the arm second, which starts when the card becomes the only open one: an Enter before it only says so.
  await page.keyboard.press("Enter");
  await expect(open2.locator(".keyline")).toHaveText("One moment: Enter sends a second after the card shows.");
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await page.clock.runFor(2000);
  await expect.poll(() => answers.length).toBe(1);
  expect(answers[0]).toMatchObject({ card: "q2", answers: { [SIZE.question]: "Seven" } });
});

for (const at of ["closing", "open"] as const) {
  test(`when_one_of_two_cards_closes_both_keep_their_choices_and_text_and_the_focus_stays_in_the_${at}_one`, async ({ page }) => {
    // Catches a pane that makes its cards anew as it drops to one open card: choices, typed text and the cursor gone.
    const other = sized("q2", 3 * MIN);
    const { send, brief } = await open(page, waitingOn([LOW_CARD, other]));
    const fields = { closing: brief.first().getByRole("textbox"), open: brief.last().getByRole("textbox") };
    await tile(brief.first(), "settings").click();
    await tile(brief.last(), "Seven").click();
    await fields.closing.fill("my own");
    await fields.open.fill("twelve");
    await fields[at].focus();
    send(waitingOn([other], [entry("terminal")]));
    await expect(box(brief.first())).toBeVisible();
    await expect(tile(brief.first(), "settings")).toHaveClass(/\bon\b/);
    await expect(tile(brief.last(), "Seven")).toHaveClass(/\bon\b/);
    await expect(fields.closing).toHaveValue("my own");
    await expect(fields.open).toHaveValue("twelve");
    await expect(fields[at]).toBeFocused();
  });
}

test("a_second_card_arriving_keeps_the_first_ones_choices_text_and_focus", async ({ page }) => {
  // Catches a pane that makes its card anew as a second ask comes in.
  const { send, brief } = await open(page, waitingOn([LOW_CARD]));
  const field = brief.first().getByRole("textbox");
  await tile(brief, "settings").click();
  await field.fill("my own");
  send(waitingOn([LOW_CARD, sized("q2", 3 * MIN)]));
  await expect(brief).toHaveCount(2);
  await expect(tile(brief.first(), "settings")).toHaveClass(/\bon\b/);
  await expect(field).toHaveValue("my own");
  await expect(field).toBeFocused();
});

test("after_a_restart_a_closed_card_on_screen_stays_until_the_pane_closes", async ({ page }) => {
  // Catches a closed card that vanishes with the server's memory, which has no entry for it any more.
  const { send, brief } = await open(page, withStart(ledger([asker(TERMINAL)], [LOW_CARD]), 1));
  send(withStart(after(undefined, [entry("terminal")]), 1));
  await expect(box(brief)).toHaveText("Answered in Terminal.");
  send(withStart(after(), 2));
  await expect(restarted(page)).toBeVisible();
  await page.clock.runFor(70_000);
  await expect(box(brief)).toHaveText("Answered in Terminal.");
  await expect(brief.locator(".who")).toContainText("waited 3m");
  await brief.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  // The pane is not a history: opened again, it shows no closed card.
  await page.locator(".character").filter({ hasText: "csv-export" }).first().click({ position: { x: 5, y: 5 } });
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByRole("group", { name: /request$/ })).toHaveCount(0);
});

test("after_a_restart_an_open_card_in_a_pane_is_a_new_card_with_its_own_choices", async ({ page }) => {
  // Catches a card with a new id shown with the old one's choices, or the old one left beside it.
  const { send, brief } = await open(page, withStart(ledger([asker(TERMINAL)], [LOW_CARD]), 1));
  await tile(brief, "settings").click();
  send(withStart(ledger([asker(TERMINAL)], [{ ...LOW_CARD, id: "q9" }]), 2));
  await expect(restarted(page)).toBeVisible();
  await expect(brief).toHaveCount(1);
  await expect(box(brief)).toHaveCount(0);
  await expect(tile(brief, "prefs")).toHaveClass(/\bon\b/);
  await expect(tile(brief, "settings")).not.toHaveClass(/\bon\b/);
});

test("after_a_restart_a_closed_card_stays_beside_the_cards_that_come_back", async ({ page }) => {
  // Catches a restarted card, which keeps its first `at` and so is older than the close, replacing the closed one.
  const other = sized("q2", 3 * MIN);
  const { send, brief } = await open(page, withStart(waitingOn([LOW_CARD, other]), 1));
  send(withStart(waitingOn([other], [entry("terminal")]), 1));
  await expect(box(brief)).toHaveCount(1);
  send(withStart(waitingOn([{ ...other, id: "q7" }]), 2));
  await expect(restarted(page)).toBeVisible();
  await expect(brief).toHaveCount(2);
  await expect(box(brief)).toHaveText("Answered in Terminal.");
  await expect(brief.last()).toContainText(SIZE.question);
});
