import { spawn, spawnSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, expect, it } from "vitest";
import { missingNodeLine, plistPath, plistText } from "../app/launch-agent.ts";
import { realDir, refusedUrl, runScript } from "./helpers.ts";

const HOOK = resolve(import.meta.dirname, "../hooks/funtown-hook.ts");
const event = {
  hook_event_name: "PreToolUse",
  session_id: "abc123",
  cwd: "/work/demo-app",
  transcript_path: "/work/.claude/projects/demo/abc123.jsonl",
  tool_name: "Bash",
  tool_input: { command: "npm test" },
  extra_unknown_key: { keep: ["me", 1] },
};

const input = JSON.stringify(event);

/** Starts `server` on a free loopback port and returns its URL. */
async function listen(s: Server): Promise<string> {
  server = s;
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(s.address() as { port: number }).port}`;
}

let server: Server | undefined;
afterEach(() => server?.close());

/** A loopback server answering 204 that records each request's method, path and body. */
async function captureServer() {
  const bodies: { method?: string; path?: string; body: string }[] = [];
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      bodies.push({ method: req.method, path: req.url, body });
      res.statusCode = 204;
      res.end();
    });
  });
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return { port: (server.address() as { port: number }).port, bodies };
}

it("hook_posts_the_event_unchanged_plus_a_funtown_block_to_events", async () => {
  const { port, bodies: got } = await captureServer();

  // spawnSync would block the server's event loop, so run the hook asynchronously.
  const child = spawn("node", [HOOK], {
    env: {
      ...process.env,
      FUNTOWN_TERMINAL_ONLY: undefined,
      FUNTOWN_URL: `http://127.0.0.1:${port}`,
      FUNTOWN_LOG: join(mkdtempSync(join(tmpdir(), "funtown-hook-")), "hook.log"),
      TERM_PROGRAM: "TestTerm",
    },
  });
  child.stdin.end(JSON.stringify({ ...event, hook_event_name: "Stop" }));
  const code = await new Promise((r) => child.on("close", r));

  expect(code).toBe(0);
  expect(got).toHaveLength(1);
  expect(got[0]).toMatchObject({ method: "POST", path: "/events" });
  const { funtown, ...rest } = JSON.parse(got[0].body);
  expect(rest).toEqual({ ...event, hook_event_name: "Stop" });
  const ps = spawnSync("ps", ["-o", "tty=", "-p", String(process.pid)], { encoding: "utf8" }).stdout.trim();
  expect(funtown.tty).toBe(ps === "??" ? null : ps);
  expect(funtown.term_program).toBe("TestTerm");
  expect(typeof funtown.at).toBe("number");
});

it("hook_exits_0_within_1s_prints_nothing_and_logs_nothing_when_funtown_is_not_running", async () => {
  const r = await runScript(HOOK, await refusedUrl(), input);
  expect(r).toMatchObject({ code: 0, out: "", lines: [] });
  expect(r.ms).toBeLessThan(1000);
});

it("hook_exits_0_within_1s_and_logs_post_events_when_the_server_never_replies", async () => {
  const sockets: import("node:net").Socket[] = [];
  const s = createServer(() => {
    // Accept the request and never answer.
  });
  s.on("connection", (c) => sockets.push(c));
  const url = await listen(s);

  const r = await runScript(HOOK, url, input);
  sockets.forEach((c) => c.destroy());

  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.ms).toBeLessThan(1500);
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "post /events" })]);
});

it("hook_exits_0_and_logs_post_events_with_the_status_when_the_server_answers_500", async () => {
  const url = await listen(
    createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        res.statusCode = 500;
        res.end();
      });
    }),
  );
  const r = await runScript(HOOK, url, input);
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "post /events" })]);
  expect(r.lines[0].message).toContain("500");
});

