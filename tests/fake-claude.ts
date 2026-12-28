import { chmodSync, copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { removeFolder } from "./remove-folder.ts";

/** One entry of `claude agents --json`. */
export type Listed = {
  sessionId: string; id?: string; name?: string; kind: "interactive" | "background";
  pid?: number; cwd: string; startedAt?: number; status: "busy" | "idle" | "waiting"; waitingFor?: string; state?: string;
};

/** A listed session; `sessionId` and `cwd` are required, the rest has fixed defaults. */
export const listed = (sessionId: string, cwd: string, over: Partial<Listed> = {}): Listed => ({
  sessionId, cwd, kind: "interactive", status: "idle", name: sessionId, pid: 1, startedAt: 1, ...over,
});

/** A listed background session whose short id is the first 8 characters of `sessionId`. */
export const listedBg = (sessionId: string, cwd: string, over: Partial<Listed> = {}): Listed =>
  listed(sessionId, cwd, { kind: "background", id: sessionId.slice(0, 8), ...over });

/** One entry of `gh pr list --json number,title,url,isDraft,headRefOid,statusCheckRollup`; the rollup is whatever gh would print (a list, or anything for a bad one). */
export type Pr = { number: number; title: string; url: string; isDraft: boolean; headRefOid: string; statusCheckRollup: unknown };

/** One entry of `gh pr list --state merged --json mergedAt,url,title,number`. */
export type Merged = { mergedAt: string; url: string; title: string; number: number };

/** A merged PR `number` of the example repo, merged at `at` (an ISO time or a Date). */
export const merged = (number: number, at: string | Date): Merged => ({
  mergedAt: new Date(at).toISOString(), url: `https://github.com/example/repo/pull/${number}`, title: `PR ${number}`, number,
});

/** An open, ready PR with a fixed title, url and head commit and no checks unless given. */
export const pr = (number: number, over: Partial<Pr> = {}): Pr => ({
  number, title: `PR ${number}`, url: `https://github.com/example/repo/pull/${number}`, isDraft: false, headRefOid: `head-${number}`, statusCheckRollup: [], ...over,
});

/** A finished check run in a rollup, as gh prints it: `conclusion` and the time it `completedAt`. */
export const checkRun = (conclusion: string, completedAt = "2026-11-28T05:02:42Z") => ({
  __typename: "CheckRun", name: "test", workflowName: "test", status: "COMPLETED", conclusion, startedAt: "2026-11-28T04:54:46Z", completedAt,
});
/** A check run that has not finished: its `status` (QUEUED, IN_PROGRESS...) and no conclusion. */
export const checkRunAt = (status: string) => ({
  __typename: "CheckRun", name: "test", workflowName: "test", status, conclusion: "", startedAt: "2026-11-28T04:54:46Z", completedAt: "0001-01-01T00:00:00Z",
});
/** A commit status in a rollup: its `state` and the time it `startedAt`. */
export const statusContext = (state: string, startedAt = "2026-11-28T05:00:00Z") => ({ __typename: "StatusContext", context: "ci/old", state, startedAt });

/** The e2e web server's port: `FUNTOWN_E2E_PORT`, so two checkouts can run their browser tests side by side; 4799 by default. */
export const E2E_PORT = process.env.FUNTOWN_E2E_PORT ?? "4799";

/** The e2e web server's address. */
export const E2E_URL = `http://127.0.0.1:${E2E_PORT}`;

/** Where the e2e web server's fake `claude` lives, so the config and the specs share it; one per port. */
export const E2E_FAKE_DIR = join(tmpdir(), `funtown-e2e-claude-${E2E_PORT}`);

/** True while a process with `pid` exists. */
export const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

const SOURCE = join(import.meta.dirname, "fake-claude.cjs");
const SHELL_SOURCE = join(import.meta.dirname, "fake-shell.cjs");
const TERMINAL_VARS_SOURCE = join(import.meta.dirname, "terminal-vars.cjs");

const texts = new Map<string, string>();
/** True when `path` holds the current text of the fake script `source`. */
const isCurrent = (path: string, source = SOURCE) => {
  if (!texts.has(source)) texts.set(source, readFileSync(source, "utf8"));
  return existsSync(path) && readFileSync(path, "utf8") === texts.get(source);
};

/**
 * The one executable copy of the fake script `source` in this temp folder. Every installed fake
 * is a hard link to it: macOS checks each new executable file the first time it runs, which
 * takes about a second (more under load), and a link to an already checked file skips that check.
 */
function master(source = SOURCE): string {
  const path = join(tmpdir(), `funtown-${basename(source)}`);
  if (isCurrent(path, source)) return path;
  const tmp = `${path}.${process.pid}.tmp`; // unique per process, so parallel workers do not clash
  copyFileSync(source, tmp);
  chmodSync(tmp, 0o755);
  renameSync(tmp, path);
  return path;
}

/** Puts a hard link to `source`'s one copy at `path`, unless `path` already holds the current script. */
function link(source: string, path: string): void {
  if (isCurrent(path, source)) return;
  const tmp = `${path}.${process.pid}.tmp`; // unique per process, so parallel installs do not clash
  rmSync(tmp, { force: true });
  linkSync(master(source), tmp);
  renameSync(tmp, path);
}

/** A fake `claude` executable in a folder; the tests steer it through files in that folder. */
export class FakeClaude {
  /** Path of the executable to pass as `claude`. */
  readonly path: string;
  readonly dir: string;
  private constructor(dir: string) {
    this.dir = dir;
    this.path = join(dir, "claude");
  }
  /** Creates a fresh fake in a new temp folder. */
  static create(): FakeClaude {
    return FakeClaude.install(mkdtempSync(join(tmpdir(), "funtown-fake-claude-")));
  }
  /** Puts the fake into `dir` (made if missing) as a hard link to this temp folder's one copy. */
  static install(dir: string): FakeClaude {
    mkdirSync(dir, { recursive: true });
    const f = new FakeClaude(dir);
    link(SOURCE, f.path);
    link(TERMINAL_VARS_SOURCE, join(dir, "terminal-vars.cjs"));
    return f;
  }
  /** Points at a fake already installed in `dir`. */
  static at(dir: string): FakeClaude {
    return new FakeClaude(dir);
  }
  private put(name: string, text: string) {
    writeFileSync(join(this.dir, name + ".tmp"), text);
    renameSync(join(this.dir, name + ".tmp"), join(this.dir, name));
  }
  private flag(name: string, on: boolean) {
    if (on) writeFileSync(join(this.dir, name), "");
    else rmSync(join(this.dir, name), { force: true });
  }
  /** Empties the list and the `--bg` and `stop` records and clears every failure switch. */
  reset(): this {
    for (const n of ["started.json", "prs.json", "pr-calls.jsonl", "merged.json", "merged-calls.jsonl", "merged-delay", "merged-ignores-term", "merged.pids", "list-fail", "list-queue.json", "version-fail", "bg-fail", "bg-unlisted", "bg-first", "bg-delay", "bg-ignores-term", "bg-lingers", "bg.pids", "resume-copy", "stop-fail", "stop-calls.jsonl", "attach-chatty", "attach-silent", "attach-sticky", "attach-links", "attach-modes", "attach-prompt", "attach-exit", "list-delay", "list-asks", "agents.pids", "shell-starts.jsonl"]) rmSync(join(this.dir, n), { force: true });
    return this.list([]);
  }
  /** Sets what `agents --json` prints. */
  list(sessions: Listed[]): this {
    this.put("list.json", JSON.stringify(sessions));
    return this;
  }
  /** Makes the next `agents --json` calls print `lists` one per call (a null one fails), then the last list from then on. */
  queueLists(...lists: (Listed[] | null)[]): this {
    this.put("list-queue.json", JSON.stringify(lists));
    return this;
  }
  /** Sets the exact text `agents --json` prints. */
  rawList(text: string): this {
    this.put("list.json", text);
    return this;
  }
  /** Makes `agents --json` print the list as it is when asked, but only after `ms` (0 turns it off). */
  delayList(ms: number): this {
    this.flag("list-delay", ms > 0);
    if (ms > 0) this.put("list-delay", String(ms));
    return this;
  }
  /** Pids of every `agents --json` process since the last reset. */
  agentsPids(): number[] {
    const f = join(this.dir, "agents.pids");
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map(Number) : [];
  }
  /** How many times `agents --json` has been asked since the last reset. */
  listAsks(): number {
    const f = join(this.dir, "list-asks");
    return existsSync(f) ? readFileSync(f, "utf8").length : 0;
  }
  failList(on = true): this {
    this.flag("list-fail", on);
    return this;
  }
  /** Sets the version `--version` reports; null makes it fail. */
  version(v: string | null): this {
    this.flag("version-fail", v === null);
    if (v !== null) this.put("version", v);
    return this;
  }
  /** Makes `--bg` print `stderr` and exit 1; false turns it off. */
  failBg(on = true, stderr = "bg failed\n"): this {
    this.flag("bg-fail", on);
    if (on) this.put("bg-fail", stderr);
    return this;
  }
  /**
   * Makes `--resume <id> --bg` start a copy under a new id, as Claude does while the session is open elsewhere, printing
   * `stderr` (`{old}` and `{new}` replaced by the two short ids); null turns it off.
   */
  copyResume(stderr: string | null = "note: session {old} is open in another Claude Code process, so this started a copy as {new}. The original conversation is unchanged.\n"): this {
    this.flag("resume-copy", stderr !== null);
    if (stderr !== null) this.put("resume-copy", stderr);
    return this;
  }
  /** Makes `--bg` print `text` on stdout before its id; null turns it off. */
  bgFirst(text: string | null): this {
    this.flag("bg-first", text !== null);
    if (text !== null) this.put("bg-first", text);
    return this;
  }
  /** Makes `--bg` wait `ms` after listing its session before it prints its id (0 turns it off). */
  delayBg(ms: number): this {
    this.flag("bg-delay", ms > 0);
    if (ms > 0) this.put("bg-delay", String(ms));
    return this;
  }
  /** Makes each `--bg` started from now on hang for a minute and ignore SIGTERM; false turns it off. */
  hangBg(on = true): this {
    this.flag("bg-ignores-term", on);
    return this.delayBg(on ? 60_000 : 0);
  }
  /** Makes each `--bg` started from now on print its id at once but ignore SIGTERM and end only after `ms`. */
  answerLate(ms: number): this {
    this.flag("bg-ignores-term", true);
    this.flag("bg-lingers", true);
    return this.delayBg(ms);
  }
  /** Pids of every `--bg` process since the last reset. */
  bgPids(): number[] {
    const f = join(this.dir, "bg.pids");
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map(Number) : [];
  }
  /** Makes `stop` fail without removing anything. */
  failStop(on = true): this {
    this.flag("stop-fail", on);
    return this;
  }
  /** The `stop` calls so far, each as its argv after the program name. */
  stopCalls(): string[][] {
    const f = join(this.dir, "stop-calls.jsonl");
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  }
  /** Makes `--bg` start sessions that `agents --json` never lists. */
  unlistedBg(on = true): this {
    this.flag("bg-unlisted", on);
    return this;
  }
  /** Makes `attach` print something every 100 ms, so its output never pauses. */
  chattyAttach(on = true): this {
    this.flag("attach-chatty", on);
    return this;
  }
  /** Makes `attach` print nothing until it is typed to (then it echoes the input like any attach), as a session that is slow to wake. */
  silentAttach(on = true): this {
    this.flag("attach-silent", on);
    return this;
  }
  /** Makes `attach` exit only a second after it is hung up on, as a slow terminal might. */
  stickyAttach(on = true): this {
    this.flag("attach-sticky", on);
    return this;
  }
  /** Makes `attach` draw `PROMPT-BOX` on the screen's last row, where Claude's prompt box is. */
  promptAttach(on = true): this {
    this.flag("attach-prompt", on);
    return this;
  }
  /** Makes `attach` print a plain http link, an OSC 8 https link and an OSC 8 javascript: link, each on its own line. */
  linksAttach(on = true): this {
    this.flag("attach-links", on);
    return this;
  }
  /** Makes `attach` print `line` and exit with `code` right after its first line; null turns it off. */
  exitAttach(exit: { code: number; line: string } | null): this {
    if (exit) writeFileSync(join(this.dir, "attach-exit"), `${exit.code}\n${exit.line}`);
    else rmSync(join(this.dir, "attach-exit"), { force: true });
    return this;
  }
  /** Makes `attach` turn on bracketed paste and mouse mode, as Claude does. */
  modesAttach(on = true): this {
    this.flag("attach-modes", on);
    return this;
  }
  /** The `--bg` calls so far (`--resume <id> --bg` too): cwd, argv, the names of the Claude and AI_AGENT variables each saw and its TERM_PROGRAM. */
  started(): { cwd: string; argv: string[]; env: string[]; termProgram?: string }[] {
    const f = join(this.dir, "started.json");
    return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
  }
  /** What `agents --json` prints now, parsed: the set list plus each session `--bg` added. */
  sessions(): Listed[] {
    return JSON.parse(readFileSync(join(this.dir, "list.json"), "utf8"));
  }
  /** Sets what `pr list` prints when run in `cwd`; null makes it fail there with a network error, `{ fail }` with that text on stderr and exit 1, as gh does. */
  prs(cwd: string, prs: Pr[] | null | { fail: string }): this {
    const f = join(this.dir, "prs.json");
    const all = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
    this.put("prs.json", JSON.stringify({ ...all, [cwd]: prs }));
    return this;
  }
  /** Makes `pr list` run in `cwd` fail with `text` on stderr and exit 1, as gh does. */
  prsFail(cwd: string, text: string): this {
    return this.prs(cwd, { fail: text });
  }
  /** Sets what `pr list --state merged` prints when run in `cwd`; null makes it fail there with a network error, `{ fail }` with that text on stderr and exit 1, anything else is printed as it is. */
  merged(cwd: string, list: Merged[] | null | { fail: string } | string | object): this {
    const f = join(this.dir, "merged.json");
    const all = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
    this.put("merged.json", JSON.stringify({ ...all, [cwd]: list }));
    return this;
  }
  /** Makes `pr list --state merged` run in `cwd` fail with `text` on stderr and exit 1, as gh does. */
  mergedFail(cwd: string, text: string): this {
    return this.merged(cwd, { fail: text });
  }
  /** Makes `pr list --state merged` wait `ms` before it answers (0 turns it off). */
  delayMerged(ms: number): this {
    this.flag("merged-delay", ms > 0);
    if (ms > 0) this.put("merged-delay", String(ms));
    return this;
  }
  /** Makes each `pr list --state merged` started from now on hang for a minute and ignore SIGTERM. */
  hangMerged(): this {
    this.flag("merged-ignores-term", true);
    return this.delayMerged(60_000);
  }
  /** Pids of every `pr list --state merged` process since the last reset. */
  mergedPids(): number[] {
    const f = join(this.dir, "merged.pids");
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map(Number) : [];
  }
  /** The `pr list --state merged` calls so far (never the open-list calls): the folder each ran in and its arguments. */
  mergedCalls(): { cwd: string; argv: string[] }[] {
    const f = join(this.dir, "merged-calls.jsonl");
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  }
  /** The open `pr list` calls so far: the folder each ran in and its arguments. */
  prCalls(): { cwd: string; argv: string[] }[] {
    const f = join(this.dir, "pr-calls.jsonl");
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  }
  /** Every input chunk the `attach <id>` processes received, joined. */
  attachInput(id: string): string {
    const f = join(this.dir, `attach-${id}.input`);
    return existsSync(f) ? readFileSync(f, "utf8") : "";
  }
  /** What each `attach <id>` process started so far saw of its environment: the names of its CLAUDE and AI_AGENT variables, TERM, COLORTERM, TERM_PROGRAM (null when unset) and the terminal-program variable names. */
  attachEnvs(id: string): { claude: string[]; term: string; colorterm: string; termProgram: string | null; termVars: string[] }[] {
    const f = join(this.dir, `attach-${id}.env`);
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  }
  /** Pids of every `attach <id>` process started so far. */
  attachPids(id: string): number[] {
    const f = join(this.dir, `attach-${id}.pids`);
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map(Number) : [];
  }
  /** Path of a fake login shell in this folder (see fake-shell.cjs), linked on first use. */
  get shell(): string {
    const path = join(this.dir, "shell");
    link(SHELL_SOURCE, path);
    link(TERMINAL_VARS_SOURCE, join(this.dir, "terminal-vars.cjs"));
    return path;
  }
  /** Every shell the fake shell has started so far: its pid and the folder it ran in. */
  shellStarts(): { pid: number; cwd: string }[] {
    const f = join(this.dir, "shell-starts.jsonl");
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  }
  /** Removes the fake's folder, where a fake call that outlived its killed server may still be writing. */
  dispose() {
    removeFolder(this.dir);
  }
}
