import { describe, expect, test } from "vitest";
import type { House } from "../../server/types.ts";
import { boardOf, FACE, type Board } from "../../web/src/town/trail.ts";
import { paintBoard } from "../../web/src/town/board-paint.ts";
import { stopNamePlaces, type Box } from "../../web/src/town/board-press-paint.ts";
import { NO_FILE } from "../../web/src/town/board-words.ts";
import { pressAt, SMALLEST_WORD, SHRINK } from "../../web/src/town/board-press.ts";
import { alpha as house, BOARD_NOW as NOW, DAY, parcel as pr, phased } from "./fixtures.ts";

const STEPS = ["Goal", "Map", "Build", "Review"];
const filed = (phase: Partial<NonNullable<House["phase"]>> = {}, over: Partial<House> = {}) =>
  phased(STEPS, { summary: "Building the press", spec: "house-status", tickets: { done: 7, open: 4, blocked: 1 }, parked: { newest: "A run in a subfolder" }, ...phase }, { parcels: [pr(51, { title: "The Desk", draft: true, checks: "running" })], merged: 23, ...over });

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

/** Paints `h`'s board, at rest or pressed; a pressed one with its words unless `font` is false (the font not yet loaded). */
const paint = (h: House, pressed: boolean, font = true) => {
  const r = recorder();
  const board = boardOf(h, false, NOW);
  paintBoard(r.g, board, pressed, pressed && font ? board.words : null);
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

  test("a_pressed_board_whose_font_has_not_loaded_paints_its_shrunk_picture_and_no_words", () => {
    // Catches words painted in a fallback font, then again in the bundled one.
    const early = paint(filed(), true, false);
    expect(early.texts).toEqual([]);
    expect(early.calls.some(([name, args]) => name === "scale" && args[0] === SHRINK)).toBe(true);
  });

  test("every_word_the_model_gives_is_painted_and_none_smaller_than_24_canvas_px", () => {
    // Catches a line the model gives that the painter drops, and words too small to read from the board view.
    const h = filed();
    const { texts } = paint(h, true);
    const { words } = boardOf(h, false, NOW);
    for (const row of [...words.left, ...words.middle, ...words.right]) expect(said(texts).join("\n"), row.text).toContain(row.text);
    expect(Math.min(...texts.map((t) => t.size))).toBe(SMALLEST_WORD);
  });

  test("a_summary_that_starts_like_a_spec_is_painted_as_a_summary", () => {
    // Catches styling read back from the words: the spec line is smaller and grey.
    const { texts } = paint(filed({ spec: "house-status", summary: "Spec: written, now the tickets" }), true);
    const [spec, summary] = [texts.find((t) => t.text === "Spec: house-status")!, texts.find((t) => t.text.startsWith("Spec: written"))!];
    expect(summary.size).toBeGreaterThan(spec.size);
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

  test("an_old_file_paints_its_band_across_the_words_and_a_house_with_no_file_its_line", () => {
    // Catches an old file pressed without its warning, or with it over the picture, and a no-file board that says nothing
    // about how to get a trail.
    const old = paint(filed({ at: NOW - 7 * DAY }), true);
    const band = old.texts.find((t) => /^Not written since .+ \(7 days\)\. It may no longer be true\.$/.test(t.text));
    expect(band!.y - band!.size, "under the shrunk picture").toBeGreaterThan(pressAt({ x: 0, y: FACE.height }).y);
    const firstRow = Math.min(...old.texts.filter((t) => t.text === "alpha" || t.text === "Tickets").map((t) => t.y - t.size));
    expect(band!.y, "above the columns").toBeLessThan(firstRow);
    const none = paint(house(), true);
    expect(said(none.texts).join(" ")).toContain(NO_FILE);
    expect(said(none.texts)).toContain("alpha");
  });

  test("a_long_pr_title_is_cut_to_fit_its_column_keeping_the_number_the_checks_and_draft", () => {
    // Catches a title that runs out of its column over the next one's words, or a cut that loses the check state.
    const long = filed({}, { parcels: [pr(7, { title: "x".repeat(190), checks: "running", draft: true })] });
    const line = paint(long, true).texts.find((t) => t.text.startsWith("#7 "))!;
    expect(line.text).toMatch(/^#7 x+…, checks running, draft$/);
    expect(line.x + line.text.length * line.size * 0.5, "stays on the face").toBeLessThan(FACE.width);
  });
});

describe("the resting picture", () => {
  test("a_blocked_stone_carries_a_bar_across_it_and_a_done_stone_does_not", () => {
    // Catches blocked stones told from done ones by their red alone, which a reddish project colour hides at rest.
    const h = filed({ tickets: { done: 1, blocked: 1 } });
    const { calls } = paint(h, false);
    const [done, blocked] = boardOf(h, false, NOW).stones;
    const barEnd = (s: { x: number; y: number; r: number }) =>
      calls.some(([name, [x, y]]) => name === "lineTo" && Math.abs((x as number) - (s.x + s.r * 1.15 * 0.55)) < 1 && Math.abs((y as number) - s.y) < 1);
    expect(barEnd(blocked)).toBe(true);
    expect(barEnd(done)).toBe(false);
  });
});

describe("the step names on the pressed board", () => {
  /** Measures as Recursive does at its widest: 0.62 of the size a character. */
  const measure = (text: string, size: number) => text.length * size * 0.62;
  const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const long = (n: number) => Array.from({ length: n }, (_, i) => `Review fixes ${i + 1}`);
  const boards = function* () {
    for (const n of [4, 8, 11, 16, 24]) {
      const steps = long(n);
      for (const phase of [...steps, "Polish"]) {
        for (const carded of [false, true]) {
          for (const tickets of [undefined, { done: 12, open: 15, blocked: 3 }]) {
            yield { what: `${n} steps at ${phase}${carded ? ", carded" : ""}${tickets ? ", 30 stones" : ""}`, board: boardOf(phased(steps, { phase, tickets }), carded, NOW) };
          }
        }
      }
    }
  };

  test("every_stop_is_named_and_no_two_names_overlap_even_at_24_steps_with_long_names", () => {
    // Catches names that run into each other on a crowded trail, or a stop left unnamed to make room.
    for (const { what, board } of boards()) {
      const places = stopNamePlaces(board as Board, measure);
      expect(places, what).toHaveLength(board.stops.length);
      for (const [i, p] of places.entries()) {
        const label = board.stops[i].label;
        expect(p.text === label || (p.text.endsWith("…") && p.text.length >= 6 && label.startsWith(p.text.slice(0, -1))), `${what}: ${p.text}`).toBe(true);
        for (const q of places.slice(i + 1)) if (overlap(p.box, q.box)) throw new Error(`${what}: "${p.text}" runs into "${q.text}"`);
      }
    }
  });

  test("no_name_is_under_the_crown_or_the_cap", () => {
    // Catches the current step's name painted where the crown hovers over the cap, which hides it.
    for (const { what, board } of boards()) {
      const places = stopNamePlaces(board as Board, measure);
      const pieces: Box[] = [];
      if (board.crown) {
        const c = pressAt(board.crown);
        pieces.push({ left: c.x - 50, right: c.x + 50, top: c.y - 100, bottom: c.y - 25 });
      }
      if (board.cap.on === "stop") {
        const c = pressAt(board.cap);
        pieces.push({ left: c.x - 55, right: c.x + 55, top: c.y - 40, bottom: c.y + 40 });
      }
      for (const p of places) for (const piece of pieces) if (overlap(p.box, piece)) throw new Error(`${what}: "${p.text}" is under a piece`);
    }
  });
});
