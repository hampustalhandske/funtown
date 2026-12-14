import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cardsWhere, connect, connectPage, CWD, evAt as ev, fakeClaude, held, hold, jsonLines, leadsOf, listed, listedBg, post, postPage, realDir, sleep, start, tokenOf, townWhere, until, type Json } from "./helpers.ts";

/**
 * The answer log (`answers.jsonl`): one line per closed ask of a listed lead, saying where it
 * was answered. Tests drive the real server over HTTP and a real /term socket on the fake claude.
 */

const BG = "bg111111-0000-4000-8000-000000000000";
const OTHER_BG = "bg222222-0000-4000-8000-000000000000";

afterEach(() => {
  vi.useRealTimers();
});

const permission = (at: number, session = "s1", command = "rm -rf build") =>
  ev("PermissionRequest", at, { tool_name: "Bash", tool_input: { command } }, session);
const question = (at: number, header = "low: db", session = BG) =>
  ev(
    "PermissionRequest",
    at,
    {
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question: "Which db?", header, multiSelect: false, options: [{ label: "Postgres", description: "" }, { label: "SQLite", description: "" }] }] },
    },
    session,
  );
const plan = (at: number, session = BG) =>
  ev("PermissionRequest", at, { tool_name: "ExitPlanMode", tool_input: { plan: "1. Do it" } }, session);
/** The event that shows the question's tool call ran, so its card was answered somewhere else. */
const questionRan = (session = BG) => ev("PostToolUse", 300, { tool_name: "AskUserQuestion", tool_use_id: "tu1" }, session);

/** A server with a terminal lead `s1` and background leads BG and OTHER_BG, all listed, writing to a fresh answer log; `page` false leaves no page open. */
async function room(opts: Parameters<typeof start>[0] & { page?: boolean } = {}) {
  const { page = true, ...rest } = opts;
  const log = join(mkdtempSync(join(tmpdir(), "funtown-answers-")), "answers.jsonl");
  const fake = fakeClaude().list([listed("s1", CWD), listedBg(BG, CWD, { status: "busy" }), listedBg(OTHER_BG, CWD, { status: "busy" })]);
  const s = await start({ fake, pollMs: 60_000, answerLog: log, ...rest });
  await townWhere(s.url, (t) => leadsOf(t).length === 3);
  const token = await tokenOf(s.url);
  if (page) {
    connectPage(s.url);
    await sleep(50);
  }
  return { ...s, token, log, lines: () => jsonLines(log) };
}
type Room = Awaited<ReturnType<typeof room>>;

const answer = (s: Room, body: Json) => postPage(s, "/answer", body);

