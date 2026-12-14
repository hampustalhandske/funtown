import type { LogError } from "./errors.ts";
import { readIfExists, writeAtomic } from "./files.ts";

/** How long an entry whose session is not listed is kept after its time. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** The marks file's content: session id to ms since 1970, for the sessions marked terminal-only and for the ones the user turned off. An id is in one map at most. */
type Maps = { sessions: Record<string, number>; off: Record<string, number> };

/** Who sets a mark: the button's route (a failed write throws and nothing changes) or another source, such as the variable (a failed write is logged and the mark holds in memory). */
export type MarkBy = "button" | "variable";

/** What the server asks of the marks. */
export type Marks = {
  /** True when the session is marked terminal-only. */
  isOn(id: string): boolean;
  /** True when the user turned the session off: it has a mark entry that says no. */
  isOff(id: string): boolean;
  /**
   * Marks the session (`on`) or turns it off, moving its id between the two maps; nothing happens, and nothing is
   * written, when it is already there. By "button" the file is written first and a failed write throws, leaving
   * memory as it was; by "variable" memory changes and a failed write is only logged.
   */
  set(id: string, on: boolean, by: MarkBy): void;
  /** Tells the marks which sessions the list holds now: one with an entry that left it gets its time moved to now and the file is written. */
  listed(ids: Iterable<string>): void;
};

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isTimes = (v: unknown): v is Record<string, number> => isPlain(v) && Object.values(v).every((t) => typeof t === "number" && Number.isFinite(t));

/** The marks in the file at `path`; none when it is missing. Throws when it can't be read or isn't `{ sessions, off }` of times with no id in both. */
function read(path: string): Maps {
  const text = readIfExists(path);
  if (text === undefined) return { sessions: {}, off: {} };
  const found: unknown = JSON.parse(text);
  if (!isPlain(found) || !isTimes(found.sessions) || !isTimes(found.off)) throw new Error("the file is not { sessions, off } of times");
  if (Object.keys(found.sessions).some((id) => id in (found.off as object))) throw new Error("an id is in both sessions and off");
  return { sessions: found.sessions, off: found.off };
}

/**
 * The terminal-only marks, kept in the file at `path` (none: they only fail to save). The file is read once, here; a
 * file that can't be read, or has the wrong shape, is logged as `terminal-only` and means no marks. Each write is the
 * whole file, through a temporary file, and drops the entries over 30 days old whose session is not listed.
 */
export function createMarks(path: string | undefined, logError: LogError): Marks {
  let maps: Maps = { sessions: {}, off: {} };
  try {
    if (path) maps = read(path);
  } catch (err) {
    logError("terminal-only", err, path);
  }
  let inList = new Set<string>();

  /** `next` without its stale entries: over 30 days old and not listed. */
  const pruned = (next: Maps): Maps => {
    const keep = (map: Record<string, number>) =>
      Object.fromEntries(Object.entries(map).filter(([id, at]) => inList.has(id) || Date.now() - at <= KEEP_MS));
    return { sessions: keep(next.sessions), off: keep(next.off) };
  };

  /** Writes `next` (pruned) and makes it the marks; throws, changing nothing, when the write fails. */
  const save = (next: Maps) => {
    if (!path) throw new Error("no terminal-only marks file is set");
    const kept = pruned(next);
    writeAtomic(path, `${JSON.stringify(kept)}\n`);
    maps = kept;
  };

  return {
    isOn: (id) => id in maps.sessions,
    isOff: (id) => id in maps.off,
    set(id, on, by) {
      const [to, from] = on ? (["sessions", "off"] as const) : (["off", "sessions"] as const);
      if (id in maps[to]) return;
      const next = { [to]: { ...maps[to], [id]: Date.now() }, [from]: Object.fromEntries(Object.entries(maps[from]).filter(([other]) => other !== id)) } as Maps;
      if (by === "button") return save(next);
      maps = next;
      if (!path) return;
      try {
        save(next);
      } catch (err) {
        logError("terminal-only", err, id);
      }
    },
    listed(ids) {
      const now = new Set(ids);
      const left = [...inList].filter((id) => !now.has(id) && (id in maps.sessions || id in maps.off));
      inList = now;
      if (left.length === 0) return;
      const moved = (map: Record<string, number>) => Object.fromEntries(Object.entries(map).map(([id, at]) => [id, left.includes(id) ? Date.now() : at]));
      const next = { sessions: moved(maps.sessions), off: moved(maps.off) };
      maps = next;
      if (!path) return;
      try {
        save(next);
      } catch (err) {
        logError("terminal-only", err, left.join(" "));
      }
    },
  };
}
