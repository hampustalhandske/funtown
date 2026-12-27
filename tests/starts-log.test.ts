import { mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { errorLines, houseAt, jsonLines, leadsOf, listed, postPage, projectsFile, realDir, start, townWhere, until, withStep } from "./helpers.ts";

/** A server with one house (a listed session) in a real folder, with its own starts log. */
async function withHouse(options: Parameters<typeof start>[0] = {}) {
  const cwd = realDir();
  const starts = join(realDir(), "starts.jsonl");
  const s = await start({ starts, ...options });
  s.fake.list([listed("s1", cwd)]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  return { ...s, cwd, starts };
}

const idOf = async (res: Response) => ((await res.json()) as { id: string }).id;

it("every_201_of_runs_and_sessions_appends_its_line_with_the_row_and_models", async () => {
  const s = await withHouse();
  const before = Date.now();
  const run = await postPage(s, "/runs", { cwd: s.cwd, prompt: "a secret prompt", recipe: "Plain step", model: "opus", step: { row: "other" } });
  const empty = await postPage(s, "/sessions", { cwd: s.cwd, agentsModel: "haiku", step: { row: "new" } });
  const bare = await postPage(s, "/runs", { cwd: s.cwd, prompt: "no step" });
  const own = await postPage(s, "/runs", { cwd: s.cwd, prompt: "a secret of my own", step: { row: "own" } });
  const [a, b, c, d] = jsonLines(s.starts);
  expect(a).toEqual({ kind: "start", at: a.at, cwd: s.cwd, shortId: await idOf(run), row: "other", recipe: "Plain step", model: "opus" });
  expect(b).toEqual({ kind: "start", at: b.at, cwd: s.cwd, shortId: await idOf(empty), row: "new", agentsModel: "haiku" });
  expect(c).toEqual({ kind: "start", at: c.at, cwd: s.cwd, shortId: await idOf(bare) });
  expect(d).toEqual({ kind: "start", at: d.at, cwd: s.cwd, shortId: await idOf(own), row: "own" });
  expect(a.at).toBeGreaterThanOrEqual(before);
  expect(a.at).toBeLessThanOrEqual(Date.now());
  expect(readFileSync(s.starts, "utf8")).not.toContain("secret");
});

const RECOMMENDED = { row: "recommended", sent: "named" };

it("a_step_of_a_wrong_shape_or_on_the_wrong_route_gets_400_starts_nothing_and_writes_nothing", async () => {
  const s = await withHouse();
  const run = { cwd: s.cwd, prompt: "go", recipe: "Plain step" };
  const bad: [string, Record<string, unknown>][] = [
    ...[null, "own", [], 3].map((step): [string, Record<string, unknown>] => ["/runs", { ...run, step }]),
    ["/runs", { ...run, step: {} }],
    ["/runs", { ...run, step: { row: "Other" } }],
    ["/runs", { ...run, step: { row: "new" } }],
    ["/runs", { cwd: s.cwd, prompt: "go", step: { row: "other" } }],
    ["/runs", { cwd: s.cwd, prompt: "go", step: RECOMMENDED }],
    ["/runs", { ...run, step: { row: "own" } }],
    ["/runs", { ...run, step: { row: "other", sent: "named" } }],
    ["/runs", { ...run, step: { row: "other", blanks: {} } }],
    ["/runs", { ...run, step: { row: "recommended" } }],
    ["/runs", { ...run, step: { row: "recommended", sent: "as-is" } }],
    ...[
      null,
      ["a"],
      Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`b${i}`, "x"])),
      { Spec: "x" },
      { [`a${"b".repeat(64)}`]: "x" },
      { house: "x" },
      { spec: "two words" },
      { spec: 1 },
      { spec: "" },
    ].map((blanks): [string, Record<string, unknown>] => ["/runs", { ...run, step: { ...RECOMMENDED, blanks } }]),
    ["/sessions", { cwd: s.cwd, recipe: "Plain step", step: { row: "recommended", sent: "named" } }],
    ["/sessions", { cwd: s.cwd, recipe: "Plain step", step: { row: "other" } }],
    ["/sessions", { cwd: s.cwd, recipe: "Plain step", step: { row: "own" } }],
    ["/sessions", { cwd: s.cwd, step: { row: "new", sent: "named" } }],
  ];
  for (const [path, body] of bad) expect((await postPage(s, path, body)).status, `${path} ${JSON.stringify(body.step)}`).toBe(400);
  expect(s.fake.started()).toEqual([]);
  expect(jsonLines(s.starts)).toEqual([]);
});

