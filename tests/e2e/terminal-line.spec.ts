import { expect, test, type Page } from "@playwright/test";
import { asker, implementer, inTerminal, ledger, permission } from "./briefs.ts";
import { LOW_CARD, open, PERMISSION } from "./closed-cards.ts";

// The terminal line under "who": where else a terminal session's ask waits, and its button. The clock is paused, so
// nothing but a click moves the page.

/** Opens the plain list on a stubbed stream with the clock paused; records each POST /jump body and replies with `jump`. */
async function openList(page: Page, initial: unknown, jump: { status: number; body?: string; delayMs?: number } = { status: 204 }) {
  const jumps: unknown[] = [];
  await open(page, initial, "");
  await page.route("**/jump", async (r) => {
    jumps.push(r.request().postDataJSON());
    if (jump.delayMs) await new Promise((done) => setTimeout(done, jump.delayMs));
    return r.fulfill({ status: jump.status, contentType: "text/plain", body: jump.body ?? "" });
  });
  return { jumps };
}
const list = (page: Page) => page.locator('section[aria-label="ledgerline"]');

const ROWS = [
  { name: "tab", terminal: { app: "Terminal", tab: true }, words: "Also waiting in Terminal, the tab in funtown", button: "Go to its tab" },
  { name: "app", terminal: { app: "iTerm", tab: false }, words: "Also waiting in iTerm (funtown)", button: "Open iTerm" },
];

for (const row of ROWS) {
  test(`a_terminal_card_with_${row.name}_reads_${row.button.replaceAll(" ", "_")}`, async ({ page }) => {
    await openList(page, ledger([asker(inTerminal(row.terminal))], [LOW_CARD]));
    const brief = list(page).getByRole("group", { name: /request$/ });
    await expect(brief.locator(".term-words")).toHaveText(row.words);
    await expect(brief.getByRole("button", { name: row.button })).toBeVisible();
    await expect(brief.locator(".term-mark")).toHaveAttribute("aria-hidden", "true");
    await expect(brief.locator(".term-mark")).toHaveText(">_");
  });
}

test("a_terminal_card_of_an_unknown_app_names_a_terminal_and_has_no_jump_button", async ({ page }) => {
  await openList(page, ledger([asker(inTerminal(null))], [LOW_CARD]));
  const brief = list(page).getByRole("group", { name: /request$/ });
  await expect(brief.locator(".term-words")).toHaveText("Also waiting in a terminal (funtown)");
  // Its one button is the Terminal-only button, which every terminal card has.
  await expect(brief.locator(".term-line").getByRole("button")).toHaveText(["Terminal-only"]);
});

test("the_line_sits_under_who_and_above_the_weight_meter", async ({ page }) => {
  await openList(page, ledger([asker(inTerminal({ app: "Terminal", tab: true }))], [LOW_CARD]));
  const brief = list(page).getByRole("group", { name: /request$/ });
  const y = async (selector: string) => (await brief.locator(selector).boundingBox())!.y;
  expect(await y(".who")).toBeLessThan(await y(".term-line"));
  expect(await y(".term-line")).toBeLessThan(await y(".weigh"));
});

test("a_subagents_card_names_its_sessions_terminal_and_does_not_say_its_ask_waits_there_in_the_list_and_in_its_pane", async ({ page }) => {
  const sub = permission({ command: "git push origin main" }, PERMISSION.severity);
  const lead = asker({ ...inTerminal({ app: "Terminal", tab: true }), subagents: [implementer] });
  await openList(page, ledger([lead], [sub]));
  const plain = list(page).getByRole("group", { name: /request$/ });
  await expect(plain.locator(".term-words")).toHaveText("Its session is in Terminal, the tab in funtown");
  await expect(plain.getByRole("button", { name: "Go to its tab" })).toBeVisible();
  await expect(plain.getByRole("button", { name: "Terminal-only", exact: true })).toBeVisible();
  await page.locator(".character").filter({ hasText: "implementer-1" }).first().click({ position: { x: 5, y: 5 } });
  const pane = page.getByRole("dialog", { name: "implementer-1 details" }).getByRole("group", { name: /request$/ });
  await expect(pane.locator(".term-words")).toHaveText("Its session is in Terminal, the tab in funtown");
});

test("a_subagents_card_of_an_unknown_app_says_its_session_is_in_a_terminal_and_its_house_is_red_while_only_the_subagent_asks", async ({ page }) => {
  const lead = { ...asker({ ...inTerminal(null), subagents: [{ ...implementer, stage: "needs_you", needs: "permission", since: 1 }] }), stage: "working", needs: undefined, since: undefined };
  await openList(page, ledger([lead], [permission({ command: "ls" }, PERMISSION.severity)]));
  await expect(list(page).getByRole("group", { name: /request$/ }).locator(".term-words")).toHaveText("Its session is in a terminal (funtown)");
  await expect(list(page)).toHaveClass(/needs_you/);
});

