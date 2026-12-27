import { along, routeLength, routeOf } from "./walk.ts";
import { doorOf, facingOf, footprintOf, HOUSE_TARGET, VARIANTS, worldToHouse } from "./houses.ts";
import { doorstep, FULL_DOOR, inFront } from "./doorway.ts";
import { FOOT_PLACES } from "./line.ts";
import { hitOf } from "./rig.ts";
import { LANES, laneLine } from "./village.ts";
import { landHeight, lotOf, TOWN_CAMERA } from "./island.ts";
import { PARCEL } from "./parcels.ts";
import { PILE_DROP } from "./court.ts";
import type { Spot } from "./layout.ts";

/** The signpost's size and the way it faces, and which spot beside a house it takes. Pure. */

/** The way every signpost faces: toward the town's camera, so its board is never seen edge-on. */
export const SIGNPOST_FACING = Math.atan2(TOWN_CAMERA.x, TOWN_CAMERA.z);
/** The post's height, below every house's eaves; the board's length without its tip and its height; and how far from the post the tip reaches. */
export const SIGNPOST = { height: 1.1, board: { length: 0.6, height: 0.28 }, tip: 0.65 } as const;
/** The signpost's click target on the ground: from `back` behind the post to `out` along its arrow, `depth` deep and `height` high. */
export const SIGNPOST_TARGET = { back: 0.12, out: 0.67, depth: 0.24, height: 1.2 } as const;
/** Where a signpost may stand: beside the house, as [across, forward] in its frame. The order decides only between two that lie as much toward the camera. */
const POSTS = [0.6, 1.2, 1.8, 2.4, 0, -0.6, -1.2].flatMap((forward) => [-2.1, 2.1, -2.7, 2.7, -1.8, 1.8].map((across): [number, number] => [across, forward]));
/** The houses a signpost is always judged against: the ring's twelve named lots. */
const RING = 12;
/** As near as anyone's body comes to the middle of where it stands: the widest animal's hit radius. */
const BODY = Math.max(...(["cat", "beaver", "hare", "hedgehog", "owl"] as const).map((animal) => hitOf(animal).radius));
/** How near a parcel comes to the middle of where it lies: half its diagonal. */
const PARCEL_REACH = Math.hypot(PARCEL.w, PARCEL.d) / 2;
/** The ground each kind of house covers, in its own frame. */
const FOOTPRINTS = VARIANTS.map(footprintOf);
/**
 * How far from its house's middle any candidate's click target reaches. Nothing further than this and 1 from the middle can
 * be in its way, and no house further than twice this can hold it or own its lot.
 */
const POST_REACH = Math.max(...POSTS.map(([across, forward]) => Math.hypot(across, forward))) + Math.hypot(SIGNPOST_TARGET.out, SIGNPOST_TARGET.depth / 2);

const apart2d = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
/** Points a fifth of a unit apart along `route`. */
const stepsOf = (route: Spot[]): Spot[] => Array.from({ length: Math.ceil(routeLength(route) * 5) + 1 }, (_, k) => along(route, k / 5));

/** What a lot brings that a signpost keeps off: where its house stands, everyone at its full door, their parcels and the way its folk walk. */
type Ground = { at: Spot; facing: number; people: Spot[]; parcels: Spot[]; steps: Spot[] };
/** Each lot's `Ground`, worked out when a signpost first needs it. */
const GROUNDS: Ground[] = [];
function groundOf(k: number): Ground {
  if (GROUNDS[k]) return GROUNDS[k];
  const lot = { at: lotOf(k), facing: facingOf(k) };
  const door = doorOf(lot);
  return (GROUNDS[k] = {
    ...lot,
    people: FULL_DOOR.map(([across, forward]) => inFront(lot, across, forward)),
    parcels: Array.from({ length: 6 }, (_, n) => doorstep(lot, n)),
    steps: [FOOT_PLACES[0], PILE_DROP].flatMap((to) => stepsOf(routeOf(door, to, door))),
  });
}
/** The points along the village's lanes, worked out once. */
let laneSteps: Spot[] | undefined;

