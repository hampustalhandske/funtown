import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CWD, evAt as ev, fakeClaude, frames, held, hold, leadsOf, listed, post, realDir, sleep, start, tokenOf, townWhere, until } from "./helpers.ts";
import { question } from "./terminal-only-room.ts";
import type { Town } from "../server/types.ts";

describe("one open ask keeps one need and one since in every frame", () => {
  const TOOLS = {
    question,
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
