import { expect, it } from "vitest";
import { closeNote, endKeeping, startsStep, stopKeeping, type Note, type Opening, type Page, type Start } from "../web/src/starts.ts";

const T0 = 1_000_000;

/**
 * A page as the step sees it: the test changes the facts (`houses`, `page`, `now`) between steps, and `step` does what
 * the page does with the answer (closes the pane, puts the opened panel in place of the others) and gives it.
 */
function aPage() {
  let starts: Start[] = [];
  let keys = 0;
  const p = {
    now: T0,
    houses: { alpha: [] as string[], beta: [] as string[] },
    page: { open: [], typing: null } as Page,
    /** Every panel the page was told to open, in order. */
    opened: [] as Opening[],
    /** A press of Start (with `pane`, the What next pane it is in) or of New session; gives the start's key. */
    click(kind: Start["kind"] = "lead", pane?: string) {
      starts = [...starts, { key: ++keys, kind, project: "alpha", pane, openAtClick: p.page.open.map((o) => o.id), kept: [] }];
      return keys;
    },
    reply(key: number, reply: Start["reply"]) {
      starts = starts.map((s) => (s.key === key ? { ...s, reply } : s));
    },
    /** The 201 of start `key`, with short id `id`, now. */
    created: (key: number, id: string) => p.reply(key, { id, at: p.now }),
    /** Types `words` a key at a time, as the page does; gives the keys kept so far, or undefined when no start keeps them. */
    type(words = "") {
      starts = endKeeping(starts, p.page);
      starts = starts.map((s) => (s.kept ? { ...s, kept: [...s.kept, ...words] } : s));
      return starts.find((s) => s.kept)?.kept?.join("");
    },
    /** Esc. */
    esc: () => void (starts = stopKeeping(starts)),
    close: (key: number) => void (starts = closeNote(starts, key)),
    show: (...ids: string[]) => void (p.page = { open: ids.map((id) => ({ id })), typing: null }),
    /** The sessions with these short ids are listed in alpha; a lead's own id is its short id with "session-" before it. */
    list: (...ids: string[]) => void (p.houses.alpha = ids),
    ask: () => {
      const houses = Object.values(p.houses).map((ids) => ({ leads: ids.map((id) => ({ id: `session-${id}`, shortId: id })) }));
      return startsStep(starts, { houses }, p.page, p.now);
    },
    step() {
      const answer = p.ask();
      starts = answer.starts;
      p.page = { ...p.page, open: p.page.open.filter((o) => o.id !== answer.closes) };
      if (answer.opens) {
        p.opened.push(answer.opens);
        p.page = { open: [{ id: `panel of ${answer.opens.lead}`, character: answer.opens.lead }], typing: null };
      }
      return answer;
    },
    /** One step's notes, as their words. */
    words: () => p.step().notes.map((n: Note) => n.words),
  };
  return p;
}

const STARTING = "Starting a lead in alpha...";
const KEEPING = "Starting a lead in alpha... What you type goes to it.";
const READY = "The new lead in alpha is ready";
const MISSING = "The new lead in alpha didn't appear.";

it("a_lead_listed_after_its_201_opens_once_with_its_terminal", () => {
  const p = aPage();
  const key = p.click();
  expect(p.words()).toEqual([]);
  p.created(key, "aa");
  expect(p.words()).toEqual([KEEPING]);
  p.now += 2000;
  p.list("aa");
  expect(p.words()).toEqual([]);
  p.step();
  expect(p.opened).toEqual([{ lead: "session-aa", terminal: true, typed: [] }]);
});

it("a_listing_before_the_201_opens_at_the_201", () => {
  const p = aPage();
  const key = p.click();
  p.list("aa");
  expect(p.words()).toEqual([]);
  expect(p.opened).toEqual([]);
  p.created(key, "aa");
  expect(p.words()).toEqual([]);
  expect(p.opened).toEqual([{ lead: "session-aa", terminal: true, typed: [] }]);
});

