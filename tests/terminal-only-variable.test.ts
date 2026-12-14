import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cardsWhere, CWD, errorLines, evAt, frames, hold, leadsOf, listed, listedBg, post, realDir, sleep, townWhere, until, type Json } from "./helpers.ts";
import { LEAD, markedIn, question, room, T1 } from "./terminal-only-room.ts";

/**
 * `FUNTOWN_TERMINAL_ONLY=1` over HTTP: what a hook's `funtown.terminal_only` does to the marks, and when. The hooks that
 * post it are tested as processes in hook.test.ts and hold-hook.test.ts; what the mark does is in terminal-only*.test.ts.
 */

/** An event or hold as the hooks post it with the variable set (`marked`, the default) or not. */
const ev = (name: string, at: number, session = "s1", extra: Json = {}, marked = true) => {
  const e = evAt(name, at, extra, session);
  return marked ? { ...e, funtown: { at, terminal_only: true } } : e;
};
const start1 = (at: number, source: string, session = "s1", marked = true) => ev("SessionStart", at, session, { source }, marked);
const request = (at: number, session = "s1", marked = true) => ev("PermissionRequest", at, session, question, marked);

/** The poll has run at least twice since now. */
const polled = () => sleep(250);

describe("the variable on a start", () => {
  it.each(["startup", "resume"])("a_sessionstart_of_source_%s_with_the_variable_marks_a_listed_terminal_session_and_the_file_holds_it", async (source) => {
    const s = await room();
    const before = Date.now();
    expect(await post(s.url, start1(100, source))).toBe(204);
    expect(await s.marked((ids) => ids.length > 0)).toEqual(["s1"]);
    expect(Object.keys(s.file().sessions)).toEqual(["s1"]);
    expect(s.file().sessions.s1).toBeGreaterThanOrEqual(before);
    expect(s.file().off).toEqual({});
  });
});

describe("the variable on a later event or a hold", () => {
  it("a_first_event_of_a_session_with_neither_marks_it", async () => {
    const s = await room();
    await post(s.url, ev("UserPromptSubmit", 100));
    expect(await s.marked((ids) => ids.length > 0)).toEqual(["s1"]);
  });

  it("a_hold_alone_marks_it_and_the_first_ask_is_never_a_card", async () => {
    const s = await room();
    const seen = frames(s);
    const res = await hold(s.url, request(100)).reply;
    expect(res.status).toBe(204);
    expect(await s.marked((ids) => ids.length > 0)).toEqual(["s1"]);
    await polled();
    expect(seen.filter((t) => t.cards.length || t.closed)).toEqual([]);
    expect(s.lines()).toEqual([expect.objectContaining({ lead: "s1", by: "unshown", reason: "terminal-only", asked: 100 })]);
  });

  it("a_pretooluse_with_the_variable_already_counts_the_mark_so_its_ask_is_one_line_with_the_reason_terminal_only", async () => {
    const s = await room();
    await post(s.url, ev("PreToolUse", 100, "s1", { ...question, tool_use_id: "t1" }));
    await post(s.url, ev("PostToolUse", 5000, "s1", { ...question, tool_use_id: "t1" }, false));
    await post(s.url, ev("Stop", 5001, "s1", {}, false));
    expect(s.lines()).toEqual([expect.objectContaining({ lead: "s1", by: "unshown", reason: "terminal-only", asked: 100 })]);
  });

  it("an_event_that_is_a_ghost_agents_marks_nothing", async () => {
    const s = await room();
    await post(s.url, ev("PreToolUse", 100, "s1", { agent_id: "g1", agent_type: "" }));
    await polled();
    expect(await s.marked()).toEqual([]);
  });
});

describe("after a button's off", () => {
  it("a_later_event_and_a_hold_with_the_variable_and_a_compact_start_leave_it_off_also_after_a_restart", async () => {
    // Breaks if the variable overrules the user, or if an off is forgotten by a restart.
    const s = await room();
    await post(s.url, start1(100, "startup"));
    await s.marked((ids) => ids.length > 0);
    await s.turn(false);
    await post(s.url, ev("UserPromptSubmit", 200));
    await post(s.url, start1(300, "compact"));
    hold(s.url, request(400));
    expect((await cardsWhere(s.url, (c) => c.length === 1))[0].lead).toBe("s1");
    await polled();
    expect(await s.marked()).toEqual([]);
    expect(Object.keys(s.file().off)).toEqual(["s1"]);
    await s.close();

    const second = await s.open();
    await post(second.url, ev("PostToolUse", 500, "s1", question));
    await post(second.url, start1(600, "compact"));
    hold(second.url, request(700));
    await cardsWhere(second.url, (c) => c.length === 1);
    await polled();
    expect(leadsOf(await townWhere(second.url, () => true)).filter((l) => l.terminalOnly)).toEqual([]);
    expect(JSON.parse(readFileSync(s.path!, "utf8"))).toEqual({ sessions: {}, off: { s1: expect.any(Number) } });
  });

  it.each(["startup", "resume"])("a_new_%s_with_the_variable_marks_it_again", async (source) => {
    const s = await room({ file: { off: { s1: Date.now() } } });
    await post(s.url, ev("UserPromptSubmit", 100));
    await polled();
    expect(await s.marked()).toEqual([]);
    await post(s.url, start1(200, source));
    expect(await s.marked((ids) => ids.length > 0)).toEqual(["s1"]);
    expect(s.file().off).toEqual({});
  });
});

