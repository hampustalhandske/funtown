import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { alive, errorLines, fakeClaude, houseAt, listed, listedBg, merged, pr, postPage, projectsPath, realDir, sleep, start, townWhere, until } from "./helpers.ts";
import { FakeClaude } from "./fake-claude.ts";

const GH_ARGS = ["pr", "list", "--state", "merged", "--author", "@me", "--limit", "1000", "--json", "mergedAt,url,title,number"];
const HOUR = 60 * 60 * 1000;

/** The local midnight that starts today, built the plain way: a date with no time of day. */
const midnight = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

/**
 * A server whose projects file holds `cwds` (default: one fresh folder), with no sessions, asking
 * for merged PRs every `mergedMs` (default 100 ms) and logging errors to a file in a fresh folder.
 */
async function serve(opts: { cwds?: string[]; fake?: FakeClaude; mergedMs?: number; ghMs?: number } = {}) {
  const cwds = opts.cwds ?? [realDir()];
  const path = projectsPath();
  writeFileSync(path, JSON.stringify(cwds));
  const log = join(realDir(), "errors.log");
  const fake = opts.fake ?? fakeClaude();
  const s = await start({ fake, projects: path, prMs: 100, mergedMs: opts.mergedMs ?? 100, ghMs: opts.ghMs, errorLog: log });
  const mergedLines = () => errorLines(log).filter((l) => l.source === "server" && l.step === "merged");
  return { ...s, cwds, fake, mergedLines };
}

/** The first Town state whose merged-PR numbers are there. */
const withNumbers = (url: string) => townWhere(url, (t) => t.stats.prs.total !== undefined);

describe("the merged PR call", () => {
  it("runs_gh_pr_list_merged_without_a_shell_in_each_houses_folder_and_never_in_the_open_lists_record", async () => {
    // Catches a changed argument list, a shell that spaces and quotes break, and merged calls landing in the record the open-call tests read.
    const cwd = join(realDir(), "my app 'x' \"y\"");
    mkdirSync(cwd);
    const gh = FakeClaude.install(join(realDir(), "gh dir 'x' \"y\""));
    const s = await serve({ cwds: [cwd], fake: gh, mergedMs: 60_000 });
    await withNumbers(s.url);
    // The open-list gh process starts beside the merged one and can record its call after the merged one is broadcast.
    await until(() => gh.prCalls().length > 0);
    expect(gh.mergedCalls()).toEqual([{ cwd, argv: GH_ARGS }]);
    expect(gh.prCalls().filter((c) => c.argv.includes("merged"))).toEqual([]);
  });

  it("asks_a_house_once_when_it_first_sees_it_and_again_only_after_the_interval_a_server_option", async () => {
    // Catches asking every poll (it would spend GitHub's hourly budget) and an interval that is not the option.
    const slow = await serve({ mergedMs: 60_000 });
    await withNumbers(slow.url);
    await sleep(500); // five polls
    expect(slow.fake.mergedCalls()).toHaveLength(1);

    const fast = await serve({ mergedMs: 150 });
    await until(() => fast.fake.mergedCalls().length >= 3);
  });

  it("a_house_added_later_is_asked_at_once_though_the_interval_has_not_passed", async () => {
    // Catches a house waiting a whole interval for its first reading.
    const [a, b] = [realDir(), realDir()];
    const s = await serve({ cwds: [a], mergedMs: 60_000 });
    await withNumbers(s.url);
    expect((await postPage(s, "/projects", { cwd: b })).status).toBe(201);
    await until(() => s.fake.mergedCalls().some((c) => c.cwd === b));
    expect(s.fake.mergedCalls().map((c) => c.cwd).sort()).toEqual([a, b].sort());
  });
});

