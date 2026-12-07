/** How long the pointer or a key keeps the town at full speed after its last move or press, in milliseconds. */
export const ACTIVE_MS = 600;

/** The keys the town itself answers to: the arrows move the mark, Enter opens it, Space walks the list and Esc steps back. */
const TOWN_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", " ", "Escape"];

/** Frames a second the town draws; 0 draws none. */
export type Pace = 0 | 30 | 60;

/** What is going on, as of `now` (milliseconds): the window, the server, what moves, and the last pointer move and key press on the town. */
export type Activity = {
  now: number;
  /** The window is hidden (another tab, a minimised window). */
  hidden: boolean;
  /** The page has lost the server. */
  lost: boolean;
  /** Someone is walking. */
  walking: boolean;
  /** The camera is still easing toward where it fits the town. */
  easing: boolean;
  /** The whiteboard's trail is drawing itself on. */
  drawing: boolean;
  /** When the pointer last moved or pressed on the town, if ever. */
  pointerAt: number | null;
  /** The last key press, if any: its `name`, and whether something other than the town takes it (a typing place such as a terminal, a pane with its card). */
  key: { at: number; name: string; elsewhere: boolean } | null;
};

/**
 * How many frames a second the town draws: none while the window is hidden or the page has lost the server, 60 while anything
 * walks, the camera eases, the board's trail draws itself on, or the pointer or one of the town's own keys has just acted on the town, and 30 otherwise. A key
 * that something else takes (a terminal, a text box, a pane, a card) counts for nothing.
 */
export function framePace(a: Activity): Pace {
  if (a.hidden || a.lost) return 0;
  const recent = (at: number | null) => at !== null && a.now - at < ACTIVE_MS;
  const keyed = a.key !== null && !a.key.elsewhere && TOWN_KEYS.includes(a.key.name) && recent(a.key.at);
  return a.walking || a.easing || a.drawing || recent(a.pointerAt) || keyed ? 60 : 30;
}
