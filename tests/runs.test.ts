import { expect, it } from "vitest";
import { leadsOf, listed, listedBg, realDir, start, townWhere, postPage } from "./helpers.ts";

/** A server with one house (a listed session) in a real folder. */
async function withHouse(options: { unlistedMs?: number } = {}) {
  const cwd = realDir();
  const s = await start({ statusLine: "/my/line.sh", ...options }); // which a run must not get
  s.fake.list([listed("s1", cwd)]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  return { ...s, cwd };
}

it("runs_starts_claude_bg_with_the_prompt_as_one_argument_and_no_isolation_override_in_the_houses_folder", async () => {
  const s = await withHouse();
  const prompt = "fix the bug; echo $HOME && `whoami` \"quoted\" 'x'\nsecond line";
  const res = await postPage(s, "/runs", { cwd: s.cwd, prompt });
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  expect(id).toMatch(/^[0-9a-f]{8}$/);
  const [call, ...more] = s.fake.started();
  expect(more).toEqual([]);
  expect(call.cwd).toBe(s.cwd);
  expect(call.argv).toEqual(["--bg", prompt]);
  const town = await townWhere(s.url, (t) => leadsOf(t).some((l) => l.kind === "background"));
  expect(leadsOf(town).find((l) => l.kind === "background")).toMatchObject({ shortId: id });
});

it("runs_refuses_an_empty_a_dash_leading_or_over_16_kb_prompt_with_400_and_starts_nothing", async () => {
  const s = await withHouse();
  for (const prompt of ["", "-p hi", "--settings x", "x".repeat(16 * 1024 + 1)]) {
    expect((await postPage(s, "/runs", { cwd: s.cwd, prompt })).status, prompt.slice(0, 20)).toBe(400);
  }
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "x".repeat(16 * 1024) })).status).toBe(201);
  expect(s.fake.started()).toHaveLength(1);
});

it("runs_outside_a_house_gets_404_and_without_the_token_or_origin_403_and_starts_nothing", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/runs", { cwd: realDir(), prompt: "hi" })).status).toBe(404);
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "hi" }, { origin: s.url })).status).toBe(403);
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "hi" }, { origin: "http://evil.example", "x-funtown-token": "0".repeat(32) })).status).toBe(403);
  expect(s.fake.started()).toEqual([]);
});

it("runs_gets_500_with_a_text_reason_when_claude_bg_fails", async () => {
  const s = await withHouse();
  s.fake.failBg();
  const res = await postPage(s, "/runs", { cwd: s.cwd, prompt: "hi" });
  expect(res.status).toBe(500);
  expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
  expect((await res.text()).length).toBeGreaterThan(0);
});

const ENV = (m: string) => ({ CLAUDE_CODE_SUBAGENT_MODEL: m, CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1" });

/** The one `--bg` call's argv with its `--settings` word parsed, so a test reads the JSON and not its text. */
function onlyCall(s: { fake: { started(): { argv: string[] }[] } }) {
  const [call, ...more] = s.fake.started();
  expect(more).toEqual([]);
  const at = call.argv.indexOf("--settings");
  return { argv: call.argv, settings: at < 0 ? undefined : JSON.parse(call.argv[at + 1]) };
}

it("runs_where_run_with_a_model_adds_model_before_the_prompt_and_no_settings", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "go", where: "run", model: "opus" })).status).toBe(201);
  expect(onlyCall(s).argv).toEqual(["--bg", "--model", "opus", "go"]);
});

it("runs_with_an_agents_model_puts_the_forced_env_pair_alone_in_settings_for_a_run", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "go", agentsModel: "haiku" })).status).toBe(201);
  const { argv, settings } = onlyCall(s);
  expect(settings).toEqual({ env: ENV("haiku") });
  expect(argv).toEqual(["--bg", "--settings", JSON.stringify(settings), "go"]);
});

it("runs_where_house_starts_a_lead_in_the_folder_with_its_settings_and_the_prompt_last", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "/plan it; $HOME", where: "house" })).status).toBe(201);
  const { argv, settings } = onlyCall(s);
  expect(Object.keys(settings).sort()).toEqual(["statusLine", "worktree"]);
  expect(settings.worktree).toEqual({ bgIsolation: "none" });
  expect(settings.statusLine.command).toContain("funtown-status-line.ts");
  expect(settings.statusLine.command).toContain("/my/line.sh");
  expect(argv).toEqual(["--bg", "--settings", JSON.stringify(settings), "/plan it; $HOME"]);
});

it("runs_where_house_with_both_models_merges_env_into_the_lead_settings", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "go", where: "house", model: "sonnet", agentsModel: "opus" })).status).toBe(201);
  const { argv, settings } = onlyCall(s);
  expect(Object.keys(settings).sort()).toEqual(["env", "statusLine", "worktree"]);
  expect(settings.env).toEqual(ENV("opus"));
  expect(argv).toEqual(["--bg", "--model", "sonnet", "--settings", JSON.stringify(settings), "go"]);
});