describe("a session the list doesn't show yet", () => {
  it("a_hold_with_the_variable_is_no_card_in_any_frame_and_gets_204_at_the_listing_and_the_mark_comes_with_it", async () => {
    const s = await room();
    const seen = frames(s);
    await post(s.url, request(100, "s9"));
    const mine = hold(s.url, request(100, "s9"));
    await polled();
    expect(await s.marked()).toEqual([]);
    expect(s.lines()).toEqual([]);
    s.fake.list([T1, LEAD, listed("s9", CWD, { status: "waiting" })]);
    expect((await mine.reply).status).toBe(204);
    expect(await s.marked((ids) => ids.length > 0)).toEqual(["s9"]);
    expect(s.lines()).toEqual([expect.objectContaining({ lead: "s9", by: "unshown", reason: "terminal-only" })]);
    expect(Object.keys(s.file().sessions)).toEqual(["s9"]);
    expect(seen.filter((t) => t.cards.length || t.closed)).toEqual([]);
  });

  it("the_same_from_a_background_session_is_a_card_with_no_terminal_only_and_nothing_in_the_file", async () => {
    const s = await room();
    const bg = "bg222222-0000-4000-8000-000000000000";
    await post(s.url, request(100, bg));
    hold(s.url, request(100, bg));
    await polled();
    s.fake.list([T1, LEAD, listedBg(bg, CWD, { status: "waiting" })]);
    const cards = await cardsWhere(s.url, (c) => c.length === 1);
    expect(cards[0].lead).toBe(bg);
    await polled();
    expect(await s.marked()).toEqual([]);
    expect(existsSync(s.path!)).toBe(false);
    expect(s.lines()).toEqual([]);
  });

  it("a_startup_before_the_listing_still_lifts_an_off_and_a_later_event_alone_does_not", async () => {
    const s = await room({ file: { off: { s8: Date.now(), s9: Date.now() } } });
    await post(s.url, start1(100, "startup", "s9"));
    await post(s.url, ev("UserPromptSubmit", 110, "s8"));
    s.fake.list([T1, LEAD, listed("s8", CWD), listed("s9", CWD)]);
    expect(await s.marked((ids) => ids.length > 0)).toEqual(["s9"]);
    expect(Object.keys(s.file().off)).toEqual(["s8"]);
  });

  it("a_hold_near_the_end_of_the_starts_wait_keeps_the_start_until_its_own_wait_ends", async () => {
    // Breaks if the wait counts from the first event with the field: the hold outlives the variable and is carded.
    const s = await room({ unlistedMs: 1500, file: { off: { s9: Date.now() } } });
    const seen = frames(s);
    await post(s.url, start1(100, "startup", "s9"));
    await sleep(1100);
    await post(s.url, request(200, "s9"));
    const mine = hold(s.url, request(200, "s9"));
    await sleep(700);
    s.fake.list([T1, LEAD, listed("s9", CWD, { status: "waiting" })]);
    expect((await mine.reply).status).toBe(204);
    expect(await s.marked((ids) => ids.length > 0)).toEqual(["s9"]);
    expect(s.lines()).toEqual([expect.objectContaining({ lead: "s9", asked: 200, by: "unshown", reason: "terminal-only" })]);
    expect(seen.filter((t) => t.cards.length || t.closed)).toEqual([]);
  });

  it("what_is_not_listed_within_unlistedms_is_forgotten", async () => {
    const s = await room({ unlistedMs: 300 });
    await post(s.url, request(100, "s9"));
    await sleep(500);
    s.fake.list([T1, LEAD, listed("s9", CWD, { status: "waiting" })]);
    await townWhere(s.url, (t) => leadsOf(t).some((l) => l.id === "s9"));
    await polled();
    expect(await s.marked()).toEqual([]);
  });
});

describe("marking by the variable", () => {
  it("with_no_marks_path_holds_in_memory_and_logs_that_it_was_not_saved", async () => {
    const log = join(realDir(), "errors.log");
    const s = await room({ terminalOnlyMarks: undefined, errorLog: log });
    await post(s.url, start1(100, "startup"));
    expect(await s.marked((ids) => ids.length > 0)).toEqual(["s1"]);
    expect(errorLines(log).filter((l) => l.step === "terminal-only")).toEqual([{ source: "server", step: "terminal-only", message: expect.stringContaining("no terminal-only marks file") }]);
  });

  it("closes_the_sessions_open_cards_as_the_button_does_with_one_line_and_a_closed_entry_each", async () => {
    const s = await room();
    const a = hold(s.url, request(100, "s1", false));
    const card = (await cardsWhere(s.url, (c) => c.length === 1))[0];
    const seen = frames(s);
    await post(s.url, ev("UserPromptSubmit", 200));
    expect((await a.reply).status).toBe(204);
    await until(() => seen.some((t) => t.closed?.[0]?.by === "terminal-only"));
    await polled();
    for (const t of seen) {
      const on = markedIn(t).includes("s1");
      expect(t.cards.map((c) => c.id), JSON.stringify(t.closed)).toEqual(on ? [] : [card.id]);
    }
    expect(seen.at(-1)!.closed).toEqual([{ card: card.id, by: "terminal-only", at: expect.any(Number) }]);
    expect(s.lines()).toEqual([expect.objectContaining({ asked: 100, by: "unshown", reason: "terminal-only", session: "terminal" })]);
  });

  it("a_marked_session_resumed_without_the_variable_stays_marked_and_a_new_session_id_starts_with_none", async () => {
    const s = await room({ file: { sessions: { s1: Date.now() } }, listing: [T1, LEAD, listed("s2", CWD)] });
    await post(s.url, start1(100, "resume", "s1", false));
    await post(s.url, start1(110, "startup", "s2", false));
    await polled();
    expect(await s.marked()).toEqual(["s1"]);
  });
});
