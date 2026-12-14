import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { errorLines, fakeClaude, leadsOf, listed, listedBg, postPage, realDir, start, townWhere, until } from "./helpers.ts";
import type { Listed } from "./fake-claude.ts";
import type { Town } from "../server/types.ts";

const DAY = 24 * 60 * 60 * 1000;
const CWD = "/work/demo-app";
const T1 = listed("s1", CWD);
const T2 = listed("s2", CWD);
const BG = listedBg("b1000000-0000-4000-8000-000000000000", CWD);

type Marks = { sessions: Record<string, number>; off: Record<string, number> };

const restore: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const d of restore.splice(0)) chmodSync(d, 0o755);
});

/**
 * A server listing `sessions` (terminal ones s1 and s2 and a background lead by default) with the marks file at `path`
 * (a fresh one in a temp folder by default; no file path at all when null). `mark` posts the route as the page does
 * unless `headers` replaces them; `terminalOnly` is the ids the next State frame says are terminal-only.
 */
async function marksServer(path: string | null = join(realDir(), "marks.json"), sessions: Listed[] = [T1, T2, BG], more: Parameters<typeof start>[0] = {}) {
  const fake = more.fake ?? fakeClaude();
  fake.list(sessions);
  const s = await start({ ...more, fake, ...(path === null ? {} : { terminalOnlyMarks: path }) });
  await townWhere(s.url, (t) => leadsOf(t).length === sessions.length);
  const raw = (body: unknown, headers?: Record<string, string>) => postPage(s, "/sessions/terminal-only", body, headers);
  const mark = async (session: unknown, on: unknown) => (await raw({ session, on })).status;
  const terminalOnly = async (ok: (ids: string[]) => boolean = () => true) =>
    (await townWhere(s.url, (t) => ok(markedIds(t)))).houses.flatMap((h) => h.leads).filter((l) => l.terminalOnly).map((l) => l.id);
  const file = () => JSON.parse(readFileSync(path!, "utf8")) as Marks;
  return { ...s, fake, path, raw, mark, terminalOnly, file };
}

const markedIds = (t: Town) => leadsOf(t).filter((l) => l.terminalOnly).map((l) => l.id);

it("marking_a_terminal_session_gets_204_and_the_next_state_marks_that_lead_alone_and_the_file_holds_it_in_sessions", async () => {
  const s = await marksServer();
  expect(await s.terminalOnly()).toEqual([]);
  const before = Date.now();
  expect(await s.mark("s1", true)).toBe(204);
  expect(await s.terminalOnly()).toEqual(["s1"]);
  const file = s.file();
  expect(Object.keys(file.sessions)).toEqual(["s1"]);
  expect(file.sessions.s1).toBeGreaterThanOrEqual(before);
  expect(file.off).toEqual({});
});

it("a_mark_is_true_on_the_lead_and_the_key_is_absent_otherwise", async () => {
  const s = await marksServer();
  expect(await s.mark("s1", true)).toBe(204);
  const t = await townWhere(s.url, (x) => markedIds(x).length === 1);
  const leads = leadsOf(t);
  expect(leads.find((l) => l.id === "s1")!.terminalOnly).toBe(true);
  for (const lead of leads.filter((l) => l.id !== "s1")) expect(lead).not.toHaveProperty("terminalOnly");
  expect(await s.mark("s1", false)).toBe(204);
  const gone = await townWhere(s.url, (x) => markedIds(x).length === 0);
  expect(leadsOf(gone).find((l) => l.id === "s1")).not.toHaveProperty("terminalOnly");
});

it("turning_it_off_moves_the_id_to_off_and_it_is_never_in_both_maps", async () => {
  const s = await marksServer();
  expect(await s.mark("s1", true)).toBe(204);
  expect(await s.mark("s1", false)).toBe(204);
  expect(await s.terminalOnly()).toEqual([]);
  expect(Object.keys(s.file().sessions)).toEqual([]);
  expect(Object.keys(s.file().off)).toEqual(["s1"]);
  expect(await s.mark("s1", true)).toBe(204);
  expect(Object.keys(s.file().sessions)).toEqual(["s1"]);
  expect(Object.keys(s.file().off)).toEqual([]);
});

it("a_repeat_gets_204_and_leaves_the_file_as_it_was", async () => {
  const s = await marksServer();
  expect(await s.mark("s1", true)).toBe(204);
  const first = readFileSync(s.path!, "utf8");
  await new Promise((r) => setTimeout(r, 20));
  expect(await s.mark("s1", true)).toBe(204);
  expect(readFileSync(s.path!, "utf8")).toBe(first);
  expect(await s.terminalOnly()).toEqual(["s1"]);
});

