import { spawn } from "node:child_process";
import { createServer, type RequestListener, type Server } from "node:http";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach } from "vitest";
import { errorLines, realDir, until } from "./helpers.ts";

const SCRIPT = resolve(import.meta.dirname, "../hooks/funtown-status-line.ts");

/** A status line input shaped like Claude Code's, with every field the script must not send. Values are made up. */
export const input = {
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
export const leftovers: number[] = [];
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

/** A loopback server that answers with `answer` and closes after the test; gives its URL. */
export async function serve(answer: RequestListener) {
  server = createServer(answer);
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

/** A loopback server that answers `status` (204 by default) and records each request's method, path and body. */
export async function recordingServer(status = 204) {
  const got: { method?: string; path?: string; body: string }[] = [];
  const url = await serve((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      got.push({ method: req.method, path: req.url, body });
      res.statusCode = status;
      res.end();
    });
  });
  return { url, got };
}

/** A loopback server that takes a request and never answers; gives its URL. */
export const hangingServer = () => serve(() => {});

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
 * temp folder `dir` (also the command's working folder), its posted-counts file there too
 * (`posted.json`) and a `ps` on the PATH that leaves a marker when run. `env` adds variables and `nodeArgs` goes to the script's own Node.
 */
export function startScript(url: string, words: string[], { env = {}, nodeArgs = [] }: { env?: NodeJS.ProcessEnv; nodeArgs?: string[] } = {}) {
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
      ...OWN_ENV, PATH: `${bin}:${process.env.PATH}`, FUNTOWN_URL: url, FUNTOWN_LOG: log, FUNTOWN_POSTED: join(dir, "posted.json"),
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
export async function run(url: string, stdin: string | Buffer, words: string[] = [], more: Parameters<typeof startScript>[2] = {}) {
  const s = startScript(url, words, more);
  const t0 = Date.now();
  s.child.stdin!.on("error", () => {}); // a script that fails before reading shows in the exit code
  s.child.stdin!.end(stdin);
  const code = await new Promise((r) => s.child.on("close", r));
  const ms = Date.now() - t0;
  await s.posted();
  return { code, out: s.out().toString(), bytes: s.out(), ms, lines: s.lines(), psRan: s.psRan(), ended: s.ended() };
}
