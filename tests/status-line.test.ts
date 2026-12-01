import { expect, it } from "vitest";
import { refusedUrl } from "./helpers.ts";
import { hangingServer, input, recordingServer, run, serve } from "./status-line.ts";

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
