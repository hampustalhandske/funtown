import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ev, fakeClaude, leadsOf, listed, listedBg, post, projectsPath, realDir, sleep, start, townWhere, until, type Json } from "./helpers.ts";
import type { FakeClaude } from "./fake-claude.ts";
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

describe("a lead's status line reading", () => {
  it("counts_a_first_reply_after_the_start_event_that_came_before_the_lead_was_listed_with_times_in_ms_and_left_rounded", async () => {
    // Catches a start event that is not remembered before the 2 s poll lists the lead (its first reply would then only set the count), seconds not turned into milliseconds, and `left` not rounded.
    const cwd = realDir();
    const s = await start();
    expect(await post(s.url, line("a1", undefined))).toBe(204);
    s.fake.list([listed("a1", cwd)]);
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    const before = Date.now();
    expect(await post(s.url, line("a1", 1, { five_hour: win(58.6, secs(3600)), seven_day: win(12.4, secs(86_400)) }))).toBe(204);
    const usage = await usageOf(s.url);
    expect(usage.fiveHour!.left).toBe(41);
    expect(usage.fiveHour!.resetsAt % 1000).toBe(0);
    expect(usage.fiveHour!.resetsAt).toBeGreaterThan(before + 3_500_000);
    expect(usage.fiveHour!.resetsAt).toBeLessThan(Date.now() + 3_700_000);
    expect(usage.sevenDay!.left).toBe(88);
    expect(usage.sevenDay!.at).toBe(usage.fiveHour!.at);
    expect(usage.fiveHour!.at).toBeGreaterThanOrEqual(before);
    expect(usage.fiveHour!.at).toBeLessThanOrEqual(Date.now());
  });

  it("keeps_a_first_reply_that_came_while_unlisted_out_of_the_numbers_and_counts_the_next_reply_but_not_a_re_run_of_it", async () => {
    // Catches an unlisted session's windows being taken, a re-run of the dropped reply counting once the lead is listed, and a count that was not kept for it.
    const cwd = realDir();
    const s = await start();
    expect(await post(s.url, line("a1", 0))).toBe(204);
    expect(await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)) }))).toBe(204);
    expect(await usageOf(s.url)).toEqual({});
    s.fake.list([listed("a1", cwd)]);
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    expect(await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)) }))).toBe(204);
    expect(await usageOf(s.url)).toEqual({});
    expect(await post(s.url, line("a1", 2, { five_hour: win(20, secs(3600)) }))).toBe(204);
    expect((await usageOf(s.url)).fiveHour?.left).toBe(80);
  });

  it("forgets_an_unlisted_sessions_count_after_the_unlisted_hook_data_time_so_its_next_reply_only_sets_the_count", async () => {
    // Catches a count kept for ever (a re-run of an old reply would count) and a forgetting time that is not the server's unlisted-data option.
    const cwd = realDir();
    const s = await start({ unlistedMs: 300 });
    expect(await post(s.url, line("a1", 0))).toBe(204);
    await sleep(700);
    s.fake.list([listed("a1", cwd)]);
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    expect(await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)) }))).toBe(204);
    expect(await usageOf(s.url)).toEqual({});
    expect(await post(s.url, line("a1", 2, { five_hour: win(20, secs(3600)) }))).toBe(204);
    expect((await usageOf(s.url)).fiveHour?.left).toBe(80);
  });

  it("only_sets_the_starting_count_for_a_listed_leads_first_event_after_a_restart_and_counts_its_next_reply", async () => {
    // Catches a restarted server taking a running lead's old numbers as new.
    const s = await withLeads(["a1"]);
    expect(await post(s.url, line("a1", 9, { five_hour: win(50, secs(3600)) }))).toBe(204);
    expect(await usageOf(s.url)).toEqual({});
    expect(await post(s.url, line("a1", 10, { five_hour: win(55, secs(3600)) }))).toBe(204);
    expect((await usageOf(s.url)).fiveHour?.left).toBe(45);
  });

  it("changes_nothing_not_even_at_for_the_same_count_and_counts_a_lower_one", async () => {
    // Catches a re-run that refreshes `at` (an old number would look fresh) and a count that has to go up (a resumed session starts again).
    const s = await withLeads(["a1"]);
    await post(s.url, line("a1", 5));
    await post(s.url, line("a1", 6, { five_hour: win(30, secs(3600)) }));
    const first = (await usageOf(s.url)).fiveHour!;
    await sleep(30);
    await post(s.url, line("a1", 6, { five_hour: win(31, secs(3600)) }));
    expect((await usageOf(s.url)).fiveHour).toEqual(first);
    await post(s.url, line("a1", 2, { five_hour: win(40, secs(3600)) }));
    const lower = (await usageOf(s.url)).fiveHour!;
    expect(lower.left).toBe(60);
    expect(lower.at).toBeGreaterThan(first.at);
  });

  it("ignores_an_event_older_than_the_sessions_last_one_count_included_and_takes_one_of_the_same_time", async () => {
    // Catches a late post counting as a reading, or changing the count so that a re-run of the newer one counts.
    const s = await withLeads(["a1"]);
    const t = Date.now();
    await post(s.url, line("a1", 1, undefined, t));
    await post(s.url, line("a1", 3, { five_hour: win(20, secs(3600)) }, t + 20));
    const newest = await usageOf(s.url);
    expect(newest.fiveHour?.left).toBe(80);
    expect(await post(s.url, line("a1", 2, { five_hour: win(10, secs(3600)) }, t + 19))).toBe(204);
    expect(await usageOf(s.url)).toEqual(newest);
    await post(s.url, line("a1", 3, { five_hour: win(30, secs(3600)) }, t + 30));
    expect(await usageOf(s.url)).toEqual(newest);
    await post(s.url, line("a1", 4, { five_hour: win(40, secs(3600)) }, t + 30));
    expect((await usageOf(s.url)).fiveHour?.left).toBe(60);
  });

  it("reads_an_absent_count_as_0_so_a_first_reply_with_requests_counts_and_one_without_after_requests_counts_too", async () => {
    // Catches an absent count treated as unknown instead of 0.
    const s = await withLeads(["a1"]);
    await post(s.url, line("a1", undefined));
    await post(s.url, line("a1", 1, { five_hour: win(30, secs(3600)) }));
    expect((await usageOf(s.url)).fiveHour?.left).toBe(70);
    await post(s.url, line("a1", undefined, { five_hour: win(40, secs(3600)) }));
    expect((await usageOf(s.url)).fiveHour?.left).toBe(60);
  });

  it("lets_an_idle_leads_re_run_leave_a_newer_reading_from_another_lead_alone_and_the_newest_counted_reading_win", async () => {
    // Catches an idle lead's repeated numbers replacing another lead's newer ones.
    const s = await withLeads(["a1", "b1"]);
    await post(s.url, line("a1", 0));
    await post(s.url, line("b1", 0));
    await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)), seven_day: win(5, secs(86_400)) }));
    await sleep(20);
    await post(s.url, line("b1", 1, { five_hour: win(20, secs(3600)), seven_day: win(6, secs(86_400)) }));
    const newest = await usageOf(s.url);
    expect(newest.fiveHour?.left).toBe(80);
    await sleep(20);
    await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)), seven_day: win(5, secs(86_400)) }));
    expect(await usageOf(s.url)).toEqual(newest);
    await post(s.url, line("a1", 2, { five_hour: win(25, secs(3600)), seven_day: win(7, secs(86_400)) }));
    const after = await usageOf(s.url);
    expect(after.fiveHour?.left).toBe(75);
    expect(after.sevenDay?.left).toBe(93);
  });

  it("keeps_a_window_a_counted_event_does_not_carry", async () => {
    // Catches a window blanked because Claude Code left it out after a reset.
    const s = await withLeads(["a1"]);
    await post(s.url, line("a1", 0));
    await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)), seven_day: win(5, secs(86_400)) }));
    const before = await usageOf(s.url);
    await post(s.url, line("a1", 2, { seven_day: win(8, secs(86_400)) }));
    const after = await usageOf(s.url);
    expect(after.fiveHour).toEqual(before.fiveHour);
    expect(after.sevenDay?.left).toBe(92);
    await post(s.url, line("a1", 3));
    expect(await usageOf(s.url)).toEqual(after);
  });

  it("stays_listed_when_a_poll_fails_so_its_reply_still_counts", async () => {
    // Catches a failed session list making every lead unlisted.
    const s = await withLeads(["a1"]);
    await post(s.url, line("a1", 0));
    s.fake.failList();
    await sleep(350);
    await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)) }));
    expect((await usageOf(s.url)).fiveHour?.left).toBe(90);
  });

  it("ignores_a_window_that_is_invalid_or_has_already_reset_without_losing_the_other_one_and_still_takes_the_count", async () => {
    // Catches one bad window dropping the whole event, and each bad value (range, type, a reset that is not positive, past or no date) being taken.
    const s = await withLeads(["a1"]);
    await post(s.url, line("a1", 0));
    const bad: Json[] = [
      win(-1, secs(3600)), win(100.5, secs(3600)), win("40" as unknown as number, secs(3600)), { used_percentage: null, resets_at: secs(3600) },
      { resets_at: secs(3600) }, win(40, 0), win(40, -5), win(40, "x" as unknown as number), { used_percentage: 40 }, win(40, secs(-60)), "text" as unknown as Json,
      win(40, 8.64e12 + 1), // one second past the last time a Date can hold
    ];
    let requests = 0;
    for (const window of bad) {
      requests += 1;
      expect(await post(s.url, line("a1", requests, { five_hour: window, seven_day: win(5, secs(86_400)) }))).toBe(204);
      const usage = await usageOf(s.url);
      expect(usage.fiveHour, JSON.stringify(window)).toBeUndefined();
      expect(usage.sevenDay?.left).toBe(95);
    }
    // the count was taken each time, so the next different count counts
    expect(await post(s.url, line("a1", requests + 1, { five_hour: win(0, secs(3600)) }))).toBe(204);
    expect((await usageOf(s.url)).fiveHour?.left).toBe(100);
    expect(await post(s.url, line("a1", requests + 2, { five_hour: win(100, secs(3600)) }))).toBe(204);
    expect((await usageOf(s.url)).fiveHour?.left).toBe(0);
    expect(await post(s.url, line("a1", requests + 3, "nonsense" as unknown as Json))).toBe(204);
    expect((await usageOf(s.url)).fiveHour?.left).toBe(0);
  });

  it("ignores_a_whole_event_with_an_invalid_session_id_requests_or_start_time_and_answers_204", async () => {
    // Catches an invalid count or start time being taken as one, and a bad body answering 400 or 500.
    const s = await withLeads(["a1"]);
    await post(s.url, line("a1", 0));
    const win5 = { five_hour: win(10, secs(3600)) };
    const good = line("a1", 1, win5);
    const bad: Json[] = [
      { ...good, session_id: undefined }, { ...good, session_id: 7 }, { ...good, session_id: "" },
      { ...good, requests: -1 }, { ...good, requests: 1.5 }, { ...good, requests: "1" }, { ...good, requests: null },
      { ...good, funtown: undefined }, { ...good, funtown: "now" }, { ...good, funtown: {} }, { ...good, funtown: { at: String(Date.now()) } }, { ...good, funtown: { at: null } },
    ];
    for (const event of bad) {
      expect(await post(s.url, event), JSON.stringify(event)).toBe(204);
      expect(await usageOf(s.url), JSON.stringify(event)).toEqual({});
    }
    // none of those moved the count off 0: a reply with requests 1 counts
    await post(s.url, line("a1", 1, win5));
    expect((await usageOf(s.url)).fiveHour?.left).toBe(90);
  });

  it("refuses_a_status_line_event_that_carries_an_origin_and_takes_nothing_from_it", async () => {
    // Catches the usage route being reachable from a web page.
    const s = await withLeads(["a1"]);
    await post(s.url, line("a1", 0));
    expect(await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)) }), { origin: "http://evil.example" })).toBe(403);
    expect(await usageOf(s.url)).toEqual({});
  });

  it("starts_with_no_usage_in_every_state", async () => {
    // Catches stats.usage missing or holding a made-up window before any reading.
    const s = await start();
    expect((await townWhere(s.url, () => true)).stats.usage).toEqual({});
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
    const cwd = realDir();
    const s = await start();
    s.fake.list([listed("a1", cwd)]);
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    const ask = { hook_event_name: "PermissionRequest", session_id: "a1", cwd, tool_name: "Bash", tool_input: { command: "ls" } };
    const held = fetch(`${s.url}/hold`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(ask) });
    held.catch(() => {});
    const before = await townWhere(s.url, (t) => t.cards.length === 1);
    await post(s.url, line("a1", 0));
    await post(s.url, line("a1", 1, { five_hour: win(10, secs(3600)) }));
    expect(shown(await townWhere(s.url, () => true))).toBe(shown(before));
  });

  it("still_takes_other_events_as_before", async () => {
    // Catches the status line branch swallowing other events.
    const cwd = realDir();
    const s = await start();
    s.fake.list([listed("a1", cwd)]);
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    expect(await post(s.url, ev("UserPromptSubmit", { cwd }, "a1"))).toBe(204);
    await townWhere(s.url, (t) => leadsOf(t)[0].stage === "working");
  });
});

