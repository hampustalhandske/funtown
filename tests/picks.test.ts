import { describe, expect, it } from "vitest";
import { picksOf } from "../server/brief-parts.ts";

type Q = { question: string; multiSelect?: boolean; labels: string[] };

/** A question card asking `qs`, each option labelled as given. */
const asking = (...qs: Q[]) => ({
  kind: "question" as const,
  input: { questions: qs.map((q) => ({ question: q.question, multiSelect: q.multiSelect, options: q.labels.map((label) => ({ label, description: "" })) })) },
});
const one = asking({ question: "Which way?", labels: ["One PR (Recommended)", "Two PRs", "Leave it"] });
const plan = { kind: "plan" as const, input: { plan: "Do it." } };
const permission = { kind: "permission" as const, input: { command: "npm test" } };

/** Her reply with `pick` as the Pick part. */
const reply = (pick: string) => `app · card\nPick: ${pick}\nWhy: because.\nCheck first: nothing`;

describe("the Queen's pick read from her word", () => {
  it("marks_the_option_whose_label_her_pick_gives_as_written_quoted_backticked_with_a_full_stop_or_in_another_case", () => {
    for (const pick of ["Two PRs", '"Two PRs"', "`Two PRs`", "Two PRs.", "  two prs  ", "“Two PRs”.", "TWO PRS"]) {
      expect(picksOf(one, reply(pick)), pick).toEqual([[1]]);
    }
  });

  it("drops_the_recommended_mark_from_a_label_and_from_her_text", () => {
    expect(picksOf(one, reply("One PR"))).toEqual([[0]]);
    expect(picksOf(one, reply("One PR (Recommended)"))).toEqual([[0]]);
  });

  it("marks_the_one_label_a_sentence_holds_whole_and_none_when_it_holds_two_or_only_part_of_a_word", () => {
    expect(picksOf(one, reply("I would take Two PRs, since the coins matter."))).toEqual([[1]]);
    expect(picksOf(one, reply("Either One PR or Two PRs works."))).toEqual([null]);
    const parts = asking({ question: "Which?", labels: ["Use", "Reuse it"] });
    expect(picksOf(parts, reply("Take the reuse approach."))).toEqual([null]);
    expect(picksOf(parts, reply("Reuse"))).toEqual([null]);
    expect(picksOf(one, reply("The sixth option"))).toEqual([null]);
  });

  it("takes_the_longer_label_when_a_shorter_one_only_sits_inside_it", () => {
    const nested = asking({ question: "Which?", labels: ["Use A", "Use A and B"] });
    expect(picksOf(nested, reply("I would use A and B."))).toEqual([[1]]);
    expect(picksOf(nested, reply("I would take Use A and B here."))).toEqual([[1]]);
    expect(picksOf(nested, reply("Use A"))).toEqual([[0]]);
  });

  it("gives_no_mark_when_two_options_are_the_same_label", () => {
    const same = asking({ question: "Which?", labels: ["Yes", "yes"] });
    expect(picksOf(same, reply("Yes"))).toEqual([null]);
  });

  it("reads_one_line_per_question_on_a_card_of_several_and_gives_a_question_with_no_line_none", () => {
    const three = asking(
      { question: "Ship?", labels: ["One PR", "Two PRs"] },
      { question: "Coins?", labels: ["Listed only", "Any session", "Leave it"] },
      { question: "Doors?", labels: ["Wide", "Narrow"] },
    );
    expect(picksOf(three, reply("\nQ1: One PR\nQ2: Any session\nQ3: Narrow"))).toEqual([[0], [1], [1]]);
    expect(picksOf(three, reply("Q1: `Two PRs`.\nQ3: wide"))).toEqual([[1], null, [0]]);
    // Without a line per question nothing is marked, even when a label is in the text.
    expect(picksOf(three, reply("One PR, and Any session, and Narrow"))).toEqual([null, null, null]);
    // A line names its own question's options only.
    expect(picksOf(three, reply("Q1: Narrow\nQ2: Any session\nQ3: One PR"))).toEqual([null, [1], null]);
    // A number past the last question marks nothing.
    expect(picksOf(three, reply("Q4: One PR"))).toEqual([null, null, null]);
  });

  it("marks_every_label_a_multi_select_question_holds_whole", () => {
    const multi = asking({ question: "Which parts?", multiSelect: true, labels: ["Doors", "Coins", "Tasks", "Docs"] });
    expect(picksOf(multi, reply("Doors and Tasks"))).toEqual([[0, 2]]);
    expect(picksOf(multi, reply("`Docs`, `Coins`"))).toEqual([[1, 3]]);
    expect(picksOf(multi, reply("Roads"))).toEqual([null]);
    const several = asking({ question: "Ship?", labels: ["One PR", "Two PRs"] }, { question: "Parts?", multiSelect: true, labels: ["Doors", "Coins", "Tasks"] });
    expect(picksOf(several, reply("Q1: Two PRs\nQ2: Doors, Tasks"))).toEqual([[1], [0, 2]]);
  });

  it("marks_approve_or_keep_planning_on_a_plan", () => {
    expect(picksOf(plan, reply("Approve"))).toEqual([[0]]);
    expect(picksOf(plan, reply("Keep planning."))).toEqual([[1]]);
    expect(picksOf(plan, reply("Approve, then check the tests."))).toEqual([[0]]);
    expect(picksOf(plan, reply("Approve or keep planning"))).toEqual([null]);
    expect(picksOf(plan, reply("Neither"))).toEqual([null]);
  });

  it("reads_only_the_part_between_pick_and_why", () => {
    expect(picksOf(one, "Why: Two PRs is wrong.\nPick: One PR")).toEqual([[0]]);
    expect(picksOf(one, "Pick: One PR\nWhy: Two PRs would split the review.\nCheck first: Leave it")).toEqual([[0]]);
    expect(picksOf(one, "Pick: nothing fits\nWhy: Two PRs is close.")).toEqual([null]);
  });

  it("reads_her_own_pick_the_last_line_that_starts_with_pick_not_a_pick_quoted_before_it", () => {
    // Her reply ends with her three parts, so an earlier "Pick:" (inside a line, or quoted from the ask) is not hers.
    expect(picksOf(one, "The ask says Pick: Leave it.\nPick: Two PRs\nWhy: smaller.")).toEqual([[1]]);
    expect(picksOf(one, "> Pick: Leave it\n\n1. **Pick:** Two PRs\n2. Why: smaller.")).toEqual([[1]]);
    const three = asking(
      { question: "Ship?", labels: ["One PR", "Two PRs"] },
      { question: "Coins?", labels: ["Listed only", "Any session"] },
      { question: "Doors?", labels: ["Wide", "Narrow"] },
    );
    expect(picksOf(three, "> Pick:\n> Q1: Two PRs\n> Q2: Listed only\nPick:\nQ1: One PR\nQ2: Any session\nQ3: Wide\nWhy: x")).toEqual([[0], [1], [0]]);
  });

  it("gives_no_mark_for_a_reply_with_no_pick_part_and_none_for_a_permission_card", () => {
    expect(picksOf(one, "Two PRs. Why: it is smaller.")).toEqual([null]);
    expect(picksOf(one, "")).toEqual([null]);
    expect(picksOf(permission, reply("Allow"))).toBeUndefined();
  });
});