describe("the numbers in the State", () => {
  it("a_state_with_no_polled_house_still_has_stats_with_no_numbers_and_no_usage", async () => {
    // Catches `stats` missing, and numbers shown for no house at all.
    const s = await start({ projects: projectsPath() });
    await sleep(300);
    expect((await townWhere(s.url, () => true)).stats).toEqual({ prs: {}, usage: {} });
  });

  it("today_counts_from_local_midnight_and_the_total_counts_every_merged_pr", async () => {
    // Catches a midnight in UTC, a boundary that drops the PR merged at 00:00:00, and today counting everything.
    const cwd = realDir();
    const fake = fakeClaude().merged(cwd, [
      merged(1, new Date(midnight().getTime() - 1)),
      merged(2, midnight()),
      merged(3, new Date()),
      merged(4, new Date(midnight().getTime() - 30 * 24 * HOUR)),
    ]);
    const before = Date.now();
    const s = await serve({ cwds: [cwd], fake });
    const { prs } = (await withNumbers(s.url)).stats;
    expect(prs).toMatchObject({ today: 2, total: 4 });
    expect(prs.at!).toBeGreaterThanOrEqual(before);
    expect(prs.at!).toBeLessThanOrEqual(Date.now());
    expect(prs).not.toHaveProperty("error");
  });

  it("today_rolls_over_at_the_servers_local_midnight_without_a_new_call", async () => {
    // Catches `today` frozen when the numbers were read: yesterday's merges would show as today's after midnight.
    const cwd = realDir();
    const d = new Date();
    const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const fake = fakeClaude().merged(cwd, [merged(1, new Date(nextMidnight - 60_000)), merged(2, new Date())]);
    const s = await serve({ cwds: [cwd], fake, mergedMs: 365 * 24 * HOUR });
    expect((await withNumbers(s.url)).stats.prs).toMatchObject({ today: 2, total: 2 });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(nextMidnight + 60_000);
      const t = await townWhere(s.url, (x) => x.stats.prs.today === 0);
      expect(t.stats.prs.total).toBe(2);
    } finally {
      vi.useRealTimers();
    }
    expect(fake.mergedCalls()).toHaveLength(1);
  });

  it("the_total_adds_up_the_houses_and_a_pr_two_houses_share_counts_once", async () => {
    // Catches two checkouts of one repo counting each PR twice, and a house left out of the total.
    const [a, b] = [realDir(), realDir()];
    const fake = fakeClaude()
      .merged(a, [merged(1, new Date()), merged(2, new Date(midnight().getTime() - HOUR))])
      .merged(b, [merged(1, new Date()), merged(3, new Date())]);
    const s = await serve({ cwds: [a, b], fake });
    expect((await withNumbers(s.url)).stats.prs).toMatchObject({ today: 2, total: 3 });
  });

  it("no_numbers_show_until_every_house_is_read_and_then_all_come_together", async () => {
    // Catches part of a sum shown as the whole.
    const [a, b] = [realDir(), realDir()];
    const fake = fakeClaude().merged(a, [merged(1, new Date())]).mergedFail(b, "HTTP 502: Bad Gateway");
    const s = await serve({ cwds: [a, b], fake });
    await until(() => fake.mergedCalls().some((c) => c.cwd === b));
    await sleep(300);
    const waiting = await townWhere(s.url, () => true);
    expect(waiting.stats.prs.today).toBeUndefined();
    expect(waiting.stats.prs.total).toBeUndefined();
    expect(waiting.stats.prs.at).toBeUndefined();
    expect(waiting.stats.prs.error).toBe(`${basename(b)}: HTTP 502: Bad Gateway`);

    fake.merged(b, [merged(2, new Date())]);
    const t = await withNumbers(s.url);
    expect(t.stats.prs).toMatchObject({ today: 2, total: 2 });
    expect(t.stats.prs).not.toHaveProperty("error");
  });

  it("at_is_the_oldest_houses_last_good_read_because_a_sum_is_only_as_fresh_as_its_oldest_part", async () => {
    // Catches `at` taken from the newest read, or moved by a failed one.
    const [a, b] = [realDir(), realDir()];
    const fake = fakeClaude().merged(a, [merged(1, new Date())]).merged(b, [merged(2, new Date())]);
    const s = await serve({ cwds: [a, b], fake });
    await withNumbers(s.url);
    fake.mergedFail(a, "HTTP 502");
    await townWhere(s.url, (t) => t.stats.prs.error !== undefined);
    await sleep(300); // house b is read again, so house a's last good read is the oldest
    const stuck = (await townWhere(s.url, () => true)).stats.prs.at!;
    await sleep(300); // and again
    const t = await townWhere(s.url, () => true);
    expect(t.stats.prs.at).toBe(stuck);
    expect(t.stats.prs.at!).toBeLessThan(Date.now() - 500);
    expect(t.stats.prs.total).toBe(2);
  });

  it("a_removed_project_leaves_the_sum_and_takes_its_failure_with_it", async () => {
    // Catches a removed house still counted, or still blamed.
    const [a, b] = [realDir(), realDir()];
    const fake = fakeClaude().merged(a, [merged(1, new Date())]).merged(b, [merged(2, new Date())]);
    const s = await serve({ cwds: [a, b], fake });
    expect((await withNumbers(s.url)).stats.prs.total).toBe(2);
    fake.mergedFail(b, "HTTP 502");
    await townWhere(s.url, (t) => t.stats.prs.error !== undefined);
    expect((await postPage(s, "/projects/remove", { cwd: b })).status).toBe(204);
    const t = await townWhere(s.url, (x) => x.stats.prs.total === 1);
    expect(t.stats.prs).not.toHaveProperty("error");
  });

  it("an_answer_arriving_after_its_house_was_removed_is_dropped_and_not_logged", async () => {
    // Catches a late failure from a removed project filling the log or the State.
    const [a, b] = [realDir(), realDir()];
    const fake = fakeClaude().merged(a, [merged(1, new Date())]).mergedFail(b, "HTTP 502");
    fake.delayMerged(1500);
    const s = await serve({ cwds: [a, b], fake });
    await until(() => fake.mergedCalls().some((c) => c.cwd === b));
    expect((await postPage(s, "/projects/remove", { cwd: b })).status).toBe(204);
    // The server drops a removed project at its next session list, so the answer must come after that one.
    await townWhere(s.url, (t) => !t.houses.some((h) => h.cwd === b));
    await sleep(1900);
    expect(s.mergedLines()).toEqual([]);
    expect((await townWhere(s.url, () => true)).stats.prs).not.toHaveProperty("error");
  });
});