it("hook_exits_0_and_logs_post_events_when_the_server_drops_the_connection", async () => {
  const url = await listen(createServer((req) => req.socket.destroy()));
  const r = await runScript(HOOK, url, input);
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "post /events" })]);
});

it.each(["made-up {", "\"made-up\"", "null"])("hook_exits_0_logs_a_fixed_read_event_line_and_posts_nothing_when_stdin_is_%s", async (text) => {
  // Catches input that is not a JSON object crashing the hook, being posted on or logged as a failed post, or getting anything but a fixed log line.
  const { port, bodies } = await captureServer();
  const r = await runScript(HOOK, `http://127.0.0.1:${port}`, text);
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([{ source: "hook", step: "read event", message: "Error: input is not a JSON object" }]);
  expect(bodies).toEqual([]);
});

/**
 * Loaded into the hook's Node before the hook: the hook's clock stands still except where this
 * moves it. Each `execFileSync` call first appends `{ at, timeout }` (when it was asked, and the
 * timeout the hook gave it) to `$ASKS`, and each `AbortSignal.timeout` (the post's) `{ post }`, the
 * ms it was given. The first `$STILL_ANSWERED` calls are answered
 * here, "no tty, parent 99999", each taking 50 ms of that clock; every later one runs the fake
 * `ps` and takes the whole timeout it was given. So the times the hook stamps and the timeouts it
 * gives are exact, whatever the runner's speed.
 */
const STILL_CLOCK = `import cp from "node:child_process";
import { appendFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
let now = Date.now();
Date.now = () => now;
const real = cp.execFileSync;
let calls = 0;
cp.execFileSync = (file, args, options) => {
  appendFileSync(process.env.ASKS, JSON.stringify({ at: Date.now(), timeout: options?.timeout }) + "\\n");
  if (++calls > Number(process.env.STILL_ANSWERED)) {
    try {
      return real(file, args, options);
    } finally {
      now += options.timeout;
    }
  }
  now += 50;
  return "?? 99999\\n";
};
const timeout = AbortSignal.timeout;
AbortSignal.timeout = (ms) => {
  appendFileSync(process.env.ASKS, JSON.stringify({ post: ms }) + "\\n");
  return timeout(ms);
};
syncBuiltinESMExports();
`;

/**
 * Runs the hook on `hookEvent` with a fake `ps` made of the shell `psBody`, which appends a line
 * to the file named by `$PS_CALLS` on each call, and with `STILL_CLOCK` loaded before the hook when
 * `answered` (its `$STILL_ANSWERED`) is given. The server answers 204. Returns the posted body,
 * the number of `ps` calls, the asks `STILL_CLOCK` recorded (in ms) and the error-log lines.
 */
async function runWithFakePs(hookEvent: string, psBody: string, answered?: number) {
  const dir = mkdtempSync(join(tmpdir(), "funtown-fake-ps-"));
  const calls = join(dir, "calls");
  const asks = join(dir, "asks");
  const recorder = join(dir, "still-clock.mjs");
  writeFileSync(recorder, STILL_CLOCK);
  const ps = join(dir, "ps");
  // `WARM` lets one run exit at once, so macOS's first-run check of a new executable stays outside the hook's timeouts.
  writeFileSync(ps, `#!/bin/sh\n[ -n "$WARM" ] && exit 0\necho call >> "$PS_CALLS"\n${psBody}\n`);
  chmodSync(ps, 0o755);
  spawnSync(ps, { env: { WARM: "1" } });

  const { port, bodies } = await captureServer();
  const r = await runScript(HOOK, `http://127.0.0.1:${port}`, JSON.stringify({ ...event, hook_event_name: hookEvent }), {
    PATH: `${dir}:${process.env.PATH}`,
    PS_CALLS: calls,
    ASKS: asks,
    ...(answered !== undefined && { STILL_ANSWERED: String(answered), NODE_OPTIONS: `--import=${pathToFileURL(recorder).href}` }),
  });
  const psCalls = existsSync(calls) ? readFileSync(calls, "utf8").split("\n").filter(Boolean).length : 0;
  const asked = existsSync(asks) ? readFileSync(asks, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { at?: number; timeout?: number; post?: number }) : [];
  const posted = bodies[0] && { body: JSON.parse(bodies[0].body) as { funtown: { tty: string | null; at: number } } };
  return { post: posted, psCalls, asks: asked, code: r.code, lines: r.lines };
}

