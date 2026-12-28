import { PerspectiveCamera, Vector3 } from "three";
import { CASTLE_HEIGHT } from "./castle.ts";
import { CASTLE, castleAt, HILL } from "./hill.ts";
import { STATIONS } from "../../../server/types.ts";
import { BOARD, BOARD_HEIGHT, BOARD_SIZE, LEDGE, STOOLS, leadSpot, placeOf, standingRoom } from "./interior.ts";
import { TOWN_CAMERA } from "./island.ts";
import type { Placed } from "./layout.ts";

/** Where the camera stands, what it takes in, what is sharp and how far off the haze starts. Pure. */

export const FOV = 40;
/** The height of the point the camera looks at. */
const AIM = 0.6;
/** The tilt-shift's sharp band: its middle and half-height as shares of the screen's height from the bottom. Every house of the default view is in it. */
export const FOCUS = { middle: 0.46, band: 0.34 };

/**
 * Where the camera looks from, for a window of the given aspect: in front of the scene, `rise` up for each unit back, a
 * little to the right; steeper the narrower the window, so a tall window's height fills too.
 */
const directionFor = (aspect: number, rise: number) => new Vector3(TOWN_CAMERA.x, rise + 2 * Math.max(0, 1 - aspect), TOWN_CAMERA.z).normalize();

/**
 * A scene's extent on the ground, with the points above it that must stay in view, how much of the window it may fill, how
 * steeply the camera looks down at it (`rise`, 0.62 unless given) and a key that changes only when the extent does.
 */
export type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number; tops: [number, number, number][]; margin: [number, number]; rise?: number; key: string };

/** A camera that fits `b` in a window of the given aspect, with a margin, and the point it looks at. */
export function viewOf(b: Bounds, aspect: number): { camera: PerspectiveCamera; target: Vector3 } {
  const camera = new PerspectiveCamera(FOV, aspect);
  const target = new Vector3((b.minX + b.maxX) / 2, AIM, (b.minZ + b.maxZ) / 2);
  // The ground's corners and the points above it.
  const corners = [
    [b.minX, 0, b.minZ], [b.maxX, 0, b.minZ], [b.minX, 0, b.maxZ], [b.maxX, 0, b.maxZ], ...b.tops,
  ].map(([x, y, z]) => new Vector3(x, y, z));
  const direction = directionFor(aspect, b.rise ?? 0.62);
  const standAt = (distance: number) => {
    camera.position.copy(direction).multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  };
  let [near, far] = [1, 400];
  for (let i = 0; i < 32; i++) {
    const d = (near + far) / 2;
    standAt(d);
    const inside = corners.every((c) => {
      const v = c.clone().project(camera);
      return Math.abs(v.x) <= b.margin[0] && Math.abs(v.y) <= b.margin[1];
    });
    if (inside) far = d;
    else near = d;
  }
  standAt(far);
  return { camera, target };
}

/** The board's frame and ledge, as the corners a camera at the board must keep in view: the frame's top corners and the ledge's foot corners. */
function boardCorners(): Vector3[] {
  const [halfW, halfH] = [BOARD_SIZE.width / 2 + 0.13, BOARD_SIZE.height / 2 + 0.13];
  const ledgeY = BOARD_HEIGHT - BOARD_SIZE.height / 2 - LEDGE.drop - 0.2;
  return [
    [-1, BOARD_HEIGHT + halfH, 0], [1, BOARD_HEIGHT + halfH, 0], [-1, ledgeY, LEDGE.depth], [1, ledgeY, LEDGE.depth],
  ].map(([sx, y, depth]) => new Vector3(BOARD.x + sx * halfW, y, BOARD.z + depth));
}

/**
 * The points of the room's first leads and of every station's stools and first standing places that a camera at the king's
 * place must keep in view: each figure's foot and head, round its middle. A seated worker's head is its stool's seat and a
 * tall animal up, about 1.9; a standing one's or a lead's about 1.5.
 */
function roomPlaces(): Vector3[] {
  const figure = (x: number, z: number, top: number) =>
    [0, top].flatMap((y) => Array.from({ length: 8 }, (_, k) => new Vector3(x + 0.3 * Math.cos((k * Math.PI) / 4), y, z + 0.3 * Math.sin((k * Math.PI) / 4))));
  const leads = [0, 1, 2].flatMap((i) => figure(leadSpot(i).x, leadSpot(i).z, 1.5));
  const workers = STATIONS.flatMap((station) =>
    Array.from({ length: STOOLS + standingRoom(station) }, (_, i) => placeOf(station, i)).flatMap(({ at, standing }) => figure(at.x, at.z, standing ? 1.5 : 1.92)));
  return [...leads, ...workers];
}

/** What a camera fits: `points`, each within `margin` (shares of the window's half width and half height). */
type Fit = { points: Vector3[]; margin: [number, number] };

/**
 * A camera looking at `aim` (a point relative to the board's foot-line on the floor) from `eye` (the same), which steps back
 * along its line of sight, never nearer, until every point of `fits` is inside its margin.
 */
