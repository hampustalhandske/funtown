import { describe, expect, test } from "vitest";
import type { EndedSession } from "../server/types.ts";
import { endedPane, endedWords, folderWords } from "../web/src/ended.ts";
import { house, lead, town } from "./town/fixtures.ts";

const NOW = 10_000_000;
const gone = (over: Partial<EndedSession> = {}): EndedSession => ({ sessionId: "e1", name: "old chat", cwd: "/work/alpha", endedAt: NOW - 3 * 60_000, ...over });

describe("the words of an ended session", () => {
  test("the_age_is_the_phase_badges_words_after_ended_in_its_terminal", () => {
    expect(endedWords(gone(), NOW)).toBe("ended in its terminal 3 min ago");
    expect(endedWords(gone({ endedAt: NOW - 5 * 3_600_000 }), NOW)).toBe("ended in its terminal 5 h ago");
    expect(endedWords(gone({ endedAt: NOW }), NOW)).toBe("ended in its terminal just now");
  });

  test("the_folder_is_the_houses_own_a_path_inside_it_or_the_whole_path_elsewhere", () => {
    expect(folderWords("/work/alpha", "/work/alpha")).toBe("the house's folder");
    expect(folderWords("/work/alpha/packages/web", "/work/alpha")).toBe("packages/web");
    expect(folderWords("/work/alphabet", "/work/alpha")).toBe("/work/alphabet");
  });
});

describe("the pane of an ended selection", () => {
  const withEnded = (leads = [lead("a1")]) => town([{ ...house("alpha", leads), ended: [gone()] }]);

  test("a_session_the_state_holds_as_ended_and_not_as_a_lead_opens_the_ended_pane_with_its_house", () => {
    const pane = endedPane(withEnded(), { lead: "e1", id: "e1" });
    expect(pane?.session.name).toBe("old chat");
    expect(pane?.house.cwd).toBe("/work/alpha");
  });

  test("a_session_listed_as_a_lead_in_the_same_state_opens_the_leads_panel_not_the_ended_one", () => {
    expect(endedPane(withEnded([lead("e1")]), { lead: "e1", id: "e1" })).toBeUndefined();
  });

  test("a_selection_the_state_holds_neither_way_a_subagent_of_it_or_no_selection_opens_none", () => {
    expect(endedPane(town([house("alpha", [lead("a1")])]), { lead: "e1", id: "e1" })).toBeUndefined();
    expect(endedPane(withEnded(), { lead: "e1", id: "x9" })).toBeUndefined();
    expect(endedPane(withEnded(), null)).toBeUndefined();
    expect(endedPane(null, { lead: "e1", id: "e1" })).toBeUndefined();
  });
});
