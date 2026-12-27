import { expect, it } from "vitest";
import { errorLines, ev, frames, houseAt, jsonLines, listedBg, merged, post, postPage, realDir, start, stepProject, townWhere, until } from "./helpers.ts";
import type { Listed } from "./fake-claude.ts";
import { mkdirSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { House, Town } from "../server/types.ts";

const PLAN = { name: "Stretch", specs: [{ name: "One", slug: "one", state: "merged" }, { name: "Two", slug: "two", state: "written" }] };
const PHASE = { phase: "build", next: { recipe: "Build  it", blanks: { spec: "alpha" } }, plan: PLAN };

/**
 * A server on a project whose phase file names the step `PHASE` does. `houseWhere` waits for a State whose house satisfies
 * `ok`; `send` posts a start of the recommended row, as named unless `step` or `more` says otherwise; `restart` closes the
 * server and starts another on the same files.
 */
async function withStep(options: Parameters<typeof start>[0] = {}) {
  const project = stepProject();
  const { cwd } = project;
  project.phase(PHASE);
  let s = await start({ ...project.options, ...options });
  const { fake } = s;
  const houseWhere = async (ok: (h: House, t: Town) => boolean) => houseAt(await townWhere(s.url, (t) => houseAt(t, cwd) !== undefined && ok(houseAt(t, cwd)!, t)), cwd)!;
  const send = (step: object = {}, more: object = {}) =>
    postPage(s, "/runs", { cwd, prompt: "go", recipe: "Build it", step: { row: "recommended", sent: "named", blanks: { spec: "alpha" }, ...step }, ...more });
  const restart = async () => {
    await s.close();
    s = await start({ ...project.options, ...options, fake });
  };
  return {
    ...project, fake, houseWhere, send, restart,
    /** Posts to the server running now. */
    post: (path: string, body: object) => postPage(s, path, body),
    url: () => s.url,
    lines: () => jsonLines(project.starts),
    /** Resolves once a poll that began after this call is on the State. */
    polled: async () => {
      const now = Date.now();
      const seen = await townWhere(s.url, (t) => (t.listedAt ?? 0) > now);
      await townWhere(s.url, (t) => t.listedAt! > seen.listedAt!);
    },
  };
}

const isStarted = (h: House) => h.recommended?.started !== undefined;
const isReady = (h: House) => h.recommended !== undefined && h.recommended.started === undefined && h.recommended.starting === undefined;

it("a_step_is_known_only_while_its_label_matches_a_recipe_however_old_the_file_is", async () => {
  const s = await withStep();
  expect((await s.houseWhere((h) => h.recommended !== undefined)).recommended).toEqual({});
  s.phase({ ...PHASE, next: { recipe: "Gone" } });
  await s.houseWhere((h) => h.next?.recipe === "Gone" && h.recommended === undefined);
  s.phase({ phase: "build", next: { recipe: "Plain step" } }, 9 * 86_400_000);
  await s.houseWhere((h) => h.next?.recipe === "Plain step" && h.recommended !== undefined);
  s.phase({ phase: "build" });
  await s.houseWhere((h) => h.next === undefined && h.recommended === undefined);
});

it("a_recipes_file_that_breaks_or_changes_is_seen_at_the_next_poll_and_never_logged", async () => {
  const errorLog = join(realDir(), "errors.log");
  const s = await withStep({ errorLog });
  await s.houseWhere((h) => h.recommended !== undefined);
  s.recipes("not json");
  await s.houseWhere((h) => h.next !== undefined && h.recommended === undefined);
  s.recipes([{ label: "Build it", prompt: "Build" }]);
  await s.houseWhere((h) => h.recommended !== undefined);
  s.recipes([{ label: "Other", prompt: "Build" }]);
  await s.houseWhere((h) => h.next !== undefined && h.recommended === undefined);
  expect(errorLines(errorLog)).toEqual([]);
});

it("a_started_step_stays_started_over_a_phase_move_and_a_restart_with_the_time_of_its_line", async () => {
  const s = await withStep();
  await s.houseWhere(isReady);
  expect((await s.send()).status).toBe(201);
  const [{ at }] = s.lines();
  expect((await s.houseWhere(isStarted)).recommended).toEqual({ started: at });
  s.phase({ ...PHASE, phase: "review" });
  expect((await s.houseWhere((h) => h.phase?.phase === "review")).recommended).toEqual({ started: at });
  await s.restart();
  expect((await s.houseWhere((h) => h.recommended !== undefined)).recommended).toEqual({ started: at });
  expect(s.lines()).toHaveLength(1);
});

/** `PLAN` with its second spec in `state`. */
const planWith = (state: string) => ({ ...PLAN, specs: [PLAN.specs[0], { ...PLAN.specs[1], state }] });

it("a_moved_plan_ends_a_started_step_for_good_also_when_the_state_goes_back_and_the_server_restarts", async () => {
  const s = await withStep();
  await s.houseWhere(isReady);
  await s.send();
  await s.houseWhere(isStarted);
  s.phase({ ...PHASE, plan: planWith("building") });
  await s.houseWhere((h) => h.plan?.specs[1].state === "building" && isReady(h));
  const [start, over, ...more] = s.lines();
  expect(over).toEqual({ kind: "over", at: over.at, shortId: start.shortId });
  s.phase(PHASE);
  await s.houseWhere((h) => h.plan?.specs[1].state === "written" && isReady(h));
  await s.restart();
  await s.houseWhere((h) => h.recommended !== undefined).then((h) => expect(h.recommended).toEqual({}));
  await s.polled();
  expect([more, s.lines().length]).toEqual([[], 2]); // one line, however many polls see it
});

it("a_merge_ends_a_started_step_only_when_it_came_after_the_start_and_the_file_was_written_after_it", async () => {
  const s = await withStep({ mergedMs: 100 });
  await s.houseWhere(isReady);
  await s.send();
  const at = s.lines()[0].at as number;
  s.fake.merged(s.cwd, [merged(70, new Date(at - 1000))]);
  s.phase({ ...PHASE, phase: "review" });
  await s.houseWhere((h) => h.lastMerged?.number === 70 && h.phase?.phase === "review" && isStarted(h));
  s.phase(PHASE, 60_000);
  s.fake.merged(s.cwd, [merged(71, new Date(at + 1))]);
  await s.houseWhere((h) => h.lastMerged?.number === 71 && h.phase?.phase === "build" && isStarted(h));
  await s.polled();
  expect(s.lines()).toHaveLength(1);
  s.phase(PHASE);
  await s.houseWhere(isReady);
  await until(() => s.lines().length === 2);
});

it("a_started_step_outlives_a_moved_plan_while_its_session_or_one_of_its_agents_works_or_asks", async () => {
  const s = await withStep();
  await s.houseWhere(isReady);
  const { id } = (await (await s.send()).json()) as { id: string };
  const session = `${id}-0000-4000-8000-000000000000`;
  const list = (status: Listed["status"]) => s.fake.list([listedBg(session, s.cwd, { status })]);
  list("busy");
  await s.houseWhere((h) => h.leads[0]?.stage === "working");
  s.phase({ ...PHASE, plan: planWith("building") });
  await until(() => s.lines().length === 2);
  await s.houseWhere((h) => h.plan?.specs[1].state === "building" && isStarted(h));
  list("waiting");
  await s.houseWhere((h) => h.leads[0]?.stage === "needs_you" && isStarted(h));
  // Its turn has ended, but an agent it sent is stuck.
  await post(s.url(), ev("SubagentStart", { agent_id: "a1", agent_type: "Explore" }, session));
  await post(s.url(), ev("StopFailure", { agent_id: "a1", agent_type: "Explore", error: "rate_limit" }, session));
  await post(s.url(), ev("Stop", {}, session));
  list("idle");
  await s.houseWhere((h) => h.leads[0]?.needs === "turn ended" && h.leads[0].subagents[0].needs === "stuck" && isStarted(h));
  await s.restart(); // the stuck agent is forgotten; the session only rests
  await s.houseWhere((h) => h.leads[0]?.needs === "turn ended" && isReady(h));
});

it("another_value_in_the_file_is_another_step_and_a_value_i_changed_before_the_start_is_not", async () => {
  const s = await withStep();
  await s.houseWhere(isReady);
  await s.send({ sent: "edited", blanks: { spec: "mine", effort: "high" } });
  await s.houseWhere(isStarted);
  s.phase({ ...PHASE, next: { recipe: "Build it", blanks: { spec: "alpha", effort: "high" } } }); // the file fills in the word I typed
  await s.houseWhere((h) => h.next?.blanks?.effort === "high" && isStarted(h));
  s.phase({ ...PHASE, next: { recipe: "Build it", blanks: { spec: "beta" } } });
  await s.houseWhere((h) => h.next?.blanks?.spec === "beta" && isReady(h));
});

it("a_start_of_another_row_or_of_a_step_the_file_no_longer_names_never_makes_the_step_started", async () => {
  const s = await withStep();
  await s.houseWhere(isReady);
  expect((await s.send({ blanks: { spec: "beta" } })).status).toBe(201);
  expect((await s.post("/runs", { cwd: s.cwd, prompt: "go", recipe: "Build it", step: { row: "other" } })).status).toBe(201);
  expect(s.lines().map((l) => l.offer)).toEqual(["changed", "ready"]);
  await s.polled();
  await s.houseWhere((h) => h.leads.length === 2 && isReady(h));
});

it("a_start_on_its_way_shows_at_once_and_refuses_a_second_one_until_claude_answers", async () => {
  const s = await withStep({ pollMs: 600_000 }); // no later poll, so every frame here comes from the start itself
  await s.houseWhere(isReady);
  const seen = frames({ url: s.url() });
  await until(() => seen.length > 0);
  s.fake.delayBg(1000);
  const first = s.send();
  expect((await s.houseWhere((h) => h.recommended?.starting === true)).recommended).toEqual({ starting: true });
  const second = await s.send();
  expect([second.status, await second.text()]).toEqual([409, "This step is already starting."]);
  expect((await s.post("/sessions", { cwd: s.cwd, step: { row: "new" } })).status).toBe(201); // any other start goes on
  expect((await first).status).toBe(201);
  expect(s.fake.started()).toHaveLength(2);
  const lines = s.lines();
  expect(lines.find((l) => l.row === "new")!.offer).toBe("started");
  const { at } = lines.find((l) => l.row === "recommended")!;
  const shown = () => seen.map((t) => JSON.stringify(houseAt(t, s.cwd)!.recommended));
  await until(() => shown().at(-1) === JSON.stringify({ started: at }));
  expect([...new Set(shown())]).toEqual([{}, { starting: true }, { started: at }].map((r) => JSON.stringify(r)));
});

it("a_failed_start_clears_starting_records_nothing_and_leaves_the_step_ready", async () => {
  const s = await withStep();
  await s.houseWhere(isReady);
  s.fake.failBg();
  expect((await s.send()).status).toBe(500);
  await s.houseWhere(isReady);
  s.fake.failBg(false);
  expect((await s.send()).status).toBe(201);
  expect(s.lines()).toHaveLength(1);
});

const MAYBE = "claude timed out. It may have started anyway: look for it in its house before you try again.";

it("a_recommended_start_that_times_out_counts_as_started_in_memory_alone", async () => {
  const s = await withStep({ startMs: 300 });
  await s.houseWhere(isReady);
  s.fake.delayBg(2000);
  const res = await s.send();
  expect([res.status, await res.text()]).toEqual([500, `Couldn't start a run: ${MAYBE}`]);
  await s.houseWhere(isStarted);
  s.phase({ ...PHASE, plan: planWith("building") });
  await s.houseWhere((h) => h.plan?.specs[1].state === "building" && isReady(h));
  s.phase(PHASE);
  await s.houseWhere((h) => h.plan?.specs[1].state === "written" && isReady(h)); // over for good
  await s.send();
  await s.houseWhere(isStarted);
  await s.restart();
  await s.houseWhere((h) => h.recommended !== undefined).then((h) => expect(h.recommended).toEqual({}));
  expect(s.lines()).toEqual([]);
});

it("every_other_start_that_times_out_says_it_may_have_started_and_leaves_the_step_ready", async () => {
  const s = await withStep({ startMs: 300 });
  await s.houseWhere(isReady);
  s.fake.delayBg(2000);
  const run = { cwd: s.cwd, prompt: "go" };
  const starts: [string, object, string][] = [
    ["/runs", run, "run"],
    ["/runs", { ...run, step: { row: "own" } }, "run"],
    ["/runs", { ...run, recipe: "Build it", step: { row: "other" } }, "run"],
    ["/sessions", { cwd: s.cwd }, "session"],
  ];
  for (const [path, body, what] of starts) expect(await (await s.post(path, body)).text()).toBe(`Couldn't start a ${what}: ${MAYBE}`);
  await s.polled();
  await s.houseWhere(isReady);
  expect(s.lines()).toEqual([]);
});

it("offer_says_started_until_the_file_moves_the_plan_and_the_request_writes_no_over_line", async () => {
  const s = await withStep({ pollMs: 600_000 });
  await s.houseWhere(isReady);
  await s.send();
  await s.send();
  await s.post("/sessions", { cwd: s.cwd });
  s.phase({ ...PHASE, plan: planWith("building") }); // no poll sees it
  await s.send();
  expect(s.lines().map((l) => l.offer)).toEqual(["ready", "started", "started", "ready"]);
});

it("a_start_whose_line_cant_be_written_counts_until_a_restart", async () => {
  const s = await withStep();
  await s.houseWhere(isReady);
  mkdirSync(s.starts); // a folder where the file goes
  expect((await s.send()).status).toBe(201);
  await s.houseWhere(isStarted);
  rmdirSync(s.starts);
  await s.restart();
  await s.houseWhere(isReady);
});

it("a_start_line_of_another_shape_is_passed_over_and_the_good_ones_are_still_read_back", async () => {
  const s = await withStep();
  await s.houseWhere(isReady);
  await s.send();
  const [line] = s.lines();
  writeFileSync(s.starts, [{ ...line, recipe: 5 }, { ...line, plan: { name: "Stretch", specs: null } }, line].map((l) => JSON.stringify(l)).join("\n") + "\n");
  await s.restart();
  expect((await s.houseWhere((h) => h.recommended !== undefined)).recommended).toEqual({ started: line.at });
});
