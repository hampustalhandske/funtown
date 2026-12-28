import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach } from "vitest";
import WebSocket from "ws";
import { readFrames } from "../app/stream.ts";
import { startServer } from "../server/app.ts";
import { FakeClaude } from "./fake-claude.ts";
import { freePort } from "./ports.ts";
import { removeFolder } from "./remove-folder.ts";
import type { Card, House, Town } from "../server/types.ts";

export type Json = Record<string, unknown>;

type Server = Awaited<ReturnType<typeof startServer>> & { fake: FakeClaude };
type StartOptions = Omit<Parameters<typeof startServer>[0], "port" | "claude"> & { port?: number };
const open: Server[] = [];
const fakes: FakeClaude[] = [];
const dirs: string[] = [];
const holds: AbortController[] = [];
const sockets: WebSocket[] = [];
const children: ChildProcess[] = [];

/** Sets the variables a real terminal gives the server, runs `body`, and puts the old values back. */
export async function inTerminal(body: () => Promise<void>): Promise<void> {
  const set = {
    TERM: "screen", COLORTERM: "24bit", TERM_PROGRAM: "iTerm.app", TERM_PROGRAM_VERSION: "3.5", TERM_SESSION_ID: "w0t0p0",
    LC_TERMINAL: "iTerm2", LC_TERMINAL_VERSION: "3.5", TMUX: "/tmp/tmux-1/default,1,0", TMUX_PANE: "%1", STY: "123.pts-0",
    VTE_VERSION: "7000", WT_SESSION: "abc", TERMINAL_EMULATOR: "JetBrains", ITERM_SESSION_ID: "w0t0p0", KITTY_WINDOW_ID: "1",
    GHOSTTY_RESOURCES_DIR: "/x", WEZTERM_PANE: "1", ALACRITTY_LOG: "/x", KONSOLE_VERSION: "1",
  };
  const before = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
  Object.assign(process.env, set);
  try {
    await body();
  } finally {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

/** A folder that exists, with symlinks resolved so a child process reports the same path. */
export function realDir(): string {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "funtown-proj-")));
  dirs.push(d);
  return d;
}

/**
 * Copies one part of this checkout (`app`, `hooks`, a file) to the same name under `to`, leaving out the Mac app's
 * own dependencies and packed build, which are hundreds of MB and no part of the server or the hooks.
 */
export function copyFromCheckout(part: string, to: string): void {
  const root = join(import.meta.dirname, "..");
  const skipped = new Set([join(root, "app", "node_modules"), join(root, "app", "out")]);
  cpSync(join(root, part), join(to, part), { recursive: true, filter: (from) => !skipped.has(from) });
}

/** A fake `claude` removed after the test. */
export function fakeClaude(): FakeClaude {
  const f = FakeClaude.create();
  fakes.push(f);
  return f;
}

/** A minimal built page in a fresh temp folder, so served-page tests do not depend on `vite build`. */
function minimalPage(): string {
  const page = mkdtempSync(join(tmpdir(), "funtown-page-"));
  dirs.push(page);
  writeFileSync(join(page, "index.html"), "<!doctype html><html><head><title>t</title></head><body></body></html>");
  return page;
}

/**
 * Starts a server on a free port (or `port`) with a fake `claude` (never the real one), also used as its
 * `gh` unless one is given, polling every `pollMs` (default 100). `fake.list(...)` steers what it
 * lists, `fake.prs(...)` the PRs; with a long `pollMs`, list on a `fake` passed in, before the
 * start, or the first poll may read the list before it is written. Closed after each test.
 */
export async function start(opts: StartOptions & { fake?: FakeClaude } = {}): Promise<Server> {
  const { fake = fakeClaude(), ...rest } = opts;
  const starts = join(realDir(), "starts.jsonl");
  const s = await startServer({ port: 0, pollMs: 100, distDir: minimalPage(), gh: fake.path, shell: fake.shell, starts, ...rest, claude: fake.path });
  const server = { ...s, fake };
  open.push(server);
  return server;
}
afterEach(async () => {
  for (const h of holds.splice(0)) h.abort();
  for (const w of sockets.splice(0)) w.terminate();
  for (const c of children.splice(0)) if (c.exitCode === null && c.signalCode === null) c.kill("SIGKILL");
  await Promise.all(open.splice(0).map((s) => s.close()));
  for (const f of fakes.splice(0)) f.dispose();
  for (const d of dirs.splice(0)) removeFolder(d);
});

