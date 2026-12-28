import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { crashArgs, errorLines, hold, houseAt, jsonLines, listed, mainEnv, pastes, post, postPage, pr, realDir, sleep, startMain, tokenOf, townWhere, until } from "./helpers.ts";
import { expectLeadSettings } from "./lead-settings.ts";

const MAIN = resolve(import.meta.dirname, "../server/main.ts");

const blockers: Server[] = [];
afterEach(() => {
  for (const b of blockers.splice(0)) b.close();
});

/** The run file at `path`, parsed. */
const runFile = (path: string) => JSON.parse(readFileSync(path, "utf8")) as { pid: number; startedAt: number };

/** Resolves once the run file at `path` names `pid`. */
const runFileOf = (path: string, pid: number | undefined) =>
  until(() => existsSync(path) && runFile(path).pid === pid, 8000);

it("a_start_on_a_taken_port_logs_server_start_exits_1_and_leaves_no_run_file", async () => {
  const m = mainEnv();
  const blocker = createServer();
  blockers.push(blocker);
  await new Promise<void>((r) => blocker.listen(0, "127.0.0.1", r));
  const port = (blocker.address() as { port: number }).port;

  const main = startMain(MAIN, { ...m.env, FUNTOWN_PORT: String(port) });
  expect((await main.exited).code).toBe(1);

  const starts = errorLines(m.log).filter((l) => l.step === "start");
  expect(starts).toEqual([expect.objectContaining({ source: "server" })]);
  expect(starts[0].message).toContain("EADDRINUSE");
  expect(existsSync(m.run)).toBe(false);
}, 15_000);

it.each([
  ["an_uncaught_exception", 'throw new Error("boom-after-start")'],
  ["an_unhandled_rejection", 'void Promise.reject(new Error("boom-after-start"))'],
])("%s_after_start_logs_one_server_crash_line_with_the_message_and_top_frame_and_exits_1", async (_name, fail) => {
  const m = mainEnv();
  const main = startMain(MAIN, m.env, { nodeArgs: crashArgs(m.dir, fail) });
  expect((await main.exited).code).toBe(1);

  const crashes = errorLines(m.log).filter((l) => l.step === "crash");
  expect(crashes).toEqual([expect.objectContaining({ source: "server" })]);
  expect(crashes[0].message).toContain("boom-after-start");
  expect(crashes[0].message).toContain("fails-after-start.mjs");
}, 15_000);

it("after_kill_9_the_next_start_logs_unclean_exit_once_and_a_start_after_a_sigterm_stop_logs_none", async () => {
  const m = mainEnv();
  const earlier = "2026-11-16T08:00:00.000Z hook read event: SyntaxError: an earlier line\n";
  writeFileSync(m.log, earlier);

  const first = startMain(MAIN, m.env);
  await first.running();
  await runFileOf(m.run, first.child.pid);
  const { pid, startedAt } = runFile(m.run);
  expect(typeof startedAt).toBe("number");
  first.child.kill("SIGKILL");
  await first.exited;

  const second = startMain(MAIN, m.env);
  await second.running();
  await runFileOf(m.run, second.child.pid);
  const unclean = () => errorLines(m.log).filter((l) => l.step === "unclean-exit");
  expect(unclean()).toEqual([
    {
      source: "server",
      step: "unclean-exit",
      message: `the last run (pid ${pid}, started ${new Date(startedAt).toISOString()}) ended without shutting down`,
    },
  ]);
  expect(readFileSync(m.log, "utf8").startsWith(earlier)).toBe(true);

  second.child.kill("SIGTERM");
  expect((await second.exited).code).toBe(0);
  expect(existsSync(m.run)).toBe(false);

  const third = startMain(MAIN, m.env);
  await third.running();
  await runFileOf(m.run, third.child.pid);
  expect(unclean()).toHaveLength(1);
}, 30_000);

it("a_sigint_stop_removes_the_run_file_and_exits_0", async () => {
  const m = mainEnv();
  const main = startMain(MAIN, m.env);
  await main.running();
  await runFileOf(m.run, main.child.pid);
  main.child.kill("SIGINT");
  expect((await main.exited).code).toBe(0);
  expect(existsSync(m.run)).toBe(false);
}, 15_000);