describe("the answer log: a card that was shown", () => {
  it("each_way_a_card_closes_adds_one_line_with_asked_session_by_kind_severity_its_source_and_queen_false", async () => {
    // Breaks if a line lacks the severity or its source, which split the share by kind and severity,
    // or `asked` and `session`, which tell an answer in the terminal from a missed ask.
    const s = await room({ promptMs: 150 });
    const line = (asked: number, kind: string, by: string, severity: string, source: string) => ({
      at: expect.any(Number), asked, lead: "s1", project: "demo-app", kind, session: "terminal", by, severity, source, queen: false,
    });

    const a = await held(s, permission(100));
    await answer(s, { card: a.card.id, decision: "allow" });
    await until(() => s.lines().length === 1);
    expect(s.lines()).toEqual([line(100, "permission", "funtown", "high", "rule")]);

    const b = await held(s, permission(200));
    await post(s.url, ev("PostToolUse", 300, { tool_name: "Bash", tool_input: { command: "rm -rf build" } }));
    await until(() => s.lines().length === 2);
    expect(s.lines()[1]).toEqual(line(200, "permission", "terminal", "high", "rule"));
    await b.reply;

    const now = Date.now();
    const c = await held(s, permission(now));
    c.abort();
    await until(() => s.lines().length === 3);
    expect(s.lines()[2]).toEqual(line(now, "permission", "dropped", "high", "rule"));
  });

  it("a_terminal_sessions_question_answered_on_the_card_is_funtown_terminal_and_a_background_leads_is_background", async () => {
    const s = await room();
    const now = Date.now();
    const t = await held(s, question(now, "low: db", "s1"));
    await answer(s, { card: t.card.id, decision: "allow", answers: { "Which db?": "Postgres" } });
    const b = await held(s, question(now + 1));
    await answer(s, { card: b.card.id, decision: "allow", answers: { "Which db?": "Postgres" } });
    await until(() => s.lines().length === 2);
    expect(s.lines()).toEqual([
      expect.objectContaining({ lead: "s1", asked: now, by: "funtown", session: "terminal" }),
      expect.objectContaining({ lead: BG, asked: now + 1, by: "funtown", session: "background" }),
    ]);
    for (const l of s.lines()) expect(l.asked as number).toBeLessThanOrEqual(l.at as number);
  });

  it("a_question_line_carries_the_agents_level_and_a_plan_line_its_kind_default", async () => {
    const s = await room();
    const q = await held(s, question(100, "low: db"));
    await answer(s, { card: q.card.id, decision: "allow", answers: { "Which db?": "Postgres" } });
    const p = await held(s, plan(200));
    await answer(s, { card: p.card.id, decision: "allow" });
    await until(() => s.lines().length === 2);
    expect(s.lines()).toEqual([
      expect.objectContaining({ lead: BG, kind: "question", by: "funtown", severity: "low", source: "agent" }),
      expect.objectContaining({ lead: BG, kind: "plan", by: "funtown", severity: "medium", source: "kind" }),
    ]);
  });

  it("queen_is_true_when_a_word_was_asked_for_that_card_and_false_for_one_not_asked", async () => {
    // Breaks if the log reads the word after the steward dropped it, or reads it for the wrong card.
    const root = realDir();
    const cardFile = join(root, "steward-card.md");
    writeFileSync(cardFile, "Word for {project}:\n{brief}");
    const reviewFile = join(root, "steward.md");
    writeFileSync(reviewFile, "");
    const s = await room({ stewardDir: join(root, "funtown", "steward"), stewardPrompt: reviewFile, stewardCardPrompt: cardFile });
    const asked = await held(s, permission(100));
    const quiet = await held(s, permission(200, "s1", "rm -rf dist"));
    expect((await postPage(s, "/word", { card: asked.card.id })).status).toBe(204);
    await answer(s, { card: asked.card.id, decision: "allow" });
    await answer(s, { card: quiet.card.id, decision: "allow" });
    await until(() => s.lines().length === 2);
    expect(s.lines().map((l) => l.queen)).toEqual([true, false]);
  });
});

