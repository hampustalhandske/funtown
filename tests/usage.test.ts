import { afterEach, describe, expect, it, vi } from "vitest";
import { createUsage } from "../server/usage.ts";
import { ev, hold, leadsOf, listed, listedBg, post, realDir, sleep, start, townWhere, type Json } from "./helpers.ts";
import type { Town } from "../server/types.ts";

/** Seconds since the epoch, as Claude Code writes `resets_at`; `fromNow` is in seconds. */
const secs = (fromNow: number) => Math.floor(Date.now() / 1000) + fromNow;

/** One window as Claude Code gives it. */
const win = (used: number, resets: number) => ({ used_percentage: used, resets_at: resets });

/** A status line event from `session` whose script started at `at` (ms); `requests` is left out when undefined, as before a session's first request. */
const line = (session: string, requests: number | undefined, rate_limits?: Json, at = Date.now()): Json => ({
  hook_event_name: "StatusLine",
  session_id: session,
  funtown: { at },
  ...(rate_limits === undefined ? {} : { rate_limits }),
  ...(requests === undefined ? {} : { requests }),
});

/** The numbers the server has now. */
const usageOf = async (url: string) => (await townWhere(url, () => true)).stats.usage;

/** A server whose fake lists the given sessions in a real folder, once the town shows them all. */
async function withLeads(ids: string[], more: Parameters<typeof start>[0] = {}) {
  const cwd = realDir();
  const s = await start(more);
  s.fake.list(ids.map((id) => listed(id, cwd)));
  await townWhere(s.url, (t) => leadsOf(t).length === ids.length);
  return { ...s, cwd };
}

/** A usage module with the clock at `at` ms, and how many times it said its windows changed. */
function usageAt(at = 1_800_000_000_000) {
  vi.useFakeTimers({ toFake: ["Date"], now: at });
  let changes = 0;
  const usage = createUsage({ changed: () => (changes += 1) });
  return { usage, changes: () => changes, tick: (ms: number) => vi.setSystemTime(Date.now() + ms) };
}
afterEach(() => vi.useRealTimers());

/** Seconds since the epoch of the fake clock, as Claude Code writes `resets_at`; `fromNow` is in seconds. */
const at = (fromNow: number) => Math.floor(Date.now() / 1000) + fromNow;

