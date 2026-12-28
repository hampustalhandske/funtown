import { DAY_MS } from "../../server/recommended.ts";
import type { House } from "../../server/types.ts";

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