describe("the answer log: terminal and elsewhere", () => {
  /** Opens /term on `lead` and sends one input frame; resolves once the pty has it. */
  async function typeIn(s: Room, lead = BG) {
    const c = await connect(s, { lead });
    await until(() => c.out().includes("attached"));
    c.send({ t: "in", d: "1" });
    await until(() => c.out().includes('got:"1"'));
    return c;
  }

  it("a_card_that_closes_elsewhere_within_10_seconds_of_input_on_a_term_socket_for_its_lead_is_terminal", async () => {
    // Breaks if typing in Funtown's terminal is counted as an answer given elsewhere.
    vi.useFakeTimers({ toFake: ["Date"] });
    const s = await room();
    await held(s, question(100));
    await typeIn(s);
    vi.setSystemTime(Date.now() + 9_000);
    await post(s.url, questionRan());
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ lead: BG, kind: "question", by: "terminal", severity: "low", queen: false });
  });

  it("without_input_on_a_term_socket_the_same_close_is_elsewhere", async () => {
    const s = await room();
    await held(s, question(100));
    await post(s.url, questionRan());
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ by: "elsewhere" });
  });

  it("input_more_than_10_seconds_before_the_close_is_elsewhere", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const s = await room();
    await held(s, question(100));
    await typeIn(s);
    vi.setSystemTime(Date.now() + 11_000);
    await post(s.url, questionRan());
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ by: "elsewhere" });
  });

  it("input_typed_before_the_card_appeared_does_not_make_it_terminal", async () => {
    // Breaks if any recent typing counts, so a card closed elsewhere right after a chat in the terminal is miscounted.
    const s = await room();
    await typeIn(s);
    await held(s, question(100));
    await post(s.url, questionRan());
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ by: "elsewhere" });
  });

  it("input_for_another_lead_does_not_make_a_card_terminal", async () => {
    const s = await room();
    await held(s, question(100));
    await typeIn(s, OTHER_BG);
    await post(s.url, questionRan());
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ by: "elsewhere" });
  });

  it("a_terminal_sessions_card_closed_by_its_paired_posttooluse_an_unpaired_one_or_a_moved_on_event_is_terminal", async () => {
    // Breaks if an ask answered in a terminal session's own dialog is counted as answered elsewhere, so missed.
    const s = await room();
    const plain = { questions: [{ question: "Which db?", header: "low: db", multiSelect: false, options: [{ label: "Postgres", description: "" }, { label: "SQLite", description: "" }] }] };
    await post(s.url, ev("PreToolUse", 90, { tool_name: "AskUserQuestion", tool_use_id: "own", tool_input: plain }, "s1"));
    await held(s, question(100, "low: db", "s1"));
    await post(s.url, ev("PostToolUse", 150, { tool_name: "AskUserQuestion", tool_use_id: "own", tool_input: { ...plain, answers: { "Which db?": "SQLite" } } }, "s1"));
    await until(() => s.lines().length === 1);
    await held(s, question(200, "low: db", "s1"));
    await post(s.url, questionRan("s1"));
    await until(() => s.lines().length === 2);
    await held(s, plan(400, "s1"));
    await post(s.url, ev("Stop", 500, {}, "s1"));
    await until(() => s.lines().length === 3);
    expect(s.lines().map((l) => [l.kind, l.by, l.session])).toEqual([
      ["question", "terminal", "terminal"],
      ["question", "terminal", "terminal"],
      ["plan", "terminal", "terminal"],
    ]);
  });

  it("a_session_leaving_the_list_is_elsewhere_with_the_kind_it_had", async () => {
    const s = await room({ pollMs: 100 });
    await held(s, question(100, "low: db", "s1"));
    await held(s, question(110));
    s.fake.list([listed("s1", CWD)]);
    await until(() => s.lines().length === 1);
    s.fake.list([]);
    await until(() => s.lines().length === 2);
    expect(s.lines().map((l) => [l.lead, l.by, l.session])).toEqual([
      [BG, "elsewhere", "background"],
      ["s1", "elsewhere", "terminal"],
    ]);
  });

  it("a_card_answered_on_the_page_after_typing_is_still_funtown", async () => {
    const s = await room();
    const q = await held(s, question(100));
    await typeIn(s);
    await answer(s, { card: q.card.id, decision: "allow", answers: { "Which db?": "Postgres" } });
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ by: "funtown" });
  });
});