/** The token the server put in the served page. */
export async function tokenOf(url: string): Promise<string> {
  const html = await (await fetch(`${url}/`)).text();
  const m = /<meta name="funtown-token" content="([0-9a-f]+)"/.exec(html);
  if (!m) throw new Error("the served page has no funtown-token meta tag");
  return m[1];
}

export { checkRun, checkRunAt, listed, listedBg, merged, pr, statusContext } from "./fake-claude.ts";

/** The text of each request in what an `attach` received: a bracketed paste followed by `\r`. */
export const pastes = (input: string) => [...input.matchAll(/\x1b\[200~([\s\S]*?)\x1b\[201~\r/g)].map((m) => m[1]);

/** The house whose folder is `cwd`, if the town has one. */
export const houseAt = (t: Town, cwd: string) => t.houses.find((h) => h.cwd === cwd);

/** Resolves once `ok()` holds, polling every 20 ms; throws after `ms`. */
export async function until(ok: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error("condition never held");
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** Posts one hook event to a running server and returns the HTTP status. */
export async function post(url: string, event: Json, headers: Record<string, string> = {}): Promise<number> {
  const res = await fetch(`${url}/events`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(event),
  });
  return res.status;
}

/** POSTs a hook payload to /hold; `reply` settles when the server answers, `abort` closes the request (at the latest after the test). */
export function hold(url: string, payload: Json, headers: Record<string, string> = {}) {
  const ctl = new AbortController();
  holds.push(ctl);
  const reply = fetch(`${url}/hold`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(payload),
    signal: ctl.signal,
  });
  reply.catch(() => {});
  return { reply, abort: () => ctl.abort() };
}

/** Opens GET /stream and resolves with the first Town state satisfying `ok`, or rejects after `ms`. */
export async function townWhere(url: string, ok: (t: Town) => boolean, ms = 3000): Promise<Town> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  let last: Town | undefined;
  try {
    const res = await fetch(`${url}/stream`, { signal: ctl.signal });
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const frames = buf.split("\n\n");
      buf = frames.pop()!;
      for (const f of frames) {
        if (!f.includes("event: state")) continue;
        const data = f.split("\n").find((l) => l.startsWith("data:"))!.slice(5).trim();
        last = JSON.parse(data) as Town;
        if (ok(last)) return last;
      }
    }
  } catch (e) {
    if (!ctl.signal.aborted) throw e;
  } finally {
    clearTimeout(timer);
    ctl.abort();
  }
  throw new Error(`town never matched; last state: ${JSON.stringify(last)}`);
}

export const leadsOf = (t: Town) => t.houses.flatMap((h) => h.leads);

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The first lead of the first Town state in which `ok(firstLead)` holds. */
export const leadWhere = async (url: string, ok: (l: ReturnType<typeof leadsOf>[number]) => boolean) =>
  leadsOf(await townWhere(url, (t) => ok(leadsOf(t)[0])))[0];

export const CWD = "/work/demo-app";
let clock = Date.now();
/** A hook event for `session` in CWD whose `funtown.at` is strictly later than any made before. */
export const ev = (name: string, extra: Json = {}, session = "s1") => ({
  hook_event_name: name,
  session_id: session,
  cwd: CWD,
  funtown: { tty: "ttys009", term_program: "TestTerm", at: (clock = Math.max(clock + 1, Date.now())) },
  ...extra,
});

/** A hook event for `session` in CWD at the given `funtown.at`, with no tty. */
export const evAt = (name: string, at: number, extra: Json = {}, session = "s1") => ({
  hook_event_name: name,
  session_id: session,
  cwd: CWD,
  funtown: { at },
  ...extra,
});

/** Keeps a /stream open for the rest of the test, as an open page does. */
export function connectPage(url: string): void {
  const ctl = new AbortController();
  holds.push(ctl);
  fetch(`${url}/stream`, { signal: ctl.signal }).then((r) => r.body!.pipeTo(new WritableStream())).catch(() => {});
}

/** Every State frame the server sends from now on, as a list that grows until the test ends. */
export function frames(s: { url: string }): Town[] {
  const seen: Town[] = [];
  const ctl = new AbortController();
  holds.push(ctl);
  void fetch(`${s.url}/stream`, { signal: ctl.signal })
    .then(async (res) => {
      let rest = "";
      for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) {
        const read = readFrames(rest, chunk);
        rest = read.rest;
        seen.push(...read.states);
      }
    })
    .catch(() => {});
  return seen;
}

