import { expect, test, type Page } from "@playwright/test";
import { AGE_GREY, AMBER, at, card, coin, DARK_AMBER, DAY, ERROR, FRESH, GREEN, GREY, INK, MONDAY, NOW, OLD_USAGE, open, tabTo, tag, tagText, USAGE, win, withStats, type Prs, type Usage } from "./stats-panel.ts";
import { house, lead, noDialog, panel, visibleWords, waiting } from "./stream.ts";

const FRESH_CARD = "3 of your PRs merged today, 128 in all. Read 13:57, 4 min ago. Checked every 10 minutes.";

test("a_fresh_number_shows_today_and_the_total_in_ink_with_the_card_sentences_as_the_coins_name", async ({ page }) => {
  // Catches a coin with no numbers, a fresh number in grey, and a name for a screen reader that differs from the card.
  await open(page, withStats(FRESH));
  await expect(coin(page)).toHaveAccessibleName(FRESH_CARD);
  expect(await tagText(page)).toBe("3 128");
  await expect(tag(page)).toHaveCSS("color", INK);
  await expect(card(page)).toBeHidden();
});

test("numbers_never_read_are_a_dash_and_with_an_error_a_crossed_out_cloud_whose_card_gives_gh_words", async ({ page }) => {
  // Catches an unread number shown as zero, no sign of the connection problem, and gh's words missing.
  await open(page, withStats({ error: ERROR }));
  expect(await tagText(page)).toBe("–");
  await expect(coin(page)).toHaveAccessibleName(`PRs merged: not known yet. Couldn't read ${ERROR}.`);
  await expect(page.locator(".coin-badge")).toHaveCount(1);
  await expect(tag(page)).toHaveCSS("color", GREY);

  // No error: still a dash, and no cloud.
  const quiet = await page.context().newPage();
  await open(quiet, withStats({}));
  expect(await tagText(quiet)).toBe("–");
  await expect(quiet.locator(".coin-badge")).toHaveCount(0);
  await expect(coin(quiet)).toHaveAccessibleName("PRs merged: not known yet.");
});

/** Passes when the total and its crates are grey, each as the page computes it. */
async function totalIsGrey(page: Page) {
  await expect(tag(page).locator(".mini")).toHaveCSS("color", GREY);
  await expect(tag(page).locator(".mini rect").first()).toHaveCSS("stroke", GREY);
}

test("an_old_number_is_grey_with_its_age_and_says_old", async ({ page }) => {
  // Catches an old number, total or icon that looks fresh, and an age lighter than the one chosen to be read.
  await open(page, withStats({ ...FRESH, at: at(13, 9) }, undefined, OLD_USAGE));
  expect(await tagText(page)).toBe("3 128 52 min");
  await expect(tag(page)).toHaveCSS("color", GREY);
  await totalIsGrey(page);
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
  await totalIsGrey(page);
  await expect(coin(page)).toHaveAccessibleName("128 of your PRs merged in all; today's are not known. Old: read 23:50, 40 min ago.");
});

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
  // Catches a number or ring that shows what is used (59%), a ring that is not the share, a fresh number, icon or stack of crates in grey, and a name that differs from the card.
  await open(page, withStats(FRESH, undefined, USAGE));
  await expect(coin(page, 1)).toHaveAccessibleName("41% left in this five-hour window. Resets at 17:40, in 3 h 39 min. From a lead's reply at 13:55, 6 min ago.");
  await expect(coin(page, 2)).toHaveAccessibleName("64% left in this week. Resets Monday at 09:00. From a lead's reply at 13:55, 6 min ago.");
  expect([await tagText(page, 1), await tagText(page, 2)]).toEqual(["41%", "64%"]);
  await expect(tag(page, 1)).toHaveCSS("color", INK);
  await expect(tag(page).locator(".mini rect").first()).toHaveCSS("stroke", INK);
  for (const i of [0, 1, 2]) await expect(coin(page, i).locator(".coin .ic path").first()).toHaveCSS("stroke", INK);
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
  await open(page, withStats(FRESH, undefined, OLD_USAGE));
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
  // Catches numbers that freeze with the stream: the PRs were read at 13:57, the five-hour window resets at 14:25 and the week was read at 13:55, so at 14:30 the PRs and the week are old and the window reset, though no state arrived.
  const usage = { fiveHour: win(41, at(13, 55), at(14, 25)), sevenDay: win(64, at(13, 55), MONDAY) };
  const stream = await open(page, withStats(FRESH, undefined, usage));
  expect([await tagText(page, 1), await tagText(page, 2)]).toEqual(["41%", "64%"]);
  stream.lose();
  await page.waitForEvent("requestfailed");
  await page.clock.fastForward(29 * 60_000);
  await expect(coin(page)).toHaveAccessibleName("3 of your PRs merged today, 128 in all. Old: read 13:57, 33 min ago.");
  await expect(coin(page, 1)).toHaveAccessibleName(/^The five-hour window reset at 14:25\./);
  await expect(coin(page, 2)).toHaveAccessibleName(/Old: from a lead's reply at 13:55, 35 min ago\./);
  expect([await tagText(page, 1), await tagText(page, 2)]).toEqual(["–", "64% 35 min"]);
  await expect(tag(page, 2)).toHaveCSS("color", GREY);
});