describe("the answer log: asks of sessions in every kind", () => {
  it("a_terminal_leads_question_and_plan_are_cards_answered_in_funtown_and_logged_as_such_with_no_unshown_line", async () => {
    // Breaks if a terminal session's ask is still released and logged for being a terminal session's.
    const s = await room();
    const q = await held(s, question(100, "high: data", "s1"));
    await answer(s, { card: q.card.id, decision: "allow", answers: { "Which db?": "Postgres" } });
    const p = await held(s, plan(200, "s1"));
    await answer(s, { card: p.card.id, decision: "allow" });
    await until(() => s.lines().length === 2);
    expect(s.lines()).toEqual([
      { at: expect.any(Number), asked: 100, lead: "s1", project: "demo-app", kind: "question", session: "terminal", by: "funtown", severity: "high", source: "agent", queen: false },
      { at: expect.any(Number), asked: 200, lead: "s1", project: "demo-app", kind: "plan", session: "terminal", by: "funtown", severity: "medium", source: "kind", queen: false },
    ]);
  });

  it("a_terminal_leads_permission_is_a_card_not_an_unshown_line", async () => {
    const s = await room({ promptMs: 150 });
    const p = await held(s, permission(Date.now()));
    await sleep(100);
    expect(s.lines()).toEqual([]);
    p.abort();
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ by: "dropped" });
  });

  it("a_card_with_no_page_open_logs_nothing_past_unlistedMs_and_one_line_when_it_closes", async () => {
    // Breaks if an ask is logged for having no page open; holds.test.ts checks that the card is kept.
    const s = await room({ page: false, unlistedMs: 150 });
    await sleep(250);
    const a = await held(s, permission(100));
    await sleep(500);
    expect(s.lines()).toEqual([]);
    await answer(s, { card: a.card.id, decision: "allow" });
    expect(s.lines()).toEqual([expect.objectContaining({ asked: 100, by: "funtown" })]);
  });

  it("asks_from_a_session_that_is_not_listed_are_never_logged", async () => {
    // Breaks if Funtown logs asks from sessions outside the listed projects.
    const s = await room({ unlistedMs: 150 });
    const t0 = Date.now();
    expect((await hold(s.url, permission(100, "ghost")).reply).status).toBe(204);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(100);
    await sleep(150);
    expect(s.lines()).toEqual([]);
  });

  it("a_tool_call_that_is_not_an_ask_is_not_logged", async () => {
    const s = await room({ unlistedMs: 150 });
    expect((await hold(s.url, ev("PreToolUse", 100, { tool_name: "Bash", tool_input: { command: "ls" } })).reply).status).toBe(204);
    await sleep(150);
    expect(s.lines()).toEqual([]);
  });
});

