import { expect, test, type Page } from "@playwright/test";
import { house, lead, noDialog, panel, stubStream, town, waiting } from "./stream.ts";

/** The page's clock stands still at 14:01 local on a fixed day once a page is up. */
const DAY = [2026, 10, 28] as const;
const at = (h: number, m: number) => new Date(DAY[0], DAY[1], DAY[2], h, m, 0).getTime();
const NOW = at(14, 1);
const ERROR = "alpha: error connecting to api.github.com";

type Prs = { today?: number; total?: number; at?: number; error?: string };
/** A town of one house with `prs` as its merged-PR numbers, plus `extra` houses. */
const withStats = (prs: Prs, houses: unknown[] = [house("alpha", [lead({})])]) => ({ ...town(houses), stats: { prs, usage: {} } });
/** The numbers of a fresh read at 13:57 (4 minutes old at 14:01). */
const FRESH: Prs = { today: 3, total: 128, at: at(13, 57) };

/** Opens `path` on a stubbed stream under Playwright's clock at 14:00, standing still at 14:01 (or `time`) once the page is up. */
async function open(page: Page, initial: unknown, path = "/", time = new Date(DAY[0], DAY[1], DAY[2], 14, 1, 0)) {
  await page.clock.install({ time: new Date(time.getTime() - 60_000) });
  const stream = await stubStream(page, initial);
  await page.goto(path);
  await page.clock.pauseAt(time);
  return stream;
}

const coin = (page: Page) => page.getByRole("group", { name: "Stats" }).getByRole("img");
const tag = (page: Page) => page.getByRole("group", { name: "Stats" }).locator(".tag");
const card = (page: Page) => page.getByRole("group", { name: "Stats" }).locator(".card");
/** The tag's text with its whitespace squeezed: "3 128" for today 3 and 128 in all. */
const tagText = async (page: Page) => (await tag(page).innerText()).replace(/\s+/g, " ").trim();
const FRESH_CARD = "3 of your PRs merged today, 128 in all. Read 13:57, 4 min ago. Checked every 10 minutes.";

test("a_fresh_number_shows_today_and_the_total_in_ink_with_the_card_sentences_as_the_coins_name", async ({ page }) => {
  // Catches a coin with no numbers, a fresh number in grey, and a name for a screen reader that differs from the card.
  await open(page, withStats(FRESH));
  await expect(coin(page)).toHaveAccessibleName(FRESH_CARD);
  expect(await tagText(page)).toBe("3 128");
  await expect(tag(page)).toHaveCSS("color", "rgb(43, 34, 48)");
  await expect(card(page)).toBeHidden();
});

test("numbers_never_read_are_a_dash_and_with_an_error_a_crossed_out_cloud_whose_card_gives_gh_words", async ({ page }) => {
  // Catches an unread number shown as zero, no sign of the connection problem, and gh's words missing.
  await open(page, withStats({ error: ERROR }));
  expect(await tagText(page)).toBe("–");
  await expect(coin(page)).toHaveAccessibleName(`PRs merged: not known yet. Couldn't read ${ERROR}.`);
  await expect(page.locator(".coin-badge")).toHaveCount(1);
  await expect(tag(page)).toHaveCSS("color", "rgb(141, 133, 146)");

  // No error: still a dash, and no cloud.
  const quiet = await page.context().newPage();
  await open(quiet, withStats({}));
  expect(await tagText(quiet)).toBe("–");
  await expect(quiet.locator(".coin-badge")).toHaveCount(0);
  await expect(coin(quiet)).toHaveAccessibleName("PRs merged: not known yet.");
});

test("an_old_number_is_grey_with_its_age_and_says_old", async ({ page }) => {
  // Catches an old number that looks fresh.
  await open(page, withStats({ ...FRESH, at: at(13, 9) }));
  expect(await tagText(page)).toBe("3 128 52 min");
  await expect(tag(page)).toHaveCSS("color", "rgb(141, 133, 146)");
  await expect(coin(page)).toHaveAccessibleName("3 of your PRs merged today, 128 in all. Old: read 13:09, 52 min ago.");
});

