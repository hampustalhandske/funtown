import { expect, type Locator, type Page } from "@playwright/test";
import { E2E_URL } from "../fake-claude.ts";

/** `state` as the server sends it: every lead carries its own folder, which a stub that gives none has in its house's, and the Town has `stats`, empty (nothing read) unless the stub gives one. */
function served(state: unknown): unknown {
  const town = state as { houses?: { cwd: string; leads?: object[] }[] };
  if (!Array.isArray(town?.houses)) return state;
  return { stats: { prs: {}, usage: {} }, ...town, houses: town.houses.map((h) => ({ ...h, leads: h.leads?.map((l) => ({ cwd: h.cwd, ...l })) })) };
}

const sse = (t: unknown) => `retry: 50\nevent: state\ndata: ${JSON.stringify(served(t))}\n\n`;

/**
 * Serves `initial` as the page's Town stream (re-sent on each quick reconnect); `send` sets the state the next reconnect
 * gets, and brings the stream back after `lose`. `lose` makes every connection attempt fail, as a stopped server does.
 * Each lead without a `cwd` gets its house's, as the server always sends one.
 */
export async function stubStream(page: Page, initial: unknown) {
  let current = initial;
  let down = false;
  await page.route("**/stream", (r) =>
    down
      ? r.abort("connectionrefused")
      : r.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "cache-control": "no-cache" }, body: sse(current) }),
  );
  return {
    send: (t: unknown) => {
      current = t;
      down = false;
    },
    lose: () => void (down = true),
  };
}

/** A working terminal lead `s1` named lead-1 in the stream's shape, with `over` laid on top. */
export const lead = (over: Record<string, unknown>) => ({
  id: "s1", name: "lead-1", stage: "working", activity: null, step: null, tty: "ttys001", termProgram: "TestTerm",
  kind: "terminal", shortId: null, subagents: [], ...over,
});
/** A lead waiting for the user since `since`, its need "waiting" unless `over` says otherwise. */
export const waiting = (id: string, name: string, since: number, over: Record<string, unknown> = {}) =>
  lead({ id, name, stage: "needs_you", needs: "waiting", since, ...over });
/** A house of the project `project` in `/work/<project>`. */
export const house = (project: string, leads: unknown[]) => ({ project, cwd: `/work/${project}`, leads });
/** The GitHub link of PR `number` in the stubbed towns. */
export const prUrl = (number: number) => `https://example.test/pull/${number}`;
/** An open, green PR `number` in the stream's shape, with `over` laid on top. */
export const pr = (number: number, over: Record<string, unknown> = {}) => ({ number, title: `PR ${number}`, url: prUrl(number), draft: false, checks: "green", ...over });
/** A PR whose checks failed `minutesAgo` minutes ago, titled "Broken build". */
export const red = (number: number, minutesAgo = 12) => pr(number, { title: "Broken build", checks: "red", redAt: Date.now() - minutesAgo * 60_000 });
/** A house in `/work/<project>` with `parcels`, read just now unless `over` says otherwise (a house with no `parcelsAt` is under fog). */
export const withPrs = (project: string, leads: unknown[], parcels: unknown[], over: Record<string, unknown> = {}) => ({ ...house(project, leads), parcels, parcelsAt: Date.now(), ...over });
/**
 * A Town state with `houses` and `cards` and no Claude version problems, its session list always fresh: `listedAt` is
 * far ahead, so the page never judges the stubbed list old, however long a test runs or whatever its clock says.
 */
