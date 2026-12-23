import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { shellQuote } from "./shell-quote.ts";
import type { Model, Town } from "./types.ts";

export const execFileAsync = promisify(execFile);

/** One entry of `claude agents --json`, as far as Funtown reads it. */
export type Listed = {
  sessionId: string;
  id?: string;
  name?: string;
  kind: string;
  cwd: string;
  status?: string;
  /** "failed" when the session's last turn failed. */
  state?: string;
  waitingFor?: string;
  /** When the session started (ms since 1970). */
  startedAt?: number;
  /** The session's process id; `/jump` asks `ps` for its tty. */
  pid?: number;
};

const MIN_VERSION = "2.1.345";
const FEATURES = [
  "Session list (claude agents --json)",
  "Live terminal (claude attach)",
  "New session (claude --bg)",
];
const STATUS_LINE_SCRIPT = join(import.meta.dirname, "..", "hooks", "funtown-status-line.ts");
/** How often (seconds) Claude Code runs a status line that Funtown sets, besides after each request; `install.ts` uses it too. */
export const REFRESH_S = 30;

/**
 * The settings a lead's `claude --bg` gets: no worktree, and a status line that runs our script,
 * which reports the session's usage to this server and runs the user's own status line
 * command, `userCommand` (a program and its arguments; empty = none). Claude Code runs
 * `command` in its own shell, so each word is single-quoted: whatever a word holds, it stays
 * one word and none of it runs. Replaces the user's own `statusLine` for that session only;
 * their settings are never read. `refreshInterval` (seconds) makes Claude Code also run it on a
 * timer: without it a lead's status line runs only after the lead's own requests, so it stays
 * silent while the lead only waits on its agents. A run with nothing new posts nothing.
 */
export function leadSettings(userCommand: string[]) {
  return {
    worktree: { bgIsolation: "none" },
    statusLine: { type: "command", command: ["node", ...[STATUS_LINE_SCRIPT, ...userCommand].map(shellQuote)].join(" "), refreshInterval: REFRESH_S },
  };
}

/**
 * The server's environment without the `CLAUDE*` (except `CLAUDE_CONFIG_DIR`) and `AI_AGENT`
 * variables, which make a child `claude` behave as part of the session that started Funtown.
 */
export function claudeEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => k === "CLAUDE_CONFIG_DIR" || !/^(CLAUDE|AI_AGENT)/.test(k)));
}

/** The variables a terminal program sets about itself, which a pty Funtown starts must not inherit. */
const TERMINAL_OWN = /^(TERM_PROGRAM|TERM_PROGRAM_VERSION|TERM_SESSION_ID|LC_TERMINAL|LC_TERMINAL_VERSION|TMUX|TMUX_PANE|STY|VTE_VERSION|WT_SESSION|TERMINAL_EMULATOR)$|^(ITERM_|KITTY_|GHOSTTY_|WEZTERM_|ALACRITTY_|KONSOLE_)/;

/**
 * The environment of a pty Funtown starts: `claudeEnv()` without the starting terminal's own
 * variables, with `TERM=xterm-256color` and `COLORTERM=truecolor`, so Claude is told the same
 * terminal whatever terminal Funtown was started from.
 */
export function ptyEnv(): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(claudeEnv()).filter(([k]) => !TERMINAL_OWN.test(k)));
  return { ...env, TERM: "xterm-256color", COLORTERM: "truecolor" };
}

/** The environment of a `claude attach` client: `ptyEnv()` plus `CLAUDE_CODE_ENABLE_AWAY_SUMMARY=0`, which turns off the away recap. */
export function attachEnv(): NodeJS.ProcessEnv {
  return { ...ptyEnv(), CLAUDE_CODE_ENABLE_AWAY_SUMMARY: "0" };
}

/** Why a `claude` call failed: its stderr when it printed any, else that it timed out, the signal that killed it, its exit code or the error's code. */
const reasonOf = (err: unknown): string => {
  const { stderr, code, signal, killed } = err as { stderr?: string; code?: string | number | null; signal?: string | null; killed?: boolean };
  if (stderr?.trim()) return stderr.trim();
  if (killed) return "claude timed out"; // Set only by the timeout; a claude that handles its SIGTERM then ends with a code, not the signal.
  if (signal) return `claude was killed by ${signal}`;
  return typeof code === "number" ? `claude exited with code ${code}` : `claude failed (${code})`;
};

/** A `claude` call's failure: its reason (`reasonOf`) and whether the call was killed at its time limit, so it may have done its work anyway. */
export class ClaudeError extends Error {
  readonly timedOut: boolean;
  constructor(message: string, timedOut: boolean) {
    super(message);
    this.timedOut = timedOut;
  }
}

/**
 * Runs `claude` with `args` (never through a shell) and gives its stdout and stderr; kills it after `timeout` ms. Rejects
 * with a `ClaudeError`.
 */