it("a_sighup_stop_exits_0_leaves_no_run_file_and_the_next_start_logs_no_unclean_exit", async () => {
  const m = mainEnv();
  const first = startMain(MAIN, m.env);
  await first.running();
  await runFileOf(m.run, first.child.pid);
  first.child.kill("SIGHUP"); // what a closed terminal tab sends
  expect((await first.exited).code).toBe(0);
  expect(existsSync(m.run)).toBe(false);

  const second = startMain(MAIN, m.env);
  await second.running();
  await runFileOf(m.run, second.child.pid);
  expect(errorLines(m.log).filter((l) => l.step === "unclean-exit")).toEqual([]);
}, 20_000);

it("a_run_file_that_does_not_parse_logs_unclean_exit_instead_of_passing_for_a_clean_stop", async () => {
  const m = mainEnv();
  writeFileSync(m.run, ""); // what a power loss can leave behind
  const main = startMain(MAIN, m.env);
  await main.running();
  await runFileOf(m.run, main.child.pid);
  expect(errorLines(m.log).filter((l) => l.step === "unclean-exit")).toEqual([expect.objectContaining({ source: "server" })]);
}, 15_000);

/**
 * Starts main with a lead listed in a real added project whose gh lists the ready PR #7;
 * `homePrompt` is ~/.funtown/steward.md and `homeCardPrompt` ~/.funtown/steward-card.md, if any.
 */
async function mainWithReadyPr(homePrompt?: string, homeCardPrompt?: string) {
  const m = mainEnv();
  const project = realDir();
  m.fake.list([listed("s1", project)]).prs(project, [pr(7)]);
  mkdirSync(join(m.home, ".funtown"), { recursive: true });
  writeFileSync(join(m.home, ".funtown", "projects.json"), JSON.stringify([project]));
  if (homePrompt !== undefined) writeFileSync(join(m.home, ".funtown", "steward.md"), homePrompt);
  if (homeCardPrompt !== undefined) writeFileSync(join(m.home, ".funtown", "steward-card.md"), homeCardPrompt);
  const main = startMain(MAIN, m.env);
  await main.running();
  return { ...m, main, project };
}

it("a_lead_started_from_main_gets_the_words_of_FUNTOWN_STATUSLINE", async () => {
  // Breaks if main doesn't pass the variable on to the server.
  const m = mainEnv();
  const project = realDir();
  mkdirSync(join(m.home, ".funtown"), { recursive: true });
  writeFileSync(join(m.home, ".funtown", "projects.json"), JSON.stringify([project]));
  const main = startMain(MAIN, { ...m.env, FUNTOWN_STATUSLINE: "/my/line.sh --short" });
  await main.running();
  expect((await postPage({ url: main.url() }, "/sessions", { cwd: project })).status).toBe(201);
  await expectLeadSettings(m.fake.started()[0].argv[2], ["/my/line.sh", "--short"]);
}, 15_000);

/** Holds a Bash permission from s1 in `project` on the server at `url`; resolves with the town once its card shows. */
async function cardIn(url: string, project: string) {
  hold(url, { hook_event_name: "PermissionRequest", session_id: "s1", cwd: project, tool_name: "Bash", tool_input: { command: "npm test" } });
  return townWhere(url, (t) => t.cards.length === 1, 8000);
}

it("a_home_steward_card_md_overrides_the_shipped_card_prompt_and_an_empty_one_turns_words_off", async () => {
  const on = await mainWithReadyPr(undefined, "Mine: {project}");
  const card = (await cardIn(on.main.url(), on.project)).cards[0];
  expect(card.word).toEqual({ state: "idle" });
  expect((await postPage({ url: on.main.url() }, "/word", { card: card.id })).status).toBe(204);
  await until(() => on.fake.sessions().some((x) => x.cwd === on.steward), 10_000);
  const short = on.fake.sessions().find((x) => x.cwd === on.steward)!.id!;
  await until(() => pastes(on.fake.attachInput(short)).length === 1, 10_000);
  expect(pastes(on.fake.attachInput(short))).toEqual([`Mine: ${basename(on.project)}`]);

  const off = await mainWithReadyPr(undefined, "");
  const offCard = (await cardIn(off.main.url(), off.project)).cards[0];
  expect(offCard).not.toHaveProperty("word");
  expect((await postPage({ url: off.main.url() }, "/word", { card: offCard.id })).status).toBe(409);
}, 30_000);

