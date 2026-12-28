import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorLines, ev, evAt, fakeClaude, houseAt, listed, listedBg, post, postPage, projectsFile, realDir, sleep, start, tokenOf, townWhere, until, type Json } from "./helpers.ts";
import type { House, Town } from "../server/types.ts";

/**
 * Ended terminal sessions over HTTP with the fake `claude`: when a good list no longer holds a terminal session, its house's
 * `ended` has it, unless it was marked terminal-only, its pid is still listed, or a new background row has its name and cwd.
 */

const HOUR = 60 * 60 * 1000;

afterEach(() => {
  vi.useRealTimers();
});

/**
 * A server polling every 100 ms whose one added project is a temp folder, listing `first`. `poll` has it read `lists`
 * one per poll (a null one fails) and waits until it has applied the last, which it keeps reading; `polled` waits for
 * one more list.
 */
async function town(first: (project: string) => ReturnType<typeof listed>[], opts: Parameters<typeof start>[0] = {}) {
  const project = realDir();
  const fake = opts.fake ?? fakeClaude();
  fake.list(first(project));
  const s = await start({ fake, projects: projectsFile([project]), terminalOnlyMarks: join(realDir(), "marks.json"), ...opts });
  const asks = () => fake.listAsks();
  /** Waits until the server has applied a list asked for after now. */
  const polled = async () => {
    const after = asks() + 1;
    await until(() => asks() > after);
  };
  await polled();
  const poll = async (...lists: (ReturnType<typeof listed>[] | null)[]) => {
    fake.queueLists(...lists);
    // Counted after the lists are there: an ask counted from here on reads one of them.
    const before = asks();
    await until(() => asks() > before + lists.length);
  };
  const now = () => townWhere(s.url, () => true);
  const ended = async () => houseAt(await now(), project)?.ended;
  const send = async (event: Json) => expect(await post(s.url, event)).toBe(204);
  return { ...s, project, poll, polled, ended, now, send };
}

const T1 = (cwd: string, over = {}) => listed("s1", cwd, { name: "alpha", pid: 101, ...over });
const T2 = (cwd: string, over = {}) => listed("s2", cwd, { name: "beta", pid: 202, ...over });
const BG = "bg111111-0000-4000-8000-000000000000";

describe("a terminal session that leaves the list", () => {
  it("is_on_its_houses_ended_with_its_name_cwd_and_newest_letters_time_and_is_no_lead", async () => {
    const s = await town((p) => [T1(join(p, "sub"))]);
    const stop = ev("Stop", { last_assistant_message: "bye" });
    await s.send(stop);
    const before = Date.now();
    await s.poll([]);
    const house = houseAt(await s.now(), s.project)!;
    expect(house.leads).toEqual([]);
    expect(house.ended).toEqual([{ sessionId: "s1", name: "alpha", cwd: join(s.project, "sub"), endedAt: expect.any(Number), letter: stop.funtown.at }]);
    expect(house.ended![0].endedAt).toBeGreaterThanOrEqual(before);
  });

  it("with_no_letter_has_no_letter_key_and_a_house_with_none_has_no_ended_key", async () => {
    const s = await town((p) => [T1(p)]);
    expect(houseAt(await s.now(), s.project)).not.toHaveProperty("ended");
    await s.poll([]);
    const [record] = (await s.ended())!;
    expect(record).not.toHaveProperty("letter");
  });

  it("two_leaving_in_one_list_are_both_ended_newest_first", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const s = await town((p) => [T1(p), T2(p)]);
    await s.poll([T2(s.project)]);
    vi.setSystemTime(Date.now() + 1000);
    await s.poll([]);
    expect((await s.ended())!.map((e) => e.sessionId)).toEqual(["s2", "s1"]);
    const s2 = await town((p) => [T1(p), T2(p)]);
    await s2.poll([]);
    expect((await s2.ended())!.map((e) => e.sessionId).sort()).toEqual(["s1", "s2"]);
  });
});

