import { costumeOf, type FolkHat } from "./folk.ts";
import { DOOR, houseToWorld } from "./houses.ts";
import type { Spot } from "./layout.ts";
import { hatWidth } from "./rig.ts";

/** The places outside a house's door: where its folk stand and its parcels lie. Pure numbers in the house's own frame, and what puts them in the world. */

/** A house's middle on the ground and the way it faces. */
type Frame = { at: Spot; facing: number };
/** The spot `across` and `forward` of a house's middle in its own frame (see `houseToWorld`). */
export const inFront = (lot: Frame, across: number, forward: number): Spot => {
  const { x, z } = houseToWorld(lot, [across, 0, forward]);
  return { x, z };
};

/** The hat of every lead outside a house: the resting, the thrower and the ended. */
export const LEAD_HAT = costumeOf(undefined, true).hat;
/**
 * How far apart the first places outside a house are laid: the captain's cap, the lead's hat, as wide across as `hatWidth`
 * measures it from the hat's own parts, and 0.05 more, so six resting captains fit with no two caps touching. A change to the
 * cap changes this, never a typed number. A wider hat keeps its own room: see `apart`.
 */
export const DOOR_SPACING = hatWidth(LEAD_HAT) + 0.05;
/** Each hat's width, measured once. */
const WIDTHS = new Map<FolkHat, number>();
/** How far apart two figures in a door's first places stand at least: the wider of their two hats, and 0.05, so no two hats touch. */
export const apart = (a: FolkHat, b: FolkHat): number => {
  const width = (hat: FolkHat) => WIDTHS.get(hat) ?? WIDTHS.set(hat, hatWidth(hat)).get(hat)!;
  return Math.max(width(a), width(b)) + 0.05;
};
/** How far in front of the door the strip's two lines are: `NEAR` by the wall, `FAR` out in front, and `MID` halfway. */
const [NEAR, FAR] = [0.25, 0.85];
const MID = (NEAR + FAR) / 2;
/** How far along the strip a place is from the nearest on the other line, so that the two are `DOOR_SPACING` apart. */
const ALONG = Math.sqrt(DOOR_SPACING ** 2 - (FAR - NEAR) ** 2);
/** The across of the strip's place out in front of the door, which the others are laid out from. */
const FRONT = 0.25;
/** A place of the strip, `along` its length from the one in front of the door and on the line `forward`, in the house's frame. */
const strip = (along: number, forward: number): [number, number] => [DOOR.across + FRONT + along, DOOR.forward + forward];

/**
 * The first places outside a house, in its frame (across, forward; see `houseToWorld`): the porch, three side by side by the
 * wall, the first left of the door; the one beyond the porch; the one in front of the door; and the one out beside it.
 */
export const PLACES = {
  porchLeft: strip(-ALONG, NEAR),
  porchMiddle: strip(ALONG, NEAR),
  porchRight: strip(3 * ALONG, NEAR),
  beyond: strip(-ALONG - DOOR_SPACING, NEAR),
  front: strip(0, FAR),
  beside: strip(2 * ALONG, FAR),
} as const;
export type PlaceName = keyof typeof PLACES;

/**
 * The places outside a house, all within the strip of ground in front of the door that is dry and on its own lot at every lot
 * of the ring: about 3.7 wide and 0.7 deep, so its `PLACES` zigzag between its two lines, `ALONG` further along from each to the
 * next, which keeps every two at least `DOOR_SPACING` apart. Each figure takes the first free place of its own order that is
 * `apart` from everyone in the first places already: the stuck the one in front of the door and the one left of it first, the
 * resting the three of the porch first. So six captains fill them, and a wider hat skips a place too near another. The thrower
 * of a handled fire takes `thrower`. Whoever finds no such place stands in the `rows`, each between the first places and in
 * turn, then again from the first, each round a little off along the row's own `again`: the rows may overlap. The ended
 * sessions of the house stand last, each in the place of the strip or of the first round of the rows farthest from everyone
 * already outside, and only where that is `apart` from all of them: a full door draws none. Its parcels lie left of the door.
 * Everything that works is inside, at the door.
 */
export const DOORWAY = {
  stuck: ["front", "porchLeft", "beyond", "beside", "porchMiddle", "porchRight"] as PlaceName[],
  rest: ["porchLeft", "porchMiddle", "porchRight", "beside", "beyond", "front"] as PlaceName[],
  thrower: "beside" as PlaceName,
  rows: [
    { at: strip(ALONG, FAR), again: [-0.4, 0] },
    { at: strip(2 * ALONG, NEAR), again: [0.4, 0] },
    { at: strip(0, NEAR), again: [-0.4, 0] },
    { at: strip(-ALONG - DOOR_SPACING / 2, NEAR), again: [-0.4, 0] },
    { at: strip(1.5 * ALONG, MID), again: [0.4, 0] },
    { at: strip(-(ALONG + DOOR_SPACING) / 2, MID), again: [0.4, 0] },
    { at: strip(2.5 * ALONG, MID), again: [-0.4, 0] },
  ],
  parcel: { across: DOOR.across - 1.0, forward: DOOR.forward - 0.1, step: 0.55 },
} as const;

/**
 * The rows' place for the k-th who stands in them: each in turn, then again from the first, each round moved along the place's
 * own `again` by a share that grows with the round (a half, two thirds, three quarters...) but never reaches all of it, so no
 * two rounds meet and none leaves the strip.
 */
export const again = (k: number): [number, number] => {
  const [{ at: [across, forward], again: [a, f] }, round] = [DOORWAY.rows[k % DOORWAY.rows.length], Math.floor(k / DOORWAY.rows.length)];
  const share = round / (round + 1);
  return [across + a * share, forward + f * share];
};

/** The k-th parcel at a house's door: three in a row left of it, the rest in rows in front of them. */
export const doorstep = (lot: Frame, k: number) => {
  const { across, forward, step } = DOORWAY.parcel;
  return k < 3 ? inFront(lot, across - step * k, forward) : inFront(lot, across - step * ((k - 3) % 3), forward + 0.55 + step * Math.floor((k - 3) / 3));
};

/** Every place someone stands at a full door, in the house's frame: the first places and each row, as far as its rounds reach. */
export const FULL_DOOR: [number, number][] = [
  ...Object.values(PLACES),
  ...DOORWAY.rows.flatMap(({ at, again }) => [0, 0.25, 0.5, 0.75, 1].map((share): [number, number] => [at[0] + again[0] * share, at[1] + again[1] * share])),
];
