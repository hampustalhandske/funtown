import { INK } from "./kit/clay.tsx";
import { GREY, RED } from "./colours.ts";
import { paintPress } from "./board-press-paint.ts";
import { pressAt, SHRINK } from "./board-press.ts";
import type { Words } from "./board-words.ts";
import { FACE, partOf, ROAD, type Picture, type Point } from "./trail.ts";

/**
 * Paints the whiteboard's face from the trail's model, in marker strokes on a 2D canvas of `FACE`'s size: the road, stops,
 * stones, gate, flag and X; a rolled-up blank map with no phase file; greyed and wiped by an eraser on an old file. At rest
 * it has no words; pressed, the picture shrinks into the top and the words go below it (`board-press-paint.ts`).
 * The clay pieces (cap, crown, coins, chest) are drawn in 3D, not here.
 */

const PAPER = "#fbfaf6";
/** The X's red, darker than the gate's so the two never read as one sign. */
const X_RED = "#9a3b2e";
/** The rolled-up map's paper and its rolled ends. */
const MAP = "#efe4c8";
const MAP_ROLL = "#dccb9f";

/** A small seeded random in [0, 1), so a board paints the same way every time. */
const random = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

type Stroke = { width?: number; colour?: string; dash?: number[] };

/** Strokes the line through `points` as a marker would: round ends and a little wobble. */
function stroke(g: CanvasRenderingContext2D, points: Point[], { width = 12, colour = INK, dash = [] }: Stroke = {}) {
  const wobble = random(3);
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = "round";
  g.setLineDash(dash);
  g.beginPath();
  points.forEach(({ x, y }, i) => {
    const j = i % 6 === 0 ? (wobble() - 0.5) * 1.6 : 0;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x + j, y + j);
  });
  g.stroke();
  g.restore();
}

/** A marker circle at `at`, `r` across its middle: filled with `fill` when given, outlined `width` wide in `colour` unless 0. */
function dot(g: CanvasRenderingContext2D, at: Point, r: number, { fill, colour = INK, width = 8 }: { fill?: string; colour?: string; width?: number }) {
  g.beginPath();
  g.arc(at.x, at.y, r, 0, Math.PI * 2);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (width > 0) {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.stroke();
  }
}

/** A start flag whose pole stands at `foot`, `height` tall, its pennant in `colour`. */
function flag(g: CanvasRenderingContext2D, foot: Point, height: number, colour: string) {
  stroke(g, [foot, { x: foot.x, y: foot.y - height }], { width: 8 });
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(foot.x + 2, foot.y - height);
  g.lineTo(foot.x + height * 0.62, foot.y - height * 0.8);
  g.lineTo(foot.x + 2, foot.y - height * 0.6);
  g.closePath();
  g.fill();
}

/** A blank map rolled up and tied with a band in `colour`, lying at `at`: there is no plan to draw yet. */
function rolledMap(g: CanvasRenderingContext2D, at: Point, colour: string) {
  const [w, h] = [380, 110];
  g.save();
  g.translate(at.x, at.y);
  g.rotate(-0.12);
  g.lineWidth = 7;
  g.strokeStyle = INK;
  g.fillStyle = MAP;
  g.fillRect(-w / 2, -h / 2, w, h);
  g.strokeRect(-w / 2, -h / 2, w, h);
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse((side * w) / 2, 0, 26, h / 2, 0, 0, Math.PI * 2);
    g.fillStyle = MAP_ROLL;
    g.fill();
    g.stroke();
  }
  g.fillStyle = colour;
  g.fillRect(-14, -h / 2 - 8, 28, h + 16);
  g.restore();
}

/** Greys and fades what is painted, then wipes broad eraser swathes through it, as on a board nobody has written on for days. */
function oldFile(g: CanvasRenderingContext2D) {
  g.save();
  g.globalCompositeOperation = "saturation";
  g.fillStyle = "#808080";
  g.fillRect(0, 0, FACE.width, FACE.height);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 0.55;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, FACE.width, FACE.height);
  const r = random(5);
  g.strokeStyle = PAPER;
  g.lineCap = "round";
  g.globalAlpha = 0.8;
  for (let i = 0; i < 4; i++) {
    g.lineWidth = 70 + r() * 40;
    const x = 900 + i * 260 + r() * 80;
    g.beginPath();
    g.moveTo(x, 80 + r() * 60);
    g.bezierCurveTo(x - 120, 300, x + 140, 560, x - 60, 860);
    g.stroke();
  }
  g.restore();
}

