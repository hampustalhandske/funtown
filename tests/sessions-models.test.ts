import { expect, it } from "vitest";
import { leadsOf, listed, postPage, realDir, start, townWhere } from "./helpers.ts";

/** A server with one house (a listed session) in a real folder. */
async function withHouse() {
  const cwd = realDir();
  const s = await start({ statusLine: "/my/line.sh" });
  s.fake.list([listed("s1", cwd)]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  return { ...s, cwd };
}

const ENV = (m: string) => ({ CLAUDE_CODE_SUBAGENT_MODEL: m, CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1" });

/** The one `--bg` call, its `--settings` word parsed so a test reads the JSON and not its text. */
function onlyCall(s: { cwd: string; fake: { started(): { argv: string[]; cwd: string }[] } }) {
  const [call, ...more] = s.fake.started();
  expect(more).toEqual([]);
  expect(call.cwd).toBe(s.cwd);
  const settings = JSON.parse(call.argv[call.argv.indexOf("--settings") + 1]);
  return { argv: call.argv, settings };
}

it("sessions_with_neither_model_starts_the_lead_with_its_status_line_settings_alone", async () => {
  const s = await withHouse();
  const res = await postPage(s, "/sessions", { cwd: s.cwd });
  expect(res.status).toBe(201);
  expect(((await res.json()) as { id: string }).id).toMatch(/^[0-9a-f]{8}$/);
  const { argv, settings } = onlyCall(s);
  expect(Object.keys(settings).sort()).toEqual(["statusLine", "worktree"]);
  expect(settings.statusLine.command).toContain("/my/line.sh");
  expect(argv).toEqual(["--bg", "--settings", JSON.stringify(settings)]);
});

it("sessions_with_a_model_adds_model_before_the_settings_and_no_prompt", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/sessions", { cwd: s.cwd, model: "opus" })).status).toBe(201);
  const { argv, settings } = onlyCall(s);
  expect(Object.keys(settings).sort()).toEqual(["statusLine", "worktree"]);
  expect(argv).toEqual(["--bg", "--model", "opus", "--settings", JSON.stringify(settings)]);
});

it("sessions_with_an_agents_model_puts_the_forced_env_pair_beside_the_status_line", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/sessions", { cwd: s.cwd, agentsModel: "haiku" })).status).toBe(201);
  const { argv, settings } = onlyCall(s);
  expect(Object.keys(settings).sort()).toEqual(["env", "statusLine", "worktree"]);
  expect(settings.env).toEqual(ENV("haiku"));
  expect(argv).toEqual(["--bg", "--settings", JSON.stringify(settings)]);
});

it("sessions_with_both_models_passes_both", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/sessions", { cwd: s.cwd, model: "sonnet", agentsModel: "opus" })).status).toBe(201);
  const { argv, settings } = onlyCall(s);
  expect(settings.env).toEqual(ENV("opus"));
  expect(argv).toEqual(["--bg", "--model", "sonnet", "--settings", JSON.stringify(settings)]);
});

it("sessions_refuses_a_bad_model_or_agents_model_with_400_and_starts_nothing", async () => {
  const s = await withHouse();
  const bad: Record<string, unknown>[] = [
    { model: "fable" }, { model: "Opus" }, { model: "" }, { model: 3 }, { model: null }, { model: { a: 1 } },
    { agentsModel: "gpt" }, { agentsModel: "" }, { agentsModel: 7 }, { agentsModel: null }, { agentsModel: ["opus"] },
  ];
  for (const extra of bad) {
    expect((await postPage(s, "/sessions", { cwd: s.cwd, ...extra })).status, JSON.stringify(extra)).toBe(400);
  }
  expect(s.fake.started()).toEqual([]);
});

it("sessions_keeps_its_400_for_a_bad_cwd_its_404_for_a_non_start_folder_and_its_403", async () => {
  const s = await withHouse();
  expect((await postPage(s, "/sessions", {})).status).toBe(400);
  expect((await postPage(s, "/sessions", { cwd: 5, model: "opus" })).status).toBe(400);
  expect((await postPage(s, "/sessions", { cwd: realDir(), model: "opus" })).status).toBe(404);
  expect((await postPage(s, "/sessions", { cwd: s.cwd, model: "opus" }, { origin: s.url })).status).toBe(403);
  expect((await postPage(s, "/sessions", { cwd: s.cwd }, { origin: "http://evil.example", "x-funtown-token": "0".repeat(32) })).status).toBe(403);
  expect(s.fake.started()).toEqual([]);
});
