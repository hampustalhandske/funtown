import { afterEach, describe, expect, it, vi } from "vitest";
import { CWD, ev, leadWhere, leadsOf, listed, post, start, tokenOf, townWhere } from "./helpers.ts";
import { TownState, type HookEvent } from "../server/town.ts";
import type { Letter, Town } from "../server/types.ts";

const DAY = 24 * 60 * 60 * 1000;
const claude = { found: true } as unknown as Town["claude"];

/** A Stop of session `sid` carrying `text`, at the clock's now. */
const stop = (sid: string, text: string): HookEvent =>
  ({ hook_event_name: "Stop", session_id: sid, cwd: CWD, last_assistant_message: text, funtown: { at: Date.now() } }) as HookEvent;

/** The sessions' entries in the shape of a good `claude agents --json`. */
const list = (...ids: string[]) => ids.map((sessionId) => ({ sessionId, kind: "interactive", cwd: CWD, name: sessionId }));

afterEach(() => vi.useRealTimers());

describe("a session's newest letter, kept by its id", () => {
  it("a_lead_leaves_and_comes_back_under_the_same_id_and_shows_its_letter_with_no_restart", async () => {
    const s = await start();
    s.fake.list([listed("s1", CWD)]);
    await townWhere(s.url, (t) => leadsOf(t).length === 1);
    const token = await tokenOf(s.url);
    const get = () => fetch(`${s.url}/letters?lead=s1`, { headers: { "x-funtown-token": token } });
    const stopped = ev("Stop", { last_assistant_message: "before it left" });
    expect(await post(s.url, stopped)).toBe(204);
    expect(((await (await get()).json()) as Letter[]).map((l) => l.text)).toEqual(["before it left"]);

    s.fake.list([]);
    await townWhere(s.url, (t) => leadsOf(t).length === 0);
    // Until a session is ended (ticket 02) only a listed one answers.
    expect((await get()).status).toBe(404);

    s.fake.list([listed("s1", CWD)]);
    const back = await leadWhere(s.url, (l) => l !== undefined);
    expect(back.letter).toBe(stopped.funtown.at);
    expect(((await (await get()).json()) as Letter[]).map((l) => l.text)).toEqual(["before it left"]);
  });
});

describe("Town.letters", () => {
  it("answers_for_a_listed_session_and_for_an_ended_one_the_check_names_and_for_no_other", () => {
    const town = new TownState(claude, 60_000);
    town.sync(list("s1"), Date.now());
    town.apply(stop("s1", "gone soon"));
    const ended = (sid: string) => sid === "s1";

    town.sync([], Date.now());
    expect(town.letters("s1")).toBeUndefined();
    expect(town.letters("s1", () => false)).toBeUndefined();
    expect(town.letters("s1", ended)?.map((l) => l.text)).toEqual(["gone soon"]);
    // an id that was never listed, the check not naming it, is 404 for the check; named, it has no letter
    expect(town.letters("s9", ended)).toBeUndefined();
    expect(town.letters("s9", () => true)).toEqual([]);
  });

  it("gives_a_listed_leads_letters_with_no_check_as_before", () => {
    const town = new TownState(claude, 60_000);
    town.sync(list("s1", "s2"), Date.now());
    town.apply(stop("s1", "hello"));
    expect(town.letters("s1")?.map((l) => l.text)).toEqual(["hello"]);
    expect(town.letters("s2")).toEqual([]);
  });

  it("drops_an_unlisted_sessions_letter_once_it_is_over_7_days_old_at_the_next_list_and_keeps_a_listed_ones", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const town = new TownState(claude, 60_000);
    town.sync(list("s1", "s2"), Date.now());
    town.apply(stop("s1", "left"));
    town.apply(stop("s2", "stayed"));
    town.sync(list("s2"), Date.now());
    const ended = () => true;

    vi.setSystemTime(Date.now() + 7 * DAY - 1_000);
    town.sync(list("s2"), Date.now());
    expect(town.letters("s1", ended)?.map((l) => l.text)).toEqual(["left"]);

    vi.setSystemTime(Date.now() + 2_000);
    town.sync(list("s2"), Date.now());
    expect(town.letters("s1", ended)).toEqual([]);
    expect(town.letters("s2")?.map((l) => l.text)).toEqual(["stayed"]);
  });
});
