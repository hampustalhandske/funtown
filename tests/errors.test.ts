import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "node:util";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { appendError } from "../server/errors.ts";
import { errorLines, ev, fakeClaude, leadsOf, listed, post, postPage, pr, realDir, sleep, start, tokenOf, townWhere, until } from "./helpers.ts";
import type { FakeClaude } from "./fake-claude.ts";

it("a_message_with_line_ends_an_escape_code_and_2000_characters_is_one_plain_line_of_at_most_500", () => {
  const log = join(realDir(), "errors.log");
  appendError(log, "hook", "post /events", new Error(`first\r\nsecond \x1b[31mred\u2028\u202e ${"x".repeat(2_000)}`), "about");
  const lines = errorLines(log);
  expect(lines).toHaveLength(1);
  const { message } = lines[0];
  expect(message.startsWith("about: Error: first second [31mred x")).toBe(true);
  expect(message).not.toMatch(/[\p{Cc}\p{Cf}\u2028\u2029]/u);
  expect(Array.from(message)).toHaveLength(500);
});

it("a_journal_write_that_fails_after_start_is_logged_as_server_journal", async () => {
  const dir = realDir();
  const log = join(dir, "errors.log");
  const journal = join(dir, "journal.jsonl");
  const cwd = realDir(); // a real folder, so the PR poll there succeeds and logs nothing
  const s = await start({ journal, errorLog: log });
  s.fake.list([listed("s1", cwd)]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  expect(errorLines(log)).toEqual([]);

  mkdirSync(journal); // appending a line to a folder fails
  expect(await post(s.url, ev("Stop", { cwd, last_assistant_message: "Done." }))).toBe(204);
  await until(() => errorLines(log).some((l) => l.source === "server" && l.step === "journal"));
});

it("a_failing_poll_logs_one_line_until_a_poll_succeeds_and_a_later_failure_logs_again", async () => {
  const log = join(realDir(), "errors.log");
  const s = await start({ errorLog: log });
  s.fake.list([listed("s1", "/work/a")]);
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  const polls = () => errorLines(log).filter((l) => l.source === "server" && l.step === "poll");

  s.fake.failList();
  await until(() => polls().length === 1);
  await sleep(600); // about six more failing polls
  expect(polls()).toHaveLength(1);

  s.fake.failList(false).list([listed("s2", "/work/a")]);
  await townWhere(s.url, (t) => leadsOf(t)[0]?.id === "s2");
  s.fake.failList();
  await until(() => polls().length === 2);
});

it("a_failed_session_start_logs_the_start_session_step_with_the_folder_in_the_message", async () => {
  const dir = realDir();
  const log = join(dir, "errors.log");
  const cwd = join(realDir(), "a: b"); // a ": " in the folder must not move the step's end
  mkdirSync(cwd);
  const s = await start({ errorLog: log });
  s.fake.list([listed("s1", cwd)]).failBg();
  await townWhere(s.url, (t) => leadsOf(t).length === 1);
  const token = await tokenOf(s.url);
  const res = await fetch(`${s.url}/sessions`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: s.url, "x-funtown-token": token },
    body: JSON.stringify({ cwd }),
  });
  expect(res.status).toBe(500);
  const lines = errorLines(log).filter((l) => l.source === "server");
  expect(lines).toEqual([expect.objectContaining({ step: "start session" })]);
  expect(lines[0].message.startsWith(`${cwd}: `)).toBe(true);
});

describe("a failed claude start", () => {
  /**
   * A server whose status line command is `/line.sh made-up`, with one project with PR 7, its steward on, whose `claude`
   * start then fails as `broken` says and may take `startMs` (the server's default unless given). Gives the server, the
   * project, the server's lines in the error log and what it printed on stderr.
   */
  async function withBroken(broken: (fake: FakeClaude) => void, startMs?: number) {
    const [project, root] = [realDir(), realDir()];
    const prompt = join(root, "steward.md");
    writeFileSync(prompt, "Review {number}");
    const log = join(root, "errors.log");
    const fake = fakeClaude().list([listed("s1", project)]).prs(project, [pr(7)]);
    const s = await start({ fake, prMs: 100, errorLog: log, statusLine: "/line.sh made-up", startMs, stewardDir: join(root, "steward"), stewardPrompt: prompt, stewardCardPrompt: prompt });
    await townWhere(s.url, (t) => t.houses.some((h) => h.parcels?.length === 1));
    const printed = vi.spyOn(console, "error").mockImplementation(() => {});
    onTestFinished(() => printed.mockRestore());
    broken(fake);
    return {
      ...s, project,
      lines: () => errorLines(log).filter((l) => ["start session", "start run", "steward"].includes(l.step)).map((l) => l.message),
      printed: () => printed.mock.calls.map((args) => format(...args)).join("\n"),
    };
  }
  /** Makes the fake run `line` of shell code. It is a link to a shared file, so it is replaced, never written to. */
  const runs = (line: string) => (f: FakeClaude) => {
    rmSync(f.path);
    writeFileSync(f.path, `#!/bin/sh\n${line}\n`, { mode: 0o755 });
  };
  /** Makes a `--bg` call run `line` of shell code, and the polls fail at once, so closing the server never waits for one. */
  const bgRuns = (line: string) => runs(`[ "$1" = --bg ] || exit 1\n${line}`);
  const silent = (f: FakeClaude) => f.failBg(true, "");

  it.each([
    ["lead whose claude exits with no output", "/sessions", {}, silent, "claude exited with code 1"],
    ["lead whose claude prints an error", "/sessions", {}, (f: FakeClaude) => f.failBg(), "bg failed"],
    ["lead whose claude is gone", "/sessions", {}, (f: FakeClaude) => rmSync(f.path), "claude failed (ENOENT)"],
    ["lead whose claude is killed", "/sessions", {}, runs("kill -KILL $$"), "claude was killed by SIGKILL"],
    ["lead whose claude hangs", "/sessions", {}, bgRuns("exec sleep 60"), "claude timed out", 1_000],
    ["run whose claude hangs and exits by itself on SIGTERM", "/runs", { prompt: "made-up" }, bgRuns("trap 'exit 143' TERM; while :; do sleep 0.05; done"), "claude timed out", 1_000],
    ["run whose claude exits with no output", "/runs", { prompt: "made-up" }, silent, "claude exited with code 1"],
    ["run whose prompt can't be an argument", "/runs", { prompt: "made-up\0" }, () => {}, "claude failed (ERR_INVALID_ARG_VALUE)"],
    ["steward whose claude exits with no output", "/review", { number: 7 }, silent, "claude exited with code 1"],
  ])("the_start_of_a_%s_is_reported_by_its_stderr_or_how_it_ended_alone", async (_name, path, body, broken, reason, startMs?: number) => {
    // Catches an answer, an error log line or a line on stderr that gives anything but the reason, or no reason at all.
    const s = await withBroken(broken, startMs);
    const res = await postPage(s, path, { cwd: s.project, ...body });
    if (path === "/review") expect(res.status).toBe(204); // her start comes later, and only its log line tells
    else {
      const shown = startMs ? `${reason}. It may have started anyway: look for it in its house before you try again.` : reason;
      expect([res.status, (await res.text()).replace(/^Couldn't start a (session|run): /, "")]).toEqual([500, shown]);
    }
    await until(() => s.lines().length === 1);
    expect(s.lines()[0].replace(`${s.project}: `, "")).toBe(`Error: ${reason}`);
    expect(s.printed()).toContain(`Error: ${reason}`);
    expect(s.printed()).not.toContain("made-up");
  });
});
