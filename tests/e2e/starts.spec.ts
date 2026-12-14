import { randomUUID } from "node:crypto";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { E2E_FAKE_DIR, FakeClaude, listed, listedBg } from "../fake-claude.ts";
import { addProjectFolder, house, lead, red, removeProjectFolder, showTerminal, stubStream, town, withPrs } from "./stream.ts";

// The starts the page makes, from the click to the open panel or the note in the corner. What wins in which order is
// `tests/starts.test.ts`'s; here are the real clicks, focus and keys.
const fake = FakeClaude.at(E2E_FAKE_DIR);

/** The corner's note that says `words`. */
const note = (page: Page, words: string) => page.getByRole("status").getByRole("group").filter({ hasText: words });
const terminalOf = (page: Page, name: string) => page.getByRole("dialog", { name: `${name} details` }).locator(".terminal textarea");

test.describe("with the fake claude", () => {
  let cwd = "";
  let project = "";

  test.beforeEach(async () => {
    cwd = realpathSync(mkdtempSync(join(tmpdir(), "funtown-e2e-starts-")));
    project = basename(cwd);
    fake.reset();
    await addProjectFolder(cwd);
  });
  test.afterEach(() => removeProjectFolder(cwd));

  const card = (page: Page) => page.locator(`section[aria-label="${project}"]`);
  /** Clicks New session on the project's house; gives the short id its 201 carries. */
  async function newSession(page: Page): Promise<string> {
    const reply = page.waitForResponse("**/sessions");
    await card(page).getByRole("button", { name: "New session" }).click();
    return ((await (await reply).json()) as { id: string }).id;
  }

  test("new_session_opens_its_lead_with_the_terminal_shown_and_my_next_key_in_it", async ({ page }) => {
    // Catches a panel that opens with its terminal hidden, or shown without the keyboard.
    fake.list([listed("t1", cwd, { name: "alpha" })]);
    await page.goto("/work.html");
    const id = await newSession(page);
    // the next poll can take longer than the default 5 s on a busy Mac
    await expect(terminalOf(page, `fresh-${id}`)).toBeFocused({ timeout: 10_000 });
    await page.keyboard.type("hello");
    await expect.poll(() => fake.attachInput(id)).toBe("hello");
    await expect(page.getByRole("textbox", { name: /reply/i })).toHaveCount(0);
    await expect(page.getByRole("dialog").getByRole("button", { name: "Hide terminal" })).toBeVisible();
    await expect(note(page, project)).toHaveCount(0);
    expect(fake.started().map((s) => s.cwd)).toEqual([cwd]);
  });

  test("a_lead_listed_while_i_type_in_another_terminal_waits_in_a_note_and_its_open_gives_it_the_keyboard", async ({ page }) => {
    // Catches half a sentence landing in the new session, and an Open that shows no terminal.
    // An id of its own: the fake keeps what each id's terminal was typed for the whole run.
    const typist = randomUUID();
    const beta = listedBg(typist, cwd, { name: "beta" });
    fake.unlistedBg().list([beta]);
    await page.goto("/work.html");
    const id = await newSession(page);
    await page.locator(".character").filter({ hasText: "beta" }).first().click({ position: { x: 5, y: 5 } });
    await showTerminal(page.getByRole("dialog"));
    await expect(page.getByRole("dialog").locator(".xterm-rows")).toContainText("attached");
    await page.keyboard.type("one ");
    fake.list([beta, listedBg(`${id}-0000-4000-8000-000000000000`, cwd, { name: "gamma" })]);
    const ready = note(page, `The new lead in ${project} is ready`);
    await expect(ready).toBeVisible({ timeout: 10_000 });
    await expect(terminalOf(page, "beta")).toBeFocused();
    await page.keyboard.type("two");
    await expect.poll(() => fake.attachInput(typist.slice(0, 8))).toBe("one two");

    await ready.getByRole("button", { name: "Open" }).click();
    await expect(terminalOf(page, "gamma")).toBeFocused();
    await page.keyboard.type("three");
    await expect.poll(() => fake.attachInput(id)).toBe("three");
    expect(fake.attachInput(typist.slice(0, 8))).toBe("one two");
    await expect(ready).toHaveCount(0);
  });

  test("a_failed_new_session_says_why_on_its_house_and_leaves_no_note", async ({ page }) => {
    fake.list([listed("t1", cwd, { name: "alpha" })]).failBg(true, "no login\n");
    await page.goto("/work.html");
    await card(page).getByRole("button", { name: "New session" }).click();
    await expect(card(page).getByRole("alert")).toContainText("no login");
    await expect(page.getByRole("status").getByRole("group")).toHaveCount(0);
    await expect(page.locator(":focus")).toHaveCount(0);
  });
});