/** Where a signpost stands in the world, and the side its arrow points to as the camera sees it, away from the house: -1 left, 1 right. */
type Signpost = { at: Spot; away: -1 | 1 };
/** Each lot's signpost, worked out when a house on it first needs one; null where no place is clear. */
const POST_OF = new Map<number, Signpost | null>();

/**
 * Where the signpost of the house on lot `i` stands, or null where no place is clear. It is judged against the houses on the
 * ring and on the lots before `i`, each with a full door, whether or not they are there, so a post never moves. A clear place
 * has the post and the arrow's tip on dry ground, the post on its own lot and 1 from the way folk walk, and a click target
 * outside every kind of house and its target, and off everyone's place and parcel. Of the clear places it takes the one most
 * toward the camera from the house's middle.
 */
export function postOf(i: number): Signpost | null {
  const known = POST_OF.get(i);
  if (known !== undefined) return known;
  const own = groundOf(i);
  const lots = Array.from({ length: Math.max(RING, i + 1) }, (_, k) => groundOf(k));
  // Only what is near enough to be in the way of some candidate.
  const near = (spot: Spot) => apart2d(spot, own.at) <= POST_REACH + 1;
  const neighbours = lots.filter((lot, k) => k !== i && apart2d(lot.at, own.at) <= 2 * POST_REACH);
  const houses = [own, ...neighbours];
  const people = [...FOOT_PLACES, ...lots.flatMap((lot) => lot.people)].filter(near);
  const parcels = lots.flatMap((lot) => lot.parcels).filter(near);
  laneSteps ??= LANES.flatMap((lane) => stepsOf(laneLine(lane, 40)));
  const steps = [...laneSteps, ...lots.flatMap((lot) => lot.steps)].filter(near);

  const { back, out, depth } = SIGNPOST_TARGET;
  const clear = ({ at, away }: Signpost): boolean => {
    // The distances first: they rule out most places, and the rest costs more.
    if (neighbours.some((lot) => apart2d(at, lot.at) <= apart2d(at, own.at)) || steps.some((step) => apart2d(at, step) < 1)) return false;
    const post = { at, facing: SIGNPOST_FACING };
    const tip = inFront(post, away * SIGNPOST.tip, 0);
    if (landHeight(at.x, at.z) < 0.12 || landHeight(tip.x, tip.z) < 0.12) return false;
    // How far a spot on the ground is from the click target, in the post's own frame.
    const off = (spot: Spot) => {
      const [across, side] = worldToHouse(post, spot);
      const length = across * away;
      return Math.hypot(length - Math.min(out, Math.max(-back, length)), side - Math.min(depth / 2, Math.max(-depth / 2, side)));
    };
    if (!people.every((p) => off(p) > BODY) || !parcels.every((p) => off(p) > PARCEL_REACH)) return false;
    const target = [-back, 0, out / 3, (out * 2) / 3, out].flatMap((length) => [-depth / 2, 0, depth / 2].map((side) => inFront(post, away * length, side)));
    return !target.some((point) => houses.some((lot) => {
      const [a, f] = worldToHouse(lot, point);
      return (Math.abs(a) < HOUSE_TARGET.width / 2 && Math.abs(f) < HOUSE_TARGET.depth / 2)
        || FOOTPRINTS.some((house) => a > house.across[0] && a < house.across[1] && f > house.forward[0] && f < house.forward[1]);
    }));
  };
  // The places most toward the camera first (how far toward it each lies from the house's middle, as a share of its distance),
  // so the first clear one is the answer.
  const candidates = POSTS.map(([across, forward]) => {
    const at = inFront(own, across, forward);
    const [x, z] = [at.x - own.at.x, at.z - own.at.z];
    const away: -1 | 1 = x * TOWN_CAMERA.z - z * TOWN_CAMERA.x < 0 ? -1 : 1;
    return { at, away, toward: (x * TOWN_CAMERA.x + z * TOWN_CAMERA.z) / Math.hypot(x, z) };
  }).sort((a, b) => b.toward - a.toward);
  const best = candidates.find(clear);
  const signpost = best ? { at: best.at, away: best.away } : null;
  POST_OF.set(i, signpost);
  return signpost;
}