it("a_mark_and_an_off_survive_a_server_restart", async () => {
  const path = join(realDir(), "marks.json");
  const fake = fakeClaude();
  const first = await marksServer(path, [T1, T2, BG], { fake });
  expect(await first.mark("s1", true)).toBe(204);
  expect(await first.mark("s2", true)).toBe(204);
  expect(await first.mark("s2", false)).toBe(204);
  await first.close();
  const second = await marksServer(path, [T1, T2, BG], { fake });
  expect(await second.terminalOnly()).toEqual(["s1"]);
  expect(Object.keys(second.file().off)).toEqual(["s2"]);
  expect(await second.mark("s2", false)).toBe(204);
  expect(Object.keys(second.file().off)).toEqual(["s2"]);
});

it("a_background_lead_and_an_unknown_id_get_404_and_nothing_changes", async () => {
  const s = await marksServer();
  expect(await s.mark(BG.sessionId, true)).toBe(404);
  expect(await s.mark("nobody", true)).toBe(404);
  expect(await s.mark("nobody", false)).toBe(404);
  expect(await s.terminalOnly()).toEqual([]);
  expect(existsSync(s.path!)).toBe(false);
});

it("the_queen_gets_404", async () => {
  const root = realDir();
  const project = join(root, "app");
  mkdirSync(project);
  const prompt = join(root, "steward.md");
  writeFileSync(prompt, "Review {url}");
  const short = "5eed0001";
  const sid = `${short}-0000-4000-8000-000000000000`;
  const journal = join(root, "journal.jsonl");
  writeFileSync(journal, JSON.stringify({ kind: "steward", at: Date.now() - 60_000, shortId: short }) + "\n");
  const stewardDir = join(root, "funtown", "steward");
  const queen = listedBg(sid, stewardDir, { name: "steward" });
  const s = await marksServer(undefined, [T1, queen], { stewardDir, stewardPrompt: prompt, journal });
  const t = await townWhere(s.url, (x) => leadsOf(x).some((l) => l.id === sid && l.steward));
  expect(leadsOf(t).find((l) => l.id === sid)).toMatchObject({ steward: true });
  expect(await s.mark(sid, true)).toBe(404);
  expect(existsSync(s.path!)).toBe(false);
});

it("a_body_with_the_wrong_shapes_gets_400_and_changes_nothing", async () => {
  const s = await marksServer();
  const bad: [string, unknown][] = [
    ["on a string", { session: "s1", on: "true" }],
    ["on a number", { session: "s1", on: 1 }],
    ["on null", { session: "s1", on: null }],
    ["no on", { session: "s1" }],
    ["session a number", { session: 1, on: true }],
    ["no session", { on: true }],
    ["an array", []],
  ];
  for (const [what, body] of bad) expect((await s.raw(body)).status, what).toBe(400);
  expect(await s.terminalOnly()).toEqual([]);
  expect(existsSync(s.path!)).toBe(false);
});

it("without_the_token_or_the_pages_origin_the_route_gets_403_and_changes_nothing", async () => {
  const s = await marksServer();
  const body = { session: "s1", on: true };
  expect((await s.raw(body, { origin: s.url })).status).toBe(403);
  expect((await s.raw(body, { origin: s.url, "x-funtown-token": "0".repeat(32) })).status).toBe(403);
  expect((await s.raw(body, {})).status).toBe(403);
  expect((await s.raw(body, { origin: "http://evil.example", "x-funtown-token": "0".repeat(32) })).status).toBe(403);
  expect(await s.terminalOnly()).toEqual([]);
  expect(existsSync(s.path!)).toBe(false);
});

it("a_file_that_cannot_be_written_gets_500_with_the_reason_and_the_state_has_no_mark", async () => {
  const dir = realDir();
  const path = join(dir, "marks.json");
  const s = await marksServer(path);
  chmodSync(dir, 0o555);
  restore.push(dir);
  const res = await s.raw({ session: "s1", on: true });
  expect(res.status).toBe(500);
  expect((await res.text()).length).toBeGreaterThan(0);
  expect(await s.terminalOnly()).toEqual([]);
  expect(existsSync(path)).toBe(false);
  chmodSync(dir, 0o755);
  expect(await s.mark("s1", true)).toBe(204);
  expect(await s.terminalOnly()).toEqual(["s1"]);
});

it("a_server_with_no_marks_path_answers_500_and_the_state_has_no_mark", async () => {
  const s = await marksServer(null);
  const res = await s.raw({ session: "s1", on: true });
  expect(res.status).toBe(500);
  expect(await res.text()).toContain("no terminal-only marks file");
  expect(await s.terminalOnly()).toEqual([]);
});

it.each([
  "not json {",
  "[]",
  "null",
  JSON.stringify({ sessions: { s1: "x" }, off: {} }),
  JSON.stringify({ sessions: [], off: {} }),
  JSON.stringify({ sessions: { s1: 1 } }),
  JSON.stringify({ sessions: { s1: 1 }, off: { s1: 2 } }),
  "",
])("a_misshapen_file_is_logged_once_as_terminal_only_and_means_no_marks_and_the_server_keeps_saving: %j", async (content) => {
  const dir = realDir();
  const path = join(dir, "marks.json");
  const log = join(dir, "errors.log");
  writeFileSync(path, content);
  const s = await marksServer(path, [T1, T2, BG], { errorLog: log });
  expect(await s.terminalOnly()).toEqual([]);
  expect(errorLines(log).filter((l) => l.step === "terminal-only")).toEqual([expect.objectContaining({ source: "server" })]);
  expect(await s.mark("s2", true)).toBe(204);
  expect(await s.terminalOnly()).toEqual(["s2"]);
});

