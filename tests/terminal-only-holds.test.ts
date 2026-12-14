import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cardsWhere, CWD, evAt as ev, fakeClaude, frames, held, hold, jsonLines, leadsOf, listed, listedBg, post, postPage, realDir, sleep, start, townWhere, until, type Json } from "./helpers.ts";
import type { Town } from "../server/types.ts";

/**
 * The asks of a terminal-only session, over HTTP: each is let go with 204, never a card, and is one line of the answers
 * log, whatever order its PreToolUse, its hold, the listing, the mark and a re-post come in.
 */

const BG = "bg111111-0000-4000-8000-000000000000";
const T1 = listed("s1", CWD);
const LEAD = listedBg(BG, CWD, { status: "busy" });

const QUESTION = { questions: [{ question: "Which db?", header: "low: db", multiSelect: false, options: [{ label: "Postgres", description: "" }, { label: "SQLite", description: "" }] }] };
type Ask = { tool_name: string; tool_input: Json };
const question: Ask = { tool_name: "AskUserQuestion", tool_input: QUESTION };
const plan: Ask = { tool_name: "ExitPlanMode", tool_input: { plan: "1. Do it" } };
const permission: Ask = { tool_name: "Bash", tool_input: { command: "rm -rf build" } };
const request = (at: number, ask: Ask, session = "s1", extra: Json = {}) => ev("PermissionRequest", at, { ...ask, ...extra }, session);
const pre = (at: number, ask: Ask, session = "s1") => ev("PreToolUse", at, { ...ask, tool_use_id: `own-${session}-${at}` }, session);
/** The end of the call `pre` opened at `at`, 5 s later, and then of its turn. */
const ended = async (url: string, at: number, ask: Ask, session = "s1") => {
  await post(url, ev("PostToolUse", at + 5000, { ...ask, tool_use_id: `own-${session}-${at}` }, session));
  await post(url, ev("Stop", at + 5001, {}, session));
};
/** Every order of `steps` in which each of `before`'s pairs keeps its own order. */
const orders = (steps: string, before: string[]): string[] =>
  steps === "" ? [""] : [...steps].flatMap((c) => orders(steps.replace(c, ""), before).map((rest) => c + rest)).filter((o) => before.every(([a, b]) => o.indexOf(b) === -1 || o.indexOf(a) < o.indexOf(b)));

/** The log line of an ask of s1 left to its terminal: by default the question's. */
const line = (asked: number, over: Json = {}) => ({
  at: expect.any(Number), asked, lead: "s1", project: "demo-app", kind: "question", session: "terminal",
  by: "unshown", reason: "terminal-only", severity: "low", source: "agent", queen: false, ...over,
});

/**
 * A server polling every 100 ms with a fresh answers log and marks file, listing the terminal session s1 and a background
 * lead unless `listing` says otherwise; `marked` are the ids its marks file holds at the start. `mark` posts the route.
 */
async function room({ marked = [], listing = [T1, LEAD], ...opts }: Parameters<typeof start>[0] & { marked?: string[]; listing?: (typeof T1)[] } = {}) {
  const dir = realDir();
  const log = join(dir, "answers.jsonl");
  const marks = join(dir, "marks.json");
  if (marked.length) writeFileSync(marks, JSON.stringify({ sessions: Object.fromEntries(marked.map((id) => [id, Date.now()])), off: {} }));
  const s = await start({ fake: fakeClaude().list(listing), answerLog: log, terminalOnlyMarks: marks, ...opts });
  await townWhere(s.url, (t) => t.listedAt !== undefined && leadsOf(t).length === listing.length);
  const mark = async (on: boolean, session = "s1") => expect((await postPage(s, "/sessions/terminal-only", { session, on })).status).toBe(204);
  return { ...s, mark, lines: () => jsonLines(log) };
}

const leadIn = (t: Town, id = "s1") => leadsOf(t).find((l) => l.id === id);
/** True when s1 waits for an answer, isn't terminal-only and has no card: the State that would call the user to nothing. */
const loudWithNoCard = (t: Town, id = "s1") => ["question", "plan", "permission"].includes(leadIn(t, id)?.needs ?? "") && !leadIn(t, id)!.terminalOnly && !t.cards.some((c) => c.lead === id);