test("hovering_or_focusing_a_coin_shows_its_card_and_a_click_does_nothing_and_never_keeps_the_card_open", async ({ page }) => {
  // Catches a card that never shows or shows for the wrong coin, one that a click keeps open (or a click and then a key, which makes Chromium show focus), and a click that opens something or leaves the page.
  await open(page, withStats(FRESH, undefined, USAGE));
  const url = page.url();
  const sentences = [["3 of your PRs merged today, 128 in all.", "Read 13:57, 4 min ago."], ["41% left in this five-hour window."], ["64% left in this week.", "Resets Monday at 09:00."]];
  for (const i of [0, 1, 2]) {
    await coin(page, i).hover();
    await expect(card(page, i)).toBeVisible();
    for (const other of [0, 1, 2].filter((o) => o !== i)) await expect(card(page, other)).toBeHidden();
    for (const sentence of sentences[i]) await expect(card(page, i)).toContainText(sentence);
    await coin(page, i).click();
    await noDialog(page);
    expect(page.url()).toBe(url);
    await page.mouse.move(600, 500);
    await expect(card(page, i)).toBeHidden();
    await page.keyboard.press("Shift");
    await expect(card(page, i)).toBeHidden();
  }
  await coin(page, 1).focus();
  await expect(card(page, 1)).toBeVisible();
  await expect(card(page, 1)).toContainText("41% left in this five-hour window.");
  await expect(card(page, 2)).toBeHidden();
});

test("with_one_coin_focused_only_a_hovered_coins_card_shows_and_the_focused_ones_comes_back_when_the_pointer_leaves", async ({ page }) => {
  // Catches two cards at once, one over the other, after Tab to a coin and then a hover or click on another, and a focused coin left without its card.
  await open(page, withStats(FRESH, undefined, USAGE));
  await tabTo(page, coin(page));
  await expect(card(page)).toBeVisible();
  await coin(page, 1).hover();
  await expect(card(page, 1)).toBeVisible();
  await expect(card(page)).toBeHidden();
  await coin(page, 1).click();
  await expect(card(page, 1)).toBeVisible();
  await expect(card(page)).toBeHidden();
  await page.mouse.move(600, 500);
  await expect(card(page)).toBeVisible();
  await expect(card(page, 1)).toBeHidden();
});

test("the_panel_dims_by_the_towns_own_light_bands_dusk_is_not_night_and_dimming_has_no_transition", async ({ page }) => {
  // Catches a dimming of another strength, or by an hour of its own (the town's night is before 06:00 and from 20:00, with dusk and dawn between), and a fade in or out.
  const filterAt = async (h: number, m: number) => {
    const shown = await page.context().newPage();
    await open(shown, withStats(FRESH), "/", new Date(DAY[0], DAY[1], DAY[2], h, m, 0));
    const stats = shown.getByRole("group", { name: "Stats" });
    const filter = await stats.evaluate((el) => getComputedStyle(el).filter);
    const fades = await stats.evaluate((el) => [getComputedStyle(el).transitionDuration, getComputedStyle(el).animationName]);
    expect(fades, `at ${h}:${m}`).toEqual(["0s", "none"]);
    return filter;
  };
  const night = "brightness(0.86) saturate(0.9)";
  expect([await filterAt(5, 30), await filterAt(6, 30), await filterAt(14, 1), await filterAt(19, 30), await filterAt(20, 30), await filterAt(23, 0)]).toEqual([night, "none", "none", "none", night, night]);
});

/** What moves or is red in the panel: one line for each animation, transition or red colour on any of its elements. */
const movingOrRed = (page: Page) =>
  page.getByRole("group", { name: "Stats" }).evaluate((root) => {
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

test("every_state_shows_only_numbers_pictures_and_ages_with_its_cards_hidden_and_nothing_moves_or_is_red", async ({ page }) => {
  // Catches a word on the town in any of the sketch's six states, a card that shows without a hover or focus, an animation, and red on the panel.
  const reset: Usage = { fiveHour: win(41, at(13, 0), at(13, 40)), sevenDay: win(64, at(13, 55), MONDAY) };
  const low: Usage = { fiveHour: win(8, at(13, 55), at(17, 40)), sevenDay: win(22, at(13, 55), MONDAY) };
  const states: [string, Prs, Usage, string[]][] = [
    ["all known", FRESH, USAGE, []],
    ["PRs unreadable", { error: ERROR }, USAGE, []],
    ["no usage yet", FRESH, {}, []],
    ["window reset", FRESH, reset, []],
    ["old numbers", { ...FRESH, at: at(13, 9), error: ERROR }, OLD_USAGE, ["52 min", "2 h", "2 h"]],
    ["running low", FRESH, low, []],
  ];
  for (const [name, prs, usage, ages] of states) {
    const shown = await page.context().newPage();
    await open(shown, withStats(prs, undefined, usage));
    expect(await visibleWords(shown), name).toEqual(ages);
    for (const i of [0, 1, 2]) await expect(card(shown, i), name).toBeHidden();
    expect(await tagText(shown), name).toMatch(/^(\d+|–)( \d+)?( \d+ (min|h))?$/);
    for (const i of [1, 2]) expect(await tagText(shown, i), name).toMatch(/^(\d+%|–)( \d+ (min|h))?$/);
    expect(await movingOrRed(shown), name).toEqual([]);
  }
});
