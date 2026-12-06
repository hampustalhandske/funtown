import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CWD, ev, fakeClaude, jsonLines, leadsOf, leadWhere, listed, post, realDir, sleep, start, tokenOf, townWhere, until, type Json } from "./helpers.ts";
import type { JournalEntry, Letter } from "../server/types.ts";

/** A ghost agent: one of Claude Code's own helpers, an agent id with an empty agent type. */
const ghost = { agent_id: "g1", agent_type: "" };
const typed = { agent_id: "x1", agent_type: "Explore" };

/** A server listing "s1" with a journal, plus `send` (each post must answer 204) and `letters` (GET /letters). */
async function withLead() {
  const journal = join(realDir(), "journal.jsonl");
  const s = await start({ journal, fake: fakeClaude().list([listed("s1", CWD)]) });
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  const token = await tokenOf(s.url);
  const send = async (...events: Json[]) => {
    for (const e of events) expect(await post(s.url, e)).toBe(204);
  };
  const letters = async (): Promise<Letter[]> =>
    (await (await fetch(`${s.url}/letters?lead=s1`, { headers: { "x-funtown-token": token } })).json()) as Letter[];
  return { ...s, send, letters, journal };
}

describe("ghost agents are ignored", () => {
  it("a_ghost_stopping_after_the_leads_stop_leaves_the_stops_text_as_the_leads_newest_letter", async () => {
    const s = await withLead();
    const stop = ev("Stop", { last_assistant_message: "The real reply." });
    await s.send(stop, ev("SubagentStart", ghost), ev("SubagentStop", { ...ghost, last_assistant_message: "commit this" }));
    expect((await s.letters()).map((l) => l.text)).toEqual(["The real reply."]);
    const lead = await leadWhere(s.url, (l) => l?.letter !== undefined);
    expect(lead.letter).toBe(stop.funtown.at);
  });

  it("a_ghosts_start_tool_and_stop_events_make_no_subagent_and_leave_the_lead_turn_ended", async () => {
    const s = await withLead();
    await s.send(ev("Stop"));
    const before = await leadWhere(s.url, (l) => l?.needs === "turn ended");
    await s.send(
      ev("SubagentStart", ghost),
      ev("PreToolUse", { ...ghost, tool_name: "Bash", tool_input: { command: "ls" } }),
      ev("PostToolUse", { ...ghost, tool_name: "Bash", tool_input: { command: "ls" } }),
      ev("SubagentStop", ghost),
      ev("Stop", { last_assistant_message: "marker" }),
    );
    const after = await leadWhere(s.url, (l) => l?.letter !== undefined);
    expect(after.subagents).toEqual([]);
    expect(after).toMatchObject({ stage: before.stage, activity: before.activity, needs: "turn ended" });
  });

  it("a_ghost_event_writes_no_journal_line_for_a_letter_or_a_stuck_character", async () => {
    const s = await withLead();
    await s.send(
      ev("SubagentStart", ghost),
      ev("SubagentStop", { ...ghost, last_assistant_message: "ghost text" }),
      ev("StopFailure", { ...ghost, error: "rate_limit" }),
      ev("Stop", { last_assistant_message: "marker" }),
    );
    await until(() => jsonLines<JournalEntry>(s.journal).length >= 1);
    await sleep(100);
    expect(jsonLines<JournalEntry>(s.journal).map((e) => (e.kind === "letter" ? e.letter.text : e.kind))).toEqual(["marker"]);
  });

  it("a_ghost_event_for_a_session_not_listed_yet_leaves_no_hook_data_for_when_it_is_listed", async () => {
    const { url, fake } = await start();
    await post(url, ev("SubagentStop", ghost, "s9"));
    fake.list([listed("s9", CWD)]);
    const lead = leadsOf(await townWhere(url, (t) => leadsOf(t).length === 1))[0];
    expect(lead.tty).toBeNull();
  });

  it("a_ghost_event_is_answered_204_like_any_other", async () => {
    const s = await withLead();
    expect(await post(s.url, ev("SubagentStop", ghost))).toBe(204);
  });

  it("an_agent_with_no_agent_type_field_is_still_agent_1_and_a_typed_agent_is_unchanged", async () => {
    const s = await withLead();
    await s.send(
      ev("SubagentStart", { agent_id: "n1" }),
      ev("SubagentStart", typed),
      ev("SubagentStop", { ...typed, last_assistant_message: "found it" }),
    );
    const lead = await leadWhere(s.url, (l) => l?.subagents.length === 2);
    expect(lead.subagents.map((a) => a.name)).toEqual(["agent-1", "Explore-1"]);
    expect((await s.letters()).map((l) => l.text)).toEqual(["found it"]);
  });
});