it("an_empty_steward_md_in_the_home_folder_turns_reviews_off", async () => {
  const m = await mainWithReadyPr("");
  const url = m.main.url();
  await townWhere(url, (t) => houseAt(t, m.project)?.parcels?.length === 1, 8000);
  await sleep(2500); // past the next list poll, when a started steward would be listed
  expect(houseAt(await townWhere(url, () => true), m.project)!.parcels![0].review).toBeUndefined();
  expect(m.fake.started()).toEqual([]);
}, 20_000);

it("without_a_home_steward_md_main_sends_server_steward_md_filled_in_to_a_steward_in_FUNTOWN_STEWARD_once_asked", async () => {
  const m = await mainWithReadyPr();
  const url = m.main.url();
  const idle = await townWhere(url, (t) => houseAt(t, m.project)?.parcels?.length === 1, 8000);
  expect(houseAt(idle, m.project)!.parcels![0].review?.state).toBe("idle");
  await sleep(2500); // past the next list poll: an unasked PR starts no steward
  expect(m.fake.started()).toEqual([]);

  expect((await postPage({ url }, "/review", { cwd: m.project, number: 7 })).status).toBe(204);
  await until(() => m.fake.sessions().some((x) => x.cwd === m.steward), 10_000);
  const short = m.fake.sessions().find((x) => x.cwd === m.steward)!.id!;
  const pasted = () => pastes(m.fake.attachInput(short));
  await until(() => pasted().length === 1, 10_000);

  const template = readFileSync(resolve(import.meta.dirname, "../server/steward.md"), "utf8");
  const seven = pr(7);
  const expected = template.replaceAll("{number}", String(seven.number)).replaceAll("{title}", seven.title).replaceAll("{url}", seven.url)
    .replaceAll("{project}", basename(m.project)).replaceAll("{repo}", "example/repo");
  expect(pasted()[0].trim()).toBe(expected.trim());
  expect(m.fake.started().map((c) => c.cwd)).toEqual([m.steward]);
}, 25_000);

/** Starts main with HOME a temp folder holding the added project, switches the recorder on at `file(home)` (named by FUNTOWN_RECORDER when `named`), posts one event and returns that file. */
async function mainRecording(file: (home: string) => string, named: boolean) {
  const m = mainEnv();
  const project = realDir();
  mkdirSync(join(m.home, ".funtown"), { recursive: true });
  writeFileSync(join(m.home, ".funtown", "projects.json"), JSON.stringify([project]));
  const recorder = file(m.home);
  writeFileSync(recorder, "");
  const main = startMain(MAIN, named ? { ...m.env, FUNTOWN_RECORDER: recorder } : m.env);
  await main.running();
  const event = { hook_event_name: "SessionStart", session_id: "s1", cwd: project, funtown: { at: Date.now() } };
  expect(await post(main.url(), event)).toBe(204);
  return recorder;
}

it("the_recorder_file_is_under_funtown_in_the_home_it_runs_with_by_default", async () => {
  const file = await mainRecording((home) => join(home, ".funtown", "recorder.jsonl"), false);
  expect(jsonLines(file)).toEqual([expect.objectContaining({ event: "SessionStart", session: 1 })]);
}, 15_000);

it("FUNTOWN_RECORDER_names_the_recorder_file_instead", async () => {
  const file = await mainRecording(() => join(realDir(), "mine.jsonl"), true);
  expect(jsonLines(file)).toEqual([expect.objectContaining({ event: "SessionStart", session: 1 })]);
}, 15_000);

/** The labels GET /recipes gives from a main started with HOME a temp folder, with the recipes file at `file(home)` (named by FUNTOWN_RECIPES when `named`). */
async function mainRecipes(file: (home: string) => string, named: boolean) {
  const m = mainEnv();
  const path = file(m.home);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ recipes: [{ label: "From file", prompt: "go" }] }));
  const main = startMain(MAIN, named ? { ...m.env, FUNTOWN_RECIPES: path } : m.env);
  await main.running();
  const res = await fetch(`${main.url()}/recipes`, { headers: { "x-funtown-token": await tokenOf(main.url()) } });
  return ((await res.json()) as { recipes: { label: string }[] }).recipes.map((r) => r.label);
}