it("a_run_opens_without_its_terminal", () => {
  const p = aPage();
  p.created(p.click("run"), "aa");
  expect(p.words()).toEqual(["Starting a run in alpha..."]);
  p.list("aa");
  p.step();
  expect(p.opened).toEqual([{ lead: "session-aa", terminal: false }]);
});

it("another_new_lead_is_never_taken_for_the_start_in_its_house_or_another", () => {
  const p = aPage();
  p.created(p.click(), "aa");
  p.houses = { alpha: ["other"], beta: ["else"] };
  expect(p.words()).toEqual([KEEPING]);
  expect(p.opened).toEqual([]);
  // Its own session counts wherever the town lists it.
  p.houses = { alpha: ["other"], beta: ["else", "aa"] };
  p.step();
  expect(p.opened).toEqual([{ lead: "session-aa", terminal: true, typed: [] }]);
});

it("a_start_opens_over_the_panel_that_was_open_at_the_click", () => {
  const p = aPage();
  p.show("panel 1");
  p.created(p.click(), "aa");
  p.list("aa");
  p.step();
  expect(p.opened).toHaveLength(1);
});

it("a_pane_opened_since_the_click_is_not_replaced_and_the_note_is_ready", () => {
  const p = aPage();
  p.show("panel 1");
  p.created(p.click(), "aa");
  p.step();
  p.show("another pane");
  p.list("aa");
  const { notes } = p.step();
  expect(notes).toEqual([{ key: 1, kind: "ready", words: READY, opens: { lead: "session-aa", terminal: true } }]);
  // Judged once: with the pane closed again the session still waits for its Open.
  p.show();
  expect(p.words()).toEqual([READY]);
  expect(p.opened).toEqual([]);
});

it.each([["the panel that was open at the click", { pane: "panel 1" }], ["the page itself", {}]])("typing_in_%s_keeps_the_keyboard", (_where, typing) => {
  const p = aPage();
  p.show("panel 1");
  p.created(p.click(), "aa");
  p.list("aa");
  p.page = { ...p.page, typing };
  expect(p.words()).toEqual([READY]);
  expect(p.opened).toEqual([]);
});

it("the_pane_that_started_it_and_the_focus_in_its_prompt_are_not_moving_on", () => {
  const p = aPage();
  p.show("next 1");
  const key = p.click("lead", "next 1");
  p.page = { ...p.page, typing: { pane: "next 1" } };
  p.list("aa");
  expect(p.words()).toEqual([]);
  p.created(key, "aa");
  expect(p.step()).toMatchObject({ closes: "next 1", opens: { lead: "session-aa", terminal: true }, notes: [] });
});

it("a_201_closes_its_own_pane_and_the_starting_note_waits_until_then", () => {
  const p = aPage();
  p.show("next 1");
  const key = p.click("lead", "next 1");
  expect(p.words()).toEqual([]);
  p.created(key, "aa");
  expect(p.step()).toMatchObject({ closes: "next 1", notes: [{ words: KEEPING }] });
  expect(p.page.open).toEqual([]);
});

it("a_201_after_its_pane_was_replaced_closes_nothing", () => {
  const p = aPage();
  p.show("next 1");
  const key = p.click("run", "next 1");
  // Esc, then N on the same house: the same folder, another pane.
  p.show("next 2");
  expect(p.words()).toEqual(["Starting a run in alpha..."]);
  p.created(key, "aa");
  expect(p.step().closes).toBeUndefined();
  p.list("aa");
  expect(p.step()).toMatchObject({ closes: undefined, notes: [{ words: "The new run in alpha is ready", opens: { terminal: false } }] });
  expect(p.page.open).toEqual([{ id: "next 2" }]);
});