describe("the steward's reading", () => {
  it("counts_from_the_steward_listed_outside_the_added_projects_but_not_from_a_session_that_is_not_shown", async () => {
    // Catches the steward being left out of the readings, and a session in no added project being counted.
    const root = realDir();
    const project = join(root, "app");
    mkdirSync(project);
    const stewardDir = join(root, "funtown", "steward");
    mkdirSync(stewardDir, { recursive: true });
    const journal = join(root, "journal.jsonl");
    const short = "5eed0001";
    const sid = `${short}-0000-4000-8000-000000000000`;
    writeFileSync(journal, JSON.stringify({ kind: "steward", at: Date.now() - 60_000, shortId: short }) + "\n");
    const prompt = join(root, "steward.md");
    writeFileSync(prompt, "Review {number}");
    const projects = projectsPath();
    writeFileSync(projects, JSON.stringify([project]));
    const fake: FakeClaude = fakeClaude().list([listedBg(sid, stewardDir, { name: "steward" }), listed("other", realDir())]);
    const s = await start({ fake, projects, stewardDir, stewardPrompt: prompt, stewardCardPrompt: prompt, journal });
    await until(() => fake.sessions().length === 2);
    await townWhere(s.url, (t) => leadsOf(t).some((l) => l.id === sid));
    expect(leadsOf(await townWhere(s.url, () => true)).map((l) => l.id)).toEqual([sid]);

    await post(s.url, line("other", 0));
    await post(s.url, line("other", 1, { five_hour: win(10, secs(3600)) }));
    expect(await usageOf(s.url)).toEqual({});
    await post(s.url, line(sid, 0));
    await post(s.url, line(sid, 1, { five_hour: win(10, secs(3600)) }));
    expect((await usageOf(s.url)).fiveHour?.left).toBe(90);
  });
});