it("runs_refuses_a_bad_where_model_agents_model_recipe_or_field_type_with_400_and_starts_nothing", async () => {
  const s = await withHouse();
  const bad: Record<string, unknown>[] = [
    { where: "elsewhere" }, { where: "" }, { where: 1 }, { where: null },
    { model: "fable" }, { model: "Opus" }, { model: "gpt" }, { model: 3 }, { model: null },
    { agentsModel: "fable" }, { agentsModel: "" }, { agentsModel: ["opus"] },
    { recipe: "" }, { recipe: "x".repeat(61) }, { recipe: 5 }, { recipe: null },
  ];
  for (const extra of bad) {
    expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "go", ...extra })).status, JSON.stringify(extra)).toBe(400);
  }
  expect(s.fake.started()).toEqual([]);
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "go", recipe: "x".repeat(60), model: "haiku", agentsModel: "sonnet", where: "run" })).status).toBe(201);
});

it("sessions_with_a_model_adds_model_before_the_settings_and_no_prompt", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/sessions", { cwd: s.cwd, model: "opus" })).status).toBe(201);
  const { argv, settings } = onlyCall(s);
  expect(Object.keys(settings).sort()).toEqual(["statusLine", "worktree"]);
  expect(argv).toEqual(["--bg", "--model", "opus", "--settings", JSON.stringify(settings)]);
});

it("sessions_with_an_agents_model_puts_the_forced_env_pair_beside_the_lead_settings", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/sessions", { cwd: s.cwd, agentsModel: "haiku" })).status).toBe(201);
  const { argv, settings } = onlyCall(s);
  expect(Object.keys(settings).sort()).toEqual(["env", "statusLine", "worktree"]);
  expect(settings.env).toEqual(ENV("haiku"));
  expect(argv).toEqual(["--bg", "--settings", JSON.stringify(settings)]);
});

it("sessions_refuses_a_bad_cwd_model_or_agents_model_with_400_and_starts_nothing", async () => {
  const s = await withHouse();
  const bad: Record<string, unknown>[] = [
    { cwd: undefined }, { cwd: 5 }, { model: "fable" }, { model: 3 }, { agentsModel: "fable" }, { agentsModel: ["opus"] },
  ];
  for (const extra of bad) {
    expect((await postPage(s, "/sessions", { cwd: s.cwd, ...extra })).status, JSON.stringify(extra)).toBe(400);
  }
  expect(s.fake.started()).toEqual([]);
});

it("a_started_recipe_shows_on_its_lead_until_the_session_leaves_the_list", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "go", recipe: "Plan", model: "opus" })).status).toBe(201);
  const town = await townWhere(s.url, (t) => leadsOf(t).some((l) => l.kind === "background"));
  const run = leadsOf(town).find((l) => l.kind === "background")!;
  expect(run.started).toEqual({ recipe: "Plan", model: "opus" });
  expect(leadsOf(town).find((l) => l.kind === "terminal")?.started).toBeUndefined();
  // It leaves the list and, later, a session with that short id is listed again: the line is gone.
  const entry = listedBg(run.id, s.cwd);
  s.fake.list([listed("s1", s.cwd)]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  s.fake.list([listed("s1", s.cwd), entry]);
  const back = await townWhere(s.url, (t) => leadsOf(t).length === 2);
  expect(leadsOf(back).find((l) => l.shortId === run.shortId)?.started).toBeUndefined();
});

it("a_start_whose_session_is_never_listed_is_forgotten_after_unlistedMs", async () => {
  // Catches a start kept for ever when its session never appears, then shown on an unrelated session that gets the same short id.
  const s = await withHouse({ unlistedMs: 200 });
  s.fake.unlistedBg();
  const res = await postPage(s, "/runs", { cwd: s.cwd, prompt: "go", recipe: "Plan", model: "opus" });
  expect(res.status).toBe(201);
  // The server notes the start only after `claude --bg` answers, just before this reply, so the
  // expiry counts from here, not from the request.
  const noted = Date.now();
  const { id } = (await res.json()) as { id: string };
  // A list the town applied well after the expiry has run the expiry.
  await townWhere(s.url, (t) => (t.listedAt ?? 0) > noted + 250, 10_000);
  s.fake.list([listed("s1", s.cwd), listedBg(id, s.cwd)]);
  const town = await townWhere(s.url, (t) => leadsOf(t).length === 2);
  expect(leadsOf(town).find((l) => l.shortId === id)?.started).toBeUndefined();
});

it("a_run_without_a_recipe_sets_no_started_line", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/runs", { cwd: s.cwd, prompt: "go", model: "opus", agentsModel: "haiku" })).status).toBe(201);
  const town = await townWhere(s.url, (t) => leadsOf(t).some((l) => l.kind === "background"));
  expect(leadsOf(town).find((l) => l.kind === "background")).not.toHaveProperty("started");
});
