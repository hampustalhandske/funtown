import type { Town } from "../server/types.ts";
import { townFog } from "../web/src/glance.ts";
import { urgencyList } from "../web/src/urgency.ts";

/**
 * How a window came to the front: `key` the summon key, `icon` a left click, `menu` Open Funtown or Open the work view,
 * `entry` a loud line in the menu, `alert` an alert's click, `dock` a click in the Dock, `front` the app became active
 * with none of those (Cmd-Tab, or macOS handing it focus).
 */
export type How = "key" | "icon" | "menu" | "entry" | "alert" | "dock" | "front";

/** The hows that are the user's acts: everything but `front`. */
export type Act = Exclude<How, "front">;

/** The loud thing at a moment: the head of tiers 1 to 3, with the `since` it has (ms since 1970, Infinity when unknown). */
export type Loud = { key: string; tier: 1 | 2 | 3; since: number };

/** What the state machine is told, each with its time `at` (ms since 1970). `loud` is the loud thing then, or null. */
export type OpenEvent =
  | { kind: "act"; how: Act; at: number; loud: Loud | null }
  | { kind: "active"; at: number; loud: Loud | null }
  | { kind: "resign" | "hide" | "quit"; at: number };

/** One line of the opens log: written when the open ends (`until`). `loud` is absent when nothing was loud. */
export type OpenLine = { at: number; how: How; loud?: { key: string; tier: number }; new: boolean; until: number };

/** An open that has begun and not ended: the line without its `until`. */
type Running = Omit<OpenLine, "until">;

/** The machine's state: whether the window is in front, whether an activation was seen yet, the open running and the end of the last one (or the start). */
export type Opens = { front: boolean; activated: boolean; running: Running | null; lastEnd: number };

/** A machine for an app that started at `start`: the window is not in front and nothing is running. */
export const opensFrom = (start: number): Opens => ({ front: false, activated: false, running: null, lastEnd: start });

/** The loud thing now: the head of tiers 1 to 3, or null when there is none, the town is unknown or the server is lost. */
export function loudOf(town: Town | null, lostAt: number | null, now: number): Loud | null {
  if (townFog(town, lostAt, now)?.why === "lost") return null;
  const head = urgencyList(town, now)[0];
  return head && head.tier !== 4 ? { key: head.key, tier: head.tier, since: head.since } : null;
}

/** The open that begins at `at` by `how`, with the loud thing then; `new` when that thing began after the last open ended. */
function begin(state: Opens, how: How, at: number, loud: Loud | null): Opens {
  const isNew = loud !== null && Number.isFinite(loud.since) && loud.since > state.lastEnd;
  const running: Running = { at, how, ...(loud && { loud: { key: loud.key, tier: loud.tier } }), new: isNew };
  return { ...state, front: true, activated: true, running };
}

/**
 * Takes one event and gives the next state and the lines to write now (none or one). An act or an activation that brings the
 * window to the front while it isn't begins an open, except the first activation after launch (the window showing itself),
 * which is only noted. An act or an activation while it is in front writes nothing; an act is told apart from an activation
 * by who sends it, so the activation that follows an act finds the window already in front. The window hiding, the app
 * resigning and the app quitting end the open that runs, which is when its line is written.
 */
export function opensStep(state: Opens, event: OpenEvent): { state: Opens; lines: OpenLine[] } {
  switch (event.kind) {
    case "act":
      return { state: state.front ? state : begin(state, event.how, event.at, event.loud), lines: [] };
    case "active": {
      if (state.front) return { state: { ...state, activated: true }, lines: [] };
      if (!state.activated) return { state: { ...state, front: true, activated: true }, lines: [] };
      return { state: begin(state, "front", event.at, event.loud), lines: [] };
    }
    default: {
      const ended: Opens = { ...state, front: false, running: null, lastEnd: state.running ? event.at : state.lastEnd };
      return { state: ended, lines: state.running ? [{ ...state.running, until: event.at }] : [] };
    }
  }
}
