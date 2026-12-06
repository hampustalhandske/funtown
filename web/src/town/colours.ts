import { Color } from "three";

/** The colours more than one part of the town shares, and the tint they use. */

/** The Queen's teal: her cape, her throne and the seal on her notes. */
export const QUEEN_TEAL = "#3f7a76";
export const GOLD = "#e8b84a";
/** The cream of the Queen's note. */
export const NOTE = "#fffdf6";
/** The whiteboard's red (a failed check, the gate, a blocked stone, the crown's jewel) and grey (no checks, the road ahead). */
export const RED = "#cf3f35";
export const GREY = "#a7a1ab";
/** A PR's checks as a colour: the rim of its coin on the board and its line on the pressed board; running is a deep amber, apart from the coin's gold. */
export const CHECKS = { green: "#3f9a55", running: "#c96f12", red: RED, none: GREY } as const;

/** `base` lighter by `by` (darker when negative; 1 is white), as a hex colour. */
export const shade = (base: string, by: number) => `#${new Color(base).offsetHSL(0, 0, by).getHexString()}`;