it("a_failure_is_a_note_only_once_its_pane_is_gone", () => {
  const p = aPage();
  const reply = { reason: "no trust" };
  p.show("next 1");
  p.reply(p.click("lead", "next 1"), reply);
  expect(p.step()).toMatchObject({ starts: [], closes: undefined, notes: [] });
  const again = p.click("lead", "next 1");
  p.show("next 2");
  p.reply(again, reply);
  const note = { key: again, kind: "failed", words: "Couldn't start a lead in alpha: no trust" };
  expect(p.step().notes).toEqual([note]);
  p.now += 3_600_000;
  expect(p.step().notes).toEqual([note]);
  expect(p.page.open).toEqual([{ id: "next 2" }]);
});

it.each(["session", "run"])("the_failure_note_leaves_out_the_servers_own_couldnt_start_a_%s", (what) => {
  const p = aPage();
  const key = p.click("lead", "next 1");
  p.reply(key, { reason: `Couldn't start a ${what}: Not logged in: run /login` });
  expect(p.words()).toEqual(["Couldn't start a lead in alpha: Not logged in: run /login"]);
});

it("a_failed_start_without_a_pane_puts_no_note_up", () => {
  const p = aPage();
  p.reply(p.click(), { reason: "no trust" });
  expect(p.step()).toMatchObject({ starts: [], notes: [] });
});

it("a_session_not_listed_30_s_after_its_201_is_said_and_never_opens_later", () => {
  const p = aPage();
  const key = p.click();
  // A start may take minutes before its 201; only the time after it counts.
  p.now += 100_000;
  p.created(key, "aa");
  p.now += 29_999;
  expect(p.words()).toEqual([KEEPING]);
  p.now += 1;
  expect(p.words()).toEqual([MISSING]);
  p.list("aa");
  p.now += 3_600_000;
  expect(p.words()).toEqual([MISSING]);
  expect(p.opened).toEqual([]);
});

it("a_session_listed_by_the_first_step_after_30_s_is_never_called_missing", () => {
  // Catches a page that slept past the 30 s and says the session it lists "didn't appear".
  const p = aPage();
  p.created(p.click(), "aa");
  p.now += 60_000;
  p.list("aa");
  expect(p.words()).toEqual([]);
  expect(p.opened).toHaveLength(1);
});

/** A page on which start 1's session "aa" is listed with its ready note up. */
function readyPage() {
  const p = aPage();
  p.created(p.click(), "aa");
  p.show("settings");
  p.list("aa");
  expect(p.words()).toEqual([READY]);
  return p;
}

it("the_ready_note_goes_after_30_s", () => {
  const p = readyPage();
  p.now += 29_999;
  expect(p.words()).toEqual([READY]);
  p.now += 1;
  expect(p.words()).toEqual([]);
  expect(p.opened).toEqual([]);
});

it("the_ready_note_goes_for_good_when_its_panel_is_opened", () => {
  const p = readyPage();
  p.page = { open: [{ id: "panel 9", character: "session-other" }], typing: null };
  expect(p.words()).toEqual([READY]);
  p.page = { open: [{ id: "panel 10", character: "session-aa" }], typing: null };
  expect(p.words()).toEqual([]);
  p.show();
  expect(p.words()).toEqual([]);
});

it("the_ready_note_goes_for_good_when_the_session_leaves_the_list", () => {
  const p = readyPage();
  p.list();
  expect(p.words()).toEqual([]);
  p.list("aa");
  expect(p.words()).toEqual([]);
  expect(p.opened).toEqual([]);
});

it("a_session_whose_panel_was_opened_by_hand_before_its_201_gets_no_ready_note", () => {
  const p = aPage();
  const key = p.click();
  p.list("aa");
  p.page = { open: [{ id: "panel 1", character: "session-aa" }], typing: null };
  p.created(key, "aa");
  expect(p.step()).toMatchObject({ starts: [], opens: undefined, notes: [] });
});

