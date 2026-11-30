import type { Character, House, Parcel, Town } from "../../../server/types.ts";
import { colourFor } from "./kit/palette.ts";
import { costumeOf, type Costume } from "./folk.ts";
import type { InPlaced } from "./interior.ts";
import { castleLocal, CASTLE_TURN, HILL, onPlateau } from "./hill.ts";
import { landHeight, LIGHTHOUSE, lotOf, SQUARE } from "./island.ts";
import { DOOR, facingOf, footprintOf, houseToWorld, isBusy, variantOf, worldToHouse, type Variant } from "./houses.ts";
import { pileSpot, queenOf, QUEEN_SEAT_AT, YARD_AT, yardSpot, YOUR_THRONE_AT, type QueenState } from "./court.ts";
import { FOOT_PLACES, LINE_FACING, lineUp, type InLine } from "./line.ts";
import { avatarFor } from "./kit/avatars.ts";
import { fireOf, loudOf, loudStuck, type FireForm, type Head } from "./fire.ts";

/** A point on the ground; +z faces the camera, the castle is at the back (-z). */
export type Spot = { x: number; z: number };
/** A classroom figure's pose. */
export type Pose = "work" | "idle" | "queue" | "stuck";
/**
 * How one of the town's folk stands: working at its house, standing (a done lead), sitting stuck on its doorstep, resting by
 * its door (its turn ended), waiting for you, or leaving down the lane (a done subagent, drawn only: see `departed`). A working
 * lead of a house whose fire is handled throws water from a bucket (`bucket`), turned toward its roof.
 */
export type FolkPose = "work" | "bucket" | "stand" | "stuck" | "rest" | "wait" | "leave";
/** One of the town's folk: its costume, its lead (itself for a lead), its house's folder and colour, its pose and spot, and while it waits its place in the line. */
type Folk = Costume & { id: string; lead: string; cwd: string; colour: string; pose: FolkPose; at: Spot; facing: number; stars: boolean; line?: InLine };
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
  p.kind === "building" ? `building:${p.cwd}` : p.kind === "parcel" ? `parcel:${p.cwd}#${p.number}` : p.kind === "observer" ? "observer" : p.kind === "you" ? "you" : p.kind === "queen" && p.id === null ? "queen" : `character:${p.id}`;

/** The gap between two folk standing side by side. */
const GAP = 0.9;

/**
 * A classroom figure's pose: needing you queues at the desk, stuck sits down, done stands idle, working
 * works at its building. A resting one (its turn ended) stands idle at its house, not in the queue.
 */
export const poseOf = (c: Character): Pose =>
  c.stage === "done" || c.needs === "turn ended" ? "idle" : c.stage === "working" ? "work" : c.needs === "stuck" ? "stuck" : "queue";

/** A character's pose in the town: working works, done stands, a turn ended rests, stuck sits stuck, any other ask waits. */
const folkPose = (c: Character): FolkPose =>
  c.stage === "working" ? "work" : c.stage === "done" ? "stand" : c.needs === "turn ended" ? "rest" : c.needs === "stuck" ? "stuck" : "wait";

/** A house's lot, the way it faces and its look. */
type Lot = { at: Spot; facing: number; variant: Variant };
/** The spot `across` and `forward` of a house's middle in its own frame (see `houseToWorld`). */
const inFront = (lot: Pick<Lot, "at" | "facing">, across: number, forward: number): Spot => {
  const { x, z } = houseToWorld(lot, [across, 0, forward]);
  return { x, z };
};

/**
 * The doorway, in a house's frame: its stuck sit on the step either side of the door's middle and the second one out in front,
 * its resting leads stand right of the door, the first close by, and its parcels lie left of it. No one works there.
 */
const DOORWAY = {
  stuck: [[DOOR.across - 0.45, DOOR.forward + 0.25], [DOOR.across, DOOR.forward + 0.88]],
  rest: { across: DOOR.across + 0.45, forward: DOOR.forward + 0.3, step: 0.75, room: 3 },
  parcel: { across: DOOR.across - 1.0, forward: DOOR.forward - 0.1, step: 0.55 },
  /** How far the doorway reaches either side of the door and out from the wall. */
  across: 2.3,
  forward: DOOR.forward + 1.25,
} as const;
/** Whether `p` (in a house's frame) is in its doorway. */
const inDoorway = ([across, forward]: [number, number]) => Math.abs(across - DOOR.across) < DOORWAY.across && forward > 0 && forward < DOORWAY.forward;

/**
 * The first row of a house's work spots lies `from` in front of its middle and none is further from the middle than `reach`.
 * A spot hidden behind a house counts as `behind` further off than it is, so it fills after the spots in view.
 */
const WORK = { from: DOOR.forward + 1.7, reach: 4.6, behind: 4 };
/** A work spot is this much nearer its own house than any other, so its folk never stray into a neighbour's lot. */
const LOT_MARGIN = 0.4;
/** How much room a folk's body takes beyond a house's footprint. */
const BODY = 0.4;

