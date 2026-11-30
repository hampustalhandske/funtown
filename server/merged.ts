import { basename } from "node:path";
import type { LogError } from "./errors.ts";
import type { Stats } from "./types.ts";
import { listMerged, type Merged } from "./workflow.ts";

/**
 * The PRs the user merged, per house, kept for the stats panel. `poll(cwds)` runs `gh pr list --state merged` in each
 * of `cwds` when it first sees the folder and then every `everyMs`; a failed call is tried again at the next turn, not
 * sooner, and keeps the house's last list. `prs(now)` is the panel's numbers at the clock `now`. `close()` stops the
 * calls still running and settles once they have exited.
 */
export function createMerged(opts: { gh: string; everyMs: number; logError: LogError; changed: () => void }) {
  // cwd -> its merged PRs, from the last gh call that worked
  const lists = new Map<string, Merged[]>();
  // cwd -> when that call worked, or said there is no GitHub repo (the server's clock)
  const readAt = new Map<string, number>();
  // cwd -> when its last call started
  const asked = new Map<string, number>();
  // cwd -> its call still running
  const running = new Map<string, Promise<void>>();
  // cwd -> why its last call failed, while it keeps failing
  const failing = new Map<string, string>();
  const abort = new AbortController();
  let closed = false;
  // the houses asked about now, in the order the server gave them
  let polled: string[] = [];

  return {
    /** Asks each of `cwds` that was never asked or was last asked `everyMs` ago; forgets the lists and failures of other folders. */
    poll(cwds: string[]): void {
      polled = cwds;
      for (const map of [lists, readAt, asked, failing]) for (const cwd of map.keys()) if (!cwds.includes(cwd)) map.delete(cwd);
      for (const cwd of cwds) {
        if (running.has(cwd) || Date.now() - (asked.get(cwd) ?? -Infinity) < opts.everyMs) continue;
        asked.set(cwd, Date.now());
        const call = listMerged(opts.gh, cwd, abort.signal)
          .then(
            (list) => {
              if (closed || !asked.has(cwd)) return;
              lists.set(cwd, list);
              readAt.set(cwd, Date.now());
              failing.delete(cwd);
              opts.changed();
            },
            (err: Error) => {
              // An answer that comes after its house went away, or the server closed, is dropped.
              if (closed || !asked.has(cwd)) return;
              if (!failing.has(cwd)) opts.logError("merged", err.message, cwd);
              failing.set(cwd, err.message);
              opts.changed();
            },
          )
          .catch((err) => opts.logError("merged", err))
          .finally(() => running.delete(cwd));
        running.set(cwd, call);
      }
    },

    /**
     * The panel's PR numbers at the clock `now` (ms): today's merges (from the server's local midnight), all merges and
     * when the oldest house was last read, together once every polled house has been read; each PR counted once by its
     * link. `error` names the first house whose last call failed, with the first line of gh's error.
     */
    prs(now: number): Stats["prs"] {
      const prs: Stats["prs"] = {};
      const failed = polled.find((cwd) => failing.has(cwd));
      if (failed !== undefined) prs.error = `${basename(failed) || failed}: ${failing.get(failed)!.split("\n")[0].trim()}`;
      if (polled.length > 0 && polled.every((cwd) => readAt.has(cwd))) {
        const mergedAt = new Map<string, number>();
        for (const cwd of polled) for (const pr of lists.get(cwd)!) mergedAt.set(pr.url, pr.mergedAt);
        const midnight = new Date(now).setHours(0, 0, 0, 0);
        prs.today = [...mergedAt.values()].filter((at) => at >= midnight).length;
        prs.total = mergedAt.size;
        prs.at = Math.min(...polled.map((cwd) => readAt.get(cwd)!));
      }
      return prs;
    },

    /** Stops the calls running now and settles once they have exited; later answers are dropped. */
    async close(): Promise<void> {
      closed = true;
      abort.abort();
      await Promise.all(running.values());
    },
  };
}
