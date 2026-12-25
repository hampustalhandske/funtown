import { mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePhase } from "../server/workflow.ts";
import { errorLines, ev, fakeClaude, houseAt, leadsOf, listed, phaseAt, post, projectsFile, realDir, sleep, start, townWhere, until, worktreeOf, type Json } from "./helpers.ts";

/** A server listing lead s1 ("alpha") in a fresh real project folder, with its error log. */
async function withProject() {
  const cwd = realDir();
  mkdirSync(join(cwd, ".claude"));
  const log = join(realDir(), "errors.log");
  const s = await start({ errorLog: log });
  s.fake.list([listed("s1", cwd, { name: "alpha" })]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  const phaseFile = (text: string | null) =>
    text === null ? rmSync(join(cwd, ".claude", "phase.json"), { force: true }) : writeFileSync(join(cwd, ".claude", "phase.json"), text);
  const phaseLines = () => errorLines(log).filter((l) => l.source === "server" && l.step === "phase");
  const send = async (...events: Json[]) => {
    for (const e of events) expect(await post(s.url, { ...e, cwd })).toBe(204);
  };
  return { ...s, cwd, phaseFile, phaseLines, send };
}

describe("the phase file", () => {
  it("the_phase_and_note_follow_the_file_each_poll_ignoring_unknown_fields_and_a_missing_file_shows_nothing", async () => {
    const s = await withProject();
    s.phaseFile(JSON.stringify({ phase: "build", note: "tests first", tags: {}, owner: "someone" }));
    const first = await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase !== undefined);
    expect(houseAt(first, s.cwd)!.phase).toEqual({ phase: "build", note: "tests first", at: expect.any(Number) });

    s.phaseFile(JSON.stringify({ phase: "review" }));
    const second = await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === "review");
    expect(houseAt(second, s.cwd)!.phase).toEqual({ phase: "review", at: expect.any(Number) });

    s.phaseFile(null);
    await townWhere(s.url, (t) => houseAt(t, s.cwd) !== undefined && houseAt(t, s.cwd)!.phase === undefined);
    expect(s.phaseLines()).toEqual([]);
  });

  it("a_file_that_does_not_parse_or_lacks_a_string_phase_shows_nothing_and_logs_one_line_until_it_changes", async () => {
    const s = await withProject();
    s.phaseFile(JSON.stringify({ phase: "build" }));
    await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === "build");

    s.phaseFile('{"phase": "build",');
    await townWhere(s.url, (t) => houseAt(t, s.cwd) !== undefined && houseAt(t, s.cwd)!.phase === undefined);
    await until(() => s.phaseLines().length === 1);
    await sleep(500); // about five polls reading the same bad file
    expect(s.phaseLines()).toHaveLength(1);
    expect(s.phaseLines()[0].message.startsWith(`${s.cwd}: `)).toBe(true);

    s.phaseFile(JSON.stringify({ phase: 3, note: "a number is no phase" }));
    await until(() => s.phaseLines().length === 2);
    await sleep(300);
    expect(s.phaseLines()).toHaveLength(2);
    expect(houseAt(await townWhere(s.url, () => true), s.cwd)!.phase).toBeUndefined();
  });
});