describe("a marked session that is listed", () => {
  it("its_question_plan_permission_and_a_subagents_ask_each_get_204_at_once_one_line_and_never_a_card", async () => {
    const s = await room();
    await s.mark(true);
    const seen = frames(s);
    const asks: [Ask, Json, Json][] = [
      [question, {}, {}],
      [plan, {}, { kind: "plan", severity: "medium", source: "kind" }],
      [permission, {}, { kind: "permission", severity: "high", source: "rule" }],
      [question, { agent_id: "x1", agent_type: "Explore" }, {}],
    ];
    const before = Date.now();
    for (const [i, [ask, extra, want]] of asks.entries()) {
      const asked = 100 + i;
      await post(s.url, request(asked, ask, "s1", extra));
      const res = await hold(s.url, request(asked, ask, "s1", extra)).reply;
      expect(res.status).toBe(204);
      expect(await res.text()).toBe("");
      expect(s.lines()).toHaveLength(i + 1);
      expect(s.lines()[i]).toEqual(line(asked, want));
      expect(s.lines()[i].at).toBeGreaterThanOrEqual(before);
    }
    await sleep(150);
    expect(seen.some((t) => leadIn(t)?.needs === "permission")).toBe(true);
    expect(seen.filter((t) => t.cards.length || t.closed || loudWithNoCard(t))).toEqual([]);
    expect(s.lines()).toHaveLength(4);
  });
});

describe("turning the mark on with cards open", () => {
  it("both_cards_get_204_one_line_and_a_closed_entry_each_in_the_one_frame_that_first_says_terminal_only", async () => {
    // Breaks if a card goes before the mark counts (its ask is loud with no card) or with no `closed` entry (it vanishes from its pane).
    const s = await room();
    await post(s.url, request(100, question));
    const a = await held(s, request(100, question));
    const b = await held(s, request(110, permission, "s1", { agent_id: "x1", agent_type: "Explore" }));
    const other = await held(s, request(120, question, BG));
    const seen = frames(s);
    await until(() => seen.length > 0);
    await s.mark(true);
    expect((await a.reply).status).toBe(204);
    expect((await b.reply).status).toBe(204);
    expect(s.lines()).toEqual([line(100), line(110, { kind: "permission", severity: "high", source: "rule" })]);
    await until(() => seen.some((t) => leadIn(t)!.terminalOnly));
    await sleep(150);
    const entry = (card: string) => ({ card, by: "terminal-only", at: expect.any(Number) });
    for (const t of seen) {
      const marked = leadIn(t)!.terminalOnly === true;
      expect(t.cards.map((c) => c.id)).toEqual(marked ? [other.card.id] : [a.card.id, b.card.id, other.card.id]);
      expect(t.closed).toEqual(marked ? [entry(a.card.id), entry(b.card.id)] : undefined);
    }
    // A repeat changes nothing, and neither does turning it off: the dialogs are the terminal's now.
    await s.mark(true);
    await s.mark(false);
    expect(await cardsWhere(s.url, () => true)).toHaveLength(1);
    expect(s.lines()).toHaveLength(2);
  });

  it("a_mark_that_cannot_be_saved_leaves_the_card_open_and_logs_nothing", async () => {
    const s = await room({ terminalOnlyMarks: join(realDir(), "none", "\0") });
    const a = await held(s, request(100, question));
    expect((await postPage(s, "/sessions/terminal-only", { session: "s1", on: true })).status).toBe(500);
    expect((await cardsWhere(s.url, () => true)).map((c) => c.id)).toEqual([a.card.id]);
    expect(s.lines()).toEqual([]);
  });

  it("a_card_the_queen_was_asked_about_is_logged_with_queen_true", async () => {
    const dir = realDir();
    const [cardFile, reviewFile] = [join(dir, "steward-card.md"), join(dir, "steward.md")];
    writeFileSync(cardFile, "Word for {project}:\n{brief}");
    writeFileSync(reviewFile, "");
    const s = await room({ stewardDir: join(dir, "funtown", "steward"), stewardPrompt: reviewFile, stewardCardPrompt: cardFile });
    const { card } = await held(s, request(100, question));
    expect((await postPage(s, "/word", { card: card.id })).status).toBe(204);
    await s.mark(true);
    expect(s.lines()).toEqual([line(100, { queen: true })]);
  });

  it("an_esc_before_the_mark_keeps_its_dropped_line", async () => {
    const s = await room({ promptMs: 400 });
    const now = Date.now();
    const a = await held(s, request(now, question));
    a.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    await s.mark(true);
    expect(s.lines()).toEqual([]);
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ asked: now, by: "dropped" });
  });

  it("a_card_whose_hook_lost_its_connection_before_the_mark_is_let_go_at_its_re_post_with_one_line_and_its_entry_turned_terminal_only", async () => {
    // Breaks if the re-post forgets the entry (the card vanishes from its pane) or leaves the waiting dropped line to be a second one.
    const s = await room({ promptMs: 400 });
    const now = Date.now();
    const a = await held(s, request(now, question));
    a.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    await s.mark(true);
    const seen = frames(s);
    expect((await hold(s.url, request(now, question)).reply).status).toBe(204);
    await until(() => seen.some((t) => t.closed?.[0]?.by === "terminal-only"));
    expect(seen.every((t) => t.cards.length === 0 && t.closed?.length === 1 && t.closed[0].card === a.card.id)).toBe(true);
    await sleep(500);
    expect(s.lines()).toEqual([line(now)]);
  });
});

