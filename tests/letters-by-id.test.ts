import { afterEach, describe, expect, it, vi } from "vitest";
import { CWD } from "./helpers.ts";
import { TownState, type HookEvent } from "../server/town.ts";
import type { Town } from "../server/types.ts";

const DAY = 24 * 60 * 60 * 1000;
const UNLISTED_MS = 60_000;
const claude = { found: true } as unknown as Town["claude"];
const unmarked = () => false;

/** A hook event `name` of session `sid` at the clock's now; a Stop carries `text` as its letter. */
const event = (sid: string, name: string, text?: string): HookEvent =>
  ({ hook_event_name: name, session_id: sid, cwd: CWD, last_assistant_message: text, funtown: { at: Date.now() } }) as HookEvent;

/** The sessions' entries in the shape of a good `claude agents --json`. */
const list = (...ids: string[]) => ids.map((sessionId) => ({ sessionId, kind: "interactive", cwd: CWD, name: sessionId }));

/** A town on a fake clock whose `pass` moves the clock on by `ms` and applies a good list of `ids`. */
function townOnAClock() {
  vi.useFakeTimers({ toFake: ["Date"] });
  const town = new TownState(claude, UNLISTED_MS);
  const pass = (ms: number, ...ids: string[]) => {
    vi.setSystemTime(Date.now() + ms);
    town.sync(list(...ids), Date.now(), unmarked);
  };
  const texts = (sid: string) => town.letters(sid)?.map((l) => l.text);
  return { town, pass, texts };
}

afterEach(() => vi.useRealTimers());

describe("a session's newest letter, kept by its id", () => {
  it("a_lead_that_left_the_list_gets_its_letter_back_when_listed_again_within_7_days_and_not_after", () => {
    const { town, pass, texts } = townOnAClock();
    pass(0, "s1", "s2");
    town.apply(event("s1", "Stop", "left twice"));
    pass(1_000, "s2");
    pass(7 * DAY - 2_000, "s1", "s2");
    expect(texts("s1")).toEqual(["left twice"]);

    pass(0, "s2");
    pass(2_000, "s2");
    pass(0, "s1", "s2");
    expect(texts("s1")).toEqual([]);
  });

  it("a_session_never_listed_loses_its_letter_with_its_other_hook_data_after_unlisted_ms", () => {
    const { town, pass, texts } = townOnAClock();
    town.apply(event("s9", "Stop", "from outside the projects"));
    pass(UNLISTED_MS + 1_000);
    pass(0, "s9");
    expect(texts("s9")).toEqual([]);
  });

  it("a_lead_that_left_keeps_its_letter_past_unlisted_ms_when_a_late_hook_event_of_it_arrives", () => {
    const { town, pass, texts } = townOnAClock();
    pass(0, "s1");
    town.apply(event("s1", "Stop", "before it left"));
    pass(1_000);
    town.apply(event("s1", "Notification"));
    pass(UNLISTED_MS + 1_000);
    pass(0, "s1");
    expect(texts("s1")).toEqual(["before it left"]);
  });
});