it("a_marks_path_that_is_a_folder_means_no_marks", async () => {
  const folder = join(realDir(), "marks.json");
  mkdirSync(folder);
  const s = await marksServer(folder);
  expect(await s.terminalOnly()).toEqual([]);
});

it("a_missing_file_is_no_marks_and_no_log_line", async () => {
  const dir = realDir();
  const log = join(dir, "errors.log");
  const s = await marksServer(join(dir, "marks.json"), [T1, T2, BG], { errorLog: log });
  expect(await s.terminalOnly()).toEqual([]);
  expect(errorLines(log).filter((l) => l.step === "terminal-only")).toEqual([]);
});

it("a_background_session_that_is_in_the_file_never_has_the_key", async () => {
  const path = join(realDir(), "marks.json");
  writeFileSync(path, JSON.stringify({ sessions: { [BG.sessionId]: Date.now(), s1: Date.now() }, off: {} }));
  const s = await marksServer(path);
  expect(await s.terminalOnly((ids) => ids.length > 0)).toEqual(["s1"]);
});

it("an_entry_over_30_days_old_whose_session_is_not_listed_is_dropped_at_the_next_write_and_a_listed_ones_is_kept", async () => {
  const path = join(realDir(), "marks.json");
  const now = Date.now();
  writeFileSync(path, JSON.stringify({
    sessions: { s1: now - 40 * DAY, gone: now - 40 * DAY, recent: now - 29 * DAY },
    off: { s2: now - 40 * DAY, goneOff: now - 31 * DAY },
  }));
  const s = await marksServer(path);
  expect(await s.terminalOnly()).toEqual(["s1"]);
  const other = listed("s3", CWD);
  s.fake.list([T1, T2, BG, other]);
  await townWhere(s.url, (t) => leadsOf(t).length === 4);
  expect(await s.mark("s3", true)).toBe(204);
  const file = s.file();
  expect(Object.keys(file.sessions).sort()).toEqual(["recent", "s1", "s3"]);
  expect(Object.keys(file.off)).toEqual(["s2"]);
});

it("a_listed_sessions_entry_over_a_day_old_gets_the_time_now_once_and_a_newer_one_keeps_its_time", async () => {
  // Breaks if a session in daily use, which ended while the server was down, loses its mark 30 days after it was made.
  const path = join(realDir(), "marks.json");
  const now = Date.now();
  const recent = now - DAY / 2;
  writeFileSync(path, JSON.stringify({ sessions: { s1: now - 29 * DAY }, off: { s2: recent } }));
  const s = await marksServer(path);
  await until(() => s.file().sessions.s1 >= now);
  expect(s.file().off).toEqual({ s2: recent });
  const written = readFileSync(path, "utf8");
  await new Promise((r) => setTimeout(r, 300));
  expect(readFileSync(path, "utf8")).toBe(written);
});

it("a_session_named_as_an_objects_own_member_is_not_marked_until_it_is", async () => {
  const s = await marksServer(undefined, [listed("constructor", CWD)]);
  expect(await s.terminalOnly()).toEqual([]);
  expect(await s.mark("constructor", true)).toBe(204);
  expect(await s.terminalOnly()).toEqual(["constructor"]);
});

it("a_marked_session_that_leaves_the_list_gets_the_time_it_left_and_is_dropped_30_days_after_that", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const start0 = Date.now();
  const s = await marksServer();
  expect(await s.mark("s1", true)).toBe(204);
  expect(await s.mark("s2", false)).toBe(204);
  expect(s.file().sessions.s1).toBeLessThan(start0 + 1000);

  const left = start0 + 5 * DAY;
  vi.setSystemTime(left);
  s.fake.list([BG]);
  await until(() => s.file().sessions.s1 >= left && s.file().off.s2 >= left);
  expect(s.file().sessions.s1).toBeLessThan(left + 5000);

  // 29 days after it left: another write keeps both entries.
  s.fake.list([listed("s3", CWD), BG]);
  await townWhere(s.url, (t) => leadsOf(t).some((l) => l.id === "s3"));
  vi.setSystemTime(left + 29 * DAY);
  expect(await s.mark("s3", true)).toBe(204);
  expect(Object.keys(s.file().sessions).sort()).toEqual(["s1", "s3"]);
  expect(Object.keys(s.file().off)).toEqual(["s2"]);

  // 31 days after: the next write drops them, and s3, listed, stays.
  vi.setSystemTime(left + 31 * DAY);
  expect(await s.mark("s3", false)).toBe(204);
  expect(Object.keys(s.file().sessions)).toEqual([]);
  expect(Object.keys(s.file().off)).toEqual(["s3"]);
});
