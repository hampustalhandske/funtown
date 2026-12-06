import { BOARD, BOARD_HEIGHT, BOARD_SIZE, FACE_Z, LEDGE_TOP, LEDGE_Z } from "./interior.ts";
import { GOLD, QUEEN_TEAL, RED } from "./colours.ts";
import { PartList, type Part, type Vec } from "./parts.tsx";
import { Matrix4 } from "three";
import { TONES } from "./kit/clay.tsx";
import { pressAt, PIECE_SCALE } from "./board-press.ts";
import { FACE, type Picture, type Coin, type Point } from "./trail.ts";

/**
 * The board's clay magnets and coins as the town's part kinds (so instances, never meshes), placed in the room's frame from
 * the trail model's face coordinates: the lead's cap, the crown, the open PRs' coins, and the chest with its heap of merged
 * coins. Pure.
 */

const GOLD_DARK = "#c9962e";
const NAVY = "#2f3346";
const WOOD_DARK = "#8a5a3a";
const LID = "#7a4d30";
/** A disc lying on the board's face, its axis turned toward the room. */
const FLAT: Vec = [Math.PI / 2, 0, 0];

/** The face's world size of one pixel, across and down. */
const PIXEL = { x: BOARD_SIZE.width / FACE.width, y: BOARD_SIZE.height / FACE.height };

/** Where the face point `p` (the trail model's pixels) is in the room, on the painted face's plane. */
export function faceToWorld(p: Point): Vec {
  return [BOARD.x + (p.x - FACE.width / 2) * PIXEL.x, BOARD_HEIGHT - (p.y - FACE.height / 2) * PIXEL.y, BOARD.z + FACE_Z];
}

/** Where `x` across the face is along the ledge's top: the room's x, the ledge's top and the middle of its depth. */
const ledgeAt = (x: number): Vec => [faceToWorld({ x, y: 0 })[0], LEDGE_TOP, LEDGE_Z];

/** The middle of `coin`'s disc in the room: on the face (on the shrunk picture when `pressed`), or standing on the ledge leaning on the board. */
export function coinAt(coin: Coin, pressed = false): Vec {
  if (coin.on === "face") return faceToWorld(pressed ? pressAt(coin) : coin);
  const [x, y, z] = ledgeAt(coin.x);
  return [x, y + 0.2, z - 0.1];
}

/** The lead's captain's cap, upright on the face at `at`: white crown, dark band and peak, gold badge, the project's colour behind. */
function capOnFace(list: PartList, [x, y, z]: Vec, colour: string) {
  list.put("cyl", [x, y - 0.04, z + 0.16], { s: [0.4, 0.12, 0.4], c: NAVY });
  list.put("cyl", [x, y + 0.07, z + 0.16], { r: [-0.25, 0, 0], s: [0.54, 0.12, 0.5], c: TONES.white });
  list.put("sph", [x, y - 0.1, z + 0.33], { s: [0.32, 0.05, 0.2], c: NAVY });
  list.put("sph", [x, y - 0.01, z + 0.36], { s: [0.09, 0.09, 0.05], c: GOLD });
  list.put("cyl", [x, y - 0.04, z + 0.02], { r: FLAT, s: [0.3, 0.06, 0.3], c: colour });
}

/** The cap parked upright on the ledge at `x`: nothing on the board for it to mark. */
function capParked(list: PartList, x: number) {
  const [lx, y, z] = ledgeAt(x);
  list.put("cyl", [lx, y + 0.06, z], { s: [0.4, 0.12, 0.4], c: NAVY });
  list.put("cyl", [lx, y + 0.16, z], { s: [0.54, 0.1, 0.54], c: TONES.white });
  list.put("sph", [lx, y + 0.02, z + 0.2], { s: [0.32, 0.04, 0.2], c: NAVY });
  list.put("sph", [lx, y + 0.07, z + 0.2], { s: [0.08, 0.08, 0.05], c: GOLD });
}

/** The cap fallen off the board and lying on the ledge at `x`: nobody has moved it for days. */
function capFallen(list: PartList, x: number) {
  const [lx, ly, z] = ledgeAt(x);
  const y = ly + 0.1;
  list.put("cyl", [lx, y, z], { r: [0, 0, 1.25], s: [0.4, 0.12, 0.4], c: NAVY });
  list.put("cyl", [lx + 0.1, y + 0.03, z], { r: [0, 0, 1.0], s: [0.54, 0.12, 0.5], c: TONES.white });
  list.put("sph", [lx - 0.08, y - 0.08, z + 0.1], { s: [0.3, 0.05, 0.2], c: NAVY });
}

/** How far above its place the crown hovers, so it sits over the cap on the same stop instead of hiding it. */
export const CROWN_LIFT = 0.24;
/** How far the crown's points reach above its band's middle, and how far below the face's top edge they stay (the camera looks up at them). */
const CROWN_POINTS = 0.24;
const CROWN_CLEAR = 0.15;
const FACE_TOP = BOARD_HEIGHT + BOARD_SIZE.height / 2;

/**
 * The gold crown magnet on the face just above `at`: a band, five points and a red jewel. Drawn `scale` times its size about
 * `at`, it hovers lower near the board's top edge, so its points stay on the face.
 */
