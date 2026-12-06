import { CHECKS } from "./colours.ts";
import { INK } from "./kit/clay.tsx";
import { pressAt, SHRINK, SMALLEST_WORD } from "./board-press.ts";
import { FACE, type Board } from "./trail.ts";

/**
 * Paints the pressed board's words onto the face, under the shrunk picture: each step's name under its stop, three columns
 * (where the project is, the ticket counts, the PRs and the newest parked idea) and, on an old file, a band across the top.
 * The words are the model's (`board.words`), laid out here; nothing is smaller than `SMALLEST_WORD` canvas pixels.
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
/** The band across the top of an old file's press: its height and its words' baseline. */
const BAND_HEIGHT = 64;
const BAND_BASELINE = 44;
/** The open PRs' rows' distance apart, which fits six, "and N more" and a parked idea above the face's foot. */
const PR_PITCH = 30;

/** How a word is painted; `max` cuts it to that width with "…". */
type Style = { size?: number; weight?: number; colour?: string; align?: CanvasTextAlign; max?: number };

/** `s` cut so it is at most `width` wide in the current font, with "…" in place of what went. */
function fit(g: CanvasRenderingContext2D, s: string, width: number): string {
  if (g.measureText(s).width <= width) return s;
  let end = s.length;
  while (end > 0 && g.measureText(`${s.slice(0, end).trimEnd()}…`).width > width) end--;
  return `${s.slice(0, end).trimEnd()}…`;
}

