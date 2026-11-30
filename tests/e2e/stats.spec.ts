import { expect, test, type Locator, type Page } from "@playwright/test";
import { house, lead, noDialog, panel, stubStream, town, visibleWords, waiting } from "./stream.ts";

/** The page's clock stands still at 14:01 local on a fixed day once a page is up. */
const DAY = [2026, 10, 28] as const;
const at = (h: number, m: number) => new Date(DAY[0], DAY[1], DAY[2], h, m, 0).getTime();
const NOW = at(14, 1);
const ERROR = "alpha: error connecting to api.github.com";

type Prs = { today?: number; total?: number; at?: number; error?: string };
type Window = { left: number; resetsAt: number; at: number };
type Usage = { fiveHour?: Window; sevenDay?: Window };
/** A town of one house (or `houses`) with `prs` as its merged-PR numbers and `usage` as its two usage windows. */
const withStats = (prs: Prs, houses: unknown[] = [house("alpha", [lead({})])], usage: Usage = {}) => ({ ...town(houses), stats: { prs, usage } });
/** A usage window left at `left` percent, read at `readAt` and resetting at `resetsAt` (ms). */
const win = (left: number, readAt: number, resetsAt: number): Window => ({ left, resetsAt, at: readAt });
const MONDAY = new Date(2026, 10, 30, 9, 0, 0).getTime();
/** The sketch's fresh numbers at 14:01: 41% of the five-hour window left (read 13:55, resets 17:40) and 64% of the week (resets Monday 09:00). */
const USAGE: Usage = { fiveHour: win(41, at(13, 55), at(17, 40)), sevenDay: win(64, at(13, 55), MONDAY) };
/** Both windows read at 11:56, over 2 hours before 14:01. */
const OLD_USAGE: Usage = { fiveHour: win(41, at(11, 56), at(17, 40)), sevenDay: win(64, at(11, 56), MONDAY) };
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

/** The panel's coins, top to bottom: 0 the parcel, 1 the hourglass (the five-hour window), 2 the calendar (the week). */
const coin = (page: Page, i = 0) => page.getByRole("group", { name: "Stats" }).locator(".coin-row").nth(i);
const tag = (page: Page, i = 0) => coin(page, i).locator(".tag");
const card = (page: Page, i = 0) => coin(page, i).locator(".card");
/** The tag's text with its whitespace squeezed: "3 128" for today 3 and 128 in all. */
const tagText = async (page: Page, i = 0) => (await tag(page, i).innerText()).replace(/\s+/g, " ").trim();
const GREEN = "rgb(79, 154, 139)";
const AMBER = "rgb(211, 154, 44)";
const DARK_AMBER = "rgb(138, 90, 12)";
const INK = "rgb(43, 34, 48)";
/** An old or unknown coin's number and icon, and an old total and its crates. */
const GREY = "rgb(141, 133, 146)";
/** An old coin's age. */
const AGE_GREY = "rgb(109, 101, 115)";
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

/** Passes when the total and its crates have `colour`, each as the page computes it. */
async function totalIs(page: Page, colour: string) {
  await expect(tag(page).locator(".mini")).toHaveCSS("color", colour);
  await expect(tag(page).locator(".mini rect").first()).toHaveCSS("stroke", colour);
}

test("an_old_number_is_grey_with_its_age_and_says_old", async ({ page }) => {
  // Catches an old number, total or icon that looks fresh, and an age lighter than the one chosen to be read.
  await open(page, withStats({ ...FRESH, at: at(13, 9) }, undefined, OLD_USAGE));
  expect(await tagText(page)).toBe("3 128 52 min");
  await expect(tag(page)).toHaveCSS("color", GREY);
  await totalIs(page, GREY);
  for (const i of [0, 1, 2]) {
    await expect(coin(page, i).locator(".coin .ic path").first()).toHaveCSS("stroke", GREY);
    await expect(tag(page, i).locator(".age")).toHaveCSS("color", AGE_GREY);
    await expect(tag(page, i).locator(".age circle")).toHaveCSS("stroke", AGE_GREY);
  }
  await expect(coin(page)).toHaveAccessibleName("3 of your PRs merged today, 128 in all. Old: read 13:09, 52 min ago.");
});

