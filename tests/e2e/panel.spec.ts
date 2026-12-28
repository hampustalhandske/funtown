import { expect, test, type Page } from "@playwright/test";
import { stubStream } from "./stream.ts";

const town = {
  claude: { version: "2.1.345", problems: [] },
  cards: [],
  houses: [
    {
      project: "demo-app",
      cwd: "/work/demo-app",
      leads: [
        {
          id: "s1", name: "lead-1", stage: "needs_you", activity: null, step: "Bash: npm test", needs: "permission",
          tty: "ttys001", termProgram: "TestTerm", kind: "terminal", shortId: null,
          subagents: [{ id: "x1", name: "Explore-1", stage: "working", activity: "Read", step: "Read" }],
        },
      ],
    },
    {
      project: "other-app",
      cwd: "/work/other-app",
      leads: [
        { id: "s2", name: "lead-2", stage: "working", activity: null, step: null, tty: null, termProgram: null, kind: "terminal", shortId: null, subagents: [] },
      ],
    },
  ],
};

async function open(
  page: Page,
  jumpReply: { status: number; body?: string; delayMs?: number } = { status: 204 },
  initial: unknown = town,
) {
  const jumps: unknown[] = [];
  const stream = await stubStream(page, initial);
  await page.route("**/jump", async (r) => {
    jumps.push(r.request().postDataJSON());
    if (jumpReply.delayMs) await new Promise((done) => setTimeout(done, jumpReply.delayMs));
    return r.fulfill({ status: jumpReply.status, contentType: "text/plain", body: jumpReply.body ?? "" });
  });
  await page.goto("/work.html");
  /** Sets the state the stream sends on its next (quick) reconnect. */
  return { jumps, send: stream.send };
}

test("clicking_a_lead_opens_a_panel_with_stage_need_and_its_subagents_and_escape_closes_it", async ({ page }) => {
  await open(page);
  await page.locator('section[aria-label="demo-app"] .character').filter({ hasText: "lead-1" }).first().click({ position: { x: 5, y: 5 } });
  const panel = page.getByRole("dialog", { name: "lead-1 details" });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("needs_you".replace("_", " "), { ignoreCase: true });
  await expect(panel).toContainText("waiting for you: permission");
  await expect(panel.getByRole("list", { name: "Subagents" })).toHaveText(/^Explore-1\s*working$/);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});

test("the_x_button_closes_the_panel", async ({ page }) => {
  await open(page);
  await page.locator('section[aria-label="other-app"] .character').filter({ hasText: "lead-2" }).click();
  const panel = page.getByRole("dialog", { name: "lead-2 details" });
  await expect(panel).toContainText("working");
  await panel.getByRole("button", { name: /✕|close/i }).click();
  await expect(panel).toHaveCount(0);
});

test("a_subagent_panel_jumps_to_its_leads_id_not_its_own", async ({ page }) => {
  const { jumps } = await open(page);
  await page.locator('ul[aria-label="lead-1 subagents"] .character').filter({ hasText: "Explore-1" }).click();
  const panel = page.getByRole("dialog", { name: "Explore-1 details" });
  await expect(panel).toContainText("working");
  await panel.getByRole("button", { name: "Go to terminal" }).click();
  await expect.poll(() => jumps).toEqual([{ lead: "s1" }]);
});

test("a_refused_jump_shows_the_servers_reply_text_in_the_panel", async ({ page }) => {
  const msg = "Funtown doesn't know how to open this session's terminal.";
  await open(page, { status: 409, body: msg });
  await page.locator('section[aria-label="demo-app"] .character').filter({ hasText: "lead-1" }).first().click({ position: { x: 5, y: 5 } });
  const panel = page.getByRole("dialog", { name: "lead-1 details" });
  await panel.getByRole("button", { name: "Go to terminal" }).click();
  await expect(panel).toContainText(msg);
});

