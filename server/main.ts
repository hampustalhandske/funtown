import { existsSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { startServer } from "./app.ts";
import { defaultErrorLog, describe, serverLogger } from "./errors.ts";

const errorLog = process.env.FUNTOWN_LOG ?? defaultErrorLog();
const runFile = process.env.FUNTOWN_RUN ?? join(homedir(), ".funtown", "running.json");
const logError = serverLogger(errorLog);
const stewardPrompt = join(homedir(), ".funtown", "steward.md");
const stewardCardPrompt = join(homedir(), ".funtown", "steward-card.md");
const fail = (step: string, err: unknown) => {
  logError(step, err);
  process.exit(1);
};
/** An uncaught error: the full error on stderr, its message and top stack frame in the log. */
const crash = (err: unknown) => {
  const frame = err instanceof Error ? err.stack?.split("\n").find((l) => l.trimStart().startsWith("at ")) : undefined;
  fail("crash", frame ? `${describe(err)} ${frame.trim()}` : err);
};
process.on("uncaughtException", crash);
process.on("unhandledRejection", crash);

/** True when a process with `pid` is alive. */
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
};

let started;
try {
  started = await startServer({
    port: Number(process.env.FUNTOWN_PORT ?? 4777),
    claude: process.env.FUNTOWN_CLAUDE,
    answerLog: process.env.FUNTOWN_ANSWERS ?? join(homedir(), ".funtown", "answers.jsonl"),
    journal: process.env.FUNTOWN_JOURNAL ?? join(homedir(), ".funtown", "journal.jsonl"),
    errorLog,
    switchLog: process.env.FUNTOWN_SWITCHES ?? join(homedir(), ".funtown", "switches.jsonl"),
    gh: process.env.FUNTOWN_GH,
    stewardDir: process.env.FUNTOWN_STEWARD ?? join(homedir(), ".funtown", "steward"),
    stewardPrompt: existsSync(stewardPrompt) ? stewardPrompt : undefined,
    stewardCardPrompt: existsSync(stewardCardPrompt) ? stewardCardPrompt : undefined,
    projects: process.env.FUNTOWN_PROJECTS ?? join(homedir(), ".funtown", "projects.json"),
    avatar: process.env.FUNTOWN_AVATAR ?? join(homedir(), ".funtown", "avatar.json"),
    recorder: process.env.FUNTOWN_RECORDER ?? join(homedir(), ".funtown", "recorder.jsonl"),
    recipes: process.env.FUNTOWN_RECIPES ?? join(homedir(), ".funtown", "recipes.json"),
    starts: process.env.FUNTOWN_STARTS ?? join(homedir(), ".funtown", "starts.jsonl"),
    attachName: process.env.FUNTOWN_ATTACH_NAME ?? join(homedir(), ".funtown", "attach-name.txt"),
    terminalOnlyMarks: process.env.FUNTOWN_TERMINAL_ONLY_MARKS ?? join(homedir(), ".funtown", "terminal-only-marks.json"),
    shell: process.env.SHELL || "/bin/zsh",
    statusLine: process.env.FUNTOWN_STATUSLINE,
  });
} catch (err) {
  fail("start", err);
}
const { url, claude, close } = started!;

try {
  const last = JSON.parse(readFileSync(runFile, "utf8")) as { pid: number; startedAt: number };
  if (last.pid !== process.pid && !alive(last.pid)) {
    const msg = `the last run (pid ${last.pid}, started ${new Date(last.startedAt).toISOString()}) ended without shutting down`;
    logError("unclean-exit", msg);
  }
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== "ENOENT") logError("unclean-exit", err);
}
try {
  mkdirSync(dirname(runFile), { recursive: true });
  writeFileSync(runFile, JSON.stringify({ pid: process.pid, startedAt: Date.now() }));
} catch (err) {
  logError("run file", err);
}
// SIGHUP is what a closed terminal tab sends.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, () => {
    void close().finally(() => {
      rmSync(runFile, { force: true });
      process.exit(0);
    });
  });
}

for (const problem of claude.problems) console.error(`funtown: ${problem}`);
console.log(`Funtown running at ${url}`);
