import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { chmodSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { errorLines, realDir, refusedUrl } from "./helpers.ts";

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
afterEach(() => server?.close());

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

/**
 * Runs the script against `url` with `stdin`, its log in a fresh temp folder and a `ps` on the
 * PATH that leaves a marker when run; resolves with exit code, stdout, run time, log lines and
 * whether `ps` ran.
 */
async function run(url: string, stdin: string) {
  const dir = realDir();
  const bin = mkdtempSync(join(tmpdir(), "funtown-spy-ps-"));
  writeFileSync(join(bin, "ps"), `#!/bin/sh\ntouch '${join(dir, "ps-ran")}'\necho '?? 1'\n`);
  chmodSync(join(bin, "ps"), 0o755);
  const log = join(dir, "errors.log");
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, FUNTOWN_URL: url, FUNTOWN_LOG: log };
  const t0 = Date.now();
  // Asynchronous, as spawnSync would block a test server's event loop.
  const child = spawn(process.execPath, [SCRIPT], { env });
  let out = "";
  child.stdout.on("data", (c) => (out += c));
  child.stdin.end(stdin);
  const code = await new Promise((r) => child.on("close", r));
  return { code, out, ms: Date.now() - t0, lines: errorLines(log), psRan: existsSync(join(dir, "ps-ran")) };
}

it("status_line_posts_only_the_event_name_the_session_the_two_windows_and_the_request_count", async () => {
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
  });
});

it("status_line_leaves_out_what_claude_code_leaves_out", async () => {
  // Breaks if an absent window or count is sent as null, 0 or an empty object, which the server would read as a value.
  const { url, got } = await recordingServer();
  const bare = { session_id: "s", prompt_cache: { warm: true } };
  await run(url, JSON.stringify(bare));
  const oneWindow = { session_id: "s", rate_limits: { five_hour: { used_percentage: 5 } }, prompt_cache: { requests: 0 } };
  await run(url, JSON.stringify(oneWindow));
  expect(got.map((g) => JSON.parse(g.body))).toEqual([
    { hook_event_name: "StatusLine", session_id: "s" },
    { hook_event_name: "StatusLine", session_id: "s", rate_limits: { five_hour: { used_percentage: 5 } }, requests: 0 },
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
  const sockets: import("node:net").Socket[] = [];
  server = createServer(() => {
    // Accept the request and never answer.
  });
  server.on("connection", (c) => sockets.push(c));
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  const r = await run(`http://127.0.0.1:${(server.address() as { port: number }).port}`, JSON.stringify(input));
  sockets.forEach((c) => c.destroy());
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

it("status_line_logs_one_line_and_posts_nothing_when_the_input_is_not_json", async () => {
  // Breaks if garbage on stdin crashes the script (a non-zero exit) or is posted on.
  const { url, got } = await recordingServer();
  for (const text of ["not json {", "null"]) {
    const r = await run(url, text);
    expect(r).toMatchObject({ code: 0, out: "" });
    expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
  }
  expect(got).toEqual([]);
});
