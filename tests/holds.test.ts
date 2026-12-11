import { describe, expect, it, onTestFinished } from "vitest";
import { cardsWhere, connectPage, CWD, evAt as ev, fakeClaude, held, hold, leadsOf, listed, listedBg, post, sleep, start, tokenOf, townWhere, type Json } from "./helpers.ts";

const BG = "bg111111-0000-4000-8000-000000000000";

const permission = (at: number, command = "rm -rf build", extra: Json = {}) =>
  ev("PermissionRequest", at, { tool_name: "Bash", tool_input: { command }, ...extra });
const question = (at: number, extra: Json = {}) =>
  ev("PreToolUse", at, { tool_name: "AskUserQuestion", tool_use_id: "tu1", tool_input: QUESTIONS, ...extra }, BG);
const plan = (at: number) =>
  ev("PreToolUse", at, { tool_name: "ExitPlanMode", tool_use_id: "tu2", tool_input: { plan: "1. Do it" } }, BG);
const QUESTIONS = {
  questions: [
    { question: "Which db?", header: "DB", multiSelect: false, options: [{ label: "Postgres", description: "" }, { label: "SQLite", description: "" }] },
    { question: "Which extras?", header: "X", multiSelect: true, options: [{ label: "A", description: "" }, { label: "B", description: "" }] },
  ],
};

/** A server with a terminal lead `s1` and a background lead BG (both listed) and a page connected to it. */
async function room(opts: Parameters<typeof start>[0] = {}) {
  const s = await start({ fake: fakeClaude().list([listed("s1", CWD), listedBg(BG, CWD, { status: "busy" })]), pollMs: 60_000, ...opts });
  await townWhere(s.url, (t) => leadsOf(t).length === 2);
  const token = await tokenOf(s.url);
  connectPage(s.url);
  await sleep(50);
  return { ...s, token };
}