function crownOnFace(list: PartList, [x, lowY, z]: Vec, scale: number) {
  const y = lowY + Math.min(CROWN_LIFT, (FACE_TOP - CROWN_CLEAR - lowY) / scale - CROWN_POINTS);
  list.put("cyl", [x, y, z + 0.2], { s: [0.42, 0.16, 0.42], c: GOLD });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 5;
    list.put("cone", [x + Math.sin(a) * 0.17, y + 0.07, z + 0.2 + Math.cos(a) * 0.17], { s: [0.09, 0.17, 0.09], c: GOLD });
  }
  list.put("sph", [x, y, z + 0.41], { s: [0.08, 0.08, 0.05], c: RED });
}

/** An open PR's coin: a rim in its check colour round a gold disc, with the Queen's teal seal at its upper right while her review is ready. */
function coinOf(list: PartList, coin: Coin, pressed: boolean) {
  const [x, y, z] = coinAt(coin, pressed);
  const tilt: Vec = coin.on === "face" ? FLAT : [Math.PI / 2 - 0.15, 0, 0];
  const front = 0.04;
  list.put("cyl", [x, y, z], { r: tilt, s: [0.38, 0.05, 0.38], c: coin.rim });
  list.put("cyl", [x, y, z + front], { r: tilt, s: [0.25, 0.05, 0.25], c: GOLD });
  list.put("cyl", [x, y, z + front + 0.03], { r: tilt, s: [0.15, 0.02, 0.15], c: GOLD_DARK });
  if (coin.seal) list.put("cyl", [x + 0.12, y + 0.12, z + front + 0.08], { r: tilt, s: [0.11, 0.04, 0.11], c: QUEEN_TEAL });
}

/** The open chest standing on the ledge at `x`, its heap's coins not included. */
function chestOf(list: PartList, x: number) {
  const [cx, top, z] = ledgeAt(x);
  const [w, h, d] = [0.7, 0.3, 0.32];
  list.put("box", [cx, top + h / 2, z], { s: [w, h, d], c: WOOD_DARK });
  for (const dx of [-0.24, 0.24]) list.put("box", [cx + dx, top + h / 2, z + 0.005], { s: [0.05, h + 0.01, d + 0.01], c: GOLD_DARK });
  list.put("box", [cx, top + h + 0.17, z - d / 2 - 0.02], { r: [-0.35, 0, 0], s: [w, 0.34, 0.06], c: LID });
  list.put("box", [cx, top + h * 0.55, z + d / 2 + 0.01], { s: [0.09, 0.1, 0.03], c: GOLD });
}

/** `count` flat gold coins heaped in the chest at `x`: dropped in a ring that narrows as it rises. */
function heapOf(list: PartList, x: number, count: number) {
  const [cx, top, z] = ledgeAt(x);
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const k = Math.sqrt((i + 0.5) / 40);
    const [dx, dz, dy] = [Math.cos(a) * (1 - k) * 0.7 * 0.9 * 0.45, Math.sin(a) * (1 - k) * 0.1, k * 0.2 + (i % 3) * 0.01];
    list.put("cyl", [cx + dx, top + 0.26 + dy, z + dz], { r: [Math.sin(i) * 0.3, 0, Math.cos(i * 1.7) * 0.3], s: [0.17, 0.035, 0.17], c: i % 3 ? GOLD : GOLD_DARK });
  }
}

/** The board's pieces by what they are, so each can be found (and tested) alone. */
export type Pieces = Record<"cap" | "crown" | "coins" | "chest" | "heap", Part[]>;

/** `parts` shrunk by `PIECE_SCALE` about `anchor`, the point on the face they mark. */
function shrunk(parts: Part[], anchor: Vec): Part[] {
  const [x, y, z] = anchor;
  const about = new Matrix4().makeTranslation(x, y, z).multiply(new Matrix4().makeScale(PIECE_SCALE, PIECE_SCALE, PIECE_SCALE)).multiply(new Matrix4().makeTranslation(-x, -y, -z));
  return parts.map((p) => ({ ...p, matrix: about.clone().multiply(p.matrix) }));
}

/**
 * Every clay piece `board` calls for, in the room's frame: the cap (on its stop, upright on the ledge, or fallen), the crown
 * when the model puts one, a coin for each open PR the model draws, the chest and its merged coins (none while the count is
 * unread). Coins and the chest are as bright on an old file as on a fresh one. `pressed`: the pieces on the face move onto
 * the shrunk picture and shrink with it; the ones on the ledge stay.
 */
export function piecesOf(board: Picture, pressed = false): Pieces {
  const by = (draw: (list: PartList) => void) => {
    const list = new PartList().at(0, 0, 0);
    draw(list);
    return list.parts;
  };
  /** The parts `draw` makes for a piece on the face at `at`, which is where they are shrunk about when pressed. */
  const onFace = (at: Point, draw: (list: PartList, anchor: Vec) => void) => {
    const anchor = faceToWorld(pressed ? pressAt(at) : at);
    const parts = by((l) => draw(l, anchor));
    return pressed ? shrunk(parts, anchor) : parts;
  };
  const { cap } = board;
  return {
    cap: cap.on === "stop" ? onFace(cap, (l, at) => capOnFace(l, at, board.colour)) : by((l) => (cap.fallen ? capFallen(l, cap.x) : capParked(l, cap.x))),
    crown: board.crown ? onFace(board.crown, (l, at) => crownOnFace(l, at, pressed ? PIECE_SCALE : 1)) : [],
    coins: board.coins.flatMap((c) => (c.on === "face" ? onFace(c, (l) => coinOf(l, c, pressed)) : by((l) => coinOf(l, c, false)))),
    chest: by((l) => chestOf(l, board.chest.x)),
    heap: by((l) => heapOf(l, board.chest.x, board.chest.coins)),
  };
}
