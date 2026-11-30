import { readFileSync } from "node:fs";
import { appendError, defaultErrorLog, isRefused } from "../server/errors.ts";

// A lead Funtown started runs this as its status line. Claude Code gives it the session's
// state as JSON on stdin and shows whatever it prints, so it prints nothing. It tells the
// local server the usage windows and the request count, and nothing else.
const url = process.env.FUNTOWN_URL ?? "http://127.0.0.1:4777";
const logPath = process.env.FUNTOWN_LOG ?? defaultErrorLog();
const STEP = "status line";

const deadline = Date.now() + 800;

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);

/** The listed fields of `from` that are there, or undefined when `from` isn't an object or holds none of them. */
function pick(from: unknown, keys: string[]): Fields | undefined {
  if (!isObject(from)) return undefined;
  const found = Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]));
  return Object.keys(found).length > 0 ? found : undefined;
}

/** The event to post: only the session, the two usage windows and the request count, each only when Claude Code gave it. */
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
  };
}

// The script must never fail or stall a session: any error is logged and the exit code stays 0.
let posting = false;
try {
  const input: unknown = JSON.parse(readFileSync(0, "utf8"));
  if (!isObject(input)) throw new Error("input is not an object");
  posting = true;
  const res = await fetch(`${url}/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(eventOf(input)),
    signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
  });
  if (!res.ok) appendError(logPath, "hook", STEP, `returned ${res.status}`);
} catch (err) {
  if (!(posting && isRefused(err))) appendError(logPath, "hook", STEP, err);
}
process.exit(0);
