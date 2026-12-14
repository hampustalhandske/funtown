import { SplineCurve, Vector2 } from "three";
import type { Card, House } from "../../../server/types.ts";
import { isOldPhase } from "../phase-words.ts";
import { CHECKS } from "./colours.ts";
import { openPrs, pressWords, type Words } from "./board-words.ts";
import { colourFor } from "./kit/palette.ts";

/**
 * The whiteboard's treasure trail as a pure model, in the face's own pixels (x right, y down): a road from a start flag to
 * an X with one stop per step, the ticket stones beside the current leg, the gate, where the cap, the crown, the coins and
 * the chest go, and the press's words. The painter (`board-paint.ts`) and the board's clay pieces draw it.
 */

/** The board's face canvas, in pixels: 7 by 3.2 world units at about 293 to a unit. */
export const FACE = { width: 2048, height: 936 } as const;

export type Point = { x: number; y: number };
export type Stop = Point & { label: string; state: "done" | "now" | "later" };
export type Board = {
  /** `none` with no phase file, `old` when it was last written over 3 days ago, else `fresh`. */
  state: "none" | "old" | "fresh";
  /** The project's colour, which the road is inked in. */
  colour: string;
  /** Where the start flag stands: the road's start. */
  flag: Point;
  /** The X at the road's end; null with no phase file. */
  end: Point | null;
  /** The road from the flag to the X, as a dense line of points; empty with no phase file. */
  route: Point[];
  /** How much of the road, from the flag, is inked: a share of its length, 0 to 1 (`partOf` gives the points). */
  inked: number;
  stops: Stop[];
  /** One stone per counted ticket (at most `MAX_STONES`), beside the current leg; `r` its size across the road. */
  stones: Stone[];
  /** The red gate across the road at the first blocked stone, and the road's heading there; null with none blocked. */
  gate: (Point & { angle: number }) | null;
  /** The lead's cap magnet: on the current stop, else on the ledge at `x` across the face, fallen when the file is old. */
  cap: ({ on: "stop" } & Point) | { on: "ledge"; x: number; fallen: boolean };
  /** The crown magnet, the one "your move" sign, and what it is on; null when nothing waits on you. */
  crown: ({ on: "stop" | "flag" | "gate" } & Point) | null;
  /** The first `MAX_COINS` open PRs, newest number first: on the last leg, or on the ledge with no phase file. */
  coins: Coin[];
  /** The chest on the ledge at `x` across the face, and how many merged coins it heaps (none until merged PRs are read). */
  chest: { x: number; coins: number };
  /** The pressed board's words, which are also its lines in the accessible list. */
  words: Words;
};
/** The board without its words: all the resting face and the clay pieces draw. */
export type Picture = Omit<Board, "words">;
export type Stone = Point & { r: number; state: "done" | "blocked" | "open" };
/** An open PR's coin: `rim` its checks' colour, `seal` while the Queen's review of it is ready. */
export type Coin = { number: number; rim: string; seal: boolean } & (({ on: "face" } & Point) | { on: "ledge"; x: number });

/** The most coins drawn for open PRs and for merged ones in the chest. */
const MAX_COINS = 6;
const MAX_CHEST = 40;
/** How far apart coins stand, along the road or the ledge, in pixels: a coin is about 105 across. */
const COIN_PITCH = 120;
/** On the ledge: the chest's middle from the face's right edge with no X above it, how far left of it the first coin leans, and the cap's place with no stop above it. */
const CHEST_EDGE = 200;
const LEDGE_COINS = 290;
const CAP_LEDGE_X = 420;

/** How wide the road is drawn, in pixels. */
export const ROAD = 34;
/** The most stones drawn; past `SMALL_PAST` they are smaller, past `ONE_LANE` they stand in two staggered lanes. */
const MAX_STONES = 30;
const SMALL_PAST = 18;
const ONE_LANE = 9;
/** How far along the road the first stone is from its stop, and the last from the next stop, clear of the stop's ring. */
const STONE_GAP = 110;
/** How far a stone keeps from a stop's middle, past its own size: a current stop's ring is 71 across its middle. */
const STOP_CLEAR = 75;

/** The road's turning points: one winding row up to `ONE_ROW` steps, two rows (out along the top, back along the bottom) beyond. */
const ROUTE_ONE = [[170, 770], [330, 560], [300, 330], [560, 190], [860, 320], [1120, 520], [1400, 430], [1560, 230], [1790, 260], [1890, 470], [1850, 650]];
const ROUTE_TWO = [[140, 220], [520, 150], [900, 260], [1300, 160], [1720, 240], [1920, 430], [1700, 590], [1300, 520], [900, 640], [500, 560], [190, 760]];
const ONE_ROW = 10;
/** The road before the first stop, as a share of one leg. */
const LEAD_IN = 0.25;
/** Where the flag stands on a board with no phase file. */
const NO_FILE_FLAG: Point = { x: 150, y: 760 };

/** A Catmull-Rom curve through `pts`, sampled `per` times a span. */
const sample = (pts: number[][], per = 24): Point[] =>
  new SplineCurve(pts.map(([x, y]) => new Vector2(x, y))).getPoints(per * (pts.length - 1)).map(({ x, y }) => ({ x, y }));

