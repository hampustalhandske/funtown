import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { count, report, run } from "../server/count-answers.ts";

/**
 * The 90% count (`npm run count-answers`), at its pure seam: the log's text in, the numbers out.
 * Times are built in the local zone, since a working day is a local calendar day.
 */

const at = (day: number, hour = 10, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;

/** One log line, as JSON; `over` replaces or (with `undefined`) removes fields. */
function line(over: Record<string, unknown> = {}): string {
  const base = {
    at: at(8, 10, 5), asked: at(8, 10), lead: "lead-1", project: "proj", kind: "permission", session: "terminal",
    by: "funtown", severity: "low", source: "kind", queen: false,
  };
  return JSON.stringify({ ...base, ...over });
}
const log = (...lines: string[]) => lines.join("\n") + "\n";

describe("the table", () => {
  it("gives each combination its part of the numbers", () => {
    const text = log(
      line({ by: "funtown" }),
      line({ by: "terminal", session: "background" }),
      line({ by: "terminal", session: undefined }),
      line({ by: "terminal", session: "terminal" }),
      line({ by: "terminal", session: "terminal", reason: "esc then prompt" }),
      line({ by: "elsewhere" }),
      line({ by: "unshown", reason: "no permission request" }),
      line({ by: "unshown", reason: undefined }),
      line({ by: "unshown", reason: "terminal-only", lead: "lead-2" }),
      line({ by: "unshown", reason: "terminal-only", lead: "lead-2" }),
      line({ by: "unshown", reason: "terminal-only", lead: "lead-3" }),
      line({ by: "dropped", reason: "time limit" }),
    );
    const c = count(text);
    expect(c.funtown).toBe(3);
    expect(c.misses).toBe(5);
    expect(c.ownTerminal).toBe(2);
    expect(c.dropped).toBe(1);
    expect(c.terminalOnly).toEqual({ asks: 3, sessions: 2 });
    expect(c.allAsks).toBe(12);
  });

  it("counts an old line (no session, no asked) as Funtown's, on the day it closed", () => {
    const c = count(log(line({ by: "terminal", session: undefined, asked: undefined, at: at(9, 14) })));
    expect(c.days).toEqual([{ day: day(9), funtown: 1, misses: 0, leftOut: 0 }]);
    expect(c.ownTerminal).toBe(1);
  });
});

/** `n` Funtown's lines and `m` misses on a day. */
const dayOfAsks = (d: number, n: number, m: number) => [
  ...Array.from({ length: n }, () => line({ asked: at(d), at: at(d, 10, 1), by: "funtown" })),
  ...Array.from({ length: m }, () => line({ asked: at(d), at: at(d, 10, 1), by: "elsewhere" })),
];

describe("the days", () => {
  it("takes the five latest days with an ask, and a day with only left-out asks is one", () => {
    const text = log(
      ...[1, 2, 3, 4, 5].flatMap((d) => dayOfAsks(d, 1, 0)),
      line({ asked: at(9), at: at(9, 10, 1), by: "dropped" }),
    );
    const c = count(text);
    expect(c.days.map((d) => d.day)).toEqual([day(2), day(3), day(4), day(5), day(9)]);
    expect(c.days[4]).toEqual({ day: day(9), funtown: 0, misses: 0, leftOut: 1 });
  });

  it("takes the first five days from --from on", () => {
    const text = log(...[1, 2, 3, 4, 5, 6, 7, 8].flatMap((d) => dayOfAsks(d, 1, 0)));
    expect(count(text, day(3)).days.map((d) => d.day)).toEqual([day(3), day(4), day(5), day(6), day(7)]);
  });

  it("puts an ask that closes after midnight on the day it was asked", () => {
    const c = count(log(line({ asked: at(8, 23, 58), at: at(9, 0, 3) })));
    expect(c.days.map((d) => d.day)).toEqual([day(8)]);
  });

  it("leaves a bad line and an unknown by out of every share and counts them", () => {
    const c = count(log(line(), "{not json", "[1,2]", JSON.stringify({ by: "funtown" }), line({ by: "terminal-only" }), line({ by: 7 })));
    expect([c.funtown, c.misses, c.allAsks]).toEqual([1, 0, 1]);
    expect([c.unreadable, c.unknownBy]).toEqual([4, 1]);
  });
});

/** One dropped ask on each of the given days: working days with nothing to divide. */
const leftOutDays = (...days: number[]) => days.map((d) => line({ asked: at(d), at: at(d, 10, 1), by: "dropped" }));

describe("the printout", () => {
  it("cuts the share and never rounds up: 89.96% reads 89.9% and not met", () => {
    const text = log(...dayOfAsks(1, 8996, 1004), ...leftOutDays(2, 3, 4, 5));
    const out = report(count(text));
    expect(out).toContain("Total: 89.9% (Funtown's 8996, misses 1004) over 5 of 5 working days. Test not met.");
    expect(out).toContain(`${day(1)}  89.9% (Funtown's 8996, misses 1004)`);
  });

  it("meets the test at exactly 90.0%", () => {
    const text = log(...dayOfAsks(1, 9, 1), ...leftOutDays(2, 3, 4, 5));
    expect(report(count(text))).toContain("Total: 90.0% (Funtown's 9, misses 1) over 5 of 5 working days. Test met.");
  });

  it("says nothing to count for a day or a total with nothing to divide", () => {
    const out = report(count(log(...leftOutDays(1, 2, 3, 4, 5))));
    expect(out).toContain(`${day(3)}  nothing to count`);
    expect(out).toContain("Total: nothing to count over 5 of 5 working days.");
    expect(out.join("\n")).not.toMatch(/met/i);
  });

  it("says 3 of 5 working days and doesn't judge with fewer than five", () => {
    const out = report(count(log(...[1, 2, 3].flatMap((d) => dayOfAsks(d, 1, 0)))));
    expect(out).toContain("Total: 100.0% (Funtown's 3, misses 0) over 3 of 5 working days. Not judged.");
  });

  it("prints the left-out lines and the lines it could not use, each on its own", () => {
    const text = log(
      line({ by: "terminal", session: "background" }),
      line({ by: "dropped" }),
      line({ by: "unshown", reason: "terminal-only", lead: "a" }),
      line({ by: "unshown", reason: "terminal-only", lead: "b" }),
      "oops",
      line({ by: "weird" }),
    );
    expect(report(count(text))).toEqual(expect.arrayContaining([
      "Typed in Funtown's own terminal, counted in Funtown's: 1",
      "Closed without an answer, left out: 1",
      "Terminal-only sessions' asks, left out: 2 of 4 asks (50.0%), from 2 sessions",
      "Lines left out of the count: 1 unreadable, 1 with a by it doesn't know",
    ]));
  });

  it("prints no project, session id or question text", () => {
    const text = log(
      line({ project: "secret-project", lead: "bg123abc-session-id", question: "Which secret db?", by: "unshown", reason: "terminal-only" }),
      line({ project: "secret-project", lead: "bg123abc-session-id" }),
    );
    const out = report(count(text)).join("\n");
    for (const word of ["secret-project", "bg123abc", "Which secret db"]) expect(out).not.toContain(word);
  });
});

describe("running it", () => {
  it("is one error line and exit code 1 for a missing log and for a --from that isn't a date", () => {
    expect(run([], "/nonexistent/answers.jsonl")).toEqual({ lines: [], error: "count-answers: no answers log at /nonexistent/answers.jsonl", code: 1 });
    expect(run(["--from", "2026-13-40"], import.meta.filename)).toEqual({ lines: [], error: "count-answers: --from wants a date like 2026-12-08, got 2026-13-40", code: 1 });
    expect(run(["--from"], import.meta.filename).code).toBe(1);
  });
});

describe("the script", () => {
  const script = join(import.meta.dirname, "..", "server", "count-answers.ts");
  const runScript = (file: string, ...args: string[]) =>
    spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: { ...process.env, FUNTOWN_ANSWERS: file } });

  it("prints the count of the log FUNTOWN_ANSWERS names and exits 0", () => {
    const file = join(mkdtempSync(join(tmpdir(), "funtown-count-")), "answers.jsonl");
    writeFileSync(file, log(...dayOfAsks(1, 1, 1)));
    const r = runScript(file);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Total: 50.0% (Funtown's 1, misses 1) over 1 of 5 working days. Not judged.");
  });

  it("writes one error line to stderr and exits 1 with no log", () => {
    const r = runScript(join(mkdtempSync(join(tmpdir(), "funtown-count-")), "none.jsonl"));
    expect([r.status, r.stdout, r.stderr.trim().split("\n").length]).toEqual([1, "", 1]);
  });
});