/** Paints the picture itself, the face's whole width and height: what the board shows at rest. */
function picture(g: CanvasRenderingContext2D, board: Picture) {
  if (board.state === "none") {
    flag(g, board.flag, 150, board.colour);
    stroke(g, [{ x: board.flag.x + 20, y: board.flag.y - 10 }, { x: board.flag.x + 150, y: board.flag.y - 110 }, { x: board.flag.x + 270, y: board.flag.y - 150 }], { width: 20, colour: GREY, dash: [1, 40] });
    rolledMap(g, { x: board.flag.x + 480, y: board.flag.y - 230 }, board.colour);
    return;
  }
  // Many stops share the road: smaller, so they stay apart.
  const k = board.stops.length > 10 ? 0.8 : 1;
  stroke(g, partOf(board.route, board.inked, 1), { width: 20, colour: GREY, dash: [1, 40] });
  stroke(g, partOf(board.route, 0, board.inked), { width: ROAD, colour: board.colour });
  flag(g, { x: board.flag.x - 14, y: board.flag.y + 10 }, 150, board.colour);
  if (board.end) {
    const [{ x, y }, s] = [board.end, 48];
    stroke(g, [{ x: x - s, y: y - s }, { x: x + s, y: y + s }], { width: 16, colour: X_RED });
    stroke(g, [{ x: x + s, y: y - s }, { x: x - s, y: y + s }], { width: 16, colour: X_RED });
  }
  for (const stone of board.stones) {
    const r = stone.r * 1.15;
    if (stone.state === "blocked") {
      // A no-entry sign: red with a thick ring and a paper bar, so it never reads as a done stone in a reddish project colour.
      dot(g, stone, r, { fill: RED, width: 9 });
      stroke(g, [{ x: stone.x - r * 0.55, y: stone.y }, { x: stone.x + r * 0.55, y: stone.y }], { width: r * 0.45, colour: PAPER });
    } else dot(g, stone, r, { fill: stone.state === "done" ? board.colour : PAPER, width: stone.state === "open" ? 7 : 6 });
  }
  if (board.gate) {
    const { x, y, angle } = board.gate;
    const half = ROAD / 2 + 26;
    const [nx, ny] = [-Math.sin(angle) * half, Math.cos(angle) * half];
    stroke(g, [{ x: x + nx, y: y + ny }, { x: x - nx, y: y - ny }], { width: 22, colour: RED });
    for (const end of [{ x: x + nx, y: y + ny }, { x: x - nx, y: y - ny }]) dot(g, end, 10, { fill: RED, width: 0 });
  }
  for (const stop of board.stops) {
    if (stop.state === "done") {
      dot(g, stop, 40 * k, { fill: board.colour, width: 0 });
      const s = 38 * k;
      stroke(g, [{ x: stop.x - s * 0.45, y: stop.y + 2 }, { x: stop.x - s * 0.12, y: stop.y + 2 + s * 0.32 }, { x: stop.x + s * 0.5, y: stop.y + 2 - s * 0.38 }], { width: 11 * k, colour: PAPER });
    } else if (stop.state === "now") dot(g, stop, 62 * k, { fill: PAPER, colour: board.colour, width: 18 * k });
    else dot(g, stop, 30 * k, { fill: PAPER, colour: GREY, width: 9 * k });
  }
}

/**
 * Paints `board` onto `g`, a canvas of `FACE`'s size, over whatever was there: at rest, or `pressed`, with the picture shrunk
 * into the top and, when given, the `words` below it. The words are in the bundled font, so the caller gives them only once
 * that has loaded: until then a pressed face is its shrunk picture alone.
 */
export function paintBoard(g: CanvasRenderingContext2D, board: Picture, pressed = false, words: Words | null = null) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, FACE.width, FACE.height);
  g.save();
  if (pressed) {
    const { x, y } = pressAt({ x: 0, y: 0 });
    g.translate(x, y);
    g.scale(SHRINK, SHRINK);
  }
  picture(g, board);
  g.restore();
  if (board.state === "old") oldFile(g);
  if (pressed && words) paintPress(g, board, words);
}
