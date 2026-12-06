import { expect, test, type Page } from "@playwright/test";
import { alertStubs, house, lead, panel, pr, red, stubStream, town, waiting, withPrs } from "./stream.ts";

const NOW = Date.now();

/** Alpha has a lead asking for a permission (with its card), a stuck lead and a burning PR (#12 failed, #13 green). */
const state = () =>
  town(
    [
      withPrs(
        "alpha",
        [waiting("s1", "lead-1", NOW - 60_000, { needs: "permission" }), waiting("s2", "lead-2", NOW - 30_000, { needs: "stuck", reason: "error" })],
        [red(12), pr(13)],
      ),
    ],
    [
      {
        id: "c1", lead: "s1", agent: null, kind: "permission", tool: "Bash", input: { command: "rm -rf /work/alpha/build" }, cwd: "/work/alpha", at: NOW - 60_000,
        severity: { level: "high", reason: "Funtown's rule: rm with a recursive flag can't be walked back", source: "rule" },
      },
    ],
  );

/** Opens `path` (with its query and hash) on a stubbed stream, once the page has drawn its first town. */
async function open(page: Page, path: string, initial: unknown = state()) {
  await page.addInitScript(alertStubs);
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  const stream = await stubStream(page, initial);
  await page.goto(path);
  if (path.startsWith("/work.html")) await expect(page.locator("section.house").first()).toBeVisible();
  else {
    await expect(page.locator("ul.town-list button").first()).toBeAttached();
    await expect(page.locator("canvas")).toHaveCount(1);
  }
  return stream;
}
const need = (key: string) => `#need=${encodeURIComponent(key)}`;
const pane = (page: Page, n: number) => page.getByRole("dialog", { name: `Pull request ${n}` });
/** The address the page shows now, without its origin. */
const address = (page: Page) => page.evaluate(() => location.pathname + location.search + location.hash);

for (const base of ["/work.html", "/"]) {
  const where = base === "/" ? "the town" : "the work view";
  test(`${where}: need_opens_a_lead_with_its_card_a_stuck_character_and_a_burning_houses_oldest_failed_pr_and_leaves_the_address`, async ({ page }) => {
    // Catches a key that opens nothing, or one left in the address (a reload would open it again).
    await open(page, `${base}?x=1${need("s1/s1")}`);
    await expect(panel(page, "lead-1")).toBeVisible();
    await expect(panel(page, "lead-1")).toContainText("rm -rf /work/alpha/build");
    await expect.poll(() => address(page)).toBe(`${base}?x=1`);

    await page.evaluate((h) => void (location.hash = h), need("s2/s2"));
    await expect(panel(page, "lead-2")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect.poll(() => address(page)).toBe(`${base}?x=1`);

    await page.evaluate((h) => void (location.hash = h), need("/work/alpha#12"));
    await expect(pane(page, 12)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect.poll(() => address(page)).toBe(`${base}?x=1`);
  });

  test(`${where}: need_of_a_key_the_list_does_not_hold_opens_nothing_and_leaves_the_address`, async ({ page }) => {
    // Catches an answered ask opening a stale pane, or a dead key staying in the address.
    await open(page, `${base}${need("gone/gone")}`);
    await expect.poll(() => address(page)).toBe(base);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.evaluate((h) => void (location.hash = h), need("/work/alpha#99"));
    await expect.poll(() => address(page)).toBe(base);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}

test("need_waits_for_the_first_town_before_it_looks_the_key_up", async ({ page }) => {
  // Catches the key judged against an empty list and dropped before the town arrives.
  await page.addInitScript(alertStubs);
  await page.route("**/letters?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await stubStream(page, state());
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/stream", async (r) => {
    await held;
    await r.fallback();
  });
  await page.goto(`/work.html${need("s2/s2")}`);
  await page.waitForTimeout(300);
  expect(await address(page)).toBe(`/work.html${need("s2/s2")}`);
  release();
  await expect(panel(page, "lead-2")).toBeVisible();
  await expect.poll(() => address(page)).toBe("/work.html");
});

test("in_the_app_a_page_posts_no_system_pop_up_and_hides_allow_pop_ups_but_keeps_chime_and_toast", async ({ page }) => {
  // Catches the app and the page both alerting for one ask.
  const stream = await open(page, "/work.html?app", town([house("alpha", [lead({})])]));
  stream.send(town([house("alpha", [waiting("s1", "lead-1", NOW, { needs: "permission" })])]));
  await expect(page.getByRole("status").getByText("lead-1 needs you")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __starts: number }).__starts)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { __notes: unknown[] }).__notes.length)).toBe(0);
});

test("without_app_a_page_posts_one_system_pop_up", async ({ page }) => {
  const stream = await open(page, "/work.html", town([house("alpha", [lead({})])]));
  stream.send(town([house("alpha", [waiting("s1", "lead-1", NOW, { needs: "permission" })])]));
  await expect.poll(() => page.evaluate(() => (window as unknown as { __notes: unknown[] }).__notes.length)).toBe(1);
});

test("the_work_view_hides_allow_pop_ups_with_app_and_shows_it_without", async ({ page }) => {
  // Catches the button offered in the app, where the app's own alerts replace the page's.
  await page.addInitScript("window.Notification = { permission: 'default', requestPermission: () => Promise.resolve('granted') };");
  await stubStream(page, town([house("alpha", [lead({})])]));
  await page.goto("/work.html?app");
  await expect(page.locator("section.house").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow pop-ups" })).toHaveCount(0);
  await page.goto("/work.html");
  await expect(page.getByRole("button", { name: "Allow pop-ups" })).toHaveCount(1);
});

test("the_towns_settings_hide_allow_pop_ups_with_app_and_show_it_without", async ({ page }) => {
  await page.addInitScript("window.Notification = { permission: 'default', requestPermission: () => Promise.resolve('granted') };");
  await stubStream(page, town([house("alpha", [lead({})])]));
  for (const [path, count] of [["/?app", 0], ["/", 1]] as const) {
    await page.goto(path);
    await expect(page.locator("canvas")).toHaveCount(1);
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Allow pop-ups" })).toHaveCount(count);
  }
});

test("the_links_and_the_l_key_between_the_town_and_the_work_view_keep_the_app_query", async ({ page }) => {
  // Catches the page leaving "inside the app" on its first jump, after which alerts would double.
  await open(page, "/?app");
  await page.getByRole("link", { name: "Work view" }).click();
  await expect(page).toHaveURL(/\/work\.html\?app$/);
  await expect(page.locator("section.house").first()).toBeVisible();
  await page.getByRole("link", { name: "Town" }).click();
  await expect(page).toHaveURL(/\/\?app$/);
  await expect(page.locator("canvas")).toHaveCount(1);
  await page.keyboard.press("l");
  await expect(page).toHaveURL(/\/work\.html\?app$/);
  await expect(page.locator("section.house").first()).toBeVisible();
  await page.keyboard.press("l");
  await expect(page).toHaveURL(/\/\?app$/);
});

test("the_links_and_the_l_key_stay_plain_without_app", async ({ page }) => {
  await open(page, "/");
  await page.getByRole("link", { name: "Work view" }).click();
  await expect(page).toHaveURL(/\/work\.html$/);
  await expect(page.locator("section.house").first()).toBeVisible();
  await page.keyboard.press("l");
  await expect(page).toHaveURL(/\/$/);
});