describe("the phase file's plan and next step", () => {
  const PLAN = { name: "stretch", specs: [{ name: "First", slug: "first", state: "building" }] };
  const NEXT = { recipe: "Write the spec", blanks: { spec: "first" } };

  it("a_file_without_a_phase_gives_the_house_its_plan_and_next_step_with_the_files_time_and_a_change_shows_at_the_next_poll", async () => {
    const s = await withProject();
    const file = join(s.cwd, ".claude", "phase.json");
    s.phaseFile(JSON.stringify({ plan: PLAN, next: NEXT }));
    utimesSync(file, 1_700_000_000, 1_700_000_000);
    const first = houseAt(await townWhere(s.url, (t) => houseAt(t, s.cwd)?.plan?.at === 1_700_000_000_000), s.cwd)!;
    expect(first.plan).toEqual({ ...PLAN, at: 1_700_000_000_000 });
    expect(first.next).toEqual({ ...NEXT, at: 1_700_000_000_000 });
    expect(first.phase).toBeUndefined();

    const text = JSON.stringify({ plan: { ...PLAN, name: "stretch two" } });
    s.phaseFile(text);
    utimesSync(file, 1_700_086_400, 1_700_086_400);
    const second = houseAt(await townWhere(s.url, (t) => houseAt(t, s.cwd)?.plan?.name === "stretch two"), s.cwd)!;
    expect(second.plan!.at).toBe(1_700_086_400_000);
    expect(second.next).toBeUndefined();
    expect(s.phaseLines()).toEqual([]);
    expect(readFileSync(file, "utf8")).toBe(text);
  });

  it("six_or_more_dropped_parts_are_one_line_naming_five_and_the_rest_by_count_silent_until_the_text_changes", async () => {
    const s = await withProject();
    const bad = { recipe: "Write", why: 3, blanks: { a: "no way", b: "../x", c: "-x", d: "a b", e: "", f: "ok" } };
    s.phaseFile(JSON.stringify({ phase: 3, next: bad }));
    await until(() => s.phaseLines().length === 1);
    await sleep(500); // about five polls of the same file
    expect(s.phaseLines().map((l) => l.message)).toEqual([`${s.cwd}: dropped phase, next's why, blank a, blank b, blank c and 2 more`]);

    s.phaseFile(JSON.stringify({ phase: 3, next: { recipe: "Write", why: 3 } }));
    await until(() => s.phaseLines().length === 2);
    expect(s.phaseLines()[1].message).toBe(`${s.cwd}: dropped phase, next's why`);
  });

  it("parts_of_plan_and_next_are_logged_for_the_house_folders_file_only_and_a_phase_for_any_file", async () => {
    const project = realDir();
    const worktree = worktreeOf(project, "run");
    phaseAt(worktree, Date.now(), "", { phase: "build", plan: 3, next: 3 });
    const sub = worktreeOf(project, "other");
    phaseAt(sub, Date.now(), "", { phase: 3, plan: 3 });
    const log = join(realDir(), "errors.log");
    const fake = fakeClaude().list([listed("s1", worktree), listed("s2", sub)]);
    const s = await start({ errorLog: log, projects: projectsFile([project]), fake });
    await townWhere(s.url, (t) => leadsOf(t).length === 2 && houseAt(t, project)?.phase?.phase === "build");
    await sleep(400);
    const lines = () => errorLines(log).filter((l) => l.step === "phase").map((l) => l.message);
    expect(lines()).toEqual([`${sub}: dropped phase`]);

    phaseAt(project, Date.now(), "", { plan: 3 });
    await until(() => lines().length === 2);
    expect(lines()[1]).toBe(`${project}: dropped plan`);
  });

  it("an_empty_object_shows_and_logs_nothing_and_a_file_that_is_not_json_shows_nothing_and_logs_once", async () => {
    const s = await withProject();
    s.phaseFile(JSON.stringify({ plan: PLAN }));
    await townWhere(s.url, (t) => houseAt(t, s.cwd)?.plan !== undefined);
    s.phaseFile("{}");
    const empty = houseAt(await townWhere(s.url, (t) => houseAt(t, s.cwd) !== undefined && houseAt(t, s.cwd)!.plan === undefined), s.cwd)!;
    expect([empty.phase, empty.next]).toEqual([undefined, undefined]);
    await sleep(350);
    expect(s.phaseLines()).toEqual([]);

    s.phaseFile("not json");
    await until(() => s.phaseLines().length === 1);
    await sleep(500);
    // The line names nothing by the file's own text.
    expect(s.phaseLines().map((l) => l.message)).toEqual([`${s.cwd}: Error: the file is not JSON`]);
    expect(houseAt(await townWhere(s.url, () => true), s.cwd)).not.toHaveProperty("plan");
  });
});

