import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { alive, realDir, refusedUrl, sleep, until } from "./helpers.ts";
import { hangingServer, input, leftovers, recordingServer, run, startScript } from "./status-line.ts";

it("status_line_gives_the_command_the_exact_bytes_it_read_even_when_they_are_not_json_or_utf_8", async () => {
  // Breaks if the input is decoded on the way (bytes that aren't UTF-8 change), or the command only runs for input that parses.
  const { url, got } = await recordingServer();
  const bytes = Buffer.from([0x7b, 0xff, 0xfe, 0x00, 0xc3, 0x28, 0x0d, 0x0a, 0x80]);
  const r = await run(url, bytes, ["cat"]);
  expect(r.bytes).toEqual(bytes);
  expect(r.code).toBe(0);
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
  expect(got).toEqual([]);
});

it("status_line_gives_a_large_input_whole_to_the_command_and_to_the_post", async () => {
  // Breaks if the script exits before its post has all of the input, which is more than a pipe holds.
  const { url, got } = await recordingServer();
  const big = JSON.stringify({ ...input, filler: "x".repeat(1_000_000) });
  const r = await run(url, big, ["cat"]);
  expect(r.out === big).toBe(true); // not toBe(big), which would print a megabyte
  expect(r).toMatchObject({ code: 0, lines: [] });
  expect(got).toHaveLength(1);
});

it("status_line_gives_the_command_its_words_as_they_are", async () => {
  // Breaks if the command runs through a shell, which would run or split these words.
  const { url } = await recordingServer();
  const words = ["$(id)", "`id`", "a;b", "it's", "two words", "$HOME", "*"];
  expect((await run(url, JSON.stringify(input), ["printf", "%s|", ...words])).out).toBe("$(id)|`id`|a;b|it's|two words|$HOME|*|");
});

it.each([
  ["does_not_exist",["/no/such/line"], "/no/such/line"],
  ["is_under_a_file", ["/etc/hosts/line"], "/etc/hosts/line"], // which Node throws for at once, rather than telling it later
  ["is_killed", ["sh", "-c", "kill -9 $$"], "SIGKILL"],
])("status_line_logs_one_line_and_exits_0_when_the_command_%s", async (_name, words, said) => {
  // Breaks if a wrong FUNTOWN_STATUSLINE or a crashing command fails the script, or leaves an empty line with nothing in the log to say why.
  const { url, got } = await recordingServer();
  const r = await run(url, JSON.stringify(input), words);
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
  expect(r.lines[0].message).toContain(said);
  expect(got).toHaveLength(1);
});

it("status_line_passes_on_the_line_and_exit_code_of_a_command_that_never_reads_its_input", async () => {
  // Breaks if the failed write (EPIPE) to a command that closed its stdin crashes the script.
  // The command lives on for a moment, so a script that would crash does so before the command ends.
  const { url, got } = await recordingServer();
  const big = JSON.stringify({ ...input, filler: "x".repeat(1_000_000) });
  const r = await run(url, big, ["sh", "-c", "exec 0<&-; sleep 0.3; echo line; exit 3"]);
  expect(r).toMatchObject({ code: 3, out: "line\n", lines: [] });
  expect(got).toHaveLength(1);
});

it.each([
  ["is_off", refusedUrl, 0],
  ["answers_an_error", async () => (await recordingServer(500)).url, 1],
  ["hangs", hangingServer, 1],
])("status_line_passes_on_the_commands_line_and_exit_code_when_the_server_%s", async (_name, serverUrl, logged) => {
  // Breaks if the command's result depends on the post: its line held back or blanked, or another exit code, when the post fails.
  const r = await run(await serverUrl(), JSON.stringify(input), ["sh", "-c", "echo line; exit 7"]);
  expect(r).toMatchObject({ code: 7, out: "line\n" });
  expect(r.lines).toHaveLength(logged);
});

it("status_line_hides_claudes_own_variables_from_the_command_but_its_config_folder", async () => {
  // Breaks if a `claude` the command starts acts as part of the lead, or loses the config folder or the rest of the environment.
  const { url } = await recordingServer();
  const set = { CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "x", AI_AGENT: "x", CLAUDE_CONFIG_DIR: "/made/up", COLUMNS: "123" };
  const r = await run(url, JSON.stringify(input), ["env"], { env: set });
  // Only the names set above are read, so a failure shows none of the machine's own values.
  const seen = Object.keys(set).filter((name) => r.out.split("\n").some((line) => line.startsWith(`${name}=`)));
  expect(seen).toEqual(["CLAUDE_CONFIG_DIR", "COLUMNS"]);
});

/** Loaded into the script: its `setTimeout` runs on a clock that moves only by the milliseconds each message says, and answers once moved. */
const FAKE_CLOCK = `data:text/javascript,import { mock } from "node:test";
mock.timers.enable({ apis: ["setTimeout"] });
process.on("message", (ms) => { mock.timers.tick(ms); process.send("moved"); });
`;

