import type { UsageWindow } from "./types.ts";

/** Claude Code's two usage windows, by the key it gives each under `rate_limits` and by the name the State gives it. */
const WINDOWS = [["five_hour", "fiveHour"], ["seven_day", "sevenDay"]] as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The usage windows the leads' status line events bring, for the stats panel.
 *
 * A status line also runs when no reply has come, and then it can repeat the numbers it last had. So the server keeps each
 * session's last `requests` count and takes an event's windows only when the session is listed, its count was already
 * known, and the count differs from it (lower counts too). Any other valid event only sets the count. A count of a session
 * that isn't listed is forgotten once its last event is older than `unlistedMs`.
 *
 * `listed(session)` says whether Funtown shows the session as a lead. `changed()` is called when the windows change.
 */
export function createUsage(opts: { unlistedMs: number; listed: (session: string) => boolean; changed: () => void }) {
  // session id -> its last request count and when its last event came (the server's clock)
  const counts = new Map<string, { requests: number; at: number }>();
  const windows: { fiveHour?: UsageWindow; sevenDay?: UsageWindow } = {};

  /** Forgets the counts of sessions that aren't listed and were last heard from more than `unlistedMs` ago. */
  const expire = (now = Date.now()) => {
    for (const [session, { at }] of counts) if (now - at > opts.unlistedMs && !opts.listed(session)) counts.delete(session);
  };

  /** The window `raw` (`{ used_percentage, resets_at }` as Claude Code gives it) as the State holds it, or undefined when it is invalid or has reset. */
  const windowOf = (raw: unknown, now: number): UsageWindow | undefined => {
    if (!isObject(raw)) return undefined;
    const { used_percentage: used, resets_at: resets } = raw;
    if (typeof used !== "number" || !Number.isFinite(used) || used < 0 || used > 100) return undefined;
    if (typeof resets !== "number" || !Number.isFinite(resets) || resets <= 0 || resets * 1000 <= now) return undefined;
    return { left: Math.min(100, Math.max(0, Math.round(100 - used))), resetsAt: resets * 1000, at: now };
  };

  return {
    /**
     * Takes one `StatusLine` event, as posted, of any shape: an event with no string session id, or a `requests` that isn't
     * a whole number of 0 or more (absent counts as 0), is ignored whole.
     */
    reading(event: unknown): void {
      const now = Date.now();
      expire(now);
      if (!isObject(event)) return;
      const { session_id: session, rate_limits: limits } = event;
      const requests = event.requests === undefined ? 0 : event.requests;
      if (typeof session !== "string" || session === "") return;
      if (typeof requests !== "number" || !Number.isInteger(requests) || requests < 0) return;
      const known = counts.get(session);
      counts.set(session, { requests, at: now });
      if (known === undefined || known.requests === requests || !opts.listed(session)) return;
      let changed = false;
      for (const [key, name] of WINDOWS) {
        const window = isObject(limits) ? windowOf(limits[key], now) : undefined;
        if (window === undefined) continue;
        windows[name] = window;
        changed = true;
      }
      if (changed) opts.changed();
    },

    /** Forgets the counts that waited too long for their session to be listed. */
    expire,

    /** The windows read so far; a window is absent until first read and stays after its reset. */
    windows(): { fiveHour?: UsageWindow; sevenDay?: UsageWindow } {
      return { ...windows };
    },
  };
}
