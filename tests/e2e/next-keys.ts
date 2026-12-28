import { expect, type Page, type Route } from "@playwright/test";
import { settle } from "./briefs.ts";
import { settledTown, stubStream, town } from "./stream.ts";

// What the specs of the What next pane's keys share: a house on a stubbed State whose step is ready, and its pane. The page's
// clock is paused once the pane is open, so the 1 s arm, the 1.5 s undo window and the key line's 4 s pass only on `clock.runFor`.

const BUILD = { label: "Build one ticket", prompt: "Build {spec} ticket {ticket}", phases: ["Build"] };
const LEAD = { label: "Plan it", prompt: "Plan {topic}", where: "house" };
const PLAIN = { label: "Plain step", prompt: "Do the plain thing" };
const FILE = "/r/recipes.json";

/** House "alpha" whose phase file, a minute old, names "Build one ticket" with both blanks filled; `over` is laid on the step, `more` on the house. */
export const ready = (over: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({
  phase: { phase: "build", at: Date.now() - 60_000 },
  next: { recipe: "Build one ticket", blanks: { spec: "keys", ticket: "06" }, at: Date.now() - 60_000, ...over },
  recommended: {},
  ...more,
});
/** The same with the blank `ticket` left to the user. */
export const left = (more: Record<string, unknown> = {}) => ready({ blanks: { spec: "keys" } }, more);
const alpha = (over: Record<string, unknown>) => ({ project: "alpha", cwd: "/work/alpha", leads: [], ...over });

/** The work view with `over` as house alpha and the recipes `list` (null: they can't be read), its starts held unanswered. */
export async function open(page: Page, over: Record<string, unknown>, list: object[] | null = [PLAIN, BUILD, LEAD], extra: unknown[] = []) {
  const bodies: Record<string, unknown>[] = [];
  const held: Route[] = [];
  const recipes: Route[] = [];
  let hold = false;
  const answer = (r: Route) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(list ? { recipes: list, file: FILE } : { recipes: [], problem: "It isn't JSON.", file: FILE }) });
  const stream = await stubStream(page, town([alpha(over), ...extra]));
  await page.route("**/recipes", (r) => (hold ? void recipes.push(r) : answer(r)));
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route(/\/(runs|sessions)$/, (r) => {
    bodies.push(r.request().postDataJSON());
    held.push(r);
  });
  await page.clock.install();
  return {
    bodies,
    held,
    send: (o: Record<string, unknown>) => stream.send(town([alpha(o), ...extra])),
    holdRecipes: () => void (hold = true),
    giveRecipes: () => Promise.all(recipes.splice(0).map(answer)),
  };
}
export const pause = async (page: Page) => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
export const pane = (page: Page) => page.getByRole("dialog", { name: "What next" });
export const nextButton = (page: Page) => page.locator('section[aria-label="alpha"]').getByRole("button", { name: "Next step..." });
/** Opens the pane on the work view and stops the clock before its row's second has passed. */
export async function openPane(page: Page, over: Record<string, unknown>, list?: object[] | null, extra?: unknown[]) {
  const all = await open(page, over, list, extra);
  await page.goto("/work.html");
  await expect(nextButton(page)).toBeVisible();
  await pause(page);
  await nextButton(page).click();
  await expect(pane(page)).toContainText(`From ${FILE}`);
  return all;
}
/** The same pane on the town page, opened by N for alpha, marked; the clock is stopped as `openPane` stops it. */
export async function openTownPane(page: Page, over: Record<string, unknown>, list?: object[] | null) {
  const all = await open(page, over, list);
  await page.goto("/");
  await settledTown(page);
  await pause(page);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("n");
  await expect(pane(page)).toContainText(`From ${FILE}`);
  return all;
}

/** A plan of a spec per `states` ("" for none), named "Spec 1" and on unless `names` says, written `ago` ms ago. */
export const plan = (states: string[], { ago = 60_000, name = "stretch", names = [] as string[] } = {}) => ({
  name,
  specs: states.map((state, i) => ({ name: names[i] ?? `Spec ${i + 1}`, ...(state && { state }) })),
  at: Date.now() - ago,
});
export const planButton = (page: Page) => pane(page).getByRole("button", { name: "P plan" });
export const planList = (page: Page) => pane(page).getByRole("list", { name: "The plan's specs" });
export const row = (page: Page, label: string) => pane(page).getByRole("listitem").filter({ has: page.getByRole("button", { name: label }) });
export const step = (page: Page) => row(page, "Build one ticket");
export const field = (page: Page, name: string) => pane(page).getByRole("textbox", { name, exact: true });
export const prompt = (page: Page) => pane(page).getByRole("textbox", { name: "Prompt" });
export const start = (page: Page) => pane(page).locator(".start");
export const line = (page: Page) => pane(page).locator(".keyline");
export const sending = (page: Page) => pane(page).locator(".sending");
/** What Enter does once the row has shown for its second: the undo window opens. */
export async function enter(page: Page) {
  await page.clock.runFor(1000);
  await page.keyboard.press("Enter");
  await expect(sending(page)).toHaveText("Starting Build one ticket... Esc to undo");
}
/** Passes when nothing starts, not even after the undo window. */
export async function startsNothing(page: Page, bodies: unknown[]) {
  await page.clock.runFor(1500);
  await settle(page);
  expect(bodies).toEqual([]);
}
export const NAMED = { cwd: "/work/alpha", prompt: "Build keys ticket 06", where: "run", recipe: "Build one ticket", step: { row: "recommended", sent: "named", blanks: { spec: "keys", ticket: "06" } } };
