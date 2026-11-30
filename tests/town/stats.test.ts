import { describe, expect, test } from "vitest";
import { ageWords, PR_OLD_MS, prCoin } from "../../web/src/stats.ts";

const MIN = 60_000;
/** 13:00 local on a fixed day. */
const NOW = new Date(2026, 10, 28, 13, 0, 0).getTime();
const read = (minutesAgo: number, over: Record<string, unknown> = {}) => ({ today: 3, total: 128, at: NOW - minutesAgo * MIN, ...over });

describe("prCoin: what the parcel coin shows", () => {
  test("a_number_read_4_minutes_ago_is_fresh_with_both_numbers_and_the_two_card_sentences", () => {
    // Catches a fresh number dressed as old, and a card that names no read time.
    expect(prCoin(read(4), NOW)).toEqual({
      state: "fresh", today: 3, total: 128, age: undefined, cloud: false,
      card: ["3 of your PRs merged today, 128 in all.", "Read 12:56, 4 min ago. Checked every 10 minutes."],
    });
  });

  test("a_number_is_old_only_when_read_more_than_25_minutes_ago", () => {
    // Catches the 25-minute limit moved or made inclusive: both sides of it.
    expect(PR_OLD_MS).toBe(25 * MIN);
    expect(prCoin(read(25), NOW).state).toBe("fresh");
    expect(prCoin({ ...read(0), at: NOW - 25 * MIN - 1 }, NOW).state).toBe("old");
  });

  test("an_old_number_keeps_both_numbers_shows_its_age_and_says_old_with_the_time_it_was_read", () => {
    // Catches an old number that looks fresh, or loses its age.
    expect(prCoin(read(52), NOW)).toEqual({
      state: "old", today: 3, total: 128, age: "52 min", cloud: false,
      card: ["3 of your PRs merged today, 128 in all.", "Old: read 12:08, 52 min ago."],
    });
    expect(prCoin(read(125), NOW)).toMatchObject({ age: "2 h", card: [expect.any(String), "Old: read 10:55, 2 h 5 min ago."] });
  });

  test("an_old_number_read_before_local_midnight_has_no_today_but_keeps_the_total_so_yesterdays_merges_never_look_like_todays", () => {
    // Catches yesterday's count shown as today's after midnight; both sides of midnight, with an old reading each time.
    const oldAt = (when: number) => ({ today: 3, total: 128, at: when });
    const justAfter = new Date(2026, 10, 29, 0, 30, 0).getTime();
    const before = prCoin(oldAt(new Date(2026, 10, 28, 23, 50, 0).getTime()), justAfter);
    expect(before).toMatchObject({ state: "old", today: undefined, total: 128 });
    expect(before.card[0]).toBe("128 of your PRs merged in all; today's are not known.");
    // Read at 00:00:00 itself, today's midnight: still today's.
    const midnight = new Date(2026, 10, 29, 0, 0, 0).getTime();
    expect(prCoin(oldAt(midnight), midnight + 26 * MIN)).toMatchObject({ state: "old", today: 3 });
    expect(prCoin(oldAt(midnight - 1), midnight + 26 * MIN)).toMatchObject({ state: "old", today: undefined });
  });

  test("a_fresh_number_read_before_midnight_still_shows_today_because_only_an_old_one_loses_it", () => {
    // Catches the midnight rule applied to a fresh reading (a read at 23:59 judged at 00:01).
    const read2359 = new Date(2026, 10, 28, 23, 59, 0).getTime();
    expect(prCoin({ today: 3, total: 128, at: read2359 }, read2359 + 2 * MIN)).toMatchObject({ state: "fresh", today: 3 });
  });

  test("with_no_total_the_coin_is_unknown_with_a_dash_and_a_card_that_says_so", () => {
    // Catches an unread number shown as zero.
    expect(prCoin({}, NOW)).toEqual({ state: "unknown", today: undefined, total: undefined, age: undefined, cloud: false, card: ["PRs merged: not known yet."] });
  });

  test("an_unknown_coin_with_an_error_is_a_crossed_out_cloud_and_the_card_gives_gh_words_last", () => {
    // Catches the connection problem not shown, or its words missing from the card.
    const error = "funtown: error connecting to api.github.com";
    expect(prCoin({ error }, NOW)).toMatchObject({
      state: "unknown", cloud: true, card: ["PRs merged: not known yet.", `Couldn't read ${error}.`],
    });
  });

  test("a_known_number_with_an_error_adds_the_couldnt_read_sentence_last_and_shows_no_cloud", () => {
    // Catches a cloud over numbers that are known, and an error that is left out of the card.
    const error = "funtown: HTTP 502";
    expect(prCoin(read(4, { error }), NOW)).toMatchObject({ cloud: false, card: [expect.any(String), expect.any(String), `Couldn't read ${error}.`] });
    expect(prCoin(read(52, { error }), NOW).card.at(-1)).toBe(`Couldn't read ${error}.`);
  });

  test("a_number_read_in_the_future_by_a_clock_that_differs_is_fresh_with_an_age_of_zero", () => {
    // Catches a negative age in the card.
    expect(prCoin(read(-3), NOW).card[1]).toBe("Read 13:03, 0 min ago. Checked every 10 minutes.");
  });
});

describe("ageWords", () => {
  test("minutes_below_an_hour_hours_from_an_hour_and_the_sentence_form_adds_the_leftover_minutes", () => {
    // Catches "60 min" for an hour and a lost remainder in the card.
    expect(ageWords(0)).toEqual({ chip: "0 min", long: "0 min" });
    expect(ageWords(59 * MIN + 59_000)).toEqual({ chip: "59 min", long: "59 min" });
    expect(ageWords(60 * MIN)).toEqual({ chip: "1 h", long: "1 h" });
    expect(ageWords(125 * MIN)).toEqual({ chip: "2 h", long: "2 h 5 min" });
  });
});

test("only_a_fresh_number_says_checked_every_10_minutes_and_only_an_old_one_says_old", () => {
  // Catches wording drift between the states.
  expect(prCoin(read(52), NOW).card.join(" ")).not.toContain("Checked every");
  expect(prCoin(read(4), NOW).card.join(" ")).not.toContain("Old");
});
