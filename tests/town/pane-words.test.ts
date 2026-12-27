import { describe, expect, test } from "vitest";
import type { Character, House, Lead, Parcel } from "../../server/types.ts";
import { lastWords, noStepWords, planLineWords, type Part } from "../../web/src/pane-words.ts";

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const worker = (name: string, over: Partial<Character> = {}): Character => ({ id: name, name, stage: "working", activity: null, step: null, ...over });
const lead = (name: string, over: Partial<Lead> = {}): Lead => ({ ...worker(name), cwd: "/work/a", tty: null, termProgram: null, kind: "terminal", shortId: null, subagents: [], ...over });
const asks = { stage: "needs_you", needs: "question" } as const;
const stuck = { stage: "needs_you", needs: "stuck", reason: "server error" } as const;
const finished = (ago: number) => ({ stage: "needs_you", needs: "turn ended", since: NOW - ago }) as const;
const house = (over: Partial<House> = {}): House => ({ project: "a", cwd: "/work/a", leads: [], phase: { phase: "build", at: NOW }, ...over });
const merged = (ago: number) => ({ number: 68, title: "Continue here", url: "https://example.test/pull/68", at: NOW - ago });

/** The line as the pane shows it. */
const text = (parts: Part[] | undefined) => parts?.map((p) => (typeof p === "string" ? p : p.words)).join("");
const last = (over: Partial<House>) => text(lastWords(house(over), NOW));

describe("line 1, what last happened", () => {
  test.each<[string, Lead[], string]>([
    ["an_ask_before_a_stuck_one", [lead("one", stuck), lead("two", asks)], "two asks you"],
    ["the_first_of_two_asks_in_the_houses_order", [lead("one", asks), lead("two", asks)], "one asks you"],
    ["a_stuck_lead", [lead("one"), lead("two", stuck)], "two is stuck"],
    ["a_subagents_ask_by_its_leads_name", [lead("one", { subagents: [worker("sub", asks)] })], "one asks you"],
    ["a_stuck_terminal_only_lead_as_stuck", [lead("one", { ...stuck, terminalOnly: true })], "one is stuck"],
    ["one_working_lead", [lead("one")], "one is working"],
    ["three_working_leads", [lead("one"), lead("two"), lead("three")], "one and 2 more are working"],
    ["a_working_lead_over_an_ask_left_to_its_terminal", [lead("one", { ...asks, terminalOnly: true }), lead("two")], "two is working"],
    ["an_ask_left_to_its_terminal", [lead("one", { ...asks, terminalOnly: true })], "one waits in its terminal"],
    ["the_newest_finished_turn", [lead("one", finished(2 * HOUR)), lead("two", finished(20 * MIN))], "two finished 20 min ago"],
    ["a_terminal_only_lead_that_has_finished_as_finished", [lead("one", { ...finished(20 * MIN), terminalOnly: true })], "one finished 20 min ago"],
  ])("says_%s", (_what, leads, words) => {
    expect(last({ leads, lastMerged: merged(DAY) })).toBe(words);
  });

  test("never_says_the_steward_asks_you", () => {
    expect(last({ leads: [lead("queen", { ...asks, steward: true })] })).toBeUndefined();
  });

  const ended = (ago: number) => [{ sessionId: "e", name: "gone", cwd: "/work/a", endedAt: NOW - ago }];
  test.each<[string, Partial<House>, string | undefined]>([
    ["the_merge_when_newest", { lastMerged: merged(3 * HOUR), leads: [lead("one", finished(4 * HOUR))], ended: ended(5 * HOUR) }, "Merged #68 Continue here, 3 h ago"],
    ["the_finished_turn_when_newer_than_the_merge", { lastMerged: merged(3 * HOUR), leads: [lead("one", finished(20 * MIN))] }, "one finished 20 min ago"],
    ["the_ended_session_when_newest", { lastMerged: merged(3 * HOUR), ended: ended(20 * MIN) }, "gone ended in its terminal 20 min ago"],
    ["the_merge_on_a_tie", { lastMerged: merged(HOUR), leads: [lead("one", finished(HOUR))], ended: ended(HOUR) }, "Merged #68 Continue here, 1 h ago"],
    ["a_merge_7_days_old", { lastMerged: merged(7 * DAY) }, "Merged #68 Continue here, 7 days ago"],
    ["nothing_over_7_days", { lastMerged: merged(7 * DAY + 1) }, undefined],
    ["nothing_with_no_fact", {}, undefined],
    ["nothing_for_a_house_with_no_phase_plan_or_next", { phase: undefined, lastMerged: merged(HOUR), leads: [lead("one")] }, undefined],
  ])("says_%s", (_what, over, words) => {
    expect(last(over)).toBe(words);
  });

  test("links_the_merged_prs_number_and_nothing_else", () => {
    expect(lastWords(house({ lastMerged: merged(HOUR) }), NOW)).toEqual(["Merged ", { words: "#68", url: "https://example.test/pull/68" }, " Continue here, 1 h ago"]);
  });
});

