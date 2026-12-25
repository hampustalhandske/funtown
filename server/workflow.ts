import { execFileAsync } from "./agents.ts";
import { STATIONS, type House, type Parcel, type Station } from "./types.ts";

/** What Funtown reads from a project's `.claude/phase.json`: what a house shows of it, and the characters' tags and stations. */
export type PhaseFile = NonNullable<House["phase"]> & { tags: Map<string, string[]>; stations: Map<string, Station> };

/** `phase` as a house or a lead shows it: without the tags and stations. */
export function shownPhase(phase: PhaseFile): NonNullable<House["phase"]> {
  // parsePhase never sets a field to undefined, so every field but the tags and stations is shown as read.
  const { tags, stations, ...shown } = phase;
  void tags;
  void stations;
  return shown;
}

/** Whether `value` names one of the five stations. */
const isStation = (value: unknown): value is Station => (STATIONS as readonly unknown[]).includes(value);

/** The state of a PR's checks (see `Parcel`). */
export type Checks = Parcel["checks"];

/** An open pull request as `gh pr list` gives it; `redAt` is when its earliest failed check finished (ms), when one carries a time. */
export type Pr = { number: number; title: string; url: string; draft: boolean; head: string; checks: Checks; redAt?: number };

/** What `gh pr checks` files as failed, plus STARTUP_FAILURE, which gh files as pending. */
const FAILED = new Set(["FAILURE", "ERROR", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"]);
/** What a finished check that did not fail says: it is settled. */
const SETTLED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED", "CANCELLED"]);

/**
 * The checks of a PR from its `statusCheckRollup` list. Each item is read as gh reads it: its
 * `state` if it has one, else its `conclusion` once its `status` is COMPLETED, else its `status`.
 * An item that is not an object, or says nothing known, counts as running, so an odd item never
 * puts a fire out. `redAt` is the earliest finish of a failed item (a check run's `completedAt`,
 * a status's `startedAt`), left out when none has a time.
 */
function readChecks(rollup: unknown[]): { checks: Checks; redAt?: number } {
  if (rollup.length === 0) return { checks: "none" };
  let running = false;
  let red = false;
  let redAt: number | undefined;
  for (const item of rollup) {
    const it = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
    const hasState = typeof it.state === "string" && it.state !== "";
    const word = hasState ? it.state : it.status === "COMPLETED" ? it.conclusion : it.status;
    if (typeof word === "string" && FAILED.has(word)) {
      red = true;
      const at = Date.parse(String(hasState ? it.startedAt : it.completedAt));
      if (Number.isFinite(at) && (redAt === undefined || at < redAt)) redAt = at;
    } else if (!(typeof word === "string" && SETTLED.has(word))) running = true;
  }
  return red ? { checks: "red", ...(redAt === undefined ? {} : { redAt }) } : { checks: running ? "running" : "green" };
}

/** The most `steps` a phase file may list. */
const MAX_STEPS = 24;

/** The ticket counts in `raw`: each of `open`, `blocked` and `done` that is a whole number of 0 or more; undefined when it keeps none. */
function readTickets(raw: unknown): PhaseFile["tickets"] {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const counts: NonNullable<PhaseFile["tickets"]> = {};
  for (const key of ["open", "blocked", "done"] as const) {
    const n = (raw as Record<string, unknown>)[key];
    if (typeof n === "number" && Number.isInteger(n) && n >= 0) counts[key] = n;
  }
  return Object.keys(counts).length > 0 ? counts : undefined;
}

/**
 * The phase file's `text`, last written at `at` (ms): its phase, its note when that is a string, its `steps` when that is a
 * list of at most 24 strings, its `goal`, `spec` and `summary` when each is a string, its `tickets` counts that are whole
 * numbers of 0 or more, its `parked.newest` when that is a string, and under `tags` each role or name whose value is a
 * list, with its string labels, and under `stations` each role or name whose value is one of the five stations (a value
 * that is not, or a `stations` that is not a plain object, is dropped). Throws when the text isn't JSON or has no string `phase`; other fields, and a field of
 * the wrong type, are ignored.
 */
export function parsePhase(text: string, at: number): PhaseFile {
  const raw = JSON.parse(text) as Record<string, unknown> | null;
  if (typeof raw?.phase !== "string") throw new Error('the file has no string "phase"');
  const tags = new Map<string, string[]>();
  if (typeof raw.tags === "object" && raw.tags !== null) {
    for (const [key, labels] of Object.entries(raw.tags)) {
      if (Array.isArray(labels)) tags.set(key, labels.filter((l) => typeof l === "string"));
    }
  }
  const stations = new Map<string, Station>();
  if (typeof raw.stations === "object" && raw.stations !== null && !Array.isArray(raw.stations)) {
    for (const [key, station] of Object.entries(raw.stations)) {
      if (isStation(station)) stations.set(key, station);
    }
  }
  const steps = Array.isArray(raw.steps) && raw.steps.length <= MAX_STEPS && raw.steps.every((s) => typeof s === "string");
  const tickets = readTickets(raw.tickets);
  const newest = (raw.parked as { newest?: unknown } | null)?.newest;
  return {
    phase: raw.phase,
    ...(typeof raw.note === "string" ? { note: raw.note } : {}),
    ...(steps ? { steps: raw.steps as string[] } : {}),
    ...(typeof raw.goal === "string" ? { goal: raw.goal } : {}),
    ...(typeof raw.spec === "string" ? { spec: raw.spec } : {}),
    ...(typeof raw.summary === "string" ? { summary: raw.summary } : {}),
    ...(tickets ? { tickets } : {}),
    ...(typeof newest === "string" ? { parked: { newest } } : {}),
    at,
    tags,
    stations,
  };
}

/**
 * What gh says on stderr when a folder has no GitHub repo: not a git repository, no remotes, and no remote
 * that points to a GitHub host. Matched by text, so a changed text makes that house fog, never fire. The
 * first is gh's full text, because git's "not a git repository: <path>" also names a broken worktree.
 */
const NO_GITHUB = [
  "not a git repository (or any of the parent directories)",
  "no git remotes found",
  "none of the git remotes configured for this repository point to a known GitHub host",
];

/**
 * What `gh pr list` with `args` prints in the folder `cwd` (run as `gh`, never through a shell, for at most `ms`), or
 * undefined when gh says the folder has no GitHub repo. Rejects with gh's error output, or that it timed out when it gave
 * none, also when it prints more than `maxBytes` (default 1 MB); `signal` kills gh, and the promise settles once it has exited.
 */
async function ghList(gh: string, cwd: string, args: string[], signal: AbortSignal, ms: number, maxBytes = 1024 * 1024): Promise<string | undefined> {
  const call = execFileAsync(gh, ["pr", "list", ...args], { cwd, timeout: ms, killSignal: "SIGKILL", signal, maxBuffer: maxBytes });
  // Node rejects an aborted call at once, while gh is still being stopped.
  const exited = new Promise<void>((resolve) => call.child.once("close", () => resolve()));
  try {
    return (await call).stdout;
  } catch (err) {
    // `killSignal` is only for the timeout and for too much output: an aborted call gets SIGTERM, which gh could ignore. Nothing happens when it has already exited.
    call.child.kill("SIGKILL");
    await exited;
    const { stderr, message, killed } = err as { stderr?: string; message: string; killed?: boolean };
    if (NO_GITHUB.some((text) => stderr?.includes(text))) return undefined;
    throw new Error(stderr?.trim() || (killed ? `timed out after ${ms / 1000} s` : message), { cause: err });
  }
}

/**
 * A pull request the user merged: its link, which says which repo it is in, when it merged (ms), and its number and
 * title as written, each absent when gh gives no whole number or no string.
 */
export type Merged = { url: string; mergedAt: number; number?: number; title?: string };

/**
 * The PRs the user merged (`--author @me`, at most 1,000) in the repository in `cwd`, from `gh pr list --state merged`;
 * `[]` when gh says the folder has no GitHub repo. Rejects with gh's error output, or when its output isn't a list of
 * `{ mergedAt, url }` with a real date and a string; `signal` kills gh, and the promise settles once it has exited. gh may take `ms`
 * and print 8 MB, room for 1,000 long titles.
 */
export async function listMerged(gh: string, cwd: string, signal: AbortSignal, ms: number): Promise<Merged[]> {
  const args = ["--state", "merged", "--author", "@me", "--limit", "1000", "--json", "mergedAt,url,title,number"];
  const out = await ghList(gh, cwd, args, signal, ms, 8 * 1024 * 1024);
  if (out === undefined) return [];
  const list: unknown = JSON.parse(out);
  const read = (p: { mergedAt?: unknown; url?: unknown; number?: unknown; title?: unknown } | null): Merged | undefined => {
    const mergedAt = typeof p?.mergedAt === "string" ? Date.parse(p.mergedAt) : NaN;
    if (typeof p?.url !== "string" || !Number.isFinite(mergedAt)) return undefined;
    return {
      url: p.url,
      mergedAt,
      ...(Number.isInteger(p.number) ? { number: p.number as number } : {}),
      ...(typeof p.title === "string" ? { title: p.title } : {}),
    };
  };
  const merged = Array.isArray(list) ? list.map(read) : [];
  if (!Array.isArray(list) || merged.includes(undefined)) throw new Error("gh pr list output is not a list of merged PRs");
  return merged as Merged[];
}

/**
 * The open PRs the user opened (`--author @me`) in the repository in `cwd`, newest number first,
 * from `gh pr list`; `[]` when gh says the folder has no GitHub repo. Rejects with gh's error output, or when its
 * output isn't a list of PRs; `signal` kills gh, and the promise settles once it has exited. gh may take `ms`.
 */
export async function listPrs(gh: string, cwd: string, signal: AbortSignal, ms: number): Promise<Pr[]> {
  const out = await ghList(gh, cwd, ["--state", "open", "--json", "number,title,url,isDraft,headRefOid,statusCheckRollup", "--limit", "50", "--author", "@me"], signal, ms);
  if (out === undefined) return [];
  type Raw = { number: number; title: string; url: string; isDraft: boolean; headRefOid: string; statusCheckRollup: unknown[] };
  const list: unknown = JSON.parse(out);
  const valid = (p: Partial<Raw> | null) =>
    typeof p?.number === "number" && typeof p.title === "string" && typeof p.url === "string" && typeof p.isDraft === "boolean" && typeof p.headRefOid === "string" &&
    Array.isArray(p.statusCheckRollup);
  if (!Array.isArray(list) || !list.every(valid)) throw new Error("gh pr list output is not a list of PRs");
  return (list as Raw[])
    .map((p) => ({ number: p.number, title: p.title, url: p.url, draft: p.isDraft, head: p.headRefOid, ...readChecks(p.statusCheckRollup) }))
    .sort((a, b) => b.number - a.number);
}
