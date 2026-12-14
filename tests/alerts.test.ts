import { describe, expect, onTestFinished, test, vi } from "vitest";
import { alertPoster, alertWords } from "../app/alerts.ts";
import { alertsOf, urgencyList, type Heard } from "../web/src/urgency.ts";
import { card, house, lead, needs, parcel, town } from "./town/fixtures.ts";
import type { Card, Town } from "../server/types.ts";

const NOW = 1_000_000;

/** The urgency list of a town with these leads asking (id, need, since). */
const listOf = (...asks: [string, string, number][]) =>
  urgencyList(town([house("harbour", asks.map(([id, need, since]) => lead(id, needs(need, since))))]), NOW);

/** The keys of the entries to alert. */
const keys = (r: { alert: { key: string }[] }) => r.alert.map((e) => e.key);

/** The app has a town and the server. */
const live = true;

describe("alertsOf", () => {
  test("the_first_town_alerts_nothing_but_is_remembered", () => {
    const r = alertsOf(null, listOf(["a", "permission", 10]), live);
    expect(r.alert).toEqual([]);
    expect([...r.seen!]).toEqual([["a/a", 10]]);
  });

  test("before_any_town_nothing_alerts_and_nothing_is_remembered", () => {
    expect(alertsOf(null, [], false)).toEqual({ alert: [], seen: null });
  });

  test("a_new_ask_alerts", () => {
    expect(keys(alertsOf(new Map(), listOf(["a", "permission", 10]), live))).toEqual(["a/a"]);
  });

  test("the_same_since_does_not_alert_again_and_a_changed_since_does", () => {
    const seen: Heard = new Map([["a/a", 10]]);
    expect(alertsOf(seen, listOf(["a", "permission", 10]), live).alert).toEqual([]);
    const r = alertsOf(seen, listOf(["a", "permission", 20]), live);
    expect(keys(r)).toEqual(["a/a"]);
    expect([...r.seen!]).toEqual([["a/a", 20]]);
  });

  test("a_tier_4_entry_never_alerts_and_is_not_remembered", () => {
    const r = alertsOf(new Map(), listOf(["a", "turn ended", 10]), live);
    expect(r.alert).toEqual([]);
    expect(r.seen!.size).toBe(0);
  });

  test("an_entry_that_leaves_is_forgotten_so_its_return_alerts", () => {
    const gone = alertsOf(new Map([["a/a", 10]]), [], live);
    expect(gone.seen!.size).toBe(0);
    expect(keys(alertsOf(gone.seen, listOf(["a", "permission", 10]), live))).toEqual(["a/a"]);
  });

  test("marking_an_asking_session_drops_its_entry_without_an_alert_and_unmarking_alerts_once", () => {
    // Catches an alert or a chime for the mark itself, and no alert when the ask is loud again.
    const asking = (marked: boolean) => urgencyList(town([house("harbour", [lead("a", { ...needs("permission", 10), ...(marked ? { terminalOnly: true as const } : {}) })])]), NOW);
    const heard = alertsOf(new Map(), asking(false), live).seen;
    expect(heard!.get("a/a")).toBe(10);
    const marking = alertsOf(heard, asking(true), live);
    expect(marking.alert).toEqual([]);
    expect(marking.seen!.size).toBe(0);
    expect(keys(alertsOf(marking.seen, asking(false), live))).toEqual(["a/a"]);
    // The same ask, still marked, stays quiet round after round.
    expect(alertsOf(marking.seen, asking(true), live).alert).toEqual([]);
  });

  test("while_lost_nothing_alerts_and_what_was_seen_stays_seen", () => {
    const seen: Heard = new Map([["a/a", 10]]);
    const r = alertsOf(seen, listOf(["b", "permission", 30]), false);
    expect(r.alert).toEqual([]);
    expect(r.seen).toBe(seen);
  });

  test("after_the_server_returns_only_what_is_new_since_alerts", () => {
    const seen: Heard = new Map([["a/a", 10]]);
    expect(keys(alertsOf(seen, listOf(["a", "permission", 10], ["b", "permission", 30]), live))).toEqual(["b/b"]);
  });

  test("a_burning_house_alerts_by_its_key", () => {
    const t = town([house("atlas", [], { parcels: [parcel(48, { checks: "red", redAt: 5 })], parcelsAt: NOW })]);
    expect(keys(alertsOf(new Map(), urgencyList(t, NOW), live))).toEqual(["/work/atlas#48"]);
  });
});

/** The words for the one entry of `t`'s urgency list. */
const wordsFor = (t: Town) => alertWords(urgencyList(t, NOW)[0], t);

const permission = (leadId: string, over: Partial<Card> = {}) =>
  card(leadId, { kind: "permission", tool: "Bash", input: { command: "ls", description: "List the files" }, ...over });