/** The open cards of the first Town state in which `ok(cards)` holds. */
export const cardsWhere = async (url: string, ok: (c: Card[]) => boolean) => (await townWhere(url, (t) => ok(t.cards))).cards;

/** Holds `payload`, waits for its card and returns the card, the pending reply and `abort`; earlier holds stay open, so the newest card is this one. */
export async function held(s: { url: string }, payload: Json) {
  const before = (await cardsWhere(s.url, () => true)).length;
  const h = hold(s.url, payload);
  const cards = await cardsWhere(s.url, (c) => c.length === before + 1);
  return { card: cards[cards.length - 1], reply: h.reply, abort: h.abort };
}

export type ErrorLine = { source: string; step: string; message: string };
const ERROR_LINE = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z) (hook|hold|server) (.+?): (.*)$/;

/**
 * The lines of the error log at `path` (none when the file doesn't exist), each split into
 * source, step and message. Throws on a line that is not `<ISO time> <source> <step>: <message>`.
 */
export function errorLines(path: string): ErrorLine[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => {
    const m = ERROR_LINE.exec(line);
    if (!m || new Date(m[1]).toISOString() !== m[1]) throw new Error(`not an error-log line: ${JSON.stringify(line)}`);
    return { source: m[2], step: m[3], message: m[4] };
  });
}

/** The JSON lines of the file at `path`, parsed (none when the file doesn't exist). */
export function jsonLines<T = Json>(path: string): T[] {
  return existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as T) : [];
}

let fakePsDir: string | undefined;

/**
 * A folder holding a `ps` that answers at once "no tty, parent 1", made once per test worker
 * in the run's temp folder. It is run once here, so macOS's first-run check of a new
 * executable (about a second) never lands inside a hook's 300 ms ps timeout.
 */
function fakePs(): string {
  if (!fakePsDir) {
    fakePsDir = mkdtempSync(join(tmpdir(), "funtown-fake-ps-"));
    const ps = join(fakePsDir, "ps");
    writeFileSync(ps, "#!/bin/sh\necho '?? 1'\n");
    chmodSync(ps, 0o755);
    execFileSync(ps);
  }
  return fakePsDir;
}

/**
 * Runs the hook `script` against `url` with `input` on stdin and its error log in a fresh temp
 * folder; resolves with its exit code, stdout, run time and error-log lines. Its tty lookup
 * uses the fake `ps`, so how fast the machine's own `ps` is never adds a line. `extra` is
 * added to its environment (HOME, say).
 */
export async function runScript(script: string, url: string, input: string, extra: NodeJS.ProcessEnv = {}) {
  const log = join(realDir(), "errors.log");
  // Never inherits the variable, so the suite gives the same result when it is run from a terminal-only session.
  const env = { ...process.env, FUNTOWN_TERMINAL_ONLY: undefined, PATH: `${fakePs()}:${process.env.PATH}`, ...extra, FUNTOWN_URL: url, FUNTOWN_LOG: log };
  const t0 = Date.now();
  // Asynchronous, as spawnSync would block a test server's event loop.
  const child = spawn(process.execPath, [script], { env });
  let out = "";
  child.stdout.on("data", (c) => (out += c));
  child.stdin.end(input);
  const code = await new Promise((r) => child.on("close", r));
  return { code, out, ms: Date.now() - t0, lines: errorLines(log) };
}

/**
 * Paths and env for one `node server/main.ts` child: every Funtown file, and HOME, in a fresh
 * temp folder, a fake `claude` that is also its `gh`, and port 0.
 */
export function mainEnv() {
  const dir = realDir();
  const fake = fakeClaude();
  const paths = {
    log: join(dir, "errors.log"), run: join(dir, "running.json"), switches: join(dir, "switches.jsonl"),
    home: join(dir, "home"), steward: join(dir, "steward"),
  };
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: paths.home,
    FUNTOWN_PORT: "0",
    FUNTOWN_CLAUDE: fake.path,
    FUNTOWN_GH: fake.path,
    FUNTOWN_STEWARD: paths.steward,
    FUNTOWN_LOG: paths.log,
    FUNTOWN_RUN: paths.run,
    FUNTOWN_SWITCHES: paths.switches,
    FUNTOWN_ANSWERS: join(dir, "answers.jsonl"),
    FUNTOWN_JOURNAL: join(dir, "journal.jsonl"),
    FUNTOWN_STARTS: join(dir, "starts.jsonl"),
  };
  return { dir, ...paths, env, fake };
}

