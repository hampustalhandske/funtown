import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Lead } from "../server/types.ts";
import { errorLines, ev, evAt, fakeClaude, folder, leadsOf, listed, phaseAt, post, projectsFile, realDir, sleep, start, townWhere, until, worktreeOf } from "./helpers.ts";

/** The lead `id` of the town the server shows now. */
const leadNow = async (url: string, id = "s1"): Promise<Lead> => leadsOf(await townWhere(url, (t) => leadsOf(t).some((l) => l.id === id))).find((l) => l.id === id)!;

const STARTED = 1_700_000_000_000;

/** A server with `project` added, listing s1 at `cwd` started at `startedAt`. */
async function serve(project: string, cwd: string, startedAt: number | undefined = STARTED, opts: Parameters<typeof start>[0] = {}) {
  const fake = opts.fake ?? fakeClaude();
  fake.list([listed("s1", cwd, { startedAt })]);
  const s = await start({ projects: projectsFile([project]), ...opts, fake });
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  return s;
}

describe("a lead's own phase", () => {
  it("is_the_project_folders_file_in_the_houses_shown_shape_when_written_after_the_session_started", async () => {
    // Breaks if the lead gets tags or stations, or the file is read from somewhere else.
    const project = realDir();
    phaseAt(project, STARTED + 5_000, "build", { phase: "build", note: "n", tags: { alpha: ["build"] }, stations: { alpha: "bench" } });
    const s = await serve(project, project);
    const lead = await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined).then((t) => leadsOf(t)[0]);
    expect(lead.phase).toEqual({ phase: "build", note: "n", at: STARTED + 5_000 });
  });

  it("never_puts_the_sessions_start_time_on_the_state", async () => {
    // Breaks if `startedAt` joins the State.
    const project = realDir();
    phaseAt(project, STARTED + 5_000, "build");
    const s = await serve(project, project);
    await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined);
    expect(JSON.stringify(await townWhere(s.url, () => true))).not.toContain("startedAt");
  });

  it("a_session_in_a_subfolder_reads_the_repo_tops_file", async () => {
    // Breaks if a lead started in web/ has no phase, or reads web/.claude.
    const project = realDir();
    const web = folder(project, "web");
    phaseAt(project, STARTED + 5_000, "top");
    const s = await serve(project, web);
    const lead = await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined).then((t) => leadsOf(t)[0]);
    expect(lead.phase!.phase).toBe("top");
    expect(lead.cwd).toBe(web);
  });

  it("a_session_reads_the_nearest_file_from_its_folder_up_to_the_repo_top_and_the_nearest_wins", async () => {
    // Breaks if only the repo top's file is read, so a file between the session's folder and the top is passed over.
    const project = realDir();
    const web = folder(project, "web");
    const deep = folder(web, "src", "deep");
    phaseAt(project, STARTED + 5_000, "top");
    phaseAt(web, STARTED + 6_000, "web");
    const s = await serve(project, deep);
    const lead = await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined).then((t) => leadsOf(t)[0]);
    expect(lead.phase).toMatchObject({ phase: "web", at: STARTED + 6_000 });
  });

  it("the_nearest_file_is_judged_fresh_on_its_own_time_and_does_not_fall_back_to_the_top_when_stale", async () => {
    // Breaks if a stale nearer file lets the top's fresh file count as this lead's.
    const project = realDir();
    const web = folder(project, "web");
    phaseAt(project, STARTED + 5_000, "top");
    phaseAt(web, STARTED - 5_000, "web");
    const s = await serve(project, web);
    await townWhere(s.url, (t) => t.houses[0]?.phase !== undefined);
    await sleep(350);
    expect((await leadNow(s.url)).phase).toBeUndefined();
  });

  it("a_session_in_a_nested_repo_reads_that_repos_file_not_the_houses", async () => {
    // Breaks if the walk goes past the first folder holding .git.
    const project = realDir();
    const inner = folder(project, "pkg");
    mkdirSync(join(inner, ".git"));
    const deep = folder(inner, "src");
    phaseAt(project, STARTED + 5_000, "house");
    phaseAt(inner, STARTED + 5_000, "inner");
    const s = await serve(project, deep);
    const lead = await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined).then((t) => leadsOf(t)[0]);
    expect(lead.phase!.phase).toBe("inner");
  });

  it("a_runs_worktree_with_no_file_has_none_though_the_house_folder_has_one", async () => {
    // Breaks if the walk goes above the repo top into the main checkout.
    const project = realDir();
    const worktree = worktreeOf(project, "run1");
    phaseAt(project, STARTED + 5_000, "main");
    const s = await serve(project, worktree);
    await townWhere(s.url, (t) => t.houses[0]?.phase?.phase === "main");
    await sleep(350);
    expect((await leadNow(s.url)).phase).toBeUndefined();
  });

  it("a_worktrees_file_is_fresh_whatever_its_time", async () => {
    // Breaks if a worktree's file older than the session is held back.
    const project = realDir();
    const worktree = worktreeOf(project, "run1");
    phaseAt(worktree, 1_000, "own");
    const s = await serve(project, worktree);
    const lead = await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined).then((t) => leadsOf(t)[0]);
    expect(lead.phase).toMatchObject({ phase: "own", at: 1_000 });
  });

  it("a_main_checkout_file_older_than_the_session_is_absent_and_present_once_rewritten_after_it", async () => {
    // Breaks if another session's file counts as this lead's phase, or a rewrite is missed.
    const project = realDir();
    phaseAt(project, STARTED - 5_000, "old");
    const s = await serve(project, project);
    await townWhere(s.url, (t) => t.houses[0]?.phase?.phase === "old");
    await sleep(350);
    expect((await leadNow(s.url)).phase).toBeUndefined();

    phaseAt(project, STARTED + 1_000, "new");
    const lead = await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined).then((t) => leadsOf(t)[0]);
    expect(lead.phase).toMatchObject({ phase: "new", at: STARTED + 1_000 });
  });

  it("a_file_written_at_the_very_moment_the_session_started_is_not_fresh", async () => {
    // Breaks if "later than" becomes "at or after".
    const project = realDir();
    phaseAt(project, STARTED, "same");
    const s = await serve(project, project);
    await townWhere(s.url, (t) => t.houses[0]?.phase?.phase === "same");
    await sleep(350);
    expect((await leadNow(s.url)).phase).toBeUndefined();
  });

  it("a_main_checkout_file_is_never_fresh_for_a_session_with_no_start_time_but_a_worktrees_is", async () => {
    // Breaks if a missing startedAt counts as zero.
    const project = realDir();
    const worktree = worktreeOf(project, "run1");
    phaseAt(project, STARTED + 5_000, "main");
    phaseAt(worktree, 1_000, "own");
    const fake = fakeClaude();
    fake.list([listed("s1", project, { startedAt: undefined }), listed("s2", worktree, { startedAt: undefined })]);
    const s = await start({ projects: projectsFile([project]), fake });
    const town = await townWhere(s.url, (t) => leadsOf(t).length === 2 && leadsOf(t)[1].phase !== undefined);
    expect(leadsOf(town).map((l) => l.phase?.phase)).toEqual([undefined, "own"]);
  });

  it("a_restarted_server_gives_the_same_phase", async () => {
    // Breaks if freshness depends on when the server first saw the lead.
    const project = realDir();
    phaseAt(project, STARTED + 5_000, "build");
    const fake = fakeClaude();
    const first = await serve(project, project, STARTED, { fake });
    const before = await townWhere(first.url, (t) => leadsOf(t)[0]?.phase !== undefined).then((t) => leadsOf(t)[0].phase);
    await first.close();
    const second = await start({ projects: projectsFile([project]), fake });
    const after = await townWhere(second.url, (t) => leadsOf(t)[0]?.phase !== undefined).then((t) => leadsOf(t)[0].phase);
    expect(after).toEqual(before);
  });

  it("a_lead_moving_into_a_worktree_reads_the_worktrees_file_from_the_next_poll_and_has_none_while_it_has_no_file", async () => {
    // Breaks if the lead keeps the main checkout's file after its folder moved.
    const project = realDir();
    const worktree = worktreeOf(project, "run1");
    phaseAt(project, STARTED + 5_000, "main");
    const fake = fakeClaude();
    const s = await serve(project, project, STARTED, { fake });
    await townWhere(s.url, (t) => leadsOf(t)[0]?.phase?.phase === "main");

    fake.list([listed("s1", worktree, { startedAt: STARTED })]);
    await townWhere(s.url, (t) => leadsOf(t)[0]?.cwd === worktree && leadsOf(t)[0].phase === undefined);
    await sleep(350);
    expect((await leadNow(s.url)).phase).toBeUndefined();

    phaseAt(worktree, 1_000, "own");
    await townWhere(s.url, (t) => leadsOf(t)[0]?.phase?.phase === "own");
  });

  it("an_unreadable_file_is_logged_once_and_counts_as_none", async () => {
    // Breaks if the lead's read logs again beside the house's, or an unreadable file counts as a phase.
    const project = realDir();
    phaseAt(project, STARTED + 5_000, "", '{"phase": "build",');
    const log = join(realDir(), "errors.log");
    const s = await serve(project, project, STARTED, { errorLog: log });
    await until(() => errorLines(log).some((l) => l.step === "phase"));
    await sleep(500);
    expect(errorLines(log).filter((l) => l.step === "phase")).toHaveLength(1);
    expect((await leadNow(s.url)).phase).toBeUndefined();
  });

  it.each([
    ["a link", (file: string, elsewhere: string) => symlinkSync(join(elsewhere, ".claude", "phase.json"), file)],
    ["a folder", (file: string) => mkdirSync(file)],
    ["over 64 KB", (file: string) => writeFileSync(file, JSON.stringify({ phase: "near" }).padEnd(65_537))],
  ])("a_nearer_file_that_is_%s_counts_as_none_so_the_repo_tops_is_read_and_logs_one_line", async (_what, put) => {
    // Breaks if a lead's read follows a link or takes a big file, or the walk stops at a file that isn't read.
    const project = realDir();
    const web = folder(project, "web");
    const elsewhere = realDir();
    phaseAt(project, STARTED + 5_000, "top");
    phaseAt(elsewhere, STARTED + 5_000, "elsewhere");
    put(join(folder(web, ".claude"), "phase.json"), elsewhere);
    const log = join(realDir(), "errors.log");
    const s = await serve(project, web, STARTED, { errorLog: log });
    const lead = await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined).then((t) => leadsOf(t)[0]);
    expect(lead.phase!.phase).toBe("top");
    await sleep(350);
    const lines = errorLines(log).filter((l) => l.step === "phase");
    expect(lines).toHaveLength(1);
    expect(lines[0].message.startsWith(`${web}: `)).toBe(true);
  });
});

