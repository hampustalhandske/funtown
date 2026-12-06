import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CWD, errorLines, ev, evAt, jsonLines, post, projectsPath, realDir, start } from "./helpers.ts";

/** A server whose recorder path is `file` in a fresh temp folder, which exists (the switch on) unless `on` is false. */
async function recording(on = true, extra: Parameters<typeof start>[0] = {}) {
  const dir = realDir();
  const file = join(dir, "recorder.jsonl");
  const log = join(dir, "errors.log");
  if (on) writeFileSync(file, "");
  const s = await start({ recorder: file, errorLog: log, ...extra });
  return { ...s, file, log, dir, lines: () => jsonLines<Record<string, unknown>>(file) };
}

describe("the recorder", () => {
  it("with_no_file_posting_events_writes_nothing_and_makes_no_file", async () => {
    const r = await recording(false);
    expect(await post(r.url, ev("SessionStart"))).toBe(204);
    expect(existsSync(r.file)).toBe(false);
    expect(errorLines(r.log)).toEqual([]);
  });

  it("with_the_file_each_event_is_one_line_of_names_and_numbers_only", async () => {
    const r = await recording();
    const before = Date.now();
    await post(r.url, ev("SessionStart", { permission_mode: "plan" }));
    await post(r.url, ev("PreToolUse", { tool_name: "Bash", agent_id: "a1", agent_type: "Explore" }));
    const [first, second] = r.lines();
    expect(Object.keys(first).sort()).toEqual(["at", "event", "permission_mode", "session"]);
    expect(first).toMatchObject({ session: 1, event: "SessionStart", permission_mode: "plan" });
    expect(first.at).toBeGreaterThanOrEqual(before);
    expect(second).toMatchObject({ session: 1, agent: 1, event: "PreToolUse", tool: "Bash", agent_type: "Explore" });
    expect(Object.keys(second).sort()).toEqual(["agent", "agent_type", "at", "event", "session", "tool"]);
    expect(r.lines()).toHaveLength(2);
  });

  it("text_in_the_payload_never_reaches_the_file", async () => {
    const r = await recording();
    const secrets = ["rm -rf /secret/dir", "/Users/someone/private.txt", "tell me the password", "last words of the lead", "agent-secret-id", "session-secret-id"];
    await post(r.url, {
      ...ev("PreToolUse", {
        tool_name: "Bash",
        tool_input: { command: secrets[0], file_path: secrets[1] },
        prompt: secrets[2],
        last_assistant_message: secrets[3],
        agent_id: secrets[4],
        agent_type: "Explore",
        transcript_path: "/Users/someone/t.jsonl",
      }),
      session_id: secrets[5],
    });
    const text = JSON.stringify(r.lines());
    expect(r.lines()).toHaveLength(1);
    for (const secret of [...secrets, CWD, "transcript"]) expect(text).not.toContain(secret);
  });

  it.each([
    ["a space", "two words"],
    ["65 characters", "x".repeat(65)],
  ])("a_name_with_%s_is_written_as_a_question_mark", async (_name, value) => {
    const r = await recording();
    await post(r.url, ev(value, { tool_name: value, agent_type: value, permission_mode: value, agent_id: "a1" }));
    expect(r.lines()).toEqual([expect.objectContaining({ event: "?", tool: "?", agent_type: "?", permission_mode: "?" })]);
  });

  it("a_name_of_64_characters_and_the_punctuation_of_a_name_is_kept", async () => {
    const r = await recording();
    const name = `${"x".repeat(60)}_.:-`;
    await post(r.url, ev("PreToolUse", { tool_name: name, agent_type: "mcp__a:b.c-d" }));
    expect(r.lines()).toEqual([expect.objectContaining({ tool: name, agent_type: "mcp__a:b.c-d" })]);
  });

  it("an_empty_agent_type_is_written_empty_and_an_absent_one_or_mode_leaves_the_key_out", async () => {
    const r = await recording();
    await post(r.url, ev("SubagentStop", { agent_id: "g1", agent_type: "" }));
    await post(r.url, ev("SubagentStop", { agent_id: "g2" }));
    await post(r.url, ev("Stop", { permission_mode: "" }));
    const [ghost, untyped, plain] = r.lines();
    expect(ghost).toMatchObject({ agent_type: "" });
    expect(untyped).not.toHaveProperty("agent_type");
    expect(untyped).not.toHaveProperty("permission_mode");
    expect(plain).toMatchObject({ permission_mode: "" });
    expect(plain).not.toHaveProperty("agent");
  });

  it("a_value_that_is_not_a_string_is_written_as_a_question_mark", async () => {
    const r = await recording();
    await post(r.url, ev("PreToolUse", { tool_name: { a: 1 }, agent_type: 5, permission_mode: null }));
    expect(r.lines()).toEqual([expect.objectContaining({ event: "PreToolUse", tool: "?", agent_type: "?", permission_mode: "?" })]);
  });

  it("ghost_events_and_stale_events_are_recorded_before_the_reducer_judges_them", async () => {
    const r = await recording();
    await post(r.url, ev("SubagentStart", { agent_id: "g1", agent_type: "" }));
    await post(r.url, evAt("Stop", 1));
    expect(r.lines().map((l) => l.event)).toEqual(["SubagentStart", "Stop"]);
  });

  it("a_malformed_cwd_is_answered_204_and_the_server_keeps_serving", async () => {
    const r = await recording();
    expect(await post(r.url, { ...ev("SessionStart"), cwd: { toString: 1 } })).toBe(204);
    expect(await post(r.url, ev("Stop"))).toBe(204);
    expect(r.lines().map((l) => l.event)).toEqual(["Stop"]);
  });

  it("status_line_posts_are_not_recorded", async () => {
    const r = await recording();
    await post(r.url, { hook_event_name: "StatusLine", session_id: "s1", cwd: CWD, rate_limits: {}, requests: 1, funtown: { at: Date.now() } });
    expect(r.lines()).toEqual([]);
  });

  it("a_session_outside_every_added_project_is_not_recorded_and_one_inside_is", async () => {
    const project = realDir();
    const projects = projectsPath();
    writeFileSync(projects, JSON.stringify([project]));
    const r = await recording(true, { projects });
    await post(r.url, ev("SessionStart", { cwd: "/elsewhere/other" }, "out"));
    await post(r.url, ev("SessionStart", { cwd: `${project}-other` }, "near"));
    await post(r.url, ev("SessionStart", { cwd: join(project, ".claude/worktrees/w") }, "in"));
    expect(r.lines()).toEqual([expect.objectContaining({ event: "SessionStart", session: 1 })]);
  });

  it("sessions_and_agents_are_numbered_from_1_in_the_order_first_heard", async () => {
    const r = await recording();
    await post(r.url, ev("SessionStart", {}, "zeta"));
    await post(r.url, ev("SessionStart", {}, "alpha"));
    await post(r.url, ev("SubagentStart", { agent_id: "q", agent_type: "Explore" }, "alpha"));
    await post(r.url, ev("SubagentStart", { agent_id: "p", agent_type: "Explore" }, "zeta"));
    await post(r.url, ev("PreToolUse", { agent_id: "q", agent_type: "Explore" }, "alpha"));
    await post(r.url, ev("Stop", {}, "zeta"));
    expect(r.lines().map((l) => [l.session, l.agent])).toEqual([[1, undefined], [2, undefined], [2, 1], [1, 2], [2, 1], [1, undefined]]);
  });

  it("sessions_and_agents_heard_while_off_take_no_number_so_the_first_recorded_is_1", async () => {
    // Catches numbering before the file is opened, which also keeps ids in memory while the recorder is off.
    const r = await recording(false);
    await post(r.url, ev("SubagentStart", { agent_id: "early", agent_type: "Explore" }, "before"));
    writeFileSync(r.file, "");
    await post(r.url, ev("SubagentStart", { agent_id: "late", agent_type: "Explore" }, "after"));
    expect(r.lines().map((l) => [l.session, l.agent])).toEqual([[1, 1]]);
  });

  it("moving_the_file_away_stops_the_recording_and_later_events_do_not_recreate_it", async () => {
    const r = await recording();
    await post(r.url, ev("SessionStart"));
    const away = join(r.dir, "recorder-old.jsonl");
    renameSync(r.file, away);
    expect(await post(r.url, ev("Stop"))).toBe(204);
    expect(existsSync(r.file)).toBe(false);
    expect(jsonLines(away)).toHaveLength(1);
    expect(errorLines(r.log)).toEqual([]);
  });

  it("a_write_that_fails_for_another_reason_logs_one_recorder_line_and_events_still_answer_204", async () => {
    const dir = realDir();
    const file = join(dir, "recorder.jsonl");
    mkdirSync(file); // a folder where the file should be
    const log = join(dir, "errors.log");
    const s = await start({ recorder: file, errorLog: log });
    for (const name of ["SessionStart", "PreToolUse", "Stop"]) expect(await post(s.url, ev(name))).toBe(204);
    const lines = errorLines(log).filter((l) => l.step === "recorder");
    expect(lines).toEqual([expect.objectContaining({ source: "server", message: expect.stringContaining("EISDIR") })]);
  });
});