/**
 * Starts `node [...nodeArgs] script` with `env` (in `cwd` when given), killed after the test.
 * `exited` resolves with how it ended, `running` once it says it is running, `url` is the
 * address it says it runs at, `output` all it printed.
 */
export function startMain(script: string, env: NodeJS.ProcessEnv, { nodeArgs = [], cwd }: { nodeArgs?: string[]; cwd?: string } = {}) {
  const child = spawn(process.execPath, [...nodeArgs, script], { env, cwd });
  children.push(child);
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((r) => child.on("exit", (code, signal) => r({ code, signal })));
  const running = () => until(() => output.includes("running at"), 10_000);
  const url = () => /running at (\S+)/.exec(output)![1];
  return { child, exited, running, url, output: () => output };
}

/**
 * Node arguments that load a module in `dir` which runs `fail` (a statement) 100 ms after the
 * server prints that it is running; by default it throws.
 */
export function crashArgs(dir: string, fail = 'throw new Error("boom-after-start")'): string[] {
  const module = join(dir, "fails-after-start.mjs");
  writeFileSync(
    module,
    `const write = process.stdout.write.bind(process.stdout);\n` +
      `process.stdout.write = (chunk, ...rest) => {\n` +
      `  if (String(chunk).includes("running at")) setTimeout(() => { ${fail}; }, 100);\n` +
      `  return write(chunk, ...rest);\n` +
      `};\n`,
  );
  return ["--import", pathToFileURL(module).href];
}

/** The hook commands of the `settings.json` at `path`. */
export const commandsIn = (path: string) =>
  Object.values((JSON.parse(readFileSync(path, "utf8")) as { hooks: Record<string, { hooks: { command: string }[] }[]> }).hooks)
    .flatMap((groups) => groups.flatMap((g) => g.hooks.map((h) => h.command)));

/** A loopback URL with no listener: a free port, closed again, so a connection to it is refused. */
export async function refusedUrl(): Promise<string> {
  return `http://127.0.0.1:${await freePort()}`;
}

/** POSTs JSON to `path` as the page would: its Origin and token, unless `headers` replaces them. */
export async function postPage(s: { url: string }, path: string, body: unknown, headers?: Record<string, string>): Promise<Response> {
  const h = headers ?? { origin: s.url, "x-funtown-token": await tokenOf(s.url) };
  return fetch(`${s.url}${path}`, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(body) });
}

/** A path for a projects file in a fresh temp folder; the file itself does not exist yet. */
export const projectsPath = () => join(realDir(), "projects.json");

/** A folder named `name` inside `parent`, made. */
export const folder = (parent: string, ...name: string[]) => {
  const dir = join(parent, ...name);
  mkdirSync(dir, { recursive: true });
  return dir;
};

/** A projects file holding `list`, in a fresh temp folder, as the path to give `start`. */
export const projectsFile = (list: string[]) => {
  const path = projectsPath();
  writeFileSync(path, JSON.stringify(list));
  return path;
};

/**
 * Writes `<dir>/.claude/phase.json`, last modified at `ms` since 1970: `body` as text (so a broken file can be written) or as
 * JSON, else a phase `phase` with a tag.
 */
export const phaseAt = (dir: string, ms: number, phase: string, body: string | object = { phase, tags: { alpha: [phase] } }) => {
  const file = join(folder(dir, ".claude"), "phase.json");
  writeFileSync(file, typeof body === "string" ? body : JSON.stringify(body));
  utimesSync(file, ms / 1000, ms / 1000);
};

/** The recipes a `stepProject` starts with. */
export const RECIPES = [{ label: "Build it", prompt: "Build {spec} with {effort} in {house}" }, { label: "Plain step", prompt: "Plain" }];

/**
 * An added project with a phase file and a recipes file, and the options that make `start` read them and keep its starts
 * log at `starts`. `phase` writes the phase file, `age` ms old; `recipes` writes the recipes file, as JSON or as the text given, `at` another path if one is named.
 */
