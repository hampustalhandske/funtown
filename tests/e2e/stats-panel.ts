import { type Locator, type Page } from "@playwright/test";
import { house, lead, stubStream, town } from "./stream.ts";

/** The page's clock stands still at 14:01 local on a fixed day once a page is up. */
export const DAY = [2026, 10, 28] as const;
export const at = (h: number, m: number) => new Date(DAY[0], DAY[1], DAY[2], h, m, 0).getTime();
export const NOW = at(14, 1);
export const ERROR = "alpha: error connecting to api.github.com";

export type Prs = { today?: number; total?: number; at?: number; error?: string };
export type Window = { left: number; resetsAt: number; at: number };
export type Usage = { fiveHour?: Window; sevenDay?: Window };
/** A town of one house (or `houses`) with `prs` as its merged-PR numbers and `usage` as its two usage windows. */
export const withStats = (prs: Prs, houses: unknown[] = [house("alpha", [lead({})])], usage: Usage = {}) => ({ ...town(houses), stats: { prs, usage } });
/** A usage window left at `left` percent, read at `readAt` and resetting at `resetsAt` (ms). */
export const win = (left: number, readAt: number, resetsAt: number): Window => ({ left, resetsAt, at: readAt });
export const MONDAY = new Date(2026, 10, 30, 9, 0, 0).getTime();
/** The sketch's fresh numbers at 14:01: 41% of the five-hour window left (read 13:55, resets 17:40) and 64% of the week (resets Monday 09:00). */
export const USAGE: Usage = { fiveHour: win(41, at(13, 55), at(17, 40)), sevenDay: win(64, at(13, 55), MONDAY) };
/** Both windows read at 11:56, over 2 hours before 14:01. */
export const OLD_USAGE: Usage = { fiveHour: win(41, at(11, 56), at(17, 40)), sevenDay: win(64, at(11, 56), MONDAY) };
/** The numbers of a fresh read at 13:57 (4 minutes old at 14:01). */
export const FRESH: Prs = { today: 3, total: 128, at: at(13, 57) };

/** Opens `path` on a stubbed stream under Playwright's clock at 14:00, standing still at 14:01 (or `time`) once the page is up. */
export async function open(page: Page, initial: unknown, path = "/", time = new Date(DAY[0], DAY[1], DAY[2], 14, 1, 0)) {
  await page.clock.install({ time: new Date(time.getTime() - 60_000) });
  const stream = await stubStream(page, initial);
  await page.goto(path);
  await page.clock.pauseAt(time);
  return stream;
}

/** The panel's coins, top to bottom: 0 the parcel, 1 the hourglass (the five-hour window), 2 the calendar (the week). */
export const coin = (page: Page, i = 0) => page.getByRole("group", { name: "Stats" }).locator(".coin-row").nth(i);
export const tag = (page: Page, i = 0) => coin(page, i).locator(".tag");
export const card = (page: Page, i = 0) => coin(page, i).locator(".card");
/** The tag's text with its whitespace squeezed: "3 128" for today 3 and 128 in all. */
export const tagText = async (page: Page, i = 0) => (await tag(page, i).innerText()).replace(/\s+/g, " ").trim();
export const GREEN = "rgb(79, 154, 139)";
export const AMBER = "rgb(211, 154, 44)";
export const DARK_AMBER = "rgb(138, 90, 12)";
export const INK = "rgb(43, 34, 48)";
/** An old or unknown coin's number and icon, and an old total and its crates. */
export const GREY = "rgb(141, 133, 146)";
/** An old coin's age. */
export const AGE_GREY = "rgb(109, 101, 115)";

/** Presses Tab until `target` has the focus, at most 20 times. */
export async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("20 Tabs never reached it");
}