export const town = (houses: unknown[], cards: unknown[] = []) => ({ claude: { version: "2.1.345", problems: [] }, houses, cards, listedAt: Number.MAX_SAFE_INTEGER });
/** A card held for the lead `lead`'s question "Which way for <project>?" in `/work/<project>`. */
export const askCard = (lead: string, project: string) => ({
  id: `card-${lead}`, lead, agent: null, kind: "question", tool: "AskUserQuestion", cwd: `/work/${project}`, at: Date.now(),
  input: { questions: [{ question: `Which way for ${project}?`, header: "Way", multiSelect: false, options: [{ label: "Left", description: "" }, { label: "Right", description: "" }] }] },
  severity: { level: "low", reason: "", source: "kind" },
});
/** Gathers every console error, uncaught error and failed request of `page` from now on, in the list it gives. */
export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  return problems;
}
/** The button named `name` on the town's hidden list, which says what the picture shows. */
export const item = (page: Page, name: RegExp) => page.getByRole("list", { name: "Town" }).getByRole("button", { name });
/** The panel of the character named `name`. */
export const panel = (page: Page, name: string) => page.getByRole("dialog", { name: `${name} details` });
/** The note in the page's corner that says `words`. */
export const note = (page: Page, words: string) => page.getByRole("status").getByRole("group").filter({ hasText: words });
/** The background lead `fresh`, with the short id a stubbed start's 201 gives. */
export const fresh = (over: Record<string, unknown> = {}) => lead({ id: "s2", name: "fresh", kind: "background", shortId: "abcd1234", tty: null, ...over });
/** Waits until the town shows and its camera has settled on the scene, which the arrow keys read. */
export async function settledTown(page: Page) {
  await expect(page.locator("ul.town-list button").first()).toBeAttached();
  await expect(page.locator("canvas")).toHaveCount(1);
  await page.waitForTimeout(1200);
}
/** Passes when no pane is open. */
export const noDialog = (page: Page) => expect(page.getByRole("dialog")).toHaveCount(0);
/** Dispatches a keydown at the page the way a browser would, for what Playwright's keyboard can't give (another layout, a composition, a dead key). */
export const keydown = (page: Page, init: { key: string; code: string; isComposing?: boolean }) =>
  page.evaluate((i) => void document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...i })), init);

let clock = Date.now();
/** Posts one hook event for `sid` in `cwd` to the e2e server, with a `funtown.at` later than the last one. */
export async function hook(sid: string, cwd: string, name: string, extra: Record<string, unknown> = {}) {
  const at = (clock = Math.max(clock + 1, Date.now()));
  const res = await fetch(`${E2E_URL}/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ hook_event_name: name, session_id: sid, cwd, funtown: { tty: null, term_program: null, at }, ...extra }),
  });
  expect(res.status).toBe(204);
}

/** The stream state with a working background session `sid` named beta in `cwd` (a folder named `project`), and `cards` waiting. */
export const betaState = (project: string, cwd: string, sid: string, cards: unknown[]) => ({
  claude: { version: "2.1.345", problems: [] },
  cards,
  houses: [
    { project, cwd, leads: [{ id: sid, name: "beta", stage: "working", activity: null, step: null, tty: null, termProgram: null, kind: "background", shortId: sid.slice(0, 8), subagents: [] }] },
  ],
});

/** A question card of `sid`'s, tall enough to fill a column on its own. */
export const questionCard = (sid: string, cwd: string) => ({
  id: "c2", lead: sid, agent: null, kind: "question", tool: "AskUserQuestion", cwd, at: 1,
  input: {
    questions: ["Which database?", "Which cache?", "Which queue?"].map((question) => ({
      question, header: "medium: storage", multiSelect: false,
      options: ["Postgres", "SQLite", "Redis"].map((label) => ({ label, description: `${label} is where this goes, and it decides how the data is kept.` })),
    })),
  },
  severity: { level: "medium", reason: "the agent's word: medium: storage", source: "agent" },
  questions: [0, 1, 2].map(() => ({ level: "medium", pick: 0 })),
});

/** Runs a page-authenticated POST (the page's token and Origin) against the e2e server. */
async function pagePost(path: string, body: unknown) {
  const html = await (await fetch(`${E2E_URL}/work.html`)).text();
  const token = html.match(/<meta name="funtown-token" content="([^"]+)"/)![1];
  const res = await fetch(`${E2E_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: E2E_URL, "x-funtown-token": token },
    body: JSON.stringify(body),
  });
  expect(res.ok).toBe(true);
}

/** Adds `cwd` as a project, so the e2e server sees the sessions that run in it. */
export const addProjectFolder = (cwd: string) => pagePost("/projects", { cwd });
/** Takes `cwd` off the project list again. */
export const removeProjectFolder = (cwd: string) => pagePost("/projects/remove", { cwd });

/** Presses "Show terminal" in a background lead's panel, which reveals its live terminal (and connects it, if the panel was open under 300 ms). */
export const showTerminal = (panel: Locator) => panel.getByRole("button", { name: /show terminal/i }).click();