export function stepProject() {
  const cwd = realDir();
  const starts = join(realDir(), "starts.jsonl");
  const file = join(realDir(), "recipes.json");
  const recipes = (body: string | { label: string; prompt: string }[], at = file) => writeFileSync(at, typeof body === "string" ? body : JSON.stringify({ recipes: body }));
  recipes(RECIPES);
  const phase = (body: object, age = 0) => phaseAt(cwd, Date.now() - age, "", body);
  return { cwd, starts, phase, recipes, options: { starts, projects: projectsFile([cwd]), recipes: file } };
}

/**
 * A server on a `stepProject`; `phase` is what its phase file holds at the start (no file without one). `houseWhere` waits
 * for a State whose house satisfies `ok`; `send` posts a start of the recommended row "Build it", as named with `spec` alpha
 * unless `step` or `more` says otherwise; `restart` closes the server and starts another on the same files.
 */
export async function withStep({ phase, ...options }: Parameters<typeof start>[0] & { phase?: object } = {}) {
  const project = stepProject();
  const { cwd } = project;
  if (phase) project.phase(phase);
  let s = await start({ ...project.options, ...options });
  const { fake } = s;
  const lines = () => jsonLines(project.starts);
  /** Posts to the server running now. */
  const post = (path: string, body: object) => postPage(s, path, body);
  return {
    ...project, options: { ...project.options, ...options }, fake, lines, post,
    url: () => s.url,
    houseWhere: async (ok: (h: House) => boolean) => houseAt(await townWhere(s.url, (t) => houseAt(t, cwd) !== undefined && ok(houseAt(t, cwd)!)), cwd)!,
    send: (step: object = {}, more: object = {}) =>
      post("/runs", { cwd, prompt: "go", recipe: "Build it", step: { row: "recommended", sent: "named", blanks: { spec: "alpha" }, ...step }, ...more }),
    restart: async () => {
      await s.close();
      s = await start({ ...project.options, ...options, fake });
    },
    /** Resolves once a poll that began after this call is on the State. */
    polled: async () => {
      const now = Date.now();
      const seen = await townWhere(s.url, (t) => (t.listedAt ?? 0) > now);
      await townWhere(s.url, (t) => t.listedAt! > seen.listedAt!);
    },
  };
}

/** A run's worktree under `project`: a folder holding a `.git` file, as git writes one. */
export const worktreeOf = (project: string, name: string) => {
  const dir = folder(project, ".claude", "worktrees", name);
  writeFileSync(join(dir, ".git"), "gitdir: /elsewhere\n");
  return dir;
};

/** An open /term socket: the output so far, the `shared` counts heard, whether it closed, and a frame sender. */
/** An open /term socket: `closed` says whether it has closed, and `code` the close code it got (null until then). */
export type Conn = { ws: WebSocket; out: () => string; shared: number[]; closed: () => boolean; code: () => number | null; send: (f: object) => void };

/**
 * Opens /term for a session (`{ lead }`) or a project's shell (`{ shell }` a cwd) at 100x30
 * unless sized; `token` and `origin` default to the page's and null leaves them out. Resolves
 * once open, rejects with the HTTP status when the upgrade is refused. Terminated after the test.
 */
export function connect(
  s: { url: string; token: string },
  target: { lead: string } | { shell: string },
  q: { cols?: number; rows?: number; token?: string | null; origin?: string | null } = {},
): Promise<Conn> {
  const params = new URLSearchParams({ ...target, cols: String(q.cols ?? 100), rows: String(q.rows ?? 30) });
  if (q.token !== null) params.set("token", q.token ?? s.token);
  const headers = q.origin === null ? {} : { origin: q.origin ?? s.url };
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${s.url.replace("http", "ws")}/term?${params}`, { headers });
    sockets.push(ws);
    let out = "";
    let closed: number | null = null;
    const shared: number[] = [];
    ws.on("message", (m) => {
      const f = JSON.parse(m.toString());
      if (f.t === "out") out += f.d;
      if (f.t === "shared") shared.push(f.n);
    });
    ws.on("close", (code) => (closed = code));
    ws.on("open", () => resolve({ ws, out: () => out, shared, closed: () => closed !== null, code: () => closed, send: (f) => ws.send(JSON.stringify(f)) }));
    ws.on("unexpected-response", (_req, res) => reject(new Error(`status ${res.statusCode}`)));
    ws.on("error", () => {});
  });
}

export { alive } from "./fake-claude.ts";