describe("one ask, one line", () => {
  it("in_every_order_of_the_pretooluse_the_hold_a_re_post_the_mark_and_its_turning_off", async () => {
    // Breaks if a late PreToolUse is taken for an ask that never came, or a re-post for a new ask.
    const all = orders("PHRMO", ["HR", "MO"]);
    expect(all).toHaveLength(30);
    const s = await room({ listing: all.map((id) => listed(id, CWD)) });
    for (const [i, order] of all.entries()) {
      const at = 10_000 * (i + 1);
      const replies: Promise<Response>[] = [];
      for (const step of order) {
        if (step === "P") await post(s.url, pre(at, question, order));
        else if (step === "M" || step === "O") await s.mark(step === "M", order);
        else {
          replies.push(hold(s.url, request(at + 10, question, order)).reply);
          await sleep(20);
        }
      }
      const letGo = order.indexOf("H") < order.indexOf("O");
      // A let-go ask is never carded again, also by a re-post after the mark was turned off.
      expect((await cardsWhere(s.url, () => true)).length, order).toBe(letGo ? 0 : 1);
      await ended(s.url, at, question, order);
      for (const reply of replies) expect((await reply).status, order).toBe(204);
      const mine = s.lines().filter((l) => l.lead === order);
      expect(mine, order).toEqual([letGo ? line(at + 10, { lead: order }) : expect.objectContaining({ asked: at + 10, by: "terminal" })]);
    }
  }, 30_000);

  it("in_every_order_of_the_pretooluse_the_hold_a_re_post_and_the_listing_with_no_card_in_any_frame", async () => {
    const all = orders("PHRL", ["HR"]);
    expect(all).toHaveLength(12);
    const s = await room({ marked: all });
    const seen = frames(s);
    for (const [i, order] of all.entries()) {
      const at = 10_000 * (i + 1);
      const replies: Promise<Response>[] = [];
      for (const step of order) {
        if (step === "P") await post(s.url, pre(at, question, order));
        else if (step === "L") {
          s.fake.list([T1, LEAD, listed(order, CWD, { status: "waiting" })]);
          await townWhere(s.url, (t) => leadIn(t, order) !== undefined);
        } else {
          await post(s.url, request(at + 10, question, order));
          replies.push(hold(s.url, request(at + 10, question, order)).reply);
          await sleep(20);
        }
      }
      for (const reply of replies) expect((await reply).status, order).toBe(204);
      await ended(s.url, at, question, order);
      expect(s.lines().filter((l) => l.lead === order), order).toEqual([line(at + 10, { lead: order })]);
    }
    expect(seen.some((t) => leadsOf(t).some((l) => l.terminalOnly && l.needs === "question"))).toBe(true);
    expect(seen.filter((t) => t.cards.length || t.closed)).toEqual([]);
  }, 30_000);

  it("an_ask_whose_permission_request_never_comes_is_terminal_only_by_the_mark_at_its_pretooluse_also_once_it_is_off", async () => {
    const s = await room();
    await s.mark(true);
    await post(s.url, pre(100, question));
    await ended(s.url, 100, question);
    await post(s.url, pre(10_000, plan));
    await s.mark(false);
    await ended(s.url, 10_000, plan);
    await post(s.url, pre(20_000, question));
    await ended(s.url, 20_000, question);
    expect(s.lines()).toEqual([
      line(100),
      line(10_000, { kind: "plan", severity: "medium", source: "kind" }),
      line(20_000, { reason: "no permission request" }),
    ]);
  });

  it("an_ask_open_when_the_mark_is_turned_on_whose_permission_request_never_comes_is_terminal_only_also_once_it_is_off", async () => {
    const s = await room();
    await post(s.url, pre(100, question));
    await s.mark(true);
    await ended(s.url, 100, question);
    await s.mark(false);
    await post(s.url, pre(10_000, question));
    await s.mark(true);
    await s.mark(false);
    await ended(s.url, 10_000, question);
    expect(s.lines()).toEqual([line(100), line(10_000)]);
  });

  it("an_ask_heard_before_the_listing_whose_permission_request_never_comes_is_terminal_only_when_the_session_turns_out_marked", async () => {
    const s = await room({ marked: ["s9"] });
    await post(s.url, pre(100, question, "s9"));
    s.fake.list([T1, LEAD, listed("s9", CWD, { status: "waiting" })]);
    await townWhere(s.url, (t) => leadIn(t, "s9") !== undefined);
    await ended(s.url, 100, question, "s9");
    expect(s.lines()).toEqual([line(100, { lead: "s9" })]);
  });

  it("the_same_question_asked_again_after_a_let_go_one_is_its_own_ask", async () => {
    // Breaks if the memory of a let-go ask swallows a later one of the same words.
    const s = await room();
    await s.mark(true);
    expect((await hold(s.url, request(100, question)).reply).status).toBe(204);
    await post(s.url, pre(8000, question));
    await ended(s.url, 8000, question);
    expect((await hold(s.url, request(20_000, question)).reply).status).toBe(204);
    await s.mark(false);
    const next = await held(s, request(30_000, question));
    expect(next.card.at).toBe(30_000);
    expect(s.lines()).toEqual([line(100), line(8000), line(20_000)]);
  });
});

