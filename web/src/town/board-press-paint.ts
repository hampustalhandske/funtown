import { CHECKS, RED } from "./colours.ts";
import { INK } from "./kit/clay.tsx";
import { pressAt, SHRINK, SMALLEST_WORD } from "./board-press.ts";
import type { Row, Words } from "./board-words.ts";
import { FACE, type Picture, type Point } from "./trail.ts";

/**
 * Paints the pressed board's words onto the face, under the shrunk picture: each step's name by its stop, three columns
 * (where the project is, the ticket counts, the PRs and the newest parked idea) and, on an old file, a band across the top
 * of the words. The words are the model's rows (`Words`), styled by their kind and laid out here; nothing is smaller than
 * `SMALLEST_WORD` canvas pixels.
 */

/** The bundled font, loaded by the page (`@fontsource-variable/recursive`) before the words are painted. */
export const FONT = '"Recursive Variable", system-ui, sans-serif';
const SOFT = "#6d6573";
const FAINT = "#cfcad2";
const BAND = "#efe7d9";
const BAND_INK = "#8a5a0c";
const DONE_NAME = "#7a7280";

/** Where the words start (the rule above them) and each column's left edge and width. */
const RULE_Y = 584;
const MARGIN = 70;
const COLUMNS = [{ x: MARGIN, width: 620 }, { x: 720, width: 580 }, { x: 1330, width: FACE.width - MARGIN - 1330 }] as const;
/** The first row's baseline, below the rule. */
const FIRST_ROW = 646;
/** The band across the top of an old file's words, in place of the rule: its top, its height and its words' baseline. */
const BAND_TOP = 568;
const BAND_HEIGHT = 44;
const BAND_BASELINE = 599;
/** The open PRs' rows' distance apart, which fits six, "and N more" and a parked idea above the face's foot. */
const PR_PITCH = 30;
/**
 * Where the clay pieces cover the pressed face about their place, in canvas pixels (from `board-pieces.ts`' sizes, shrunk with
 * the picture): the cap round its stop, and the crown, which hovers above its place, or lower, down to it, near the board's top.
 */
const CAP_BOX = { half: 60, up: 45, down: 45 };
const CROWN_BOX = { half: 55, top: 105, bottom: -10 };

/** How a word is painted; `max` cuts it to that width with "…". */
type Style = { size?: number; weight?: number; colour?: string; align?: CanvasTextAlign; max?: number };
/** A rectangle on the face, in canvas pixels. */
export type Box = { left: number; right: number; top: number; bottom: number };
/** A step's name as placed: its (maybe cut) text, its baseline at `x`, `y` with `align`, its look, and the box it covers. */
export type NamePlace = { text: string; x: number; y: number; align: CanvasTextAlign; size: number; weight: number; colour: string; box: Box };
/** The width of `text` at `size` and `weight` in the bundled font. */
type Measure = (text: string, size: number, weight: number) => number;

/** `s` cut so it is at most `width` wide by `measure`, with "…" in place of what went. */
function cut(s: string, width: number, measure: (s: string) => number): string {
  if (measure(s) <= width) return s;
  let end = s.length;
  while (end > 0 && measure(`${s.slice(0, end).trimEnd()}…`) > width) end--;
  return `${s.slice(0, end).trimEnd()}…`;
}

/** `g`'s measure in the bundled font. */
const measureOn = (g: CanvasRenderingContext2D): Measure => (s, size, weight) => {
  g.font = `${weight} ${size}px ${FONT}`;
  return g.measureText(s).width;
};

/** Paints `s` with its baseline at `y` and its left edge (or its middle or right with `align`) at `x`. */
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, { size = SMALLEST_WORD, weight = 500, colour = INK, align = "left", max }: Style = {}) {
  g.font = `${weight} ${size}px ${FONT}`;
  g.fillStyle = colour;
  g.textAlign = align;
  g.fillText(max === undefined ? s : cut(s, max, (t) => g.measureText(t).width), x, y);
}