async function run(claude: string, args: string[], cwd?: string, timeout = 30_000): Promise<{ stdout: string; stderr: string }> {
  try {
    return await execFileAsync(claude, args, { env: claudeEnv(), cwd, timeout });
  } catch (err) {
    throw new ClaudeError(reasonOf(err), (err as { killed?: boolean }).killed === true);
  }
}

/** True when dotted version `a` is lower than `b`. */
function older(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
}

/**
 * Asks `claude --version` and gives the version (null when the call fails or prints none)
 * and one line per feature that won't work; no lines at `MIN_VERSION` or later.
 */
export async function checkVersion(claude: string): Promise<Town["claude"]> {
  let reason: string;
  let version: string | null = null;
  try {
    version = /^(\d+\.\d+\.\d+)/.exec((await run(claude, ["--version"])).stdout.trim())?.[1] ?? null;
    if (version && !older(version, MIN_VERSION)) return { version, problems: [] };
    reason = version ? `Claude Code ${version} is older than ${MIN_VERSION}` : "`claude --version` printed no version";
  } catch (err) {
    reason = `\`claude --version\` failed: ${(err as Error).message.replace(/\s*\n\s*/g, " ")}`;
  }
  return { version, problems: FEATURES.map((f) => `${f} won't work: ${reason}.`) };
}

/** The sessions `claude agents --json` lists; rejects when the call fails or its output isn't a list of sessions. */
export async function listAgents(claude: string): Promise<Listed[]> {
  const list: unknown = JSON.parse((await run(claude, ["agents", "--json"])).stdout);
  const valid = (s: Partial<Listed> | null) => typeof s?.sessionId === "string" && typeof s.cwd === "string";
  if (!Array.isArray(list) || !list.every(valid)) throw new Error("output is not a list of sessions");
  return list;
}

/**
 * Starts `claude --bg` in `cwd` and gives the short id it prints; rejects with the reason.
 * A lead has no worktree and its status line also runs `statusLine` (see `leadSettings`); it is
 * empty, or starts with `prompt` as its first message. A run has only a `prompt` and gets its
 * own worktree, Claude Code's default isolation. The prompt is always the last argument, one word.
 * `agentsModel` is forced on the subagents through the `--settings` argument's `env`, so a run then
 * gets that argument too. The call may take `ms`.
 */
export async function startBackground(
  claude: string,
  cwd: string,
  as: { statusLine: string[]; prompt?: string } | { prompt: string },
  ms: number,
  { model, agentsModel }: { model?: Model; agentsModel?: Model } = {},
): Promise<string> {
  const settings = "statusLine" in as ? leadSettings(as.statusLine) : {};
  const withEnv = agentsModel ? { ...settings, env: { CLAUDE_CODE_SUBAGENT_MODEL: agentsModel, CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1" } } : settings;
  const args = ["--bg"];
  if (model) args.push("--model", model);
  if (Object.keys(withEnv).length > 0) args.push("--settings", JSON.stringify(withEnv));
  if (as.prompt !== undefined) args.push(as.prompt);
  return (await runBackground(claude, args, cwd, ms)).id;
}

/**
 * Runs a `claude --bg` call with `args` in `cwd` for at most `ms` and gives the short id it printed, the first match of
 * `idIn`'s group 1 (by default any word of 8 hex digits), and its stderr.
 */
async function runBackground(claude: string, args: string[], cwd: string, ms: number, idIn = /\b([0-9a-f]{8})\b/): Promise<{ id: string; stderr: string }> {
  const { stdout, stderr } = await run(claude, args, cwd, ms);
  const id = idIn.exec(stdout)?.[1];
  if (!id) throw new Error(`claude --bg printed no session id: ${stdout.trim()}`);
  return { id, stderr };
}

/**
 * Continues the session `sessionId` in the background in `cwd` with `message` as its next prompt, the last argument, one
 * word: `claude --resume <id> --bg` with a lead's settings (see `leadSettings`) and no model, so it goes on with what
 * Claude resumes it on. Gives the short id of its `backgrounded · <id>` line, which is the session id's first 8 characters
 * unless Claude started a copy, and the `note:` line of its stderr when it printed one. The call may take `ms`; rejects
 * with the reason (a `ClaudeError` when `claude` itself failed).
 */
export async function resumeBackground(claude: string, cwd: string, sessionId: string, statusLine: string[], message: string, ms: number) {
  const args = ["--resume", sessionId, "--bg", "--settings", JSON.stringify(leadSettings(statusLine)), message];
  const { id, stderr } = await runBackground(claude, args, cwd, ms, /backgrounded · ([0-9a-f]{8})\b/);
  return { id, note: stderr.split("\n").map((l) => l.trim()).find((l) => l.startsWith("note:")) };
}

/** Runs `claude stop` on the background session with this short id; rejects with the reason. */
export async function stopBackground(claude: string, shortId: string): Promise<void> {
  await run(claude, ["stop", shortId]);
}
