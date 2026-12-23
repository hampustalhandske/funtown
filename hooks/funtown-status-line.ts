import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { claudeEnv } from "../server/agents.ts";
import { appendError, defaultErrorLog, isRefused } from "../server/errors.ts";
import { writeAtomic } from "../server/files.ts";
import { isObject, parseObject } from "../server/json.ts";

// A lead Funtown started runs this as its status line. Claude Code gives it the session's
// state as JSON on stdin and shows whatever it prints. It tells the local server the session
// id, the usage windows, the request count and the time it started, and nothing else. It
// prints nothing of its own: its arguments, if any, are the user's own status line command,
// whose output and exit code become the script's. Only new numbers are told (a new request
// count, or a window's share or reset time): an idle session's refresh, also each run of
// Claude Code's 30 s timer, starts this script, which finds them unchanged and does no more.
const [program, ...args] = process.argv.slice(2);
const url = process.env.FUNTOWN_URL ?? "http://127.0.0.1:4777";
const logPath = process.env.FUNTOWN_LOG ?? defaultErrorLog();
const postedPath = process.env.FUNTOWN_POSTED ?? join(homedir(), ".funtown", "posted.json");
const log = (err: unknown, about?: string) => appendError(logPath, "hook", "status line", err, about);

/** When Claude Code started the script's process (ms), before Node loaded anything: `postApart` gives its own start to the process it starts in `FUNTOWN_STARTED_AT`. */
const at = Number(process.env.FUNTOWN_STARTED_AT ?? Math.round(performance.timeOrigin));
/** Milliseconds left of the post's 800 from `at`, at least 1: Node warns about a negative timer. */
const remaining = () => Math.max(1, at + 800 - Date.now());

type Fields = Record<string, unknown>;

const DAY = 86_400_000;

/** The last posted numbers in the file, `{ [session]: { requests, fiveHour?, sevenDay?, at } }` (each window `{ used, resets }`) with `at` the ms they were posted; empty when it is missing, can't be read or isn't a JSON object. */
function readPosted(): Fields {
  try {
    return parseObject(readFileSync(postedPath, "utf8"));
  } catch {
    return {};
  }
}

/** The request count in the script's input, or undefined when Claude Code gave none. */
const requestsOf = (input: Fields) => pick(input.prompt_cache, ["requests"])?.requests;

const NUMBERS = ["used_percentage", "resets_at"];

/** The two usage windows in the script's input, each `{ used_percentage, resets_at }` with only the fields Claude Code gave, and only when it gave one of them. */
function windowsOf(input: Fields): Fields {
  const limits = isObject(input.rate_limits) ? input.rate_limits : {};
  return pick({ five_hour: pick(limits.five_hour, NUMBERS), seven_day: pick(limits.seven_day, NUMBERS) }, ["five_hour", "seven_day"]) ?? {};
}

/** Claude Code's two windows, by their key in the input and in the posted-counts file. */
const FILE_KEYS = [["five_hour", "fiveHour"], ["seven_day", "sevenDay"]] as const;

/**
 * Notes the numbers of `bytes`, the script's input, and says whether they are new: its session
 * has none on file, or another request count, or a window whose `used_percentage` or
 * `resets_at` differs from the last posted. A window the input leaves out is no change (Claude
 * Code drops a window at its reset) and keeps its last numbers on file, so an entry with only a
 * count, as an older script wrote it, has a window's numbers new. New numbers are written to the
 * posted-counts file (atomically, entries older than 24 h dropped); a write that fails is
 * logged and they are still new. A count Claude Code left out is 0. Input that isn't a JSON
 * object, or has no session id, is new, which logs it when it is posted.
 */
function noteNumbers(bytes: Buffer): boolean {
  let input: Fields;
  try {
    input = parseObject(bytes.toString());
  } catch {
    return true;
  }
  const session = input.session_id;
  if (typeof session !== "string") return true;
  const requests = requestsOf(input) ?? 0;
  const windows = windowsOf(input);
  const known = readPosted();
  const last = known[session];
  const entry: Fields = { requests };
  let changed = !isObject(last) || last.requests !== requests;
  for (const [key, name] of FILE_KEYS) {
    const given = windows[key];
    const before = isObject(last) ? last[name] : undefined;
    if (!isObject(given)) {
      if (before !== undefined) entry[name] = before;
      continue;
    }
    entry[name] = { used: given.used_percentage, resets: given.resets_at };
    if (!isObject(before) || before.used !== given.used_percentage || before.resets !== given.resets_at) changed = true;
  }
  if (!changed) return false;
  const time = Date.now();
  const kept = Object.entries(known).filter(([, e]) => isObject(e) && typeof e.at === "number" && e.at > time - DAY);
  try {
    writeAtomic(postedPath, JSON.stringify({ ...Object.fromEntries(kept), [session]: { ...entry, at: time } }));
  } catch (err) {
    log(err);
  }
  return true;
}

/** The listed fields of `from` that are there, or undefined when `from` isn't an object or holds none of them. */
function pick(from: unknown, keys: string[]): Fields | undefined {
  if (!isObject(from)) return undefined;
  const found = Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]));
  return Object.keys(found).length > 0 ? found : undefined;
}

/** The event to post: the script's start, and the session, the two usage windows and the request count, each only when Claude Code gave it. */
function eventOf(input: Fields): Fields {
  const windows = windowsOf(input);
  return {
    hook_event_name: "StatusLine",
    session_id: input.session_id,
    rate_limits: Object.keys(windows).length > 0 ? windows : undefined,
    requests: requestsOf(input),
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
  // The posting copy (the one given a start time) is only started for new numbers, so it doesn't check again.
  const due = () => process.env.FUNTOWN_STARTED_AT !== undefined || noteNumbers(input);
  if (program === undefined) {
    if (due()) await post(input);
  } else {
    // The command is started first, so the check never holds it up.
    const ran = runCommand(input).catch((err) => {
      log(err, program);
      return 0;
    });
    [exitCode] = await Promise.all([ran, due() ? postApart(input).catch((err) => log(err)) : undefined]);
  }
} catch (err) {
  log(err);
}
process.exit(exitCode);
