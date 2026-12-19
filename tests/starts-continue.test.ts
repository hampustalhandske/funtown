import { expect, it } from "vitest";
import { endKeeping, startsStep, type Note, type Opening, type Page, type Start } from "../web/src/starts.ts";

const T0 = 1_000_000;
/** The ended session's full id; a continue's 201 gives its first 8 characters, which the listed lead has as its short id. */
const SESSION = "5e55a0b1-1111-4222-8333-944445555666";
const SHORT = SESSION.slice(0, 8);
/** The ended panel's pane, which names the session as its character, as does the lead's panel that replaces it. */
const ENDED_PANE = { id: "ended panel", character: SESSION };

/**
 * A page as the step sees it, for Continue here: the ended panel open, the test changes the facts (`leads`, `page`, `now`)
 * between steps, and `step` does what the page does with the answer and gives it.
 */
function aPage() {
  let starts: Start[] = [];
  let keys = 0;
  const p = {
    now: T0,
    /** The listed leads, as `[id, shortId]`. */
    leads: [] as [string, string | null][],
    page: { open: [ENDED_PANE], typing: null } as Page,
    opened: [] as Opening[],
    /** Continue here pressed in the panel of `session` called `name`, `byKey` when the keyboard made it; gives the start's key. */
    press(byKey = false, session = SESSION, name = "fix login", pane = ENDED_PANE.id) {
      starts = [...starts, { key: ++keys, kind: "continue", name, session, byKey, project: "alpha", pane, openAtClick: p.page.open.map((o) => o.id), kept: [] }];
      return keys;
    },
    reply(key: number, reply: Start["reply"]) {
      starts = starts.map((s) => (s.key === key ? { ...s, reply } : s));
    },
    created: (key: number, id = SHORT) => p.reply(key, { id, at: p.now }),
    failed: (key: number, reason: string) => p.reply(key, { reason }),
    type(words = "") {
      starts = endKeeping(starts, p.page);
      starts = starts.map((s) => (s.kept ? { ...s, kept: [...s.kept, ...words] } : s));
      return starts.find((s) => s.kept)?.kept?.join("");
    },
    /** The continued session listed as a background lead under its own id. */
    listed: () => void (p.leads = [[SESSION, SHORT]]),
    step() {
      const answer = startsStep(starts, { houses: [{ leads: p.leads.map(([id, shortId]) => ({ id, shortId })) }] }, p.page, p.now);
      starts = answer.starts;
      p.page = { ...p.page, open: p.page.open.filter((o) => o.id !== answer.closes) };
      if (answer.opens) {
        p.opened.push(answer.opens);
        p.page = { open: [{ id: `panel of ${answer.opens.lead}`, character: answer.opens.lead }], typing: null };
      }
      return answer;
    },
    words: () => p.step().notes.map((n: Note) => n.words),
  };
  return p;
}

const STARTING = "Continuing fix login in alpha...";
const READY = "fix login in alpha is ready";
const MISSING = "fix login in alpha didn't appear.";

it("a_continue_listed_after_its_201_opens_the_lead_by_its_full_id_with_its_terminal_and_never_closes_the_ended_panel_first", () => {
  const p = aPage();
  const key = p.press();
  expect(p.words()).toEqual([]);
  p.created(key);
  // The panel stays up through the 201 and says it starts itself; no note while it is open.
  const answer = p.step();
  expect(answer.closes).toBeUndefined();
  expect(answer.notes).toEqual([]);
  expect(p.page.open).toEqual([ENDED_PANE]);
  p.listed();
  p.step();
  expect(p.opened).toEqual([{ lead: SESSION, terminal: true }]);
});

it("a_listing_before_the_201_opens_at_the_201_not_at_the_listing", () => {
  const p = aPage();
  const key = p.press();
  p.listed();
  // The State lists the lead: the page shows its panel in place of the ended one, under the same character.
  p.page = { open: [{ id: "lead panel", character: SESSION }], typing: null };
  expect(p.words()).toEqual([]);
  expect(p.opened).toEqual([]);
  p.created(key);
  expect(p.words()).toEqual([]);
  expect(p.opened).toEqual([{ lead: SESSION, terminal: true }]);
});

it("the_leads_panel_that_replaces_the_ended_one_is_not_moving_on", () => {
  const p = aPage();
  p.created(p.press());
  p.listed();
  p.page = { open: [{ id: "lead panel", character: SESSION }], typing: null };
  p.step();
  expect(p.opened).toEqual([{ lead: SESSION, terminal: true }]);
});

it("a_terminal_session_resumed_by_hand_under_the_same_id_is_not_the_continue", () => {
  const p = aPage();
  p.created(p.press());
  // Listed with no short id: the terminal kind, never the 201's session.
  p.leads = [[SESSION, null]];
  expect(p.words()).toEqual([]);
  expect(p.opened).toEqual([]);
});

