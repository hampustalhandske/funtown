import { WAITING_ON, type House, type Lead } from "../../../server/types.ts";
import { MIN_STAY_MS, again, atBoard, leadSpot } from "./interior.ts";
import { BOARD_EDGE, drawFrom, partAt, partEnd, type Draw } from "./lead-draw.ts";
import type { Pose, Spot } from "./layout.ts";
import { poseOf } from "./placed.ts";

/**
 * Where a house's leads stand in its room, and when they move: the desk at the front left, the watch spot while the helpers
 * it sent out are still out, the planning table in plan mode, and the board's edge while a lead draws a new step on it
 * (`lead-draw.ts`). The places are the room's frame (`interior.ts`); the memory (`leadsAfter`) is the workers' (`seatsAfter`)
 * for leads: a move only after `MIN_STAY_MS`, never while one asks, is stuck or rests, and a draw when its own phase changes. Pure.
 */

/** A lead's place: its desk, the watch spot at the front left toward the room, or the planning table. */
export type LeadPlace = "desk" | "watch" | "table";
/** Where a lead stands as the room draws it: one of its places, or the board's edge while it walks there and draws. */
export type LeadWhere = LeadPlace | "board";

/** The way a lead faces: toward the room (0, +z), as the camera looks at it, toward the board (-z), or toward the table (+x). */
export const TOWARD_ROOM = 0;
export const TOWARD_BOARD = Math.PI;
const TOWARD_TABLE = Math.PI / 2;

/** One spot a lead stands on, and the way it faces there. */
type Stand = { at: Spot; facing: number };

/**
 * Each place's words for the room's list, and the spots a lead stands on there. A lead that rests where it stands sits on a
 * stool only where the place says (`sitting`: its words then). The desk's spot is its house's `desk`-th lead's (`leadSpot`);
 * the others' are the same for every lead, taken in order from the lowest free one, and a crowd past them stands again from the
 * first ones, each round a little off (`again`).
 *
 * The watch spots are in the front left, toward the room from the desks, beside the board's left end and clear of the board
 * from the king's place: the first where the first watcher stands, the second by it. The planning table's are its front end,
 * just clear of the board's right end, facing the table across the room, then by the table on the aisle's side, facing it:
 * the table's other sides are behind its planners and the workers in its front corner, from the king's place. The board's edge
 * is just left of the board's left end, in front of the ledge, facing the board. Every first place of each kind is in the king's
 * view and covers neither the board's face nor any worker's place, and none is more than half hidden by a worker or another
 * lead's place (`tests/town/lead-places.test.ts` checks it by projecting through the king's camera).
 */
const PLACES: Record<LeadWhere, { words: string; sitting?: string; spots: (desk: number) => Stand[] }> = {
  desk: { words: "at its desk", sitting: "resting at its desk", spots: (desk) => [{ at: leadSpot(desk), facing: TOWARD_ROOM }] },
  watch: {
    words: "at the watch spot",
    spots: () => [{ at: { x: -3.05, z: -2.6 }, facing: TOWARD_ROOM }, { at: { x: -2.45, z: -2.65 }, facing: TOWARD_ROOM }],
  },
  table: {
    words: "at the planning table",
    spots: () => [{ at: { x: 3.85, z: -4.4 }, facing: TOWARD_ROOM }, { at: { x: 2.2, z: -2.5 }, facing: TOWARD_TABLE }],
  },
  board: { words: "at the board", spots: () => [{ at: BOARD_EDGE, facing: TOWARD_BOARD }] },
};

/** Where lead `index` of `place` stands, and the way it faces: the `index`-th of its kind (a desk's is the house's `desk`-th lead's). */
export function leadPlaceAt(place: LeadWhere, index: number, desk: number): Stand {
  const spots = PLACES[place].spots(desk);
  const base = spots[index % spots.length];
  return { at: again(base.at, -1, Math.floor(index / spots.length)), facing: base.facing };
}

/** Where lead `lead` wants to stand: the planning table in plan mode, else the watch spot while it works and waits on agents, else its desk. */
export const wantedPlace = (lead: Lead): LeadPlace =>
  lead.plan ? "table" : lead.stage === "working" && lead.activity?.startsWith(WAITING_ON) ? "watch" : "desk";

/**
 * A lead's seat: its place, which of that kind (a desk's is its house's, so 0), when it came there, and where it stands as of
 * the house and time it was last worked out for (at the board's edge while it walks there or draws, `atBoard`). `phase` is the
 * phase it last saw (absent: none), `draw` the draw it is in and `queued` that one more follows it, for a change that came
 * during it.
 */
export type LeadSeat = {
  place: LeadPlace; index: number; since: number; at: Spot; facing: number; phase?: string; draw?: Draw; queued?: true;
};
/** Every lead in a room's seat, by its id. */
export type LeadSeats = ReadonlyMap<string, LeadSeat>;

/** A lead as the room places it: where it stands, and its pose there. */
export type Standing = { place: LeadWhere; pose: Pose };

/** Whether a lead in `pose` at `place` sits on a stool: it rests where the place has one (its desk). */
export const sitsAt = (p: Standing): boolean => p.pose === "idle" && PLACES[p.place].sitting !== undefined;

/** Where a lead is, in words for the room's list: its place's words, or its resting words where it sits. */
export const placeWords = (p: Standing): string => (sitsAt(p) ? PLACES[p.place].sitting! : PLACES[p.place].words);

/** When lead `lead` in `seat` may move to the place it wants, or Infinity when it stays: it wants none, it draws, or it asks, is stuck or rests. */
const dueAt = (lead: Lead, seat: LeadSeat): number =>
  !seat.draw && lead.stage === "working" && wantedPlace(lead) !== seat.place ? seat.since + MIN_STAY_MS : Infinity;

/** Whether `lead` may start a draw: it works or rests; an asking or stuck lead keeps to its question. */
const mayDraw = (lead: Lead): boolean => lead.stage === "working" || poseOf(lead) === "idle";

/** `seat` standing where its draw puts it at `now`: at the board's edge facing the board while it walks there or draws, else at its place. */
function stood(seat: LeadSeat, desk: number, now: number): LeadSeat {
  const draw = seat.draw && { ...seat.draw, part: partAt(seat.draw, now) };
  return { ...seat, draw, ...(atBoard(draw) ? leadPlaceAt("board", 0, desk) : leadPlaceAt(seat.place, seat.index, desk)) };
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
    seats.set(lead.id, { place, index, since: now, phase: moving.get(lead.id)?.phase ?? lead.phase?.phase, ...leadPlaceAt(place, index, desk) });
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
