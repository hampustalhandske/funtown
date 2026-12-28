import { basename } from "node:path";
import type { LogError } from "./errors.ts";
import { oneLine } from "./one-line.ts";
import type { LastMerged, Stats } from "./types.ts";
import { listMerged, type Merged } from "./workflow.ts";

/** The most characters of a merged PR's title that are shown. */
const MAX_TITLE = 200;

/**
 * The PRs the user merged, per house, kept for the stats panel and each house; `changed` runs after each answer it keeps.
 * A house is asked every `everyMs`, and sooner after one of its open PRs left the list (see `openRead`).
 */
export function createMerged(opts: { gh: string; ghMs: number; everyMs: number; logError: LogError; changed: () => void }) {
  // cwd -> its merged PRs, from the last gh call that worked (none when it said there is no GitHub repo), and when that was (the server's clock)
  const reads = new Map<string, { list: Merged[]; at: number }>();
  // cwd -> when its last call started
  const asked = new Map<string, number>();
  // cwd -> its call still running
  const running = new Map<string, Promise<void>>();
  // cwd -> why its last call failed, while it keeps failing
  const failing = new Map<string, string>();
  const abort = new AbortController();
  // the houses asked about now, in the order the server gave them
  let polled: string[] = [];
  // cwd -> the open PRs that left it and are not yet accounted for: `due` until a call starts for them, `last` on the second try
  const marks = new Map<string, { numbers: number[]; due: boolean; last: boolean }>();

  /** Starts a merged call for `cwd`, unless one is running or the server closed. */
  const ask = (cwd: string): void => {
    if (running.has(cwd) || abort.signal.aborted) return;
    // The mark this call answers: a PR that leaves while it runs sets a new one, which it leaves alone.
    const mark = marks.get(cwd);
    if (mark) mark.due = false;
    asked.set(cwd, Date.now());
    const call = listMerged(opts.gh, cwd, abort.signal, opts.ghMs)
      .then(
        (list) => {
          if (abort.signal.aborted || !asked.has(cwd)) return;
          reads.set(cwd, { list, at: Date.now() });
          failing.delete(cwd);
          if (mark && marks.get(cwd) === mark) {
            const missing = mark.numbers.filter((n) => !list.some((pr) => pr.number === n));
            if (missing.length === 0 || mark.last) marks.delete(cwd);
            else marks.set(cwd, { numbers: missing, due: false, last: true });
          }
          opts.changed();
        },
        (err: Error) => {
          // An answer that comes after its house went away, or the server closed, is dropped.
          if (abort.signal.aborted || !asked.has(cwd)) return;
          if (!failing.has(cwd)) opts.logError("merged", err.message, cwd);
          failing.set(cwd, err.message);
          opts.changed();
        },
      )
      .catch((err) => opts.logError("merged", err))
      .finally(() => {
        running.delete(cwd);
        if (marks.get(cwd)?.due) ask(cwd);
      });
    running.set(cwd, call);
  };

  return {
    /**
     * Asks each of `cwds` that was never asked or was last asked `everyMs` ago, also when that call failed; a failed
     * call keeps the house's last list. Forgets the lists, failures and marks of other folders.
     */
    poll(cwds: string[]): void {
      polled = cwds;
      for (const map of [reads, asked, failing, marks]) for (const cwd of map.keys()) if (!cwds.includes(cwd)) map.delete(cwd);
      for (const cwd of cwds) if (Date.now() - (asked.get(cwd) ?? -Infinity) >= opts.everyMs) ask(cwd);
    },

    /**
     * Takes a good read of the open PRs of the house at `cwd`, with the numbers in the read before that it lacks. Those
     * mark the house: its merged PRs are asked at once, or as soon as a running call ends, and again at each later good
     * open read until a call that started after the mark works. An answer without one of them is asked once more, at
     * the next good open read, and then left to `everyMs`.
     */
    openRead(cwd: string, left: number[]): void {
      if (left.length > 0) marks.set(cwd, { numbers: [...(marks.get(cwd)?.numbers ?? []), ...left], due: true, last: false });
      if (marks.has(cwd)) ask(cwd);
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
      if (polled.length > 0 && polled.every((cwd) => reads.has(cwd))) {
        const mergedAt = new Map<string, number>();
        for (const cwd of polled) for (const pr of reads.get(cwd)!.list) mergedAt.set(pr.url, pr.mergedAt);
        const midnight = new Date(now).setHours(0, 0, 0, 0);
        prs.today = [...mergedAt.values()].filter((at) => at >= midnight).length;
        prs.total = mergedAt.size;
        prs.at = Math.min(...polled.map((cwd) => reads.get(cwd)!.at));
      }
      return prs;
    },

    /**
     * How many PRs have merged in the house at `cwd`, each counted once by its link, from its last good read (0 when gh
     * said there is no GitHub repo); undefined until that first read, and for a folder that is not polled.
     */
    count(cwd: string): number | undefined {
      const read = reads.get(cwd);
      return read && new Set(read.list.map((pr) => pr.url)).size;
    },

    /**
     * The house's merged PR with the latest merge time, from its last good read, its title on one line; undefined with no
     * merged PR, before the first read, and when that entry lacks a number or a title.
     */
    last(cwd: string): LastMerged | undefined {
      let newest: Merged | undefined;
      for (const pr of reads.get(cwd)?.list ?? []) if (!newest || pr.mergedAt > newest.mergedAt) newest = pr;
      if (newest?.number === undefined || newest.title === undefined) return undefined;
      return { number: newest.number, title: oneLine(newest.title, MAX_TITLE), url: newest.url, at: newest.mergedAt };
    },

    /** Stops the calls running now and settles once they have exited; later answers are dropped. */
    async close(): Promise<void> {
      abort.abort();
      await Promise.all(running.values());
    },
  };
}
