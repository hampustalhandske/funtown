import { Vector3 } from "three";
import { kingsView } from "../../web/src/town/view.ts";
import { BOARD, BOARD_HEIGHT, BOARD_SIZE } from "../../web/src/town/interior.ts";
import type { Spot } from "../../web/src/town/layout.ts";

/** The king's camera as the town tests see the room: where points land in a window, and who covers whom. */

export type Box = { left: number; right: number; top: number; bottom: number };
/** Where `points` land in a `width` by `height` window (1440 by 900 unless given) from the king's place: their box, in pixels from its left and top. */
export const onScreen = (points: Vector3[], width = 1440, height = 900): Box => {
  const { camera } = kingsView(width / height);
  const px = points.map((p) => p.clone().project(camera)).map((v) => ({ x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height }));
  return { left: Math.min(...px.map((p) => p.x)), right: Math.max(...px.map((p) => p.x)), top: Math.min(...px.map((p) => p.y)), bottom: Math.max(...px.map((p) => p.y)) };
};
/** A figure's size: about 0.6 across, a lead's head 1.45 up, a seated worker's its stool's seat and a tall animal, a standing worker's 1.5. */
export const RADIUS = 0.3;
/** The box of a figure standing on `at`, `tall` high, round as its body is, in a `width` by `height` window. */
export const figureBox = (at: Spot, tall: number, width = 1440, height = 900): Box =>
  onScreen([0, tall].flatMap((y) => Array.from({ length: 8 }, (_, k) => new Vector3(at.x + RADIUS * Math.cos((k * Math.PI) / 4), y, at.z + RADIUS * Math.sin((k * Math.PI) / 4)))), width, height);
/** How far `at`, `y` up, is from the king's camera at 1440 by 900: the nearer figure is drawn in front. */
export const depthOf = (at: Spot, y: number) => kingsView(1440 / 900).camera.position.distanceTo(new Vector3(at.x, y, at.z));
/** The share of box `a` that `boxes` cover together, sampled on a 40 by 40 grid. */
export const coveredBy = (a: Box, boxes: Box[]) => {
  let hit = 0;
  for (let i = 0; i < 40; i++) {
    for (let j = 0; j < 40; j++) {
      const [x, y] = [a.left + ((i + 0.5) / 40) * (a.right - a.left), a.top + ((j + 0.5) / 40) * (a.bottom - a.top)];
      if (boxes.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)) hit++;
    }
  }
  return hit / 1600;
};
/** How many of the board's face's points (a grid of 25 by 13 over the whole face) fall inside `box` from the king's place at 1440 by 900. */
export const boardFaceUnder = (box: Box): number => {
  const { camera } = kingsView(1440 / 900);
  let hit = 0;
  for (let i = 0; i <= 24; i++) {
    for (let j = 0; j <= 12; j++) {
      const p = new Vector3(BOARD.x + (i / 12 - 1) * (BOARD_SIZE.width / 2), BOARD_HEIGHT + (j / 6 - 1) * (BOARD_SIZE.height / 2), BOARD.z).project(camera);
      const [x, y] = [((p.x + 1) / 2) * 1440, ((1 - p.y) / 2) * 900];
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) hit++;
    }
  }
  return hit;
};
export const inside = (b: Box, width: number, height: number) => b.left >= 0 && b.right <= width && b.top >= 0 && b.bottom <= height;