type S = Awaited<ReturnType<typeof room>>;
const answer = (s: S, body: Json, headers: Record<string, string> = { origin: s.url, "x-funtown-token": s.token }) =>
  fetch(`${s.url}/answer`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

/** A PermissionRequest hold of `tool` from BG, as Claude Code sends it while the dialog shows (no tool_use_id). */
const asks = (tool: "AskUserQuestion" | "ExitPlanMode", at: number) =>
  ev("PermissionRequest", at, { tool_name: tool, tool_input: tool === "AskUserQuestion" ? QUESTIONS : { plan: "1. Do it" } }, BG);
/** A PreToolUse or PostToolUse event of call `id` from `session`. */
const call = (name: "PreToolUse" | "PostToolUse", at: number, id: string, tool: string, input: Json, session = BG) =>
  ev(name, at, { tool_name: tool, tool_use_id: id, tool_input: input }, session);
const openIds = async (s: { url: string }) => (await cardsWhere(s.url, () => true)).map((c) => c.id);
/** Waits until no card is open and checks the hold got its 204. */
const closed = async (s: { url: string }, reply: Promise<Response>) => {
  await cardsWhere(s.url, (c) => c.length === 0);
  expect((await reply).status).toBe(204);
};

describe("a card paired with its tool call", () => {
  const SHAPES = [
    ["AskUserQuestion", QUESTIONS, { ...QUESTIONS, answers: { "Which db?": "Postgres", "Which extras?": "A" } }],
    ["ExitPlanMode", { plan: "1. Do it" }, {}],
  ] as const;

  for (const [tool, input, after] of SHAPES) {
    it(`a_${tool}_card_paired_by_its_pretooluse_before_it_closes_only_on_the_posttooluse_with_its_id`, async () => {
      // Breaks if a terminal-answered question or plan leaves its card up (the PostToolUse's input differs),
      // or if the pairing is lost and any PostToolUse of the tool closes it.
      const s = await room();
      await post(s.url, call("PreToolUse", 90, "own", tool, input));
      const { card, reply } = await held(s, asks(tool, 100));
      expect(card.kind).toBe(tool === "AskUserQuestion" ? "question" : "plan");
      await post(s.url, call("PostToolUse", 200, "sibling", tool, after));
      await sleep(150);
      expect(await openIds(s)).toEqual([card.id]);
      await post(s.url, call("PostToolUse", 300, "own", tool, after));
      await closed(s, reply);
    });

    it(`a_${tool}_card_pairs_with_its_pretooluse_arriving_after_it`, async () => {
      // The PreToolUse's post can reach the server after the card and after the PermissionRequest's own event.
      const s = await room();
      await post(s.url, asks(tool, 100));
      const { card, reply } = await held(s, asks(tool, 100));
      await post(s.url, call("PreToolUse", 90, "own", tool, input));
      await post(s.url, call("PostToolUse", 200, "sibling", tool, after));
      await sleep(150);
      expect(await openIds(s)).toEqual([card.id]);
      await post(s.url, call("PostToolUse", 300, "own", tool, after));
      await closed(s, reply);
    });

    it(`an_unpaired_${tool}_card_closes_on_a_posttooluse_of_the_same_tool_after_it`, async () => {
      const s = await room();
      const { card, reply } = await held(s, asks(tool, 100));
      await post(s.url, call("PostToolUse", 50, "old", tool, after));
      await post(s.url, call("PostToolUse", 200, "x", "Read", { file_path: "/a" }));
      await sleep(150);
      expect(await openIds(s)).toEqual([card.id]);
      await post(s.url, call("PostToolUse", 300, "x", tool, after));
      await closed(s, reply);
    });
  }

  it("a_permission_card_paired_by_id_stays_for_its_own_pretooluse_and_a_same_input_sibling_and_closes_on_its_posttooluse", async () => {
    const s = await room();
    const npm = { command: "npm test" };
    await post(s.url, call("PreToolUse", 90, "own", "Bash", npm, "s1"));
    const { card, reply } = await held(s, permission(100, "npm test"));
    await post(s.url, call("PreToolUse", 2500, "own", "Bash", npm, "s1"));
    await post(s.url, call("PostToolUse", 2600, "sibling", "Bash", npm, "s1"));
    await sleep(150);
    expect(await openIds(s)).toEqual([card.id]);
    await post(s.url, call("PostToolUse", 2700, "own", "Bash", npm, "s1"));
    await closed(s, reply);
  });

  it("a_siblings_pretooluse_within_2s_leaves_each_shape_open_and_one_after_2s_closes_it", async () => {
    // Gate check 5 saw a sibling's PreToolUse 76 ms after the ask; a call after the user acted comes seconds later.
    const s = await room();
    const shapes: [string, Json, string][] = [
      ["question", asks("AskUserQuestion", 100), BG],
      ["plan", asks("ExitPlanMode", 100), BG],
      ["permission", permission(100), "s1"],
    ];
    for (const [what, payload, session] of shapes) {
      const { card, reply } = await held(s, payload);
      await post(s.url, call("PreToolUse", 2100, `read-${what}`, "Read", { file_path: "/a" }, session));
      await post(s.url, call("PostToolUse", 2100, `read-${what}`, "Read", { file_path: "/a" }, session));
      await sleep(150);
      expect(await openIds(s), what).toEqual([card.id]);
      await post(s.url, call("PreToolUse", 2101, `next-${what}`, "Read", { file_path: "/b" }, session));
      await closed(s, reply);
    }
  });

  it("a_plan_sent_back_in_the_terminal_is_closed_by_the_next_plans_pretooluse_so_two_plan_cards_are_never_up", async () => {
    const s = await room();
    await post(s.url, call("PreToolUse", 90, "p1", "ExitPlanMode", { plan: "1. Do it" }));
    const first = await held(s, asks("ExitPlanMode", 100));
    // Sent back in the terminal: no PostToolUse; the model plans again and asks with a new call.
    await post(s.url, call("PreToolUse", 5000, "p2", "ExitPlanMode", { plan: "1. Do it" }));
    await closed(s, first.reply);
    const second = await held(s, asks("ExitPlanMode", 5100));
    expect(await openIds(s)).toEqual([second.card.id]);
  });

  for (const forget of ["PostToolUse", "Stop", "SessionStart"] as const) {
    it(`an_open_call_is_forgotten_at_its_session_${forget}_so_a_later_card_with_the_same_input_is_not_paired_with_it`, async () => {
      const s = await room();
      const npm = { command: "npm test" };
      await post(s.url, call("PreToolUse", 50, "old", "Bash", npm, "s1"));
      if (forget === "PostToolUse") await post(s.url, call("PostToolUse", 60, "old", "Bash", npm, "s1"));
      else await post(s.url, ev(forget, 60, forget === "SessionStart" ? { source: "resume" } : {}));
      const { card, reply } = await held(s, permission(100, "npm test"));
      await post(s.url, call("PreToolUse", 110, "new", "Bash", npm, "s1"));
      // Paired with "new", the old call's late PostToolUse is a sibling's.
      await post(s.url, call("PostToolUse", 200, "old", "Bash", npm, "s1"));
      await sleep(150);
      expect(await openIds(s)).toEqual([card.id]);
      await post(s.url, call("PostToolUse", 300, "new", "Bash", npm, "s1"));
      await closed(s, reply);
    });
  }
});

describe("POST /hold + POST /answer: the hook output per answer", () => {
  it("a_permission_card_carries_the_payload_and_allow_replies_with_the_exact_allow_output", async () => {
    const s = await room();
    const { card, reply } = await held(s, permission(100));
    expect(card).toMatchObject({ lead: "s1", agent: null, kind: "permission", tool: "Bash", input: { command: "rm -rf build" }, cwd: CWD, at: 100 });
    expect((await answer(s, { card: card.id, decision: "allow" })).status).toBe(204);
    const res = await reply;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } });
  });

  it("deny_on_a_permission_replies_with_the_deny_output_that_says_funtown", async () => {
    const s = await room();
    const { card, reply } = await held(s, permission(100));
    expect((await answer(s, { card: card.id, decision: "deny" })).status).toBe(204);
    expect(await (await reply).json()).toEqual({
      hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "deny", message: "The user denied this in Funtown." } },
    });
  });

  it("a_permission_card_carries_the_permission_suggestions_as_sent_and_a_card_without_them_has_none", async () => {
    // Breaks if the raw detail can't show what Claude Code offered to always allow (story 15).
    const s = await room();
    const suggestions = [{ type: "addRules", rules: [{ toolName: "Bash", ruleContent: "npm test:*" }], behavior: "allow", destination: "localSettings" }];
    const { card } = await held(s, permission(100, "npm test", { permission_suggestions: suggestions }));
    expect(card.suggestions).toEqual(suggestions);
    const bare = await held(s, permission(200, "ls"));
    expect(bare.card).not.toHaveProperty("suggestions");
  });

  it("a_subagents_permission_card_carries_its_agent_id", async () => {
    const s = await room();
    const { card } = await held(s, permission(100, "ls", { agent_id: "x1", agent_type: "Explore" }));
    expect(card.agent).toBe("x1");
  });

  it("a_question_reply_puts_the_answers_into_the_tool_input_and_allows", async () => {
    const s = await room();
    const { card, reply } = await held(s, question(100));
    expect(card).toMatchObject({ lead: BG, kind: "question", tool: "AskUserQuestion", input: QUESTIONS });
    const answers = { "Which db?": "Postgres", "Which extras?": "A, B" };
    expect((await answer(s, { card: card.id, decision: "allow", answers })).status).toBe(204);
    expect(await (await reply).json()).toEqual({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { ...QUESTIONS, answers } },
    });
  });

  it("plan_approve_allows_with_the_input_unchanged_and_keep_denies_with_the_feedback_or_keep_planning", async () => {
    const s = await room();
    const first = await held(s, plan(100));
    expect(first.card).toMatchObject({ kind: "plan", tool: "ExitPlanMode", input: { plan: "1. Do it" } });
    expect((await answer(s, { card: first.card.id, decision: "allow" })).status).toBe(204);
    expect(await (await first.reply).json()).toEqual({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", updatedInput: { plan: "1. Do it" } },
    });

    const keep = async (body: Json) => {
      const h = await held(s, plan(200));
      expect((await answer(s, { card: h.card.id, decision: "deny", ...body })).status).toBe(204);
      return h.reply.then((r) => r.json());
    };
    const out = (reason: string) => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } });
    expect(await keep({ feedback: "Split step 1" })).toEqual(out("Split step 1"));
    expect(await keep({})).toEqual(out("Keep planning."));
  });
});