test("an_old_number_read_before_midnight_shows_a_dash_for_today_and_keeps_the_total", async ({ page }) => {
  // Catches yesterday's count shown as today's: the page is at 00:30 and the numbers were read at 23:50.
  const night = new Date(DAY[0], DAY[1], DAY[2] + 1, 0, 30, 0);
  await open(page, withStats({ today: 3, total: 128, at: at(23, 50) }), "/", night);
  expect(await tagText(page)).toBe("– 128 40 min");
  await expect(coin(page)).toHaveAccessibleName("128 of your PRs merged in all; today's are not known. Old: read 23:50, 40 min ago.");
});

test("a_number_error_with_known_numbers_adds_the_couldnt_read_sentence_and_no_cloud", async ({ page }) => {
  // Catches a cloud over numbers that are known, and an error left out of the card.
  await open(page, withStats({ ...FRESH, error: ERROR }));
  await expect(coin(page)).toHaveAccessibleName(`${FRESH_CARD} Couldn't read ${ERROR}.`);
  await expect(page.locator(".coin-badge")).toHaveCount(0);
});

test("the_panel_has_numbers_and_pictures_outside_its_card_and_nothing_moves_and_nothing_is_red", async ({ page }) => {
  // Catches a visible word on the town (the card holds the words), an animation, and red on the panel.
  for (const prs of [FRESH, { ...FRESH, at: at(13, 9) }, { error: ERROR }, {}]) {
    const shown = await page.context().newPage();
    await open(shown, withStats(prs));
    expect(await tagText(shown)).toMatch(/^(\d+|–)( \d+)?( \d+ (min|h))?$/);
    const problems = await shown.getByRole("group", { name: "Stats" }).evaluate((root) => {
      const found: string[] = [];
      const red = (c: string) => {
        const m = /rgba?\((\d+), (\d+), (\d+)/.exec(c);
        return m !== null && Number(m[1]) - Math.max(Number(m[2]), Number(m[3])) > 80;
      };
      for (const el of [root, ...root.querySelectorAll("*")]) {
        const css = getComputedStyle(el);
        if (css.animationName !== "none") found.push(`animation on ${el.className}`);
        if (css.transitionDuration.split(", ").some((d) => d !== "0s")) found.push(`transition on ${el.className}`);
        for (const prop of ["color", "backgroundColor", "borderTopColor", "outlineColor", "stroke", "fill"] as const) {
          if (red(css[prop])) found.push(`${prop} of ${el.className} is red`);
        }
      }
      return found;
    });
    expect(problems).toEqual([]);
  }
});

test("hovering_the_coin_shows_its_card_and_leaving_hides_it_and_a_click_does_nothing", async ({ page }) => {
  // Catches a card that never shows, one that stays, and a click that opens a pane or leaves the page.
  await open(page, withStats(FRESH));
  const url = page.url();
  await coin(page).hover();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toContainText("3 of your PRs merged today, 128 in all.");
  await expect(card(page)).toContainText("Read 13:57, 4 min ago. Checked every 10 minutes.");
  await coin(page).click();
  await noDialog(page);
  expect(page.url()).toBe(url);
  await page.mouse.move(600, 500);
  await page.locator("body").click({ position: { x: 600, y: 500 } });
  await expect(card(page)).toBeHidden();
});

test("tab_reaches_the_coin_and_shows_its_card_and_space_still_walks_the_urgency_list_from_it", async ({ page }) => {
  // Catches a coin that takes Space (it would press or scroll), and one Tab cannot reach.
  const asks = [house("alpha", [waiting("s1", "lead-1", NOW - 300_000, { needs: "permission" })]), house("beta", [waiting("s2", "lead-2", NOW - 200_000)])];
  await open(page, withStats(FRESH, asks));
  await coin(page).focus();
  await expect(coin(page)).toBeFocused();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Space");
  await expect(panel(page, "lead-1")).toBeVisible();
  await page.keyboard.press("Escape");
  await coin(page).focus();
  await page.keyboard.press("Space");
  await expect(panel(page, "lead-1")).toBeVisible();
});

test("a_focused_row_of_the_hidden_town_list_draws_over_the_coin", async ({ page }) => {
  // Catches the coin hiding the plate that shows where the keyboard is.
  await open(page, withStats(FRESH));
  await expect(page.locator("ul.town-list button").first()).toBeAttached();
  await page.keyboard.press("Tab");
  const row = page.locator(".town-list button:focus");
  await expect(row).toBeFocused();
  // The plate and the coin share the corner: the point at the coin's centre must be the plate's.
  const hit = await page.evaluate(() => {
    const coin = document.querySelector(".coin-row .coin")!.getBoundingClientRect();
    const top = document.elementFromPoint(coin.left + coin.width / 2, coin.top + coin.height / 2);
    return top?.closest(".town-list button:focus") !== null;
  });
  expect(hit).toBe(true);
});

test("a_number_turns_old_while_the_page_has_lost_the_server", async ({ page }) => {
  // Catches ages that freeze with the stream: a number read at 13:57 must be grey at 14:30 though no state arrived.
  const stream = await open(page, withStats(FRESH));
  await expect(tag(page)).toHaveCSS("color", "rgb(43, 34, 48)");
  stream.lose();
  await page.waitForEvent("requestfailed");
  await page.clock.fastForward(29 * 60_000);
  await expect(coin(page)).toHaveAccessibleName("3 of your PRs merged today, 128 in all. Old: read 13:57, 33 min ago.");
  await expect(tag(page)).toHaveCSS("color", "rgb(141, 133, 146)");
  expect(await tagText(page)).toBe("3 128 33 min");
});

test("the_panel_dims_at_night_and_not_by_day", async ({ page }) => {
  // Catches a panel that ignores the town's light: night is before 06:00.
  await open(page, withStats(FRESH), "/", new Date(DAY[0], DAY[1], DAY[2], 23, 0, 0));
  await expect(page.getByRole("group", { name: "Stats" })).toHaveCSS("filter", /brightness\(0\.86\) saturate\(0\.9\)/);
  const day = await page.context().newPage();
  await open(day, withStats(FRESH));
  await expect(day.getByRole("group", { name: "Stats" })).toHaveCSS("filter", "none");
});

test("the_panel_shows_on_the_town_only_not_in_a_classroom_nor_the_work_view", async ({ page }) => {
  // Catches coins over a classroom or the work view, which are not a glance.
  const houses = [house("alpha", [lead({})])];
  await open(page, withStats(FRESH, houses));
  await expect(page.getByRole("group", { name: "Stats" })).toBeVisible();
  await page.goto("/#in=%2Fwork%2Falpha");
  await expect(page.getByRole("button", { name: "Back to town" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Stats" })).toHaveCount(0);
  await page.getByRole("button", { name: "Back to town" }).click();
  await expect(page.getByRole("group", { name: "Stats" })).toBeVisible();

  const work = await page.context().newPage();
  await open(work, withStats(FRESH, houses), "/work.html");
  await expect(work.getByRole("navigation").or(work.locator("section").first()).first()).toBeVisible();
  await expect(work.getByRole("group", { name: "Stats" })).toHaveCount(0);
});

test("at_390_px_the_panel_is_below_the_icon_buttons_its_card_stays_in_the_window_and_the_page_does_not_scroll_sideways", async ({ page }) => {
  // Catches the coin under the icon buttons, a card that runs off the window and a sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, withStats(FRESH));
  const [hud, panelBox] = [await page.getByRole("navigation", { name: "Controls" }).boundingBox(), await page.getByRole("group", { name: "Stats" }).boundingBox()];
  expect(panelBox!.y).toBeGreaterThanOrEqual(hud!.y + hud!.height);
  await coin(page).hover();
  const box = await card(page).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("on_a_wide_window_the_panel_and_the_icon_buttons_do_not_overlap", async ({ page }) => {
  // Catches the panel drawn across the icon buttons.
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, withStats(FRESH));
  const [hud, panelBox] = [await page.getByRole("navigation", { name: "Controls" }).boundingBox(), await page.getByRole("group", { name: "Stats" }).boundingBox()];
  expect(panelBox!.x + panelBox!.width).toBeLessThan(hud!.x);
});
