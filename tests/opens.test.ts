import { describe, expect, test } from "vitest";
import { loudOf, type Loud } from "../app/loud.ts";
import { opensFrom, opensStep, type OpenEvent, type OpenLine } from "../app/opens.ts";
import { house, lead, needs, town } from "./town/fixtures.ts";

const START = 1_000;

const ask: Loud = { key: "a/a", tier: 1, since: 5_000 };

/** Feeds `events` to a machine started at `START` and gives every line it wrote, in order. */
function lines(events: OpenEvent[], start = START): OpenLine[] {
  let state = opensFrom(start);
  const out: OpenLine[] = [];
  for (const event of events) {
    const step = opensStep(state, event);
    state = step.state;
    out.push(...step.lines);
  }
  return out;
}

/** The first activation after launch, which is no open. */
const first: OpenEvent = { kind: "active", at: 2_000, loud: null };
const away: OpenEvent = { kind: "resign", at: 2_500 };

describe("opensStep", () => {
  test("an_act_while_not_in_front_is_an_open_written_when_it_ends", () => {
    const events: OpenEvent[] = [{ kind: "act", how: "dock", at: 3_000, loud: null }, { kind: "hide", at: 4_000 }];
    expect(lines(events)).toEqual([{ at: 3_000, how: "dock", new: false, until: 4_000 }]);
  });

  test("an_open_is_written_only_when_it_ends", () => {
    expect(lines([{ kind: "act", how: "key", at: 3_000, loud: null }])).toEqual([]);
  });

  test("an_activation_with_no_act_before_it_is_front", () => {
    expect(lines([first, away, { kind: "active", at: 6_000, loud: null }, { kind: "resign", at: 7_000 }])).toEqual([
      { at: 6_000, how: "front", new: false, until: 7_000 },
    ]);
  });

  test("the_first_activation_after_launch_is_no_open", () => {
    expect(lines([first, { kind: "hide", at: 3_000 }])).toEqual([]);
    expect(lines([first, away, { kind: "quit", at: 3_000 }])).toEqual([]);
  });

  test("the_activation_that_follows_an_act_does_not_open_again", () => {
    const events: OpenEvent[] = [
      { kind: "act", how: "icon", at: 3_000, loud: null },
      { kind: "active", at: 3_010, loud: null },
      { kind: "resign", at: 4_000 },
    ];
    expect(lines(events)).toEqual([{ at: 3_000, how: "icon", new: false, until: 4_000 }]);
  });

  test("an_act_while_in_front_writes_nothing", () => {
    const events: OpenEvent[] = [
      { kind: "act", how: "key", at: 3_000, loud: null },
      { kind: "act", how: "menu", at: 3_500, loud: null },
      { kind: "hide", at: 4_000 },
    ];
    expect(lines(events)).toEqual([{ at: 3_000, how: "key", new: false, until: 4_000 }]);
  });

  test("an_act_while_the_first_activation_has_the_window_in_front_writes_nothing", () => {
    expect(lines([first, { kind: "act", how: "key", at: 3_000, loud: null }, { kind: "hide", at: 3_500 }])).toEqual([]);
  });

  test("the_key_act_then_the_key_act_again_writes_one_line", () => {
    // the second press hides the window, which is the event that ends the open
    const events: OpenEvent[] = [
      { kind: "act", how: "key", at: 3_000, loud: null },
      { kind: "act", how: "key", at: 4_000, loud: null },
      { kind: "hide", at: 4_001 },
    ];
    expect(lines(events)).toEqual([{ at: 3_000, how: "key", new: false, until: 4_001 }]);
  });

  test("an_open_ends_when_the_window_hides_when_the_app_resigns_and_when_the_app_quits", () => {
    for (const end of ["hide", "resign", "quit"] as const) {
      const events: OpenEvent[] = [{ kind: "act", how: "icon", at: 3_000, loud: null }, { kind: end, at: 3_700 }];
      expect(lines(events), end).toEqual([{ at: 3_000, how: "icon", new: false, until: 3_700 }]);
    }
  });

  test("a_second_end_after_the_first_writes_nothing_more", () => {
    const events: OpenEvent[] = [
      { kind: "act", how: "key", at: 3_000, loud: null },
      { kind: "hide", at: 4_000 },
      { kind: "resign", at: 4_001 },
      { kind: "quit", at: 4_002 },
    ];
    expect(lines(events)).toHaveLength(1);
  });

  test("after_an_end_the_next_act_opens_again", () => {
    const events: OpenEvent[] = [
      { kind: "act", how: "key", at: 3_000, loud: null },
      { kind: "hide", at: 4_000 },
      { kind: "act", how: "dock", at: 5_000, loud: null },
      { kind: "quit", at: 6_000 },
    ];
    expect(lines(events).map((l) => [l.how, l.at, l.until])).toEqual([["key", 3_000, 4_000], ["dock", 5_000, 6_000]]);
  });

  test("the_loud_thing_at_the_time_is_written_without_its_since", () => {
    const events: OpenEvent[] = [{ kind: "act", how: "entry", at: 6_000, loud: ask }, { kind: "hide", at: 7_000 }];
    expect(lines(events)).toEqual([{ at: 6_000, how: "entry", loud: { key: "a/a", tier: 1 }, new: true, until: 7_000 }]);
  });

  test("loud_is_absent_when_nothing_is_loud", () => {
    const [line] = lines([{ kind: "act", how: "key", at: 3_000, loud: null }, { kind: "hide", at: 4_000 }]);
    expect("loud" in line).toBe(false);
    expect(JSON.parse(JSON.stringify(line))).toEqual({ at: 3_000, how: "key", new: false, until: 4_000 });
  });

  test("a_loud_thing_is_new_when_it_began_after_the_app_started_and_before_the_first_open_it_is_judged_by_the_start", () => {
    const at = (since: number): OpenLine[] =>
      lines([{ kind: "act", how: "key", at: 9_000, loud: { ...ask, since } }, { kind: "hide", at: 9_500 }], 4_000);
    expect(at(4_001)[0].new).toBe(true);
    expect(at(4_000)[0].new).toBe(false);
    expect(at(3_999)[0].new).toBe(false);
  });

  test("a_loud_thing_is_new_when_it_began_after_the_last_open_ended", () => {
    const open = (at: number, until: number, since: number): OpenEvent[] => [
      { kind: "act", how: "key", at, loud: { ...ask, since } }, { kind: "hide", at: until },
    ];
    // the same ask (since 5 000) seen in two opens: new in the first, old in the second
    const same = lines([...open(6_000, 7_000, 5_000), ...open(8_000, 9_000, 5_000)]);
    expect(same.map((l) => l.new)).toEqual([true, false]);
    // a newer ask (since 7 500) after the first open ended at 7 000 is new again
    const newer = lines([...open(6_000, 7_000, 5_000), ...open(8_000, 9_000, 7_500)]);
    expect(newer.map((l) => l.new)).toEqual([true, true]);
  });

  test("an_open_the_first_activation_made_is_not_a_last_open_for_new", () => {
    const events: OpenEvent[] = [first, away, { kind: "act", how: "key", at: 3_000, loud: { ...ask, since: 1_500 } }, { kind: "hide", at: 4_000 }];
    expect(lines(events)[0].new).toBe(true);
  });

  test("a_loud_thing_with_no_known_since_is_not_new", () => {
    const [line] = lines([{ kind: "act", how: "key", at: 3_000, loud: { ...ask, since: Infinity } }, { kind: "hide", at: 4_000 }]);
    expect(line.new).toBe(false);
  });

  test("an_act_within_1_s_after_an_activation_opened_retags_it_keeping_its_loud_and_new", () => {
    // macOS may make the app active before Electron reports the Dock click or the alert's click
    const events: OpenEvent[] = [
      first,
      away,
      { kind: "active", at: 6_000, loud: ask },
      { kind: "act", how: "alert", at: 7_000, loud: { key: "b/b", tier: 2, since: 6_500 } },
      { kind: "resign", at: 8_000 },
    ];
    expect(lines(events)).toEqual([{ at: 6_000, how: "alert", loud: { key: "a/a", tier: 1 }, new: true, until: 8_000 }]);
  });

  test("an_act_over_1_s_after_an_activation_opened_leaves_it_front", () => {
    const events: OpenEvent[] = [first, away, { kind: "active", at: 6_000, loud: null }, { kind: "act", how: "dock", at: 7_001, loud: null }, { kind: "resign", at: 8_000 }];
    expect(lines(events)).toEqual([{ at: 6_000, how: "front", new: false, until: 8_000 }]);
  });

  test("an_act_within_1_s_after_an_act_opened_keeps_the_first_act", () => {
    const events: OpenEvent[] = [{ kind: "act", how: "dock", at: 3_000, loud: null }, { kind: "act", how: "alert", at: 3_100, loud: null }, { kind: "hide", at: 4_000 }];
    expect(lines(events)).toEqual([{ at: 3_000, how: "dock", new: false, until: 4_000 }]);
  });

  test("an_activation_takes_the_loud_thing_it_is_given", () => {
    const events: OpenEvent[] = [first, away, { kind: "active", at: 6_000, loud: ask }, { kind: "resign", at: 7_000 }];
    expect(lines(events)).toEqual([{ at: 6_000, how: "front", loud: { key: "a/a", tier: 1 }, new: true, until: 7_000 }]);
  });
});

describe("loudOf", () => {
  const NOW = 1_000_000;

  test("the_head_of_tiers_1_to_3_with_its_since", () => {
    const t = town([house("harbour", [lead("a", needs("permission", 50, { name: "fix-keys" }))])]);
    expect(loudOf(t, null, NOW)).toEqual({ key: "a/a", tier: 1, since: 50 });
  });

  test("nothing_when_the_town_is_calm_or_unknown", () => {
    expect(loudOf(town([]), null, NOW)).toBeNull();
    expect(loudOf(null, null, NOW)).toBeNull();
  });

  test("nothing_while_the_server_is_lost", () => {
    const t = town([house("harbour", [lead("a", needs("permission", 50))])]);
    expect(loudOf(t, NOW - 10_000, NOW)).toBeNull();
  });
});
