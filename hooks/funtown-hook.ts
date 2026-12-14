import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { appendError, defaultErrorLog, isRefused } from "../server/errors.ts";
import { parseObject } from "../server/json.ts";

const url = process.env.FUNTOWN_URL ?? "http://127.0.0.1:4777";
const logPath = process.env.FUNTOWN_LOG ?? defaultErrorLog();

const deadline = Date.now() + 800;

/** Milliseconds left before the overall deadline; throws once it has passed. */
function remaining(): number {
  const left = deadline - Date.now();
  if (left <= 0) throw new Error("deadline exceeded (800 ms)");
  return left;
}

const log = (step: string, err: unknown) => appendError(logPath, "hook", step, err);

/** The events that look up the tty: the turn edges. Any other posts `tty: null` at once. */
const TTY_EVENTS = new Set(["SessionStart", "UserPromptSubmit", "Stop"]);

/** The most the whole tty walk may take, leaving the post at least 600 ms of its 800. */
const WALK_MS = 200;

/**
 * Returns a process's tty (null when it has none) and parent pid, or null when it is gone or
 * the walk's cap `walkEnd` (a time in ms since 1970) has come.
 */
function psRow(pid: number, walkEnd: number): { tty: string | null; ppid: number } | null {
  try {
    const out = execFileSync("ps", ["-o", "tty=,ppid=", "-p", String(pid)], {
      encoding: "utf8",
      timeout: Math.max(1, Math.min(walkEnd - Date.now(), remaining())),
    }).trim();
    const [tty, ppid] = out.split(/\s+/);
    if (!ppid) return null;
    return { tty: tty === "??" || tty === "?" ? null : tty, ppid: Number(ppid) };
  } catch (err) {
    log("find tty", err);
    return null;
  }
}

/** The tty of the nearest ancestor that has one: the claude session. The whole walk takes at most `WALK_MS`. */
function findTty(): string | null {
  const walkEnd = Date.now() + WALK_MS;
  let pid = process.ppid;
  for (let depth = 0; depth < 4 && pid > 1; depth++) {
    if (walkEnd - Date.now() <= 0 || deadline - Date.now() <= 0) return null;
    const row = psRow(pid, walkEnd);
    if (!row) return null;
    if (row.tty) return row.tty;
    pid = row.ppid;
  }
  return null;
}

/**
 * Called when a SessionStart post was refused: when the background server's Launch Agent names a
 * Node that no longer exists, launchd can't start it and writes nothing, so this line in the
 * error log is where the user learns the fix. No plist, or a Node that is there, adds nothing.
 * The module loads here, on this path only, so a checkout without `app/` never stops the hook;
 * a missing module or plist is ignored, any other failure is logged.
 */
async function nameMissingNode(): Promise<void> {
  try {
    const { missingNodeLine, plistPath, readPlist } = await import("../app/launch-agent.ts");
    const plist = readPlist(readFileSync(plistPath(), "utf8"));
    if (plist && !existsSync(plist.node)) log("background-server", missingNodeLine(plist.node, plist.checkout));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // No module, no plist: no background server to name.
    if (code !== "ENOENT" && code !== "ERR_MODULE_NOT_FOUND") log("background-server", err);
  }
}

// The hook must never fail or stall Claude: any error is logged and the exit code stays 0.
let step = "read event";
let hookEvent: unknown;
let hookSource: unknown;
try {
  const event = parseObject(readFileSync(0, "utf8"));
  hookEvent = event.hook_event_name;
  hookSource = event.source;
  const at = Date.now();
  event.funtown = {
    tty: TTY_EVENTS.has(String(hookEvent)) ? findTty() : null,
    term_program: process.env.TERM_PROGRAM ?? null,
    at,
    // Set by the variable alone: the server marks the session terminal-only (CLAUDE.md, Terminal-only).
    ...(process.env.FUNTOWN_TERMINAL_ONLY === "1" ? { terminal_only: true } : {}),
  };
  step = "post /events";
  const res = await fetch(`${url}/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(remaining()),
  });
  if (!res.ok) log("post /events", `returned ${res.status}`);
} catch (err) {
  if (!(step === "post /events" && isRefused(err))) log(step, err);
  // Once per Claude session (a clear or compact starts no new one), and only with time left.
  else if (hookEvent === "SessionStart" && (hookSource === "startup" || hookSource === "resume") && deadline > Date.now()) await nameMissingNode();
}
process.exit(0);