describe("a phase file that isn't a small plain file", () => {
  const LIMIT = 65_536;
  /** A phase file named `phase` of exactly `bytes` bytes. */
  const sized = (phase: string, bytes: number) => JSON.stringify({ phase }).padEnd(bytes);
  /** The project with its phase shown, then replaced by what `put` leaves at the file's path; returns once the house shows no phase. */
  async function unread(put: (file: string, s: Awaited<ReturnType<typeof withProject>>) => void) {
    const s = await withProject();
    const file = join(s.cwd, ".claude", "phase.json");
    s.phaseFile(JSON.stringify({ phase: "before" }));
    await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === "before");
    s.phaseFile(null);
    put(file, s);
    await townWhere(s.url, (t) => houseAt(t, s.cwd) !== undefined && houseAt(t, s.cwd)!.phase === undefined);
    return { ...s, file };
  }

  it("a_link_is_not_followed_and_logs_one_line_with_the_folder", async () => {
    const target = join(realDir(), "target.json");
    writeFileSync(target, JSON.stringify({ phase: "linked" }));
    const s = await unread((file) => symlinkSync(target, file));
    await until(() => s.phaseLines().length === 1);
    await sleep(500); // about five polls
    expect(s.phaseLines().map((l) => l.message)).toEqual([`${s.cwd}: Error: the file is a link (ELOOP)`]);
    expect(houseAt(await townWhere(s.url, () => true), s.cwd)!.phase).toBeUndefined();
  });

  it("a_folder_counts_as_no_phase_file_and_the_next_plain_file_is_read", async () => {
    const s = await unread((file) => mkdirSync(file));
    await until(() => s.phaseLines().length === 1);
    expect(s.phaseLines().map((l) => l.message)).toEqual([`${s.cwd}: Error: not a regular file`]);
    rmSync(s.file, { recursive: true });
    s.phaseFile(JSON.stringify({ phase: "after" }));
    await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === "after");
  });

  it("a_file_over_64_kb_is_not_read_and_stays_one_log_line_as_it_grows", async () => {
    // Breaks if the log is keyed by the file's size, time or text.
    const s = await unread((_file, p) => p.phaseFile(sized("big", LIMIT + 1)));
    await until(() => s.phaseLines().length === 1);
    for (let more = 2; more < 6; more++) {
      s.phaseFile(sized("big", LIMIT + more));
      await sleep(150);
    }
    expect(s.phaseLines().map((l) => l.message)).toEqual([`${s.cwd}: Error: the file is over 64 KB`]);
    expect(houseAt(await townWhere(s.url, () => true), s.cwd)!.phase).toBeUndefined();
  });

  it("a_file_of_exactly_64_kb_is_read", async () => {
    const s = await withProject();
    s.phaseFile(sized("full", LIMIT));
    await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === "full");
    expect(s.phaseLines()).toEqual([]);
  });

  it("a_claude_folder_that_is_a_link_is_followed_to_its_plain_file", async () => {
    const s = await withProject();
    const elsewhere = join(realDir(), "dotfiles");
    renameSync(join(s.cwd, ".claude"), elsewhere);
    symlinkSync(elsewhere, join(s.cwd, ".claude"));
    s.phaseFile(JSON.stringify({ phase: "dotfiles" }));
    await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === "dotfiles");
    expect(s.phaseLines()).toEqual([]);
  });
});

