import { mkdirSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { errorLines, fakeClaude, houseAt, leadsOf, listed, postPage, projectsFile, realDir, sleep, start, townWhere } from "./helpers.ts";

/**
 * `POST /sessions/continue` over HTTP with the fake `claude`: an ended terminal session goes on in the background under
 * its own id, by `claude --resume <id> --bg`, and a copy Claude starts instead is stopped and refused.
 */

const S = "5e551011-0000-4000-8000-000000000000";

/**
 * A server whose one added project holds the terminal session `S` in its folder `sub`, which then leaves the list and is
 * ended. `cont` posts a continue of `S` with `message`.
 */
async function ended(opts: Parameters<typeof start>[0] = {}) {
  const project = realDir();
  const cwd = join(project, "sub");
  mkdirSync(cwd);
  const fake = fakeClaude();
  fake.list([listed(S, cwd, { name: "alpha", pid: 101 })]);
  const errorLog = join(realDir(), "errors.log");
  const s = await start({ fake, projects: projectsFile([project]), statusLine: "/my/line.sh", errorLog, ...opts });
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  fake.list([]);
  await townWhere(s.url, (t) => houseAt(t, project)?.ended?.length === 1);
  const cont = (message: unknown = "go on", session: unknown = S) => postPage(s, "/sessions/continue", { session, message });
  return { ...s, project, cwd, errorLog, cont };
}

/** The one `--bg` call's argv with its `--settings` word parsed. */
function onlyCall(s: Awaited<ReturnType<typeof ended>>) {
  const [call, ...more] = s.fake.started();
  expect(more).toEqual([]);
  const at = call.argv.indexOf("--settings");
  return { ...call, settings: JSON.parse(call.argv[at + 1]) };
}

it("continue_resumes_the_session_by_its_id_in_its_own_folder_with_a_leads_settings_the_message_last_and_no_model", async () => {
  const s = await ended();
  const message = "go on; echo $HOME && `whoami` \"quoted\" 'x'\nsecond line";
  const res = await s.cont(message);
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({ id: S.slice(0, 8) });
  const { cwd, argv, settings } = onlyCall(s);
  expect(cwd).toBe(s.cwd);
  expect(Object.keys(settings).sort()).toEqual(["statusLine", "worktree"]);
  expect(settings.worktree).toEqual({ bgIsolation: "none" });
  expect(settings.statusLine.command).toContain("funtown-status-line.ts");
  expect(settings.statusLine.command).toContain("/my/line.sh");
  expect(argv).toEqual(["--resume", S, "--bg", "--settings", JSON.stringify(settings), message]);
  const town = await townWhere(s.url, (t) => leadsOf(t).some((l) => l.id === S));
  expect(leadsOf(town).find((l) => l.id === S)).toMatchObject({ kind: "background", shortId: S.slice(0, 8) });
  expect(houseAt(town, s.project)).not.toHaveProperty("ended");
});

it("continue_refuses_a_non_string_session_or_message_and_a_bad_message_with_400_and_runs_nothing", async () => {
  const s = await ended();
  expect((await s.cont(5)).status).toBe(400);
  expect((await s.cont("hi", 5)).status).toBe(400);
  for (const [message, words] of [["", "The message is empty."], ["  ", "The message is empty."], ["-p hi", "The message can't start with -."], ["x".repeat(16 * 1024 + 1), "The message is over 16 KB."]]) {
    const res = await s.cont(message);
    expect(res.status).toBe(400);
    expect(await res.text()).toBe(words);
  }
  expect(s.fake.started()).toEqual([]);
});

it("continue_of_a_session_that_isnt_ended_gets_404_and_runs_nothing", async () => {
  const s = await ended();
  expect((await s.cont("hi", "0a0a0a0a-0000-4000-8000-000000000000")).status).toBe(404);
  expect(s.fake.started()).toEqual([]);
});

it("continue_refuses_a_session_id_that_isnt_a_lowercase_uuid_with_400_and_runs_nothing", async () => {
  // Catches an id that reaches claude's arguments unchecked, where one starting with - would read as an option.
  const s = await ended();
  for (const id of ["nope", "-p", `--resume=${S}`, S.toUpperCase(), `${S} `, S.slice(0, 35)]) expect((await s.cont("hi", id)).status).toBe(400);
  expect(s.fake.started()).toEqual([]);
});

it("continue_whose_folder_now_resolves_outside_every_added_project_gets_404_and_runs_nothing", async () => {
  const s = await ended();
  rmSync(s.cwd, { recursive: true });
  symlinkSync(realDir(), s.cwd);
  expect((await s.cont()).status).toBe(404);
  expect(s.fake.started()).toEqual([]);
});

it("continue_that_times_out_says_a_session_may_have_started_and_stays_continuing_until_unlisted_ms", async () => {
  // Catches a timed-out resume that a retry runs again while the first may still have started a session.
  const s = await ended({ startMs: 300, unlistedMs: 1500 });
  s.fake.unlistedBg().delayBg(2000);
  const res = await s.cont();
  expect(res.status).toBe(500);
  expect(await res.text()).toBe("Couldn't continue the session: claude timed out. It may have started anyway: look for it in its house before you try again.");
  const again = await s.cont();
  expect(again.status).toBe(409);
  expect(await again.text()).toBe("It is already continuing here.");
  expect(s.fake.started()).toHaveLength(1);
  s.fake.delayBg(0);
  await sleep(1500);
  expect((await s.cont()).status).toBe(201);
});

it("continue_takes_the_id_from_its_backgrounded_line_and_not_from_another_8_hex_word", async () => {
  // Catches a word such as a build hash read as a copy's id, which the route would then stop.
  const s = await ended();
  s.fake.bgFirst("build 0a1b2c3d\n");
  const res = await s.cont();
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({ id: S.slice(0, 8) });
  expect(s.fake.stopCalls()).toEqual([]);
});

it("continue_after_its_project_was_removed_gets_404_and_runs_nothing", async () => {
  const s = await ended();
  expect((await postPage(s, "/projects/remove", { cwd: s.project })).status).toBe(204);
  expect((await s.cont()).status).toBe(404);
  expect(s.fake.started()).toEqual([]);
});

it("continue_without_the_token_or_from_another_origin_gets_403_and_runs_nothing", async () => {
  const s = await ended();
  const body = { session: S, message: "hi" };
  expect((await postPage(s, "/sessions/continue", body, { origin: s.url })).status).toBe(403);
  expect((await postPage(s, "/sessions/continue", body, { origin: "http://evil.example", "x-funtown-token": "0".repeat(32) })).status).toBe(403);
  expect(s.fake.started()).toEqual([]);
});

it("continue_whose_folder_is_gone_gets_409_naming_it_and_runs_nothing", async () => {
  const s = await ended();
  rmSync(s.cwd, { recursive: true });
  const res = await s.cont();
  expect(res.status).toBe(409);
  expect(await res.text()).toBe(`Its folder is gone: ${s.cwd}`);
  expect(s.fake.started()).toEqual([]);
});

it("continue_gets_500_with_claudes_reason_when_claude_fails_and_may_be_tried_again", async () => {
  const s = await ended();
  s.fake.failBg(true, "no such session\n");
  const res = await s.cont();
  expect(res.status).toBe(500);
  expect(await res.text()).toBe("Couldn't continue the session: no such session");
  s.fake.failBg(false);
  expect((await s.cont()).status).toBe(201);
});

it("continue_that_started_a_copy_while_the_terminal_is_open_stops_the_copy_and_says_exit_it_first", async () => {
  const s = await ended();
  s.fake.copyResume();
  const res = await s.cont();
  expect(res.status).toBe(409);
  expect(await res.text()).toBe("The terminal is still open; exit it first. The copy is stopped.");
  const copy = s.fake.started()[0];
  expect(copy.argv.slice(0, 3)).toEqual(["--resume", S, "--bg"]);
  const [stop, ...more] = s.fake.stopCalls();
  expect(more).toEqual([]);
  expect(stop[0]).toBe("stop");
  expect(stop[1]).toMatch(/^[0-9a-f]{8}$/);
  expect(stop[1]).not.toBe(S.slice(0, 8));
  expect(s.fake.sessions()).toEqual([]);
  // Not continuing: once the terminal is exited, the next try runs claude again.
  s.fake.copyResume(null);
  expect((await s.cont()).status).toBe(201);
});

it("continue_that_started_a_copy_for_another_reason_stops_it_and_gives_the_note_or_no_reason_given", async () => {
  const s = await ended();
  s.fake.copyResume("warming up\nnote: it keeps its own saved options, so the flags you passed started a copy as {new}\n");
  let res = await s.cont();
  expect(res.status).toBe(409);
  expect(await res.text()).toBe("Claude started a copy instead: note: it keeps its own saved options, so the flags you passed started a copy as " +
    `${s.fake.stopCalls()[0][1]}. The copy is stopped.`);
  s.fake.copyResume("");
  res = await s.cont();
  expect(res.status).toBe(409);
  expect(await res.text()).toBe("Claude started a copy instead: no reason given. The copy is stopped.");
  expect(s.fake.stopCalls()).toHaveLength(2);
});

it("continue_whose_copy_cant_be_stopped_says_it_is_still_running_and_logs_server_continue", async () => {
  const s = await ended();
  s.fake.copyResume().failStop();
  const res = await s.cont();
  expect(res.status).toBe(409);
  const [[, copy]] = s.fake.stopCalls();
  expect(await res.text()).toBe(`The copy ${copy} is still running: close it from its panel.`);
  expect(errorLines(s.errorLog).filter((l) => l.step === "continue")).toEqual([
    { source: "server", step: "continue", message: expect.stringContaining(copy) },
  ]);
});

it("two_continues_at_once_make_one_call_to_claude_and_the_second_is_already_continuing", async () => {
  const s = await ended();
  const replies = await Promise.all([s.cont(), s.cont()]);
  expect(replies.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await replies.find((r) => r.status === 409)!.text()).toBe("It is already continuing here.");
  expect(s.fake.started()).toHaveLength(1);
});

it("a_continue_after_the_201_and_before_the_listing_is_already_continuing_and_the_session_stays_ended", async () => {
  const s = await ended({ unlistedMs: 1500 });
  s.fake.unlistedBg();
  expect((await s.cont()).status).toBe(201);
  const again = await s.cont();
  expect(again.status).toBe(409);
  expect(await again.text()).toBe("It is already continuing here.");
  await sleep(300);
  expect(houseAt(await townWhere(s.url, () => true), s.project)?.ended?.map((e) => e.sessionId)).toEqual([S]);
  expect(s.fake.started()).toHaveLength(1);
});

it("a_continue_not_listed_within_unlisted_ms_may_be_tried_again", async () => {
  const s = await ended({ unlistedMs: 300 });
  s.fake.unlistedBg();
  expect((await s.cont()).status).toBe(201);
  await sleep(400);
  expect((await s.cont()).status).toBe(201);
  expect(s.fake.started()).toHaveLength(2);
});

it("a_continue_after_the_listing_gets_404", async () => {
  const s = await ended();
  expect((await s.cont()).status).toBe(201);
  await townWhere(s.url, (t) => leadsOf(t).some((l) => l.id === S));
  expect((await s.cont()).status).toBe(404);
  expect(s.fake.started()).toHaveLength(1);
});