it("status_line_kills_a_command_at_5_s_logs_one_line_and_exits_0_though_the_commands_child_holds_its_output_open", async () => {
  // Breaks if the limit is missing or shorter, the kill can be refused (SIGTERM), or the script waits for the output to close.
  const { url } = await recordingServer();
  const program = "trap '' TERM; sleep 60 & echo $! $$ > pids; until [ -e go ]; do sleep 0.02; done; echo line; while :; do sleep 0.02; done";
  const s = startScript(url, ["sh", "-c", program], { nodeArgs: ["--import", FAKE_CLOCK] });
  const exited = new Promise((r) => s.child.on("exit", r));
  s.child.stdin!.end(JSON.stringify(input));
  await until(() => existsSync(join(s.dir, "pids")) && readFileSync(join(s.dir, "pids"), "utf8").endsWith("\n"));
  const [held, command] = readFileSync(join(s.dir, "pids"), "utf8").split(" ").map(Number);
  await s.posted();

  const moved = new Promise((r) => s.child.once("message", r));
  s.child.send(4_999);
  await moved;
  writeFileSync(join(s.dir, "go"), ""); // the command prints its line only now, so it is still running at 4,999 ms
  await until(() => s.out().toString() === "line\n");
  expect(s.lines()).toEqual([]);

  s.child.send(1);
  expect(await exited).toBe(0);
  expect(s.lines()).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
  expect(s.lines()[0].message).toContain("5 s");
  expect(alive(held)).toBe(true);
  await until(() => !alive(command));
});

it.each(["script", "group"])("status_line_cancelled_partway_stops_the_command_but_not_the_post_when_its_%s_is_signalled", async (signalled) => {
  // Breaks if a cancelled run leaves its command running without a limit, or takes the reading with it.
  const { url, got } = await recordingServer();
  const s = startScript(url, ["sh", "-c", "echo $$ > pid; exec sleep 60"]);
  const exited = new Promise((r) => s.child.on("exit", r));
  s.child.stdin!.end(JSON.stringify(input));
  await until(() => existsSync(join(s.dir, "pid")) && readFileSync(join(s.dir, "pid"), "utf8").endsWith("\n"));
  process.kill(signalled === "group" ? -s.child.pid! : s.child.pid!, "SIGTERM");
  await exited;
  await until(() => !alive(Number(readFileSync(join(s.dir, "pid"), "utf8"))));
  await s.posted();
  expect(got).toHaveLength(1);
  if (signalled === "script") expect(s.lines()).toEqual([]);
});

it("status_line_ends_with_the_command_while_its_post_still_waits_for_a_hung_server", async () => {
  // Breaks if the script waits for its post before it ends: Claude Code shows the line only then, up to 800 ms late.
  // On the stopped clock, the script's own limits can't end it first.
  const r = await run(await hangingServer(), JSON.stringify(input), ["echo", "line"], { nodeArgs: ["--import", FAKE_CLOCK] });
  expect(r.ended).toEqual(["command", "post"]);
});

it("status_line_posts_while_the_command_still_runs", async () => {
  // Breaks if the post waits for the command to end; this command ends only once the server has the event.
  const { url, got } = await recordingServer();
  const s = startScript(url, ["sh", "-c", "until [ -e posted ]; do sleep 0.02; done; echo line"]);
  s.child.stdin!.end(JSON.stringify(input));
  const closed = new Promise((r) => s.child.on("close", r));
  await s.posted();
  expect(got).toHaveLength(1);
  writeFileSync(join(s.dir, "posted"), "");
  expect(await closed).toBe(0);
  expect(s.out().toString()).toBe("line\n");
});

it.each(["SIGKILL", "SIGSTOP"])("status_line_passes_on_the_line_and_logs_one_line_when_its_post_gets_%s_before_it_has_the_input", async (signal) => {
  // Breaks if the failed write to a dead post crashes the script, a post that never reads keeps it open, or the lost reading goes unlogged.
  const { url, got } = await recordingServer();
  const s = startScript(url, ["sh", "-c", "echo line; exit 3"], { env: { POST_SIGNAL: signal } });
  const closed = new Promise((r) => s.child.on("close", r));
  s.child.stdin!.end(JSON.stringify({ ...input, filler: "x".repeat(1_000_000) }));
  const pid = join(s.dir, "post.pid");
  await until(() => existsSync(pid) && readFileSync(pid, "utf8") !== "");
  leftovers.push(Number(readFileSync(pid, "utf8")));
  expect(await closed).toBe(3);
  expect(s.out().toString()).toBe("line\n");
  expect(s.lines()).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
  expect(got).toEqual([]);
});

it("status_line_with_a_command_starts_no_posting_copy_for_an_unchanged_count_and_passes_on_the_line_and_exit_code", async () => {
  // Breaks if every refresh of an idle session starts a second Node, or the check changes what the command gives Claude Code.
  const { url, got } = await recordingServer();
  const env = { FUNTOWN_POSTED: join(realDir(), "posted.json") };
  const words = ["sh", "-c", "echo line; exit 7"];
  const first = await run(url, JSON.stringify(input), words, { env });
  expect(first).toMatchObject({ code: 7, out: "line\n", lines: [] });
  expect(first.ended).toEqual(expect.arrayContaining(["command", "post"]));

  const s = startScript(url, words, { env });
  s.child.stdin!.end(JSON.stringify(input));
  expect(await new Promise((r) => s.child.on("close", r))).toBe(7);
  expect(s.out().toString()).toBe("line\n");
  await sleep(1500); // well past the 800 ms a started copy would live at most
  expect(s.ended()).toEqual(["command"]);
  expect(got).toHaveLength(1);
  expect(s.lines()).toEqual([]);

  const next = await run(url, JSON.stringify({ ...input, prompt_cache: { requests: 8 } }), words, { env });
  expect(next).toMatchObject({ code: 7, out: "line\n", lines: [] });
  expect(got.map((g) => JSON.parse(g.body).requests)).toEqual([7, 8]);
});