describe("the answer log: a hook that ends unanswered", () => {
  const prompt = (at: number, session = BG) => ev("UserPromptSubmit", at, { prompt: "Use SQLite" }, session);

  it("the_card_is_gone_at_once_and_with_no_prompt_one_dropped_line_with_no_reason_is_written_after_the_window", async () => {
    // Breaks if an Esc leaves the card up, or the line is written before the prompt rule had its chance.
    const s = await room({ promptMs: 400 });
    const now = Date.now();
    const q = await held(s, question(now));
    q.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    expect(s.lines()).toEqual([]);
    await until(() => s.lines().length === 1);
    expect(s.lines()).toEqual([
      { at: expect.any(Number), asked: now, lead: BG, project: "demo-app", kind: "question", session: "background", by: "dropped", severity: "low", source: "agent", queen: false },
    ]);
  });

  it("a_prompt_of_the_same_session_within_the_window_is_terminal_esc_then_prompt_written_at_the_prompt", async () => {
    // Breaks if typing the answer as a message after Esc is counted as a missed ask.
    const s = await room({ promptMs: 60_000 });
    const now = Date.now();
    const q = await held(s, question(now));
    q.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    await post(s.url, prompt(Date.now()));
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ asked: now, session: "background", by: "terminal", reason: "esc then prompt" });
  });

  it("a_prompt_from_before_the_hook_ended_does_not_count", async () => {
    // Breaks if a prompt sent while the card was still up (its post delayed) is taken for one typed after Esc.
    const s = await room({ promptMs: 400 });
    const now = Date.now();
    const q = await held(s, question(now));
    await sleep(50);
    q.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    await post(s.url, prompt(now + 1));
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ by: "dropped" });
  });

  it("another_sessions_prompt_does_not_count", async () => {
    const s = await room({ promptMs: 400 });
    const now = Date.now();
    const q = await held(s, question(now));
    q.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    await post(s.url, prompt(now + 1, OTHER_BG));
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ lead: BG, by: "dropped" });
    expect(s.lines()[0].reason).toBeUndefined();
  });

  it("a_prompt_after_the_window_leaves_the_dropped_line_and_adds_none", async () => {
    const s = await room({ promptMs: 150 });
    const now = Date.now();
    const q = await held(s, question(now));
    q.abort();
    await until(() => s.lines().length === 1);
    await post(s.url, prompt(now + 1));
    await sleep(150);
    expect(s.lines()).toEqual([expect.objectContaining({ by: "dropped" })]);
  });

  it("a_hook_that_ended_86400_seconds_or_more_after_asked_is_dropped_time_limit", async () => {
    // Breaks if the hook's own 24 h cap is counted as an Esc.
    const s = await room({ promptMs: 150 });
    const asked = Date.now() - 86_400_000;
    const q = await held(s, question(asked));
    q.abort();
    await until(() => s.lines().length === 1);
    expect(s.lines()[0]).toMatchObject({ asked, by: "dropped", reason: "time limit" });
  });

  it("a_re_post_of_the_same_ask_cancels_its_waiting_dropped_line_and_the_card_keeps_its_first_at", async () => {
    // A hook that lost its connection and posts again while the server stayed up is one ask, not a drop and a new ask.
    const s = await room({ promptMs: 150 });
    const now = Date.now();
    const first = await held(s, question(now));
    first.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    const again = await held(s, question(now));
    expect(again.card).toMatchObject({ at: now });
    await sleep(300);
    expect(s.lines()).toEqual([]);
    await answer(s, { card: again.card.id, decision: "allow", answers: { "Which db?": "Postgres" } });
    expect(s.lines()).toEqual([expect.objectContaining({ asked: now, by: "funtown" })]);
  });

  it("a_new_ask_of_the_same_input_with_another_at_leaves_the_waiting_dropped_line_to_its_own_rule", async () => {
    const s = await room({ promptMs: 150 });
    const now = Date.now();
    const first = await held(s, question(now));
    first.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    await held(s, question(now + 10));
    await until(() => s.lines().length === 1);
    expect(s.lines()).toEqual([expect.objectContaining({ asked: now, by: "dropped" })]);
  });

  it("a_line_still_waiting_when_the_server_closes_is_written_dropped_at_close", async () => {
    const s = await room({ promptMs: 60_000 });
    const now = Date.now();
    const q = await held(s, question(now));
    q.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    await sleep(50);
    expect(s.lines()).toEqual([]);
    await s.close();
    expect(s.lines()).toEqual([expect.objectContaining({ asked: now, by: "dropped" })]);
  });
});