/** Paints `s` in lines at most `width` wide and `lines` many, the last cut with "…"; returns the baseline the next row may use. */
function wrap(g: CanvasRenderingContext2D, s: string, x: number, y: number, width: number, lines: number, style: Style): number {
  const { size = SMALLEST_WORD, weight = 500 } = style;
  g.font = `${weight} ${size}px ${FONT}`;
  const rows: string[] = [];
  let row = "";
  for (const word of s.split(/\s+/)) {
    if (row && g.measureText(`${row} ${word}`).width > width) {
      rows.push(row);
      row = word;
    } else row = row ? `${row} ${word}` : word;
  }
  rows.push(row);
  const shown = rows.slice(0, lines);
  if (rows.length > lines) shown[lines - 1] = cut(`${shown[lines - 1]} ${rows[lines]}`, width, (t) => g.measureText(t).width);
  shown.forEach((line, i) => text(g, line, x, y + i * Math.round(size * 1.2), { ...style, max: width }));
  return y + shown.length * Math.round(size * 1.2);
}

/** A round marker: filled with `fill`, or hollow in `ring` when there is none. */
function marker(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | null, ring = INK) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  } else {
    g.strokeStyle = ring;
    g.lineWidth = 4;
    g.stroke();
  }
}

const overlaps = (a: Box, b: Box, pad = 0) => a.left - pad < b.right && b.left - pad < a.right && a.top - pad < b.bottom && b.top - pad < a.bottom;

/**
 * Where each stop's name goes on the pressed face, one per stop in the stops' order, by `measure`: the current one first,
 * larger and in the project's colour, then outward from it along the road. Each has twelve places round its stop (under,
 * over, left, right, the four corners, then the four sides again a line further out); of those that run into no name
 * already placed, the cap or the crown, and stay on the picture, it takes the one that covers least of the road, the
 * stones, the gate and the other stops. When any name finds no such place, every name is cut shorter with "…" together
 * and the whole layout is tried again; at the shortest cut a name with no clean place takes its least crowded one. Pure.
 */