test("an_open_panel_follows_new_states_and_closes_when_its_character_is_removed", async ({ page }) => {
  const stream = await open(page);
  await page.locator('section[aria-label="other-app"] .character').filter({ hasText: "lead-2" }).click();
  const panel = page.getByRole("dialog", { name: "lead-2 details" });
  await expect(panel).toContainText("working");
  const lead2 = town.houses[1].leads[0];
  stream.send({ claude: { version: "2.1.345", problems: [] }, cards: [], houses: [town.houses[0], { ...town.houses[1], leads: [{ ...lead2, stage: "needs_you", needs: "turn ended", since: Date.now() }] }] });
  await expect(panel).toContainText(/finished \d+s ago/);
  stream.send({ claude: { version: "2.1.345", problems: [] }, cards: [], houses: [town.houses[0]] });
  await expect(panel).toHaveCount(0);
  stream.send(town);
  await expect(page.locator('section[aria-label="other-app"]')).toBeVisible();
  await expect(panel).toHaveCount(0);
});

test("a_second_click_while_a_jump_is_pending_posts_once", async ({ page }) => {
  const { jumps } = await open(page, { status: 204, delayMs: 500 });
  await page.locator('section[aria-label="other-app"] .character').filter({ hasText: "lead-2" }).click();
  const button = page.getByRole("dialog", { name: "lead-2 details" }).getByRole("button", { name: "Go to terminal" });
  await button.click();
  await expect(button).toBeDisabled();
  await button.click({ force: true });
  await expect(button).toBeEnabled();
  expect(jumps).toEqual([{ lead: "s2" }]);
});

test("equal_subagent_ids_under_two_leads_open_the_right_panel", async ({ page }) => {
  const sub = (name: string) => ({ id: "x1", name, stage: "working", activity: null, step: null });
  const lead = (id: string, name: string, subName: string) => ({
    id, name, stage: "working", activity: null, step: null, tty: null, termProgram: null, kind: "terminal", shortId: null, subagents: [sub(subName)],
  });
  const { jumps } = await open(page, { status: 204 }, {
    claude: { version: "2.1.345", problems: [] },
    cards: [],
    houses: [{ project: "demo-app", cwd: "/work/demo-app", leads: [lead("a", "lead-a", "Sub-A"), lead("b", "lead-b", "Sub-B")] }],
  });
  await page.locator('ul[aria-label="lead-b subagents"] .character').click();
  const panel = page.getByRole("dialog", { name: "Sub-B details" });
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Go to terminal" }).click();
  await expect.poll(() => jumps).toEqual([{ lead: "b" }]);
});

test("a_started_lead_shows_its_recipe_and_models_in_its_panel_and_no_other_lead_does", async ({ page }) => {
  const started = { recipe: "Plan the next ticket", model: "opus" };
  const lead = { ...town.houses[1].leads[0], id: "s3", name: "lead-3", started };
  const both = { ...lead, id: "s4", name: "lead-4", started: { recipe: "Review", model: "sonnet", agentsModel: "haiku" } };
  await open(page, { status: 204 }, { ...town, houses: [town.houses[0], { ...town.houses[1], leads: [...town.houses[1].leads, lead, both] }] });
  const panelOf = async (name: string) => {
    await page.locator('section[aria-label="other-app"] .character').filter({ hasText: name }).click();
    return page.getByRole("dialog", { name: `${name} details` });
  };
  const first = await panelOf("lead-3");
  await expect(first.locator(".started")).toHaveText("Plan the next ticket · Run on Opus · Agents on Standard");
  await page.keyboard.press("Escape");
  const second = await panelOf("lead-4");
  await expect(second.locator(".started")).toHaveText("Review · Run on Sonnet · Agents on Haiku");
  await page.keyboard.press("Escape");
  const plain = await panelOf("lead-2");
  await expect(plain).toBeVisible();
  await expect(plain.locator(".started")).toHaveCount(0);
  await expect(plain).not.toContainText("Run on");
});

test("a_new_session_does_not_take_over_a_panel_opened_after_it_was_started", async ({ page }) => {
  const claude = { version: "2.1.345", problems: [] };
  const stream = await open(page);
  await page.route("**/sessions", (r) => r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ id: "newbg001" }) }));
  await page.locator('section[aria-label="demo-app"]').getByRole("button", { name: /new session/i }).click();
  await page.locator('section[aria-label="other-app"] .character').filter({ hasText: "lead-2" }).click();
  const panel = page.getByRole("dialog", { name: "lead-2 details" });
  await expect(panel).toBeVisible();

  const fresh = { ...town.houses[0].leads[0], id: "s3", name: "fresh-one", kind: "background", shortId: "newbg001", subagents: [] };
  stream.send({ claude, cards: [], houses: [{ ...town.houses[0], leads: [...town.houses[0].leads, fresh] }, town.houses[1]] });
  await expect(page.locator('section[aria-label="demo-app"] .character').filter({ hasText: "fresh-one" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "fresh-one details" })).toHaveCount(0);
  await expect(panel).toBeVisible();
});

