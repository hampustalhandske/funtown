import { isObject } from "./json.ts";
import type { UsageWindow } from "./types.ts";

/** Claude Code's two usage windows, by the key it gives each under `rate_limits` and by the name the State gives it. */
export const WINDOWS = [["five_hour", "fiveHour"], ["seven_day", "sevenDay"]] as const;

/**
 * The usage windows the sessions' status line events bring, for the stats panel.
 *
 * Any session's event is a reading, listed or not, and each window in it is decided alone by its numbers: it is taken when
 * no window is held, or the held one resets earlier, or at the same reset with no more left than the held one. So a stale repeat
 * (an idle session's status line, a post that came late) loses to newer numbers, and nothing about a session is kept:
 * the first event after a restart counts. Taking a window sets its `at` to now, so two sessions posting the same numbers
 * keep the coin's age fresh.
 *
 * `changed()` is called when the windows change.
 */
export function createUsage(opts: { changed: () => void }) {
  const windows: { fiveHour?: UsageWindow; sevenDay?: UsageWindow } = {};

  /** The window `raw` (`{ used_percentage, resets_at }` as Claude Code gives it) as the State holds it, or undefined when it is invalid or has reset. */
  const windowOf = (raw: unknown, now: number): UsageWindow | undefined => {
    if (!isObject(raw)) return undefined;
    const { used_percentage: used, resets_at: resets } = raw;
    if (typeof used !== "number" || !Number.isFinite(used) || used < 0 || used > 100) return undefined;
    if (typeof resets !== "number" || Number.isNaN(new Date(resets * 1000).getTime()) || resets * 1000 <= now) return undefined;
    return { left: Math.round(100 - used), resetsAt: resets * 1000, at: now };
  };

  return {
    /** Takes one `StatusLine` event, as posted, of any shape: one with no non-empty string session id is ignored, and an invalid window is skipped alone. */
    reading(event: unknown): void {
      if (!isObject(event)) return;
      const { session_id: session, rate_limits: limits } = event;
      if (typeof session !== "string" || session === "" || !isObject(limits)) return;
      const now = Date.now();
      let changed = false;
      for (const [key, name] of WINDOWS) {
        const window = windowOf(limits[key], now);
        const held = windows[name];
        if (window === undefined) continue;
        if (held !== undefined && (window.resetsAt < held.resetsAt || (window.resetsAt === held.resetsAt && window.left > held.left))) continue;
        windows[name] = window;
        changed = true;
      }
      if (changed) opts.changed();
    },

    /** The windows read so far; a window is absent until first read and stays after its reset. */
    windows(): { fiveHour?: UsageWindow; sevenDay?: UsageWindow } {
      return { ...windows };
    },
  };
}
