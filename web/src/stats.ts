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