describe("a house's own merged count", () => {
  /** The house at `cwd` in the first Town state where `where` holds for its count. */
  const houseWhere = async (url: string, cwd: string, where: (merged: number | undefined) => boolean) =>
    houseAt(await townWhere(url, (t) => where(houseAt(t, cwd)?.merged)), cwd)!;

  it("is_absent_before_the_houses_first_read_and_the_count_after_it", async () => {
    // Catches a 0 shown for a house never read, and a count that never reaches the house.
    const cwd = realDir();
    const fake = fakeClaude().merged(cwd, [merged(1, new Date()), merged(2, new Date())]);
    fake.delayMerged(400);
    const s = await serve({ cwds: [cwd], fake });
    const waiting = await townWhere(s.url, (t) => houseAt(t, cwd) !== undefined);
    expect(houseAt(waiting, cwd)).not.toHaveProperty("merged");
    expect((await houseWhere(s.url, cwd, (m) => m !== undefined)).merged).toBe(2);
  });

  it("counts_a_pr_listed_twice_once_by_its_link", async () => {
    // Catches a count of list entries instead of links.
    const cwd = realDir();
    const fake = fakeClaude().merged(cwd, [merged(1, new Date()), merged(1, new Date()), merged(2, new Date())]);
    const s = await serve({ cwds: [cwd], fake });
    expect((await houseWhere(s.url, cwd, (m) => m !== undefined)).merged).toBe(2);
  });

  it("a_failed_read_keeps_the_last_count", async () => {
    // Catches a failure that blanks or zeroes the house's count.
    const cwd = realDir();
    const fake = fakeClaude().merged(cwd, [merged(1, new Date()), merged(2, new Date())]);
    const s = await serve({ cwds: [cwd], fake });
    await houseWhere(s.url, cwd, (m) => m === 2);
    fake.mergedFail(cwd, "HTTP 502");
    await townWhere(s.url, (t) => t.stats.prs.error !== undefined);
    expect(houseAt(await townWhere(s.url, () => true), cwd)!.merged).toBe(2);
  });

  it("a_folder_with_no_github_repo_reads_zero", async () => {
    // Catches a house with no repo staying absent for ever.
    const cwd = realDir();
    const fake = fakeClaude().mergedFail(cwd, "no git remotes found");
    const s = await serve({ cwds: [cwd], fake });
    expect((await houseWhere(s.url, cwd, (m) => m !== undefined)).merged).toBe(0);
  });

  it("two_houses_in_one_repo_show_the_same_count_and_the_stats_total_is_unchanged", async () => {
    // Catches a count shared out between houses, and the panel's total moving with the per-house count.
    const [a, b] = [realDir(), realDir()];
    const list = [merged(1, new Date()), merged(2, new Date())];
    const fake = fakeClaude().merged(a, list).merged(b, list);
    const s = await serve({ cwds: [a, b], fake });
    const t = await townWhere(s.url, (x) => houseAt(x, a)?.merged !== undefined && houseAt(x, b)?.merged !== undefined);
    expect([houseAt(t, a)!.merged, houseAt(t, b)!.merged]).toEqual([2, 2]);
    expect((await withNumbers(s.url)).stats.prs).toMatchObject({ today: 2, total: 2 });
  });

  it("the_stewards_house_has_none", async () => {
    // Catches a count on the house that is never polled.
    const project = realDir();
    const stewardDir = join(realDir(), "steward");
    const short = "5eed0002";
    const journal = join(realDir(), "journal.jsonl");
    writeFileSync(journal, `${JSON.stringify({ kind: "steward", at: Date.now() - 60_000, shortId: short })}\n`);
    const fake = fakeClaude()
      .list([listed("s1", project), listedBg(`${short}-0000-4000-8000-000000000000`, stewardDir, { name: "steward" })])
      .merged(project, [merged(1, new Date())]);
    const s = await start({ fake, journal, stewardDir, prMs: 100, mergedMs: 100 });
    const t = await townWhere(s.url, (x) => houseAt(x, stewardDir)?.leads.length === 1 && houseAt(x, project)?.merged === 1);
    expect(houseAt(t, stewardDir)).not.toHaveProperty("merged");
    expect(houseAt(t, stewardDir)).not.toHaveProperty("lastMerged");
    expect(houseAt(t, project)).toHaveProperty("lastMerged.number", 1);
  });
});

