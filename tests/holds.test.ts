import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { cardsWhere, connectPage, CWD, evAt as ev, fakeClaude, frames, held, hold, leadsOf, listed, listedBg, post, realDir, sleep, start, tokenOf, townWhere, until, type Json } from "./helpers.ts";
import type { Town } from "../server/types.ts";

const BG = "bg111111-0000-4000-8000-000000000000";

const permission = (at: number, command = "rm -rf build", extra: Json = {}) =>
  ev("PermissionRequest", at, { tool_name: "Bash", tool_input: { command }, ...extra });
/** A PermissionRequest hold of AskUserQuestion or ExitPlanMode from `session`, as Claude Code sends it while the dialog shows (no tool_use_id). */
const asksOf = (tool: "AskUserQuestion" | "ExitPlanMode", at: number, session = BG, extra: Json = {}) =>
  ev("PermissionRequest", at, { tool_name: tool, tool_input: tool === "AskUserQuestion" ? QUESTIONS : { plan: "1. Do it" }, ...extra }, session);
const question = (at: number, extra: Json = {}) => asksOf("AskUserQuestion", at, BG, extra);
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
      const { card, reply } = await held(s, asksOf(tool, 100));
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
      await post(s.url, asksOf(tool, 100));
      const { card, reply } = await held(s, asksOf(tool, 100));
      await post(s.url, call("PreToolUse", 90, "own", tool, input));
      await post(s.url, call("PostToolUse", 200, "sibling", tool, after));
      await sleep(150);
      expect(await openIds(s)).toEqual([card.id]);
      await post(s.url, call("PostToolUse", 300, "own", tool, after));
      await closed(s, reply);
    });

    it(`an_unpaired_${tool}_card_closes_on_a_posttooluse_of_the_same_tool_after_it`, async () => {
      const s = await room();
      const { card, reply } = await held(s, asksOf(tool, 100));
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
      ["question", asksOf("AskUserQuestion", 100), BG],
      ["plan", asksOf("ExitPlanMode", 100), BG],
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
    const first = await held(s, asksOf("ExitPlanMode", 100));
    // Sent back in the terminal: no PostToolUse; the model plans again and asks with a new call.
    await post(s.url, call("PreToolUse", 5000, "p2", "ExitPlanMode", { plan: "1. Do it" }));
    await closed(s, first.reply);
    const second = await held(s, asksOf("ExitPlanMode", 5100));
    expect(await openIds(s)).toEqual([second.card.id]);
  });

  it("a_pretooluse_from_before_its_sessions_first_listing_pairs_with_its_card_once_listed", async () => {
    // Breaks if a new terminal session's first ask, whose PreToolUse comes before the 2 s poll lists it, is never paired.
    const s = await room({ pollMs: 100, unlistedMs: 3000 });
    await post(s.url, call("PreToolUse", 90, "own", "AskUserQuestion", QUESTIONS, "late"));
    s.fake.list([listed("s1", CWD), listedBg(BG, CWD, { status: "busy" }), listed("late", CWD)]);
    await townWhere(s.url, (t) => leadsOf(t).length === 3);
    const { card, reply } = await held(s, asksOf("AskUserQuestion", 100, "late"));
    await post(s.url, call("PostToolUse", 200, "sibling", "AskUserQuestion", QUESTIONS, "late"));
    await sleep(150);
    expect(await openIds(s)).toEqual([card.id]);
    await post(s.url, call("PostToolUse", 300, "own", "AskUserQuestion", QUESTIONS, "late"));
    await closed(s, reply);
  });

  it("an_unlisted_sessions_open_call_is_forgotten_once_it_stays_unlisted_for_unlistedMs", async () => {
    // Breaks if the open calls of sessions that are never listed pile up.
    const s = await room({ pollMs: 100, unlistedMs: 300 });
    await post(s.url, call("PreToolUse", 90, "own", "AskUserQuestion", QUESTIONS, "late"));
    await sleep(700);
    s.fake.list([listed("s1", CWD), listedBg(BG, CWD, { status: "busy" }), listed("late", CWD)]);
    await townWhere(s.url, (t) => leadsOf(t).length === 3);
    const { reply } = await held(s, asksOf("AskUserQuestion", 100, "late"));
    // Unpaired, any PostToolUse of its tool after it is its own.
    await post(s.url, call("PostToolUse", 200, "sibling", "AskUserQuestion", QUESTIONS, "late"));
    await closed(s, reply);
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

  for (const [who, session] of [["a_terminal_session", "s1"], ["a_background_lead", BG]] as const) {
    it(`${who}s_question_is_carded_at_permissionrequest_and_the_answers_go_into_the_tool_input_of_an_allow`, async () => {
      // Breaks if a question still waits for PreToolUse, or its answers reach the dialog by the wrong output.
      const s = await room();
      const { card, reply } = await held(s, asksOf("AskUserQuestion", 100, session));
      expect(card).toMatchObject({ lead: session, kind: "question", tool: "AskUserQuestion", input: QUESTIONS });
      const answers = { "Which db?": "Postgres", "Which extras?": "A, B" };
      expect((await answer(s, { card: card.id, decision: "allow", answers })).status).toBe(204);
      expect(await (await reply).json()).toEqual({
        hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow", updatedInput: { ...QUESTIONS, answers } } },
      });
    });

    it(`${who}s_plan_is_carded_at_permissionrequest_approve_allows_with_the_input_and_keep_denies_with_the_feedback_or_keep_planning`, async () => {
      const s = await room();
      const first = await held(s, asksOf("ExitPlanMode", 100, session));
      expect(first.card).toMatchObject({ lead: session, kind: "plan", tool: "ExitPlanMode", input: { plan: "1. Do it" } });
      expect((await answer(s, { card: first.card.id, decision: "allow" })).status).toBe(204);
      expect(await (await first.reply).json()).toEqual({
        hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow", updatedInput: { plan: "1. Do it" } } },
      });

      const keep = async (body: Json) => {
        const h = await held(s, asksOf("ExitPlanMode", 200, session));
        expect((await answer(s, { card: h.card.id, decision: "deny", ...body })).status).toBe(204);
        return h.reply.then((r) => r.json());
      };
      const out = (message: string) => ({ hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "deny", message } } });
      expect(await keep({ feedback: "Split step 1" })).toEqual(out("Split step 1"));
      expect(await keep({})).toEqual(out("Keep planning."));
    });
  }

  describe("a plan card's restores", () => {
    const allowOf = (updatedPermissions?: object[]) => ({
      hookSpecificOutput: {
        hookEventName: "PermissionRequest",
        decision: { behavior: "allow", updatedInput: { plan: "1. Do it" }, ...(updatedPermissions ? { updatedPermissions } : {}) },
      },
    });
    /** Posts `modes` as events of `session` in order, then holds its plan; gives the card and the approve output. */
    const approved = async (modes: string[], session = BG) => {
      const s = await room();
      let at = 10;
      for (const permission_mode of modes) await post(s.url, ev("PreToolUse", at++, { tool_name: "Read", permission_mode }, session));
      const { card, reply } = await held(s, asksOf("ExitPlanMode", 100, session, { permission_mode: "plan" }));
      expect((await answer(s, { card: card.id, decision: "allow", restores: "bypassPermissions" })).status).toBe(204);
      return { s, card, output: await (await reply).json() };
    };

    for (const mode of ["default", "auto", "acceptEdits", "dontAsk"]) {
      it(`a_plan_card_after_mode_${mode}_restores_it_and_approve_sets_the_mode`, async () => {
        // Breaks if an approved plan leaves the session in the wrong mode, or the mode comes from the page's body.
        const { card, output } = await approved([mode]);
        expect(card.restores).toBe(mode);
        expect(output).toEqual(allowOf([{ type: "setMode", mode, destination: "session" }]));
      });
    }

    for (const [name, modes] of [["bypassPermissions", ["bypassPermissions"]], ["an_unknown_mode", ["turbo"]], ["no_mode_seen", []]] as const) {
      it(`a_plan_card_after_${name}_has_no_restores_and_approve_is_a_plain_allow`, async () => {
        const { card, output } = await approved([...modes]);
        expect(card.restores).toBeUndefined();
        expect(output).toEqual(allowOf());
      });
    }

    it("an_event_older_than_the_last_mode_seen_does_not_change_restores", async () => {
      // Breaks if a delayed older event's mode, or one from before plan mode began, becomes the mode Approve sets.
      const s = await room();
      await post(s.url, ev("PreToolUse", 20, { tool_name: "Read", permission_mode: "auto" }, BG));
      await post(s.url, ev("PreToolUse", 10, { tool_name: "Read", permission_mode: "acceptEdits" }, BG));
      await post(s.url, ev("PreToolUse", 30, { tool_name: "Read", permission_mode: "plan" }, BG));
      await post(s.url, ev("PreToolUse", 25, { tool_name: "Read", permission_mode: "dontAsk" }, BG));
      const { card } = await held(s, asksOf("ExitPlanMode", 100, BG));
      expect(card.restores).toBe("auto");
    });

    it("a_plan_mode_event_never_becomes_the_restore_value", async () => {
      const { card } = await approved(["auto", "plan"]);
      expect(card.restores).toBe("auto");
    });

    it("a_subagents_mode_event_counts_for_its_session", async () => {
      const s = await room();
      await post(s.url, ev("PreToolUse", 10, { tool_name: "Read", permission_mode: "acceptEdits", agent_id: "a1", agent_type: "worker" }, BG));
      const { card } = await held(s, asksOf("ExitPlanMode", 100, BG));
      expect(card.restores).toBe("acceptEdits");
    });

    it("the_mode_memory_is_per_session", async () => {
      const s = await room();
      await post(s.url, ev("PreToolUse", 10, { tool_name: "Read", permission_mode: "auto" }, "s1"));
      const { card } = await held(s, asksOf("ExitPlanMode", 100, BG));
      expect(card.restores).toBeUndefined();
    });

    it("keep_planning_is_unchanged_on_a_card_with_restores", async () => {
      const s = await room();
      await post(s.url, ev("PreToolUse", 10, { tool_name: "Read", permission_mode: "auto" }, BG));
      const { card, reply } = await held(s, asksOf("ExitPlanMode", 100, BG));
      expect((await answer(s, { card: card.id, decision: "deny" })).status).toBe(204);
      expect(await (await reply).json()).toEqual({
        hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "deny", message: "Keep planning." } },
      });
    });
  });

  it("a_subagents_plan_or_question_card_carries_its_agent_id", async () => {
    const s = await room();
    const { card } = await held(s, question(100, { agent_id: "x1", agent_type: "Explore" }));
    expect(card).toMatchObject({ kind: "question", agent: "x1" });
  });

  it("a_pretooluse_hold_of_a_question_or_a_plan_gets_204_at_once_and_makes_no_card", async () => {
    // An old install's hook still posts these; it must never block a session nor card it.
    const s = await room();
    for (const session of ["s1", BG]) {
      for (const tool of ["AskUserQuestion", "ExitPlanMode"]) {
        const t0 = Date.now();
        const res = await hold(s.url, ev("PreToolUse", 100, { tool_name: tool, tool_use_id: "t", tool_input: QUESTIONS }, session)).reply;
        expect(res.status).toBe(204);
        expect(Date.now() - t0).toBeLessThan(1500);
      }
    }
    expect(await cardsWhere(s.url, () => true)).toEqual([]);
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

  for (const [tool, need] of [["AskUserQuestion", "question"], ["ExitPlanMode", "plan"]] as const) {
    it(`a_permissionrequest_of_${tool}_sets_the_need_${need}_from_the_event_alone_and_the_card_keeps_since`, async () => {
      // Breaks if the character reads `permission` first and `since` moves when the card arrives, alerting twice for one ask.
      const s = await room();
      expect(await post(s.url, asksOf(tool, 100, "s1"))).toBe(204);
      const first = await townWhere(s.url, (t) => leadsOf(t).find((l) => l.id === "s1")?.needs === need);
      const since = leadsOf(first).find((l) => l.id === "s1")!.since;
      expect(since).toBe(100);
      await sleep(30);
      // The hold hook runs a moment after the event hook, so its `at` is later.
      const { card } = await held(s, asksOf(tool, 150, "s1"));
      expect(card.kind).toBe(need);
      const after = await townWhere(s.url, (t) => leadsOf(t).find((l) => l.id === "s1")?.needs === need);
      expect(leadsOf(after).find((l) => l.id === "s1")).toMatchObject({ needs: need, since });
    });
  }
});