describe("the phase file's steps", () => {
  /** Writes a phase file carrying `steps` under the phase name `phase` and returns the house's phase once the poll shows it. */
  async function stepsShown(s: Awaited<ReturnType<typeof withProject>>, value: unknown, phase: string) {
    s.phaseFile(JSON.stringify({ phase, steps: value }));
    return houseAt(await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === phase), s.cwd)!.phase!;
  }
  const names = (n: number) => Array.from({ length: n }, (_, i) => `step ${i}`);

  it("steps_are_kept_whole_and_in_order", async () => {
    const s = await withProject();
    expect((await stepsShown(s, ["plan", "build", "review"], "p1")).steps).toEqual(["plan", "build", "review"]);
  });

  it("a_list_of_exactly_24_steps_is_kept_whole", async () => {
    const s = await withProject();
    expect((await stepsShown(s, names(24), "p2")).steps).toEqual(names(24));
  });

  it.each([25, 30])("a_list_of_%i_steps_is_dropped_whole_never_cut_to_24", async (n) => {
    const s = await withProject();
    expect((await stepsShown(s, names(n), "p3")).steps).toBeUndefined();
  });

  it.each([
    ["a string", "plan, build"],
    ["a list with a non-string", ["plan", 3]],
  ])("steps_that_are_%s_are_dropped_and_the_phase_stays", async (_what, value) => {
    const s = await withProject();
    expect(await stepsShown(s, value, "p4")).toEqual({ phase: "p4", at: expect.any(Number) });
  });

  it("a_file_without_steps_shows_the_phase_alone", async () => {
    const s = await withProject();
    s.phaseFile(JSON.stringify({ phase: "p5" }));
    const none = await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === "p5");
    expect(houseAt(none, s.cwd)!.phase).toEqual({ phase: "p5", at: expect.any(Number) });
  });
});

describe("the phase file's goal and spec", () => {
  /** Writes a phase file with `fields` beside the phase name `phase` and returns the house's phase once the poll shows it. */
  async function phaseShown(s: Awaited<ReturnType<typeof withProject>>, fields: Record<string, unknown>, phase: string) {
    s.phaseFile(JSON.stringify({ phase, ...fields }));
    return houseAt(await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === phase), s.cwd)!.phase!;
  }

  it("goal_and_spec_are_read_onto_the_house_phase_as_written", async () => {
    const s = await withProject();
    const shown = await phaseShown(s, { goal: "Ship the Desk", spec: "desk-brief" }, "g1");
    expect(shown).toEqual({ phase: "g1", goal: "Ship the Desk", spec: "desk-brief", at: expect.any(Number) });
  });

  it.each([
    ["a number", 3],
    ["a list", ["Ship the Desk"]],
    ["null", null],
  ])("a_goal_that_is_%s_is_dropped_and_the_rest_of_the_file_stays", async (_what, goal) => {
    const s = await withProject();
    expect(await phaseShown(s, { goal, spec: "desk-brief", note: "kept" }, "g2")).toEqual({ phase: "g2", note: "kept", spec: "desk-brief", at: expect.any(Number) });
  });

  it("a_spec_that_is_not_a_string_is_dropped_and_the_rest_of_the_file_stays", async () => {
    const s = await withProject();
    expect(await phaseShown(s, { goal: "Ship the Desk", spec: { name: "desk-brief" }, steps: ["a", "b"] }, "g3")).toEqual({
      phase: "g3",
      goal: "Ship the Desk",
      steps: ["a", "b"],
      at: expect.any(Number),
    });
  });

  it("unknown_fields_beside_goal_and_spec_stay_ignored", async () => {
    const s = await withProject();
    expect(await phaseShown(s, { goal: "Ship", dates: { start: "2026-01-01" }, practice: "daily", owner: "me" }, "g4")).toEqual({
      phase: "g4",
      goal: "Ship",
      at: expect.any(Number),
    });
  });
});

