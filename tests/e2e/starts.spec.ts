import { randomUUID } from "node:crypto";
import { mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { expect, test, type Page, type Route, type WebSocketRoute } from "@playwright/test";
import { E2E_FAKE_DIR, FakeClaude, listed, listedBg } from "../fake-claude.ts";
import { pasted } from "../../web/src/typed.ts";
import { addProjectFolder, fresh, house, lead, noDialog, note, panel, red, removeProjectFolder, settledTown, showTerminal, stubStream, town, withPrs } from "./stream.ts";

// The starts the page makes, from the click to the open panel or the note in the corner. What wins in which order is
// `tests/starts.test.ts`'s; here are the real clicks, focus and keys.
const fake = FakeClaude.at(E2E_FAKE_DIR);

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
    // Its client reads keys, as Claude does, which is what the kept keys wait for.
    fake.list([listed("t1", cwd, { name: "alpha" })]).modesAttach();
    await page.goto("/work.html");
    const id = await newSession(page);
    // the next poll can take longer than the default 5 s on a busy Mac
    await expect(terminalOf(page, `fresh-${id}`)).toBeFocused({ timeout: 10_000 });
    await page.keyboard.type("hello");
    // Typed before the client reads keys, it goes in as a paste.
    await expect.poll(() => fake.attachInput(id).replaceAll("\x1b[200~", "").replaceAll("\x1b[201~", "")).toBe("hello");
    await expect(page.getByRole("textbox", { name: /reply/i })).toHaveCount(0);
    await expect(page.getByRole("dialog").getByRole("button", { name: "Hide terminal" })).toBeVisible();
    await expect(note(page, project)).toHaveCount(0);
    expect(fake.started().map((s) => s.cwd)).toEqual([cwd]);
  });

  test("a_task_typed_at_once_after_n_0_enter_reaches_the_new_lead_once_whole_and_in_order", async ({ page }) => {
    // Catches a lead started on the tail of its task, and a key lost or doubled between the page, the focus, the socket and the client's first line.
    test.setTimeout(45_000);
    fake.list([]).modesAttach();
    let id = "";
    await page.route("**/sessions", async (r) => {
      await new Promise((done) => setTimeout(done, 1500));
      const reply = await r.fetch();
      id = ((await reply.json()) as { id: string }).id;
      await r.fulfill({ response: reply });
    });
    await page.goto("/");
    await settledTown(page);
    await page.keyboard.press("ArrowLeft");
    for (const key of ["n", "0", "Enter"]) await page.keyboard.press(key);
    let typed = "Look at 1 file? Then reply.";
    await page.keyboard.type(typed);
    await page.keyboard.press("Enter");
    typed += "\r";
    const inTerminal = () => page.evaluate(() => document.activeElement?.closest(".terminal") != null);
    // On across the 201, the listing and the focus, then past the client's start.
    for (let n = 0, after = 0; after < 12 && n < 400; n++) {
      const word = `${n} `;
      await page.keyboard.type(word, { delay: 20 });
      typed += word;
      if (await inTerminal()) after++;
    }
    expect(await inTerminal()).toBe(true);
    const plain = () => fake.attachInput(id).replaceAll("\x1b[200~", "").replaceAll("\x1b[201~", "");
    await expect.poll(plain).toBe(typed);
    expect(fake.attachInput(id).startsWith(`${pasted("Look at 1 file? Then reply.")}\r`)).toBe(true);
    expect(fake.started()).toHaveLength(1);
    expect(page.url()).not.toContain("work.html");
  });

  test("a_lead_listed_while_i_type_in_another_terminal_waits_in_a_note_and_its_open_gives_it_the_keyboard", async ({ page }) => {
    // Catches half a sentence landing in the new session, and an Open that shows no terminal.
    // An id of its own: the fake keeps what each id's terminal was typed for the whole run.
    const typist = randomUUID();
    const beta = listedBg(typist, cwd, { name: "beta" });
    fake.unlistedBg().list([beta]);
    await page.goto("/work.html");
    const id = await newSession(page);
    await card(page).locator(".character").filter({ hasText: "beta" }).click({ position: { x: 5, y: 5 } });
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

  for (const where of ["work_view", "town"] as const) {
    test(`a_note_on_the_${where}_leaves_hide_terminal_and_close_session_free_while_a_terminal_is_shown`, async ({ page }) => {
      // Catches a note whose Open lies on Close session.
      await page.setViewportSize({ width: 1280, height: 800 });
      fake.unlistedBg().list([listedBg(randomUUID(), cwd, { name: "beta" })]);
      await page.goto(where === "town" ? "/" : "/work.html");
      if (where === "town") {
        // This project's beta: the test before had one too, which shows until the next poll.
        const beta = page.getByRole("button", { name: `beta, ${project}, ` });
        await expect(beta).toBeAttached({ timeout: 10_000 });
        await settledTown(page);
        await page.keyboard.press("ArrowLeft");
        for (const key of ["n", "0", "Enter"]) await page.keyboard.press(key);
        await expect(note(page, `Starting a lead in ${project}...`)).toBeVisible();
        await beta.click();
      } else {
        await newSession(page);
        await card(page).locator(".character").filter({ hasText: "beta" }).click({ position: { x: 5, y: 5 } });
      }
      await showTerminal(panel(page, "beta"));
      await expect(note(page, `Starting a lead in ${project}...`)).toBeVisible();
      const corner = (await page.locator(".corner").boundingBox())!;
      for (const name of ["Hide terminal", "Close session"]) {
        expect(corner.y + corner.height).toBeLessThanOrEqual((await page.getByRole("button", { name }).boundingBox())!.y);
      }
    });
  }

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
  /** Alpha with the resting lead rester and `leads`, and beta burning, so that Space opens its pull request. */
  const towned = (leads: unknown[] = []) => town([house("alpha", [lead({ id: "r1", name: "rester", stage: "done" }), ...leads]), withPrs("beta", [], [red(13)])]);
  const created = (id: string) => ({ status: 201, contentType: "application/json", body: JSON.stringify({ id }) });

  /** The work view with the house alpha, whose New session answers 201 at once. */
  async function open(page: Page) {
    await page.route("**/sessions", (r) => r.fulfill(created("abcd1234")));
    await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
    const stream = await stubStream(page, towned());
    await page.goto("/work.html");
    await expect(page.locator("section.house").first()).toBeVisible();
    return stream;
  }
  const start = (page: Page) => page.locator('section[aria-label="alpha"]').getByRole("button", { name: "New session" }).click();

  const ELSEWHERE: [string, (page: Page) => Promise<void>, (page: Page) => Promise<void>][] = [
    ["a_pull_requests_pane", (page) => page.keyboard.press("Space"), (page) => expect(page.getByRole("dialog")).toHaveAccessibleName("Pull request 13")],
    ["a_characters_panel", (page) => page.locator(".character").filter({ hasText: "rester" }).first().click({ position: { x: 5, y: 5 } }), (page) => expect(page.getByRole("dialog")).toHaveAccessibleName("rester details")],
    ["the_morning_view", (page) => page.getByRole("button", { name: "Morning" }).click(), (page) => expect(page.getByRole("dialog")).toHaveAccessibleName("Morning")],
    [
      "the_switch_box",
      async (page) => {
        await page.getByRole("button", { name: "I had to switch" }).click();
        await page.keyboard.press("Escape"); // out of its text box, so that only the open box counts
      },
      (page) => expect(page.getByRole("textbox", { name: "Why?" })).toBeVisible(),
    ],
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
    test(`${what}_i_turned_to_stays_until_the_listed_leads_note_opens_it`, async ({ page }) => {
      // Catches a pane that doesn't count as moved on, and one that lies over the session Open opens.
      const stream = await open(page);
      await start(page);
      await expect(note(page, "Starting a lead in alpha...")).toBeVisible();
      await page.keyboard.press("Escape"); // ends the keeping, so that the next keys are the page's
      await go(page);
      stream.send(towned([fresh()]));
      await expect(note(page, "The new lead in alpha is ready")).toBeVisible();
      await stays(page);
      await note(page, "The new lead in alpha is ready").getByRole("button", { name: "Open" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await expect(panel(page, "fresh")).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Why?" })).toHaveCount(0);
    });
  }

  test("on_the_town_morning_the_key_sheet_and_settings_with_its_box_stay_until_the_notes_open", async ({ page }) => {
    const ids = ["aaaa1111", "bbbb2222", "cccc3333"];
    let answered = 0;
    await page.route("**/sessions", (r) => r.fulfill(created(ids[answered++])));
    await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
    const stream = await stubStream(page, towned());
    await page.goto("/");
    await settledTown(page);
    await page.keyboard.press("ArrowLeft");
    const plate = page.locator(".plate");
    await expect(plate).toBeVisible();
    const project = await plate.innerText();
    const morning = () => page.getByRole("button", { name: "Morning", exact: true }).click();
    // Morning is a pane as any: N waits for it and Esc closes it.
    await morning();
    await expect(page.getByRole("dialog")).toHaveAccessibleName("Morning");
    await page.keyboard.press("n");
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await noDialog(page);
    const settings = async () => {
      await page.getByRole("button", { name: "Settings" }).click();
      await page.getByRole("button", { name: "I had to switch" }).click();
      await page.keyboard.press("Escape");
    };
    const leads: unknown[] = [];
    for (const [i, [name, go]] of ([["Morning", morning], ["Key sheet", () => page.getByRole("button", { name: "Key sheet" }).click()], ["Settings", settings]] as const).entries()) {
      for (const key of ["n", "0", "Enter"]) await page.keyboard.press(key);
      await expect(note(page, `Starting a lead in ${project}...`)).toBeVisible();
      await go();
      leads.push(fresh({ id: `new${i}`, name: `fresh-${i}`, shortId: ids[i] }));
      stream.send(towned(leads));
      const ready = note(page, `The new lead in ${project} is ready`);
      await expect(ready).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await expect(page.getByRole("dialog")).toHaveAccessibleName(name);
      await expect(page.locator(":focus")).toHaveCount(0);
      await ready.getByRole("button", { name: "Open" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await panel(page, `fresh-${i}`).getByRole("button", { name: "Close", exact: true }).click();
      await noDialog(page);
    }
  });

  /** The town with a house marked and every start held back in the list it gives, with its stream. */
  async function heldTown(page: Page) {
    const held: Route[] = [];
    await page.route("**/sessions", (r) => void held.push(r));
    await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
    const stream = await stubStream(page, towned());
    await page.goto("/");
    await settledTown(page);
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator(".plate")).toBeVisible();
    return { held, stream };
  }
  /** N, 0, Enter on the marked house. */
  const startByKeys = async (page: Page) => {
    for (const key of ["n", "0", "Enter"]) await page.keyboard.press(key);
  };

  /** Answers the page's terminals itself: gives what was typed into each so far, by its lead's id, with when each frame came, and `ready`, which turns bracketed paste on in the newest as Claude does once it reads keys. */
  async function terminals(page: Page) {
    const sent: { lead: string; frames: string[]; at: number[] }[] = [];
    let newest: WebSocketRoute | undefined;
    await page.routeWebSocket(/\/term/, (ws) => {
      const to = { lead: new URL(ws.url()).searchParams.get("lead")!, frames: [] as string[], at: [] as number[] };
      sent.push(to);
      newest = ws;
      ws.onMessage((m) => {
        const frame = JSON.parse(String(m)) as { t: string; d?: string };
        if (frame.t !== "in") return;
        to.frames.push(frame.d!);
        to.at.push(Date.now());
      });
    });
    return { sent, ready: () => newest!.send(JSON.stringify({ t: "out", d: "\x1b[?2004h" })) };
  }
  /** Pastes `text` on the page as Cmd+V does, without the Mac's clipboard. */
  const paste = (page: Page, text: string) =>
    page.evaluate((t) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", t);
      (document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    }, text);
  const KEEPING = "... What you type goes to it.";

  test("what_i_type_while_a_lead_starts_acts_on_nothing_and_goes_to_its_terminal_once_it_reads_keys", async ({ page }) => {
    // Catches an early L that flips the page, an early Space that opens another pane, an Enter that presses Start again, a key sent before Claude reads it, and text run into the message before it.
    const { sent, ready } = await terminals(page);
    const { held, stream } = await heldTown(page);
    const address = page.url();
    const plate = page.locator(".plate");
    const first = await plate.innerText();
    await startByKeys(page);
    await expect(page.getByRole("dialog").getByText(`Starting${KEEPING}`)).toBeVisible();
    await page.keyboard.type("look 1?");
    await page.keyboard.press("Backspace");
    // Playwright leaves the character off a key pressed with Option held.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "@", text: "@", modifiers: 1 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "@", modifiers: 1 });
    await page.keyboard.press("Shift+Enter");
    await paste(page, "one\ntwo");
    await held[0].fulfill(created("abcd1234"));
    await expect(note(page, `Starting a lead in ${first}${KEEPING}`)).toBeVisible();
    await noDialog(page);
    await page.keyboard.type(" L");
    await page.keyboard.press("Enter");
    // The arrows still move the mark.
    for (const way of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"]) if ((await plate.innerText()) === first) await page.keyboard.press(way);
    await expect(plate).not.toHaveText(first);
    expect(page.url()).toBe(address);
    expect(held).toHaveLength(1);
    // Where the keyboard is when the sheet first shows, before any other event can come.
    await page.evaluate(() => {
      const seen = new MutationObserver(() => {
        if (!document.querySelector(".panel.sheet")) return;
        seen.disconnect();
        (window as unknown as { atShow: boolean }).atShow = document.activeElement?.closest(".terminal") != null;
      });
      seen.observe(document.body, { childList: true, subtree: true });
    });
    stream.send(towned([fresh()]));
    await expect(panel(page, "fresh").locator(".terminal textarea")).toBeFocused();
    expect(await page.evaluate(() => (window as unknown as { atShow: boolean }).atShow)).toBe(true);
    await page.keyboard.type("more");
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].frames).toEqual([]);
    ready();
    const task = [pasted("look 1?"), "\x7f", pasted("@"), "\x1b\r", pasted("one\ntwo"), pasted(" L"), "\r"];
    await expect.poll(() => sent[0].frames).toEqual([...task, pasted("more")]);
    // Half of the second the page waits, so that a slow Mac can't fail it.
    expect(sent[0].at[task.length] - sent[0].at[task.length - 1]).toBeGreaterThan(500);
    await page.keyboard.type("x");
    await expect.poll(() => sent[0].frames).toEqual([...task, pasted("more"), "x"]);
    expect(sent).toHaveLength(1);
  });

  test("what_i_type_at_once_after_a_click_on_new_session_goes_to_the_lead_and_flips_no_page", async ({ page }) => {
    // Catches a clicked start whose keys are still the page's: the l of "hello" would flip to the town and lose the session.
    const { sent, ready } = await terminals(page);
    const stream = await open(page);
    const address = page.url();
    await start(page);
    await page.keyboard.type("hello");
    await page.keyboard.press("Enter");
    await expect(note(page, `Starting a lead in alpha${KEEPING}`)).toBeVisible();
    stream.send(towned([fresh()]));
    await expect(panel(page, "fresh").locator(".terminal textarea")).toBeFocused();
    await expect.poll(() => sent.length).toBe(1);
    ready();
    await expect.poll(() => sent[0].frames).toEqual([pasted("hello"), "\r"]);
    expect(page.url()).toBe(address);
  });

  test("a_lead_that_never_says_it_reads_keys_gets_what_i_typed_after_10_s_and_then_each_key", async ({ page }) => {
    // Catches a terminal that stays deaf when Claude never turns bracketed paste on.
    await page.clock.install();
    const { sent } = await terminals(page);
    const stream = await open(page);
    await page.locator('section[aria-label="alpha"]').getByRole("button", { name: "New session" }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.type("go");
    stream.send(towned([fresh()]));
    await expect(panel(page, "fresh").locator(".terminal textarea")).toBeFocused();
    await expect.poll(() => sent.length).toBe(1);
    await page.keyboard.type("!");
    expect(sent[0].frames).toEqual([]);
    await page.clock.fastForward(10_000);
    await expect.poll(() => sent[0].frames).toEqual([pasted("go!")]);
    await page.keyboard.type("x");
    await expect.poll(() => sent[0].frames).toEqual([pasted("go!"), "x"]);
  });

  test("after_a_failed_start_the_page_has_its_keys_again_and_the_next_lead_gets_nothing_of_the_first", async ({ page }) => {
    const { sent, ready } = await terminals(page);
    const { held, stream } = await heldTown(page);
    await startByKeys(page);
    await page.keyboard.type("lost");
    await expect.poll(() => held.length).toBe(1);
    await held[0].fulfill({ status: 500, body: "no login" });
    await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("no login");
    await page.waitForTimeout(1100); // the pause that ends the sentence
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Key sheet" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    await expect.poll(() => held.length).toBe(2);
    await page.keyboard.type("new");
    await held[1].fulfill(created("abcd1234"));
    stream.send(towned([fresh()]));
    await expect(panel(page, "fresh").locator(".terminal textarea")).toBeFocused();
    await expect.poll(() => sent.length).toBe(1);
    ready();
    await expect.poll(() => sent[0].frames).toEqual([pasted("new")]);
  });

  test("the_rest_of_a_sentence_typed_over_a_failed_start_acts_on_nothing_until_i_pause", async ({ page }) => {
    // Catches an L that flips the page and hides why the start failed, a Space that opens another pane, and an Enter that starts a lead nobody asked for.
    const { held } = await heldTown(page);
    const address = page.url();
    await startByKeys(page);
    await page.keyboard.type("then rep");
    await expect.poll(() => held.length).toBe(1);
    // Typing on across the refusal, as fast as a person does.
    const typing = page.keyboard.type("ly with it and look at all of it ", { delay: 60 });
    await held[0].fulfill({ status: 500, body: "no login" });
    await typing;
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("no login");
    await expect(page.getByRole("dialog")).toHaveAccessibleName(/^What next in /);
    expect(page.url()).toBe(address);
    expect(held).toHaveLength(1);
    await page.waitForTimeout(1100);
    await page.keyboard.press("Enter");
    await expect.poll(() => held.length).toBe(2);
  });

  const TURNS: [string, (page: Page) => Promise<void>, RegExp][] = [
    ["esc_then_n", async (page) => {
      await page.keyboard.press("Escape");
      await noDialog(page);
      await page.keyboard.press("n");
    }, /^What next in /],
    ["another_character", (page) => page.getByRole("list", { name: "Town" }).getByRole("button", { name: /^rester/ }).click(), /^rester details$/],
  ];
  for (const [what, turn, name] of TURNS) {
    test(`${what}_during_a_start_throws_away_what_i_typed_and_the_notes_open_types_nothing`, async ({ page }) => {
      const { sent, ready } = await terminals(page);
      const { held, stream } = await heldTown(page);
      await startByKeys(page);
      await page.keyboard.type("lost");
      await expect.poll(() => held.length).toBe(1);
      await turn(page);
      await expect(page.getByRole("dialog")).toHaveAccessibleName(name);
      await expect(page.getByText(KEEPING)).toHaveCount(0);
      await held[0].fulfill(created("abcd1234"));
      stream.send(towned([fresh()]));
      await note(page, "is ready").getByRole("button", { name: "Open" }).click();
      await expect(panel(page, "fresh").locator(".terminal textarea")).toBeFocused();
      await page.keyboard.type("x");
      ready();
      await expect.poll(() => sent.filter((t) => t.lead === "s2").flatMap((t) => t.frames)).toEqual(["x"]);
      expect(sent.flatMap((t) => t.frames)).toEqual(["x"]);
    });
  }

  test("what_i_type_after_cmd_enter_in_the_prompt_goes_to_the_lead_and_not_to_the_prompt", async ({ page }) => {
    // Catches the first words left in a prompt that goes with its pane, and only the rest sent.
    const { sent, ready } = await terminals(page);
    const stream = await open(page);
    const held: Route[] = [];
    await page.route("**/runs", (r) => void held.push(r));
    await page.locator('section[aria-label="alpha"]').getByRole("button", { name: "Next step..." }).click();
    await page.keyboard.press("0");
    await page.getByRole("button", { name: "in the house", exact: true }).click();
    const prompt = page.getByRole("textbox", { name: "Prompt" });
    await prompt.fill("first");
    await prompt.press("Meta+Enter");
    await page.keyboard.type("then this");
    await expect(prompt).toHaveValue("first");
    await expect.poll(() => held.length).toBe(1);
    await held[0].fulfill(created("abcd1234"));
    stream.send(towned([fresh()]));
    await expect(panel(page, "fresh").locator(".terminal textarea")).toBeFocused();
    await expect.poll(() => sent.length).toBe(1);
    ready();
    await expect.poll(() => sent[0].frames).toEqual([pasted("then this")]);
  });

  test("new_session_keeps_the_focus_while_it_starts_takes_no_second_press_and_enter_tries_again", async ({ page }) => {
    // Catches a disabled button, which drops the keyboard focus, and a session started twice.
    const { sent, ready } = await terminals(page);
    const stream = await open(page);
    const held: Route[] = [];
    await page.route("**/sessions", (r) => void held.push(r));
    const card = page.locator('section[aria-label="alpha"]');
    const button = card.getByRole("button", { name: "New session" });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(card.getByText(`Starting${KEEPING}`)).toBeVisible();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(button).toHaveAttribute("aria-busy", "true");
    await page.keyboard.press("Enter");
    await button.dispatchEvent("click");
    await expect.poll(() => held.length).toBe(1);
    await held[0].fulfill({ status: 500, body: "no login" });
    await expect(card.getByRole("alert")).toHaveText("no login");
    await expect(card.getByText("Starting...")).toHaveCount(0);
    await expect(button).toBeFocused();
    expect(held).toHaveLength(1);
    await page.waitForTimeout(1100); // the pause that ends what I typed over the failure
    await page.keyboard.press("Enter");
    await expect.poll(() => held.length).toBe(2);
    await held[1].fulfill(created("abcd1234"));
    await expect(note(page, `Starting a lead in alpha${KEEPING}`)).toBeVisible();
    // The button still has the focus, and Enter is the lead's all the same; on another button it is that button's.
    await page.keyboard.type("go?");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Close note" }).focus();
    await page.keyboard.press("Enter");
    await expect(note(page, "alpha")).toHaveCount(0);
    expect(held).toHaveLength(2);
    stream.send(towned([fresh()]));
    await expect(panel(page, "fresh").locator(".terminal textarea")).toBeFocused();
    await expect.poll(() => sent.length).toBe(1);
    ready();
    await expect.poll(() => sent[0].frames).toEqual([pasted("go?"), "\r"]);
  });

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