describe("the usage windows decided by their numbers", () => {
  it("takes_a_window_that_resets_later_even_with_more_left_and_refuses_one_that_resets_earlier", () => {
    // Catches a stale session's old window (before a reset) beating the new one, and a later reset refused because more is left in it.
    const { usage } = usageAt();
    usage.reading(line("a", 1, { five_hour: win(90, at(600)) }));
    usage.reading(line("b", 1, { five_hour: win(5, at(18_600)) }));
    expect(usage.windows().fiveHour?.left).toBe(95);
    usage.reading(line("a", 2, { five_hour: win(91, at(600)) }));
    expect(usage.windows().fiveHour?.left).toBe(95);
  });

  it("takes_the_same_reset_with_less_left_refreshes_its_age_with_the_same_left_and_refuses_more_left", () => {
    // Catches an idle session's repeat moving the coin back, two sessions with the same numbers letting the coin's age go grey, and a newer lower reading refused.
    const { usage, changes, tick } = usageAt();
    const resets = at(3600);
    usage.reading(line("a", 1, { five_hour: win(30, resets) }));
    const first = usage.windows().fiveHour!;
    tick(1000);
    usage.reading(line("b", 1, { five_hour: win(30, resets) }));
    expect(usage.windows().fiveHour).toEqual({ ...first, at: first.at + 1000 });
    tick(1000);
    usage.reading(line("a", 1, { five_hour: win(29, resets) }));
    expect(usage.windows().fiveHour).toEqual({ ...first, at: first.at + 1000 });
    usage.reading(line("b", 1, { five_hour: win(31, resets) }));
    expect(usage.windows().fiveHour).toEqual({ ...first, left: 69, at: first.at + 2000 });
    expect(changes()).toBe(3);
  });

  it("takes_a_sessions_first_reading_with_no_count_or_start_time_and_a_lower_count_after_a_higher", () => {
    // Catches a reading still gated by the request count (the first after a restart, or one whose count went down) or dropped for a missing or malformed `requests` or `funtown.at`.
    const { usage } = usageAt();
    usage.reading({ hook_event_name: "StatusLine", session_id: "a", rate_limits: { five_hour: win(10, at(3600)) } });
    expect(usage.windows().fiveHour?.left).toBe(90);
    usage.reading({ ...line("a", 9, { five_hour: win(20, at(3600)) }), requests: "x", funtown: "now" });
    expect(usage.windows().fiveHour?.left).toBe(80);
    usage.reading(line("a", 2, { five_hour: win(25, at(3600)) }, 0));
    expect(usage.windows().fiveHour?.left).toBe(75);
  });

  it("turns_seconds_into_ms_and_rounds_a_fractional_share", () => {
    // Catches seconds not turned into milliseconds, and `left` not rounded.
    const { usage } = usageAt();
    usage.reading(line("a", 1, { five_hour: win(58.6, at(3600)), seven_day: win(12.4, at(86_400)) }));
    expect(usage.windows()).toEqual({
      fiveHour: { left: 41, resetsAt: at(3600) * 1000, at: Date.now() },
      sevenDay: { left: 88, resetsAt: at(86_400) * 1000, at: Date.now() },
    });
  });

  it("keeps_a_window_an_event_does_not_carry", () => {
    // Catches a window blanked because Claude Code left it out after a reset.
    const { usage } = usageAt();
    usage.reading(line("a", 1, { five_hour: win(10, at(3600)), seven_day: win(5, at(86_400)) }));
    const before = usage.windows();
    usage.reading(line("a", 2, { seven_day: win(8, at(86_400)) }));
    expect(usage.windows()).toEqual({ fiveHour: before.fiveHour, sevenDay: { ...before.sevenDay, left: 92 } });
    usage.reading(line("a", 3));
    usage.reading(line("a", 4, "nonsense" as unknown as Json));
    expect(usage.windows().fiveHour).toEqual(before.fiveHour);
  });

  it("skips_a_window_that_is_invalid_or_has_already_reset_alone", () => {
    // Catches one bad window dropping the whole event, and each bad value (range, type, a reset that is not positive, past or no date) being taken.
    const bad: Json[] = [
      win(-1, at(3600)), win(100.5, at(3600)), win("40" as unknown as number, at(3600)), { used_percentage: null, resets_at: at(3600) },
      { resets_at: at(3600) }, win(40, 0), win(40, -5), win(40, "x" as unknown as number), { used_percentage: 40 }, win(40, at(-60)), "text" as unknown as Json,
      win(40, 8.64e12 + 1), // one second past the last time a Date can hold
    ];
    for (const window of bad) {
      const { usage } = usageAt();
      usage.reading(line("a", 1, { five_hour: window, seven_day: win(5, at(86_400)) }));
      expect(usage.windows().fiveHour, JSON.stringify(window)).toBeUndefined();
      expect(usage.windows().sevenDay?.left).toBe(95);
    }
    const { usage } = usageAt();
    usage.reading(line("a", 1, { five_hour: win(0, at(3600)) }));
    expect(usage.windows().fiveHour?.left).toBe(100);
    usage.reading(line("a", 2, { five_hour: win(100, at(3600)) }));
    expect(usage.windows().fiveHour?.left).toBe(0);
  });

  it("skips_a_window_that_resets_more_than_its_own_length_and_an_hour_from_now", () => {
    // Catches a reset far in the future being taken: it would win over every true reading until the server restarts.
    const HOUR = 3600;
    const { usage } = usageAt();
    usage.reading(line("a", 1, { five_hour: win(10, at(6 * HOUR + 60)), seven_day: win(10, at(7 * 24 * HOUR + HOUR + 60)) }));
    expect(usage.windows()).toEqual({});
    usage.reading(line("a", 1, { five_hour: win(20, at(6 * HOUR - 60)), seven_day: win(20, at(7 * 24 * HOUR + HOUR - 60)) }));
    expect(usage.windows().fiveHour?.left).toBe(80);
    expect(usage.windows().sevenDay?.left).toBe(80);
  });

  it("ignores_an_event_without_a_non_empty_string_session_id", () => {
    // Catches a post that names no session being taken as a reading.
    const { usage, changes } = usageAt();
    for (const session_id of [undefined, 7, ""]) usage.reading({ ...line("a", 1, { five_hour: win(10, at(3600)) }), session_id });
    usage.reading("text");
    usage.reading(null);
    expect(usage.windows()).toEqual({});
    expect(changes()).toBe(0);
  });
});