describe("the steward's house", () => {
  it("is_never_asked_for_merged_prs_so_it_never_holds_the_numbers_back", async () => {
    // Catches the steward's folder, which has no GitHub repo to read, being polled: the coin would wait on it for ever.
    const project = realDir();
    const stewardDir = join(realDir(), "steward");
    const short = "5eed0001";
    const journal = join(realDir(), "journal.jsonl");
    writeFileSync(journal, `${JSON.stringify({ kind: "steward", at: Date.now() - 60_000, shortId: short })}\n`);
    const fake = fakeClaude()
      .list([listed("s1", project), listedBg(`${short}-0000-4000-8000-000000000000`, stewardDir, { name: "steward" })])
      .merged(project, [merged(1, new Date())]);
    const s = await start({ fake, journal, stewardDir, prMs: 100, mergedMs: 100 });
    const t = await townWhere(s.url, (x) => houseAt(x, stewardDir)?.leads.length === 1 && x.stats.prs.total !== undefined);
    expect(t.stats.prs).toMatchObject({ today: 1, total: 1 });
    await sleep(300);
    expect(fake.mergedCalls().map((c) => c.cwd)).not.toContain(stewardDir);
    expect(fake.mergedCalls().length).toBeGreaterThan(0);
  });
});

describe("a call that fails, or answers oddly", () => {
  /** A server with one house gh has read once (PR 7 merged now), and the house's folder. */
  async function readOnce() {
    const cwd = realDir();
    const fake = fakeClaude().merged(cwd, [merged(7, new Date())]);
    const s = await serve({ cwds: [cwd], fake });
    const first = (await withNumbers(s.url)).stats.prs;
    return { ...s, cwd, first };
  }

  it("a_failed_call_keeps_the_numbers_and_at_sets_error_with_the_project_and_gh_first_line_and_logs_once_until_it_works", async () => {
    // Catches numbers dropped or `at` moved by a failure, a log line per try, and an error that stays after gh works.
    const s = await readOnce();
    s.fake.mergedFail(s.cwd, "error connecting to api.github.com\nCheck your internet connection");
    const failed = await townWhere(s.url, (t) => t.stats.prs.error !== undefined);
    expect(failed.stats.prs).toEqual({ today: 1, total: 1, at: s.first.at, error: `${basename(s.cwd)}: error connecting to api.github.com` });
    await until(() => s.mergedLines().length === 1);
    await sleep(500); // about five more failing tries
    expect(s.mergedLines()).toHaveLength(1);
    expect(s.mergedLines()[0].message.startsWith(`${s.cwd}: `)).toBe(true);

    s.fake.merged(s.cwd, [merged(7, new Date()), merged(8, new Date())]);
    const fixed = await townWhere(s.url, (t) => t.stats.prs.total === 2);
    expect(fixed.stats.prs).not.toHaveProperty("error");
    expect(fixed.stats.prs.at!).toBeGreaterThan(s.first.at!);

    s.fake.mergedFail(s.cwd, "HTTP 502");
    await until(() => s.mergedLines().length === 2);
  });

  it("a_call_still_running_at_the_time_limit_a_server_option_is_stopped_even_if_it_ignores_sigterm_and_the_error_says_so", async () => {
    // Catches a hung gh that is never stopped, and an error that shows gh's whole command line instead of the timeout.
    const cwd = realDir();
    const fake = fakeClaude().hangMerged();
    const s = await serve({ cwds: [cwd], fake, mergedMs: 60_000, ghMs: 1_000 });
    await until(() => s.mergedLines().length === 1);
    expect(s.mergedLines()[0].message).toBe(`${cwd}: timed out after 1 s`);
    expect((await townWhere(s.url, () => true)).stats.prs.error).toBe(`${basename(cwd)}: timed out after 1 s`);
    expect(fake.mergedPids().filter(alive)).toEqual([]);
  });

  it("a_failed_call_is_tried_again_at_the_next_turn_not_sooner", async () => {
    // Catches a retry on every poll, which would spend GitHub's hourly budget on a house that cannot be read.
    const cwd = realDir();
    const fake = fakeClaude().mergedFail(cwd, "HTTP 502");
    const s = await serve({ cwds: [cwd], fake, mergedMs: 60_000 });
    await until(() => s.mergedLines().length === 1);
    await sleep(500);
    expect(fake.mergedCalls()).toHaveLength(1);
  });

  it("gh_saying_there_is_no_github_repo_is_a_good_empty_list_so_the_numbers_are_zero_with_no_error_and_no_log", async () => {
    // Catches a project with no GitHub repo keeping the whole coin a dash for ever, or filling the log.
    const cwd = realDir();
    const fake = fakeClaude().mergedFail(cwd, "no git remotes found");
    const s = await serve({ cwds: [cwd], fake });
    const { prs } = (await withNumbers(s.url)).stats;
    expect(prs).toMatchObject({ today: 0, total: 0 });
    expect(prs).not.toHaveProperty("error");
    await sleep(300);
    expect(s.mergedLines()).toEqual([]);
  });

  it.each([
    ["an object", { merged: [] }],
    ["a string", "none"],
    ["an entry with no url", [{ mergedAt: "2026-11-01T10:00:00Z" }]],
    ["an entry with a url that is not a string", [{ mergedAt: "2026-11-01T10:00:00Z", url: 5 }]],
    ["an entry with no merge time", [{ url: "https://example.test/pull/1" }]],
    ["an entry with a merge time that is no date", [{ mergedAt: "yesterday", url: "https://example.test/pull/1" }]],
    ["an entry that is null", [null]],
  ])("an_answer_that_is_%s_is_a_failure_so_the_numbers_stay_and_one_line_is_logged", async (_name, bad) => {
    // Catches a malformed answer counted as a list: it would show wrong numbers, or none at all.
    const s = await readOnce();
    s.fake.merged(s.cwd, bad);
    const t = await townWhere(s.url, (x) => x.stats.prs.error !== undefined);
    expect(t.stats.prs).toMatchObject({ today: 1, total: 1, at: s.first.at });
    await until(() => s.mergedLines().length === 1);
    await sleep(300);
    expect(s.mergedLines()).toHaveLength(1);
  });
});