describe("a session that leaves and is not ended", () => {
  it("a_background_lead", async () => {
    const s = await town((p) => [listedBg(BG, p)]);
    await s.poll([]);
    expect(await s.ended()).toBeUndefined();
  });

  it("the_steward_in_a_folder_of_an_added_project", async () => {
    const project = realDir();
    const stewardDir = join(project, "steward");
    const journal = join(realDir(), "journal.jsonl");
    writeFileSync(journal, `${JSON.stringify({ kind: "steward", at: Date.now() - 60_000, shortId: "5eed0003" })}\n`);
    const fake = fakeClaude().list([listedBg("5eed0003-0000-4000-8000-000000000000", stewardDir, { name: "steward" })]);
    const s = await start({ fake, journal, stewardDir, projects: projectsFile([project]) });
    await townWhere(s.url, (t) => houseAt(t, project)?.leads.length === 1);
    fake.list([]);
    const t = await townWhere(s.url, (x) => houseAt(x, project)?.leads.length === 0);
    expect(houseAt(t, project)).not.toHaveProperty("ended");
  });

  it("a_session_outside_every_added_project", async () => {
    const outside = realDir();
    const s = await town(() => [T1(outside)]);
    await s.poll([]);
    expect((await s.now()).houses.flatMap((h) => h.ended ?? [])).toEqual([]);
  });

  it("with_no_projects_file_no_session_ends", async () => {
    const fake = fakeClaude().list([T1("/work/demo-app")]);
    const s = await start({ fake });
    await townWhere(s.url, (t) => t.houses.some((h) => h.leads.length === 1));
    fake.list([]);
    const t = await townWhere(s.url, (x) => x.houses.every((h) => h.leads.length === 0));
    expect(t.houses.flatMap((h) => h.ended ?? [])).toEqual([]);
  });

  it("one_marked_terminal_only_by_the_button", async () => {
    const s = await town((p) => [T1(p)]);
    expect((await postPage(s, "/sessions/terminal-only", { session: "s1", on: true })).status).toBe(204);
    await s.poll([]);
    expect(await s.ended()).toBeUndefined();
  });

  it("one_marked_terminal_only_by_the_variable", async () => {
    const s = await town((p) => [T1(p)]);
    await s.send({ ...evAt("SessionStart", 100, { source: "startup" }), funtown: { at: 100, terminal_only: true } });
    await townWhere(s.url, (t) => houseAt(t, s.project)?.leads[0]?.terminalOnly === true);
    await s.poll([]);
    expect(await s.ended()).toBeUndefined();
  });

  it("one_whose_mark_was_turned_off_again_is_ended", async () => {
    const s = await town((p) => [T1(p)]);
    expect((await postPage(s, "/sessions/terminal-only", { session: "s1", on: true })).status).toBe(204);
    expect((await postPage(s, "/sessions/terminal-only", { session: "s1", on: false })).status).toBe(204);
    await s.poll([]);
    expect((await s.ended())!.map((e) => e.sessionId)).toEqual(["s1"]);
  });

  it("one_whose_pid_is_still_listed_under_a_new_id_as_after_a_clear", async () => {
    const s = await town((p) => [T1(p)]);
    await s.poll([listed("s1-cleared", s.project, { name: "alpha", pid: 101 })]);
    expect(await s.ended()).toBeUndefined();
  });

  it("one_that_left_as_a_new_background_row_with_its_name_and_cwd_appeared_in_the_same_list", async () => {
    const s = await town((p) => [T1(p)]);
    await s.poll([listedBg(BG, s.project, { name: "alpha", pid: 303 })]);
    expect(await s.ended()).toBeUndefined();
  });

  it("one_that_left_a_list_after_a_background_row_with_its_name_and_cwd_was_first_listed_beside_it", async () => {
    const s = await town((p) => [T1(p)]);
    const moved = listedBg(BG, s.project, { name: "alpha", pid: 303 });
    await s.poll([T1(s.project), moved], [moved]);
    expect(await s.ended()).toBeUndefined();
  });

  it("one_that_left_a_list_after_that_background_row_with_failed_lists_between", async () => {
    const s = await town((p) => [T1(p)]);
    const moved = listedBg(BG, s.project, { name: "alpha", pid: 303 });
    await s.poll([T1(s.project), moved], null, null, [moved]);
    expect(await s.ended()).toBeUndefined();
  });
});

describe("a background row that does not count as its /bg move", () => {
  it("one_listed_two_lists_before_it_left", async () => {
    const s = await town((p) => [T1(p)]);
    const moved = listedBg(BG, s.project, { name: "alpha", pid: 303 });
    await s.poll([T1(s.project), moved], [T1(s.project), moved], [moved]);
    expect((await s.ended())!.map((e) => e.sessionId)).toEqual(["s1"]);
  });

  it("a_new_one_with_another_name_or_another_cwd", async () => {
    const s = await town((p) => [T1(p), T2(p)]);
    await s.poll([listedBg(BG, s.project, { name: "other", pid: 303 }), listedBg("bg222222-0000-4000-8000-000000000000", join(s.project, "sub"), { name: "beta", pid: 404 })]);
    expect((await s.ended())!.map((e) => e.sessionId).sort()).toEqual(["s1", "s2"]);
  });

  it("a_new_terminal_row_with_its_name_and_cwd", async () => {
    const s = await town((p) => [T1(p)]);
    await s.poll([listed("s9", s.project, { name: "alpha", pid: 909 })]);
    expect((await s.ended())!.map((e) => e.sessionId)).toEqual(["s1"]);
  });
});

