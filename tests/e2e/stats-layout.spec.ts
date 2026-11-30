import { expect, test, type Page } from "@playwright/test";
import { at, card, coin, ERROR, FRESH, MONDAY, NOW, open, tabTo, tagText, USAGE, win, withStats } from "./stats-panel.ts";
import { house, lead, panel } from "./stream.ts";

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