test("an_old_number_read_before_midnight_shows_a_dash_for_today_and_keeps_the_total", async ({ page }) => {
  // Catches yesterday's count shown as today's: the page is at 00:30 and the numbers were read at 23:50.
  const night = new Date(DAY[0], DAY[1], DAY[2] + 1, 0, 30, 0);
  await open(page, withStats({ today: 3, total: 128, at: at(23, 50) }), "/", night);
  expect(await tagText(page)).toBe("– 128 40 min");
  await totalIs(page, GREY);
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
  const old: Usage = { fiveHour: win(8, at(11, 56), at(17, 40)), sevenDay: win(64, at(11, 56), MONDAY) };
  const states: [Prs, Usage][] = [
    [FRESH, USAGE], [{ ...FRESH, at: at(13, 9) }, old], [{ error: ERROR }, {}],
    [{}, { fiveHour: win(8, at(13, 55), at(17, 40)), sevenDay: win(64, at(12, 0), at(13, 50)) }],
  ];
  for (const [prs, usage] of states) {
    const shown = await page.context().newPage();
    await open(shown, withStats(prs, undefined, usage));
    expect(await tagText(shown)).toMatch(/^(\d+|–)( \d+)?( \d+ (min|h))?$/);
    for (const i of [1, 2]) expect(await tagText(shown, i)).toMatch(/^(\d+%|–)( \d+ (min|h))?$/);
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
  // Catches a card that never shows, one that a click keeps open (or a click and then a key, which makes Chromium show focus), and a click that opens a pane or leaves the page.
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
  await expect(card(page)).toBeHidden();
  await page.keyboard.press("Shift");
  await expect(card(page)).toBeHidden();
});

/** Presses Tab until `target` has the focus, at most 20 times. */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("20 Tabs never reached it");
}

test("tab_reaches_the_coin_and_shows_its_card_and_space_still_walks_the_urgency_list_from_it", async ({ page }) => {
  // Catches a coin Tab cannot reach, one whose card Tab doesn't show, and one that takes Space (it would press or scroll).
  const asks = [house("alpha", [waiting("s1", "lead-1", NOW - 300_000, { needs: "permission" })]), house("beta", [waiting("s2", "lead-2", NOW - 200_000)])];
  await open(page, withStats(FRESH, asks));
  await expect(coin(page)).toBeVisible();
  await tabTo(page, coin(page));
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Space");
  await expect(panel(page, "lead-1")).toBeVisible();
  await page.keyboard.press("Escape");
  await coin(page).focus();
  await page.keyboard.press("Space");
  await expect(panel(page, "lead-1")).toBeVisible();
});