describe("a hold that waits for its session's listing", () => {
  it("after_a_restart_a_marked_sessions_ask_is_let_go_at_the_listing_and_a_marked_background_sessions_is_a_card", async () => {
    const bg = "bg999999-0000-4000-8000-000000000000";
    const s = await room({ marked: ["s9", bg] });
    const seen = frames(s);
    for (const id of ["s9", bg, "s8"]) await post(s.url, request(100, question, id));
    const mine = hold(s.url, request(100, question, "s9"));
    hold(s.url, request(100, question, bg));
    hold(s.url, request(100, question, "s8"));
    await sleep(150);
    expect(s.lines()).toEqual([]);
    s.fake.list([T1, LEAD, listedBg(bg, CWD, { status: "waiting" }), listed("s8", CWD, { status: "waiting" }), listed("s9", CWD, { status: "waiting" })]);
    expect((await mine.reply).status).toBe(204);
    expect((await cardsWhere(s.url, (c) => c.length === 2)).map((c) => c.lead)).toEqual([bg, "s8"]);
    expect(s.lines()).toEqual([line(100, { lead: "s9" })]);
    await sleep(150);
    // The first frame that lists them has every card there will be, so none is loud with no card.
    for (const id of ["s9", bg, "s8"]) expect(seen.filter((t) => loudWithNoCard(t, id)), id).toEqual([]);
    expect(seen.filter((t) => t.closed || t.cards.some((c) => c.lead === "s9"))).toEqual([]);
    expect(leadIn(seen.at(-1)!, bg)).not.toHaveProperty("terminalOnly");
  });

  it("a_card_of_a_session_that_leaves_in_the_same_poll_closes_in_no_frame_where_a_new_sessions_ask_has_no_card", async () => {
    const s = await room();
    await held(s, request(100, question));
    const seen = frames(s);
    await post(s.url, request(200, question, "s8"));
    hold(s.url, request(200, question, "s8"));
    s.fake.list([LEAD, listed("s8", CWD, { status: "waiting" })]);
    await cardsWhere(s.url, (c) => c.length === 1 && c[0].lead === "s8");
    await sleep(150);
    expect(seen.some((t) => leadIn(t, "s8"))).toBe(true);
    expect(seen.filter((t) => loudWithNoCard(t, "s8"))).toEqual([]);
  });
});