describe("a status line reading over HTTP", () => {
  it("moves_the_numbers_for_a_session_that_is_not_listed_or_in_no_added_project", async () => {
    // Catches a reading still kept to listed leads: a terminal session in another folder replies and the coin would stay behind `/usage`.
    const s = await start();
    expect(await post(s.url, line("stranger", 1, { five_hour: win(10, secs(3600)) }))).toBe(204);
    expect((await usageOf(s.url)).fiveHour?.left).toBe(90);
    expect(await post(s.url, line("other", 3, { five_hour: win(20, secs(3600)) }))).toBe(204);
    expect((await usageOf(s.url)).fiveHour?.left).toBe(80);
    expect(leadsOf(await townWhere(s.url, () => true))).toEqual([]);
  });

  it("moves_the_numbers_at_the_first_post_after_a_restart", async () => {
    // Catches a restarted server taking a running lead's first post only as its starting count.
    const first = await withLeads(["a1"]);
    await post(first.url, line("a1", 9, { five_hour: win(50, secs(3600)) }));
    expect((await usageOf(first.url)).fiveHour?.left).toBe(50);
    const again = await withLeads(["a1"]);
    expect(await usageOf(again.url)).toEqual({});
    expect(await post(again.url, line("a1", 9, { five_hour: win(52, secs(3600)) }))).toBe(204);
    expect((await usageOf(again.url)).fiveHour?.left).toBe(48);
  });

  it("answers_204_to_an_event_of_any_shape", async () => {
    // Catches a bad body answering 400 or 500.
    const s = await start();
    const good = line("a1", 1, { five_hour: win(10, secs(3600)) });
    const bad: Json[] = [{ ...good, session_id: undefined }, { ...good, session_id: 7 }, { ...good, session_id: "" }, { ...good, rate_limits: "x" }];
    for (const event of bad) expect(await post(s.url, event), JSON.stringify(event)).toBe(204);
    expect(await usageOf(s.url)).toEqual({});
  });

  it("refuses_a_status_line_event_that_carries_an_origin_and_takes_nothing_from_it", async () => {
    // Catches the usage route being reachable from a web page.
    const s = await withLeads(["a1"]);
    expect(await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)) }), { origin: "http://evil.example" })).toBe(403);
    expect(await usageOf(s.url)).toEqual({});
  });
});

describe("a status line event beside the town's own events", () => {
  /** What the leads and cards show, apart from `stats` and the houses' PR lists. */
  const shown = (t: Town) => JSON.stringify({ leads: leadsOf(t), cards: t.cards });

  it("never_reaches_the_town_so_an_ended_turn_its_letter_and_a_stranger_stay_as_they_were_even_for_an_invalid_event", async () => {
    // Catches a status line run counting as news from the lead: it would turn a lead whose turn ended (the list says busy for a background command) back into working, and make a lead out of an unknown session.
    const cwd = realDir();
    const s = await start();
    const sid = "abcd1234-0000-4000-8000-000000000000";
    s.fake.list([listedBg(sid, cwd, { status: "busy" })]);
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    expect(await post(s.url, ev("Stop", { cwd, last_assistant_message: "All done." }, sid))).toBe(204);
    const ended = await townWhere(s.url, (t) => leadsOf(t)[0].needs === "turn ended" && leadsOf(t)[0].stage === "needs_you");
    const letter = leadsOf(ended)[0].letter;
    expect(letter).toBeDefined();
    const events: Json[] = [
      line(sid, 0), line(sid, 1, { five_hour: win(10, secs(3600)) }), line(sid, -1), { hook_event_name: "StatusLine", session_id: sid },
      line("stranger", 4, { five_hour: win(10, secs(3600)) }), { ...line("stranger", 1), funtown: { at: Date.now(), tty: "ttys001" } },
    ];
    for (const event of events) expect(await post(s.url, event), JSON.stringify(event)).toBe(204);
    await sleep(450); // several polls: the list says busy, which only a status line run that reached the town would make count
    const after = await townWhere(s.url, () => true);
    expect(shown(after)).toBe(shown(ended));
    expect(leadsOf(after)).toHaveLength(1);
    expect(leadsOf(after)[0].letter).toBe(letter);
  });

  it("leaves_a_lead_with_an_open_card_and_its_cards_alone", async () => {
    // Catches a status line run closing or changing a card.
    const s = await withLeads(["a1"]);
    hold(s.url, { hook_event_name: "PermissionRequest", session_id: "a1", cwd: s.cwd, tool_name: "Bash", tool_input: { command: "ls" } });
    const before = await townWhere(s.url, (t) => t.cards.length === 1);
    await post(s.url, line("a1", 0));
    await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)) }));
    expect(shown(await townWhere(s.url, () => true))).toBe(shown(before));
  });
});