describe("a repo top's dot-git entry that cannot be read", () => {
  it("is_logged_once_and_the_file_counts_as_a_main_checkouts", async () => {
    // Breaks if a failing stat is swallowed as "not a worktree", or logged on every poll. A dot-git that links to itself fails with ELOOP.
    const project = realDir();
    symlinkSync(".git", join(project, ".git"));
    phaseAt(project, STARTED + 5_000, "build");
    const log = join(realDir(), "errors.log");
    const s = await serve(project, project, STARTED, { errorLog: log });
    await until(() => errorLines(log).some((l) => l.step === "worktree"));
    await sleep(500);
    expect(errorLines(log).filter((l) => l.step === "worktree")).toHaveLength(1);
    expect((await leadNow(s.url)).phase).toMatchObject({ phase: "build" });
  });

  it("a_missing_one_is_not_an_error", async () => {
    const project = realDir();
    phaseAt(project, STARTED + 5_000, "build");
    const log = join(realDir(), "errors.log");
    const s = await serve(project, project, STARTED, { errorLog: log });
    await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined);
    await sleep(350);
    expect(errorLines(log).filter((l) => l.step === "worktree")).toEqual([]);
  });
});

describe("a lead's plan mode", () => {
  /** A server listing s1 with a subagent x1 started, and `send` posting an event of s1 (or of x1 when it has an `agent_id`). */
  async function withLead() {
    const project = realDir();
    const s = await serve(project, project);
    expect(await post(s.url, ev("SessionStart", { cwd: project }))).toBe(204);
    expect(await post(s.url, ev("SubagentStart", { cwd: project, agent_id: "x1", agent_type: "planner" }))).toBe(204);
    const send = async (name: string, extra: Record<string, unknown> = {}) => expect(await post(s.url, ev(name, { cwd: project, ...extra }))).toBe(204);
    const plan = async () => (await leadNow(s.url)).plan;
    return { ...s, project, send, plan };
  }

  it("an_event_carrying_plan_sets_it_and_one_carrying_another_value_clears_it", async () => {
    // Breaks if plan mode is read from tool calls, or never cleared.
    const s = await withLead();
    expect(await s.plan()).toBeUndefined();
    await s.send("UserPromptSubmit", { permission_mode: "plan" });
    expect(await s.plan()).toBe(true);
    await s.send("Stop", { permission_mode: "default" });
    expect(await s.plan()).toBeUndefined();
  });

  it("a_subagents_tool_event_sets_it_too", async () => {
    // Breaks if only the lead's own events count.
    const s = await withLead();
    await s.send("PreToolUse", { agent_id: "x1", agent_type: "planner", tool_name: "Read", tool_input: {}, permission_mode: "plan" });
    expect(await s.plan()).toBe(true);
  });

  it("session_start_and_subagent_start_keep_it_as_it_is", async () => {
    // Breaks if an event without the field clears it.
    const s = await withLead();
    await s.send("PostToolUse", { permission_mode: "plan", tool_name: "Read", tool_input: {} });
    await s.send("SessionStart");
    await s.send("SubagentStart", { agent_id: "x2", agent_type: "planner" });
    expect(await s.plan()).toBe(true);
  });

  it("default_clears_it_and_a_later_event_without_the_field_leaves_it_cleared", async () => {
    const s = await withLead();
    await s.send("PostToolUse", { permission_mode: "plan", tool_name: "Read", tool_input: {} });
    await s.send("PostToolUse", { permission_mode: "default", tool_name: "Read", tool_input: {} });
    await s.send("SubagentStart", { agent_id: "x2", agent_type: "planner" });
    expect(await s.plan()).toBeUndefined();
  });

  it("a_stale_event_or_a_ghost_agents_event_changes_nothing", async () => {
    // Breaks if an ignored event still moves the lead.
    const s = await withLead();
    const now = Date.now() + 10_000;
    expect(await post(s.url, evAt("PostToolUse", now, { cwd: s.project, permission_mode: "default", tool_name: "Read", tool_input: {} }))).toBe(204);
    expect(await post(s.url, evAt("PostToolUse", now - 5_000, { cwd: s.project, permission_mode: "plan", tool_name: "Read", tool_input: {} }))).toBe(204);
    expect(await post(s.url, evAt("PostToolUse", now + 1, { cwd: s.project, agent_id: "g", agent_type: "", permission_mode: "plan", tool_name: "Read", tool_input: {} }))).toBe(204);
    await sleep(150);
    expect(await s.plan()).toBeUndefined();
  });
});

