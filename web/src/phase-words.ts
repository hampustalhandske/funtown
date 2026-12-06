import type { House } from "../../server/types.ts";

/** One day in ms. */
export const DAY_MS = 86_400_000;

/** How long ago a phase file may have been written, in ms, before the page calls it old (over this is old). */
export const OLD_PHASE_MS = 3 * DAY_MS;

/** The most characters of any one text from a phase file (its phase, a step, the spec, the summary, the parked idea) or a PR title the page shows. */
const MAX_TEXT = 200;

/** A phase file's ticket counts, and their kinds in the order the board and the plain list give them. */
type Tickets = NonNullable<NonNullable<House["phase"]>["tickets"]>;
export const TICKET_STATES = ["done", "open", "blocked"] as const;
export type TicketState = (typeof TICKET_STATES)[number];

/** The counts `tickets` gives, in `TICKET_STATES`' order: a count the file leaves out is left out, never shown as 0. */
export const givenCounts = (tickets: Tickets): { state: TicketState; n: number }[] =>
  TICKET_STATES.flatMap((state) => {
    const n = tickets[state];
    return n === undefined ? [] : [{ state, n }];
  });

/** True when a phase file written at `at` (ms) is over `OLD_PHASE_MS` before `now`, the page's clock. */
export const isOldPhase = (at: number, now: number): boolean => now - at > OLD_PHASE_MS;

/** The whole days from `at` to `now`, for the "old: N days" badge. */
export const oldDays = (at: number, now: number): number => Math.floor((now - at) / DAY_MS);

/** How long ago `at` was, as "just now", "3 min ago", "2 h ago" or "4 days ago"; a time after `now` reads "just now". */
export function ageWords(at: number, now: number): string {
  const ms = now - at;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = oldDays(at, now);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

/** `text` cut to at most 200 characters, ending in "…" when it was cut. */
export const cutPhaseText = (text: string): string => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text);