it("another_lead_with_another_short_id_is_never_taken_for_the_continue", () => {
  const p = aPage();
  p.created(p.press());
  p.leads = [["other-session", "other-se"]];
  p.step();
  expect(p.opened).toEqual([]);
});

it("moved_on_by_another_pane_a_slow_continue_leaves_a_ready_note_with_open", () => {
  const p = aPage();
  const key = p.press();
  // A PR's pane takes the ended panel's place.
  p.page = { open: [{ id: "pr pane" }], typing: null };
  p.created(key);
  p.listed();
  const answer = p.step();
  expect(p.opened).toEqual([]);
  expect(answer.notes).toEqual([{ key, kind: "ready", words: READY, opens: { lead: SESSION, terminal: true } }]);
});

it("moved_on_by_typing_elsewhere_a_slow_continue_leaves_a_ready_note", () => {
  const p = aPage();
  const key = p.press();
  p.page = { open: [{ id: "what next" }], typing: { pane: "what next" } };
  p.created(key);
  p.listed();
  expect(p.words()).toEqual([READY]);
  expect(p.opened).toEqual([]);
});

it("typing_its_message_again_in_its_own_panel_is_not_moving_on", () => {
  const p = aPage();
  const key = p.press();
  p.page = { open: [ENDED_PANE], typing: { pane: ENDED_PANE.id } };
  p.created(key);
  p.listed();
  p.page = { open: [{ id: "lead panel", character: SESSION }], typing: null };
  p.step();
  expect(p.opened).toEqual([{ lead: SESSION, terminal: true }]);
});

it("with_its_panel_closed_after_the_201_the_note_says_it_continues_and_the_lead_still_opens", () => {
  const p = aPage();
  const key = p.press();
  p.created(key);
  p.page = { open: [], typing: null };
  expect(p.words()).toEqual([STARTING]);
  p.listed();
  p.step();
  expect(p.opened).toEqual([{ lead: SESSION, terminal: true }]);
});

it("a_continue_never_listed_says_it_didnt_appear_30_s_after_its_201", () => {
  const p = aPage();
  p.created(p.press());
  p.now += 29_999;
  expect(p.words()).toEqual([]);
  p.now += 1;
  expect(p.words()).toEqual([MISSING]);
});

it("a_failure_with_the_panel_open_is_the_panels_to_show_and_no_note", () => {
  const p = aPage();
  p.failed(p.press(), "The terminal is still open; exit it first. The copy is stopped.");
  expect(p.words()).toEqual([]);
  expect(p.opened).toEqual([]);
});

it("a_failure_after_the_panel_closed_is_a_note_with_the_servers_words", () => {
  const p = aPage();
  const key = p.press();
  p.page = { open: [], typing: null };
  expect(p.words()).toEqual([STARTING]);
  p.failed(key, "Couldn't continue the session: claude: not found");
  expect(p.words()).toEqual(["Couldn't continue fix login in alpha: claude: not found"]);
  p.failed(key, "The terminal is still open; exit it first. The copy is stopped.");
  expect(p.words()).toEqual(["Couldn't continue fix login in alpha: The terminal is still open; exit it first. The copy is stopped."]);
});

it("keys_typed_after_a_keyboard_continue_go_to_the_lead_when_it_opens", () => {
  const p = aPage();
  const key = p.press(true);
  expect(p.type("go on")).toBe("go on");
  expect(p.step().notes).toEqual([]);
  p.created(key);
  p.page = { open: [], typing: null };
  expect(p.words()).toEqual([`${STARTING} What you type goes to it.`]);
  p.listed();
  p.step();
  expect(p.opened).toEqual([{ lead: SESSION, terminal: true, typed: [..."go on"] }]);
});

it("a_failed_keyboard_continue_keeps_no_keys", () => {
  const p = aPage();
  const key = p.press(true);
  p.type("go");
  p.failed(key, "It is already continuing here.");
  expect(p.type("x")).toBeUndefined();
});

it("the_same_facts_twice_open_once", () => {
  const p = aPage();
  p.created(p.press());
  p.listed();
  p.step();
  p.step();
  p.step();
  expect(p.opened).toHaveLength(1);
});

it("a_second_continue_of_another_session_opens_only_its_own_lead_and_the_first_is_ready", () => {
  const p = aPage();
  const first = p.press();
  const other = "0ther5e5-2222-4333-8444-955556666777";
  p.page = { open: [{ id: "other ended panel", character: other }], typing: null };
  const second = p.press(false, other, "tidy css", "other ended panel");
  p.created(first);
  p.created(second, other.slice(0, 8));
  p.leads = [[SESSION, SHORT], [other, other.slice(0, 8)]];
  const answer = p.step();
  expect(p.opened).toEqual([{ lead: other, terminal: true }]);
  // Only the one pressed last opens; the first says it is ready, with Open.
  expect(answer.notes).toEqual([{ key: first, kind: "ready", words: READY, opens: { lead: SESSION, terminal: true } }]);
});