const TTY_ROW = "echo 'ttys009 1'";

it.each(["PreToolUse", "PostToolUse", "Notification"])("hook_posts_tty_null_on_%s_and_never_runs_ps", async (hookEvent) => {
  const r = await runWithFakePs(hookEvent, TTY_ROW);
  expect(r.code).toBe(0);
  expect(r.post.body.funtown.tty).toBeNull();
  expect(r.psCalls).toBe(0);
});

it.each(["SessionStart", "UserPromptSubmit", "Stop"])("hook_looks_the_tty_up_on_%s_and_posts_it", async (hookEvent) => {
  const r = await runWithFakePs(hookEvent, TTY_ROW);
  expect(r.post.body.funtown.tty).toBe("ttys009");
  expect(r.psCalls).toBe(1);
});

it("hook_ends_the_tty_walk_within_about_200_ms_of_a_hanging_ps_logs_find_tty_and_still_posts", async () => {
  // On `STILL_CLOCK`'s clock the one call, the fake `ps` on the PATH, hangs until its timeout ends it,
  // which takes all 200 ms. The hook must give it exactly the cap from the walk's start and the post
  // the 600 ms left, and stamp `at` before the walk: stamped after it, `at` would be 200 ms later.
  const r = await runWithFakePs("Stop", "exec sleep 2", 0);
  expect(r.post.body.funtown.tty).toBeNull();
  expect(r.asks).toEqual([{ at: r.post.body.funtown.at, timeout: 200 }, { post: 600 }]);
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "find tty" })]);
});

it("hook_gives_each_ps_only_what_is_left_of_the_200_ms_cap_so_the_post_keeps_600_ms", async () => {
  // On `STILL_CLOCK`'s clock the first call answers "no tty" after 50 ms and the second, the fake
  // `ps` on the PATH, hangs until its timeout ends it. Each call must end by the same moment, 200 ms after the
  // walk began (`at`), so the post keeps the rest: the second gets 150 ms, where a fresh cap would give 200.
  const r = await runWithFakePs("Stop", "exec sleep 2", 1);
  expect(r.post.body.funtown.tty).toBeNull();
  const { at } = r.post.body.funtown;
  expect(r.asks).toEqual([{ at, timeout: 200 }, { at: at + 50, timeout: 150 }, { post: 600 }]);
  expect(r.lines).toEqual([expect.objectContaining({ step: "find tty" })]);
});

/**
 * Runs the hook on a `hookEvent` of `source` against `url` with HOME in a fresh temp folder,
 * which holds a plist naming `node` and `checkout` when `plist` is given. Returns the exit
 * code and the error-log lines.
 */
async function runWithPlist(hookEvent: string, url: string, plist?: { node: string; checkout: string }, source = "startup") {
  const home = realDir();
  if (plist) {
    const path = plistPath(home);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, plistText({ ...plist, env: {}, log: join(home, "server.log") }));
  }
  const { code, lines } = await runScript(HOOK, url, JSON.stringify({ ...event, hook_event_name: hookEvent, source }), { HOME: home });
  return { code, lines };
}

const GONE = { node: "/gone/node-v1/bin/node", checkout: "/work/funtown" };

it("hook_names_the_fix_once_on_a_refused_session_start_when_the_plists_node_is_gone", async () => {
  const r = await runWithPlist("SessionStart", await refusedUrl(), GONE);
  expect(r.code).toBe(0);
  expect(r.lines).toEqual([{ source: "hook", step: "background-server", message: missingNodeLine(GONE.node, GONE.checkout) }]);
});