test("a_card_of_a_background_lead_has_no_line", async ({ page }) => {
  await openList(page, ledger([asker({ kind: "background", shortId: "abcd1234", cwd: "/work/funtown" })], [LOW_CARD]));
  await expect(list(page).getByRole("group", { name: /request$/ })).toBeVisible();
  await expect(page.locator(".term-line")).toHaveCount(0);
});

test("the_button_posts_the_leads_id_and_is_disabled_while_the_request_is_out", async ({ page }) => {
  const { jumps } = await openList(page, ledger([asker(inTerminal({ app: "Terminal", tab: true }))], [LOW_CARD]), { status: 204, delayMs: 500 });
  const button = list(page).getByRole("button", { name: "Go to its tab" });
  await button.click();
  await expect(button).toBeDisabled();
  await expect(button).toBeEnabled();
  expect(jumps).toEqual([{ lead: "s1" }]);
});

test("an_answer_to_a_subagents_card_names_no_dialog_in_the_terminal", async ({ page }) => {
  // Catches words about a dialog that never showed there, on the card and in the note that takes its place.
  const lead = asker({ ...inTerminal({ app: "Terminal", tab: true }), subagents: [implementer] });
  const { send } = await open(page, ledger([lead], [permission({ command: "git push origin main" }, LOW_CARD.severity)]), "");
  const brief = list(page).getByRole("group", { name: /request$/ });
  await brief.getByRole("button", { name: /^Allow/ }).click();
  await expect(brief.getByRole("status")).toHaveText("Sent. The agent goes on.");
  send(ledger([lead], []));
  await expect(brief).toHaveCount(0);
  await expect(list(page).getByRole("status").filter({ hasText: "Sent." })).toHaveText("Sent. The agent goes on.");
});

test("a_subagents_card_posts_its_leads_id", async ({ page }) => {
  const lead = asker({ ...inTerminal({ app: "iTerm", tab: false }), subagents: [implementer] });
  const { jumps } = await openList(page, ledger([lead], [permission({ command: "ls" }, PERMISSION.severity)]));
  await list(page).getByRole("button", { name: "Open iTerm" }).click();
  await expect.poll(() => jumps).toEqual([{ lead: "s1" }]);
});

for (const refusal of [
  { name: "409", status: 409, body: "Funtown doesn't know how to open this session's terminal.", shown: "Funtown doesn't know how to open this session's terminal." },
  { name: "500_without_a_text", status: 500, body: "", shown: "Jump failed (500)." },
]) {
  test(`a_refused_jump_${refusal.name}_shows_its_reason_on_the_card`, async ({ page }) => {
    await openList(page, ledger([asker(inTerminal({ app: "Terminal", tab: true }))], [LOW_CARD]), refusal);
    const brief = list(page).getByRole("group", { name: /request$/ });
    await brief.getByRole("button", { name: "Go to its tab" }).click();
    await expect(brief.getByRole("alert")).toHaveText(refusal.shown);
    await expect(brief.getByRole("button", { name: "Go to its tab" })).toBeEnabled();
  });
}

test("a_jump_that_cannot_reach_the_server_says_so_on_the_card", async ({ page }) => {
  await openList(page, ledger([asker(inTerminal({ app: "Terminal", tab: true }))], [LOW_CARD]));
  await page.route("**/jump", (r) => r.abort("connectionrefused"));
  const brief = list(page).getByRole("group", { name: /request$/ });
  await brief.getByRole("button", { name: "Go to its tab" }).click();
  await expect(brief.getByRole("alert")).toHaveText("Couldn't reach Funtown.");
});

test("a_new_refusal_replaces_the_old_one_and_a_success_clears_it", async ({ page }) => {
  await openList(page, ledger([asker(inTerminal({ app: "Terminal", tab: true }))], [LOW_CARD]), { status: 409, body: "No tab." });
  const brief = list(page).getByRole("group", { name: /request$/ });
  await brief.getByRole("button", { name: "Go to its tab" }).click();
  await expect(brief.getByRole("alert")).toHaveText("No tab.");
  await page.route("**/jump", (r) => r.fulfill({ status: 204, body: "" }));
  await brief.getByRole("button", { name: "Go to its tab" }).click();
  await expect(brief.getByRole("alert")).toHaveCount(0);
});