export function stopNamePlaces(board: Picture, measure: Measure): NamePlace[] {
  const crowded = board.stops.length > 10;
  const room = crowded ? 150 : 200;
  const road = board.route.map(pressAt);
  const stops = board.stops.map((s) => pressAt(s));
  const rings = board.stops.map((s) => (s.state === "now" ? 62 : s.state === "done" ? 40 : 30) * SHRINK * (crowded ? 0.8 : 1));
  const blocks = [
    ...board.stones.map((s) => ({ ...pressAt(s), r: s.r * 1.15 * SHRINK + 4 })),
    ...(board.gate ? [{ ...pressAt(board.gate), r: 30 }] : []),
  ];
  const pieces: Box[] = [];
  if (board.cap.on === "stop") {
    const c = pressAt(board.cap);
    pieces.push({ left: c.x - CAP_BOX.half, right: c.x + CAP_BOX.half, top: c.y - CAP_BOX.up, bottom: c.y + CAP_BOX.down });
  }
  if (board.crown) {
    const c = pressAt(board.crown);
    pieces.push({ left: c.x - CROWN_BOX.half, right: c.x + CROWN_BOX.half, top: c.y - CROWN_BOX.top, bottom: c.y - CROWN_BOX.bottom });
  }
  const picture: Box = { left: MARGIN / 2, right: FACE.width - MARGIN / 2, top: 4, bottom: RULE_Y - 8 };

  // The current stop first, then outward from it along the road, so the crowd round the cap and the crown is placed first.
  const current = Math.max(0, board.stops.findIndex((s) => s.state === "now"));
  const order = board.stops.map((_, i) => i).sort((a, b) => Math.abs(a - current) - Math.abs(b - current) || a - b);
  /** The names laid out with each at most `share` of `room` wide (at least four and a bit of its size), and whether every one found a clean place. */
  const layout = (share: number) => {
    const placed: NamePlace[] = [];
    let clean = true;
    for (const i of order) {
      const stop = board.stops[i];
      const now = stop.state === "now";
      const [size, weight] = now ? [30, 760] : [SMALLEST_WORD, 520];
      const colour = now ? board.colour : stop.state === "done" ? DONE_NAME : INK;
      const { x, y } = stops[i];
      // How far from the stop's middle a name keeps, across and up or down, and how far out the corner places are.
      const capHere = board.cap.on === "stop" && now;
      const [rx, ry, corner] = capHere ? [CAP_BOX.half, CAP_BOX.down, 1] : [rings[i], rings[i], 0.7];
      const widthOf = (s: string) => measure(s, size, weight);
      const covered = (box: Box) =>
        road.filter((p) => p.x > box.left && p.x < box.right && p.y > box.top && p.y < box.bottom).length +
        40 * [...blocks, ...stops.flatMap((p, j) => (j === i ? [] : [{ ...p, r: rings[j] }]))].filter((c) => overlaps(box, { left: c.x - c.r, right: c.x + c.r, top: c.y - c.r, bottom: c.y + c.r })).length;
      let best: { place: NamePlace; cost: number } | null = null;
      let fallback: { place: NamePlace; cost: number } | null = null;
      const shown = cut(stop.label, Math.max(room * share, 4.2 * size), widthOf);
      const w = widthOf(shown);
      // Each place as the box's left edge and its top: under, over, left, right, the corners, then the same four sides a
      // line further out.
      const [up, down] = [size * 0.8, size * 0.2];
      const [cx, cy] = [rx * corner, ry * corner];
      const spots: Point[] = [0, size + 4].flatMap((far, ring) => [
        { x: x - w / 2, y: y + ry + 6 + far },
        { x: x - w / 2, y: y - ry - 6 - size - far },
        { x: x - rx - 10 - w - far, y: y - up / 2 },
        { x: x + rx + 10 + far, y: y - up / 2 },
        ...(ring === 0
          ? [{ x: x + cx, y: y + cy }, { x: x - cx - w, y: y + cy }, { x: x + cx, y: y - cy - size }, { x: x - cx - w, y: y - cy - size }]
          : []),
      ]);
      for (const [k, spot] of spots.entries()) {
        const box = { left: spot.x, right: spot.x + w, top: spot.y, bottom: spot.y + size };
        const place: NamePlace = { text: shown, x: spot.x, y: spot.y + up, align: "left", size, weight, colour, box };
        const clashes = placed.filter((p) => overlaps(box, p.box, 4)).length + pieces.filter((p) => overlaps(box, p)).length;
        const off = box.left < picture.left || box.right > picture.right || box.top < picture.top || box.bottom - down > picture.bottom;
        const cost = covered(box) + k * 0.5;
        if (clashes === 0 && !off) {
          if (!best || cost < best.cost) best = { place, cost };
        } else if (!fallback || clashes * 1000 + cost < fallback.cost) fallback = { place, cost: clashes * 1000 + cost };
      }
      clean &&= best !== null;
      placed[i] = (best ?? fallback)!.place;
    }
    return { placed, clean };
  };
  const shares = [1, 0.75, 0];
  for (const share of shares.slice(0, -1)) {
    const { placed, clean } = layout(share);
    if (clean) return placed;
  }
  return layout(shares[shares.length - 1]).placed;
}

/** The left column: the project, where it is, what the file says and how old it is; or what to do about having no file. */
function left(g: CanvasRenderingContext2D, board: Picture, rows: Row[]) {
  const { x, width } = COLUMNS[0];
  let y = FIRST_ROW + 4;
  for (const row of rows) {
    switch (row.kind) {
      case "project":
        text(g, row.text, x, y, { size: 48, weight: 760, max: width });
        y += 46;
        break;
      case "no-file":
        y = wrap(g, row.text, x, y + 6, width, 4, { size: 28 });
        break;
      case "step":
        text(g, row.text, x, y, { size: 30, weight: 650, colour: board.colour, max: width });
        y += 38;
        break;
      case "spec":
        text(g, row.text, x, y, { size: 26, colour: SOFT, max: width });
        y += 36;
        break;
      case "summary":
        y = wrap(g, row.text, x, y + 4, width, 2, { size: 28 }) + 4;
        break;
      default:
        text(g, row.text, x, y + 12, { colour: SOFT });
    }
  }
}

