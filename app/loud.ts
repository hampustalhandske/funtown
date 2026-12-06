import type { Town } from "../server/types.ts";
import { townFog } from "../web/src/glance.ts";
import { urgencyList, type Entry } from "../web/src/urgency.ts";

/** What the menu bar icon shows: the castle alone, with the mark of the loudest thing, or greyed under fog. */
export type IconState = "calm" | "ask" | "stuck" | "burning" | "fog";

/** The loud thing at a moment: the head of tiers 1 to 3, with the `since` it has (ms since 1970, Infinity when unknown). */
export type Loud = { key: string; tier: 1 | 2 | 3; since: number };

/** The mark of each loud tier: 1 asks, 2 stuck, 3 a burning house. */
const MARKS = { 1: "ask", 2: "stuck", 3: "burning" } as const;

/**
 * The loud entries (tiers 1 to 3) of `town` at `now`, head first. None while the server is lost (`lostAt` set): the
 * app then knows nothing.
 */
export function loudEntries(town: Town | null, lostAt: number | null, now: number): Entry[] {
  if (townFog(town, lostAt, now)?.why === "lost") return [];
  return urgencyList(town, now).filter((entry) => entry.tier !== 4);
}

/** The loud thing now: the head of `loudEntries`, or null when there is none. */
export function loudOf(town: Town | null, lostAt: number | null, now: number): Loud | null {
  const head = loudEntries(town, lostAt, now)[0];
  return head ? { key: head.key, tier: head.tier as Loud["tier"], since: head.since } : null;
}

/**
 * The icon's state for `town` at `now`: the loud thing's mark; else fog when the server is lost or the session list
 * is failing; else calm. So a lost server is always fog, and a known loud thing keeps its mark under list fog.
 */
export function iconStateOf(town: Town | null, lostAt: number | null, now: number): IconState {
  const loud = loudOf(town, lostAt, now);
  return loud ? MARKS[loud.tier] : townFog(town, lostAt, now) ? "fog" : "calm";
}
