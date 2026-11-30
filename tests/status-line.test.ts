import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, expect, it } from "vitest";
import { alive, errorLines, realDir, refusedUrl, until } from "./helpers.ts";

const SCRIPT = resolve(import.meta.dirname, "../hooks/funtown-status-line.ts");

/** A status line input shaped like Claude Code's, with every field the script must not send. Values are made up. */
const input = {
  session_id: "sess-1",
  transcript_path: "/work/.claude/projects/demo/sess-1.jsonl",
  cwd: "/work/demo-app",
  session_name: "my-secret-name",
  model: { id: "model-x", display_name: "Model X" },
  workspace: { current_dir: "/work/demo-app", project_dir: "/work/demo-app", repo: { host: "github.com", owner: "someone", name: "demo-app" } },
  version: "9.9.9",
  cost: { total_cost_usd: 1.23, total_duration_ms: 5000 },
  context_window: { used_percentage: 12 },
  prompt_cache: { warm: true, ttl: "5m", requests: 7, misses: 1, hit_ratio: 0.9 },
  rate_limits: {
    five_hour: { used_percentage: 41, resets_at: 1_900_000_000, extra: "x" },
    seven_day: { used_percentage: 12, resets_at: 1_900_500_000, extra: "y" },
    other_window: { used_percentage: 99, resets_at: 1 },
  },
};

let server: Server | undefined;
/** The processes a test must not leave behind, by pid; a negative pid is a whole group, as `kill` takes it. */
const leftovers: number[] = [];
afterEach(() => {
  server?.close();
  server?.closeAllConnections();
  for (const pid of leftovers.splice(0)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // It has already ended.
    }
  }
});

/** A loopback server that answers `status` (204 by default) and records each request's method, path and body. */
async function recordingServer(status = 204) {
  const got: { method?: string; path?: string; body: string }[] = [];
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      got.push({ method: req.method, path: req.url, body });
      res.statusCode = status;
      res.end();
    });
  });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, got };
}

/** A loopback server that takes a request and never answers; gives its URL. */
async function hangingServer() {
  server = createServer(() => {});
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

/**
 * Loaded into every Node process of a run: as one that runs the script exits, its role goes on
 * a line of the `ENDED` file. With `POST_SIGNAL` set, the one that posts writes its pid to
 * `post.pid` as it starts and sends itself that signal.
 */
const RECORD_END = `import { appendFileSync } from "node:fs";
const role = process.argv.length > 2 ? "command" : "post";
if (role === "post" && process.env.POST_SIGNAL) {
  appendFileSync("post.pid", String(process.pid));
  process.kill(process.pid, process.env.POST_SIGNAL);
}
process.on("exit", () => appendFileSync(process.env.ENDED, role + "\\n"));
`;

/** This process's environment without Claude Code's own variables: some hold secrets, which a failed test would print. */
const OWN_ENV = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDE|AI_AGENT)/.test(name)));

/**
 * Starts the script against `url` with the `words` of the user's command, its log in a fresh
 * temp folder `dir` (also the command's working folder) and a `ps` on the PATH that leaves a
 * marker when run. `env` adds variables and `nodeArgs` goes to the script's own Node.
 */
function startScript(url: string, words: string[], { env = {}, nodeArgs = [] }: { env?: NodeJS.ProcessEnv; nodeArgs?: string[] } = {}) {
  const dir = realDir();
  const bin = mkdtempSync(join(tmpdir(), "funtown-spy-ps-"));
  writeFileSync(join(bin, "ps"), `#!/bin/sh\ntouch '${join(dir, "ps-ran")}'\necho '?? 1'\n`);
  chmodSync(join(bin, "ps"), 0o755);
  const log = join(dir, "errors.log");
  const ended = join(dir, "ended");
  const recordEnd = join(dir, "record-end.mjs");
  writeFileSync(recordEnd, RECORD_END);
  // Asynchronous, as spawnSync would block a test server's event loop. Its own process group, as one test signals the group.
  const child = spawn(process.execPath, [...nodeArgs, SCRIPT, ...words], {
    cwd: dir,
    detached: true,
    stdio: ["pipe", "pipe", "inherit", "ipc"],
    env: {
      ...OWN_ENV, PATH: `${bin}:${process.env.PATH}`, FUNTOWN_URL: url, FUNTOWN_LOG: log,
      ENDED: ended, NODE_OPTIONS: `--import=${pathToFileURL(recordEnd).href}`, ...env,
    },
  });
  leftovers.push(-child.pid!);
  const chunks: Buffer[] = [];
  child.stdout!.on("data", (c: Buffer) => chunks.push(c));
  /** The roles of the run's processes ("command" ran the user's command, "post" posted) that have exited, first to last. */
  const roles = () => (existsSync(ended) ? readFileSync(ended, "utf8").split("\n").filter(Boolean) : []);
  return {
    child,
    dir,
    out: () => Buffer.concat(chunks),
    lines: () => errorLines(log),
    ended: roles,
    /** Resolves once the process that posts has exited, so it writes nothing more to the log or `dir`. */
    posted: () => until(() => roles().includes("post")),
    psRan: () => existsSync(join(dir, "ps-ran")),
  };
}

/**
 * Runs the script with `stdin` to its end, and to the end of its post; resolves with exit code,
 * stdout (as text and as `bytes`), the script's run time, log lines, whether `ps` ran and the
 * roles of its processes in the order they ended.
 */
