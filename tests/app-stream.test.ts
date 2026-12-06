import { describe, expect, test } from "vitest";
import { iconStateOf } from "../app/loud.ts";
import { readFrames } from "../app/stream.ts";
import { house, lead, needs, parcel, town } from "./town/fixtures.ts";

/** Feeds `chunks` to the parser one after another; gives every state it read, in order, and what it kept for later. */
function feed(chunks: string[]) {
  let rest = "";
  const states: unknown[] = [];
  for (const chunk of chunks) {
    const read = readFrames(rest, chunk);
    states.push(...read.states);
    rest = read.rest;
  }
  return { states, rest };
}

describe("readFrames", () => {
  test("a_whole_state_frame_gives_its_town", () => {
    expect(feed(['event: state\ndata: {"n":1}\n\n']).states).toEqual([{ n: 1 }]);
  });

  test("two_frames_in_one_chunk_give_both_in_order", () => {
    expect(feed(['event: state\ndata: {"n":1}\n\nevent: state\ndata: {"n":2}\n\n']).states).toEqual([{ n: 1 }, { n: 2 }]);
  });

  test("a_frame_split_across_chunks_waits_for_its_end", () => {
    const first = feed(['event: state\ndata: {"n"']);
    expect(first.states).toEqual([]);
    expect(feed(['event: sta', 'te\ndata: {"n"', ':1}\n', '\n']).states).toEqual([{ n: 1 }]);
  });

  test("a_comment_line_and_a_retry_line_are_skipped", () => {
    expect(feed([': keep-alive\n\nretry: 50\nevent: state\n: note\ndata: {"n":1}\n\n']).states).toEqual([{ n: 1 }]);
  });

  test("an_event_other_than_state_and_a_frame_without_an_event_are_ignored", () => {
    expect(feed(['event: ping\ndata: {"n":0}\n\ndata: {"n":9}\n\nevent: state\ndata: {"n":1}\n\n']).states).toEqual([{ n: 1 }]);
  });
});

describe("iconStateOf", () => {
  const NOW = 1_000_000;
  const listed = { listedAt: NOW };
  const asking = house("alpha", [lead("a", needs("permission", 5))]);
  const stuck = house("beta", [lead("b", needs("stuck", 3, { reason: "loop: Bash: npm test" }))]);
  const burning = house("gamma", [], { parcels: [parcel(48, { checks: "red", redAt: 2 })], parcelsAt: NOW });

  test("a_listed_town_with_nothing_loud_is_calm", () => {
    expect(iconStateOf(town([house("alpha", [lead("a")])], listed), null, NOW)).toBe("calm");
  });

  test("the_head_of_the_loud_tiers_gives_the_mark_ask_before_stuck_before_burning", () => {
    expect(iconStateOf(town([burning, stuck, asking], listed), null, NOW)).toBe("ask");
    expect(iconStateOf(town([burning, stuck], listed), null, NOW)).toBe("stuck");
    expect(iconStateOf(town([burning], listed), null, NOW)).toBe("burning");
  });

  test("a_quiet_entry_alone_is_calm", () => {
    const resting = house("alpha", [lead("a", needs("turn ended", 5))]);
    expect(iconStateOf(town([resting], listed), null, NOW)).toBe("calm");
  });

  test("a_failing_session_list_with_nothing_loud_is_fog", () => {
    expect(iconStateOf(town([house("alpha", [lead("a")])], { listedAt: NOW - 60_000 }), null, NOW)).toBe("fog");
  });

  test("a_loud_thing_under_list_fog_keeps_its_mark", () => {
    expect(iconStateOf(town([asking], { listedAt: NOW - 60_000 }), null, NOW)).toBe("ask");
  });

  test("a_lost_server_is_fog_even_with_a_loud_thing_known", () => {
    expect(iconStateOf(town([asking], listed), NOW - 4_000, NOW)).toBe("fog");
  });

  test("no_town_yet_is_calm_until_the_server_is_lost", () => {
    expect(iconStateOf(null, null, NOW)).toBe("calm");
    expect(iconStateOf(null, NOW - 4_000, NOW)).toBe("fog");
  });
});