describe("line 2, where the plan stands", () => {
  const plan = (ago: number) => ({ name: "fourth-stretch", specs: [{ name: "Plan and next", state: "merged" as const }, { name: "What next", state: "todo" as const }], at: NOW - ago });
  const phase = (over: Partial<NonNullable<House["phase"]>>) => ({ phase: "Spec", at: NOW, ...over });

  test.each<[string, Partial<House>, { words: string; old: boolean } | undefined]>([
    ["the_plan_line", { plan: plan(0) }, { words: "fourth-stretch spec 2 of 2 · What next · not written", old: false }],
    ["the_old_plan_line", { plan: plan(6 * DAY) }, { words: "fourth-stretch spec 2 of 2 · What next · not written · old: 6 days", old: true }],
    ["the_done_plan_line", { plan: { name: "s", specs: [{ name: "A", state: "merged" }], at: NOW } }, { words: "s · done: 1 merged", old: false }],
    ["the_phase_and_its_summary", { phase: phase({ summary: "half way", note: "n" }) }, { words: "Spec · half way", old: false }],
    ["the_phase_and_its_note", { phase: phase({ note: "a note" }) }, { words: "Spec · a note", old: false }],
    ["an_old_phase_alone", { phase: phase({ at: NOW - 6 * DAY }) }, { words: "Spec · old: 6 days", old: true }],
    ["no_line_with_only_a_next_step", { phase: undefined, next: { recipe: "R", at: NOW } }, undefined],
  ])("is_%s", (_what, over, line) => {
    const said = planLineWords(house(over), NOW);
    expect(said && { ...said, words: said.words.map((part) => (typeof part === "string" ? part : part.name)).join("") }).toEqual(line);
  });
});