describe("an ended record goes", () => {
  it("twelve_hours_after_it_ended_and_not_before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const s = await town((p) => [T1(p)]);
    await s.poll([]);
    const [record] = (await s.ended())!;
    vi.setSystemTime(record.endedAt + 12 * HOUR - 1000);
    await s.polled();
    expect(await s.ended()).toHaveLength(1);
    vi.setSystemTime(record.endedAt + 12 * HOUR + 1);
    await s.polled();
    expect(await s.ended()).toBeUndefined();
  });

  it("at_twelve_hours_while_the_list_keeps_failing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const s = await town((p) => [T1(p)]);
    await s.poll([]);
    const [record] = (await s.ended())!;
    s.fake.failList();
    vi.setSystemTime(record.endedAt + 12 * HOUR + 1);
    await townWhere(s.url, (t) => houseAt(t, s.project)?.ended === undefined);
  });

  it("when_it_comes_back_in_the_next_list_as_a_terminal_session", async () => {
    const s = await town((p) => [T1(p)]);
    await s.poll([]);
    expect(await s.ended()).toHaveLength(1);
    await s.poll([T1(s.project)]);
    const house = houseAt(await s.now(), s.project)!;
    expect(house).not.toHaveProperty("ended");
    expect(house.leads.map((l) => l.id)).toEqual(["s1"]);
  });

  it("when_it_comes_back_as_a_background_session_and_never_ends_again_as_one", async () => {
    const s = await town((p) => [T1(p)]);
    await s.poll([]);
    await s.poll([listedBg("s1", s.project, { id: "s1short", name: "alpha" })]);
    expect(await s.ended()).toBeUndefined();
    await s.poll([]);
    expect(await s.ended()).toBeUndefined();
  });

  it("when_its_project_is_removed", async () => {
    const s = await town((p) => [T1(p)]);
    await s.poll([]);
    expect(await s.ended()).toHaveLength(1);
    expect((await postPage(s, "/projects/remove", { cwd: s.project })).status).toBe(204);
    const t = await townWhere(s.url, (x) => !houseAt(x, s.project));
    expect(t.houses.flatMap((h: House) => h.ended ?? [])).toEqual([]);
  });

  it("not_when_the_list_fails", async () => {
    const s = await town((p) => [T1(p)]);
    await s.poll([]);
    const before = await s.ended();
    s.fake.failList();
    await sleep(300);
    expect(await s.ended()).toEqual(before);
  });
});

describe("a failed list between", () => {
  it("ends_nothing_and_the_next_good_list_ends_the_leaver", async () => {
    const errorLog = join(realDir(), "errors.log");
    const s = await town((p) => [T1(p)], { errorLog });
    s.fake.failList();
    // An ask that began before the failing still prints the list, so the list changes only once a failed one has been applied.
    await until(() => errorLines(errorLog).some((l) => l.step === "poll"));
    s.fake.list([]);
    await sleep(300);
    const t: Town = await s.now();
    expect(houseAt(t, s.project)!.leads.map((l) => l.id)).toEqual(["s1"]);
    expect(houseAt(t, s.project)).not.toHaveProperty("ended");
    s.fake.failList(false);
    await s.polled();
    expect((await s.ended())!.map((e) => e.sessionId)).toEqual(["s1"]);
  });
});

describe("GET /letters for an ended session", () => {
  it("gives_its_letter_while_ended_and_404_for_an_id_neither_listed_nor_ended", async () => {
    const s = await town((p) => [T1(p), listedBg(BG, p, { pid: 303 })]);
    await s.send(ev("Stop", { last_assistant_message: "where I stopped" }));
    await s.poll([]);
    const token = await tokenOf(s.url);
    const get = (lead: string) => fetch(`${s.url}/letters?lead=${lead}`, { headers: { "x-funtown-token": token } });
    const res = await get("s1");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { text: string }[]).map((l) => l.text)).toEqual(["where I stopped"]);
    expect((await get(BG)).status).toBe(404);
    expect((await get("s9")).status).toBe(404);
  });
});