describe("a house's newest merged PR", () => {
  /** The house at `cwd` once it has been read for merged PRs, from a server whose `gh` answers `list` there. */
  async function read(list: object) {
    const cwd = realDir();
    const s = await serve({ cwds: [cwd], fake: fakeClaude().merged(cwd, list) });
    return houseAt(await townWhere(s.url, (t) => houseAt(t, cwd)?.merged !== undefined), cwd)!;
  }
  const newest = new Date("2026-11-03T10:00:00Z");
  const older = merged(1, "2026-11-01T10:00:00Z");

  it("is_the_entry_with_the_latest_merge_time_wherever_gh_lists_it", async () => {
    // Catches the first or last entry taken, or the highest number.
    const house = await read([merged(9, "2026-11-02T10:00:00Z"), merged(4, newest), older]);
    expect(house.lastMerged).toEqual({ number: 4, title: "PR 4", url: "https://github.com/example/repo/pull/4", at: newest.getTime() });
  });

  it("has_its_title_on_one_line_cut_at_200_characters", async () => {
    // Catches a title that brings line ends or unseen characters to the page, and a cut inside a character.
    const house = await read([{ ...merged(4, newest), title: ` a\n\tb\u202Ec ${"\u{1F600}".repeat(300)}` }]);
    expect(house.lastMerged!.title).toBe(`a b c ${"\u{1F600}".repeat(193)}…`);
  });

  it.each([
    ["no number", { number: undefined }],
    ["a number that is not whole", { number: 4.5 }],
    ["a number that is a string", { number: "4" }],
    ["no title", { title: undefined }],
    ["a title that is not a string", { title: 4 }],
  ])("is_absent_when_the_newest_entry_has_%s_and_the_counts_stay", async (_name, over) => {
    // Catches a half-filled record, an older PR shown as the newest, and counts that depend on the new fields.
    const house = await read([older, { ...merged(4, newest), ...over }]);
    expect(house).not.toHaveProperty("lastMerged");
    expect(house.merged).toBe(2);
  });

  it("is_absent_when_no_pr_has_merged", async () => {
    // Catches an empty record for a house with nothing merged.
    expect(await read([])).not.toHaveProperty("lastMerged");
  });

  it("is_read_from_an_answer_of_several_megabytes", async () => {
    // Catches long titles failing the call, which would cost the counts too.
    const list = Array.from({ length: 1000 }, (_, i) => ({ ...merged(i + 1, newest), title: "x".repeat(3000) }));
    expect((await read(list)).merged).toBe(1000);
  });
});

