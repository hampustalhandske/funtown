import type { Character, EndedSession, House, Parcel, Town } from "../../../server/types.ts";
import { colourFor } from "./kit/palette.ts";
import { isOldPhase } from "../../../server/recommended.ts";
import { hatWidth, hitOf } from "./rig.ts";
import { costumeOf, type Costume, type FolkHat } from "./folk.ts";
import type { InPlaced } from "./interior.ts";
import { CASTLE_TURN } from "./hill.ts";
import { landHeight, lotOf, TOWN_CAMERA } from "./island.ts";
import { DOOR, doorOf, facingOf, footprintOf, HOUSE_TARGET, houseToWorld, isBusy, VARIANTS, variantOf, worldToHouse, type Variant } from "./houses.ts";
import { PILE_DROP, pileSpot, queenOf, QUEEN_SEAT_AT, YARD_AT, yardSpot, YOUR_THRONE_AT, type QueenState } from "./court.ts";
import { FOOT_PLACES, LINE_FACING, lineUp, type InLine } from "./line.ts";
import { PARCEL } from "./parcels.ts";
import { LANES, laneLine } from "./village.ts";
import { along, routeLength, routeOf } from "./walk.ts";
import { avatarFor } from "./kit/avatars.ts";
import { fireOf, loudOf, signOf, type FireForm, type Head, type StopSign } from "./fire.ts";

/** A point on the ground; +z faces the camera, the castle is at the back (-z). */
export type Spot = { x: number; z: number };
/** A classroom figure's pose. */
export type Pose = "work" | "idle" | "queue" | "stuck";
/**
 * How one of the town's folk stands: inside its house (working, or a done lead: placed at the door, not drawn unless it walks),
 * sitting stuck on its doorstep, resting by its door (its turn ended), waiting for you, or leaving down the lane (drawn only: see
 * `departed`). The first working lead of a house whose fire is handled throws water from a bucket (`bucket`), turned toward its
 * roof. `work` is a worker of the Queen's yard, out in the open, and the pose the kit page shows.
 */
export type FolkPose = "inside" | "work" | "bucket" | "stuck" | "rest" | "wait" | "leave";
/**
 * One of the town's folk: its costume, its lead (itself for a lead), its house's folder and colour, its pose and spot, and while it waits its place in the line.
 * `ended` marks a terminal session that left the list (see `EndedSession`): it rests greyed, holding nothing, and is no lead of the State.
 */
type Folk = Costume & { id: string; lead: string; cwd: string; colour: string; pose: FolkPose; at: Spot; facing: number; sign: StopSign | null; line?: InLine; ended?: true };
export type Placed =
  /** A house; `flag` while one of its characters is in the line. */
  | { kind: "building"; cwd: string; colour: string; at: Spot; facing: number; variant: Variant; busy: boolean; fire: FireForm; marked: boolean; flag: boolean }
  | ({ kind: "lead" } & Folk)
  | ({ kind: "hat" } & Folk)
  /**
   * An open PR in its project's `colour`: on the `pile` by the Queen's seat (`lift` above the flagstones, so a stacked one lies
   * on another) when its checks are green or none, else on its house's `doorstep`. `note` while the Queen's review of it is
   * ready. `carrier` is the key of the lead that brings it up when it newly lies on the pile (its house's first lead, if that is
   * neither in the line nor stuck), else null. It faces `facing`.
   */
  | { kind: "parcel"; cwd: string; number: number; colour: string; at: Spot; lift: number; facing: number; place: "pile" | "doorstep"; note: boolean; carrier: string | null }
  /** The signpost beside a house whose recommended step is ready, its board in the project's `colour`, pointing left (`away` -1) or right (1) of the house, away from it. */
  | { kind: "signpost"; cwd: string; colour: string; at: Spot; facing: number; away: -1 | 1 }
  /** You, on your throne, in the avatar preset `avatar` (an id `avatarFor` knows). */
  | { kind: "you"; avatar: string; at: Spot }
  /**
   * The Queen on her seat: the steward's lead `id` (null when none is listed), what she is doing, the id of the character
   * whose slip carries her note while a word is ready, and `flag` "wave" while the steward's own ask is the loud thing (the
   * steward never joins the line), else null.
   */
  | { kind: "queen"; id: string | null; state: QueenState; note: string | null; flag: "wave" | null; at: Spot };

