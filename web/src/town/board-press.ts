import { FACE, type Point } from "./trail.ts";

/**
 * Where things go on the pressed board's face (the trail model's pixels): the picture shrinks into the top of the face to
 * make room for the words below it. Shared by the painter (`board-paint.ts`) and the clay pieces (`board-pieces.ts`), so the
 * pieces move with the picture.
 */

/** How much the picture shrinks on the press, and how far down the face its top edge goes. */
export const SHRINK = 0.58;
const PICTURE_TOP = 22;
/** How much the clay pieces on the face shrink with it: less than the picture, so they stay readable. */
export const PIECE_SCALE = 0.7;
/** The smallest a word is painted, in canvas pixels: 15 px on screen from the board view at 1440 by 900. */
export const SMALLEST_WORD = 24;

/** Where the unpressed face point `p` is on the pressed face. */
export const pressAt = ({ x, y }: Point): Point => ({ x: (FACE.width - FACE.width * SHRINK) / 2 + x * SHRINK, y: PICTURE_TOP + y * SHRINK });