describe("a plan with no next step", () => {
  type State = "todo" | "written" | "building" | "review" | "merged" | "dropped" | undefined;
  const plan = (state: State, ago = 0) => ({ name: "stretch", specs: [{ name: "Done one", state: "merged" as const }, { name: "What next", state }], at: NOW - ago });
  const pr = (number: number, over: Partial<Parcel> = {}): Parcel => ({ number, title: `PR ${number}`, url: `https://example.test/pull/${number}`, draft: false, checks: "green", ...over });
  const read = (parcels: Parcel[], ago = 0) => ({ parcels, parcelsAt: NOW - ago });
  const at = (ago: number) => new Date(NOW - ago);
  const clock = (ago: number) => `${String(at(ago).getHours()).padStart(2, "0")}:${String(at(ago).getMinutes()).padStart(2, "0")}`;
  const said = (over: Partial<House>) => noStepWords(house(over), NOW)?.words;
  const behind = (words: string) => `#68 merged 5 min ago, and the phase file hasn't caught up: it still says ${words}. It moves when a session starts here or main is pulled.`;

  test.each<[string, Partial<House>, string]>([
    ["building_with_an_ask", { plan: plan("building"), leads: [lead("one"), lead("two", asks)] }, "What next is being built: two asks you."],
    ["building_with_a_stuck_lead", { plan: plan("building"), leads: [lead("one", stuck)] }, "What next is being built: one is stuck."],
    ["building_with_a_working_lead", { plan: plan("building"), leads: [lead("one"), lead("two")] }, "What next is being built: one is working."],
    ["building_with_an_ask_left_to_its_terminal", { plan: plan("building"), leads: [lead("one", { ...asks, terminalOnly: true })] }, "What next is being built: one waits in its terminal."],
    ["building_behind_a_merge", { plan: plan("building", HOUR), lastMerged: merged(5 * MIN), ...read([]) }, behind("building")],
    ["in_review_behind_a_merge", { plan: plan("review", 4 * DAY), lastMerged: merged(5 * MIN), ...read([]) }, behind("PR open")],
    ["building_with_an_open_pr_after_a_merge", { plan: plan("building", HOUR), lastMerged: merged(5 * MIN), ...read([pr(71)]) }, "The phase file says What next is being built, but no lead works here."],
    ["an_old_plan", { plan: plan("review", 6 * DAY), ...read([pr(71)]) }, "The phase file is 6 days old and names no next step."],
    ["in_review_with_a_pr_that_waits", { plan: plan("review"), ...read([pr(71, { checks: "running" }), pr(70)]) }, "What next: its PR waits for you."],
    ["in_review_with_an_open_pr", { plan: plan("review"), ...read([pr(71, { checks: "running" })]) }, "What next: its PR is open."],
    ["in_review_with_no_open_pr_just_read", { plan: plan("review"), ...read([], 3 * MIN) }, "The phase file says What next's PR is open, but GitHub lists no open PR of yours here."],
    ["in_review_with_a_list_read_long_ago", { plan: plan("review"), ...read([], 4 * MIN) }, `The phase file says What next's PR is open. PRs last read ${clock(4 * MIN)}.`],
    ["in_review_with_prs_never_read", { plan: plan("review") }, "The phase file says What next's PR is open. PRs not read yet."],
    ["building_with_no_lead", { plan: plan("building") }, "The phase file says What next is being built, but no lead works here."],
    ["a_done_plan", { plan: { name: "s", specs: [{ name: "A", state: "dropped" }], at: NOW } }, "The plan is done, and the phase file names no next step."],
    ["any_other_state", { plan: plan("written") }, 'The phase file names no next step for "What next" (spec written).'],
    ["a_spec_with_no_state", { plan: plan(undefined) }, 'The phase file names no next step for "What next" (state unknown).'],
  ])("says_%s", (_what, over, words) => {
    expect(said(over)).toBe(words);
  });

  test("says_nothing_with_a_next_step_or_with_no_plan", () => {
    expect(said({ plan: plan("todo"), next: { recipe: "R", at: NOW } })).toBeUndefined();
    expect(said({})).toBeUndefined();
  });

  test("gives_three_open_prs_the_failed_first_then_those_that_wait_then_the_newest_and_how_many_more", () => {
    // Catches the PR that needs me hidden behind "and 2 more".
    const parcels = [pr(76, { checks: "running" }), pr(75, { checks: "running" }), pr(74, { draft: true }), pr(73, { checks: "none" }), pr(72, { checks: "red" })];
    const given = (list: Parcel[], over: Partial<House> = {}) => noStepWords(house({ plan: plan("review"), ...read(list), ...over }), NOW)!;
    expect(given(parcels)).toMatchObject({
      prs: [
        { number: 72, words: "#72 PR 72, checks failed" },
        { number: 74, words: "#74 PR 74, draft, checks passed" },
        { number: 73, words: "#73 PR 73, no checks" },
      ],
      more: 2,
    });
    // While a lead works none waits for me: after the failed one, the newest.
    expect(given(parcels, { leads: [lead("one")] }).prs.map((p) => p.number)).toEqual([72, 76, 75]);
    expect(given(parcels.slice(0, 2)).prs.map((p) => p.number)).toEqual([76, 75]);
  });

  test("gives_no_pr_under_another_sentence", () => {
    expect(noStepWords(house({ plan: plan("building"), ...read([pr(71)]) }), NOW)).toMatchObject({ prs: [], more: 0 });
  });
});