async function run(url: string, stdin: string | Buffer, words: string[] = [], more: Parameters<typeof startScript>[2] = {}) {
  const s = startScript(url, words, more);
  const t0 = Date.now();
  s.child.stdin!.on("error", () => {}); // a script that fails before reading shows in the exit code
  s.child.stdin!.end(stdin);
  const code = await new Promise((r) => s.child.on("close", r));
  const ms = Date.now() - t0;
  await s.posted();
  return { code, out: s.out().toString(), bytes: s.out(), ms, lines: s.lines(), psRan: s.psRan(), ended: s.ended() };
}

/** Loaded into the script's own Node (not its poster's): the script's clock is `start` ms when first read, and 1 ms more at each read after. */
const startingAt = (start: number) => ({ nodeArgs: ["--import", `data:text/javascript,let t=${start};Date.now=()=>t++;`] });

it("status_line_posts_only_the_event_name_the_session_the_two_windows_the_request_count_and_its_start_time", async () => {
  // Breaks if a path, a name, the cost or another window leaves the script, or the count is read from the wrong field.
  const { url, got } = await recordingServer();
  const r = await run(url, JSON.stringify(input));
  expect(r).toMatchObject({ code: 0, out: "", lines: [] });
  expect(got).toHaveLength(1);
  expect(got[0]).toMatchObject({ method: "POST", path: "/events" });
  expect(JSON.parse(got[0].body)).toEqual({
    hook_event_name: "StatusLine",
    session_id: "sess-1",
    rate_limits: {
      five_hour: { used_percentage: 41, resets_at: 1_900_000_000 },
      seven_day: { used_percentage: 12, resets_at: 1_900_500_000 },
    },
    requests: 7,
    funtown: { at: expect.any(Number) },
  });
});

it.each([["without_a_command", []], ["with_a_command", ["cat"]]])("status_line_%s_posts_the_time_its_first_process_started", async (_name, words) => {
  // Breaks if `at` is the time of the post, or of the process that posts: the server would then keep a late post over a newer one.
  const { url, got } = await recordingServer();
  const start = Date.now() + 60_000;
  expect(await run(url, JSON.stringify(input), words, startingAt(start))).toMatchObject({ code: 0, lines: [] });
  expect(got.map((g) => JSON.parse(g.body).funtown)).toEqual([{ at: start }]);
});

it("status_line_counts_the_posts_800_ms_from_its_first_process_start_also_when_another_process_posts", async () => {
  // Breaks if the process that posts starts its own 800 ms: it would still be waiting for this server, which answers after 300 ms.
  server = createServer((_req, res) => void setTimeout(() => res.writeHead(204).end(), 300));
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const r = await run(url, JSON.stringify(input), ["echo", "line"], startingAt(Date.now() - 10_000));
  expect(r).toMatchObject({ code: 0, out: "line\n" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line", message: expect.stringContaining("timeout") })]);
});

it("status_line_leaves_out_what_claude_code_leaves_out", async () => {
  // Breaks if an absent window or count is sent as null, 0 or an empty object, which the server would read as a value.
  const { url, got } = await recordingServer();
  const bare = { session_id: "s", prompt_cache: { warm: true } };
  await run(url, JSON.stringify(bare));
  const oneWindow = { session_id: "s", rate_limits: { five_hour: { used_percentage: 5 } }, prompt_cache: { requests: 0 } };
  await run(url, JSON.stringify(oneWindow));
  const funtown = { at: expect.any(Number) };
  expect(got.map((g) => JSON.parse(g.body))).toEqual([
    { hook_event_name: "StatusLine", session_id: "s", funtown },
    { hook_event_name: "StatusLine", session_id: "s", rate_limits: { five_hour: { used_percentage: 5 } }, requests: 0, funtown },
  ]);
});

it("status_line_never_looks_up_the_tty", async () => {
  // Breaks if the script copies the hook's `ps` walk, which costs time inside the 800 ms deadline for a field it doesn't send.
  const { url } = await recordingServer();
  expect((await run(url, JSON.stringify(input))).psRan).toBe(false);
});

it("status_line_prints_nothing_exits_0_and_logs_nothing_when_funtown_is_not_running", async () => {
  // Breaks if a lead's status line shows or logs an error each time the server is off.
  const r = await run(await refusedUrl(), JSON.stringify(input));
  expect(r).toMatchObject({ code: 0, out: "", lines: [] });
  expect(r.ms).toBeLessThan(1000);
});

it("status_line_logs_one_line_and_prints_nothing_when_the_server_never_replies", async () => {
  // Breaks if a hung server holds the status line past the 800 ms deadline, or the failure goes unlogged.
  const r = await run(await hangingServer(), JSON.stringify(input));
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.ms).toBeLessThan(1500);
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
});

it("status_line_logs_one_line_with_the_status_when_the_server_answers_an_error", async () => {
  // Breaks if a rejected event is dropped without a trace.
  const { url } = await recordingServer(500);
  const r = await run(url, JSON.stringify(input));
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
  expect(r.lines[0].message).toContain("500");
});

it("status_line_logs_one_line_and_posts_nothing_when_the_input_is_not_a_json_object", async () => {
  // Breaks if garbage on stdin crashes the script (a non-zero exit), is posted on or gets anything but a fixed log line.
  const { url, got } = await recordingServer();
  for (const text of ["made-up {", "\"made-up\"", "null"]) {
    const r = await run(url, text);
    expect(r).toMatchObject({ code: 0, out: "" });
    expect(r.lines).toEqual([{ source: "hook", step: "status line", message: "Error: input is not a JSON object" }]);
  }
  expect(got).toEqual([]);
});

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