describe("the answer log: an ask that was never carded", () => {
  const QUESTION_INPUT = { questions: [{ question: "Which db?", header: "low: db", multiSelect: false, options: [{ label: "Postgres", description: "" }, { label: "SQLite", description: "" }] }] };
  const asks = [["AskUserQuestion", QUESTION_INPUT, "question", "low", "agent"], ["ExitPlanMode", { plan: "1. Do it" }, "plan", "medium", "kind"]] as const;
  const pre = (at: number, id: string, tool: string, input: Json, session = "s1") => ev("PreToolUse", at, { tool_name: tool, tool_use_id: id, tool_input: input }, session);

  for (const [tool, input, kind, severity, source] of asks) {
    it(`a_${tool}_pretooluse_with_no_card_before_its_posttooluse_or_a_stop_is_one_unshown_line_each`, async () => {
      // Breaks if an ask Claude Code never sent a PermissionRequest for goes uncounted, which spec 5's share needs.
      const s = await room();
      await post(s.url, pre(100, "a", tool, input));
      await post(s.url, ev("PostToolUse", 200, { tool_name: tool, tool_use_id: "a", tool_input: input }, "s1"));
      await post(s.url, pre(300, "b", tool, input, BG));
      await post(s.url, ev("Stop", 400, {}, BG));
      await until(() => s.lines().length === 2);
      await sleep(100);
      const line = (asked: number, lead: string, session: string) => ({
        at: expect.any(Number), asked, lead, project: "demo-app", kind, session, by: "unshown", reason: "no permission request", severity, source, queen: false,
      });
      expect(s.lines()).toEqual([line(100, "s1", "terminal"), line(300, BG, "background")]);
    });
  }

  it("another_calls_pretooluse_more_than_2s_after_an_ask_logs_it_unshown_and_one_within_2s_does_not", async () => {
    // Breaks if an ask whose PermissionRequest never came stays uncounted while the session goes on to other calls.
    const s = await room();
    await post(s.url, pre(100, "a", "AskUserQuestion", QUESTION_INPUT));
    await post(s.url, pre(2100, "r1", "Read", { file_path: "/a" }));
    await sleep(150);
    expect(s.lines()).toEqual([]);
    await post(s.url, pre(2101, "r2", "Read", { file_path: "/b" }));
    await until(() => s.lines().length === 1);
    await post(s.url, ev("PostToolUse", 2200, { tool_name: "AskUserQuestion", tool_use_id: "a", tool_input: QUESTION_INPUT }, "s1"));
    await sleep(150);
    expect(s.lines()).toEqual([expect.objectContaining({ asked: 100, lead: "s1", by: "unshown", reason: "no permission request" })]);
  });

  it("a_pretooluse_whose_card_did_come_logs_no_unshown_before_or_after_the_card", async () => {
    const s = await room();
    await post(s.url, pre(90, "before", "AskUserQuestion", QUESTION_INPUT));
    const a = await held(s, question(100, "low: db", "s1"));
    await answer(s, { card: a.card.id, decision: "allow", answers: { "Which db?": "Postgres" } });
    await post(s.url, ev("PostToolUse", 150, { tool_name: "AskUserQuestion", tool_use_id: "before", tool_input: QUESTION_INPUT }, "s1"));
    const b = await held(s, question(200, "low: db", "s1"));
    await post(s.url, pre(210, "after", "AskUserQuestion", QUESTION_INPUT));
    await answer(s, { card: b.card.id, decision: "allow", answers: { "Which db?": "Postgres" } });
    await post(s.url, ev("PostToolUse", 250, { tool_name: "AskUserQuestion", tool_use_id: "after", tool_input: QUESTION_INPUT }, "s1"));
    await post(s.url, ev("Stop", 300, {}, "s1"));
    await sleep(150);
    expect(s.lines().map((l) => l.by)).toEqual(["funtown", "funtown"]);
  });

  it.each(["esc", "answer"])("a_pretooluse_that_comes_after_its_card_closed_by_%s_adds_no_second_line", async (how) => {
    const s = await room({ promptMs: 150 });
    const now = Date.now();
    const a = await held(s, question(now));
    if (how === "esc") a.abort();
    else expect((await answer(s, { card: a.card.id, decision: "allow", answers: { "Which db?": "SQLite" } })).status).toBe(204);
    await cardsWhere(s.url, (c) => c.length === 0);
    const { tool_name, tool_input } = question(now) as Json;
    await post(s.url, ev("PreToolUse", now + 5, { tool_name, tool_input, tool_use_id: "late" }, BG));
    await post(s.url, ev("PostToolUse", now + 50, { tool_name, tool_input, tool_use_id: "late" }, BG));
    await post(s.url, ev("Stop", now + 60, {}, BG));
    await sleep(400);
    expect(s.lines()).toEqual([expect.objectContaining({ asked: now, by: how === "esc" ? "dropped" : "funtown" })]);
  });

  it("a_bash_pretooluse_logs_nothing", async () => {
    const s = await room();
    await post(s.url, pre(100, "a", "Bash", { command: "ls" }));
    await post(s.url, ev("PostToolUse", 200, { tool_name: "Bash", tool_use_id: "a", tool_input: { command: "ls" } }, "s1"));
    await post(s.url, pre(300, "b", "Bash", { command: "ls" }));
    await post(s.url, ev("Stop", 400, {}, "s1"));
    await sleep(150);
    expect(s.lines()).toEqual([]);
  });
});
