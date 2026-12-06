import type { Loud } from "./loud.ts";

/**
 * How a window came to the front: `key` the summon key, `icon` a left click, `menu` Open Funtown or Open the work view,
 * `entry` a loud line in the menu, `alert` an alert's click, `dock` a click in the Dock, `front` the app became active
 * with none of those (Cmd-Tab, or macOS handing it focus).
 */
export type How = "key" | "icon" | "menu" | "entry" | "alert" | "dock" | "front";

/** The hows that are the user's acts: everything but `front`. */
export type Act = Exclude<How, "front">;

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

/** The open that begins at `at` by `how`, with the loud thing then; `new` when that thing began after the last open ended. */
function begin(state: Opens, how: How, at: number, loud: Loud | null): Opens {
  const isNew = loud !== null && Number.isFinite(loud.since) && loud.since > state.lastEnd;
  const running: Running = { at, how, ...(loud && { loud: { key: loud.key, tier: loud.tier } }), new: isNew };
  return { ...state, front: true, activated: true, running };
}

/** How long after an activation opened the window an act still counts as what opened it, in ms: macOS may make the app active before Electron reports a Dock click or an alert's click. */
const LATE_ACT_MS = 1_000;

/**
 * Takes one event and gives the next state and the lines to write now (none or one). An act or an activation that brings
 * the window to the front while it isn't begins an open, except the first activation after launch (the window showing
 * itself). An act while in front writes nothing, but one within 1 s after an activation opened retags that open with
 * its `how`. Hiding, resigning and quitting end the open, which is when its line is written.
 */
export function opensStep(state: Opens, event: OpenEvent): { state: Opens; lines: OpenLine[] } {
  switch (event.kind) {
    case "act": {
      const { running } = state;
      if (!state.front) return { state: begin(state, event.how, event.at, event.loud), lines: [] };
      if (running?.how === "front" && event.at - running.at <= LATE_ACT_MS) return { state: { ...state, running: { ...running, how: event.how } }, lines: [] };
      return { state, lines: [] };
    }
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
