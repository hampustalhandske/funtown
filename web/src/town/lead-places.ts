import { WAITING_ON, type House, type Lead } from "../../../server/types.ts";
import { MIN_STAY_MS, again, leadSpot } from "./interior.ts";
import { BOARD_EDGE, DRAW_MS, drawFrom, partAt, partEnd, type Draw } from "./lead-draw.ts";
import { poseOf, type Pose, type Spot } from "./layout.ts";

export { BOARD_EDGE, DRAW_MS };

/**
 * Where a house's leads stand in its room, and when they move: the desk at the front left, the watch spot while the helpers
 * it sent out are still out, the planning table in plan mode, and the board's edge while a lead draws a new step on it
 * (`lead-draw.ts`). The places are the room's frame (`interior.ts`); the memory (`leadsAfter`) is the workers' (`seatsAfter`)
 * for leads: a move only after `MIN_STAY_MS`, never while one asks, is stuck or rests, and a draw when its own phase changes. Pure.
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

/**
 * A lead's seat: its place, which of that kind (a desk's is its house's, so 0), when it came there, and where it stands as of
 * the house and time it was last worked out for (`board`: at the board's edge, walking there or drawing). `phase` is the phase
 * it last saw (absent: none), `draw` the draw it is in and `queued` that one more follows it, for a change that came during it.
 */
export type LeadSeat = {
  place: LeadPlace; index: number; since: number; at: Spot; facing: number; board: boolean; phase?: string; draw?: Draw; queued?: true;
};
/** Every lead in a room's seat, by its id. */
export type LeadSeats = ReadonlyMap<string, LeadSeat>;

/** A lead as the room places it: at one of its places, or `board` while it walks to the board's edge and draws there. */
export type Standing = { place: LeadPlace | "board"; pose: Pose };

/** Whether a lead in `pose` at `place` sits on a stool: it rests at its desk. At the table, the watch spot or the board it stands. */
export const sitsAt = (p: Standing): boolean => p.place === "desk" && p.pose === "idle";

/** Where a lead is, in words for the room's list: at its desk (resting there when it sits), at the watch spot, at the planning table or at the board. */
export const placeWords = (p: Standing): string =>
  p.place === "board" ? "at the board" : p.place === "watch" ? "at the watch spot" : p.place === "table" ? "at the planning table" : sitsAt(p) ? "resting at its desk" : "at its desk";

/** When lead `lead` in `seat` may move to the place it wants, or Infinity when it stays: it wants none, it draws, or it asks, is stuck or rests. */
const dueAt = (lead: Lead, seat: LeadSeat): number =>
  !seat.draw && lead.stage === "working" && wantedPlace(lead) !== seat.place ? seat.since + MIN_STAY_MS : Infinity;

/** Whether `lead` may start a draw: it works or rests; an asking or stuck lead keeps to its question. */
const mayDraw = (lead: Lead): boolean => lead.stage === "working" || poseOf(lead) === "idle";

/** `seat` standing where its draw puts it at `now`: at the board's edge facing the board while it walks there or draws, else at its place. */
function stood(seat: LeadSeat, desk: number, now: number): LeadSeat {
  const home = leadPlaceAt(seat.place, seat.index, desk);
  const draw = seat.draw && { ...seat.draw, part: partAt(seat.draw, now) };
  const board = draw !== undefined && draw.part !== "back";
  return { ...seat, draw, board, at: board ? BOARD_EDGE : home.at, facing: board ? TOWARD_BOARD : home.facing };
}

/**
 * `seat` of `lead` (house desk `desk`) at `now`, with its draw run on and its phase read. A draw that is over leaves the lead
 * home, its minimum stay counted from its return, and starts the one more that was waiting for it. A lead that may draw and sees
 * a phase other than the one it last saw takes it, and draws it (after the draw it is in, only the newest) when it is a phase;
 * a phase gone is taken without a draw. An asking or stuck lead sees nothing until it may draw again.
 */
function advanced(seat: LeadSeat, lead: Lead, desk: number, now: number): LeadSeat {
  const home = leadPlaceAt(seat.place, seat.index, desk).at;
  let next = seat;
  if (next.draw && now >= next.draw.backAt) {
    const { draw, queued, ...rest } = next;
    next = { ...rest, since: draw.backAt };
    if (queued) next = { ...next, draw: drawFrom(home, draw.backAt) };
  }
  const seen = lead.phase?.phase;
  if (mayDraw(lead) && seen !== next.phase) {
    next = { ...next, phase: seen };
    if (seen !== undefined) next = next.draw ? { ...next, queued: true } : { ...next, draw: drawFrom(home, now) };
  }
  return stood(next, desk, now);
}

/**
 * The room's lead seats at `now`, after `before` (empty for a room just opened, which seats everyone at once, with no draw): a
 * newcomer takes the place it wants at once, the lowest free one of its kind, a lead gone is dropped and its place stays free
 * (nobody shifts up), and a lead that wants another place moves there once it has been where it is for `MIN_STAY_MS`, the
 * newest wanted place counting, unless it asks, is stuck, rests or draws. A lead whose own phase changes draws it (`advanced`).
 * A desk follows its lead's place in the house. Pure.
 */
export function leadsAfter(before: LeadSeats, house: House, now: number): LeadSeats {
  const seats = new Map<string, LeadSeat>();
  const moving = new Map<string, LeadSeat>();
  house.leads.forEach((lead, desk) => {
    const seat = before.get(lead.id);
    if (!seat) return;
    const next = advanced(seat, lead, desk, now);
    (dueAt(lead, next) > now ? seats : moving).set(lead.id, next);
  });
  house.leads.forEach((lead, desk) => {
    if (seats.has(lead.id)) return;
    const place = wantedPlace(lead);
    const taken = new Set([...seats.values()].filter((s) => s.place === place).map((s) => s.index));
    let index = 0;
    while (place !== "desk" && taken.has(index)) index++;
    seats.set(lead.id, { place, index, since: now, board: false, phase: moving.get(lead.id)?.phase ?? lead.phase?.phase, ...leadPlaceAt(place, index, desk) });
  });
  // The seats in the house's order, as the leads are.
  return new Map(house.leads.map((lead) => [lead.id, seats.get(lead.id)!]));
}

/** When the first waiting move or part of a draw among `seats` comes due (never before `now`), so the room is drawn again then; Infinity with none. Pure. */
export function nextLeadChange(seats: LeadSeats, house: House, now: number): number {
  const due = Math.min(...house.leads.map((lead) => {
    const seat = seats.get(lead.id);
    return seat ? Math.min(dueAt(lead, seat), seat.draw ? partEnd(seat.draw) : Infinity) : Infinity;
  }));
  return due === Infinity ? due : Math.max(now, due);
}