describe("one open ask keeps one need and one since in every frame", () => {
  const TOOLS = {
    question: { tool_name: "AskUserQuestion", tool_input: QUESTIONS },
    plan: { tool_name: "ExitPlanMode", tool_input: { plan: "1. Do it" } },
    permission: { tool_name: "Bash", tool_input: { command: "rm -rf build" } },
  };
  type Kind = keyof typeof TOOLS;
  /** One session per kind of ask, asker (the lead or its subagent), mark, and whether the call's PreToolUse is stamped before or after its request. */
  const CASES = (Object.keys(TOOLS) as Kind[]).flatMap((kind) =>
    ["lead", "sub"].flatMap((who) => [true, false].flatMap((marked) => [0, 12].map((preAt) => ({ id: `${kind}-${who}-${marked ? "marked" : "carded"}-${preAt}`, kind, who, marked, preAt })))));

  /** The needs and `since` character `id` of lead `lead` had in `seen`, each change once, the frames where it waits for nothing as null. */
  const waits = (seen: Town[], lead: string, id = lead) => {
    const all = seen.flatMap((t) => leadsOf(t)).filter((l) => l.id === lead).flatMap((l) => [l, ...l.subagents]).filter((c) => c.id === id);
    const list = all.map((c) => (c.stage === "needs_you" ? `${c.needs} ${c.since}` : null));
    return list.filter((w, i) => i === 0 || w !== list[i - 1]);
  };

  /** A server polling every `pollMs` that lists `ids` with no status, so only hook events set a stage until `status` gives one. */
  async function sessions(ids: string[], marked: string[] = [], pollMs = 100) {
    const marks = join(realDir(), "marks.json");
    writeFileSync(marks, JSON.stringify({ sessions: Object.fromEntries(marked.map((id) => [id, Date.now()])), off: {} }));
    const fake = fakeClaude().list(ids.map((id) => listed(id, CWD, { status: undefined })));
    const s = await start({ fake, terminalOnlyMarks: marks, pollMs });
    await townWhere(s.url, (t) => leadsOf(t).length === ids.length);
    /** Lists every session with `status` and waits until `polls` more polls, each asked for after that, have read it. */
    const status = async (status: "waiting" | "busy", polls = 2) => {
      let { listedAt } = await townWhere(s.url, () => true);
      listedAt = (await townWhere(s.url, (t) => t.listedAt! > listedAt!)).listedAt;
      fake.list(ids.map((id) => listed(id, CWD, { status })));
      for (let i = 0; i < polls; i++) listedAt = (await townWhere(s.url, (t) => t.listedAt! > listedAt!)).listedAt;
    };
    const silent = () => fake.list(ids.map((id) => listed(id, CWD, { status: undefined })));
    return { ...s, status, silent };
  }

  // E the event hook's PermissionRequest, H the hold hook's (stamped 6 ms later), R the call's PreToolUse.
  it.each(["EHR", "ERH", "HER", "HRE", "REH", "RHE"])("with_its_posts_in_the_order_%s_then_a_waiting_list_and_the_6s_notification_and_the_next_ask_is_new", async (order) => {
    // Breaks if a late PreToolUse says "working", if the list or the Notification renames the need, or if the hold's own time moves `since`.
    const s = await sessions(CASES.map((c) => c.id), CASES.filter((c) => c.marked).map((c) => c.id));
    const now = Date.now();
    for (const c of CASES) {
      await post(s.url, ev("UserPromptSubmit", now - 1000, {}, c.id));
      if (c.who === "sub") await post(s.url, ev("SubagentStart", now - 900, { agent_id: "x1", agent_type: "Explore" }, c.id));
    }
    const seen = frames(s);
    await until(() => seen.length > 0);
    for (const asked of [now, now + 20_000]) {
      for (const step of order) {
        for (const c of CASES) {
          const own = { ...TOOLS[c.kind], ...(c.who === "sub" ? { agent_id: "x1", agent_type: "Explore" } : {}) };
          if (step === "E") await post(s.url, ev("PermissionRequest", asked + 4, own, c.id));
          else if (step === "R") await post(s.url, ev("PreToolUse", asked + c.preAt, { ...own, tool_use_id: `${asked}` }, c.id));
          else hold(s.url, ev("PermissionRequest", asked + 10, own, c.id));
        }
        if (step === "H") await townWhere(s.url, (t) => t.cards.length === CASES.length / 2);
      }
      // A background subagent's lead ends its own turn while the ask is open.
      for (const c of CASES) if (c.who === "sub") await post(s.url, ev("Stop", asked + 500, { background_tasks: [{ id: "x1", type: "subagent", status: "running" }] }, c.id));
      await s.status("waiting");
      for (const c of CASES) await post(s.url, ev("Notification", asked + 6000, { notification_type: "permission_prompt" }, c.id));
      await s.status("waiting");
      s.silent();
      await sleep(250);
      for (const c of CASES) {
        const own = { ...TOOLS[c.kind], ...(c.who === "sub" ? { agent_id: "x1", agent_type: "Explore" } : {}) };
        await post(s.url, ev("PostToolUse", asked + 9000, { ...own, tool_use_id: `${asked}` }, c.id));
      }
      await townWhere(s.url, (t) => t.cards.length === 0);
    }
    for (const c of CASES) {
      const ask = (asked: number) => expect.stringMatching(new RegExp(`^${c.kind} (${asked + 4}|${asked + 10})$`));
      const twice = [null, ask(now), null, ask(now + 20_000), null];
      expect(waits(seen, c.id), c.id).toEqual(c.who === "sub" ? [null] : twice);
      if (c.who === "sub") expect(waits(seen, c.id, "x1"), `${c.id} sub`).toEqual(twice);
    }
  }, 20_000);

  it("a_list_that_sees_the_dialog_before_the_hooks_post_gives_the_ask_no_second_need_and_a_dialog_with_no_hook_shows_at_the_next_poll", async () => {
    // Breaks if the poll's "input needed", some ms before the question's own event, alerts as an ask of its own.
    const s = await sessions(["carded", "marked", "sub", "silent"], ["marked"], 300);
    const now = Date.now();
    const own = { ...TOOLS.question, tool_use_id: "q" };
    const x1 = { agent_id: "x1", agent_type: "Explore" };
    for (const id of ["carded", "marked", "sub", "silent"]) await post(s.url, ev("UserPromptSubmit", now - 1000, {}, id));
    await post(s.url, ev("SubagentStart", now - 900, x1, "sub"));
    const seen = frames(s);
    await until(() => seen.length > 0);
    await s.status("waiting", 1);
    const polled = (await townWhere(s.url, () => true)).listedAt!;
    for (const [id, extra] of [["carded", {}], ["marked", {}], ["sub", x1]] as const) {
      await post(s.url, ev("PermissionRequest", now, { ...TOOLS.question, ...extra }, id));
      await post(s.url, ev("PreToolUse", now + 1, { ...own, ...extra }, id));
      hold(s.url, ev("PermissionRequest", now + 6, { ...TOOLS.question, ...extra }, id));
    }
    const shown = await townWhere(s.url, (t) => leadsOf(t).find((l) => l.id === "silent")!.needs === "input needed");
    await townWhere(s.url, (t) => t.listedAt! > shown.listedAt!);
    for (const id of ["carded", "marked"]) expect(waits(seen, id), id).toEqual([null, `question ${now}`]);
    expect(waits(seen, "sub")).toEqual([null]);
    expect(waits(seen, "sub", "x1")).toEqual([null, `question ${now}`]);
    // One need, since the poll that first saw it.
    const since = leadsOf(shown).find((l) => l.id === "silent")!.since!;
    expect(Math.abs(since - polled)).toBeLessThan(50);
    expect(waits(seen, "silent")).toEqual([null, `input needed ${since}`]);
  });

  it("a_subagents_ask_shows_on_its_lead_only_until_a_hook_names_the_subagent_and_keeps_its_since", async () => {
    const s = await sessions(["carded", "marked"], ["marked"]);
    const now = Date.now();
    const own = { ...TOOLS.permission, agent_id: "x1", agent_type: "Explore" };
    const seen = frames(s);
    await until(() => seen.length > 0);
    for (const id of ["carded", "marked"]) {
      await post(s.url, ev("PermissionRequest", now, own, id));
      hold(s.url, ev("PermissionRequest", now + 6, own, id));
      await until(() => waits(seen, id).length === 2);
      await post(s.url, ev("PreToolUse", now + 1, { ...own, tool_use_id: "p" }, id));
      await until(() => waits(seen, id).length === 3);
      expect(waits(seen, id), id).toEqual([null, `permission ${now}`, null]);
      expect(waits(seen, id, "x1"), `${id} sub`).toEqual([`permission ${now}`]);
    }
  });

  it("a_subagents_permission_allowed_on_its_card_ends_its_need_in_the_frame_the_card_goes_and_its_lead_never_had_one", async () => {
    // Breaks if the need waits for the command to end, which can take minutes.
    const s = await sessions(["a"]);
    const now = Date.now();
    const own = { ...TOOLS.permission, agent_id: "x1", agent_type: "Explore" };
    await post(s.url, ev("UserPromptSubmit", now - 1000, {}, "a"));
    await post(s.url, ev("SubagentStart", now - 900, { agent_id: "x1", agent_type: "Explore" }, "a"));
    const seen = frames(s);
    await until(() => seen.length > 0);
    await post(s.url, ev("PreToolUse", now, { ...own, tool_use_id: "p" }, "a"));
    const { card } = await held(s, ev("PermissionRequest", now + 8, own, "a"));
    await post(s.url, ev("PermissionRequest", now + 5, own, "a"));
    await post(s.url, ev("Stop", now + 500, { background_tasks: [{ id: "x1", type: "subagent", status: "running" }] }, "a"));
    const headers = { "content-type": "application/json", origin: s.url, "x-funtown-token": await tokenOf(s.url) };
    expect((await fetch(`${s.url}/answer`, { method: "POST", headers, body: JSON.stringify({ card: card.id, decision: "allow" }) })).status).toBe(204);
    await townWhere(s.url, (t) => t.cards.length === 0);
    await s.status("busy");
    expect(waits(seen, "a")).toEqual([null]);
    expect(waits(seen, "a", "x1")).toEqual([null, `permission ${now + 8}`, null]);
    for (const t of seen) expect(leadsOf(t)[0].subagents[0].stage === "needs_you").toBe(t.cards.length === 1);
  });

  it("a_siblings_calls_within_2s_leave_the_ask_and_another_calls_pretooluse_after_2s_or_a_busy_list_ends_it", async () => {
    // Breaks if a marked ask, which has no card, follows other rules than a card for when its session moved on.
    const s = await sessions(["a", "b"], ["a", "b"]);
    const now = Date.now();
    const read = { tool_name: "Read", tool_input: { file_path: "/a" }, tool_use_id: "read" };
    const need = async (id: string) => leadsOf(await townWhere(s.url, () => true)).find((l) => l.id === id)!.needs;
    for (const id of ["a", "b"]) {
      await post(s.url, ev("PermissionRequest", now, TOOLS.question, id));
      await post(s.url, ev("PreToolUse", now + 2000, read, id));
      await post(s.url, ev("PostToolUse", now + 2500, read, id));
      expect(await need(id)).toBe("question");
    }
    await post(s.url, ev("PreToolUse", now + 2600, { ...read, tool_use_id: "next" }, "a"));
    expect(await need("a")).toBeUndefined();
    await s.status("busy");
    expect(await need("b")).toBeUndefined();
    // With no ask open the Notification is all there is to go by.
    await post(s.url, ev("Notification", now + 3000, { notification_type: "permission_prompt" }, "a"));
    expect(await need("a")).toBe("permission");
  });

  it("the_same_command_asked_again_after_an_answer_in_funtown_has_a_new_since", async () => {
    // Breaks if a denied command the model tries again is taken for the ask that was answered, so it never alerts.
    const s = await room();
    const now = Date.now();
    await post(s.url, permission(now));
    const first = await held(s, permission(now + 6));
    expect((await answer(s, { card: first.card.id, decision: "deny" })).status).toBe(204);
    await post(s.url, permission(now + 1500));
    await held(s, permission(now + 1506));
    expect(leadsOf(await townWhere(s.url, () => true)).find((l) => l.id === "s1")).toMatchObject({ needs: "permission", since: now + 1500 });
  });

  it("an_ask_whose_card_is_left_to_the_terminal_or_whose_hook_ended_keeps_its_need_and_since_past_the_notification", async () => {
    const s = await sessions(["a", "b"]);
    const now = Date.now();
    const seen = frames(s);
    await until(() => seen.length > 0);
    const token = await tokenOf(s.url);
    const cards = [];
    for (const id of ["a", "b"]) {
      await post(s.url, ev("PermissionRequest", now, TOOLS.question, id));
      cards.push(await held(s, ev("PermissionRequest", now + 6, TOOLS.question, id)));
    }
    const mark = await fetch(`${s.url}/sessions/terminal-only`, { method: "POST", headers: { "content-type": "application/json", origin: s.url, "x-funtown-token": token }, body: JSON.stringify({ session: "a", on: true }) });
    expect(mark.status).toBe(204);
    cards[1].abort();
    await townWhere(s.url, (t) => t.cards.length === 0);
    for (const id of ["a", "b"]) await post(s.url, ev("Notification", now + 6000, { notification_type: "permission_prompt" }, id));
    await sleep(150);
    for (const id of ["a", "b"]) expect(waits(seen, id), id).toEqual([null, `question ${now}`]);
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

  it("a_card_stays_past_unlistedMs_when_the_last_page_leaves", async () => {
    // Breaks if a card is dropped for having no page open: nothing Funtown holds blocks the session, and the card must be there hours later.
    const s = await start({ pollMs: 100, unlistedMs: 300 });
    s.fake.list([listedBg(BG, CWD)]);
    const page = new AbortController();
    onTestFinished(() => page.abort());
    fetch(`${s.url}/stream`, { signal: page.signal }).then((r) => r.body!.pipeTo(new WritableStream())).catch(() => {});
    await sleep(250);
    const { card, reply } = await held(s, question(100));
    page.abort();
    await sleep(900);
    expect(await Promise.race([reply.then(() => "replied"), sleep(0).then(() => "waiting")])).toBe("waiting");
    expect((await cardsWhere(s.url, () => true)).map((c) => c.id)).toEqual([card.id]);
  });

  it("a_card_made_with_no_page_ever_connected_is_kept_past_unlistedMs_and_then_answerable", async () => {
    const s = await start({ pollMs: 100, unlistedMs: 300 });
    s.fake.list([listedBg(BG, CWD)]);
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    await sleep(500);
    const h = hold(s.url, question(100));
    await sleep(900);
    expect(await Promise.race([h.reply.then(() => "replied"), sleep(0).then(() => "waiting")])).toBe("waiting");
    const [card] = await cardsWhere(s.url, (c) => c.length === 1);
    const token = await tokenOf(s.url);
    const answers = { "Which db?": "Postgres", "Which extras?": "A" };
    const res = await fetch(`${s.url}/answer`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: s.url, "x-funtown-token": token },
      body: JSON.stringify({ card: card.id, decision: "allow", answers }),
    });
    expect(res.status).toBe(204);
    expect((await h.reply).status).toBe(200);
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

describe("a card's life with the session list and a second copy of its hold", () => {
  /** A server polling every 100 ms with s1 and BG listed and a page open; `fake` steers the list. */
  async function polling() {
    const s = await room({ pollMs: 100 });
    const both = () => s.fake.list([listed("s1", CWD), listedBg(BG, CWD, { status: "busy" })]);
    const onlyBg = () => s.fake.list([listedBg(BG, CWD, { status: "busy" })]);
    return { ...s, both, onlyBg };
  }

  it("a_listed_session_leaving_the_list_closes_its_cards_with_204_and_leaves_the_others", async () => {
    const s = await polling();
    const mine = await held(s, permission(100));
    const other = await held(s, question(110));
    s.onlyBg();
    expect((await mine.reply).status).toBe(204);
    expect((await cardsWhere(s.url, () => true)).map((c) => c.id)).toEqual([other.card.id]);
  });

  it("a_session_leaving_the_list_forgets_its_open_pretooluse_calls_so_a_card_after_it_is_listed_again_is_not_paired_with_the_old_id", async () => {
    // Carries ticket 01's rule: an old id paired by mistake would make a sibling's late PostToolUse close the new card.
    const s = await polling();
    const npm = { command: "npm test" };
    await post(s.url, call("PreToolUse", 50, "old", "Bash", npm, "s1"));
    s.onlyBg();
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    s.both();
    await townWhere(s.url, (t) => leadsOf(t).length === 2);
    const { card, reply } = await held(s, permission(100, "npm test"));
    await post(s.url, call("PreToolUse", 110, "new", "Bash", npm, "s1"));
    // Paired with "new", the old call's PostToolUse is a sibling's and leaves the card up.
    await post(s.url, call("PostToolUse", 200, "old", "Bash", npm, "s1"));
    await sleep(150);
    expect(await openIds(s)).toEqual([card.id]);
    await post(s.url, call("PostToolUse", 300, "new", "Bash", npm, "s1"));
    await closed(s, reply);
  });

  it("a_session_leaving_the_list_forgets_its_mode_so_its_plan_card_after_relisting_has_no_restores_until_a_new_mode_event", async () => {
    // Breaks if the mode memory grows with every session ever seen, or a relisted session restores a mode from before.
    const s = await polling();
    await post(s.url, ev("PreToolUse", 50, { tool_name: "Read", permission_mode: "auto" }, "s1"));
    s.onlyBg();
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    s.both();
    await townWhere(s.url, (t) => leadsOf(t).length === 2);
    const first = await held(s, asksOf("ExitPlanMode", 100, "s1"));
    expect(first.card.restores).toBeUndefined();
    await post(s.url, ev("PreToolUse", 110, { tool_name: "Read", permission_mode: "acceptEdits" }, "s1"));
    await post(s.url, ev("Stop", 120, {}, "s1"));
    await closed(s, first.reply);
    const second = await held(s, asksOf("ExitPlanMode", 200, "s1"));
    expect(second.card.restores).toBe("acceptEdits");
  });

  it("a_second_hold_of_the_same_ask_takes_the_card_over_with_the_same_id_and_at_and_the_older_one_ends_204_unlogged", async () => {
    // A re-post after a lost connection, or a second copy of the hook: one card, answered through the newer request.
    const log = join(mkdtempSync(join(tmpdir(), "funtown-holds-")), "answers.jsonl");
    const s = await room({ answerLog: log });
    const first = await held(s, question(100));
    const second = hold(s.url, question(100));
    expect((await first.reply).status).toBe(204);
    const [card] = await cardsWhere(s.url, (c) => c.length === 1);
    expect(card).toMatchObject({ id: first.card.id, at: 100 });
    expect(existsSync(log)).toBe(false);

    const answers = { "Which db?": "SQLite", "Which extras?": "B" };
    expect((await answer(s, { card: card.id, decision: "allow", answers })).status).toBe(204);
    const res = await second.reply;
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow", updatedInput: { ...QUESTIONS, answers } } },
    });
    expect(readFileSync(log, "utf8").trim().split("\n")).toHaveLength(1);
  });

  it("the_servers_close_destroys_every_open_holds_socket_with_no_reply_and_writes_no_answers_line_for_it", async () => {
    // Breaks if a restart answers 204 (the hook exits and the ask is lost) or logs a card that is only paused.
    const log = join(mkdtempSync(join(tmpdir(), "funtown-holds-")), "answers.jsonl");
    const s = await room({ answerLog: log });
    const a = await held(s, question(100));
    const b = await held(s, permission(110));
    await s.close();
    await expect(a.reply).rejects.toThrow();
    await expect(b.reply).rejects.toThrow();
    expect(existsSync(log)).toBe(false);
  });

  it("a_hold_of_another_input_or_agent_is_its_own_card", async () => {
    const s = await room();
    await held(s, permission(100, "ls"));
    await held(s, permission(110, "pwd"));
    await held(s, permission(120, "ls", { agent_id: "x1", agent_type: "Explore" }));
    expect(await cardsWhere(s.url, (c) => c.length === 3)).toHaveLength(3);
  });

  it("a_re_post_after_the_hooks_connection_was_lost_gets_the_cards_first_id_and_at", async () => {
    // Breaks if a pane showing the card loses it when the hook posts again: the spec keeps the id.
    const s = await room();
    const first = await held(s, question(100));
    first.abort();
    await cardsWhere(s.url, (c) => c.length === 0);
    const again = await held(s, question(100));
    expect(again.card).toMatchObject({ id: first.card.id, at: 100 });
  });

  it("a_closing_older_request_of_a_taken_over_card_does_not_drop_it", async () => {
    // The older request's socket closes after it was ended; that must not close the card the newer request holds.
    const s = await room();
    const first = await held(s, permission(100));
    const second = hold(s.url, permission(100));
    expect((await first.reply).status).toBe(204);
    first.abort();
    await sleep(150);
    expect(await openIds(s)).toEqual([first.card.id]);
    expect((await answer(s, { card: first.card.id, decision: "allow" })).status).toBe(204);
    expect((await second.reply).status).toBe(200);
  });
});

describe("the Town's closed list: the shown cards that closed in the last 60 s", () => {
  const closedOf = async (s: S, ok: (n: number) => boolean = (n) => n > 0) => (await townWhere(s.url, (t) => ok(t.closed?.length ?? 0))).closed;
  const ranWith = (answers: unknown, at = 300) =>
    call("PostToolUse", at, "own", "AskUserQuestion", { ...QUESTIONS, answers });
  /** A question card from BG, paired with its PreToolUse `own`, so a PostToolUse of `own` closes it. */
  async function pairedQuestion(s: S) {
    await post(s.url, call("PreToolUse", 90, "own", "AskUserQuestion", QUESTIONS));
    return held(s, question(100));
  }

  it("an_answer_sent_from_funtown_is_funtown_with_no_answers_and_the_card_leaves_cards_in_the_frame_that_adds_the_entry", async () => {
    // Breaks if the entry comes in a later frame than the card's leaving (the page would see a card vanish with no word).
    const s = await room();
    const seen = frames(s);
    const { card } = await held(s, question(100));
    await answer(s, { card: card.id, decision: "allow", answers: { "Which db?": "Postgres", "Which extras?": "A" } });
    const [entry] = (await closedOf(s))!;
    expect(entry).toEqual({ card: card.id, by: "funtown", at: expect.any(Number) });
    await sleep(50);
    const inCards = (t: Town) => t.cards.some((c) => c.id === card.id);
    const inClosed = (t: Town) => (t.closed ?? []).some((e) => e.card === card.id);
    // From the frame that shows the card on, every frame has it in exactly one of the two.
    expect(seen.slice(seen.findIndex(inCards)).filter((t) => inCards(t) === inClosed(t))).toEqual([]);
    expect(seen.some(inClosed)).toBe(true);
  });

  it("a_question_closed_by_its_own_posttooluse_has_the_string_answers_for_its_questions_from_a_paired_and_an_unpaired_card", async () => {
    // Breaks if the answers the terminal gave never reach the entry, or one for a question the card did not ask does.
    const paired = await room();
    const p = await pairedQuestion(paired);
    await post(paired.url, ranWith({ "Which db?": "Postgres", "Which extras?": "A, B", "Not asked": "x" }));
    expect(await closedOf(paired)).toEqual([{ card: p.card.id, by: "elsewhere", answers: { "Which db?": "Postgres", "Which extras?": "A, B" }, at: expect.any(Number) }]);

    const unpaired = await room();
    const u = await held(unpaired, question(100));
    await post(unpaired.url, call("PostToolUse", 300, "x", "AskUserQuestion", { ...QUESTIONS, answers: { "Which db?": "SQLite" } }));
    expect(await closedOf(unpaired)).toEqual([{ card: u.card.id, by: "elsewhere", answers: { "Which db?": "SQLite" }, at: expect.any(Number) }]);
  });

  it("answers_of_an_odd_shape_are_left_out_and_with_none_left_the_field_is_absent", async () => {
    const SHAPES: [string, unknown, Json | undefined][] = [
      ["a_string", "Postgres", undefined],
      ["an_array", ["Postgres"], undefined],
      ["null", null, undefined],
      ["non_string_values", { "Which db?": 5, "Which extras?": ["A"] }, undefined],
      ["unknown_keys", { "Something else": "x" }, undefined],
      ["one_good_value", { "Which db?": 5, "Which extras?": "B" }, { "Which extras?": "B" }],
    ];
    for (const [name, answers, kept] of SHAPES) {
      const s = await room();
      const { card } = await pairedQuestion(s);
      await post(s.url, ranWith(answers));
      const [entry] = (await closedOf(s))!;
      expect(entry, name).toEqual({ card: card.id, by: "elsewhere", ...(kept ? { answers: kept } : {}), at: expect.any(Number) });
    }
  });

  it("a_plan_a_permission_and_a_moved_on_question_give_no_answers", async () => {
    const s = await room();
    const plan = await held(s, asksOf("ExitPlanMode", 100));
    await post(s.url, call("PostToolUse", 200, "p", "ExitPlanMode", { plan: "1. Do it", answers: { "Which db?": "x" } }));
    const perm = await held(s, permission(300));
    await post(s.url, call("PostToolUse", 400, "b", "Bash", { command: "rm -rf build" }, "s1"));
    const q = await held(s, question(500));
    await post(s.url, ev("Stop", 600, {}, BG));
    const closedNow = (await closedOf(s, (n) => n === 3))!;
    expect(closedNow.map((e) => [e.card, e.by, e.answers])).toEqual([
      [plan.card.id, "elsewhere", undefined],
      [perm.card.id, "terminal", undefined],
      [q.card.id, "elsewhere", undefined],
    ]);
    expect(closedNow.every((e) => !("answers" in e))).toBe(true);
  });

  it("an_ask_whose_hook_started_before_the_server_heard_of_the_close_is_newer_than_the_closed_entry", async () => {
    // Breaks if the entry carries the moment the server handled the closing event: the page then takes the next ask for an older one.
    const s = await room();
    const now = Date.now();
    const first = await held(s, question(now - 1000));
    await post(s.url, ranWith({ "Which db?": "Postgres" }, now - 500));
    const [entry] = (await closedOf(s))!;
    const next = await held(s, question(now - 100));
    expect(entry).toMatchObject({ card: first.card.id, at: now - 500 });
    expect(next.card.at).toBeGreaterThan(entry.at);
  });

  it("a_session_that_leaves_the_list_closes_its_card_as_elsewhere", async () => {
    const s = await room({ pollMs: 100 });
    const { card } = await held(s, question(100));
    s.fake.list([listed("s1", CWD)]);
    expect(await closedOf(s)).toEqual([{ card: card.id, by: "elsewhere", at: expect.any(Number) }]);
  });

  it("an_esc_is_dropped_at_once_and_stays_dropped_when_the_next_prompt_makes_the_log_line_terminal", async () => {
    // Breaks if closed waits for the log's verdict, or follows it to `terminal` once the user types after the Esc.
    const answerLog = join(mkdtempSync(join(tmpdir(), "funtown-closed-")), "answers.jsonl");
    const s = await room({ answerLog });
    const now = Date.now();
    const { card, abort } = await held(s, question(now));
    abort();
    expect(await closedOf(s)).toEqual([{ card: card.id, by: "dropped", at: expect.any(Number) }]);
    await post(s.url, ev("UserPromptSubmit", Date.now(), { prompt: "Use SQLite" }, BG));
    await until(() => existsSync(answerLog) && readFileSync(answerLog, "utf8").includes("esc then prompt"));
    expect(await closedOf(s)).toEqual([{ card: card.id, by: "dropped", at: expect.any(Number) }]);
  });

  it("a_re_post_after_a_lost_connection_removes_the_entry_in_the_frame_that_brings_the_card_back", async () => {
    const s = await room();
    const first = await held(s, question(100));
    first.abort();
    await closedOf(s);
    const seen = frames(s);
    const again = await held(s, question(100));
    expect(again.card.id).toBe(first.card.id);
    await sleep(50);
    expect(seen.filter((t) => t.cards.length === 1 && t.closed)).toEqual([]);
    expect((await townWhere(s.url, () => true)).closed).toBeUndefined();
  });

  it("an_entry_ends_after_closedMs_with_a_frame_of_its_own_and_the_field_is_absent_when_empty", async () => {
    // closedMs stands for the 60 s of the spec.
    const s = await room({ closedMs: 300 });
    const seen = frames(s);
    const { card } = await held(s, question(100));
    await post(s.url, ev("Stop", 200, {}, BG));
    expect(await closedOf(s)).toEqual([expect.objectContaining({ card: card.id })]);
    await until(() => seen.some((t) => t.closed) && seen[seen.length - 1].closed === undefined, 2000);
    expect("closed" in seen[seen.length - 1]).toBe(false);
  });

  it("entries_are_oldest_first_and_an_entry_older_than_closedMs_leaves_a_newer_one", async () => {
    const s = await room({ closedMs: 500 });
    const a = await held(s, question(100));
    await post(s.url, ev("Stop", 150, {}, BG));
    await closedOf(s);
    await sleep(300);
    const b = await held(s, permission(200));
    await post(s.url, ev("Stop", 250, {}, "s1"));
    expect((await closedOf(s, (n) => n === 2))!.map((e) => e.card)).toEqual([a.card.id, b.card.id]);
    expect((await closedOf(s, (n) => n === 1))!.map((e) => e.card)).toEqual([b.card.id]);
  });

  it("a_hold_that_never_became_a_card_and_a_server_restart_leave_no_entry", async () => {
    const dir = realDir();
    const paths = { answerLog: join(dir, "answers.jsonl"), journal: join(dir, "journal.jsonl") };
    const s = await room({ unlistedMs: 150, ...paths });
    const ghost = hold(s.url, ev("PermissionRequest", 100, { tool_name: "Bash", tool_input: { command: "ls" } }, "ghost"));
    expect((await ghost.reply).status).toBe(204);
    const fresh = hold(s.url, ev("PermissionRequest", 100, { tool_name: "Bash", tool_input: { command: "ls" } }, "ghost2"));
    fresh.abort();
    await sleep(100);
    expect((await townWhere(s.url, () => true)).closed).toBeUndefined();

    // A card closed here is not carried over, and the server's own close adds none.
    await held(s, question(100));
    await post(s.url, ev("Stop", 200, {}, BG));
    await closedOf(s);
    const open = await held(s, permission(300));
    const seen = frames(s);
    await s.close();
    expect(seen.filter((t) => t.closed?.some((e) => e.card === open.card.id))).toEqual([]);
    const after = await start({ fake: s.fake, pollMs: 60_000, ...paths });
    expect((await townWhere(after.url, (t) => leadsOf(t).length === 2)).closed).toBeUndefined();
  });
});
