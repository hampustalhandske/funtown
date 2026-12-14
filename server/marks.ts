import type { LogError } from "./errors.ts";
import { readIfExists, writeAtomic } from "./files.ts";
import { isObject } from "./json.ts";
import type { HookEvent } from "./town.ts";
import type { Lead } from "./types.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long an entry whose session is not listed is kept after its time. */
const KEEP_MS = 30 * DAY_MS;

/** The marks file's content: session id to ms since 1970, for the sessions marked terminal-only and for the ones the user turned off. An id is in one map at most. */
type Maps = { sessions: Record<string, number>; off: Record<string, number> };

/** Who sets a mark: the button's route (a failed write throws and nothing changes) or another source, such as the variable (a failed write is logged and the mark holds in memory). */
export type MarkBy = "button" | "variable";

const isTimes = (v: unknown): v is Record<string, number> => isObject(v) && Object.values(v).every((t) => typeof t === "number" && Number.isFinite(t));

/** The marks in the file at `path`; none when it is missing. Throws when it can't be read or isn't `{ sessions, off }` of times with no id in both. */
function read(path: string): Maps {
  const text = readIfExists(path);
  if (text === undefined) return { sessions: {}, off: {} };
  const found: unknown = JSON.parse(text);
  if (!isObject(found) || !isTimes(found.sessions) || !isTimes(found.off)) throw new Error("the file is not { sessions, off } of times");
  const { sessions, off } = found;
  if (Object.keys(sessions).some((id) => Object.hasOwn(off, id))) throw new Error("an id is in both sessions and off");
  return { sessions, off };
}

/**
 * The terminal-only marks, kept in the file at `path` (none: they only fail to save). The file is read once, here; a
 * file that can't be read, or has the wrong shape, is logged as `terminal-only` and means no marks. Each write is the
 * whole file, through a temporary file, and drops the entries over 30 days old whose session is not listed.
 */
export function createMarks(path: string | undefined, logError: LogError) {
  let maps: Maps = { sessions: {}, off: {} };
  try {
    if (path) maps = read(path);
  } catch (err) {
    logError("terminal-only", err, path);
  }
  let inList = new Set<string>();

  /** `next` without its stale entries: over 30 days old and not listed. */
  const pruned = (next: Maps): Maps => {
    const fresh = (map: Record<string, number>) =>
      Object.fromEntries(Object.entries(map).filter(([id, at]) => inList.has(id) || Date.now() - at <= KEEP_MS));
    return { sessions: fresh(next.sessions), off: fresh(next.off) };
  };

  /** Writes `next` (pruned) and makes it the marks; throws, changing nothing, when the write fails. */
  const save = (next: Maps) => {
    if (!path) throw new Error("no terminal-only marks file is set");
    const kept = pruned(next);
    writeAtomic(path, `${JSON.stringify(kept)}\n`);
    maps = kept;
  };

  /** Makes `next` the marks and writes it; a write that fails is logged with `detail`, and the marks hold in memory. */
  const keep = (next: Maps, detail: string) => {
    maps = next;
    try {
      save(next);
    } catch (err) {
      logError("terminal-only", err, detail);
    }
  };

  /** True when the session is marked terminal-only. */
  const isOn = (id: string): boolean => Object.hasOwn(maps.sessions, id);
  /** True when the user turned the session off: it has a mark entry that says no. */
  const isOff = (id: string): boolean => Object.hasOwn(maps.off, id);

  return {
    isOn,
    isOff,

    /**
     * Marks the session (`on`) or turns it off, moving its id between the two maps; nothing happens, and nothing is
     * written, when it is already there. By "button" the file is written first and a failed write throws, leaving
     * memory as it was; by "variable" memory changes and a failed write is only logged.
     */
    set(id: string, on: boolean, by: MarkBy): void {
      if (on ? isOn(id) : isOff(id)) return;
      const [to, from] = on ? (["sessions", "off"] as const) : (["off", "sessions"] as const);
      const next = { [to]: { ...maps[to], [id]: Date.now() }, [from]: Object.fromEntries(Object.entries(maps[from]).filter(([other]) => other !== id)) } as Maps;
      if (by === "button") save(next);
      else keep(next, id);
    },

    /**
     * Tells the marks which sessions the list holds now. The entry of one that left it gets its time moved to now, and so
     * does a listed one's once it is over a day old (a session that ends while the server is down is never seen leaving);
     * the file is written when any moved.
     */
    listed(ids: Iterable<string>): void {
      const now = new Set(ids);
      const before = inList;
      inList = now;
      const at = Date.now();
      const moving = [...Object.entries(maps.sessions), ...Object.entries(maps.off)]
        .filter(([id, time]) => (now.has(id) ? at - time > DAY_MS : before.has(id)))
        .map(([id]) => id);
      if (moving.length === 0) return;
      const moved = (map: Record<string, number>) => Object.fromEntries(Object.entries(map).map(([id, time]) => [id, moving.includes(id) ? at : time]));
      keep({ sessions: moved(maps.sessions), off: moved(maps.off) }, moving.join(" "));
    },
  };
}

/**
 * The rule that `FUNTOWN_TERMINAL_ONLY=1` follows. The field marks a listed terminal session in two cases only: the
 * event is a SessionStart of source `startup` or `resume` (also over an off, which `turnOn` replaces), or the session has
 * neither a mark nor an off. On a background session it does nothing. For a session not listed yet it is kept, with
 * whether a start came with it, until `unlistedMs` after the last event with it, and decided at the poll that lists it.
 * `kindOf` is a session's kind when it is listed; `turnOn` marks it (and leaves its open cards to its terminal).
 */
export function createVariable(opts: { marks: ReturnType<typeof createMarks>; unlistedMs: number; kindOf: (session: string) => Lead["kind"] | undefined; turnOn: (session: string) => void }) {
  const { marks, unlistedMs, kindOf, turnOn } = opts;
  // unlisted session id -> when its last event with the field came, and whether one of them was a start
  const waiting = new Map<string, { at: number; start: boolean }>();

  /** Marks `session`, a listed terminal one, unless the rule says no; true when it did. */
  const apply = (session: string, start: boolean): boolean => {
    if (marks.isOn(session) || (!start && marks.isOff(session))) return false;
    turnOn(session);
    return true;
  };

  return {
    /**
     * Reads the `funtown.terminal_only` of a hook event or hold, before it reaches the town and the holds. Marks the
     * session when it is a listed terminal one and the rule allows it, remembers the field when the session isn't
     * listed yet; true when it marked the session now.
     */
    see(event: HookEvent | null): boolean {
      const session = event?.session_id;
      if (event?.funtown?.terminal_only !== true || typeof session !== "string" || !session) return false;
      // A ghost agent's event is ignored everywhere (the town's rule).
      if (event.agent_id !== undefined && event.agent_type === "") return false;
      const start = event.hook_event_name === "SessionStart" && (event.source === "startup" || event.source === "resume");
      const kind = kindOf(session);
      if (kind === "terminal") return apply(session, start);
      // The time is the last event's, so the field outlives every hold that waits for the same listing.
      if (kind === undefined) waiting.set(session, { at: Date.now(), start: start || waiting.get(session)?.start === true });
      return false;
    },

    /** At each poll, once the list is read: settles what was remembered for the sessions now listed, and forgets what waited over `unlistedMs`. */
    listed(): void {
      const now = Date.now();
      for (const [session, { at, start }] of waiting) {
        const kind = kindOf(session);
        if (kind === "terminal") apply(session, start);
        if (kind !== undefined || now - at > unlistedMs) waiting.delete(session);
      }
    },
  };
}
