import { describe, expect, test } from "vitest";
import { ageWords, LOW_LEFT, PR_OLD_MS, prCoin, USAGE_OLD_MS, usageCoin } from "../../web/src/stats.ts";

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

/** A usage window left at `left` percent, read `minutesAgo`, resetting `resetsIn` minutes from NOW (13:00 local). */
const window = (left: number, minutesAgo: number, resetsIn = 220) => ({ left, resetsAt: NOW + resetsIn * MIN, at: NOW - minutesAgo * MIN });
/** 09:00 local on the Monday after NOW (Saturday 28 November 2026): the week's reset in the sketch. */
const MONDAY = new Date(2026, 10, 30, 9, 0, 0).getTime();

describe("usageCoin: what a usage coin shows", () => {
  test("a_window_read_6_minutes_ago_is_fresh_with_its_share_the_ring_and_the_three_card_sentences", () => {
    // Catches a wrong ring, a missing reset time or a card with no read time.
    expect(usageCoin(window(41, 6), "fiveHour", NOW)).toEqual({
      state: "fresh", left: 41, ring: 0.41, low: false, age: undefined,
      card: ["41% left in this five-hour window.", "Resets at 16:40, in 3 h 40 min.", "From a lead's reply at 12:54, 6 min ago."],
    });
  });

  test("the_weeks_card_names_the_day_and_time_of_its_reset_and_not_a_countdown", () => {
    // Catches the five-hour form used for the week, and a day name taken from the wrong day.
    const week = { left: 64, resetsAt: MONDAY, at: NOW - 6 * MIN };
    expect(usageCoin(week, "sevenDay", NOW).card).toEqual(["64% left in this week.", "Resets Monday at 09:00.", "From a lead's reply at 12:54, 6 min ago."]);
  });

  test("a_window_is_old_only_when_read_more_than_30_minutes_ago_and_then_it_is_grey_with_its_age_and_the_old_sentence", () => {
    // Catches the 30-minute limit moved or made inclusive (both sides), an old number without its age, and the sketch's "No lead has replied since".
    expect(USAGE_OLD_MS).toBe(30 * MIN);
    expect(usageCoin(window(41, 30), "fiveHour", NOW).state).toBe("fresh");
    expect(usageCoin({ ...window(41, 0), at: NOW - 30 * MIN - 1 }, "fiveHour", NOW).state).toBe("old");
    expect(usageCoin(window(41, 125), "fiveHour", NOW)).toEqual({
      state: "old", left: 41, ring: 0.41, low: false, age: "2 h",
      card: ["41% left in this five-hour window.", "Resets at 16:40, in 3 h 40 min.", "Old: from a lead's reply at 10:55, 2 h 5 min ago. No newer reading since."],
    });
  });

  test("a_window_is_low_only_under_15_percent_and_only_while_fresh_and_its_card_says_running_low", () => {
    // Catches amber at 15, no amber at 14, an old number turned amber (it would look trusted), and a low window whose card has no words for the colour.
    expect(LOW_LEFT).toBe(15);
    expect(usageCoin(window(15, 6), "fiveHour", NOW)).toMatchObject({ low: false });
    const low = usageCoin(window(14, 6), "fiveHour", NOW);
    expect(low).toMatchObject({ state: "fresh", low: true, left: 14 });
    expect(low.card[0]).toBe("14% left in this five-hour window. Running low.");
    const old = usageCoin(window(8, 125), "fiveHour", NOW);
    expect(old).toMatchObject({ state: "old", low: false });
    expect(old.card[0]).toBe("8% left in this five-hour window.");
    expect(usageCoin(window(0, 6), "fiveHour", NOW)).toMatchObject({ low: true, left: 0, ring: 0 });
  });

  test("a_window_that_has_never_been_read_is_unknown_with_a_dash_no_ring_and_the_not_known_yet_sentences", () => {
    // Catches an absent window shown as 0%, and the two windows' sentences mixed.
    expect(usageCoin(undefined, "fiveHour", NOW)).toEqual({
      state: "unknown", left: undefined, ring: 0, low: false, age: undefined,
      card: ["Usage left in this five-hour window: not known yet.", "It arrives with a reply from a lead that Funtown started."],
    });
    expect(usageCoin(undefined, "sevenDay", NOW).card[0]).toBe("Usage left in this week: not known yet.");
  });

  test("a_window_is_reset_from_the_moment_its_reset_time_arrives_and_not_a_moment_before", () => {
    // Catches a window judged reset late (a number from the old window shown) or early.
    expect(usageCoin({ left: 41, resetsAt: NOW + 1, at: NOW - 6 * MIN }, "fiveHour", NOW).state).toBe("fresh");
    expect(usageCoin({ left: 41, resetsAt: NOW, at: NOW - 6 * MIN }, "fiveHour", NOW)).toEqual({
      state: "reset", left: undefined, ring: 0, low: false, age: undefined,
      card: ["The five-hour window reset at 13:00.", "How much is left shows after a lead's next reply."],
    });
  });

  test("reset_wins_over_old_and_over_low_and_the_weeks_sentence_names_the_day", () => {
    // Catches an old or low number shown after its window reset.
    const old = usageCoin({ left: 5, resetsAt: NOW - 22 * MIN, at: NOW - 125 * MIN }, "fiveHour", NOW);
    expect(old).toMatchObject({ state: "reset", low: false, left: undefined });
    expect(old.card[0]).toBe("The five-hour window reset at 12:38.");
    const week = usageCoin({ left: 64, resetsAt: MONDAY, at: MONDAY - 3 * 24 * 60 * MIN }, "sevenDay", MONDAY + 5 * MIN);
    expect(week.card).toEqual(["The week's window reset Monday at 09:00.", "How much is left shows after a lead's next reply."]);
  });

  test("a_reading_in_the_future_by_a_clock_that_differs_is_fresh_with_an_age_of_zero", () => {
    // Catches a negative age in the card.
    expect(usageCoin(window(41, -3), "fiveHour", NOW).card[2]).toBe("From a lead's reply at 13:03, 0 min ago.");
  });

  test("the_ring_is_the_share_left_as_a_fraction_and_an_old_one_keeps_it", () => {
    // Catches a ring that counts what is used, not what is left.
    expect(usageCoin(window(100, 6), "fiveHour", NOW).ring).toBe(1);
    expect(usageCoin(window(73, 125), "fiveHour", NOW).ring).toBe(0.73);
  });
});
