import { describe, expect, test } from "vitest";
import type { House, Parcel } from "../../server/types.ts";
import { boardOf, FACE } from "../../web/src/town/trail.ts";
import { paintBoard } from "../../web/src/town/board-paint.ts";
import { NO_FILE } from "../../web/src/town/board-words.ts";
import { SMALLEST_WORD, SHRINK } from "../../web/src/town/board-press.ts";

const NOW = Date.UTC(2026, 11, 5, 12);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const STEPS = ["Goal", "Map", "Build", "Review"];
const pr = (number: number, over: Partial<Parcel> = {}): Parcel => ({ number, title: `PR ${number}`, url: `https://example.test/${number}`, draft: false, checks: "green", ...over });
const house = (over: Partial<House> = {}): House => ({ project: "alpha", cwd: "/work/alpha", leads: [], ...over });
const filed = (phase: Partial<NonNullable<House["phase"]>> = {}, over: Partial<House> = {}) =>
  house({ phase: { phase: "Build", steps: STEPS, at: NOW - 3 * MIN, summary: "Building the press", spec: "house-status", tickets: { done: 7, open: 4, blocked: 1 }, parked: { newest: "A run in a subfolder" }, ...phase }, parcels: [pr(51, { title: "The Desk", draft: true, checks: "running" })], merged: 23, ...over });

type Text = { text: string; size: number; weight: number; colour: string; x: number; y: number };
type Call = [string, unknown[]];

/** A canvas context that records what it is asked to draw, and measures text as half its size wide per character. */
function recorder() {
  const texts: Text[] = [];
  const calls: Call[] = [];
  const state: Record<string, unknown> = { font: "400 10px x", fillStyle: "#000" };
  const sizeOf = () => Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))![1]);
  const g = new Proxy(state, {
    get(_, name: string) {
      if (name === "measureText") return (text: string) => ({ width: text.length * sizeOf() * 0.5 });
      if (name === "fillText") {
        return (text: string, x: number, y: number) => texts.push({ text, size: sizeOf(), weight: Number(/^(\d+)/.exec(String(state.font))?.[1] ?? 400), colour: String(state.fillStyle), x, y });
      }
      if (name in state) return state[name];
      return (...args: unknown[]) => calls.push([name, args]);
    },
    set(_, name: string, value) {
      state[name] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, texts, calls };
}

const paint = (h: House, pressed: boolean) => {
  const r = recorder();
  paintBoard(r.g, boardOf(h, false, NOW), pressed);
  return r;
};
const said = (texts: Text[]) => texts.map((t) => t.text);

describe("the pressed board's words", () => {
  test("a_board_at_rest_paints_no_words_and_a_pressed_one_shrinks_the_picture_by_the_prototypes_share", () => {
    // Catches words on the resting board, or a pressed picture that is not shrunk to make room.
    const [rest, pressed] = [paint(filed(), false), paint(filed(), true)];
    expect(rest.texts).toEqual([]);
    expect(rest.calls.some(([name, args]) => name === "scale" && args[0] === SHRINK)).toBe(false);
    expect(pressed.calls.some(([name, args]) => name === "scale" && args[0] === SHRINK && args[1] === SHRINK)).toBe(true);
    expect(pressed.texts.length).toBeGreaterThan(0);
  });

  test("every_word_the_model_gives_is_painted_and_none_smaller_than_24_canvas_px", () => {
    // Catches a line the model gives that the painter drops, and words too small to read from the board view.
    const h = filed();
    const { texts } = paint(h, true);
    const board = boardOf(h, false, NOW);
    const words = board.words;
    for (const line of [...words.left, ...words.middle, ...words.right]) {
      expect(said(texts).join("\n"), line).toContain(line);
    }
    expect(Math.min(...texts.map((t) => t.size))).toBe(SMALLEST_WORD);
  });

  test("each_stop_is_named_under_it_and_the_current_one_stands_out", () => {
    // Catches a step name left off its stop, or a current stop not marked by weight.
    const { texts } = paint(filed(), true);
    for (const step of STEPS) expect(said(texts), step).toContain(step);
    const [build, goal] = [texts.find((t) => t.text === "Build")!, texts.find((t) => t.text === "Goal")!];
    expect(build.weight).toBeGreaterThan(goal.weight);
  });

  test("blocked_tickets_are_red_and_zero_blocked_is_not", () => {
    // Catches a blocked count that does not stand out, and a red "0 blocked".
    const red = paint(filed(), true).texts.find((t) => t.text === "1 blocked")!;
    const calm = paint(filed({ tickets: { done: 1, open: 1, blocked: 0 } }), true).texts.find((t) => t.text === "0 blocked")!;
    expect(red.colour).not.toBe(calm.colour);
  });

  test("an_old_file_paints_its_band_and_a_house_with_no_file_its_line", () => {
    // Catches an old file pressed without its warning, and a no-file board that says nothing about how to get a trail.
    const old = paint(filed({ at: NOW - 7 * DAY }), true);
    expect(said(old.texts).some((t) => /^Not written since .+ \(7 days\)\. It may no longer be true\.$/.test(t))).toBe(true);
    const none = paint(house(), true);
    expect(said(none.texts).join(" ")).toContain(NO_FILE);
    expect(said(none.texts)).toContain("alpha");
  });

  test("a_long_pr_title_is_cut_with_an_ellipsis_to_fit_its_column", () => {
    // Catches a title that runs out of its column over the next one's words.
    const long = filed({}, { parcels: [pr(7, { title: "x".repeat(190) })] });
    const line = paint(long, true).texts.find((t) => t.text.startsWith("#7 "))!;
    expect(line.text.endsWith("…")).toBe(true);
    expect(line.x + line.text.length * line.size * 0.5, "stays on the face").toBeLessThan(FACE.width);
  });
});
