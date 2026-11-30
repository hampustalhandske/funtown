import type { Stats } from "../../server/types.ts";
import { clock } from "./glance.ts";

/** How old the merged-PR numbers may be, in ms, before the page counts them as old: two 10-minute tries missed, and some slack. */
export const PR_OLD_MS = 25 * 60_000;

const MIN = 60_000;

/** A time span as the stats panel says it: `chip` on a coin's tag ("52 min", "2 h"), `long` in a card ("52 min", "2 h 5 min"). */
export function ageWords(ms: number): { chip: string; long: string } {
  const minutes = Math.floor(Math.max(0, ms) / MIN);
  if (minutes < 60) return { chip: `${minutes} min`, long: `${minutes} min` };
  const hours = Math.floor(minutes / 60);
  return { chip: `${hours} h`, long: `${hours} h${minutes % 60 === 0 ? "" : ` ${minutes % 60} min`}` };
}

/**
 * What the parcel coin shows. `state` is `fresh`, `old` (read over `PR_OLD_MS` ago: grey, with its `age`) or `unknown`
 * (never read: a dash). `today` is undefined when it is not known: the coin is unknown, or old and read before today's
 * local midnight, when its count is of an earlier day. `cloud` is true for an unknown coin that has an error: the crossed-out
 * cloud. `card` is the card's sentences, one paragraph each; they are the coin's name for a screen reader.
 */
export type PrCoin = {
  state: "fresh" | "old" | "unknown";
  today: number | undefined;
  total: number | undefined;
  age: string | undefined;
  cloud: boolean;
  card: string[];
};

/** The parcel coin for `prs` at the page's clock `now` (ms). Pure. */
export function prCoin(prs: Stats["prs"], now: number): PrCoin {
  const { today, total, at, error } = prs;
  const couldnt = error === undefined ? [] : [`Couldn't read ${error}.`];
  if (total === undefined || at === undefined) {
    return { state: "unknown", today: undefined, total: undefined, age: undefined, cloud: error !== undefined, card: ["PRs merged: not known yet.", ...couldnt] };
  }
  const age = ageWords(now - at);
  const old = now - at > PR_OLD_MS;
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const known = today !== undefined && !(old && at < midnight) ? today : undefined;
  const first = known === undefined ? `${total} of your PRs merged in all; today's are not known.` : `${known} of your PRs merged today, ${total} in all.`;
  const second = old ? `Old: read ${clock(at)}, ${age.long} ago.` : `Read ${clock(at)}, ${age.long} ago. Checked every 10 minutes.`;
  return { state: old ? "old" : "fresh", today: known, total, age: old ? age.chip : undefined, cloud: false, card: [first, second, ...couldnt] };
}

/** How old a usage reading may be, in ms, before the page counts it as old. */
export const USAGE_OLD_MS = 30 * MIN;

/** A fresh usage window with less than this many percent left is low: its coin turns amber. */
export const LOW_LEFT = 15;

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** `at` as the card says a week's reset, in local time: "Monday at 09:00". */
const dayAt = (at: number) => `${DAYS[new Date(at).getDay()]} at ${clock(at)}`;

/**
 * What a usage coin shows. `state` is `fresh`, `old` (read over `USAGE_OLD_MS` ago: grey, with its `age`), `unknown`
 * (never read: a dash) or `reset` (its reset time has arrived: a dash and a badge until a reply brings a new reading).
 * `left` is the share left, only for a fresh or old coin; `ring` is it as a fraction for the ring, 0 for the others.
 * `low` is true only for a fresh coin under `LOW_LEFT`: an old number is grey, never amber. `card` is the card's sentences.
 */
export type UsageCoin = {
  state: "fresh" | "old" | "unknown" | "reset";
  left: number | undefined;
  ring: number;
  low: boolean;
  age: string | undefined;
  card: string[];
};

/** The usage coin of one window (`fiveHour` or `sevenDay`; undefined while never read) at the page's clock `now` (ms). Pure. */
export function usageCoin(window: Stats["usage"]["fiveHour"], which: "fiveHour" | "sevenDay", now: number): UsageCoin {
  const week = which === "sevenDay";
  const none = { left: undefined, ring: 0, low: false, age: undefined };
  if (window === undefined) {
    return {
      ...none, state: "unknown",
      card: [`Usage left in ${week ? "this week" : "this five-hour window"}: not known yet.`, "It arrives with a reply from a lead that Funtown started."],
    };
  }
  if (now >= window.resetsAt) {
    return {
      ...none, state: "reset",
      card: [week ? `The week's window reset ${dayAt(window.resetsAt)}.` : `The five-hour window reset at ${clock(window.resetsAt)}.`, "How much is left shows after a lead's next reply."],
    };
  }
  const { left, at } = window;
  const age = ageWords(now - at);
  const old = now - at > USAGE_OLD_MS;
  const low = !old && left < LOW_LEFT;
  return {
    state: old ? "old" : "fresh", left, ring: left / 100, low, age: old ? age.chip : undefined,
    card: [
      `${left}% left in ${week ? "this week" : "this five-hour window"}.${low ? " Running low." : ""}`,
      week ? `Resets ${dayAt(window.resetsAt)}.` : `Resets at ${clock(window.resetsAt)}, in ${ageWords(window.resetsAt - now).long}.`,
      old ? `Old: from a lead's reply at ${clock(at)}, ${age.long} ago. No newer reading since.` : `From a lead's reply at ${clock(at)}, ${age.long} ago.`,
    ],
  };
}