it.each([["in the order of the clicks", "aa", "bb"], ["in the other order", "bb", "aa"]])("two_starts_listed_%s_open_the_latest_and_note_the_earlier", (_order, first, second) => {
  // Catches the earlier lead opening before a key is typed, and taking the sentence meant for the latest.
  const p = aPage();
  const [a, b] = [p.click(), p.click()];
  p.created(b, "bb");
  p.created(a, "aa");
  p.list(first);
  expect(p.words()).toEqual(first === "aa" ? [READY, KEEPING] : [STARTING]);
  if (first === "aa") expect(p.type("for b")).toBe("for b");
  p.list(first, second);
  expect(p.step().notes).toMatchObject([{ kind: "ready", opens: { lead: "session-aa" } }]);
  expect(p.opened).toEqual([{ lead: "session-bb", terminal: true, typed: first === "aa" ? [..."for b"] : [] }]);
});

it("an_earlier_lead_opens_by_itself_once_nothing_is_kept_for_the_latest", () => {
  const p = aPage();
  const [a, b] = [p.click(), p.click()];
  p.created(b, "bb");
  p.created(a, "aa");
  p.esc();
  p.list("aa");
  expect(p.words()).toEqual([STARTING]);
  expect(p.opened).toEqual([{ lead: "session-aa", terminal: true }]);
});

it("two_starts_listed_in_one_state_open_the_one_started_last", () => {
  const p = aPage();
  const [a, b] = [p.click(), p.click()];
  // The replies and the list come in the other order: only the clicks' order counts.
  p.created(b, "bb");
  p.now += 1000;
  p.created(a, "aa");
  p.list("bb", "aa");
  expect(p.step()).toMatchObject({ opens: { lead: "session-bb" }, notes: [{ key: a, kind: "ready", words: READY }] });
  p.step();
  expect(p.opened).toHaveLength(1);
});

it("a_start_that_fails_or_never_appears_changes_nothing_for_the_other", () => {
  const p = aPage();
  p.show("next 1");
  const failing = p.click("run", "next 1");
  p.show();
  const lost = p.click();
  p.created(lost, "lost");
  p.now += 20_000;
  const good = p.click();
  p.reply(failing, { reason: "no trust" });
  p.created(good, "aa");
  p.now += 10_000;
  expect(p.words()).toEqual(["Couldn't start a run in alpha: no trust", MISSING, KEEPING]);
  p.list("aa");
  expect(p.words()).toEqual(["Couldn't start a run in alpha: no trust", MISSING]);
  expect(p.opened).toEqual([{ lead: "session-aa", terminal: true, typed: [] }]);
});

it("the_same_facts_twice_give_the_same_answer", () => {
  const p = aPage();
  const [a, b] = [p.click(), p.click()];
  p.created(a, "aa");
  p.created(b, "bb");
  p.list("aa", "bb");
  const first = p.ask();
  expect(first.opens).toBeDefined();
  expect(p.ask()).toEqual(first);
  p.step();
  const after = p.step();
  expect(after).toMatchObject({ opens: undefined, notes: [{ key: a }] });
  expect(p.step()).toEqual(after);
});

it("a_closed_note_stays_closed_and_a_closed_starting_note_keeps_its_start", () => {
  const p = aPage();
  const key = p.click();
  p.created(key, "aa");
  expect(p.words()).toEqual([KEEPING]);
  p.close(key);
  expect(p.words()).toEqual([]);
  p.show("settings");
  p.list("aa");
  expect(p.words()).toEqual([READY]);
  p.close(key);
  expect(p.words()).toEqual([]);
  p.show();
  p.step();
  expect(p.opened).toEqual([]);
});

/** A page with a lead started from its What next pane, "one " typed for it, its 201 come and the pane closed; gives the start's key too. */
function keepingPage() {
  const p = aPage();
  p.show("next 1");
  const key = p.click("lead", "next 1");
  expect(p.type("one ")).toBe("one ");
  p.created(key, "aa");
  p.step();
  expect(p.type()).toBe("one ");
  return { p, key };
}

it("what_i_type_from_a_leads_start_until_its_panel_opens_goes_to_its_terminal_once", () => {
  const { p } = keepingPage();
  p.type("two");
  expect(p.words()).toEqual([KEEPING]);
  p.list("aa");
  p.step();
  p.step();
  expect(p.opened).toEqual([{ lead: "session-aa", terminal: true, typed: [..."one two"] }]);
  expect(p.type("x")).toBeUndefined();
});