/**
 * The text a viewer can see on the page: text nodes that are not transparent, hidden or clipped to a box of 2 px or less (a small box that does not clip hides nothing).
 * The stats panel's numbers (text in it with no letters) are left out, so a word there is still seen; an age chip such as "52 min" is a word here, which the stats spec handles.
 */
export function visibleWords(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent?.trim();
      if (!text || (n.parentElement?.closest(".stats") && !/\p{L}/u.test(text))) continue;
      const own = getComputedStyle(n.parentElement!);
      let hidden = own.fontSize === "0px" || /^rgba\(.*, 0\)$/.test(own.color) || own.visibility === "hidden";
      for (let el = n.parentElement; el && !hidden; el = el.parentElement) {
        const r = el.getBoundingClientRect();
        const css = getComputedStyle(el);
        hidden = (css.overflow !== "visible" && (r.width <= 2 || r.height <= 2)) || css.display === "none" || css.opacity === "0";
      }
      if (!hidden && !["SCRIPT", "STYLE", "NOSCRIPT"].includes(n.parentElement!.tagName)) seen.push(text);
    }
    return seen;
  });
}

/** The font a terminal draws in, as the page computes it. */
export const fontOf = (root: Locator) =>
  root.locator(".xterm-rows").evaluate((rows) => {
    const style = getComputedStyle(rows);
    return { family: style.fontFamily, size: style.fontSize };
  });

/** Whether the wheel scrolls back: after it turns up over a terminal full of `line-<n>` lines, an earlier line shows. */
export async function scrollsBack(page: Page, root: Locator) {
  const first = async () => {
    const numbers = [...(await root.locator(".xterm-rows").innerText()).matchAll(/line-(\d+)/g)].map((m) => Number(m[1]));
    return Math.min(...numbers);
  };
  const before = await first();
  await root.hover();
  await page.mouse.wheel(0, -2000);
  await page.waitForTimeout(300);
  return (await first()) < before;
}

/**
 * The columns and rows the session's client last printed as `size:<cols>x<rows>` (the fake prints it at start and on every
 * resize). The screen's rows are read as one line, as a narrow terminal wraps the first one inside the size.
 */
export async function sizeShown(screen: Locator) {
  const all = [...(await screen.innerText()).replaceAll("\n", "").matchAll(/size:(\d+)x(\d+)/g)];
  const last = all[all.length - 1];
  return last ? { cols: Number(last[1]), rows: Number(last[2]), count: all.length } : null;
}

/** Passes when the shown terminal in the sheet keeps its row count for a second, ends inside the window and draws its last column and row inside its box's padding. */
export async function keepsItsRows(page: Page) {
  const rows = page.locator(".sheet .xterm-rows > div");
  const before = await rows.count();
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(1_000);
  expect(await rows.count()).toBe(before);
  const box = (await page.locator(".sheet .screen > .terminal").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  const drawn = (await page.locator(".sheet .xterm-screen").boundingBox())!;
  expect(drawn.x + drawn.width).toBeLessThanOrEqual(box.x + box.width - 8);
  expect(drawn.y + drawn.height).toBeLessThanOrEqual(box.y + box.height - 8);
}

/** An init script that counts what the page asks of Web Audio (`window.__starts`, one per note) and of the Notification API (`window.__notes`, permission granted). */
export const alertStubs = `
  window.__starts = 0; window.__notes = [];
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  class AudioContext {
    constructor() { this.currentTime = 0; this.destination = {}; this.state = "running"; }
    resume() { return Promise.resolve(); }
    createGain() { return { gain: param(), connect: (x) => x, disconnect() {} }; }
    createOscillator() { return { frequency: param(), detune: param(), type: "sine", connect: (x) => x, disconnect() {}, start() { window.__starts++; }, stop() {}, addEventListener() {} }; }
  }
  window.AudioContext = AudioContext; window.webkitAudioContext = AudioContext;
  class Notification {
    constructor(title, opts = {}) { this.title = title; this.body = opts.body; window.__notes.push(this); }
    close() {}
    static requestPermission() { return Promise.resolve("granted"); }
  }
  Notification.permission = "granted";
  window.Notification = Notification;
`;
