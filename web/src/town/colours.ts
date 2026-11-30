import { Color } from "three";

/** The colours more than one part of the town shares, and the tint they use. */

/** The Queen's teal: her cape, her throne and the seal on her notes. */
export const QUEEN_TEAL = "#3f7a76";
export const GOLD = "#e8b84a";
/** The cream of the Queen's note. */
export const NOTE = "#fffdf6";

/** `base` lighter by `by` (darker when negative; 1 is white), as a hex colour. */
export const shade = (base: string, by: number) => `#${new Color(base).offsetHSL(0, 0, by).getHexString()}`;
