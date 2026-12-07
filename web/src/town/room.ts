import { STATIONS, type Station } from "../../../server/types.ts";
import { GOLD } from "./colours.ts";
import { TONES } from "./kit/clay.tsx";
import { DOOR, FRONT, ROOM, STOOL_GAP, STOOLS, leadSpot, placeOf, wallOf, type InPlaced } from "./interior.ts";
import { sitsAt } from "./lead-places.ts";
import type { Spot } from "./layout.ts";
import { PartList, type Part } from "./parts.tsx";

/**
 * A house's room as the town's instanced parts, in the room's frame (`interior.ts`): the floorboards, the tall front wall
 * with its timbers and round window, the low side walls, the open door, each lead's desk, and the five stations' furniture
 * with their stools behind it, on the wall side, so from the king's place each worker shows over its work. The board is drawn
 * apart (`boardParts`), with its pieces.
 */

/** How tall the front wall behind the board is, and the side walls, which stay low so the room can be seen into. */
export const WALL_HEIGHT = 6.2;
export const SIDE_WALL_HEIGHT = 1.6;
/** How high a stool's seat is. */
export const SEAT = 0.42;

const WOOD = "#a5805e";
const DARK = "#6b5444";
const PALE = "#d9b98a";
/** How far a station's furniture stands from its stools, toward the aisle, and how long it runs along the wall: a little past its end stools. */
const REACH = 0.7;
const LENGTH = (STOOLS - 1) * STOOL_GAP + 0.3;
/** Where a lead's desk stands, behind a front lead's place, and how wide and deep it is: two front leads' desks stand side by side. */
export const DESK_BEHIND = 0.55;
export const DESK = { width: 0.7, depth: 0.45 };
/** How far each station's furniture reaches from its middle toward and away from its wall, and how tall it stands. */
const HALF_DEPTH: Record<Station, number> = { bench: 0.24, "test-bench": 0.24, bookshelf: 0.2, inspection: 0.3, planning: 0.4 };
const HEIGHT: Record<Station, number> = { bench: 0.66, "test-bench": 0.87, bookshelf: 1.07, inspection: 1.12, planning: 0.82 };

/** A three-legged stool, its seat `SEAT` high, in `l`'s frame. */
function stool(l: PartList) {
  l.put("cyl", [0, SEAT - 0.03, 0], { s: [0.36, 0.06, 0.36], c: WOOD });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    l.put("box", [Math.cos(a) * 0.12, (SEAT - 0.05) / 2, Math.sin(a) * 0.12], { r: [Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15], s: [0.04, SEAT - 0.05, 0.04], c: DARK });
  }
}

/**
 * Each station's furniture, built along x (`LENGTH` long) with +z toward the aisle, away from its workers: a workbench with a
 * plank, vices and a crate; a white test bench with racks of jars; a low bookcase open on both sides; an inspection stand with
 * a slanted desk and a lamp with a glass; an oval planning table with a map and pins, one in the project's `colour`.
 */