describe("the phase file's summary, ticket counts and parked idea", () => {
  /** Writes a phase file with `fields` beside the phase name `phase` and returns the house's phase once the poll shows it. */
  async function phaseShown(s: Awaited<ReturnType<typeof withProject>>, fields: Record<string, unknown>, phase: string) {
    s.phaseFile(JSON.stringify({ phase, ...fields }));
    return houseAt(await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === phase), s.cwd)!.phase!;
  }
  const at = expect.any(Number);

  it("summary_tickets_and_parked_are_read_onto_the_house_phase_as_written", async () => {
    const s = await withProject();
    const fields = { summary: "Building the board", tickets: { open: 3, blocked: 0, done: 4 }, parked: { newest: "a rain shader" } };
    expect(await phaseShown(s, fields, "t1")).toEqual({ phase: "t1", ...fields, at });
  });

  it("a_names_key_and_other_unknown_keys_are_ignored", async () => {
    const s = await withProject();
    const shown = await phaseShown(s, { tickets: { open: 1, names: ["a"] }, parked: { newest: "x", count: 2 }, extra: 1 }, "t2");
    expect(shown).toEqual({ phase: "t2", tickets: { open: 1 }, parked: { newest: "x" }, at });
  });

  it.each([
    ["a string", { open: "3", done: 2 }, { done: 2 }],
    ["a negative number", { open: -1, done: 2 }, { done: 2 }],
    ["a fraction", { open: 1.5, blocked: 0 }, { blocked: 0 }],
    ["null", { open: null, done: 0 }, { done: 0 }],
  ])("a_count_that_is_%s_is_dropped_and_the_other_counts_stay", async (_what, tickets, kept) => {
    const s = await withProject();
    expect(await phaseShown(s, { tickets, summary: "kept" }, "t3")).toEqual({ phase: "t3", summary: "kept", tickets: kept, at });
  });

  it.each([
    ["a list", []],
    ["a string", "3 open"],
    ["null", null],
    ["an object with no count", { names: ["a"], open: "many" }],
  ])("tickets_that_are_%s_are_dropped_and_the_rest_of_the_file_stays", async (_what, tickets) => {
    const s = await withProject();
    expect(await phaseShown(s, { tickets, note: "kept" }, "t4")).toEqual({ phase: "t4", note: "kept", at });
  });

  it.each([
    ["a string", "an idea"],
    ["a list", ["an idea"]],
    ["null", null],
    ["an object whose newest is a number", { newest: 3 }],
    ["an object with no newest", {}],
  ])("parked_that_is_%s_is_dropped_and_the_rest_of_the_file_stays", async (_what, parked) => {
    const s = await withProject();
    expect(await phaseShown(s, { parked, summary: "kept" }, "t5")).toEqual({ phase: "t5", summary: "kept", at });
  });

  it("a_summary_that_is_not_a_string_is_dropped_and_the_rest_of_the_file_stays", async () => {
    const s = await withProject();
    expect(await phaseShown(s, { summary: 4, tickets: { done: 1 } }, "t6")).toEqual({ phase: "t6", tickets: { done: 1 }, at });
  });

  it("at_is_the_files_modification_time_in_ms_and_changes_when_the_file_is_rewritten", async () => {
    const s = await withProject();
    const file = join(s.cwd, ".claude", "phase.json");
    s.phaseFile(JSON.stringify({ phase: "t7" }));
    utimesSync(file, 1_700_000_000, 1_700_000_000);
    const first = await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.at === 1_700_000_000_000);
    expect(houseAt(first, s.cwd)!.phase!.at).toBe(1_700_000_000_000);

    s.phaseFile(JSON.stringify({ phase: "t7" }));
    utimesSync(file, 1_700_086_400, 1_700_086_400);
    const second = await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.at === 1_700_086_400_000);
    expect(houseAt(second, s.cwd)!.phase!.at).toBe(1_700_086_400_000);
  });
});