it("nothing_is_kept_for_a_run", () => {
  const p = aPage();
  const key = p.click("run");
  expect(p.type("x")).toBeUndefined();
  p.created(key, "aa");
  expect(p.words()).toEqual(["Starting a run in alpha..."]);
  p.list("aa");
  expect(p.step().opens?.typed).toBeUndefined();
});

it.each(["still open", "closed"])("a_failure_with_its_pane_%s_throws_away_what_was_kept", (pane) => {
  const p = aPage();
  p.show("next 1");
  const key = p.click("lead", "next 1");
  p.type("one");
  if (pane === "closed") p.show();
  expect(p.type()).toBe("one");
  p.reply(key, { reason: "no trust" });
  expect(p.type()).toBeUndefined();
  p.step();
  expect(p.type()).toBeUndefined();
});

it("a_ready_note_throws_away_what_was_kept_and_its_open_types_nothing", () => {
  const { p } = keepingPage();
  p.show("settings");
  p.list("aa");
  expect(p.step().notes).toEqual([{ key: 1, kind: "ready", words: READY, opens: { lead: "session-aa", terminal: true } }]);
  p.show();
  expect(p.type()).toBeUndefined();
});

it("a_lead_that_didnt_appear_throws_away_what_was_kept", () => {
  const { p } = keepingPage();
  p.now += 30_000;
  expect(p.words()).toEqual([MISSING]);
  expect(p.type()).toBeUndefined();
});

it.each([["a pane", { open: [{ id: "settings" }], typing: null }], ["a text box", { open: [], typing: {} }]])("moving_on_to_%s_throws_it_away_for_good_though_the_lead_still_opens_by_itself", (_what, page) => {
  // Catches the first half of a sentence thrown away and its second half sent.
  const { p } = keepingPage();
  p.page = page;
  expect(p.type()).toBeUndefined();
  p.show();
  expect(p.type("two")).toBeUndefined();
  expect(p.words()).toEqual([STARTING]);
  p.list("aa");
  expect(p.step().opens).toEqual({ lead: "session-aa", terminal: true });
});

it("typing_in_the_prompt_it_was_started_from_is_the_prompts_and_ends_the_keeping", () => {
  const p = aPage();
  p.show("next 1");
  p.click("lead", "next 1");
  p.type("one");
  p.page = { ...p.page, typing: { pane: "next 1" } };
  expect(p.type()).toBeUndefined();
});

it("esc_throws_it_away_and_the_lead_still_opens_by_itself", () => {
  const { p } = keepingPage();
  p.esc();
  expect(p.type("two")).toBeUndefined();
  expect(p.words()).toEqual([STARTING]);
  p.list("aa");
  expect(p.step().opens).toEqual({ lead: "session-aa", terminal: true });
});

it("closing_the_starting_note_ends_nothing", () => {
  const { p, key } = keepingPage();
  p.close(key);
  expect(p.type("two")).toBe("one two");
});

it("another_start_throws_away_what_was_kept_for_the_first", () => {
  const { p } = keepingPage();
  p.click("lead");
  expect(p.type("two")).toBe("two");
  p.list("aa");
  p.step();
  expect(p.opened).toEqual([]);
});

it("an_earlier_lead_doesnt_open_under_what_i_type_for_the_latest", () => {
  // Catches the rest of a sentence landing in the other session.
  const p = aPage();
  const [a, b] = [p.click("lead"), p.click("lead")];
  p.created(a, "aa");
  p.created(b, "bb");
  p.type("one ");
  p.list("aa");
  expect(p.words()).toEqual([READY, KEEPING]);
  expect(p.type("two")).toBe("one two");
  p.list("aa", "bb");
  p.step();
  expect(p.opened).toEqual([{ lead: "session-bb", terminal: true, typed: [..."one two"] }]);
});