const FURNITURE: Record<Station, (l: PartList, colour: string) => void> = {
  bench(l) {
    l.put("box", [0, 0.52, 0], { s: [LENGTH, 0.09, 0.48], c: WOOD });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) l.put("box", [sx * (LENGTH / 2 - 0.08), 0.24, sz * 0.18], { s: [0.08, 0.48, 0.08], c: DARK });
    l.put("box", [-0.2, 0.59, 0], { s: [0.7, 0.05, 0.16], c: PALE });
    for (const x of [-LENGTH / 2 + 0.1, LENGTH / 2 - 0.1]) l.put("box", [x, 0.6, 0.17], { s: [0.12, 0.1, 0.12], c: TONES.charcoal });
    l.put("box", [0.3, 0.15, 0.06], { s: [0.34, 0.28, 0.3], c: "#c9a27a" });
  },
  "test-bench"(l) {
    l.put("box", [0, 0.52, 0], { s: [LENGTH, 0.08, 0.48], c: TONES.white });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) l.put("box", [sx * (LENGTH / 2 - 0.08), 0.24, sz * 0.18], { s: [0.07, 0.48, 0.07], c: TONES.silver });
    // Two racks of jars in soft colours, never red or green: no test result is known.
    for (const rx of [-0.3, 0.3]) {
      l.put("box", [rx, 0.6, 0.1], { s: [0.5, 0.07, 0.14], c: WOOD });
      ["#9ccfe0", "#f6e3a1", "#c9b6e4", "#9ccfe0"].forEach((c, i) => {
        l.put("cyl", [rx - 0.18 + i * 0.12, 0.72, 0.1], { s: [0.08, 0.22, 0.08], c });
        l.put("cyl", [rx - 0.18 + i * 0.12, 0.85, 0.1], { s: [0.085, 0.04, 0.085], c: TONES.charcoal });
      });
    }
    l.put("box", [0, 0.565, -0.1], { s: [0.32, 0.02, 0.24], c: TONES.paper });
  },
  bookshelf(l) {
    // Low enough that its readers' heads show over it, and with no back, so its books show from the room too.
    const [h, d, shelves] = [1.07, 0.36, 3];
    for (const sx of [-1, 1]) l.put("box", [sx * (LENGTH / 2 - 0.03), h / 2, 0], { s: [0.06, h, d], c: WOOD });
    const books = ["#c94f4f", "#6d9dc5", "#e8d3a9", "#81b29a", "#b48ead", "#d4a373", "#4a4652"];
    for (let shelf = 0; shelf <= shelves; shelf++) {
      const y = 0.06 + shelf * 0.33;
      l.put("box", [0, y, 0], { s: [LENGTH - 0.08, 0.04, d], c: WOOD });
      if (shelf === shelves) continue;
      // A row of books of varied height, with a gap where one has been taken out.
      let x = -LENGTH / 2 + 0.1;
      for (let k = 0; x < LENGTH / 2 - 0.12; k++) {
        const [w, tall] = [0.07 + ((k * 7 + shelf * 3) % 4) * 0.015, 0.2 + ((k * 5 + shelf) % 3) * 0.035];
        if ((k + shelf * 2) % 9 !== 4) l.put("box", [x + w / 2, y + 0.02 + tall / 2, 0.02], { s: [w, tall, 0.24], c: books[(k + shelf * 3) % books.length] });
        x += w + 0.012;
      }
    }
  },
  inspection(l) {
    l.put("box", [0, 0.06, 0], { s: [LENGTH, 0.12, 0.6], c: "#c9c2b6" });
    for (const x of [-0.45, 0.45]) l.put("cyl", [x, 0.36, 0], { s: [0.12, 0.5, 0.12], c: DARK });
    l.put("box", [0, 0.63, 0], { r: [0.4, 0, 0], s: [LENGTH - 0.2, 0.06, 0.46], c: WOOD });
    for (const x of [-0.4, 0.35]) l.put("box", [x, 0.67, -0.01], { r: [0.4, 0, 0], s: [0.36, 0.015, 0.28], c: TONES.white });
    l.put("cyl", [0.62, 0.62, 0.12], { s: [0.035, 1.0, 0.035], c: TONES.charcoal });
    l.put("box", [0.47, 1.1, 0.04], { r: [0, 0, 0.5], s: [0.34, 0.035, 0.035], c: TONES.charcoal });
    l.put("cyl", [0.32, 1.0, -0.04], { r: [0.9 - Math.PI / 2, 0, 0], s: [0.3, 0.03, 0.3], c: GOLD });
    l.put("pane", [0.32, 1.0, -0.04], { r: [0.9, 0, 0], s: [0.22, 0.22, 0.015] });
  },
  planning(l, colour) {
    l.put("cyl", [0, 0.55, 0], { s: [LENGTH, 0.06, 2 * HALF_DEPTH.planning], c: TONES.wood });
    for (const x of [-0.45, 0.45]) {
      l.put("cyl", [x, 0.27, 0], { s: [0.12, 0.52, 0.12], c: DARK });
      l.put("cyl", [x, 0.03, 0], { s: [0.4, 0.05, 0.4], c: DARK });
    }
    l.put("box", [0, 0.59, 0], { r: [0, 0.08, 0], s: [1.0, 0.015, 0.55], c: TONES.paper });
    for (const [c, x, z] of [[colour, -0.25, 0.05], ["#81b29a", 0.2, -0.1], ["#6d9dc5", 0.1, 0.14]] as const) l.put("sph", [x, 0.62, z], { s: [0.07, 0.05, 0.07], c });
    l.put("cyl", [0.6, 0.66, 0.25], { s: [0.06, 0.16, 0.06], c: TONES.white });
    l.put("cone", [0.6, 0.74, 0.25], { s: [0.03, 0.06, 0.03], c: GOLD });
  },
};

/** A lead's writing desk, `DESK` big, its front toward +z in the project's `colour`, with a sheet, an inkpot and a quill. */
function desk(l: PartList, colour: string) {
  const [w, d] = [DESK.width, DESK.depth];
  l.put("box", [0, 0.57, 0], { s: [w, 0.06, d], c: TONES.wood });
  for (const sx of [-1, 1]) l.put("box", [sx * (w / 2 - 0.05), 0.27, 0], { s: [0.07, 0.54, d - 0.05], c: TONES.wood });
  l.put("box", [0, 0.36, d / 2 - 0.03], { s: [w - 0.17, 0.36, 0.04], c: colour });
  l.put("box", [0.08, 0.61, 0.02], { r: [0, 0.2, 0], s: [0.28, 0.02, 0.2], c: TONES.paper });
  l.put("cyl", [-0.2, 0.64, -0.08], { s: [0.08, 0.09, 0.08], c: TONES.charcoal });
  l.put("cone", [-0.17, 0.66, -0.08], { r: [0, 0, -0.3], s: [0.025, 0.28, 0.025], c: TONES.white });
}