describe("alertWords", () => {
  test("an_ask_with_a_card_has_the_kind_and_severity_in_the_subtitle_and_the_ask_as_the_body", () => {
    const t = town([house("harbour", [lead("a", { name: "fix-keys", ...needs("permission", 10) })])], {
      cards: [permission("a", { severity: { level: "high", reason: "", source: "rule" } })],
    });
    expect(wordsFor(t)).toEqual({ title: "harbour: fix-keys asks", subtitle: "Permission, high", body: "List the files" });
  });

  test("an_unstated_severity_says_not_stated", () => {
    const t = town([house("harbour", [lead("a", needs("permission", 10))])], { cards: [permission("a", { severity: { level: "unstated", reason: "", source: "kind" } })] });
    expect(wordsFor(t).subtitle).toBe("Permission, not stated");
  });

  test("a_question_card_says_its_question_or_how_many", () => {
    const one = card("a", { input: { questions: [{ question: "Which port?" }] } });
    const two = card("a", { input: { questions: [{ question: "Which port?" }, { question: "Which host?" }] } });
    const base = (c: Card) => town([house("harbour", [lead("a", needs("question", 10))])], { cards: [c] });
    expect(wordsFor(base(one))).toMatchObject({ subtitle: "Question, low", body: "Which port?" });
    expect(wordsFor(base(two)).body).toBe("2 questions");
  });

  test("a_plan_card_says_approve_the_plan", () => {
    const t = town([house("harbour", [lead("a", needs("plan", 10))])], { cards: [card("a", { kind: "plan", tool: "ExitPlanMode", input: { plan: "x" } })] });
    expect(wordsFor(t)).toMatchObject({ subtitle: "Plan, low", body: "Approve the plan" });
  });

  test("the_ask_is_one_line", () => {
    const t = town([house("harbour", [lead("a", needs("permission", 10))])], { cards: [permission("a", { input: { description: "First\n  second\n" } })] });
    expect(wordsFor(t).body).toBe("First second");
  });

  test("a_subagents_card_is_found_by_its_agent_not_the_leads", () => {
    const sub = { id: "sub1", name: "tester", stage: "needs_you" as const, activity: null, step: null, needs: "permission", since: 10 };
    const t = town([house("harbour", [lead("a", {}, [sub])])], {
      cards: [permission("a", { id: "lead-card", input: { description: "the lead's" } }), permission("a", { id: "sub-card", input: { description: "the subagent's" }, agent: "sub1" })],
    });
    expect(wordsFor(t)).toMatchObject({ title: "harbour: tester asks", body: "the subagent's" });
  });

  test("the_oldest_card_of_the_entrys_own_asker_is_the_one_used", () => {
    const t = town([house("harbour", [lead("a", needs("permission", 10))])], {
      cards: [permission("b", { input: { description: "another lead's" } }), permission("a", { id: "c1", input: { description: "first" } }), permission("a", { id: "c2", input: { description: "second" } })],
    });
    expect(wordsFor(t).body).toBe("first");
  });

  test("an_ask_without_a_card_says_its_need", () => {
    const t = town([house("harbour", [lead("a", needs("idle_prompt", 10))])]);
    expect(wordsFor(t)).toEqual({ title: "harbour: a asks", body: "idle_prompt" });
  });

  test("a_stuck_character_says_its_reason", () => {
    const t = town([house("harbour", [lead("a", needs("stuck", 10, { reason: "loop: Bash" }))])]);
    expect(wordsFor(t)).toEqual({ title: "harbour: a is stuck", body: "loop: Bash" });
  });

  test("a_burning_house_names_the_pr_and_its_title", () => {
    const t = town([house("atlas", [], { parcels: [parcel(48, { title: "Fix the sea", checks: "red", redAt: 5 })], parcelsAt: NOW })]);
    expect(wordsFor(t)).toEqual({ title: "atlas is burning", subtitle: "#48 checks failed", body: "Fix the sea" });
  });
});

describe("alertPoster", () => {
  /** A stand-in for Electron's Notification: keeps every alert built, with its options, listeners and whether it shows. */
  class FakeAlert {
    static made: FakeAlert[] = [];
    listeners = new Map<string, (...args: never[]) => void>();
    showing = false;
    options: object;
    constructor(options: object) {
      this.options = options;
      FakeAlert.made.push(this);
    }
    on(event: string, listener: (...args: never[]) => void) {
      this.listeners.set(event, listener);
      return this;
    }
    show() {
      this.showing = true;
    }
    close() {
      this.showing = false;
    }
    /** Emits `event` as Electron would, with its event object first. */
    emit(event: string, ...args: unknown[]) {
      (this.listeners.get(event) as (...a: unknown[]) => void)({}, ...args);
    }
  }

  /** A poster over a fresh FakeAlert, the keys it opened and the lines it logged. */
  function poster() {
    FakeAlert.made = [];
    const opened: string[] = [];
    const log = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    onTestFinished(() => log.mockRestore());
    const post = alertPoster(FakeAlert, (key) => opened.push(key));
    return { post, opened, logged: () => log.mock.calls.map(([line]) => String(line)) };
  }

  const words = { title: "harbour: fix-keys asks", subtitle: "Permission, high", body: "List the files" };

  test("an_alert_shows_silent_with_its_words", () => {
    const { post } = poster();
    post("a/a", words);
    expect(FakeAlert.made.map((a) => [a.options, a.showing])).toEqual([[{ ...words, silent: true }, true]]);
  });

  test("an_entry_that_alerts_again_closes_its_earlier_alert_and_others_stay", () => {
    const { post } = poster();
    post("a/a", words);
    post("b/b", words);
    post("a/a", words);
    expect(FakeAlert.made.map((a) => a.showing)).toEqual([false, true, true]);
  });

  test("a_click_opens_its_own_entry", () => {
    const { post, opened } = poster();
    post("a/a", words);
    post("b/b", words);
    FakeAlert.made[0].emit("click");
    expect(opened).toEqual(["a/a"]);
  });

  test("a_failed_alert_is_logged_once_per_start", () => {
    const { post, logged } = poster();
    post("a/a", words);
    post("b/b", words);
    for (const alert of FakeAlert.made) alert.emit("failed", "not allowed");
    expect(logged().filter((line) => line.includes("an alert failed: not allowed"))).toHaveLength(1);
  });
});