/** Ground at least this high is dry, above the shore's wet sand. */
const DRY = 0.12;
/** How far a work spot stays from the line's places on the square, so two folk never overlap. */
const FOOT_CLEAR = 0.85;

/**
 * Whether a house's folk may stand at `p` in the lot of `lots[i]`: dry ground, off the stair, the forecourt, the well, the
 * lighthouse and the line's places on the square, clear of every house and its doorway, and nearer its own house than any other.
 */
function ownGround(p: Spot, i: number, lots: Lot[]): boolean {
  const near = (q: Spot, d: number) => Math.hypot(p.x - q.x, p.z - q.z) < d;
  if (landHeight(p.x, p.z) < DRY || onPlateau(p.x, p.z) || nearStair(p) || near(SQUARE, 0.9) || near(LIGHTHOUSE, LIGHTHOUSE.radius + 2 * BODY) || FOOT_PLACES.some((q) => near(q, FOOT_CLEAR))) return false;
  const mine = Math.hypot(p.x - lots[i].at.x, p.z - lots[i].at.z);
  return lots.every((lot, j) => {
    const local = worldToHouse(lot, p);
    const { across, forward } = footprintOf(lot.variant);
    const onHouse = local[0] > across[0] - BODY && local[0] < across[1] + BODY && local[1] > forward[0] - BODY && local[1] < forward[1] + BODY;
    return !onHouse && !inDoorway(local) && (j === i || mine + LOT_MARGIN < Math.hypot(p.x - lot.at.x, p.z - lot.at.z));
  });
}
/** Whether `p` is on the grand stair or beside it, by its cheek walls. */
const nearStair = (p: Spot) => {
  const [u, w] = castleLocal(p.x, p.z);
  return Math.abs(u) < HILL.stair.width / 2 + 0.7 && w > HILL.edge && w < HILL.stair.foot + 0.5;
};

/** Whether a house hides a folk at `p` from the viewer, who looks from high in front (+z). */
const behindHouse = (p: Spot, lots: Lot[]) => lots.some(({ at }) => Math.abs(p.x - at.x) < 1.6 && p.z < at.z && p.z > at.z - 3.4);

const yards = new Map<string, Spot[]>();
/**
 * The work spots of the house on `lots[i]`, nearest first: a grid `GAP` apart about the row in front of it, on its own
 * ground (`ownGround`), within `WORK.reach` of its middle, so a crowded house fills its sides and back before it runs out.
 * Past those, the spots between them, nearest first, so a crowd too big for its lot stands closer, still on it. A lot with
 * no ground of its own (none on the island) works on the row in front. The same lots always give the same spots.
 */
function workSpots(i: number, lots: Lot[]): Spot[] {
  const key = `${i}|${lots.map((l) => l.variant).join()}`;
  const known = yards.get(key);
  if (known) return known;
  const grid = (offsetAcross: number, offsetForward: number) => {
    const found: { spot: Spot; far: number }[] = [];
    for (let r = -10; r <= 6; r++) {
      for (let j = -6; j < 6; j++) {
        const [across, forward] = [GAP * (j + 0.5 + offsetAcross), WORK.from + GAP * (r + offsetForward)];
        const spot = inFront(lots[i], across, forward);
        const far = Math.hypot(across, forward - WORK.from) + (behindHouse(spot, lots) ? WORK.behind : 0);
        if (Math.hypot(across, forward) <= WORK.reach && ownGround(spot, i, lots)) found.push({ spot, far });
      }
    }
    return found.sort((a, b) => a.far - b.far).map((f) => f.spot);
  };
  const spots = [...grid(0, 0), ...grid(0.5, 0.5), ...grid(0.5, 0), ...grid(0, 0.5)];
  if (spots.length === 0) spots.push(inFront(lots[i], 0, WORK.from));
  yards.set(key, spots);
  return spots;
}

/** The k-th resting lead by a house's door: the first close by on its right, the next ones further along the front. */
const porch = (lot: Lot, k: number) => inFront(lot, DOORWAY.rest.across + DOORWAY.rest.step * k, DOORWAY.rest.forward);
/** The k-th parcel at a house's door: three in a row left of it, the rest in rows in front of them. */
const doorstep = (lot: Lot, k: number) => {
  const { across, forward, step } = DOORWAY.parcel;
  return k < 3 ? inFront(lot, across - step * k, forward) : inFront(lot, across - step * ((k - 3) % 3), forward + 0.55 + step * Math.floor((k - 3) / 3));
};

/** Whether a PR has finished its checks, green or none: it goes to the Queen. Running or red stays at its house. */
const finished = (p: Parcel) => p.checks === "green" || p.checks === "none";