/** Where each lead's desk stands: behind the desk place (`leadSpot`) of each of the house's leads in the front row, wherever the lead stands. */
export const deskSpots = (placed: InPlaced[]): Spot[] =>
  placed.flatMap((p) => (p.kind === "lead" ? [p] : [])).flatMap((_, i) => (leadSpot(i).z === FRONT.z ? [{ x: leadSpot(i).x, z: leadSpot(i).z - DESK_BEHIND }] : []));

/** Where a stool stands for a lead: at the place of each lead that sits (`sitsAt`: it rests at its desk). */
export const stoolSpots = (placed: InPlaced[]): Spot[] => placed.flatMap((p) => (p.kind === "lead" && sitsAt(p) ? [p.at] : []));

/** The room's fixed parts for a house in `colour` with a desk at each of `desks` and a stool at each of `stools`. */
export function roomParts(colour: string, desks: Spot[], stools: Spot[]): Part[] {
  const { minX, maxX, minZ, maxZ } = ROOM;
  const [width, middleZ] = [maxX - minX, (minZ + maxZ) / 2];
  const l = new PartList().at(0, 0, 0);
  l.put("box", [0, -0.15, middleZ], { s: [width, 0.2, maxZ - minZ], c: TONES.soil });
  const boards = 13;
  for (let k = 0; k < boards; k++) l.put("box", [minX + (k + 0.5) * (width / boards), -0.025, middleZ], { s: [width / boards - 0.02, 0.05, maxZ - minZ], c: k % 2 ? "#dcc49a" : "#d4b98c" });
  // The front wall, tall, with the house's timbers: two posts, a beam over the board and a round window in the gable.
  l.put("box", [0, WALL_HEIGHT / 2, minZ - 0.15], { s: [width + 0.6, WALL_HEIGHT, 0.3], c: TONES.stone });
  for (const x of [minX + 0.1, maxX - 0.1]) l.put("box", [x, WALL_HEIGHT / 2, minZ + 0.02], { s: [0.22, WALL_HEIGHT, 0.14], c: DARK });
  l.put("box", [0, 4.85, minZ + 0.02], { s: [width + 0.2, 0.24, 0.16], c: DARK });
  l.put("cyl", [0, 5.6, minZ + 0.01], { r: [Math.PI / 2, 0, 0], s: [0.9, 0.12, 0.9], c: DARK });
  l.put("cyl", [0, 5.6, minZ + 0.05], { r: [Math.PI / 2, 0, 0], s: [0.7, 0.06, 0.7], c: "#cfe4ee" });
  l.put("box", [0, 5.6, minZ + 0.09], { s: [0.06, 0.7, 0.03], c: DARK });
  l.put("box", [0, 5.6, minZ + 0.09], { s: [0.7, 0.06, 0.03], c: DARK });
  // The low side walls, the right one open at the door, which stands ajar.
  for (const x of [minX - 0.15, maxX + 0.15]) {
    const gap = x > 0 ? [DOOR.z - 0.6, DOOR.z + 0.6] : [maxZ, maxZ];
    for (const [z0, z1] of [[minZ, gap[0]], [gap[1], maxZ]]) {
      if (z1 > z0) l.put("box", [x, SIDE_WALL_HEIGHT / 2, (z0 + z1) / 2], { s: [0.3, SIDE_WALL_HEIGHT, z1 - z0], c: TONES.stone });
    }
  }
  l.at(maxX + 0.1, 0, DOOR.z - 0.55, -1.15).put("box", [0, 0.6, 0.45], { s: [0.06, 1.2, 0.9], c: TONES.wood });
  for (const { x, z } of desks) desk(l.at(x, 0, z), colour);
  for (const { x, z } of stools) stool(l.at(x, 0, z));
  for (const station of STATIONS) {
    const { x0, x1, z0, z1 } = furnitureOf(station);
    // Turned so its workers, on the wall side, face it and the room: its +z runs toward the aisle and its length along the wall.
    FURNITURE[station](l.at((x0 + x1) / 2, 0, (z0 + z1) / 2, (-wallOf(station) * Math.PI) / 2), colour);
    for (let i = 0; i < STOOLS; i++) {
      const { x, z } = placeOf(station, i).at;
      stool(l.at(x, 0, z));
    }
  }
  return l.parts;
}

/**
 * The ground `station`'s furniture covers, in the room's frame, and how tall it stands: `REACH` from its stools toward the
 * aisle, along its wall from a little before its first stool to a little past its last.
 */
export function furnitureOf(station: Station): { x0: number; x1: number; z0: number; z1: number; height: number } {
  const [first, last] = [placeOf(station, 0).at, placeOf(station, STOOLS - 1).at];
  const [x, z] = [first.x - wallOf(station) * REACH, (first.z + last.z) / 2];
  return { x0: x - HALF_DEPTH[station], x1: x + HALF_DEPTH[station], z0: z - LENGTH / 2, z1: z + LENGTH / 2, height: HEIGHT[station] };
}