/** A key that names the same thing across state frames; a subagent keeps its key when it leaves its house for the line or sits at a desk. */
export const keyOf = (p: Placed | InPlaced): string =>
  p.kind === "building" ? `building:${p.cwd}` : p.kind === "parcel" ? `parcel:${p.cwd}#${p.number}` : p.kind === "signpost" ? `signpost:${p.cwd}` : p.kind === "observer" ? "observer" : p.kind === "you" ? "you" : p.kind === "queen" && p.id === null ? "queen" : `character:${p.id}`;

/**
 * A classroom figure's pose: needing you queues at the desk, stuck sits down, done stands idle, working
 * works at its building. A resting one (its turn ended) stands idle at its house, not in the queue.
 */
export const poseOf = (c: Character): Pose =>
  c.stage === "done" || c.needs === "turn ended" ? "idle" : c.stage === "working" ? "work" : c.needs === "stuck" ? "stuck" : "queue";

/**
 * A character's pose in the town: working or done is inside, a turn ended rests, stuck sits stuck, any other ask waits.
 * `terminalOnly` (its lead is marked terminal-only) leaves its asks in its terminal: it rests by its door instead of waiting
 * in the line, while a stuck one still sits on the step.
 */
const folkPose = (c: Character, terminalOnly: boolean): FolkPose =>
  c.stage === "working" || c.stage === "done" ? "inside" : c.needs === "turn ended" ? "rest" : c.needs === "stuck" ? "stuck" : terminalOnly ? "rest" : "wait";

/** A house's lot, the way it faces and its look. */
type Lot = { at: Spot; facing: number; variant: Variant };
/** The spot `across` and `forward` of a house's middle in its own frame (see `houseToWorld`). */
const inFront = (lot: Pick<Lot, "at" | "facing">, across: number, forward: number): Spot => {
  const { x, z } = houseToWorld(lot, [across, 0, forward]);
  return { x, z };
};

/** The hat of every lead outside a house: the resting, the thrower and the ended. */
const LEAD_HAT = costumeOf(undefined, true).hat;
/**
 * How far apart the first places outside a house are laid: the captain's cap, the lead's hat, as wide across as `hatWidth`
 * measures it from the hat's own parts, and 0.05 more, so six resting captains fit with no two caps touching. A change to the
 * cap changes this, never a typed number. A wider hat keeps its own room: see `apart`.
 */