it("hook_names_the_fix_on_a_refused_session_start_with_source_resume_too", async () => {
  const r = await runWithPlist("SessionStart", await refusedUrl(), GONE, "resume");
  expect(r.lines).toEqual([{ source: "hook", step: "background-server", message: missingNodeLine(GONE.node, GONE.checkout) }]);
});

it.each(["compact", "clear"])("hook_adds_no_line_on_a_refused_session_start_with_source_%s", async (source) => {
  const r = await runWithPlist("SessionStart", await refusedUrl(), GONE, source);
  expect(r).toEqual({ code: 0, lines: [] });
});

it("hook_logs_a_plist_it_cannot_read_as_a_background_server_line_and_still_exits_0", async () => {
  const home = realDir();
  // A folder where the plist should be: unreadable, and not a missing file.
  mkdirSync(plistPath(home), { recursive: true });
  const input = JSON.stringify({ ...event, hook_event_name: "SessionStart", source: "startup" });
  const r = await runScript(HOOK, await refusedUrl(), input, { HOME: home });
  expect(r.code).toBe(0);
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "background-server" })]);
  expect(r.lines[0].message).toContain("EISDIR");
});

it.each([
  ["SessionStart", "the plist's node is present", { node: process.execPath, checkout: "/work/funtown" }],
  ["SessionStart", "there is no plist", undefined],
  ["PreToolUse", "the plist's node is gone", GONE],
])("hook_adds_no_line_on_a_refused_%s_when_%s", async (hookEvent, _why, plist) => {
  const r = await runWithPlist(hookEvent, await refusedUrl(), plist);
  expect(r).toEqual({ code: 0, lines: [] });
});

it("hook_adds_no_line_on_a_session_start_that_reaches_a_listening_server", async () => {
  const { port } = await captureServer();
  const r = await runWithPlist("SessionStart", `http://127.0.0.1:${port}`, GONE);
  expect(r).toEqual({ code: 0, lines: [] });
});

/** Runs a copy of the hook that has `server/` but no `app/`, on `hookEvent` against `url`. */
async function runWithoutApp(hookEvent: string, url: string) {
  const root = resolve(import.meta.dirname, "..");
  const copy = realDir();
  for (const part of ["hooks", "server"]) cpSync(join(root, part), join(copy, part), { recursive: true });
  const input = JSON.stringify({ ...event, hook_event_name: hookEvent, source: "startup" });
  const { code, lines } = await runScript(join(copy, "hooks", "funtown-hook.ts"), url, input, { HOME: join(copy, "home") });
  return { code, lines };
}

it("hook_posts_and_exits_0_from_a_checkout_without_app", async () => {
  const { port, bodies } = await captureServer();
  const r = await runWithoutApp("PreToolUse", `http://127.0.0.1:${port}`);
  expect(r).toEqual({ code: 0, lines: [] });
  expect(bodies).toHaveLength(1);
});

it("hook_exits_0_on_a_refused_session_start_from_a_checkout_without_app", async () => {
  const r = await runWithoutApp("SessionStart", await refusedUrl());
  expect(r).toEqual({ code: 0, lines: [] });
});

it.each([
  ["1", true],
  [undefined, undefined],
  ["", undefined],
  ["0", undefined],
  ["true", undefined],
])("hook_posts_funtown_terminal_only_for_the_variable_%j_as_%j", async (value, posted) => {
  const { port, bodies: got } = await captureServer();
  const r = await runScript(HOOK, `http://127.0.0.1:${port}`, input, { FUNTOWN_TERMINAL_ONLY: value });
  expect(r.code).toBe(0);
  const { funtown } = JSON.parse(got[0].body);
  expect(funtown.terminal_only).toBe(posted);
  expect("terminal_only" in funtown).toBe(posted === true);
});