describe("every text kept from a phase file", () => {
  /** A text of two lines, an unseen character and 250 more characters. */
  const long = (head: string) => `${head}\n\u202e two ${"x".repeat(250)}`;
  /** `long(head)` on one line, cut to 200. */
  const cut = (head: string) => `${head} two ${"x".repeat(250)}`.slice(0, 199) + "…";

  it("is_one_line_of_at_most_200_one_that_cleans_to_nothing_left_out_and_a_step_kept_empty_in_its_place", async () => {
    const s = await withProject();
    await s.send(ev("SubagentStart", { agent_id: "x1", agent_type: "implementer" }));
    s.phaseFile(
      JSON.stringify({
        phase: long("phase"),
        note: long("note"),
        steps: [long("step"), " \u200b\n", "last\tone"],
        tags: { implementer: [long("tag"), "\u200b"] },
        goal: long("goal"),
        spec: long("spec"),
        summary: long("summary"),
        parked: { newest: long("newest") },
      }),
    );
    const town = await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase !== undefined && leadsOf(t)[0]?.subagents[0]?.tags !== undefined);
    expect(houseAt(town, s.cwd)!.phase).toEqual({
      phase: cut("phase"),
      note: cut("note"),
      steps: [cut("step"), "", "last one"],
      goal: cut("goal"),
      spec: cut("spec"),
      summary: cut("summary"),
      parked: { newest: cut("newest") },
      at: expect.any(Number),
    });
    expect(leadsOf(town)[0].subagents[0].tags).toEqual([cut("tag")]);

    const empty = " \u200b\n";
    s.phaseFile(JSON.stringify({ phase: "next", note: empty, goal: empty, spec: empty, summary: empty, parked: { newest: empty }, tags: { implementer: [empty] } }));
    const bare = await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase?.phase === "next");
    expect(houseAt(bare, s.cwd)!.phase).toEqual({ phase: "next", at: expect.any(Number) });
    expect(leadsOf(bare)[0].subagents[0]).not.toHaveProperty("tags");
    expect(s.phaseLines()).toEqual([]);
  });
});

describe("roles and tags", () => {
  it("a_subagents_role_is_its_subagentstart_agent_type_and_a_lead_or_an_untyped_subagent_has_none", async () => {
    const s = await withProject();
    await s.send(ev("SubagentStart", { agent_id: "x1", agent_type: "implementer" }), ev("SubagentStart", { agent_id: "x2" }));
    const lead = leadsOf(await townWhere(s.url, (t) => leadsOf(t)[0]?.subagents.length === 2))[0];
    expect(lead.role).toBeUndefined();
    const by = (id: string) => lead.subagents.find((a) => a.id === id)!;
    expect(by("x1").role).toBe("implementer");
    expect(by("x2").role).toBeUndefined();
  });

  it("tags_come_from_the_role_then_the_name_without_repeats_never_from_the_session_id", async () => {
    const s = await withProject();
    await s.send(ev("SubagentStart", { agent_id: "x1", agent_type: "implementer" }), ev("SubagentStart", { agent_id: "x2", agent_type: "Explore" }));
    const before = leadsOf(await townWhere(s.url, (t) => leadsOf(t)[0]?.subagents.length === 2))[0];
    const x1Name = before.subagents.find((a) => a.id === "x1")!.name;
    s.phaseFile(
      JSON.stringify({
        phase: "build",
        tags: { implementer: ["writes", "tests"], [x1Name]: ["tests", "m13"], alpha: ["lead"], s1: ["by-id"] },
      }),
    );
    const lead = leadsOf(await townWhere(s.url, (t) => leadsOf(t)[0]?.tags !== undefined))[0];
    expect(lead.tags).toEqual(["lead"]);
    const by = (id: string) => lead.subagents.find((a) => a.id === id)!;
    expect(by("x1").tags).toEqual(["writes", "tests", "m13"]);
    expect(by("x2").tags).toBeUndefined();
  });
});

describe("parsePhase's stations", () => {
  const read = (stations: unknown) => parsePhase(JSON.stringify({ phase: "build", note: "n", stations }), 1).phase!;

  it("keeps_each_key_with_one_of_the_five_station_values_and_drops_the_rest", () => {
    const phase = read({ a: "bench", b: "test-bench", c: "bookshelf", d: "inspection", e: "planning", f: "cart", g: 3, h: null, i: "Bench" });
    expect([...phase.stations]).toEqual([
      ["a", "bench"],
      ["b", "test-bench"],
      ["c", "bookshelf"],
      ["d", "inspection"],
      ["e", "planning"],
    ]);
    expect(phase.note).toBe("n");
  });

  it("drops_a_stations_that_is_not_a_plain_object_and_keeps_the_rest_of_the_file", () => {
    for (const bad of [["bench"], "bench", 3, null, true]) {
      const phase = read(bad);
      expect(phase.stations.size).toBe(0);
      expect(phase).toMatchObject({ phase: "build", note: "n" });
    }
    expect(parsePhase(JSON.stringify({ phase: "build" }), 1).phase!.stations.size).toBe(0);
  });
});

