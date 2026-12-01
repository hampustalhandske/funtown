import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { claudeEnv } from "../server/agents.ts";
import { appendError, defaultErrorLog, isRefused } from "../server/errors.ts";
import { isObject, parseObject } from "../server/json.ts";

// A lead Funtown started runs this as its status line. Claude Code gives it the session's
// state as JSON on stdin and shows whatever it prints. It tells the local server the session
// id, the usage windows, the request count and the time it started, and nothing else. It
// prints nothing of its own: its arguments, if any, are the user's own status line command,
// whose output and exit code become the script's.
const [program, ...args] = process.argv.slice(2);
const url = process.env.FUNTOWN_URL ?? "http://127.0.0.1:4777";
const logPath = process.env.FUNTOWN_LOG ?? defaultErrorLog();
const log = (err: unknown, about?: string) => appendError(logPath, "hook", "status line", err, about);

/** When Claude Code started the script's process (ms), before Node loaded anything: `postApart` gives its own start to the process it starts in `FUNTOWN_STARTED_AT`. */
const at = Number(process.env.FUNTOWN_STARTED_AT ?? Math.round(performance.timeOrigin));
/** Milliseconds left of the post's 800 from `at`, at least 1: Node warns about a negative timer. */
const remaining = () => Math.max(1, at + 800 - Date.now());

type Fields = Record<string, unknown>;

/** The listed fields of `from` that are there, or undefined when `from` isn't an object or holds none of them. */
function pick(from: unknown, keys: string[]): Fields | undefined {
  if (!isObject(from)) return undefined;
  const found = Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]));
  return Object.keys(found).length > 0 ? found : undefined;
}

/** The event to post: the script's start, and the session, the two usage windows and the request count, each only when Claude Code gave it. */
function eventOf(input: Fields): Fields {
  const limits = isObject(input.rate_limits) ? input.rate_limits : {};
  const rate_limits = pick(
    { five_hour: pick(limits.five_hour, ["used_percentage", "resets_at"]), seven_day: pick(limits.seven_day, ["used_percentage", "resets_at"]) },
    ["five_hour", "seven_day"],
  );
  return {
    hook_event_name: "StatusLine",
    session_id: input.session_id,
    rate_limits,
    requests: pick(input.prompt_cache, ["requests"])?.requests,
    funtown: { at },
  };
}

/** Posts the event for `bytes`, the script's input; logs a failure, unless it is Funtown not running. */
async function post(bytes: Buffer): Promise<void> {
  let posting = false;
  try {
    const input = parseObject(bytes.toString());
    posting = true;
    const res = await fetch(`${url}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(eventOf(input)),
      signal: AbortSignal.timeout(remaining()),
    });
    if (!res.ok) log(`returned ${res.status}`);
  } catch (err) {
    if (!(posting && isRefused(err))) log(err);
  }
}

/**
 * Starts this script again without a command, so it only posts, with this one's start time,
 * and resolves once it has been given `bytes`; rejects when it can't be. In a process of its
 * own, so this one can exit the moment the user's command does: Claude Code waits for that,
 * and the post can take 800 ms.
 * Detached, so a signal to this script's process group leaves the post running.
 */
function postApart(bytes: Buffer): Promise<void> {
  return new Promise((done, fail) => {
    const env = { ...process.env, FUNTOWN_STARTED_AT: String(at) };
    const poster = spawn(process.execPath, [import.meta.filename], { env, detached: true, stdio: ["pipe", "ignore", "ignore"] });
    poster.on("error", fail);
    poster.stdin.on("error", fail);
    poster.stdin.on("finish", done);
    poster.stdin.end(bytes);
    setTimeout(() => fail(new Error("the post did not take its input in 800 ms")), remaining());
  });
}

/**
 * Runs the user's command on `bytes`, its output going straight to Claude Code, and gives its
 * exit code; rejects when it can't start or is killed, also by this script after 5 s.
 */
function runCommand(bytes: Buffer): Promise<number> {
  return new Promise((done, fail) => {
    // Claude Code cancels a running status line when it needs a new one.
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => process.exit());
    // Inherited, not copied: the bytes are unchanged, and nothing is left to copy when the command exits.
    const command = spawn(program, args, { env: claudeEnv(), stdio: ["pipe", "inherit", "inherit"] });
    process.on("exit", () => command.kill("SIGKILL")); // Nothing happens when it has already exited.
    setTimeout(() => fail(new Error("still running after 5 s, so it was killed")), 5_000);
    command.on("error", fail);
    command.on("exit", (code, signal) => (code === null ? fail(new Error(`killed by ${signal}`)) : done(code)));
    command.stdin.on("error", () => {}); // A command need not read its input.
    command.stdin.end(bytes);
  });
}

// Funtown's own failures must never fail or stall a session: each is logged and the exit code stays 0.
let exitCode = 0;
try {
  const input = readFileSync(0);
  if (program === undefined) await post(input);
  else {
    const ran = runCommand(input).catch((err) => {
      log(err, program);
      return 0;
    });
    [exitCode] = await Promise.all([ran, postApart(input).catch((err) => log(err))]);
  }
} catch (err) {
  log(err);
}
process.exit(exitCode);