it("the_recipes_file_is_under_funtown_in_the_home_it_runs_with_by_default", async () => {
  expect(await mainRecipes((home) => join(home, ".funtown", "recipes.json"), false)).toEqual(["From file"]);
}, 15_000);

it("FUNTOWN_RECIPES_names_the_recipes_file_instead", async () => {
  expect(await mainRecipes(() => join(realDir(), "mine.json"), true)).toEqual(["From file"]);
}, 15_000);

/** The rows of the starts log at `file(home)` (named by FUNTOWN_STARTS when `named`) after main has started one plain lead. */
async function mainStarts(file: (home: string) => string, named: boolean) {
  const m = mainEnv();
  const project = realDir();
  mkdirSync(join(m.home, ".funtown"), { recursive: true });
  writeFileSync(join(m.home, ".funtown", "projects.json"), JSON.stringify([project]));
  const path = file(m.home);
  const main = startMain(MAIN, { ...m.env, FUNTOWN_STARTS: named ? path : undefined });
  await main.running();
  expect((await postPage({ url: main.url() }, "/sessions", { cwd: project, step: { row: "new" } })).status).toBe(201);
  return jsonLines(path).map((l) => l.row);
}

it("the_starts_log_is_under_funtown_in_the_home_it_runs_with_by_default", async () => {
  expect(await mainStarts((home) => join(home, ".funtown", "starts.jsonl"), false)).toEqual(["new"]);
}, 15_000);

it("FUNTOWN_STARTS_names_the_starts_log_instead", async () => {
  expect(await mainStarts(() => join(realDir(), "mine.jsonl"), true)).toEqual(["new"]);
}, 15_000);

/** The attach name the page main serves carries, with the attach-name file at `file(home)` holding "from-file" (named by FUNTOWN_ATTACH_NAME when `named`). */
async function mainAttachName(file: (home: string) => string, named: boolean) {
  const m = mainEnv();
  const path = file(m.home);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, "from-file\n");
  const main = startMain(MAIN, named ? { ...m.env, FUNTOWN_ATTACH_NAME: path } : m.env);
  await main.running();
  return /<meta name="funtown-attach-name" content="([^"]*)">/.exec(await (await fetch(`${main.url()}/`)).text())?.[1];
}

it("the_attach_name_file_is_under_funtown_in_the_home_it_runs_with_by_default", async () => {
  expect(await mainAttachName((home) => join(home, ".funtown", "attach-name.txt"), false)).toBe("from-file");
}, 15_000);

it("FUNTOWN_ATTACH_NAME_names_the_attach_name_file_instead", async () => {
  expect(await mainAttachName(() => join(realDir(), "mine.txt"), true)).toBe("from-file");
}, 15_000);

/** Starts main with HOME a temp folder holding the added project, lists terminal session s1 there, marks it through the route and returns the marks file `file(home)` names (named by FUNTOWN_TERMINAL_ONLY_MARKS when `named`). */
async function mainMarks(file: (home: string) => string, named: boolean) {
  const m = mainEnv();
  const project = realDir();
  mkdirSync(join(m.home, ".funtown"), { recursive: true });
  writeFileSync(join(m.home, ".funtown", "projects.json"), JSON.stringify([project]));
  m.fake.list([listed("s1", project)]);
  const path = file(m.home);
  const main = startMain(MAIN, named ? { ...m.env, FUNTOWN_TERMINAL_ONLY_MARKS: path } : m.env);
  await main.running();
  await townWhere(main.url(), (t) => houseAt(t, project)?.leads.length === 1);
  expect((await postPage({ url: main.url() }, "/sessions/terminal-only", { session: "s1", on: true })).status).toBe(204);
  return path;
}

it("the_terminal_only_marks_file_is_under_funtown_in_the_home_it_runs_with_by_default", async () => {
  const path = await mainMarks((home) => join(home, ".funtown", "terminal-only-marks.json"), false);
  expect(Object.keys(JSON.parse(readFileSync(path, "utf8")).sessions)).toEqual(["s1"]);
}, 15_000);

it("FUNTOWN_TERMINAL_ONLY_MARKS_names_the_marks_file_instead", async () => {
  const path = await mainMarks(() => join(realDir(), "mine.json"), true);
  expect(Object.keys(JSON.parse(readFileSync(path, "utf8")).sessions)).toEqual(["s1"]);
}, 15_000);