/** The length along `route` up to each of its points. */
function lengths(route: Point[]): number[] {
  const lens = [0];
  for (let i = 1; i < route.length; i++) lens.push(lens[i - 1] + Math.hypot(route[i].x - route[i - 1].x, route[i].y - route[i - 1].y));
  return lens;
}

/** The point `s` pixels along `route` (its lengths `lens`), and the road's heading there in radians. */
function walk(route: Point[], lens: number[], s: number): Point & { angle: number } {
  const at = Math.min(lens[lens.length - 1], Math.max(0, s));
  // The first point at or past `at`, found by halving (this runs often).
  let [lo, i] = [1, lens.length - 1];
  while (lo < i) {
    const mid = (lo + i) >> 1;
    if (lens[mid] < at) lo = mid + 1;
    else i = mid;
  }
  const [a, b] = [route[i - 1], route[i]];
  const k = (at - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** The point `s` pixels along `route` (its lengths `lens`), without the heading. */
function pointAt(route: Point[], lens: number[], s: number): Point {
  const { x, y } = walk(route, lens, s);
  return { x, y };
}

/** The points of `route` from share `from` to share `to` of its length, both ends included: for stroking part of the road. */
export function partOf(route: Point[], from: number, to: number): Point[] {
  const lens = lengths(route);
  const total = lens[lens.length - 1];
  return [pointAt(route, lens, from * total), ...route.filter((_, i) => lens[i] > from * total && lens[i] < to * total), pointAt(route, lens, to * total)];
}

/**
 * Whether any lead of `house` has a card in `cards`: what `boardOf`'s `carded` is. Only a card gives the crown, so a
 * character that waits with no card (a terminal-only session's ask) never does.
 */
export const hasCard = (cards: Card[], house: House): boolean => cards.some((card) => house.leads.some((l) => l.id === card.lead));

/**
 * The board for `house` at the page's clock `now` (old is judged by it); `carded` is whether any of its characters has a
 * card, which puts the crown on the current stop, or on the start flag when there is none; else a blocked ticket on a fresh
 * file puts it on the gate. Pure.
 */
export function boardOf(house: House, carded: boolean, now: number): Board {
  const file = house.phase;
  const state = !file ? "none" : isOldPhase(file.at, now) ? "old" : "fresh";
  const parcels = openPrs(house).slice(0, MAX_COINS);
  const trail = file ? trailOf(file, parcels.length) : { flag: NO_FILE_FLAG, end: null, route: [], inked: 0, stops: [], stones: [], gate: null, coins: [] };
  const current = trail.stops.find((s) => s.state === "now");
  const chestX = trail.end ? Math.min(trail.end.x, FACE.width - CHEST_EDGE) : FACE.width - CHEST_EDGE;
  return {
    state,
    colour: colourFor(house.project),
    ...trail,
    cap: current && state === "fresh" ? { on: "stop", x: current.x, y: current.y } : { on: "ledge", x: current?.x ?? CAP_LEDGE_X, fallen: state === "old" },
    crown: carded ? { on: current ? "stop" : "flag", x: (current ?? trail.flag).x, y: (current ?? trail.flag).y } : trail.gate && state === "fresh" ? { on: "gate", x: trail.gate.x, y: trail.gate.y } : null,
    coins: parcels.map((parcel, i): Coin => ({
      number: parcel.number,
      rim: CHECKS[parcel.checks],
      seal: parcel.review?.state === "ready",
      ...(trail.coins[i] ? { on: "face", ...trail.coins[i] } : { on: "ledge", x: chestX - LEDGE_COINS - i * COIN_PITCH }),
    })),
    chest: { x: chestX, coins: Math.min(MAX_CHEST, house.merged ?? 0) },
    words: pressWords(house, now, trail.stops),
  };
}

/**
 * The trail a phase file draws, with `coins` coins on its last leg. Stops sit by position: before the phase done, the phase
 * now, after it later; a phase not among the steps marks none, and a file with no steps gets one stop, its phase.
 */
function trailOf(file: NonNullable<House["phase"]>, coins: number) {
  const labels = file.steps && file.steps.length > 0 ? file.steps : [file.phase];
  const current = labels.indexOf(file.phase);
  const n = labels.length;
  const route = sample(n > ONE_ROW ? ROUTE_TWO : ROUTE_ONE);
  const lens = lengths(route);
  const total = lens[lens.length - 1];

  // Every leg is as long, but the stones' leg is longer by what its stones take, which depends on where the leg bends (so
  // it is laid out again until that settles, a stone past the road's end asking for one more stone's length), and the last
  // leg ends in the coins, one pitch apart and one before the X.
  const coinsTake = coins === 0 ? 0 : (coins + 0.5) * COIN_PITCH;
  const kinds = file.tickets ? stoneStates(file.tickets) : [];
  const stoneLeg = Math.max(0, current);
  let stonesTake = kinds.length === 0 ? 0 : 2 * STONE_GAP + kinds.length * 20;
  let leg = 0;
  const stopAt = (i: number) => (LEAD_IN + i) * leg + (i > stoneLeg ? stonesTake : 0);
  let stops: Stop[] = [];
  let laid: Laid[] = [];
  for (let tries = 0; tries < 8; tries++) {
    leg = (total - stonesTake - coinsTake) / (n + LEAD_IN);
    stops = labels.map((label, i): Stop => ({ ...pointAt(route, lens, stopAt(i)), label, state: current < 0 || i > current ? "later" : i === current ? "now" : "done" }));
    laid = layStones(route, lens, stopAt(stoneLeg) + STONE_GAP, kinds, stops);
    const short = kinds.length - laid.length;
    const needs = (laid.length === 0 ? 0 : laid[laid.length - 1].s - laid[0].s) + 2 * STONE_GAP + short * STONE_GAP;
    if ((short === 0 && Math.abs(needs - stonesTake) < 2) || tries === 7) break;
    stonesTake = Math.max(needs, short > 0 ? stonesTake + short * STONE_GAP : 0);
  }
  const gate = laid.find((stone) => stone.state === "blocked");
  return {
    flag: route[0],
    end: route[route.length - 1],
    route,
    inked: current < 0 ? 0 : stopAt(current) / total,
    stops,
    stones: laid.map(({ x, y, r, state }) => ({ x, y, r, state })),
    gate: gate ? walk(route, lens, gate.s) : null,
    coins: Array.from({ length: coins }, (_, i) => pointAt(route, lens, total - coinsTake + (i + 0.5) * COIN_PITCH)),
  };
}

/** A stone as laid, with `s`, how far along the road it stands beside. */
type Laid = Stone & { s: number };

/**
 * Lays one stone of each of `kinds` beside the road from `from` pixels along it, in order: each at the first place along the
 * road that keeps it clear of the stones before it, the whole road and the `stops`, and on the face. Up to `ONE_LANE` stones
 * stand in one lane, more in two staggered lanes, all on the outside of the way the road bends. Stops at the road's end: the
 * stones that found no place there are left out, and the caller lays them all again on a longer leg.
 */
function layStones(route: Point[], lens: number[], from: number, kinds: Stone["state"][], stops: Stop[]): Laid[] {
  if (kinds.length === 0) return [];
  const r = kinds.length > SMALL_PAST ? 13 : 22;
  const lanes = kinds.length > ONE_LANE ? 2 : 1;
  const apart = 2.5 * r + 8;
  const offset = (lane: number) => ROAD / 2 + r + 12 + lane * (2 * r + 10);
  const [start, end] = [walk(route, lens, from), walk(route, lens, from + kinds.length * apart)];
  const side = Math.sin(end.angle - start.angle) > 0 ? -1 : 1;
  const laid: Laid[] = [];
  // Whether `p` is more than `d` from every point of `points`, by squared distances (this runs often).
  const away = (p: Point, points: Point[], d: number) => points.every((q) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 > d * d);
  // The cheap tests first: most places are turned down by the stone laid just before.
  const clear = (p: Point) =>
    !laid.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < apart) &&
    Math.min(p.x, p.y, FACE.width - p.x, FACE.height - p.y) > r * 1.25 + 10 &&
    away(p, stops, STOP_CLEAR + r * 1.25) &&
    away(p, route, ROAD / 2 + r + 6);
  const roadEnd = lens[lens.length - 1];
  let s = from;
  for (const [j, state] of kinds.entries()) {
    const tries = lanes === 1 ? [0] : [j % 2, 1 - (j % 2)];
    let placed = false;
    for (; !placed && s <= roadEnd; s += 4) {
      const p = walk(route, lens, s);
      for (const lane of tries) {
        const at = { x: p.x - Math.sin(p.angle) * side * offset(lane), y: p.y + Math.cos(p.angle) * side * offset(lane) };
        if (placed || !clear(at)) continue;
        laid.push({ ...at, r, state, s });
        placed = true;
      }
    }
    if (!placed) break;
    s -= 4;
  }
  return laid;
}

/** The stones' states for `tickets`: done, then blocked, then open; over `MAX_STONES` the drawn ones keep the done share, rounded, and a blocked ticket keeps one. */
function stoneStates(tickets: NonNullable<NonNullable<House["phase"]>["tickets"]>): Stone["state"][] {
  const [done, blocked, open] = [tickets.done ?? 0, tickets.blocked ?? 0, tickets.open ?? 0];
  const total = done + blocked + open;
  const counts: [number, number, number] = [done, blocked, open];
  if (total > MAX_STONES) {
    counts[0] = Math.min(Math.round((MAX_STONES * done) / total), MAX_STONES - Math.min(1, blocked));
    counts[1] = open === 0 ? MAX_STONES - counts[0] : Math.max(Math.min(1, blocked), Math.min(MAX_STONES - counts[0], Math.round((MAX_STONES * blocked) / total)));
    counts[2] = MAX_STONES - counts[0] - counts[1];
  }
  return (["done", "blocked", "open"] as const).flatMap((state, i) => Array<Stone["state"]>(counts[i]).fill(state));
}