/** The middle column: the ticket counts the file gives, each with its stone's look, blocked in red when above 0. */
function middle(g: CanvasRenderingContext2D, board: Picture, rows: Row[]) {
  const { x, width } = COLUMNS[1];
  let y = FIRST_ROW + 4;
  for (const row of rows) {
    if (row.kind === "no-counts") wrap(g, row.text, x, y, width, 3, { size: 28, colour: SOFT });
    else if (row.kind === "heading") {
      text(g, row.text, x, y, { size: 30, weight: 700 });
      y += 54;
    } else if (row.kind === "count") {
      const red = row.state === "blocked" && row.n > 0;
      marker(g, x + 14, y - 10, 11, row.state === "done" ? board.colour : red ? RED : null, red ? RED : INK);
      text(g, row.text, x + 40, y, { size: 30, weight: red ? 700 : 500, colour: red ? RED : INK });
      y += 46;
    }
  }
}

/** The right column: the open PRs with their checks, how many have merged and the newest parked idea. */
function right(g: CanvasRenderingContext2D, rows: Row[]) {
  const { x, width } = COLUMNS[2];
  let y = FIRST_ROW + 42;
  for (const row of rows) {
    switch (row.kind) {
      case "heading":
        text(g, row.text, x, FIRST_ROW + 4, { size: 30, weight: 700 });
        break;
      case "merged":
        text(g, row.text, x + width, FIRST_ROW + 4, { size: 26, weight: 700, colour: SOFT, align: "right" });
        break;
      case "pr": {
        // The title alone is cut, so the number, the checks and "draft" always show.
        marker(g, x + 12, y - 8, 10, CHECKS[row.checks]);
        g.font = `500 ${SMALLEST_WORD}px ${FONT}`;
        const [head, tail] = [`#${row.number} `, row.tail];
        const room = width - 34 - g.measureText(head).width - g.measureText(tail).width;
        text(g, `${head}${cut(row.title, room, (t) => g.measureText(t).width)}${tail}`, x + 34, y);
        y += PR_PITCH;
        break;
      }
      case "more":
        text(g, row.text, x, y, { colour: SOFT });
        y += PR_PITCH;
        break;
      case "parked-heading":
        text(g, row.text, x, y + 4, { weight: 700, colour: SOFT });
        y += PR_PITCH + 4;
        break;
      default:
        wrap(g, row.text, x, y, width, 1, { colour: SOFT });
        y += PR_PITCH;
    }
  }
}

/** Paints `words`, the pressed board's words for `board`, over a face whose picture is already shrunk and, when old, greyed. */
export function paintPress(g: CanvasRenderingContext2D, board: Picture, words: Words) {
  for (const name of stopNamePlaces(board, measureOn(g))) text(g, name.text, name.x, name.y, { size: name.size, weight: name.weight, colour: name.colour, align: name.align });
  if (words.band === null) {
    g.fillStyle = FAINT;
    g.fillRect(MARGIN, RULE_Y, FACE.width - 2 * MARGIN, 4);
  } else {
    g.fillStyle = BAND;
    g.fillRect(MARGIN, BAND_TOP, FACE.width - 2 * MARGIN, BAND_HEIGHT);
    text(g, words.band, FACE.width / 2, BAND_BASELINE, { size: 26, weight: 650, colour: BAND_INK, align: "center", max: FACE.width - 4 * MARGIN });
  }
  left(g, board, words.left);
  middle(g, board, words.middle);
  right(g, words.right);
}