/**
 * Where everything in `town` stands. Buildings stand on the island's lots in house order (house i on `lotOf(i)`); working and done leads stand in front of their building, resting ones by its door, and working
 * subagents work beside it; stuck ones sit on its doorstep; everyone who asks you waits in the line (`lineUp`) in `waiting`
 * (urgency) order, where only a character's key finds a place; open parcels with finished checks lie on the pile by the Queen's
 * seat (a house's oldest first, houses in order) and the rest at their house's door; the lead marked `steward` is the Queen. Done
 * subagents are not placed.
 * A building also says which way its lot faces, its feature, whether anyone of the house works (`busy`: its chimney puffs),
 * whether `marked`, the marked house's folder, is its own, its fire (see `fire.ts`), and whether it flies its flag (one of
 * its characters is in the line).
 * `now` is the page's clock in ms, which sets the fires and the line's postures, and `lost` whether the page has lost the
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
   * Places `leads` (unless `asLeads` is false: the steward keeps its own spot) and their subagents about the house on
   * `lots[i]`, facing the way it faces, or in the queue; with `i` "yard" they all work in the castle's yard, facing the village.
   * The stuck sit in the doorway and the resting stand by the door while it has room; everyone else, and those it has no room
   * for, take the house's work spots in turn.
   */
  const settle = (house: House, i: number | "yard", leads: House["leads"], colour: string, asLeads: boolean) => {
    const lot = i === "yard" ? { at: YARD_AT, facing: CASTLE_TURN } : lots[i];
    const spots = i === "yard" ? [] : workSpots(i, lots);
    const count = { free: 0, rest: 0, stuck: 0 };
    // A crowd bigger than the lot (its work spots and the spots between them) stands again from the first spot.
    const free = () => (i === "yard" ? yardSpot(count.free++) : spots[count.free++ % spots.length]);
    // A handled fire takes one thrower: the house's first working lead.
    let thrower = fireOf(house, now, loud) === "handled" && i !== "yard";
    const spotOf = (pose: FolkPose): Spot => {
      if (i === "yard") return free();
      if (pose === "rest" && count.rest < DOORWAY.rest.room) return porch(lots[i], count.rest++);
      const stuck = pose === "stuck" ? DOORWAY.stuck[count.stuck++] : undefined;
      return stuck === undefined ? free() : inFront(lot, stuck[0], stuck[1]);
    };
    const put = (kind: "lead" | "hat", c: Character, lead: string) => {
      const worked = folkPose(c);
      const throws = thrower && worked === "work" && kind === "lead";
      if (throws) thrower = false;
      const pose = throws ? "bucket" : worked;
      // The bucket's thrower faces the house; everyone else faces away from it, and the line faces up the stair. A loud stuck one shows its stars.
      const facing = pose === "bucket" ? lot.facing + Math.PI : lot.facing;
      const stars = pose === "stuck" && loudStuck(loud, `${lead}/${c.id}`);
      const make = (spot: Spot, facing: number): Extract<Placed, { kind: "lead" | "hat" }> => ({ kind, id: c.id, lead, cwd: house.cwd, colour, ...costumeOf(c.role, kind === "lead"), pose, at: spot, facing, stars });
      if (pose === "wait") queue.push({ key: `${lead}/${c.id}`, since: c.since, place: (spot, line) => ({ ...make(spot, LINE_FACING), line }) });
      else placed.push(make(spotOf(pose), facing));
    };
    for (const lead of leads) {
      if (asLeads) put("lead", lead, lead.id);
      for (const sub of lead.subagents) if (sub.stage !== "done") put("hat", sub, lead.id);
    }
  };

  /** A parcel of `house` placed as `where` says. */
  const parcelAt = (house: House, parcel: Parcel, colour: string, where: Pick<Extract<Placed, { kind: "parcel" }>, "at" | "lift" | "facing" | "place" | "carrier">): Placed =>
    ({ kind: "parcel", cwd: house.cwd, number: parcel.number, colour, note: parcel.review?.state === "ready", ...where });
  /** The key of the lead that carries a parcel of `house` up: its first lead (never the steward) unless that one waits in the line or sits stuck. */
  const carrierOf = (house: House): string | null => {
    const first = house.leads.find((l) => l.id !== steward);
    return first !== undefined && folkPose(first) !== "wait" && folkPose(first) !== "stuck" ? `character:${first.id}` : null;
  };

  const lots: Lot[] = houses.map((h, i) => ({ at: lotOf(i), facing: facingOf(i), variant: variantOf(h.cwd) }));
  houses.forEach((house, i) => {
    const lot = lots[i];
    const colour = colourFor(house.project);
    placed.push({ kind: "building", cwd: house.cwd, colour, ...lot, busy: isBusy(house, steward), fire: fireOf(house, now, loud), marked: house.cwd === marked, flag: false });
    settle(house, i, house.leads.filter((l) => l.id !== steward), colour, true);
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
