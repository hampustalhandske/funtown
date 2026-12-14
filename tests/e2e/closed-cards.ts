import { expect, type Locator, type Page } from "@playwright/test";
import { stubStream } from "./stream.ts";
import { asker, asks, cardIn, inTerminal, ledger, LOW, MIN, NOW, permission, SIZE } from "./briefs.ts";

// What the specs of a closed card share: a pane on a stubbed stream with the clock paused, and the State a card
// closed by something else leaves behind.

export const LOW_CARD = asks([LOW], ["low"], [0]);
/** The closed foot's box, a status (an open card's key line is a status too, so it is picked by its class). */
export const box = (brief: Locator) => brief.locator('[role="status"].closed-box');
/** What the foot says under its box. */
export const next = (brief: Locator) => brief.locator(".closed-next");
export const PERMISSION = { ...permission({ command: "git push origin main" }, { level: "high", reason: "pushes to main", source: "rule" }), agent: null };

export type Closed = { card: string; by: string; answers?: Record<string, string>; at: number };
export const TERMINAL = inTerminal({ app: "Terminal", tab: true });
/** The lead the cards belong to, working on once its card is gone; `over` makes it another kind. */
export const lead = (over: Record<string, unknown> = {}) => asker({ ...TERMINAL, stage: "working", needs: undefined, ...over });
/** The ledger after the asker stopped waiting: no card is held, and `closed` says why the card left (when it does). */
export const after = (leads: unknown[] = [lead()], closed?: Closed[]) => ({ ...ledger(leads, []), ...(closed ? { closed } : {}) });
/** One entry, closed `at` ms after the card (which has waited since NOW - 4 MIN). */
export const entry = (by: string, answers?: Record<string, string>, card = "q1"): Closed => ({ card, by, ...(answers ? { answers } : {}), at: NOW - MIN });
/** A low card with one question, the first option picked, that opened `ago` ms before NOW under the id `id`. */
export const sized = (id: string, ago: number) => asks([SIZE], ["low"], [0], { id, at: NOW - ago });
/** The ledger while the lead still waits on the open `cards`, with `closed` listing what something else closed. */
export const waitingOn = (cards: unknown[], closed?: ReturnType<typeof entry>[]) => ({ ...ledger([asker(TERMINAL)], cards), ...(closed ? { closed } : {}) });
/** A background lead (no `terminal`) waiting on the card, and what it is once the card is gone. */
export const BACKGROUND = { kind: "background", shortId: "abcd1234", terminal: undefined };

/**
 * Opens the town's work page on a stubbed stream with the clock paused, the pane of `name` open when `name` is given;
 * records each POST /answer and /word body and replies to /answer with `status` (or what it resolves to; 0 drops the
 * connection with no reply).
 */
export async function open(page: Page, initial: unknown, name = "csv-export", status: number | Promise<number> = 204) {
  const answers: unknown[] = [];
  const words: unknown[] = [];
  const stream = await stubStream(page, initial);
  await page.route("**/answer", async (r) => {
    answers.push(r.request().postDataJSON());
    const code = await status;
    return code === 0 ? r.abort("connectionreset") : r.fulfill({ status: code, contentType: "text/plain", body: "" });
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
export const dialog = (page: Page, name = "csv-export") => page.getByRole("dialog", { name: `${name} details` });
