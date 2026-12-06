import { closeSync, constants, openSync, writeSync } from "node:fs";
import type { LogError } from "./errors.ts";

/** What a name may be: letters, digits and `_ . : -`, at most 64 characters, empty allowed. */
const SHORT_NAME = /^[A-Za-z0-9_.:-]{0,64}$/;

/** `value` when it is a short name, `?` for any other value (a longer or odd string, a number, null), and undefined when the key is absent. */
const nameOf = (value: unknown) => (value === undefined ? undefined : typeof value === "string" && SHORT_NAME.test(value) ? value : "?");

/** The number of `key` in `seen`: its place in the order first heard, from 1. */
function numberOf(seen: Map<string, number>, key: string): number {
  if (!seen.has(key)) seen.set(key, seen.size + 1);
  return seen.get(key)!;
}

/**
 * The opt-in recorder of event names: `record(event)` appends one JSON line to the file at
 * `path` for a hook event, only while that file exists (it is opened for append without
 * creating it, so the server never makes it and moving it away switches it off). A line holds
 * names and small numbers only, `{ at, session, agent?, event, tool?, agent_type?,
 * permission_mode? }`, built key by key from the event, never copied from it. A write that fails
 * for another reason than a missing file goes to `logError` under `recorder`, once until a
 * write succeeds. Never throws.
 */
export function createRecorder(path: string, logError: LogError): { record: (event: unknown) => void } {
  const sessions = new Map<string, number>();
  const agents = new Map<string, number>();
  let failing = false;

  function record(payload: unknown): void {
    const event = payload as Record<string, unknown> | null;
    try {
      if (typeof event?.session_id !== "string") return;
      // Opened without O_CREAT, before anything is numbered: a missing file throws ENOENT, so the
      // server never makes the file and keeps nothing while the recorder is off.
      const fd = openSync(path, constants.O_WRONLY | constants.O_APPEND);
      try {
        const line: Record<string, unknown> = { at: Date.now(), session: numberOf(sessions, event.session_id) };
        if (typeof event.agent_id === "string") line.agent = numberOf(agents, event.agent_id);
        line.event = nameOf(event.hook_event_name) ?? "?";
        for (const [key, from] of [["tool", "tool_name"], ["agent_type", "agent_type"], ["permission_mode", "permission_mode"]]) {
          const name = nameOf(event[from]);
          if (name !== undefined) line[key] = name;
        }
        writeSync(fd, `${JSON.stringify(line)}\n`);
      } finally {
        closeSync(fd);
      }
      failing = false;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
      if (!failing) logError("recorder", err, path);
      failing = true;
    }
  }
  return { record };
}