describe("the guards on /hold and /answer", () => {
  it("answer_without_the_token_or_the_origin_gets_403_and_the_card_stays_open", async () => {
    const s = await room();
    const { card } = await held(s, permission(100));
    const body = { card: card.id, decision: "allow" };
    expect((await answer(s, body, { origin: s.url })).status).toBe(403);
    expect((await answer(s, body, { origin: s.url, "x-funtown-token": "0".repeat(32) })).status).toBe(403);
    expect((await answer(s, body, { "x-funtown-token": s.token })).status).toBe(403);
    expect((await answer(s, body, { origin: "http://evil.example", "x-funtown-token": s.token })).status).toBe(403);
    expect((await cardsWhere(s.url, () => true)).map((c) => c.id)).toEqual([card.id]);
    expect((await answer(s, body)).status).toBe(204);
  });

  it("hold_with_an_origin_header_gets_403_and_opens_no_card", async () => {
    const s = await room();
    const res = await hold(s.url, permission(100), { origin: "http://evil.example" }).reply;
    expect(res.status).toBe(403);
    await sleep(150);
    expect(await cardsWhere(s.url, () => true)).toEqual([]);
  });

  it("a_second_answer_to_a_closed_card_gets_404_and_the_first_answer_stands", async () => {
    const s = await room();
    const { card, reply } = await held(s, permission(100));
    expect((await answer(s, { card: card.id, decision: "allow" })).status).toBe(204);
    expect((await answer(s, { card: card.id, decision: "deny" })).status).toBe(404);
    expect(((await (await reply).json()) as Json).hookSpecificOutput).toMatchObject({ decision: { behavior: "allow" } });
  });

  it("a_body_that_does_not_fit_the_cards_kind_gets_400_and_the_card_stays_open", async () => {
    const s = await room();
    const { card } = await held(s, question(100));
    expect((await answer(s, { card: card.id, decision: "deny" })).status).toBe(400);
    expect((await answer(s, { card: card.id, decision: "allow", answers: { "Which db?": "Postgres" } })).status).toBe(400);
    expect((await cardsWhere(s.url, () => true)).map((c) => c.id)).toEqual([card.id]);
    const all = { "Which db?": "Postgres", "Which extras?": "B" };
    expect((await answer(s, { card: card.id, decision: "allow", answers: all })).status).toBe(204);
  });
});

