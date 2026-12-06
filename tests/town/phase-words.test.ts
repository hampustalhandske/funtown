import { describe, expect, test } from "vitest";
import { ageWords, cutPhaseText, DAY_MS, isOldPhase, OLD_PHASE_MS, oldDays } from "../../web/src/phase-words.ts";

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;

describe("isOldPhase", () => {
  test("a_file_written_exactly_3_days_ago_is_not_old_and_one_ms_more_is", async () => {
    // Catches the edge drifting to "3 days or more", or the constant changing without the spec.
    expect(OLD_PHASE_MS).toBe(3 * DAY_MS);
    expect(isOldPhase(NOW - 3 * DAY_MS, NOW)).toBe(false);
    expect(isOldPhase(NOW - 3 * DAY_MS - 1, NOW)).toBe(true);
  });

  test("a_file_written_just_now_or_in_the_pages_future_is_not_old", async () => {
    expect(isOldPhase(NOW, NOW)).toBe(false);
    expect(isOldPhase(NOW + 5 * DAY_MS, NOW)).toBe(false);
  });
});

describe("oldDays", () => {
  test("is_the_whole_days_since_the_file_was_written", async () => {
    expect(oldDays(NOW - 3 * DAY_MS - 1, NOW)).toBe(3);
    expect(oldDays(NOW - 4 * DAY_MS + 1, NOW)).toBe(3);
    expect(oldDays(NOW - 4 * DAY_MS, NOW)).toBe(4);
    expect(oldDays(NOW - 40 * DAY_MS - 5 * HOUR, NOW)).toBe(40);
  });
});

describe("ageWords", () => {
  test.each([
    [0, "just now"],
    [59_999, "just now"],
    [MIN, "1 min ago"],
    [3 * MIN + 30_000, "3 min ago"],
    [59 * MIN + 59_999, "59 min ago"],
    [HOUR, "1 h ago"],
    [2 * HOUR + 40 * MIN, "2 h ago"],
    [24 * HOUR - 1, "23 h ago"],
    [DAY_MS, "1 day ago"],
    [4 * DAY_MS + 5 * HOUR, "4 days ago"],
  ])("a_file_written_%i_ms_ago_reads_%s", async (ago, words) => {
    expect(ageWords(NOW - ago, NOW)).toBe(words);
  });

  test("a_file_dated_after_the_pages_clock_reads_just_now", async () => {
    expect(ageWords(NOW + 10 * MIN, NOW)).toBe("just now");
  });
});

describe("cutPhaseText", () => {
  test("a_text_of_200_characters_is_kept_and_a_longer_one_is_cut_to_200_ending_in_an_ellipsis", async () => {
    const edge = "x".repeat(200);
    expect(cutPhaseText(edge)).toBe(edge);
    const cut = cutPhaseText(`${edge}y`);
    expect(cut).toHaveLength(200);
    expect(cut).toBe(`${"x".repeat(199)}…`);
  });
});
