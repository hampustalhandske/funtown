import type { Character, EndedSession, House, Parcel, Town } from "../../../server/types.ts";
import { colourFor } from "./kit/palette.ts";
import { isOldPhase } from "../../../server/recommended.ts";
import { costumeOf, type Costume, type FolkHat } from "./folk.ts";
import { CASTLE_TURN } from "./hill.ts";
import { lotOf } from "./island.ts";
import { again, apart, doorstep, DOORWAY, inFront, LEAD_HAT, PLACES, type PlaceName } from "./doorway.ts";
import { postOf } from "./signpost.ts";
import { doorOf, facingOf, isBusy, variantOf, type Variant } from "./houses.ts";
import { pileSpot, queenOf, QUEEN_SEAT_AT, YARD_AT, yardSpot, YOUR_THRONE_AT, type QueenState } from "./court.ts";
import { LINE_FACING, lineUp, type InLine } from "./line.ts";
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
  /** The signpost beside a house whose recommended step is ready, its board in the project's `colour`, pointing left (`away` -1) or right (1) as the camera sees it, away from the house. */
  | { kind: "signpost"; cwd: string; colour: string; at: Spot; away: -1 | 1 }
  /** You, on your throne, in the avatar preset `avatar` (an id `avatarFor` knows). */
  | { kind: "you"; avatar: string; at: Spot }
  /**
   * The Queen on her seat: the steward's lead `id` (null when none is listed), what she is doing, the id of the character
   * whose slip carries her note while a word is ready, and `flag` "wave" while the steward's own ask is the loud thing (the
   * steward never joins the line), else null.
   */
  | { kind: "queen"; id: string | null; state: QueenState; note: string | null; flag: "wave" | null; at: Spot };

/**
 * A character's pose in the town: working or done is inside, a turn ended rests, stuck sits stuck, any other ask waits.
 * `terminalOnly` (its lead is marked terminal-only) leaves its asks in its terminal: it rests by its door instead of waiting
 * in the line, while a stuck one still sits on the step.
 */
const folkPose = (c: Character, terminalOnly: boolean): FolkPose =>
  c.stage === "working" || c.stage === "done" ? "inside" : c.needs === "turn ended" ? "rest" : c.needs === "stuck" ? "stuck" : terminalOnly ? "rest" : "wait";

/** A house's lot, the way it faces and its look. */
type Lot = { at: Spot; facing: number; variant: Variant };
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
    if (post) placed.push({ kind: "signpost", cwd: house.cwd, colour, ...post });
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
