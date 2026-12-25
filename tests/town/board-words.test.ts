import { describe, expect, test } from "vitest";
import type { House } from "../../server/types.ts";
import { boardOf } from "../../web/src/town/trail.ts";
import { linesOf, NO_FILE, type Row } from "../../web/src/town/board-words.ts";
import { alpha as house, BOARD_NOW as NOW, DAY, parcel as pr, phased } from "./fixtures.ts";

const EIGHT = ["Goal", "Map", "Grill", "Spec", "Tickets", "Build", "Review", "PR"];
const filed = (phase: Partial<NonNullable<House["phase"]>>, over: Partial<House> = {}) => phased(EIGHT, phase, over);
const words = (h: House) => boardOf(h, false, NOW).words;
const texts = (rows: Row[]) => rows.map((r) => r.text);

describe("the press's words", () => {
  const desk = filed(
    { phase: "Build", spec: "the desk", summary: "Building the Desk: 7 of 12 in.", note: "a note", tickets: { done: 7, open: 4, blocked: 1 }, parked: { newest: "Ask the Queen" } },
    { parcels: [pr(51, { title: "The Desk", checks: "running", draft: true }), pr(50, { title: "Keys", checks: "red" })], merged: 23 },
  );

  test("a_fresh_file_gives_where_the_project_is_the_ticket_counts_and_the_prs_merged_and_parked_idea", () => {
    const { left, middle, right, band } = words(desk);
    expect(texts(left)).toEqual(["alpha", "Build, step 6 of 8", "Spec: the desk", "Building the Desk: 7 of 12 in.", "Written 3 min ago"]);
    expect(texts(middle)).toEqual(["Tickets", "7 done", "4 open", "1 blocked"]);
    expect(texts(right)).toEqual(["PRs", "#51 The Desk, checks running, draft", "#50 Keys, checks failed", "23 merged", "Newest parked idea", "Ask the Queen"]);
    expect(band).toBeNull();
  });

  test("each_row_says_what_it_is_so_a_summary_that_starts_like_a_spec_is_still_a_summary", () => {
    // Catches styling read back from the words, which takes a summary "Spec: ..." for the spec line.
    const { left, middle, right } = words(filed({ summary: "Spec: written, now the tickets", tickets: { blocked: 2 } }, { parcels: [pr(7, { checks: "red", draft: true })] }));
    expect(left.map((r) => r.kind)).toEqual(["project", "step", "summary", "age"]);
    expect(middle).toEqual([{ kind: "heading", text: "Tickets" }, { kind: "count", text: "2 blocked", state: "blocked", n: 2 }]);
    expect(right.find((r) => r.kind === "pr")).toEqual({ kind: "pr", text: "#7 PR 7, checks failed, draft", number: 7, title: "PR 7", tail: ", checks failed, draft", checks: "red" });
  });

  test("the_phase_stands_alone_when_it_is_not_among_the_steps_the_note_stands_in_for_a_missing_summary_and_missing_counts_say_so", () => {
    const polish = words(filed({ phase: "Polish", note: "tidy up", at: NOW - 5000 }, { merged: 0 }));
    expect(texts(polish.left)).toEqual(["alpha", "Polish", "tidy up", "Written just now"]);
    expect(texts(polish.middle)).toEqual(["No ticket counts in the phase file."]);
    expect(texts(polish.right)).toEqual(["PRs", "0 merged"]);
    expect(words(filed({ phase: "Build", steps: undefined })).left[1].text).toBe("Build");
  });

  test("only_the_counts_the_file_gives_are_shown_never_a_missing_one_as_0", () => {
    // Catches "0 open" and "0 blocked" for a file that only counted its done tickets.
    expect(texts(words(filed({ tickets: { done: 2 } })).middle)).toEqual(["Tickets", "2 done"]);
    expect(texts(words(filed({ tickets: { open: 0, blocked: 0 } })).middle)).toEqual(["Tickets", "0 open", "0 blocked"]);
  });

  test("more_than_six_prs_end_in_and_n_more_and_merged_prs_not_yet_read_say_so", () => {
    const right = words(filed({}, { parcels: Array.from({ length: 8 }, (_, i) => pr(8 - i)) })).right;
    expect(texts(right)).toEqual(["PRs", ...[8, 7, 6, 5, 4, 3].map((n) => `#${n} PR ${n}, checks passed`), "and 2 more", "merged: not read yet"]);
  });

  test("an_old_file_carries_the_band_with_the_day_it_was_written_and_how_many_days_ago", () => {
    const { band } = words(filed({ at: NOW - 7 * DAY }));
    expect(band).toMatch(/^Not written since .*28.* \(7 days\)\. It may no longer be true\.$/);
    expect(band).toMatch(/nov/i);
    expect(words(filed({ at: NOW - 3 * DAY })).band).toBeNull();
  });

  test("no_phase_file_gives_the_project_and_the_no_file_line_and_still_the_prs", () => {
    const none = words(house({ parcels: [pr(14, { title: "Timer" })], merged: 9 }));
    expect(texts(none.left)).toEqual(["alpha", NO_FILE]);
    expect(none.middle).toEqual([]);
    expect(texts(none.right)).toEqual(["PRs", "#14 Timer, checks passed", "9 merged"]);
    expect(none.stops).toEqual([]);
    expect(none.band).toBeNull();
  });

  test.each([
    ["plan", { plan: { name: "stretch", specs: [{ name: "First" }], at: NOW } }],
    ["next step", { next: { recipe: "Write the spec", at: NOW } }],
  ])("a_house_with_a_%s_and_no_phase_has_no_no_file_line", (_, over) => {
    // Catches the board saying there is no phase file of a file that holds one of these.
    expect(texts(words(house(over)).left)).toEqual(["alpha"]);
  });

  test("the_files_own_text_and_pr_titles_are_cut_at_200_characters", () => {
    const long = "x".repeat(300);
    const all = words(filed({ phase: long, summary: long, spec: long, parked: { newest: long } }, { parcels: [pr(1, { title: long })] }));
    const longest = (line: string) => Math.max(0, ...(line.match(/x+/g) ?? []).map((run) => run.length));
    const cut = texts([...all.left, ...all.right]).filter((line) => line.includes("xxx"));
    expect(cut, "the phase, spec, summary, parked idea and title").toHaveLength(5);
    for (const line of cut) expect(longest(line), line.slice(0, 20)).toBe(199);
    expect(texts(all.left)).toContain(`${"x".repeat(199)}…`);
  });
});

describe("the board's lines in the accessible list", () => {
  test("each_step_is_named_with_its_state_then_the_band_then_the_three_columns", () => {
    // Catches step names that show on the press but never reach a screen reader.
    const board = boardOf(filed({ phase: "Map", steps: ["Goal", "Map", "Build"], at: NOW - 7 * DAY, tickets: { open: 1 } }), false, NOW);
    expect(board.words.stops).toEqual(["Goal, done", "Map, now", "Build, later"]);
    expect(linesOf(board.words)).toEqual([
      "Goal, done", "Map, now", "Build, later",
      board.words.band,
      "alpha", "Map, step 2 of 3", `Written 7 days ago`,
      "Tickets", "1 open",
      "PRs", "merged: not read yet",
    ]);
  });
});