test("a_focused_row_of_the_hidden_town_list_draws_over_the_coin_and_under_the_icon_buttons", async ({ page }) => {
  // Catches the coin hiding the plate that shows where the keyboard is, and a long plate over the icon buttons, whose layer Morning opens in.
  await page.setViewportSize({ width: 700, height: 800 });
  await open(page, withStats(FRESH, [house("alpha", [lead({ name: "a-lead-with-a-long-name-".repeat(5) })])]));
  await tabTo(page, page.locator(".town-list").getByRole("button", { name: /^a-lead-with/ }));
  // The plate covers the coin and the first icon button: which of them is drawn at each one's centre?
  const drawn = await page.evaluate(() => {
    const plate = document.querySelector(".town-list button:focus")!;
    const box = plate.getBoundingClientRect();
    return [".coin-row .coin", ".hud .icon, .hud .slot"].map((selector) => {
      const el = document.querySelector(selector)!;
      const r = el.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return "not covered";
      const top = document.elementFromPoint(x, y);
      return plate.contains(top) ? "plate" : el.contains(top) ? "itself" : "something else";
    });
  });
  expect(drawn).toEqual(["plate", "itself"]);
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

/** The state of a usage coin's ring: the share of the circle its green (or amber, or grey) arc covers, its colour and dash, and what the outline behind it looks like. */
const ringOf = (page: Page, i: number) =>
  coin(page, i).locator(".ring").evaluate((svg) => {
    const fg = svg.querySelector(".fg");
    const bg = svg.querySelector(".bg")!;
    const [arc, whole] = (fg?.getAttribute("stroke-dasharray") ?? "0 1").split(" ").map(Number);
    return {
      share: fg === null ? 0 : arc / whole,
      colour: fg === null ? null : getComputedStyle(fg).stroke,
      dash: fg === null ? null : getComputedStyle(fg).strokeDasharray.replace(/px/g, ""),
      outline: getComputedStyle(bg).strokeDasharray.replace(/px/g, ""),
    };
  });

test("fresh_usage_shows_the_share_left_in_ink_with_a_green_ring_of_that_share_and_the_card_sentences_as_the_name", async ({ page }) => {
  // Catches a number or ring that shows what is used (59%), a ring that is not the share, a fresh number in grey, and a name that differs from the card.
  await open(page, withStats(FRESH, undefined, USAGE));
  await expect(coin(page, 1)).toHaveAccessibleName("41% left in this five-hour window. Resets at 17:40, in 3 h 39 min. From a lead's reply at 13:55, 6 min ago.");
  await expect(coin(page, 2)).toHaveAccessibleName("64% left in this week. Resets Monday at 09:00. From a lead's reply at 13:55, 6 min ago.");
  expect([await tagText(page, 1), await tagText(page, 2)]).toEqual(["41%", "64%"]);
  await expect(tag(page, 1)).toHaveCSS("color", INK);
  const [five, week] = [await ringOf(page, 1), await ringOf(page, 2)];
  expect(five).toMatchObject({ colour: GREEN, outline: "none" });
  expect(five.share).toBeCloseTo(0.41, 2);
  expect(week).toMatchObject({ colour: GREEN });
  expect(week.share).toBeCloseTo(0.64, 2);
  await expect(page.locator(".coin-badge")).toHaveCount(0);
});

test("a_window_under_15_percent_is_amber_with_running_low_while_15_and_an_old_one_are_not", async ({ page }) => {
  // Catches amber at the wrong limit, no words for the colour, and an old number turned amber (amber must mean a reading Funtown trusts).
  await open(page, withStats(FRESH, undefined, { fiveHour: win(14, at(13, 55), at(17, 40)), sevenDay: win(15, at(13, 55), MONDAY) }));
  expect(await ringOf(page, 1)).toMatchObject({ colour: AMBER });
  await expect(tag(page, 1)).toHaveCSS("color", DARK_AMBER);
  await expect(coin(page, 1)).toHaveAccessibleName(/^14% left in this five-hour window\. Running low\. /);
  expect(await ringOf(page, 2)).toMatchObject({ colour: GREEN });
  await expect(tag(page, 2)).toHaveCSS("color", INK);

  const old = await page.context().newPage();
  await open(old, withStats(FRESH, undefined, { fiveHour: win(8, at(11, 56), at(17, 40)), sevenDay: win(64, at(11, 56), MONDAY) }));
  expect(await ringOf(old, 1)).toMatchObject({ colour: "rgb(176, 169, 180)" });
  await expect(tag(old, 1)).toHaveCSS("color", GREY);
  await expect(coin(old, 1)).not.toHaveAccessibleName(/Running low/);
});

test("a_window_with_nothing_left_has_no_ring_fresh_or_old", async ({ page }) => {
  // Catches the dot a ring's round end leaves at 0%, and an old coin's dashed ring drawn all the way round.
  await open(page, withStats(FRESH, undefined, { fiveHour: win(0, at(13, 55), at(17, 40)), sevenDay: win(0, at(11, 56), MONDAY) }));
  expect([await tagText(page, 1), await tagText(page, 2)]).toEqual(["0%", "0% 2 h"]);
  for (const i of [1, 2]) expect(await ringOf(page, i)).toMatchObject({ share: 0, colour: null });
});

test("an_old_window_is_grey_with_a_dashed_ring_its_age_and_the_old_sentence_with_no_newer_reading", async ({ page }) => {
  // Catches an old number that looks fresh, a solid ring on it, a lost age, and the sketch's claim that no lead has replied.
  await open(page, withStats(FRESH, undefined, { fiveHour: win(41, at(11, 56), at(17, 40)), sevenDay: win(64, at(11, 56), MONDAY) }));
  expect([await tagText(page, 1), await tagText(page, 2)]).toEqual(["41% 2 h", "64% 2 h"]);
  await expect(tag(page, 1)).toHaveCSS("color", GREY);
  expect(await ringOf(page, 1)).toMatchObject({ dash: "3, 3" });
  await expect(coin(page, 2)).toHaveAccessibleName(/Old: from a lead's reply at 11:56, 2 h 5 min ago\. No newer reading since\.$/);
});

test("a_window_never_read_is_a_dash_with_a_dotted_outline_and_no_arc_and_one_that_has_reset_adds_a_badge_and_wins_over_old", async ({ page }) => {
  // Catches an unread window shown as 0%, an arc on it, a reset window that keeps its number or looks like an unread one, and old beating reset.
  await open(page, withStats(FRESH, undefined, { sevenDay: win(64, at(12, 0), at(13, 50)) }));
  expect([await tagText(page, 1), await tagText(page, 2)]).toEqual(["–", "–"]);
  expect(await ringOf(page, 1)).toEqual({ share: 0, colour: null, dash: null, outline: "2, 4" });
  expect(await ringOf(page, 2)).toEqual({ share: 0, colour: null, dash: null, outline: "2, 4" });
  await expect(coin(page, 1)).toHaveAccessibleName("Usage left in this five-hour window: not known yet. It arrives with a reply from a lead that Funtown started.");
  await expect(coin(page, 2)).toHaveAccessibleName("The week's window reset Saturday at 13:50. How much is left shows after a lead's next reply.");
  await expect(coin(page, 1).locator(".coin-badge")).toHaveCount(0);
  await expect(coin(page, 2).locator(".coin-badge")).toHaveCount(1);
  await expect(tag(page, 2)).toHaveCSS("color", GREY);
});

test("a_window_turns_old_and_reaches_its_reset_on_the_pages_clock_while_the_page_has_lost_the_server", async ({ page }) => {
  // Catches usage numbers that freeze with the stream: the five-hour window resets at 14:25 and the week was read at 13:55, so at 14:30 one is reset and the other old though no state arrived.
  const usage = { fiveHour: win(41, at(13, 55), at(14, 25)), sevenDay: win(64, at(13, 55), MONDAY) };
  const stream = await open(page, withStats(FRESH, undefined, usage));
  expect([await tagText(page, 1), await tagText(page, 2)]).toEqual(["41%", "64%"]);
  stream.lose();
  await page.waitForEvent("requestfailed");
  await page.clock.fastForward(29 * 60_000);
  await expect(coin(page, 1)).toHaveAccessibleName(/^The five-hour window reset at 14:25\./);
  await expect(coin(page, 2)).toHaveAccessibleName(/Old: from a lead's reply at 13:55, 35 min ago\./);
  expect([await tagText(page, 1), await tagText(page, 2)]).toEqual(["–", "64% 35 min"]);
  await expect(tag(page, 2)).toHaveCSS("color", GREY);
});

test("hovering_or_focusing_a_usage_coin_shows_its_card_and_a_click_does_nothing", async ({ page }) => {
  // Catches a usage card that never shows, shows for the wrong coin, or a click that opens something.
  await open(page, withStats(FRESH, undefined, USAGE));
  const url = page.url();
  await coin(page, 2).hover();
  await expect(card(page, 2)).toBeVisible();
  await expect(card(page, 1)).toBeHidden();
  await expect(card(page, 2)).toContainText("64% left in this week.");
  await expect(card(page, 2)).toContainText("Resets Monday at 09:00.");
  await coin(page, 2).click();
  await noDialog(page);
  expect(page.url()).toBe(url);
  await page.mouse.move(600, 500);
  await coin(page, 1).focus();
  await expect(card(page, 1)).toBeVisible();
  await expect(card(page, 1)).toContainText("41% left in this five-hour window.");
  await expect(card(page, 2)).toBeHidden();
});

test("a_word_in_the_panel_is_seen_by_the_shared_word_check_and_its_numbers_are_not", async ({ page }) => {
  // Catches the shared check skipping the whole panel (a word there, such as an age, would go unseen by every spec that uses it) and counting numbers as words.
  await open(page, withStats(FRESH, undefined, USAGE));
  expect(await visibleWords(page)).toEqual([]);
  const old = await page.context().newPage();
  await open(old, withStats({ ...FRESH, at: at(13, 9) }, undefined, { fiveHour: win(41, at(11, 56), at(17, 40)), sevenDay: win(64, at(11, 56), MONDAY) }));
  expect(await visibleWords(old)).toEqual(["52 min", "2 h", "2 h"]);
});

test("at_390_px_all_three_coins_stay_below_the_icon_buttons_and_each_card_stays_in_the_window", async ({ page }) => {
  // Catches the third coin or a card running off a narrow window, a sideways scroll from them, and a card that opens over the next coin and takes its hover (the mouse goes straight from one coin to the next).
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, withStats(FRESH, undefined, USAGE));
  const [hud, panelBox] = [await page.getByRole("navigation", { name: "Controls" }).boundingBox(), await page.getByRole("group", { name: "Stats" }).boundingBox()];
  expect(panelBox!.y).toBeGreaterThanOrEqual(hud!.y + hud!.height);
  expect(panelBox!.y + panelBox!.height).toBeLessThan(844);
  for (const i of [0, 1, 2]) {
    await coin(page, i).hover();
    const box = await card(page, i).boundingBox();
    expect(box!.x, `card ${i}`).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width, `card ${i}`).toBeLessThanOrEqual(390);
    expect(box!.y + box!.height, `card ${i}`).toBeLessThanOrEqual(844);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

/** The longest the three tags get: today 12, 1234 in all, read 52 minutes ago, with an error (the longest card), and both windows old with 100% left. */
const LONGEST = withStats({ today: 12, total: 1234, at: at(13, 9), error: ERROR }, undefined, { fiveHour: win(100, at(11, 56), at(17, 40)), sevenDay: win(100, at(11, 56), MONDAY) });
type Box = { x: number; y: number; width: number; height: number };
const apart = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
/** The icon buttons' boxes (all of them: the restart button, the fog icon and the rest) and the panel's coin rows' boxes (the coins with their tags). */
async function boxes(page: Page) {
  const nav = page.getByRole("navigation", { name: "Controls" });
  const icons = await nav.locator(".icon, .slot").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as Box));
  const rows = await page.locator(".coin-row").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as Box));
  return { icons, rows };
}
/** Opens the town with the restart button and the fog icon showing: its session list is a minute old and the server's start changed. */
async function openJammed(page: Page, state: unknown) {
  const base = { ...(state as object), started: 1, listedAt: NOW - 61_000 };
  const stream = await open(page, base);
  stream.send({ ...base, started: 2 });
  await expect(page.getByRole("button", { name: "Funtown restarted: reload" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Can't see/ })).toBeVisible();
}

test("at_390_px_with_the_fog_and_restart_icons_and_the_longest_tags_nothing_overlaps_and_every_card_stays_in_the_window", async ({ page }) => {
  // Catches the panel under the icon row once the row is at its longest (six buttons), a longest tag or card running off a narrow window, and a sideways scroll.
  await page.setViewportSize({ width: 390, height: 844 });
  await openJammed(page, LONGEST);
  expect(await tagText(page)).toBe("12 1234 52 min");
  const { icons, rows } = await boxes(page);
  expect(icons).toHaveLength(6);
  for (const icon of icons) expect(icon.x, "an icon button runs off the left").toBeGreaterThanOrEqual(0);
  for (const row of rows) {
    expect(row.x + row.width, "a coin row runs off the right").toBeLessThanOrEqual(390);
    for (const icon of icons) expect(apart(row, icon), "a coin row overlaps an icon button").toBe(true);
  }
  for (const i of [0, 1, 2]) {
    await coin(page, i).hover();
    const box = (await card(page, i).boundingBox())!;
    expect(box.x, `card ${i}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `card ${i}`).toBeLessThanOrEqual(390);
    expect(box.y + box.height, `card ${i}`).toBeLessThanOrEqual(844);
    for (const icon of icons) expect(apart(box, icon), `card ${i} over an icon button`).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

/** `LONGEST` with the widest numbers measured for the first coin, so its card starts furthest right. */
const WIDEST = { ...LONGEST, stats: { ...LONGEST.stats, prs: { today: 999, total: 99_999, at: at(13, 2), error: ERROR } } };

for (const [width, narrow, lower] of [[599, true, true], [600, false, true], [700, false, true], [860, false, true], [879, false, true], [880, false, false]] as const) {
  test(`at_${width}_px_the_panel_is_${narrow ? "below" : "beside"}_the_icon_buttons_with_nothing_overlapping`, async ({ page }) => {
    // Catches a breakpoint at the wrong width (the spec says narrow is under 600, so 600 is wide; a card opens beside its coin from 880), the longest coin row meeting the longest icon row, and a card under the icon buttons.
    await page.setViewportSize({ width, height: 800 });
    await openJammed(page, LONGEST);
    const { icons, rows } = await boxes(page);
    const panelBox = (await page.getByRole("group", { name: "Stats" }).boundingBox())!;
    const hud = (await page.getByRole("navigation", { name: "Controls" }).boundingBox())!;
    if (narrow) expect(panelBox.y).toBeGreaterThanOrEqual(hud.y + hud.height);
    else expect(panelBox.y).toBe(16);
    for (const row of rows) for (const icon of icons) expect(apart(row, icon), "a coin row overlaps an icon button").toBe(true);
    for (const i of [0, 1, 2]) {
      await coin(page, i).hover();
      const box = (await card(page, i).boundingBox())!;
      expect(box.x + box.width, `card ${i}`).toBeLessThanOrEqual(width);
      for (const icon of icons) expect(apart(box, icon), `card ${i} under an icon button`).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const widest = await page.context().newPage();
    await widest.setViewportSize({ width, height: 800 });
    await openJammed(widest, WIDEST);
    expect(await tagText(widest)).toBe("999 99999 59 min");
    await coin(widest).hover();
    const box = (await card(widest).boundingBox())!;
    for (const icon of (await boxes(widest)).icons) expect(apart(box, icon), "the widest coin's card under an icon button").toBe(true);
    expect(box.y > hud.y + hud.height, "the first coin's card opens below the icon buttons").toBe(lower);
  });
}

/** Passes when `selector`'s element covers at least one coin's tag and draws over every tag it covers (the point at a tag's centre is the element's own). */
async function drawsOverCoins(page: Page, selector: string) {
  const over = await page.evaluate((sel) => {
    const el = document.querySelector(sel)!;
    const r = el.getBoundingClientRect();
    const covered = [...document.querySelectorAll(".coin-row .tag")]
      .map((tag) => tag.getBoundingClientRect())
      .map((t) => [t.left + t.width / 2, t.top + t.height / 2])
      .filter(([x, y]) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
    return { covered: covered.length, over: covered.filter(([x, y]) => el.contains(document.elementFromPoint(x, y))).length };
  }, selector);
  expect(over.covered, `${selector} covers no coin, so it shows nothing`).toBeGreaterThan(0);
  expect(over.over, `${selector} draws under a coin it covers`).toBe(over.covered);
}

test("a_lead_panel_settings_the_terminal_sheet_and_morning_draw_over_the_coins", async ({ page }) => {
  // Catches the coins drawn over a pane, a panel, the terminal sheet or Morning (a z-index of the panel above theirs), on a window narrow enough that each covers the corner.
  await page.setViewportSize({ width: 390, height: 844 });
  const beta = { ...lead({}), id: "s2", name: "beta", kind: "background", shortId: "abcd1234" };
  await open(page, withStats(FRESH, [house("alpha", [beta])], USAGE));
  await page.getByRole("button", { name: /^beta,/ }).click();
  await expect(panel(page, "beta")).toBeVisible();
  await drawsOverCoins(page, '[aria-label="beta details"]');
  await panel(page, "beta").getByRole("button", { name: /show terminal/i }).click();
  await expect(page.locator(".panel.sheet")).toBeVisible();
  await drawsOverCoins(page, ".panel.sheet");
  await page.setViewportSize({ width: 1280, height: 800 });
  await drawsOverCoins(page, ".panel.sheet");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await drawsOverCoins(page, '[aria-label="Settings"][role="dialog"]');

  // Morning opens inside the icon row's own layer, so it gets a page of its own, with no panel open over it.
  const morning = await page.context().newPage();
  await morning.setViewportSize({ width: 390, height: 844 });
  await open(morning, withStats(FRESH, undefined, USAGE));
  await morning.getByRole("button", { name: "Morning", exact: true }).click();
  await expect(morning.locator(".morning")).toBeVisible();
  await drawsOverCoins(morning, ".morning");
});

test("every_row_of_the_hidden_town_list_can_still_be_clicked_with_the_coins_up", async ({ page }) => {
  // Catches the panel covering the list's 2 px rows at the left edge, which would turn a click on a row into a click on a coin.
  const folk = (tag: string) => [1, 2, 3, 4].map((n) => lead({ id: `s${n}${tag}`, name: `lead-${n}${tag}` }));
  await open(page, withStats(FRESH, [house("alpha", folk("a")), house("beta", folk("b")), house("gamma", folk("c"))], USAGE));
  const rows = page.locator("ul.town-list button");
  const count = await rows.count();
  // Rows are 2 px apart from the top edge, so the list must run past the first coin's top (16 px) for the coins to be able to cover one.
  expect((await rows.nth(count - 1).boundingBox())!.y).toBeGreaterThan(20);
  for (let i = 0; i < count; i++) await rows.nth(i).click({ trial: true });
  await page.getByRole("button", { name: /^lead-2a,/ }).click();
  await expect(panel(page, "lead-2a")).toBeVisible();
});

test("the_panel_dims_by_the_towns_own_light_bands_dusk_is_not_night_and_dimming_has_no_transition", async ({ page }) => {
  // Catches a dimming by an hour of its own (the town's night is before 06:00 and from 20:00, with dusk and dawn between), and a fade in or out.
  const dimmed = async (h: number, m: number) => {
    const shown = await page.context().newPage();
    await open(shown, withStats(FRESH), "/", new Date(DAY[0], DAY[1], DAY[2], h, m, 0));
    const stats = shown.getByRole("group", { name: "Stats" });
    const dims = await stats.evaluate((el) => getComputedStyle(el).filter !== "none");
    const fades = await stats.evaluate((el) => [getComputedStyle(el).transitionDuration, getComputedStyle(el).animationName]);
    expect(fades, `at ${h}:${m}`).toEqual(["0s", "none"]);
    return dims;
  };
  expect([await dimmed(5, 30), await dimmed(6, 30), await dimmed(14, 1), await dimmed(19, 30), await dimmed(20, 30), await dimmed(23, 0)]).toEqual([true, false, false, false, true, true]);
});

test("every_state_shows_no_words_on_the_town_beyond_the_age_chips_and_its_card_sentences_stay_hidden", async ({ page }) => {
  // Catches a word on the town in any of the sketch's six states or at night, and a card that shows without a hover or focus.
  const reset: Usage = { fiveHour: win(41, at(13, 0), at(13, 40)), sevenDay: win(64, at(13, 55), MONDAY) };
  const low: Usage = { fiveHour: win(8, at(13, 55), at(17, 40)), sevenDay: win(22, at(13, 55), MONDAY) };
  const states: [string, Prs, Usage, string[]][] = [
    ["all known", FRESH, USAGE, []],
    ["PRs unreadable", { error: ERROR }, USAGE, []],
    ["no usage yet", FRESH, {}, []],
    ["window reset", FRESH, reset, []],
    ["old numbers", { ...FRESH, at: at(13, 9), error: ERROR }, { fiveHour: win(41, at(11, 56), at(17, 40)), sevenDay: win(64, at(11, 56), MONDAY) }, ["52 min", "2 h", "2 h"]],
    ["running low", FRESH, low, []],
  ];
  for (const [name, prs, usage, ages] of states) {
    const shown = await page.context().newPage();
    await open(shown, withStats(prs, undefined, usage));
    expect(await visibleWords(shown), name).toEqual(ages);
    for (const i of [0, 1, 2]) await expect(card(shown, i), name).toBeHidden();
  }
});