test("a_worker_with_a_task_shows_it_on_its_row_and_as_its_panels_title_with_its_name_and_model_under_it", async ({ page }) => {
  // Catches a worker's panel and row that say only "general-purpose-2" while its task is known.
  const sub = (id: string, name: string, task?: unknown) => ({ id, name, stage: "working", activity: "Read", step: "Read", role: "general-purpose", ...(task ? { task } : {}) });
  const withTasks = structuredClone(town);
  withTasks.houses[0]!.leads[0]!.subagents = [
    sub("x1", "general-purpose-1", { description: "Research usage lag", model: "sonnet" }),
    sub("x2", "general-purpose-2", { description: "Fix the coin" }),
    sub("x3", "general-purpose-3"),
  ];
  // Agents on forces every agent's model, whatever the call named.
  Object.assign(withTasks.houses[1]!.leads[0]!, {
    subagents: [sub("y1", "general-purpose-1", { description: "Read the logs", model: "sonnet" })],
    started: { recipe: "Review", agentsModel: "haiku" },
  });
  await open(page, undefined, withTasks);
  const rows = page.locator('ul[aria-label="lead-1 subagents"] .character');
  await expect(rows.filter({ hasText: "general-purpose-1" }).locator(".task")).toHaveText("Research usage lag");
  await expect(rows.filter({ hasText: "general-purpose-3" }).locator(".task")).toHaveCount(0);

  const titled = async (rowsOf: string, name: string, title: string, line: string) => {
    await page.locator(`ul[aria-label="${rowsOf} subagents"] .character`).filter({ hasText: name }).click();
    const panel = page.getByRole("dialog", { name: `${name} details` });
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText(title);
    await expect(panel.locator(".task-of")).toHaveText(line);
    await page.keyboard.press("Escape");
  };
  await titled("lead-1", "general-purpose-1", "Research usage lag", "general-purpose-1 · on Sonnet");
  await titled("lead-1", "general-purpose-2", "Fix the coin", "general-purpose-2 · on its agent's model");
  await titled("lead-2", "general-purpose-1", "Read the logs", "general-purpose-1 · on Haiku");

  await page.locator('ul[aria-label="lead-1 subagents"] .character').filter({ hasText: "general-purpose-3" }).click();
  const plain = page.getByRole("dialog", { name: "general-purpose-3 details" });
  await expect(plain.getByRole("heading", { level: 2 })).toHaveText("general-purpose-3");
  await expect(plain.locator(".task-of")).toHaveCount(0);
});

test("at_390_px_a_workers_name_never_breaks_at_its_hyphen_on_its_row_or_in_its_panel", async ({ page }) => {
  // Catches "general-purpose-" on one line and "1 Research usage lag" on the next, on a phone-wide work view.
  await page.setViewportSize({ width: 390, height: 844 });
  const withTask = structuredClone(town);
  withTask.houses[0]!.leads[0]!.subagents = [
    { id: "x1", name: "general-purpose-12", stage: "working", activity: "Read", step: "Read", role: "general-purpose", task: { description: "Research why the usage coins lag behind", model: "sonnet" } } as never,
  ];
  await open(page, undefined, withTask);
  /** How many lines the text `text` inside `el` takes. */
  const lines = (el: Element, text: string) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const at = n.textContent!.indexOf(text);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(n, at);
      range.setEnd(n, at + text.length);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    }
    return -1;
  };
  const row = page.locator('ul[aria-label="lead-1 subagents"] .character');
  expect(await row.evaluate(lines, "general-purpose-12")).toBe(1);
  await row.click();
  const panel = page.getByRole("dialog", { name: "general-purpose-12 details" });
  expect(await panel.locator(".task-of").evaluate(lines, "general-purpose-12")).toBe(1);
});
