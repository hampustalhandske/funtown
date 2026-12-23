import { chmodSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { realDir, refusedUrl, sleep } from "./helpers.ts";
import { hangingServer, input, recordingServer, run, serve, startScript } from "./status-line.ts";

/** Loaded into the script's own Node (not its poster's): the process started at `start` ms (between two, as Node gives it), and its clock is 100 ms later when first read, and 1 ms more at each read after. */
const startingAt = (start: number) => ({
  nodeArgs: ["--import", `data:text/javascript,Object.defineProperty(performance,"timeOrigin",{value:${start - 0.4}});let t=${start + 100};Date.now=()=>t++;`],
});

it("status_line_posts_only_the_event_name_the_session_the_two_windows_the_request_count_and_its_start_time", async () => {
  // Breaks if a path, a name, the cost or another window leaves the script, or the count is read from the wrong field.
  const { url, got } = await recordingServer();
  const r = await run(url, JSON.stringify(input));
  expect(r).toMatchObject({ code: 0, out: "", lines: [] });
  expect(got).toHaveLength(1);
  expect(got[0]).toMatchObject({ method: "POST", path: "/events" });
  expect(JSON.parse(got[0].body)).toEqual({
    hook_event_name: "StatusLine",
    session_id: "sess-1",
    rate_limits: {
      five_hour: { used_percentage: 41, resets_at: 1_900_000_000 },
      seven_day: { used_percentage: 12, resets_at: 1_900_500_000 },
    },
    requests: 7,
    funtown: { at: expect.any(Number) },
  });
});

it.each([["without_a_command", []], ["with_a_command", ["cat"]]])("status_line_%s_posts_the_time_its_first_process_started", async (_name, words) => {
  // Breaks if `at` is the time of the post, of the process that posts, or of the script once its imports have loaded: the server would then keep a late post over a newer one.
  const { url, got } = await recordingServer();
  const start = Date.now() + 60_000;
  expect(await run(url, JSON.stringify(input), words, startingAt(start))).toMatchObject({ code: 0, lines: [] });
  expect(got.map((g) => JSON.parse(g.body).funtown)).toEqual([{ at: start }]);
});

it("status_line_counts_the_posts_800_ms_from_its_first_process_start_also_when_another_process_posts", async () => {
  // Breaks if the process that posts starts its own 800 ms: it would still be waiting for this server, which answers after 300 ms.
  const url = await serve((_req, res) => void setTimeout(() => res.writeHead(204).end(), 300));
  const r = await run(url, JSON.stringify(input), ["echo", "line"], startingAt(Date.now() - 10_000));
  expect(r).toMatchObject({ code: 0, out: "line\n" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line", message: expect.stringContaining("timeout") })]);
});

it("status_line_leaves_out_what_claude_code_leaves_out", async () => {
  // Breaks if an absent window or count is sent as null, 0 or an empty object, which the server would read as a value.
  const { url, got } = await recordingServer();
  const bare = { session_id: "s", prompt_cache: { warm: true } };
  await run(url, JSON.stringify(bare));
  const oneWindow = { session_id: "s", rate_limits: { five_hour: { used_percentage: 5 } }, prompt_cache: { requests: 0 } };
  await run(url, JSON.stringify(oneWindow));
  const funtown = { at: expect.any(Number) };
  expect(got.map((g) => JSON.parse(g.body))).toEqual([
    { hook_event_name: "StatusLine", session_id: "s", funtown },
    { hook_event_name: "StatusLine", session_id: "s", rate_limits: { five_hour: { used_percentage: 5 } }, requests: 0, funtown },
  ]);
});

it("status_line_never_looks_up_the_tty", async () => {
  // Breaks if the script copies the hook's `ps` walk, which costs time inside the 800 ms deadline for a field it doesn't send.
  const { url } = await recordingServer();
  expect((await run(url, JSON.stringify(input))).psRan).toBe(false);
});

it("status_line_prints_nothing_exits_0_and_logs_nothing_when_funtown_is_not_running", async () => {
  // Breaks if a lead's status line shows or logs an error each time the server is off.
  const r = await run(await refusedUrl(), JSON.stringify(input));
  expect(r).toMatchObject({ code: 0, out: "", lines: [] });
  expect(r.ms).toBeLessThan(1000);
});

it("status_line_logs_one_line_and_prints_nothing_when_the_server_never_replies", async () => {
  // Breaks if a hung server holds the status line past the 800 ms deadline, or the failure goes unlogged.
  const r = await run(await hangingServer(), JSON.stringify(input));
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.ms).toBeLessThan(1500);
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
});

it("status_line_logs_one_line_with_the_status_when_the_server_answers_an_error", async () => {
  // Breaks if a rejected event is dropped without a trace.
  const { url } = await recordingServer(500);
  const r = await run(url, JSON.stringify(input));
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
  expect(r.lines[0].message).toContain("500");
});

it("status_line_logs_one_line_and_posts_nothing_when_the_input_is_not_a_json_object", async () => {
  // Breaks if garbage on stdin crashes the script (a non-zero exit), is posted on or gets anything but a fixed log line.
  const { url, got } = await recordingServer();
  for (const text of ["made-up {", "\"made-up\"", "null"]) {
    const r = await run(url, text);
    expect(r).toMatchObject({ code: 0, out: "" });
    expect(r.lines).toEqual([{ source: "hook", step: "status line", message: "Error: input is not a JSON object" }]);
  }
  expect(got).toEqual([]);
});

/** A posted-counts file's path in a fresh temp folder, for the runs of one test that share it. */
const postedFile = () => join(realDir(), "posted.json");
/** The counts the script wrote to `file`. */
const posted = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const HOUR = 3_600_000;
/** The windows of `input` as the script keeps them in the posted-counts file: as Claude Code gave them. */
const WINDOWS = { five_hour: { used_percentage: 41, resets_at: 1_900_000_000 }, seven_day: { used_percentage: 12, resets_at: 1_900_500_000 } };

it("status_line_posts_a_session_once_for_the_same_request_count_and_again_for_a_new_one", async () => {
  // Breaks if an idle session's refresh posts again, or a new count is held back by the old one.
  const { url, got } = await recordingServer();
  const env = { FUNTOWN_POSTED: postedFile() };
  const withCount = (requests: number) => JSON.stringify({ ...input, prompt_cache: { requests } });
  for (const requests of [7, 7, 8, 8]) expect(await run(url, withCount(requests), [], { env })).toMatchObject({ code: 0, lines: [] });
  expect(got.map((g) => JSON.parse(g.body).requests)).toEqual([7, 8]);
});

it("status_line_keeps_a_count_for_each_session", async () => {
  // Breaks if one session's count decides for another, or a write drops the other sessions' entries.
  const { url, got } = await recordingServer();
  const env = { FUNTOWN_POSTED: postedFile() };
  for (const session_id of ["a", "b", "a", "b"]) await run(url, JSON.stringify({ ...input, session_id }), [], { env });
  expect(got.map((g) => JSON.parse(g.body).session_id)).toEqual(["a", "b"]);
  expect(Object.keys(posted(env.FUNTOWN_POSTED)).sort()).toEqual(["a", "b"]);
});

it("status_line_reads_an_absent_request_count_as_0", async () => {
  // Breaks if a session with no count yet posts at every refresh, or 0 and absent count as different.
  const { url, got } = await recordingServer();
  const env = { FUNTOWN_POSTED: postedFile() };
  const bare = JSON.stringify({ session_id: "s" });
  await run(url, bare, [], { env });
  await run(url, bare, [], { env });
  await run(url, JSON.stringify({ session_id: "s", prompt_cache: { requests: 0 } }), [], { env });
  expect(got).toHaveLength(1);
  expect(posted(env.FUNTOWN_POSTED).s).toEqual({ requests: 0, at: expect.any(Number) });
});

it("status_line_reads_and_writes_the_file_FUNTOWN_POSTED_names", async () => {
  // Breaks if the script keeps its counts in a fixed place, which a test would then write into the real home.
  const { url } = await recordingServer();
  const file = join(realDir(), "elsewhere", "counts.json");
  const before = Date.now();
  await run(url, JSON.stringify(input), [], { env: { FUNTOWN_POSTED: file } });
  expect(posted(file)).toEqual({ "sess-1": { requests: 7, ...WINDOWS, at: expect.any(Number) } });
  expect(posted(file)["sess-1"].at).toBeGreaterThanOrEqual(before);
  expect(readdirSync(join(file, ".."))).toEqual(["counts.json"]); // no temporary file left behind
});

it.each([["is_not_json", (file: string) => writeFileSync(file, "{ made-up")], ["is_not_an_object", (file: string) => writeFileSync(file, "[1]")], ["cannot_be_read", (file: string) => { writeFileSync(file, "{}"); chmodSync(file, 0)}]])(
  "status_line_posts_and_logs_nothing_when_the_posted_counts_file_%s",
  async (_name, spoil) => {
    // Breaks if a damaged file stops every post, or is logged on each refresh.
    const { url, got } = await recordingServer();
    const file = postedFile();
    spoil(file);
    expect(await run(url, JSON.stringify(input), [], { env: { FUNTOWN_POSTED: file } })).toMatchObject({ code: 0, out: "", lines: [] });
    expect(got).toHaveLength(1);
    expect(Object.keys(posted(file))).toEqual(["sess-1"]);
  },
);

it("status_line_logs_one_line_and_still_posts_when_it_cannot_write_the_posted_counts_file", async () => {
  // Breaks if a failing write stops the post (usage would never count) or goes unlogged.
  const { url, got } = await recordingServer();
  const r = await run(url, JSON.stringify(input), [], { env: { FUNTOWN_POSTED: "/etc/hosts/posted.json" } });
  expect(r).toMatchObject({ code: 0, out: "" });
  expect(r.lines).toEqual([expect.objectContaining({ source: "hook", step: "status line" })]);
  expect(got).toHaveLength(1);
});

it("status_line_drops_entries_older_than_24_h_when_it_writes_and_keeps_fresher_ones", async () => {
  // Breaks if the file grows for ever, or a session's fresh entry is dropped with the old ones.
  const { url } = await recordingServer();
  const file = postedFile();
  const now = Date.now();
  writeFileSync(file, JSON.stringify({
    old: { requests: 1, at: now - 25 * HOUR },
    fresh: { requests: 2, at: now - 23 * HOUR },
  }));
  await run(url, JSON.stringify(input), [], { env: { FUNTOWN_POSTED: file } });
  expect(posted(file)).toEqual({ fresh: { requests: 2, at: now - 23 * HOUR }, "sess-1": { requests: 7, ...WINDOWS, at: expect.any(Number) } });
});

/** `input` with its count at `requests` and its windows replaced by `rate_limits`. */
const withNumbers = (requests: number, rate_limits: Record<string, unknown>) => JSON.stringify({ ...input, prompt_cache: { requests }, rate_limits });

it("status_line_posts_a_changed_window_with_the_same_request_count", async () => {
  // Breaks if only the count decides: a lead that waits on its agents keeps its count while its windows move, and those numbers would never reach the coin.
  const { url, got } = await recordingServer();
  const env = { FUNTOWN_POSTED: postedFile() };
  const seven = { used_percentage: 12, resets_at: 1_900_500_000 };
  const runs = [
    { five_hour: { used_percentage: 41, resets_at: 1_900_000_000 }, seven_day: seven },
    { five_hour: { used_percentage: 41, resets_at: 1_900_000_000 }, seven_day: seven },
    { five_hour: { used_percentage: 42, resets_at: 1_900_000_000 }, seven_day: seven },
    { five_hour: { used_percentage: 42, resets_at: 1_900_018_000 }, seven_day: seven },
    { five_hour: { used_percentage: 42, resets_at: 1_900_018_000 }, seven_day: { ...seven, used_percentage: 13 } },
  ];
  for (const limits of runs) expect(await run(url, withNumbers(7, limits), [], { env })).toMatchObject({ code: 0, lines: [] });
  expect(got.map((g) => JSON.parse(g.body).rate_limits)).toEqual([runs[0], runs[2], runs[3], runs[4]]);
});

it("status_line_with_a_command_starts_no_posting_copy_when_nothing_changed", async () => {
  // Breaks if a timer run of an idle session with the user's own command still starts a second Node that posts: ADR 0012's cost promise.
  const { url, got } = await recordingServer();
  const env = { FUNTOWN_POSTED: postedFile() };
  await run(url, JSON.stringify(input), ["echo", "line"], { env });
  const s = startScript(url, ["echo", "line"], { env });
  s.child.stdin!.end(JSON.stringify(input));
  expect(await new Promise((r) => s.child.on("close", r))).toBe(0);
  expect(s.out().toString()).toBe("line\n");
  await sleep(300);
  expect(s.ended()).toEqual(["command"]);
  expect(got).toHaveLength(1);
});

it("status_line_posts_once_for_an_entry_the_older_script_wrote_with_only_a_count", async () => {
  // Breaks if a count alone is read as "numbers unchanged": the first numbers after the update would wait for the next reply.
  const { url, got } = await recordingServer();
  const file = postedFile();
  writeFileSync(file, JSON.stringify({ "sess-1": { requests: 7, at: Date.now() } }));
  for (let i = 0; i < 2; i++) await run(url, JSON.stringify(input), [], { env: { FUNTOWN_POSTED: file } });
  expect(got).toHaveLength(1);
  expect(posted(file)["sess-1"]).toEqual({ requests: 7, ...WINDOWS, at: expect.any(Number) });
});

it("status_line_posts_nothing_when_a_window_disappears_and_keeps_its_last_numbers", async () => {
  // Breaks if a window Claude Code drops at its reset counts as a change, or the dropped window's numbers are forgotten so that the same ones coming back post again.
  const { url, got } = await recordingServer();
  const file = postedFile();
  const env = { FUNTOWN_POSTED: file };
  const both = { five_hour: { used_percentage: 41, resets_at: 1_900_000_000 }, seven_day: { used_percentage: 12, resets_at: 1_900_500_000 } };
  await run(url, withNumbers(7, both), [], { env });
  await run(url, withNumbers(7, { seven_day: both.seven_day }), [], { env });
  await run(url, withNumbers(7, {}), [], { env });
  await run(url, withNumbers(7, both), [], { env });
  expect(got).toHaveLength(1);
  await run(url, withNumbers(8, { seven_day: both.seven_day }), [], { env });
  expect(got).toHaveLength(2);
  expect(posted(file)["sess-1"]).toEqual({ requests: 8, ...WINDOWS, at: expect.any(Number) });
});
