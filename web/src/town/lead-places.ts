import { WAITING_ON, type House, type Lead } from "../../../server/types.ts";
import { MIN_STAY_MS, again, leadSpot } from "./interior.ts";
import type { Pose, Spot } from "./layout.ts";

/**
 * Where a house's leads stand in its room, and when they move: the desk at the front left, the watch spot while the helpers
 * it sent out are still out, the planning table in plan mode. The places are the room's frame (`interior.ts`); the memory
 * (`leadsAfter`) is the workers' (`seatsAfter`) for leads: a move only after `MIN_STAY_MS`, never while one asks, is stuck or
 * rests. Pure.
 */

/** A lead's place: its desk, the watch spot at the front left toward the room, or the planning table's front end. */
export type LeadPlace = "desk" | "watch" | "table";

/**
 * The first watch spots: just in front of the front left corner of the room, toward the room from the desks and clear of the
 * board from the king's place, then beside it, between the third desk's lead and the first inspection stool. The first is
 * where the first watcher stands, the second the second; later ones stand again from these, each round a little off.
 */
const WATCH: Spot[] = [{ x: -3.4, z: -2.85 }, { x: -4.35, z: -2.65 }];
/**
 * The planning table's front end, just clear of the board's right end and its first stool, facing the table across the room;
 * then behind its stools, by the side wall, facing the table across them (-x): both seen from the king's place without
 * covering the board.
 */
const TABLE: { at: Spot; facing: number }[] = [{ at: { x: 3.85, z: -4.4 }, facing: 0 }, { at: { x: 5.3, z: -3.4 }, facing: -Math.PI / 2 }];
/** Where a lead stands to draw on the board: just left of its left end, in front of the ledge and clear of the first desks' leads. */
export const BOARD_EDGE: Spot = { x: -3.75, z: -3.45 };
/** The way a lead faces: toward the room (0, +z), as the camera looks at it, or toward the board (-z). */
export const TOWARD_ROOM = 0;
export const TOWARD_BOARD = Math.PI;

/**
 * Where lead `index` of `place` stands, and the way it faces: the desk place is the house's `desk`-th lead's (`leadSpot`),
 * the others are the `index`-th of their kind, from the lowest free one; past a kind's places they stand again from the first
 * ones, a little off (`again`). Watchers face the room and a planner the table.
 */
export function leadPlaceAt(place: LeadPlace, index: number, desk: number): { at: Spot; facing: number } {
  if (place === "desk") return { at: leadSpot(desk), facing: TOWARD_ROOM };
  const spots = place === "watch" ? WATCH.map((at) => ({ at, facing: TOWARD_ROOM })) : TABLE;
  const base = spots[index % spots.length];
  return { at: again(base.at, -1, Math.floor(index / spots.length)), facing: base.facing };
}

/** Where lead `lead` wants to stand: the planning table in plan mode, else the watch spot while it works and waits on agents, else its desk. */
export const wantedPlace = (lead: Lead): LeadPlace =>
  lead.plan ? "table" : lead.stage === "working" && lead.activity?.startsWith(WAITING_ON) ? "watch" : "desk";

/** A lead's seat: its place, which of that kind (a desk's is its house's, so 0), when it came there, and where that is as of the house it was last worked out for. */
export type LeadSeat = { place: LeadPlace; index: number; since: number; at: Spot; facing: number };
/** Every lead in a room's seat, by its id. */
export type LeadSeats = ReadonlyMap<string, LeadSeat>;

/** Whether a lead in `pose` at `place` sits on a stool: it rests at its desk. At the table or the watch spot it stands at rest. */
export const sitsAt = (p: { place: LeadPlace; pose: Pose }): boolean => p.place === "desk" && p.pose === "idle";

/** Where a lead is, in words for the room's list: at its desk (resting there when it sits), at the watch spot or at the planning table. */
export const placeWords = (p: { place: LeadPlace; pose: Pose }): string =>
  p.place === "watch" ? "at the watch spot" : p.place === "table" ? "at the planning table" : sitsAt(p) ? "resting at its desk" : "at its desk";

/** When lead `lead` in `seat` may move to the place it wants, or Infinity when it stays: it wants none, or it asks, is stuck or rests. */
const dueAt = (lead: Lead, seat: LeadSeat): number =>
  lead.stage === "working" && wantedPlace(lead) !== seat.place ? seat.since + MIN_STAY_MS : Infinity;

/**
 * The room's lead seats at `now`, after `before` (empty for a room just opened, which seats everyone at once): a newcomer takes
 * the place it wants at once, the lowest free one of its kind, a lead gone is dropped and its place stays free (nobody shifts
 * up), and a lead that wants another place moves there once it has been where it is for `MIN_STAY_MS`, the newest wanted place
 * counting, unless it asks, is stuck or rests. A desk follows its lead's place in the house. Pure.
 */
export function leadsAfter(before: LeadSeats, house: House, now: number): LeadSeats {
  const seats = new Map<string, LeadSeat>();
  house.leads.forEach((lead, desk) => {
    const seat = before.get(lead.id);
    if (seat && dueAt(lead, seat) > now) seats.set(lead.id, { ...seat, ...(seat.place === "desk" ? leadPlaceAt("desk", 0, desk) : {}) });
  });
  house.leads.forEach((lead, desk) => {
    if (seats.has(lead.id)) return;
    const place = wantedPlace(lead);
    const taken = new Set([...seats.values()].filter((s) => s.place === place).map((s) => s.index));
    let index = 0;
    while (place !== "desk" && taken.has(index)) index++;
    seats.set(lead.id, { place, index, since: now, ...leadPlaceAt(place, index, desk) });
  });
  // The seats in the house's order, as the leads are.
  return new Map(house.leads.map((lead) => [lead.id, seats.get(lead.id)!]));
}

/** When the first waiting move among `seats` comes due (never before `now`), so the room is drawn again then; Infinity with none. Pure. */
export function nextLeadChange(seats: LeadSeats, house: House, now: number): number {
  const due = Math.min(...house.leads.map((lead) => {
    const seat = seats.get(lead.id);
    return seat ? dueAt(lead, seat) : Infinity;
  }));
  return due === Infinity ? due : Math.max(now, due);
}
