import { WALK_SPEED } from "./folk.ts";
import type { Spot } from "./layout.ts";
import { leadRoute } from "./room-walks.ts";
import { routeLength } from "./walk.ts";

/**
 * A lead's draw: when its own phase changes to another step it walks to the board's edge, draws the step on there for `DRAW_MS`
 * and walks back. The times are worked out from the routes' lengths at the walk speed, so the pure model knows when the lead
 * arrives, leaves and is back, as the room's walks (`leadRoute`, `WALK_SPEED`) will show it. Pure.
 */

/** Where a lead stands to draw on the board: just left of its left end, in front of the ledge and clear of the first desks' leads. */
export const BOARD_EDGE: Spot = { x: -3.65, z: -3.45 };
/** How long the next leg of the trail takes to draw itself on, once the lead is at the board, in milliseconds. */
export const DRAW_MS = 1500;

/** The three parts of a draw: walking there, drawing, walking back. */
export type DrawPart = "to" | "at" | "back";
/** A draw's times, in ms since 1970: when the lead reaches the board, when it leaves it and when it is back at its place; and the part it is in as of the last time the room was worked out. */
export type Draw = { drawAt: number; leaves: number; backAt: number; part: DrawPart };

/** How long a lead takes to walk from `a` to `b` along its lane, in milliseconds. */
const walkMs = (a: Spot, b: Spot): number => (routeLength(leadRoute(a, b)) / WALK_SPEED) * 1000;

/** The draw of a lead standing at `home`, starting at `start`. */
export function drawFrom(home: Spot, start: number): Draw {
  const drawAt = start + walkMs(home, BOARD_EDGE);
  const leaves = drawAt + DRAW_MS;
  return { drawAt, leaves, backAt: leaves + walkMs(BOARD_EDGE, home), part: "to" };
}

/** The part of `draw` it is in at `now`: the first whose end is after `now`; `back` until it is over. */
export const partAt = (draw: Draw, now: number): DrawPart => (now < draw.drawAt ? "to" : now < draw.leaves ? "at" : "back");

/** When `draw`'s part ends, the moment the room next changes for it. */
export const partEnd = (draw: Draw): number => (draw.part === "to" ? draw.drawAt : draw.part === "at" ? draw.leaves : draw.backAt);