describe("a phase file with a plan", () => {
  const PLAN = { name: "stretch", specs: [{ name: "First" }] };
  const NEXT = { recipe: "Write the spec" };

  it("in_a_worktree_gives_its_lead_the_phase_and_the_house_neither_plan_nor_next_step", async () => {
    const project = realDir();
    const worktree = worktreeOf(project, "run");
    phaseAt(worktree, STARTED + 5_000, "build", { phase: "build", plan: PLAN, next: NEXT });
    const s = await serve(project, worktree);
    const town = await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined);
    expect(leadsOf(town)[0].phase).toEqual({ phase: "build", at: STARTED + 5_000 });
    expect(town.houses[0].phase?.phase).toBe("build");
    expect(town.houses[0]).not.toHaveProperty("plan");
    expect(town.houses[0]).not.toHaveProperty("next");
  });

  it("but_no_phase_never_takes_the_houses_phase_from_a_worktree_or_stops_a_leads_climb", async () => {
    // Breaks if a plan alone counts as a phase file: the newer house file would win, or the climb end at it.
    const project = realDir();
    const worktree = worktreeOf(project, "run");
    const web = folder(worktree, "web");
    phaseAt(worktree, STARTED + 5_000, "build");
    phaseAt(web, STARTED + 8_000, "", { plan: PLAN, tags: { alpha: ["web"] } });
    phaseAt(project, STARTED + 9_000, "", { plan: PLAN, next: NEXT, tags: { alpha: ["house"] }, stations: { alpha: "bench" } });
    const s = await serve(project, web);
    const town = await townWhere(s.url, (t) => leadsOf(t)[0]?.phase !== undefined && t.houses[0].plan !== undefined);
    expect(leadsOf(town)[0].phase).toEqual({ phase: "build", at: STARTED + 5_000 });
    expect(leadsOf(town)[0]).not.toHaveProperty("tags");
    expect(town.houses[0].phase).toEqual({ phase: "build", at: STARTED + 5_000 });
    expect(town.houses[0].next).toEqual({ ...NEXT, at: STARTED + 9_000 });
  });
});