test.describe("with the stream stubbed", () => {
  /** Alpha with `leads`, and beta burning, so that Space opens its pull request. */
  const towned = (leads: unknown[] = []) => town([house("alpha", leads), withPrs("beta", [], [red(13)])]);
  const fresh = lead({ id: "s2", name: "fresh", kind: "background", shortId: "abcd1234", tty: null });

  /** The work view with the house alpha, whose New session answers 201 at once. */
  async function open(page: Page) {
    await page.route("**/sessions", (r) => r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ id: "abcd1234" }) }));
    const stream = await stubStream(page, towned());
    await page.goto("/work.html");
    await expect(page.locator("section.house").first()).toBeVisible();
    return stream;
  }
  const start = (page: Page) => page.locator('section[aria-label="alpha"]').getByRole("button", { name: "New session" }).click();

  const ELSEWHERE: [string, (page: Page) => Promise<void>, (page: Page) => Promise<void>][] = [
    ["a_pull_requests_pane", (page) => page.keyboard.press("Space"), (page) => expect(page.getByRole("dialog")).toHaveAccessibleName("Pull request 13")],
    ["the_key_sheet", (page) => page.keyboard.press("?"), (page) => expect(page.getByRole("dialog")).toHaveAccessibleName("Key sheet")],
    [
      "a_text_box",
      (page) => page.getByRole("textbox", { name: "Project folder" }).pressSequentially("/one"),
      async (page) => {
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page.keyboard.type("/two");
        await expect(page.getByRole("textbox", { name: "Project folder" })).toHaveValue("/one/two");
      },
    ],
  ];
  for (const [what, go, stays] of ELSEWHERE) {
    test(`${what}_i_turned_to_stays_and_the_listed_lead_gets_a_note`, async ({ page }) => {
      const stream = await open(page);
      await start(page);
      await expect(note(page, "Starting a lead in alpha...")).toBeVisible();
      await go(page);
      stream.send(towned([fresh]));
      await expect(note(page, "The new lead in alpha is ready")).toBeVisible();
      await stays(page);
    });
  }

  test("a_lead_never_listed_says_so_after_30_s_until_its_note_is_closed", async ({ page }) => {
    // Also: the note takes no focus, Esc leaves it and Space passes it by.
    await page.clock.install();
    await open(page);
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await start(page);
    await expect(note(page, "Starting a lead in alpha...")).toBeVisible();
    await page.clock.runFor(29_000);
    await expect(note(page, "Starting a lead in alpha...")).toBeVisible();
    await page.clock.runFor(2000);
    const missing = note(page, "The new lead in alpha didn't appear.");
    await expect(missing).toBeVisible();
    await page.clock.runFor(60_000);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Space");
    await expect(page.getByRole("dialog")).toHaveAccessibleName("Pull request 13");
    await expect(page.locator(":focus")).toHaveCount(0);
    await expect(missing).toBeVisible();
    await missing.getByRole("button", { name: "Close note" }).click();
    await expect(missing).toHaveCount(0);
  });
});