export const DOOR_SPACING = hatWidth(LEAD_HAT) + 0.05;
/** Each hat's width, measured once. */
const WIDTHS = new Map<FolkHat, number>();
/** How far apart two figures in a door's first places stand at least: the wider of their two hats, and 0.05, so no two hats touch. */
const apart = (a: FolkHat, b: FolkHat): number => {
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
const PLACES = {
  porchLeft: strip(-ALONG, NEAR),
  porchMiddle: strip(ALONG, NEAR),
  porchRight: strip(3 * ALONG, NEAR),
  beyond: strip(-ALONG - DOOR_SPACING, NEAR),
  front: strip(0, FAR),
  beside: strip(2 * ALONG, FAR),
} as const;
type PlaceName = keyof typeof PLACES;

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
const DOORWAY = {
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
const again = (k: number): [number, number] => {
  const [{ at: [across, forward], again: [a, f] }, round] = [DOORWAY.rows[k % DOORWAY.rows.length], Math.floor(k / DOORWAY.rows.length)];
  const share = round / (round + 1);
  return [across + a * share, forward + f * share];
};

/** The signpost's click target on the ground: from `back` behind the post to `out` along its arrow, `depth` deep and `height` high. */
export const SIGNPOST_TARGET = { back: 0.18, out: 0.52, depth: 0.3, height: 1 } as const;
/** How far the arrow's tip reaches from the post. */
const ARROW = 0.5;
/** A signpost's place in its house's frame, and the side its arrow points to, away from the house: -1 left, 1 right. */
type Post = { across: number; forward: number; away: -1 | 1 };
/** Where a signpost may stand: beside the house, the spec's spot first (2.1 left of the middle, 0.6 forward). */
const POSTS: Post[] = [0.6, 1.2, 1.8, 2.4, 0, -0.6, -1.2].flatMap((forward) => [-2.1, 2.1, -2.7, 2.7, -1.8, 1.8].map((across) => ({ across, forward, away: across < 0 ? -1 : 1 }) as const));
/** The houses a signpost is always judged against: the ring's twelve named lots. */
const RING = 12;
/** Every place someone stands at a full door, in the house's frame: the first places and each row, as far as its rounds reach. */
const FULL_DOOR: [number, number][] = [
  ...Object.values(PLACES),
  ...DOORWAY.rows.flatMap(({ at, again }) => [0, 0.25, 0.5, 0.75, 1].map((share): [number, number] => [at[0] + again[0] * share, at[1] + again[1] * share])),
];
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
const POST_REACH = Math.max(...POSTS.map(({ across, forward }) => Math.hypot(Math.abs(across) + SIGNPOST_TARGET.out, Math.abs(forward) + SIGNPOST_TARGET.depth / 2)));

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

/** Where a signpost stands in the world, and the side its arrow points to. */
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
function postOf(i: number): Signpost | null {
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
  const clear = ({ across, forward, away }: Post, at: Spot): boolean => {
    // The distances first: they rule out most places, and the rest costs more.
    if (neighbours.some((lot) => apart2d(at, lot.at) <= apart2d(at, own.at)) || steps.some((step) => apart2d(at, step) < 1)) return false;
    const tip = inFront(own, across + away * ARROW, forward);
    if (landHeight(at.x, at.z) < 0.12 || landHeight(tip.x, tip.z) < 0.12) return false;
    // How far a spot on the ground is from the click target, in the post's own frame.
    const off = (spot: Spot) => {
      const [a, f] = worldToHouse(own, spot);
      const [length, side] = [(a - across) * away, f - forward];
      return Math.hypot(length - Math.min(out, Math.max(-back, length)), side - Math.min(depth / 2, Math.max(-depth / 2, side)));
    };
    if (!people.every((p) => off(p) > BODY) || !parcels.every((p) => off(p) > PARCEL_REACH)) return false;
    const target = [-back, 0, out / 3, (out * 2) / 3, out].flatMap((length) => [-depth / 2, 0, depth / 2].map((side) => inFront(own, across + away * length, forward + side)));
    return !target.some((point) => houses.some((lot) => {
      const [a, f] = worldToHouse(lot, point);
      return (Math.abs(a) < HOUSE_TARGET.width / 2 && Math.abs(f) < HOUSE_TARGET.depth / 2)
        || FOOTPRINTS.some((house) => a > house.across[0] && a < house.across[1] && f > house.forward[0] && f < house.forward[1]);
    }));
  };
  // The places most toward the camera first (how far toward it each lies from the house's middle, as a share of its distance),
  // so the first clear one is the answer.
  const candidates = POSTS.map((post) => {
    const at = inFront(own, post.across, post.forward);
    return { post, at, toward: ((at.x - own.at.x) * TOWN_CAMERA.x + (at.z - own.at.z) * TOWN_CAMERA.z) / apart2d(at, own.at) };
  }).sort((a, b) => b.toward - a.toward);
  const best = candidates.find(({ post, at }) => clear(post, at));
  const signpost = best ? { at: best.at, away: best.post.away } : null;
  POST_OF.set(i, signpost);
  return signpost;
}

/** How many ended sessions a house's door shows: the newest. */
const ENDED_SHOWN = 3;

/**
 * Where an ended session of `lot`'s house stands among `outside`, those already standing outside it with their hats: of every
 * place the doorway has once that is `apart` from all of them, the one farthest from the nearest of them (the first on a tie).
 * Null when the door has no such place left.
 */
const endedPlace = (lot: Pick<Lot, "at" | "facing">, outside: { at: Spot; hat: FolkHat }[]): Spot | null => {
  const places = [...Object.values(PLACES), ...DOORWAY.rows.map(({ at }) => at)].map(([across, forward]) => inFront(lot, across, forward));
  const room = (p: Spot) => Math.min(Infinity, ...outside.map((o) => Math.hypot(p.x - o.at.x, p.z - o.at.z)));
  const fits = places.filter((p) => outside.every((o) => Math.hypot(p.x - o.at.x, p.z - o.at.z) >= apart(LEAD_HAT, o.hat) - 1e-9));
  return fits.length === 0 ? null : fits.reduce((a, p) => (room(p) > room(a) ? p : a));
};

/** The k-th parcel at a house's door: three in a row left of it, the rest in rows in front of them. */
const doorstep = (lot: Pick<Lot, "at" | "facing">, k: number) => {
  const { across, forward, step } = DOORWAY.parcel;
  return k < 3 ? inFront(lot, across - step * k, forward) : inFront(lot, across - step * ((k - 3) % 3), forward + 0.55 + step * Math.floor((k - 3) / 3));
};

/**
 * Whether `house` shows a signpost: its recommended step is neither started nor starting, the file that names it isn't old by
 * the page's clock `now`, and nobody of the house is `busy` (the chimney's rule), so smoke and signpost never show together.
 */
const stepReady = ({ next, recommended }: House, now: number, busy: boolean): boolean =>
  next !== undefined && recommended !== undefined && recommended.started === undefined && !recommended.starting && !isOldPhase(next.at, now) && !busy;

/** Whether a PR has finished its checks, green or none: it goes to the Queen. Running or red stays at its house. */
const finished = (p: Parcel) => p.checks === "green" || p.checks === "none";

/**
 * Where everything in `town` stands. Buildings stand on the island's lots in house order (house i on `lotOf(i)`); working and done
 * leads and working subagents are inside their building, placed at its door; resting leads stand by the door; stuck ones sit on its doorstep;
 * the first working lead of a house with a handled fire throws water in front of it; everyone who asks you waits in the line (`lineUp`) in `waiting`
 * (urgency) order, where only a character's key finds a place; open parcels with finished checks lie on the pile by the Queen's
 * seat (a house's oldest first, houses in order) and the rest at their house's door; the lead marked `steward` is the Queen. Done
 * subagents are not placed.
 * A building also says which way its lot faces, its feature, whether anyone of the house works (`busy`: its chimney puffs),
 * whether `marked`, the marked house's folder, is its own, its fire (see `fire.ts`), and whether it flies its flag (one of
 * its characters is in the line). A house whose recommended step is ready has a signpost after it (see `stepReady` and `postOf`).
 * `now` is the page's clock in ms, which sets the fires, the line's postures and whether a phase file is old, and `lost` whether the page has lost the
 * server (`townFog(...)?.why === "lost"`), which leaves nothing loud: no flag waves.
 * Pure: the same Town, waiting order, clock, `lost` and mark always give the same places.
 */
export function layout(town: Town, waiting: Head[], now: number, lost: boolean, marked: string | null = null): Placed[] {
  const steward = town.houses.flatMap((h) => h.leads).find((l) => l.steward)?.id;
  // The steward's own house gets no building unless the user added it or another lead works there.
  const houses = town.houses.filter((h) => h.added || !h.leads.some((l) => l.id === steward) || h.leads.some((l) => l.id !== steward));
  const loud = loudOf(waiting, lost);
  const placed: Placed[] = [];
  const pile: { house: House; colour: string; parcel: Parcel }[] = [];
  const queue: { key: string; since: number | undefined; place: (at: Spot, line: InLine) => Extract<Placed, { kind: "lead" | "hat" }> }[] = [];

  /**
   * Places `leads` (unless `asLeads` is false: the steward keeps its own spot) and their subagents of the house on `lots[i]`,
   * facing the way it faces, or in the queue. A working or done one is `inside`, at the house's door; the stuck sit on its doorstep,
   * the resting stand by its door, and the first working lead of a house whose fire is handled stands out in front, throwing water at
   * the roof. With `i` "yard" they all work in the castle's yard, facing the village. The `ended` sessions of the house rest after them, in the places they leave free (see `endedPlace`).
   */
  const settle = (house: House, i: number | "yard", leads: House["leads"], colour: string, asLeads: boolean, ended: EndedSession[] = []) => {
    const lot = i === "yard" ? { at: YARD_AT, facing: CASTLE_TURN } : lots[i];
    // A handled fire takes one thrower, the house's first working lead, who takes the strip's place for it.
    const handled = i !== "yard" && fireOf(house, now, loud) === "handled" && asLeads && leads.some((l) => l.stage === "working");
    let thrower = handled;
    const first = placed.length;
    // How many are placed in the yard and in the rows, and which of the strip's first places are taken: the rows take whoever the strip has no room for.
    const count = { yard: 0, row: 0 };
    // Who stands in each taken first place, by its hat: the thrower is a lead, in the captain's cap.
    const taken = new Map<PlaceName, FolkHat>(handled ? [[DOORWAY.thrower, LEAD_HAT]] : []);
    const roomFor = (name: PlaceName, hat: FolkHat) =>
      !taken.has(name) && [...taken].every(([other, theirs]) => Math.hypot(PLACES[name][0] - PLACES[other][0], PLACES[name][1] - PLACES[other][1]) >= apart(hat, theirs) - 1e-9);
    const firstFree = (order: readonly PlaceName[], hat: FolkHat): Spot => {
      const free = order.find((name) => roomFor(name, hat));
      if (free !== undefined) taken.set(free, hat);
      return inFront(lot, ...(free === undefined ? again(count.row++) : PLACES[free]));
    };
    const spotOf = (pose: FolkPose, hat: FolkHat): Spot => {
      if (i === "yard") return yardSpot(count.yard++);
      if (pose === "bucket") return inFront(lot, ...PLACES[DOORWAY.thrower]);
      if (pose === "stuck") return firstFree(DOORWAY.stuck, hat);
      if (pose === "rest") return firstFree(DOORWAY.rest, hat);
      return doorOf(lot);
    };
    const put = (kind: "lead" | "hat", c: Character, lead: string, terminalOnly: boolean) => {
      const worked = folkPose(c, terminalOnly);
      const throws = thrower && c.stage === "working" && kind === "lead";
      if (throws) thrower = false;
      // The yard's workers work in the open; a house's are inside.
      const pose = throws ? "bucket" : worked === "inside" && i === "yard" ? "work" : worked;
      // The bucket's thrower faces the house; everyone else faces away from it, and the line faces up the stair. A stuck one shows its stop sign.
      const facing = pose === "bucket" ? lot.facing + Math.PI : lot.facing;
      const sign = signOf(loud, `${lead}/${c.id}`, pose === "stuck");
      const make = (spot: Spot, facing: number): Extract<Placed, { kind: "lead" | "hat" }> => ({ kind, id: c.id, lead, cwd: house.cwd, colour, ...costumeOf(c.role, kind === "lead"), pose, at: spot, facing, sign });
      if (pose === "wait") queue.push({ key: `${lead}/${c.id}`, since: c.since, place: (spot, line) => ({ ...make(spot, LINE_FACING), line }) });
      else placed.push(make(spotOf(pose, costumeOf(c.role, kind === "lead").hat), facing));
    };
    for (const lead of leads) {
      if (asLeads) put("lead", lead, lead.id, lead.terminalOnly === true);
      for (const sub of lead.subagents) if (sub.stage !== "done") put("hat", sub, lead.id, lead.terminalOnly === true);
    }
    // The ended ones take what the others left: a place apart from every figure of this house standing outside, else they are not drawn.
    const outside = placed.slice(first).flatMap((p) => ((p.kind === "lead" || p.kind === "hat") && p.pose !== "inside" ? [{ at: p.at, hat: p.hat }] : []));
    for (const { sessionId } of ended) {
      const at = endedPlace(lot, outside);
      if (at === null) break;
      outside.push({ at, hat: LEAD_HAT });
      placed.push({ kind: "lead", id: sessionId, lead: sessionId, cwd: house.cwd, colour, ...costumeOf(undefined, true), pose: "rest", at, facing: lot.facing, sign: null, ended: true });
    }
  };

  /** A parcel of `house` placed as `where` says. */
  const parcelAt = (house: House, parcel: Parcel, colour: string, where: Pick<Extract<Placed, { kind: "parcel" }>, "at" | "lift" | "facing" | "place" | "carrier">): Placed =>
    ({ kind: "parcel", cwd: house.cwd, number: parcel.number, colour, note: parcel.review?.state === "ready", ...where });
  /** The key of the lead that carries a parcel of `house` up: its first lead (never the steward) unless that one waits in the line or sits stuck. */
  const carrierOf = (house: House): string | null => {
    const first = house.leads.find((l) => l.id !== steward);
    const pose = first && folkPose(first, first.terminalOnly === true);
    return first !== undefined && pose !== "wait" && pose !== "stuck" ? `character:${first.id}` : null;
  };

  const lots: Lot[] = houses.map((h, i) => ({ at: lotOf(i), facing: facingOf(i), variant: variantOf(h.cwd) }));
  houses.forEach((house, i) => {
    const lot = lots[i];
    const colour = colourFor(house.project);
    const busy = isBusy(house, steward);
    placed.push({ kind: "building", cwd: house.cwd, colour, ...lot, busy, fire: fireOf(house, now, loud), marked: house.cwd === marked, flag: false });
    const post = stepReady(house, now, busy) ? postOf(i) : null;
    if (post) placed.push({ kind: "signpost", cwd: house.cwd, colour, facing: lot.facing, ...post });
    settle(house, i, house.leads.filter((l) => l.id !== steward), colour, true, (house.ended ?? []).slice(0, ENDED_SHOWN));
    const parcels = house.parcels ?? [];
    parcels.filter((p) => !finished(p)).forEach((parcel, k) => placed.push(parcelAt(house, parcel, colour, { at: doorstep(lot, k), lift: 0, facing: lot.facing, place: "doorstep", carrier: null })));
    for (const parcel of parcels.filter(finished).sort((a, b) => a.number - b.number)) pile.push({ house, colour, parcel });
  });
  // The pile lies on the forecourt, shared by every house; a parcel's place on it depends only on how many come before it.
  pile.forEach(({ house, colour, parcel }, k) => {
    const { lift, ...at } = pileSpot(k);
    placed.push(parcelAt(house, parcel, colour, { at, lift, facing: CASTLE_TURN, place: "pile", carrier: carrierOf(house) }));
  });

  const stewardHouse = town.houses.find((h) => h.leads.some((l) => l.id === steward));
  placed.push({ kind: "you", avatar: avatarFor(town.avatar).id, at: YOUR_THRONE_AT });
  const waves = steward !== undefined && loud?.key === `${steward}/${steward}`;
  placed.push({ kind: "queen", id: steward ?? null, ...queenOf(town, steward), flag: waves ? "wave" : null, at: QUEEN_SEAT_AT });
  if (steward && stewardHouse) {
    settle(stewardHouse, "yard", stewardHouse.leads.filter((l) => l.id === steward), colourFor(stewardHouse.project), false);
  }

  const line = lineUp(queue, waiting, loud, now).map((q) => q.place(q.at, q.line));
  const flying = new Set(line.map((f) => f.cwd));
  for (const p of placed) if (p.kind === "building") p.flag = flying.has(p.cwd);
  return [...placed, ...line];
}