describe("a subagent's edit", () => {
  /** A server with a lead and one subagent x1 of type `implementer`; `edit(tool, input)` sends its PreToolUse and returns its `edit` once the town shows the tool. */
  async function withAgent() {
    const s = await withProject();
    await s.send(ev("SubagentStart", { agent_id: "x1", agent_type: "implementer" }));
    const edit = async (tool: string, input: Json, who: Json = { agent_id: "x1", agent_type: "implementer" }) => {
      await s.send(ev("PreToolUse", { tool_name: tool, tool_input: input, ...who }));
      const lead = leadsOf(await townWhere(s.url, (t) => leadsOf(t)[0]?.subagents[0]?.step?.startsWith(tool) === true))[0];
      return { lead, agent: lead.subagents[0] };
    };
    return { ...s, edit };
  }

  it("is_absent_until_the_first_edit_and_a_read_or_bash_leaves_it_absent", async () => {
    const s = await withAgent();
    expect((await s.edit("Read", { file_path: "/p/src/a.ts" })).agent.edit).toBeUndefined();
    expect((await s.edit("Bash", { command: "ls" })).agent.edit).toBeUndefined();
  });

  it("is_test_for_a_path_segment_test_tests_or___tests___or_a_name_with_dot_test_dot_dot_spec_dot_or__test", async () => {
    const s = await withAgent();
    for (const file of [
      "/p/test/a.ts",
      "/p/tests/a.ts",
      "/p/web/__tests__/a.ts",
      "/p/src/a.test.ts",
      "/p/src/a.spec.tsx",
      "/p/pkg/a_test.go",
    ]) {
      await s.edit("Edit", { file_path: "/p/src/code.ts" });
      expect((await s.edit("Edit", { file_path: file })).agent.edit, file).toBe("test");
    }
  });

  it("is_code_for_any_other_path_even_one_that_only_looks_like_a_test", async () => {
    const s = await withAgent();
    for (const file of ["/p/src/a.ts", "/p/contest/a.ts", "/p/src/latest.ts", "/p/src/attest_.ts", "/p/tests.md/a.ts", "/p/src/testing.ts"]) {
      await s.edit("Edit", { file_path: "/p/tests/a.test.ts" });
      expect((await s.edit("Write", { file_path: file })).agent.edit, file).toBe("code");
    }
  });

  it("reads_file_path_for_write_and_multiedit_and_notebook_path_for_notebookedit", async () => {
    const s = await withAgent();
    expect((await s.edit("MultiEdit", { file_path: "/p/tests/a.ts" })).agent.edit).toBe("test");
    expect((await s.edit("NotebookEdit", { notebook_path: "/p/src/n.ipynb" })).agent.edit).toBe("code");
    expect((await s.edit("NotebookEdit", { notebook_path: "/p/tests/n.ipynb" })).agent.edit).toBe("test");
  });

  it("a_later_edit_replaces_it_and_a_read_or_bash_after_it_leaves_it", async () => {
    const s = await withAgent();
    expect((await s.edit("Edit", { file_path: "/p/tests/a.ts" })).agent.edit).toBe("test");
    expect((await s.edit("Read", { file_path: "/p/src/a.ts" })).agent.edit).toBe("test");
    expect((await s.edit("Bash", { command: "ls" })).agent.edit).toBe("test");
    expect((await s.edit("Write", { file_path: "/p/src/a.ts" })).agent.edit).toBe("code");
    expect((await s.edit("Bash", { command: "ls" })).agent.edit).toBe("code");
  });

  it("never_reaches_a_lead", async () => {
    const s = await withAgent();
    await s.send(ev("PreToolUse", { tool_name: "Edit", tool_input: { file_path: "/p/tests/a.ts" } }));
    const lead = leadsOf(await townWhere(s.url, (t) => leadsOf(t)[0]?.step === "Edit"))[0];
    expect(lead.edit).toBeUndefined();
  });
});

