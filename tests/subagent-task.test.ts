import { describe, expect, it } from "vitest";
import { CWD, ev, evAt, fakeClaude, leadWhere as lead, leadsOf, listed, post, sleep, start, townWhere } from "./helpers.ts";

/** A server whose list shows the busy session s1 and polls every 100 ms. */
async function withLead(opts: { unlistedMs?: number } = {}) {
  const s = await start(opts);
  s.fake.list([listed("s1", CWD, { status: "busy" })]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  return s;
}

/** The lead's Agent call's PostToolUse, which names the subagent it started by `agentId`. */
const launched = (agentId: string, input: Record<string, unknown>, id = `tu-${agentId}`) => ({
  tool_name: "Agent",
  tool_use_id: id,
  tool_input: { subagent_type: "general-purpose", prompt: "Read every file and report back.", ...input },
  tool_response: { status: "async_launched", agentId, description: input.description, prompt: "Read every file and report back." },
});
const startOf = (id: string, type = "general-purpose") => ev("SubagentStart", { agent_id: id, agent_type: type });
const subOf = async (url: string, id: string, ok: (s: Record<string, unknown> | undefined) => boolean = (s) => s?.task !== undefined) =>
  (await lead(url, (l) => ok(l.subagents.find((a) => a.id === id) as Record<string, unknown> | undefined))).subagents.find((a) => a.id === id);

describe("a worker's task", () => {
  it("each_worker_of_one_type_gets_the_task_of_the_call_whose_PostToolUse_names_it_whatever_the_order", async () => {
    const { url } = await withLead();
    await post(url, ev("PreToolUse", { tool_name: "Agent", tool_use_id: "tu-1", tool_input: { subagent_type: "general-purpose", description: "Research usage lag", model: "sonnet", prompt: "p" } }));
    await post(url, ev("PreToolUse", { tool_name: "Agent", tool_use_id: "tu-2", tool_input: { subagent_type: "general-purpose", description: "Fix the coin", model: "haiku", prompt: "p" } }));
    // The second call's agent starts first, as Claude Code does most times.
    await post(url, startOf("a2"));
    await post(url, startOf("a1"));
    await post(url, ev("PostToolUse", launched("a1", { description: "Research usage lag", model: "sonnet" }, "tu-1")));
    await post(url, ev("PostToolUse", launched("a2", { description: "Fix the coin", model: "haiku" }, "tu-2")));
    const l = await lead(url, (x) => x.subagents.length === 2 && x.subagents.every((a) => a.task !== undefined));
    expect(l.subagents.find((a) => a.id === "a1")!.task).toEqual({ description: "Research usage lag", model: "sonnet" });
    expect(l.subagents.find((a) => a.id === "a2")!.task).toEqual({ description: "Fix the coin", model: "haiku" });
  });

  it("a_worker_with_no_PostToolUse_yet_has_no_task", async () => {
    const { url } = await withLead();
    await post(url, ev("PreToolUse", { tool_name: "Agent", tool_use_id: "tu-1", tool_input: { subagent_type: "general-purpose", description: "Research usage lag" } }));
    await post(url, startOf("a1"));
    const sub = await subOf(url, "a1", (s) => s !== undefined);
    await sleep(250);
    expect((await subOf(url, "a1", (s) => s !== undefined))!.task).toBeUndefined();
    expect(sub!.task).toBeUndefined();
  });

  it("a_PostToolUse_before_its_SubagentStart_joins_ahead", async () => {
    const { url } = await withLead();
    await post(url, ev("PostToolUse", launched("a1", { description: "Research usage lag", model: "opus" })));
    await post(url, startOf("a1"));
    expect((await subOf(url, "a1"))!.task).toEqual({ description: "Research usage lag", model: "opus" });
  });

  it("a_PostToolUse_stamped_before_the_leads_last_event_still_joins", async () => {
    const { url } = await withLead();
    await post(url, startOf("a1"));
    const late = evAt("PostToolUse", Date.now() - 50, launched("a1", { description: "Research usage lag" }));
    await post(url, ev("PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } }));
    await post(url, late);
    expect((await subOf(url, "a1"))!.task).toEqual({ description: "Research usage lag" });
  });

  it("a_call_with_no_model_gives_a_task_without_one_and_the_prompt_never_reaches_the_state", async () => {
    const { url } = await withLead();
    await post(url, startOf("a1"));
    await post(url, ev("PostToolUse", launched("a1", { description: "Research usage lag" })));
    const sub = await subOf(url, "a1");
    expect(sub!.task).toEqual({ description: "Research usage lag" });
    expect(JSON.stringify(await townWhere(url, () => true))).not.toContain("Read every file");
  });

  it("a_long_description_is_cut_at_80_characters_with_an_ellipsis", async () => {
    const { url } = await withLead();
    const long = "x".repeat(79) + "yz";
    await post(url, startOf("a1"));
    await post(url, ev("PostToolUse", launched("a1", { description: long })));
    const task = (await subOf(url, "a1"))!.task as { description: string };
    expect(task.description).toBe(`${"x".repeat(79)}…`);
    expect(task.description.length).toBe(80);
  });

  it("a_description_is_one_line_with_each_run_of_spaces_control_or_format_characters_one_space", async () => {
    const { url } = await withLead();
    await post(url, startOf("a1"));
    await post(url, ev("PostToolUse", launched("a1", { description: " tidy\nthe\u0007 docs\t\u202eup\r\n " })));
    expect((await subOf(url, "a1"))!.task).toEqual({ description: "tidy the docs up" });
  });

  it("a_long_description_is_cut_between_characters_never_inside_one", async () => {
    const { url } = await withLead();
    await post(url, startOf("a1"));
    await post(url, ev("PostToolUse", launched("a1", { description: "\u{1F600}".repeat(81) })));
    expect(((await subOf(url, "a1"))!.task as { description: string }).description).toBe(`${"\u{1F600}".repeat(79)}…`);
  });

  it("a_model_is_kept_only_as_one_short_word", async () => {
    const { url } = await withLead();
    const models = { a1: "claude-sonnet-4.5", a2: "m".repeat(41), a3: "sonnet\nhaiku" };
    for (const [id, model] of Object.entries(models)) {
      await post(url, startOf(id));
      await post(url, ev("PostToolUse", launched(id, { description: `Task ${id}`, model })));
    }
    const l = await lead(url, (x) => x.subagents.filter((a) => a.task).length === 3);
    expect(Object.fromEntries(l.subagents.map((a) => [a.id, a.task]))).toEqual({
      a1: { description: "Task a1", model: "claude-sonnet-4.5" },
      a2: { description: "Task a2" },
      a3: { description: "Task a3" },
    });
  });

  it("a_ghost_agent_takes_no_call", async () => {
    const { url } = await withLead();
    await post(url, ev("PostToolUse", launched("g1", { description: "Research usage lag" })));
    await post(url, startOf("g1", ""));
    await post(url, startOf("a1"));
    const l = await lead(url, (x) => x.subagents.length > 0);
    await sleep(150);
    expect(l.subagents.map((a) => a.id)).toEqual(["a1"]);
    expect(l.subagents[0]!.task).toBeUndefined();
  });

  it("a_task_older_than_unlistedMs_is_not_joined_even_when_no_poll_ran_since", async () => {
    const fake = fakeClaude().list([listed("s1", CWD, { status: "busy" })]);
    const { url } = await start({ fake, pollMs: 60_000, unlistedMs: 150 });
    await townWhere(url, (t) => leadsOf(t).length === 1);
    await post(url, ev("PostToolUse", launched("a1", { description: "Research usage lag" })));
    await sleep(300);
    await post(url, startOf("a1"));
    expect((await subOf(url, "a1", (s) => s !== undefined))!.task).toBeUndefined();
  });
});