it("a_step_reaches_claude_in_no_argument_and_its_unknown_fields_are_dropped", async () => {
  const s = await withHouse();
  const blanks = Object.fromEntries([[`a${"b".repeat(63)}`, "v".repeat(64)], ["constructor", "1.0"]]);
  const step = { ...RECOMMENDED, blanks, extra: "--dangerous" };
  const run = { cwd: s.cwd, prompt: "go", recipe: "Plain step", model: "opus" };
  await postPage(s, "/runs", run);
  expect((await postPage(s, "/runs", { ...run, step })).status).toBe(201);
  const [without, withStep] = s.fake.started();
  expect(withStep.argv).toEqual(without.argv);
  const [, line] = jsonLines(s.starts);
  expect(line).toMatchObject({ row: "recommended", sent: "named", blanks });
  expect(JSON.stringify(line)).not.toContain("dangerous");
});

it("a_failed_start_writes_no_line", async () => {
  const s = await withHouse();
  s.fake.failBg();
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "go" })).status).toBe(500);
  expect((await postPage(s, "/sessions", { cwd: s.cwd })).status).toBe(500);
  expect(jsonLines(s.starts)).toEqual([]);
});

const DAY = 86_400_000;

/** `withStep` on a project whose phase file is written later; `sendLine` starts the recommended row and gives its line. */
async function lineServer() {
  // One poll only, at the start: whatever a start reads of the file, it reads itself.
  const s = await withStep({ pollMs: 600_000 });
  const sendLine = async (sent: string, blanks: Record<string, string>, more: Record<string, unknown> = {}) => {
    expect((await s.send({ sent, blanks }, more)).status).toBe(201);
    return s.lines().at(-1)!;
  };
  return { ...s, sendLine };
}

const SPEC_NAME = "s".repeat(70);
const PHASE = {
  phase: "build",
  next: { recipe: "Build  it", blanks: { spec: "alpha", unused: "no" } },
  plan: { name: "Stretch", specs: [{ name: "One", slug: "one", state: "merged" }, { name: SPEC_NAME }] },
};

it("a_recommended_line_takes_offer_named_and_plan_from_the_files_as_they_are_at_the_request", async () => {
  const s = await lineServer();
  s.phase(PHASE); // written after the only poll
  const line = await s.sendLine("filled", { spec: "alpha", effort: "high" });
  expect(line).toEqual({
    kind: "start", at: line.at, cwd: s.cwd, shortId: line.shortId, row: "recommended", recipe: "Build it", sent: "filled",
    blanks: { spec: "alpha", effort: "high" }, offer: "ready", named: { spec: "alpha" },
    plan: { name: "Stretch", specs: [["one", "merged"], ["s".repeat(64), null]] },
  });
});

it("the_whole_line_of_an_old_a_started_and_a_changed_start", async () => {
  // Catches an offer that drops or alters what else the line says of the step.
  const s = await lineServer();
  const spec = { spec: "alpha" };
  const line = async (sent: string, blanks: Record<string, string>) => {
    const { at, shortId, ...rest } = await s.sendLine(sent, blanks);
    expect([typeof at, typeof shortId]).toEqual(["number", "string"]);
    return rest;
  };
  const always = { kind: "start", cwd: s.cwd, row: "recommended", recipe: "Build it", named: spec, plan: { name: "Stretch", specs: [["one", "merged"], ["s".repeat(64), null]] } };
  s.phase(PHASE, 4 * DAY);
  expect(await line("named", spec)).toEqual({ ...always, sent: "named", blanks: spec, offer: "old" });
  s.phase(PHASE);
  expect(await line("named", spec)).toEqual({ ...always, sent: "named", blanks: spec, offer: "started" });
  expect(await line("named", { spec: "beta" })).toEqual({ ...always, sent: "named", blanks: { spec: "beta" }, offer: "changed" });
});

it("offer_says_changed_old_or_ready_as_the_file_stands", async () => {
  const s = await lineServer();
  s.phase(PHASE);
  expect((await s.sendLine("named", { spec: "beta" })).offer).toBe("changed"); // the file has another value now
  expect((await s.sendLine("filled", { effort: "high" })).offer).toBe("changed"); // the file gives a value the row hadn't
  s.phase({ ...PHASE, next: { recipe: "Build it", blanks: { spec: "alpha" } } });
  expect((await s.sendLine("named", { spec: "alpha", effort: "high" })).offer).toBe("changed"); // the file gave a value it no longer gives
  s.phase(PHASE);
  expect((await s.sendLine("edited", { spec: "beta" })).offer).toBe("ready"); // an edited prompt is the user's own choice
  expect((await s.sendLine("named", { spec: "alpha" }, { recipe: "Plain step" })).offer).toBe("changed"); // the label the file no longer names
  s.phase(PHASE, 4 * DAY);
  expect((await s.sendLine("named", { spec: "alpha" })).offer).toBe("old");
  s.phase({ phase: "build", next: { recipe: "Gone" } });
  const gone = await s.sendLine("named", {});
  expect(gone.offer).toBe("changed");
  expect(gone).not.toHaveProperty("named");
});