describe("a subagent's station", () => {
  const withStations = async (stations: unknown, extra: Json = {}) => {
    const s = await withProject();
    await s.send(
      ev("SubagentStart", { agent_id: "x1", agent_type: "implementer" }),
      ev("SubagentStart", { agent_id: "x2", agent_type: "workflow:merger" }),
      ev("SubagentStart", { agent_id: "x3", agent_type: "Explore" }),
    );
    await townWhere(s.url, (t) => leadsOf(t)[0]?.subagents.length === 3);
    s.phaseFile(JSON.stringify({ phase: "build", stations, ...extra }));
    const town = await townWhere(s.url, (t) => houseAt(t, s.cwd)?.phase !== undefined);
    const shown = leadsOf(town)[0];
    return { ...s, shown, by: (id: string) => shown.subagents.find((a) => a.id === id)!, town };
  };

  it("comes_from_the_agents_name_before_its_type", async () => {
    const s0 = await withProject();
    await s0.send(ev("SubagentStart", { agent_id: "x1", agent_type: "implementer" }));
    const name = leadsOf(await townWhere(s0.url, (t) => leadsOf(t)[0]?.subagents.length === 1))[0].subagents[0].name;
    s0.phaseFile(JSON.stringify({ phase: "build", stations: { implementer: "bench", [name]: "test-bench" } }));
    const lead = leadsOf(await townWhere(s0.url, (t) => leadsOf(t)[0]?.subagents[0]?.station !== undefined))[0];
    expect(lead.subagents[0].station).toBe("test-bench");
  });

  it("comes_from_the_agent_type_and_from_a_plugin_types_last_part_and_is_absent_when_none_matches", async () => {
    const s = await withStations({ implementer: "test-bench", merger: "planning", other: "bench" });
    expect(s.by("x1").station).toBe("test-bench");
    expect(s.by("x2").station).toBe("planning");
    expect(s.by("x3").station).toBeUndefined();
    expect(s.shown.station).toBeUndefined();
  });

  it("the_full_type_beats_its_last_part", async () => {
    const s = await withStations({ "workflow:merger": "inspection", merger: "planning" });
    expect(s.by("x2").station).toBe("inspection");
  });

  it("an_unknown_value_is_dropped_while_the_phase_and_tags_still_show", async () => {
    const s = await withStations({ implementer: "cart", merger: "planning" }, { tags: { implementer: ["writes"] } });
    expect(s.by("x1").station).toBeUndefined();
    expect(s.by("x1").tags).toEqual(["writes"]);
    expect(s.by("x2").station).toBe("planning");
    expect(houseAt(s.town, s.cwd)!.phase).toEqual({ phase: "build", at: expect.any(Number) });
  });

  it("a_stations_that_is_not_an_object_is_dropped_while_the_phase_and_tags_still_show", async () => {
    const s = await withStations(["bench"], { tags: { implementer: ["writes"] } });
    expect(s.by("x1").station).toBeUndefined();
    expect(s.by("x1").tags).toEqual(["writes"]);
    expect(houseAt(s.town, s.cwd)!.phase).toEqual({ phase: "build", at: expect.any(Number) });
  });

  it("is_not_shown_on_the_house_phase_and_a_lead_never_gets_one", async () => {
    const s = await withStations({ implementer: "bench", alpha: "planning", s1: "bench" });
    expect(houseAt(s.town, s.cwd)!.phase).not.toHaveProperty("stations");
    expect(s.shown.station).toBeUndefined();
  });
});