/** Paints `s` with its baseline at `y` and its left edge (or its middle or right with `align`) at `x`. */
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, { size = SMALLEST_WORD, weight = 500, colour = INK, align = "left", max }: Style = {}) {
  g.font = `${weight} ${size}px ${FONT}`;
  g.fillStyle = colour;
  g.textAlign = align;
  g.fillText(max === undefined ? s : fit(g, s, max), x, y);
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
  if (rows.length > lines) shown[lines - 1] = fit(g, `${shown[lines - 1]} ${rows[lines]}`, width);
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

/**
 * Each stop's name beside it, on the shrunk picture: the current one larger and in the project's colour; with many stops, every
 * other one ahead is left unnamed. A name goes under its stop unless that lands on the road, a stone, the gate or another
 * stop, and then over it or to its left or right: whichever place is least covered (the first of equals).
 */
function stopNames(g: CanvasRenderingContext2D, board: Board) {
  const room = board.stops.length > 10 ? 130 : 190;
  const road = board.route.map(pressAt);
  const blocks = [...board.stones.map((s) => ({ ...pressAt(s), r: s.r * 1.15 * SHRINK + 6 })), ...(board.gate ? [{ ...pressAt(board.gate), r: 30 }] : [])];
  const stops = board.stops.map((s) => pressAt(s));
  board.stops.forEach((stop, i) => {
    if (board.stops.length > 12 && stop.state === "later" && i % 2) return;
    const [{ x, y }, now] = [stops[i], stop.state === "now"];
    const style: Style = { size: now ? 30 : SMALLEST_WORD, weight: now ? 760 : 520, colour: now ? board.colour : stop.state === "done" ? DONE_NAME : INK, max: room };
    g.font = `${style.weight} ${style.size}px ${FONT}`;
    const half = g.measureText(fit(g, stop.label, room)).width / 2;
    const ring = (now ? 62 : 40) * SHRINK * (board.stops.length > 10 ? 0.8 : 1);
    const size = style.size!;
    const places = [
      { x, y: y + (now ? 84 : 62), align: "center" as const, left: x - half },
      { x, y: y - (now ? 64 : 48), align: "center" as const, left: x - half },
      { x: x - ring - 12, y: y + size * 0.35, align: "right" as const, left: x - ring - 12 - 2 * half },
      { x: x + ring + 12, y: y + size * 0.35, align: "left" as const, left: x + ring + 12 },
    ];
    const covered = (place: (typeof places)[number]) => {
      const [x0, x1, y0, y1] = [place.left - 8, place.left + 2 * half + 8, place.y - size, place.y + 8];
      const hits = road.filter((p) => p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1).length;
      const over = (c: { x: number; y: number; r: number }) => Math.abs(c.x - (x0 + x1) / 2) < c.r + (x1 - x0) / 2 && Math.abs(c.y - (y0 + y1) / 2) < c.r + (y1 - y0) / 2;
      return hits + 40 * (blocks.filter(over).length + stops.filter((p, j) => j !== i && over({ ...p, r: 30 })).length);
    };
    const best = places.reduce((pick, place) => (covered(place) < covered(pick) ? place : pick));
    text(g, stop.label, best.x, best.y, { ...style, align: best.align });
  });
}

/** The left column: the project, where it is, what the file says and how old it is; or what to do about having no file. */
function left(g: CanvasRenderingContext2D, board: Board) {
  const [{ x, width }, [project, ...rest]] = [COLUMNS[0], board.words.left];
  text(g, project, x, FIRST_ROW + 4, { size: 48, weight: 760, max: width });
  if (board.state === "none") {
    wrap(g, rest.join(" "), x, FIRST_ROW + 56, width, 4, { size: 28 });
    return;
  }
  const written = rest.pop()!;
  let y = FIRST_ROW + 50;
  const [step, ...others] = rest;
  text(g, step, x, y, { size: 30, weight: 650, colour: board.colour, max: width });
  y += 38;
  for (const line of others) {
    if (line.startsWith("Spec: ")) {
      text(g, line, x, y, { size: 26, colour: SOFT, max: width });
      y += 36;
    } else y = wrap(g, line, x, y + 4, width, 2, { size: 28 }) + 4;
  }
  text(g, written, x, y + 12, { colour: SOFT });
}

/** The middle column: the ticket counts, each with its stone's look, blocked in red when above 0. */
function middle(g: CanvasRenderingContext2D, board: Board) {
  const [{ x, width }, [heading, ...counts]] = [COLUMNS[1], board.words.middle];
  if (!heading) return;
  if (counts.length === 0) {
    wrap(g, heading, x, FIRST_ROW + 4, width, 3, { size: 28, colour: SOFT });
    return;
  }
  text(g, heading, x, FIRST_ROW + 4, { size: 30, weight: 700 });
  counts.forEach((line, i) => {
    const y = FIRST_ROW + 58 + i * 46;
    const [, n, kind] = /^(\d+) (done|open|blocked)$/.exec(line) ?? [];
    const red = kind === "blocked" && Number(n) > 0;
    marker(g, x + 14, y - 10, 11, kind === "done" ? board.colour : red ? CHECKS.red : null, red ? CHECKS.red : INK);
    text(g, line, x + 40, y, { size: 30, weight: red ? 700 : 500, colour: red ? CHECKS.red : INK });
  });
}

/** The right column: the open PRs with their checks, how many have merged and the newest parked idea. */
function right(g: CanvasRenderingContext2D, board: Board) {
  const [{ x, width }, [heading, ...lines]] = [COLUMNS[2], board.words.right];
  text(g, heading, x, FIRST_ROW + 4, { size: 30, weight: 700 });
  let [y, prs, parked] = [FIRST_ROW + 42, 0, false];
  for (const line of lines) {
    if (parked) {
      wrap(g, line, x, y, width, 1, { colour: SOFT });
      parked = false;
    } else if (line.startsWith("#")) {
      marker(g, x + 12, y - 8, 10, board.coins[prs]?.rim ?? CHECKS.none);
      text(g, line, x + 34, y, { max: width - 34 });
      [y, prs] = [y + PR_PITCH, prs + 1];
    } else if (/^and \d+ more$/.test(line)) {
      text(g, line, x, y, { colour: SOFT });
      y += PR_PITCH;
    } else if (line === "Newest parked idea") {
      text(g, line, x, y + 4, { weight: 700, colour: SOFT });
      [y, parked] = [y + PR_PITCH + 4, true];
    } else text(g, line, x + width, FIRST_ROW + 4, { size: 26, weight: 700, colour: SOFT, align: "right" });
  }
}

/** Paints the pressed board's words for `board`, over a face whose picture is already shrunk and, when old, greyed. */
export function paintPress(g: CanvasRenderingContext2D, board: Board) {
  stopNames(g, board);
  g.fillStyle = FAINT;
  g.fillRect(MARGIN, RULE_Y, FACE.width - 2 * MARGIN, 4);
  left(g, board);
  middle(g, board);
  right(g, board);
  if (board.words.band !== null) {
    g.fillStyle = BAND;
    g.fillRect(0, 0, FACE.width, BAND_HEIGHT);
    text(g, board.words.band, FACE.width / 2, BAND_BASELINE, { size: 30, weight: 650, colour: BAND_INK, align: "center", max: FACE.width - 2 * MARGIN });
  }
}