describe("a held question or plan in the Town", () => {
  it("turns_a_background_lead_to_needs_you_with_the_kind_while_the_list_says_busy", async () => {
    const s = await room();
    await held(s, question(100));
    const town = await townWhere(s.url, (t) => leadsOf(t).find((l) => l.id === BG)?.needs === "question");
    expect(leadsOf(town).find((l) => l.id === BG)).toMatchObject({ stage: "needs_you", needs: "question" });
  });

  it("a_terminal_leads_question_is_released_at_once_but_its_permission_is_held", async () => {
    const s = await room();
    const t0 = Date.now();
    const res = await hold(s.url, ev("PreToolUse", 100, { tool_name: "AskUserQuestion", tool_use_id: "t", tool_input: QUESTIONS })).reply;
    expect(res.status).toBe(204);
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(await cardsWhere(s.url, () => true)).toEqual([]);
    const { card } = await held(s, permission(200));
    expect(card.lead).toBe("s1");
  });
});

describe("when a card is released", () => {
  it("only_a_later_event_of_the_same_agent_that_is_not_its_own_pretooluse_notification_or_permission_closes_it", async () => {
    const s = await room();
    const { card, reply } = await held(s, question(100));
    const keeps: [string, Json][] = [
      ["an older event", ev("PostToolUse", 50, { tool_name: "Bash" }, BG)],
      ["the card's own PreToolUse", ev("PreToolUse", 200, { tool_name: "AskUserQuestion", tool_use_id: "tu1" }, BG)],
      ["a Notification", ev("Notification", 210, { notification_type: "permission_prompt" }, BG)],
      ["a PermissionRequest", ev("PermissionRequest", 220, { tool_name: "Bash" }, BG)],
      ["another agent's event", ev("PostToolUse", 230, { agent_id: "sub", tool_name: "Bash" }, BG)],
      ["another session's event", ev("PostToolUse", 240, { tool_name: "Bash" }, "s1")],
    ];
    for (const [what, e] of keeps) expect(await post(s.url, e), what).toBe(204);
    await sleep(200);
    expect((await cardsWhere(s.url, () => true)).map((c) => c.id)).toEqual([card.id]);

    await post(s.url, ev("PostToolUse", 300, { tool_name: "AskUserQuestion", tool_use_id: "tu1" }, BG));
    await cardsWhere(s.url, (c) => c.length === 0);
    expect((await reply).status).toBe(204);
    expect((await answer(s, { card: card.id, decision: "allow", answers: {} })).status).toBe(404);
  });

  it("a_permission_card_stays_for_its_own_pretooluse_and_a_different_inputs_within_2s_and_closes_for_one_after_2s", async () => {
    const s = await room();
    const { card, reply } = await held(s, permission(100, "npm test"));
    const pre = (at: number, command: string, id: string) =>
      ev("PreToolUse", at, { tool_name: "Bash", tool_use_id: id, tool_input: { command } });
    await post(s.url, pre(200, "npm test", "tuX"));
    await post(s.url, pre(2100, "npm run other", "tuY"));
    await sleep(200);
    expect((await cardsWhere(s.url, () => true)).map((c) => c.id)).toEqual([card.id]);

    await post(s.url, pre(2101, "npm run other", "tuZ"));
    await cardsWhere(s.url, (c) => c.length === 0);
    expect((await reply).status).toBe(204);
  });

  it("a_parallel_siblings_posttooluse_leaves_a_permission_card_open_and_its_own_posttooluse_closes_it", async () => {
    const s = await room();
    const { card, reply } = await held(s, permission(100, "npm test"));
    const post_ = (at: number, command: string) =>
      ev("PostToolUse", at, { tool_name: "Bash", tool_use_id: "tuY", tool_input: { command } });
    await post(s.url, post_(200, "ls"));
    await post(s.url, ev("PostToolUse", 210, { tool_name: "Read", tool_input: { file_path: "/a" } }));
    await sleep(200);
    expect((await cardsWhere(s.url, () => true)).map((c) => c.id)).toEqual([card.id]);

    await post(s.url, post_(300, "npm test"));
    await cardsWhere(s.url, (c) => c.length === 0);
    expect((await reply).status).toBe(204);
  });

  it("moved_on_events_of_the_same_session_and_agent_close_a_card_and_other_agents_or_sessions_do_not", async () => {
    // Breaks if a turn's end, a new prompt or a restart leaves a card up, or if another agent's or session's does.
    const s = await room();
    const cases: [string, Json][] = [
      ["Stop", ev("Stop", 300, {})],
      ["UserPromptSubmit", ev("UserPromptSubmit", 300, {})],
      ["SessionStart", ev("SessionStart", 300, { source: "resume" })],
      ["SubagentStop", ev("SubagentStop", 300, { agent_id: "x1", agent_type: "Explore" })],
    ];
    for (const [name, moved] of cases) {
      const agent = name === "SubagentStop" ? { agent_id: "x1", agent_type: "Explore" } : {};
      const { card, reply } = await held(s, permission(200, `cmd ${name}`, agent));
      await post(s.url, { ...moved, agent_id: "other", agent_type: "Plan" });
      await post(s.url, { ...moved, session_id: BG });
      await sleep(150);
      expect(await openIds(s), name).toEqual([card.id]);
      await post(s.url, moved);
      await cardsWhere(s.url, (c) => c.length === 0);
      expect((await reply).status, name).toBe(204);
    }
  });

  it("a_hold_is_released_after_unlistedMs_when_the_last_page_leaves", async () => {
    const s = await start({ pollMs: 100, unlistedMs: 400 });
    s.fake.list([listedBg(BG, CWD)]);
    const page = new AbortController();
    onTestFinished(() => page.abort());
    fetch(`${s.url}/stream`, { signal: page.signal }).then((r) => r.body!.pipeTo(new WritableStream())).catch(() => {});
    await sleep(250);
    const { card, reply } = await held(s, question(100));
    expect(card.kind).toBe("question");
    page.abort();
    const t0 = Date.now();
    expect((await reply).status).toBe(204);
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it("a_hold_with_no_page_connected_is_released_after_unlistedMs", async () => {
    const s = await start({ pollMs: 100, unlistedMs: 300 });
    s.fake.list([listedBg(BG, CWD)]);
    await sleep(250);
    const t0 = Date.now();
    const res = await hold(s.url, question(100)).reply;
    expect(res.status).toBe(204);
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it("a_hold_for_a_session_that_is_never_listed_is_released_after_unlistedMs", async () => {
    const s = await room({ unlistedMs: 400 });
    const t0 = Date.now();
    const res = await hold(s.url, ev("PermissionRequest", 100, { tool_name: "Bash", tool_input: { command: "ls" } }, "ghost")).reply;
    expect(res.status).toBe(204);
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it("a_hold_for_a_session_that_gets_listed_within_unlistedMs_is_kept_as_a_card", async () => {
    const s = await room({ unlistedMs: 3000, pollMs: 100 });
    hold(s.url, ev("PermissionRequest", 100, { tool_name: "Bash", tool_input: { command: "ls" } }, "late"));
    await sleep(200);
    s.fake.list([listed("s1", CWD), listedBg(BG, CWD, { status: "busy" }), listed("late", CWD)]);
    const cards = await cardsWhere(s.url, (c) => c.length === 1);
    expect(cards[0]).toMatchObject({ lead: "late", kind: "permission" });
  });
});
