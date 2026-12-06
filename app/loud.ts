import type { Town } from "../server/types.ts";
import { townFog } from "../web/src/glance.ts";
import { urgencyList } from "../web/src/urgency.ts";

/** What the menu bar icon shows: the castle alone, with the mark of the loudest thing, or greyed under fog. */
export type IconState = "calm" | "ask" | "stuck" | "burning" | "fog";

/** The mark of each loud tier: 1 asks, 2 stuck, 3 a burning house. */
const MARKS = { 1: "ask", 2: "stuck", 3: "burning" } as const;

/**
 * The icon's state for `town` at `now`, `lostAt` the time the app lost the server (null while it has it). A lost
 * server is always fog, since the app then knows nothing; else the head of tiers 1 to 3 gives its mark; else a
 * failing session list is fog; else calm. So a known loud thing keeps its mark under list fog.
 */
export function iconStateOf(town: Town | null, lostAt: number | null, now: number): IconState {
  const fog = townFog(town, lostAt, now);
  if (fog?.why === "lost") return "fog";
  const head = urgencyList(town, now)[0];
  if (head && head.tier !== 4) return MARKS[head.tier];
  return fog ? "fog" : "calm";
}