describe("asking again when an open PR leaves the list", () => {
  const before = merged(1, "2026-11-01T10:00:00Z");
  const justMerged = merged(2, new Date());

  /**
   * A server whose one house has open PRs 2 and 3 and one merged PR, asking for merged PRs only every hour, once both
   * have been read, or with `hang` only the open ones, the first merged call still hanging.
   */
  async function open(opts: { hang?: boolean; delayMs?: number; ghMs?: number } = {}) {
    const cwd = realDir();
    const fake = fakeClaude().prs(cwd, [pr(2), pr(3)]).merged(cwd, [before]);
    if (opts.hang) fake.hangMerged();
    const s = await serve({ cwds: [cwd], fake, mergedMs: HOUR, ghMs: opts.ghMs });
    await townWhere(s.url, (t) => houseAt(t, cwd)?.parcels?.length === 2 && (opts.hang || houseAt(t, cwd)!.merged === 1));
    await until(() => fake.mergedCalls().length === 1);
    if (opts.delayMs) fake.delayMerged(opts.delayMs);
    /** Takes PR `number` off the open list. */
    const leave = (...left: number[]) => fake.prs(cwd, [pr(2), pr(3)].filter((p) => !left.includes(p.number)));
    const calls = () => fake.mergedCalls().length;
    const shown = () => townWhere(s.url, (t) => houseAt(t, cwd)?.lastMerged?.number === 2);
    return { ...s, cwd, fake, leave, calls, shown };
  }

  it("moves_the_newest_merged_pr_and_the_stats_without_waiting_for_the_interval", async () => {
    // Catches a merge that shows only at the next timed call.
    const s = await open();
    s.fake.merged(s.cwd, [before, justMerged]);
    s.leave(2);
    const t = await s.shown();
    expect(t.stats.prs.total).toBe(2);
    expect(houseAt(t, s.cwd)!.merged).toBe(2);
    await sleep(500);
    expect(s.calls()).toBe(2);
  });

  it("asks_as_soon_as_a_call_hanging_when_the_pr_left_has_ended", async () => {
    // Catches the ask lost because a call was running.
    const s = await open({ hang: true, ghMs: 1_500 });
    s.fake.merged(s.cwd, [before, justMerged]).delayMerged(0);
    s.leave(2);
    await s.shown();
    expect(s.calls()).toBe(2);
  });

  it("asks_again_after_a_call_that_started_before_the_pr_left_answers", async () => {
    // Catches an older answer taken for the answer to the ask.
    const s = await open({ delayMs: 1_500 });
    s.leave(3); // starts a slow call, which answers with what gh held then
    await until(() => s.calls() === 2);
    s.fake.merged(s.cwd, [before, justMerged]).delayMerged(0);
    s.leave(2, 3);
    await s.shown();
    expect(s.calls()).toBe(3);
  });

  it("keeps_asking_after_a_failed_ask_until_one_works", async () => {
    // Catches a failure that leaves the house to the interval.
    const s = await open();
    s.fake.mergedFail(s.cwd, "HTTP 502");
    s.leave(2);
    await until(() => s.calls() >= 3);
    s.fake.merged(s.cwd, [before, justMerged]);
    await s.shown();
  });

  it("asks_once_more_when_the_answer_does_not_hold_the_pr_yet", async () => {
    // Catches GitHub's late answer leaving the merge to the interval.
    const s = await open({});
    s.fake.delayMerged(300);
    s.leave(2);
    await until(() => s.calls() === 2);
    s.fake.merged(s.cwd, [before, justMerged]);
    await s.shown();
    expect(s.calls()).toBe(3);
  });

  it("asks_no_more_than_twice_for_a_pr_closed_without_a_merge", async () => {
    // Catches a house asked at every open read for a PR that will never be merged.
    const s = await open();
    s.leave(2);
    await until(() => s.calls() === 3);
    await sleep(600); // six open reads
    expect(s.calls()).toBe(3);
  });

  it("does_not_ask_when_the_open_read_fails_or_no_pr_left", async () => {
    // Catches a failed or odd open read taken for an empty list, and any change to the list taken for a merge.
    const s = await open();
    s.fake.prsFail(s.cwd, "HTTP 502");
    await sleep(400);
    s.fake.prs(s.cwd, [pr(2, { title: "renamed" }), pr(3), pr(4)]);
    await townWhere(s.url, (t) => houseAt(t, s.cwd)?.parcels?.length === 3);
    await sleep(300);
    expect(s.calls()).toBe(1);
  });
});

describe("closing the server", () => {
  it("close_stops_a_running_merged_call_even_one_that_ignores_sigterm_and_resolves_once_it_has_exited", async () => {
    // Catches a `gh` child that outlives the server, and one that ignores SIGTERM and holds close() up.
    const fake = fakeClaude().hangMerged();
    const s = await serve({ fake });
    await until(() => fake.mergedPids().length > 0);
    await s.close();
    expect(fake.mergedPids().filter(alive)).toEqual([]);
  });
});