it("another_rows_line_has_the_offer_but_no_named_or_plan_and_no_offer_without_a_matching_step", async () => {
  const s = await lineServer();
  const other = async () => {
    await s.post("/runs", { cwd: s.cwd, prompt: "go", recipe: "Plain step", step: { row: "other" } });
    return s.lines().at(-1)!;
  };
  s.phase(PHASE);
  const line = await other();
  expect(line.offer).toBe("ready");
  expect(line).not.toHaveProperty("named");
  expect(line).not.toHaveProperty("plan");
  s.phase({ phase: "build", next: { recipe: "Gone" } });
  expect(await other()).not.toHaveProperty("offer");
});

it("the_step_is_read_before_claude_runs_so_the_new_sessions_rewrite_changes_nothing", async () => {
  const s = await lineServer();
  s.phase(PHASE);
  s.fake.delayBg(1000);
  const sent = s.sendLine("named", { spec: "alpha" });
  await until(() => s.fake.started().length === 1);
  s.phase({ phase: "build", next: { recipe: "Build it", blanks: { spec: "beta" } } });
  expect(await sent).toMatchObject({ offer: "ready", named: { spec: "alpha" } });
});

it("a_start_in_a_folder_inside_a_project_names_the_houses_folder", async () => {
  const project = realDir();
  const inside = join(project, "inside");
  mkdirSync(inside);
  const projects = projectsFile([project]);
  const starts = join(realDir(), "starts.jsonl");
  const s = await start({ starts, projects });
  s.fake.list([listed("s1", inside)]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  expect((await postPage(s, "/sessions", { cwd: inside })).status).toBe(201);
  expect(jsonLines(starts)[0].cwd).toBe(project);
});

it("at_open_a_line_of_89_days_stays_one_of_91_goes_and_one_it_cant_read_stays_as_it_is", async () => {
  const folder = realDir();
  const starts = join(folder, "starts.jsonl");
  const line = (kind: string, days: number) => JSON.stringify({ kind, at: Date.now() - days * DAY, shortId: "abcd1234" });
  const young = [line("start", 89), line("over", 89)];
  const unread = ["not json", "[1]", line("later-kind", 400), JSON.stringify({ kind: "start", at: "long ago" })];
  writeFileSync(starts, [young[0], line("start", 91), ...unread, line("over", 91), young[1]].join("\n") + "\n");
  await start({ starts });
  expect(readFileSync(starts, "utf8")).toBe([young[0], ...unread, young[1]].join("\n") + "\n");
  expect(readdirSync(folder)).toEqual(["starts.jsonl"]); // no temporary file is left
});

it("a_log_that_cant_be_written_is_logged_once_until_a_write_succeeds_and_the_start_still_gets_201", async () => {
  const starts = join(realDir(), "starts.jsonl");
  const errorLog = join(realDir(), "errors.log");
  const s = await withHouse({ starts, errorLog });
  const logged = () => errorLines(errorLog).filter((l) => `${l.source} ${l.step}` === "server starts").length;
  const post = async () => expect((await postPage(s, "/sessions", { cwd: s.cwd })).status).toBe(201);
  mkdirSync(starts); // a folder where the file goes
  await post();
  await post();
  expect(logged()).toBe(1);
  rmdirSync(starts);
  await post();
  rmSync(starts);
  mkdirSync(starts);
  await post();
  expect(logged()).toBe(2);
});

it("a_log_that_cant_be_read_at_the_start_nor_written_after_it_is_logged_once", async () => {
  const starts = realDir(); // a folder where the file goes
  const errorLog = join(realDir(), "errors.log");
  const s = await withHouse({ starts, errorLog });
  expect((await postPage(s, "/sessions", { cwd: s.cwd })).status).toBe(201);
  expect(errorLines(errorLog).filter((l) => l.step === "starts")).toHaveLength(1);
});

it("continuing_an_ended_session_adds_no_line_and_a_start_adds_nothing_to_the_journal", async () => {
  const cwd = realDir();
  const projects = projectsFile([cwd]);
  const starts = join(realDir(), "starts.jsonl");
  const journal = join(realDir(), "journal.jsonl");
  const s = await start({ starts, projects, journal });
  const session = "0a1b2c3d-1111-2222-3333-444455556666";
  s.fake.list([listed(session, cwd)]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  s.fake.list([]);
  await townWhere(s.url, (t) => houseAt(t, cwd)?.ended !== undefined);
  expect((await postPage(s, "/sessions/continue", { session, message: "go on" })).status).toBe(201);
  expect(jsonLines(starts)).toEqual([]);
  expect((await postPage(s, "/sessions", { cwd })).status).toBe(201);
  expect(jsonLines(journal)).toEqual([]);
});