function fitBoard(aspect: number, eye: Vector3, aim: Vector3, fits: Fit[]): { camera: PerspectiveCamera; target: Vector3 } {
  const camera = new PerspectiveCamera(FOV, aspect);
  const base = new Vector3(BOARD.x, 0, BOARD.z);
  const target = base.clone().add(aim);
  const back = base.clone().add(eye).sub(target);
  const standAt = (scale: number) => {
    camera.position.copy(back).multiplyScalar(scale).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  };
  let [near, far] = [1, 64];
  for (let i = 0; i < 32; i++) {
    const mid = (near + far) / 2;
    standAt(mid);
    const inside = fits.every(({ points, margin }) => points.every((c) => {
      const v = c.clone().project(camera);
      return Math.abs(v.x) <= margin[0] && Math.abs(v.y) <= margin[1];
    }));
    if (inside) far = mid;
    else near = mid;
  }
  standAt(far);
  return { camera, target };
}

/** The king's eye, from the board's foot-line on the floor: a little right of its middle, 3.7 up and 13.9 in front of it, looking at the point just under its middle. */
const KING_EYE = new Vector3(0.8, 3.7, 13.9);
const KING_AIM = new Vector3(0, 1.95, 0.6);
/** How much of the window the board's frame and ledge may fill, across and up, and the room's places (`roomPlaces`): all of it but a hair. */
const KING_MARGIN: [number, number] = [0.94, 0.92];
const PLACES_MARGIN: [number, number] = [0.995, 0.995];
const KING_FITS: Fit[] = [{ points: boardCorners(), margin: KING_MARGIN }, { points: roomPlaces(), margin: PLACES_MARGIN }];

/**
 * The camera at the king's place, just behind and above the king at the back of the aisle, fixed relative to the board
 * (about 630 px of it across a 1440 by 900 window, where every station is in view); in a narrower window it steps back along
 * its line of sight until the board's frame and ledge fit with a margin, and the first leads and every station's stools and
 * first standing places are in view.
 */
export const kingsView = (aspect: number) => fitBoard(aspect, KING_EYE, KING_AIM, KING_FITS);

/** The pressed board's eye, close in front of the board a little right of its middle (the king stands to its right), and what it looks at. */
const BOARD_EYE = new Vector3(0.15, 2.6, 5.8);
const BOARD_AIM = new Vector3(0, 2.4, 0);
/** The ledge juts toward the camera, so its tips are the widest thing on screen: they may touch the window's edge, which keeps the face wide enough to read. */
const BOARD_MARGIN: [number, number] = [1.02, 0.94];

/**
 * The camera after the press, close at the board: the board's face about 1,280 px wide in a 1440 by 900 window, so the
 * smallest pressed word (24 canvas px) is at least 15 px on screen; in a narrower window it steps back until the board's
 * frame and ledge fit.
 */
export const boardView = (aspect: number) => fitBoard(aspect, BOARD_EYE, BOARD_AIM, [{ points: boardCorners(), margin: BOARD_MARGIN }]);

/** How far a camera `height` up is from the ground it looks at, its view falling by `fall` (negative) for each unit along it. */
export const groundDistance = (height: number, fall: number) => (height - AIM) / Math.max(0.05, -fall);

/** Where the haze starts and where it has covered everything, for a camera `distance` from the ground it looks at: further off the further back it stands. */
export const hazeFor = (distance: number): [near: number, far: number] => [1.28 * distance, 4.4 * distance];

/** The ground the camera always takes in: the village round the square, the harbour and the castle on its hill. */
const VILLAGE = { minX: -6, maxX: 15, minZ: CASTLE.z - 3, maxZ: 11 };

/** The ground everything in `placed` needs, the village and the castle included, seen from high in front. */
export function boundsOf(placed: Placed[]): Bounds {
  let { minX, maxX, minZ, maxZ } = VILLAGE;
  for (const p of placed) {
    // A signpost stands on its house's lot: it never moves the camera as it comes and goes.
    if (p.kind === "signpost") continue;
    const [w, back, front] = p.kind === "building" ? [2.4, 2, 3.3] : [0.8, 0.8, 0.8];
    minX = Math.min(minX, p.at.x - w);
    maxX = Math.max(maxX, p.at.x + w);
    minZ = Math.min(minZ, p.at.z - back);
    maxZ = Math.max(maxZ, p.at.z + front);
  }
  // The tips of the castle's towers at the back, and a house's height at the front.
  const tops: Bounds["tops"] = [
    ...[-2.3, 2.3].map((u): [number, number, number] => {
      const [x, z] = castleAt(u, -1.4);
      return [x, HILL.top + CASTLE_HEIGHT, z];
    }),
    [minX, 2, maxZ], [maxX, 2, maxZ],
  ];
  return { minX, maxX, minZ, maxZ, tops, margin: [0.92, 0.84], rise: 1, key: [minX, maxX, minZ, maxZ].join() };
}
