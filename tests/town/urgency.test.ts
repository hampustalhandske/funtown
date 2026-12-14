import { describe, expect, test } from "vitest";
import type { Character, House, Lead, Parcel, Town } from "../../server/types.ts";
import { char, dist, house, lead, parcel, town } from "./fixtures.ts";
import { characterEntries, urgencyList } from "../../web/src/urgency.ts";
import { layout } from "../../web/src/town/layout.ts";
import { doorOf } from "../../web/src/town/houses.ts";

const needs = (need: string, since: number, over: Partial<Character> = {}): Partial<Character> => ({ stage: "needs_you", needs: need, since, ...over });

const NOW = 1_000_000;
const ids = (t: Town) => urgencyList(t, NOW).map((w) => (w.kind === "pr" ? w.key : w.id));
const withParcels = (h: House, parcels: Parcel[], over: Partial<House> = {}): House => ({ ...h, parcels, parcelsAt: NOW - 1000, ...over });

/** Every tier at once; each id says its tier, `since` is the order inside it. */
const mixed = () =>
  town([
    house("alpha", [
      lead("rest-old", needs("turn ended", 1)),
      lead("ask-new", needs("permission", 50)),
      lead("stuck-mid", needs("stuck", 20, { reason: "loop: Bash: npm test" }), [char("plan-sub", needs("plan", 40, { role: "Plan" }))]),
    ]),
    house("beta", [
      lead("limit-new", needs("stuck", 60, { reason: "rate limit" })),
      lead("question-old", needs("question", 30)),
      lead("waiting-mid", needs("waiting", 45)),
      lead("limit-old", needs("stuck", 5, { reason: "rate limit" })),
      lead("ask-oldest", needs("permission", 10)),
    ]),
  ]);

describe("urgencyList", () => {
  test("tiers_are_strict_asks_then_stuck_then_rate_limits_then_resting_each_oldest_first_and_cards_lead_the_asks", async () => {
    // Tier 1: cards by since (10, 30, 40, 50), then the other ask (45). Tier 2: stuck (20). Tier 4: rate limits (5, 60), then resting (1).
    expect(ids(mixed())).toEqual([
      "ask-oldest", "question-old", "plan-sub", "ask-new", "waiting-mid", "stuck-mid", "limit-old", "limit-new", "rest-old",
    ]);
  });

  test("each_entry_says_its_tier_so_loud_one_and_two_tell_from_quiet_four", async () => {
    const tier = Object.fromEntries(urgencyList(mixed(), NOW).map((w) => [w.kind === "pr" ? w.key : w.id, w.tier]));
    expect(tier).toEqual({
      "ask-oldest": 1, "question-old": 1, "plan-sub": 1, "ask-new": 1, "waiting-mid": 1,
      "stuck-mid": 2, "limit-old": 4, "limit-new": 4, "rest-old": 4,
    });
  });

  test("equal_times_keep_the_order_of_the_town_and_a_missing_time_goes_last_in_its_tier", async () => {
    const t = town([
      house("alpha", [lead("x", needs("waiting", 7)), lead("y", { stage: "needs_you", needs: "waiting" }), lead("z", needs("waiting", 7))]),
    ]);
    expect(ids(t)).toEqual(["x", "z", "y"]);
  });

  test("an_empty_town_a_missing_town_and_working_characters_give_nothing", async () => {
    expect(urgencyList(null, NOW)).toEqual([]);
    expect(urgencyList(town([house("alpha", [lead("w", {}, [char("h")])])]), NOW)).toEqual([]);
  });

  test("the_entry_carries_its_house_lead_and_words", async () => {
    const [w] = urgencyList(town([house("alpha", [lead("a", needs("stuck", 3, { reason: "rate limit" }))])]), NOW);
    expect(w).toEqual({ kind: "character", key: "a/a", lead: "a", id: "a", project: "alpha", cwd: "/work/alpha", name: "a", need: "stuck: rate limit", since: 3, tier: 4 });
  });

  test("the_desk_queue_places_characters_in_the_urgency_order_not_oldest_first", async () => {
    const t = town([house("alpha", [lead("old-ask", needs("question", 1)), lead("new-ask", needs("permission", 50))])]);
    const [first, second] = characterEntries(urgencyList(t, NOW));
    expect([first.id, second.id]).toEqual(["old-ask", "new-ask"]);
    const spot = (all: ReturnType<typeof layout>, id: string) => all.find((p) => p.kind === "lead" && p.id === id)!.at;
    const placed = layout(t, urgencyList(t, NOW), NOW, false);
    const swapped = layout(t, [second, first], NOW, false);
    expect(spot(placed, "old-ask")).toEqual(spot(swapped, "new-ask"));
    expect(spot(placed, "new-ask")).toEqual(spot(swapped, "old-ask"));
    expect(spot(placed, "old-ask")).not.toEqual(spot(placed, "new-ask"));
  });

  test("a_resting_lead_is_not_in_the_castle_queue_and_a_rate_limited_one_is_where_it_was", async () => {
    const t = town([
      house("alpha", [lead("rest", needs("turn ended", 1)), lead("ask", needs("permission", 2)), lead("limit", needs("stuck", 3, { reason: "rate limit" }))]),
    ]);
    const all = layout(t, urgencyList(t, NOW), NOW, false);
    const pose = Object.fromEntries(all.flatMap((p) => (p.kind === "lead" ? [[p.id, p.pose]] : [])));
    expect(pose).toEqual({ rest: "rest", ask: "wait", limit: "stuck" });
  });

  test("a_resting_lead_stands_in_front_of_its_own_door_clear_of_the_parcels_and_its_house_folk_whichever_way_the_house_faces", async () => {
    // Catches a resting lead placed off to one side, where it reads as any other lead at the house. Six houses face six ways.
    const t = town(["alpha", "beta", "gamma", "delta", "epsilon", "zeta"].map((name, i) =>
      house(name, [lead(`rest${i}`, needs("turn ended", 1), [char(`hat${i}`)]), lead(`worker${i}`)], { parcels: [parcel(i + 1, { checks: "running" })] })));
    const all = layout(t, urgencyList(t, NOW), NOW, false);
    for (const building of all.filter((p) => p.kind === "building")) {
      const door = doorOf(building);
      const rest = all.find((p) => p.kind === "lead" && p.cwd === building.cwd && p.id.startsWith("rest"))!.at;
      expect(Math.hypot(rest.x - door.x, rest.z - door.z), `${building.cwd} by its door`).toBeLessThan(0.6);
      // In front of the door: further out along the way the house faces than the door is.
      const out = (p: { x: number; z: number }) => (p.x - building.at.x) * Math.sin(building.facing) + (p.z - building.at.z) * Math.cos(building.facing);
      expect(out(rest), `${building.cwd} in front of its door`).toBeGreaterThan(out(door));
      // Those inside are at the door and not drawn, so only the parcels and the folk outside are kept clear of it.
      for (const p of all.filter((p) => "cwd" in p && p.cwd === building.cwd && (p.kind === "parcel" || ((p.kind === "hat" || p.kind === "lead") && p.pose !== "inside" && p.at !== rest)))) {
        expect(Math.hypot(p.at.x - rest.x, p.at.z - rest.z), p.kind).toBeGreaterThanOrEqual(0.55);
      }
    }
  });

  /** `mixed` plus gamma (a resting lead, a red PR 8 since 100, a red PR 7 since 900, a green PR 9) and delta (a resting lead, a PR with no checks). */
  const withPrs = () => {
    const t = mixed();
    t.houses.push(
      withParcels(house("gamma", [lead("rest-g", needs("turn ended", 2))]), [parcel(9), parcel(8, { checks: "red", redAt: 100 }), parcel(7, { checks: "red", redAt: 900 })]),
      withParcels(house("delta", [lead("rest-d", needs("turn ended", 3))]), [parcel(4, { checks: "none" })]),
    );
    return t;
  };

  test("a_burning_house_comes_after_asks_and_stuck_and_before_the_quiet_where_a_waiting_pr_sits_between_a_rate_limit_and_a_resting_lead", async () => {
    // Catches tier 3 sorted among the asks or the quiet, and a waiting PR ahead of a rate limit or behind a resting lead.
    expect(ids(withPrs())).toEqual([
      "ask-oldest", "question-old", "plan-sub", "ask-new", "waiting-mid", // tier 1
      "stuck-mid", // tier 2
      "/work/gamma#8", // tier 3: one entry for gamma, its oldest red PR
      "limit-old", "limit-new", "/work/gamma#9", "/work/delta#4", "rest-old", "rest-g", "rest-d", // tier 4
    ]);
  });

  describe("a_terminal_only_session", () => {
    const marked = (id: string, over: Partial<Lead> = {}, subagents: Character[] = []) => lead(id, { terminalOnly: true, ...over }, subagents);
    /** Every need of a marked session, a subagent's ask too, with a rate limit and a resting lead beside it, a waiting PR and a loud ask. */
    const quiet = () =>
      town([
        withParcels(house("alpha", [lead("loud", needs("permission", 30)), lead("rest", needs("turn ended", 1)), lead("limit", needs("stuck", 9, { reason: "rate limit" }))]), [parcel(5, { checks: "none" })]),
        house("beta", [
          marked("m-perm", needs("permission", 40)),
          marked("m-quest", needs("question", 20)),
          marked("m-plan", needs("plan", 10)),
          marked("m-input", needs("input needed", 25)),
          marked("m-sub", {}, [char("sub-ask", needs("question", 15, { role: "Explore" }))]),
          marked("m-rest", needs("turn ended", 2)),
          marked("m-work", {}),
          marked("m-stuck", needs("stuck", 12, { reason: "loop: Bash: npm test" })),
          marked("m-limit", needs("stuck", 8, { reason: "rate limit" })),
        ]),
      ]);

    test("has_every_ask_in_tier_4_after_the_waiting_prs_and_before_resting_leads_oldest_first_and_stuck_stays_tier_2", async () => {
      // Catches a marked ask loud (tier 1), ahead of a waiting PR, behind a resting lead, or a marked stuck one made quiet.
      const list = urgencyList(quiet(), NOW);
      expect(list.map((w) => [w.kind === "pr" ? w.key : w.id, w.tier])).toEqual([
        ["loud", 1], ["m-stuck", 2],
        ["m-limit", 4], ["limit", 4], // a rate limit is as any (8, 9)
        ["/work/alpha#5", 4], // the PR that waits for the user
        ["m-plan", 4], ["sub-ask", 4], ["m-quest", 4], ["m-input", 4], ["m-perm", 4], // marked asks, oldest first (10, 15, 20, 25, 40)
        ["rest", 4], ["m-rest", 4], // resting leads, as before
      ]);
      // What waits in its own terminal says so; a marked stuck one waits for the user.
      expect(list.filter((w) => w.kind === "character" && w.terminalOnly).map((w) => (w.kind === "character" ? w.id : ""))).toEqual(["m-plan", "sub-ask", "m-quest", "m-input", "m-perm", "m-rest"]);
    });

    test("is_in_the_castle_queue_never_so_the_line_and_the_flag_read_nothing_of_it", async () => {
      const t = quiet();
      const all = layout(t, urgencyList(t, NOW), NOW, false);
      const folk = Object.fromEntries(all.filter((p) => p.kind === "lead" || p.kind === "hat").map((p) => [p.id, p.pose]));
      expect(folk).toMatchObject({ loud: "wait", "m-perm": "rest", "m-quest": "rest", "m-plan": "rest", "m-input": "rest", "m-rest": "rest", "m-work": "inside", "m-stuck": "stuck", "m-limit": "stuck", "sub-ask": "rest" });
      const flying = Object.fromEntries(all.filter((p) => p.kind === "building").map((p) => [p.cwd, p.flag]));
      expect(flying).toEqual({ "/work/alpha": true, "/work/beta": false });
      expect(all.filter((p) => "line" in p && p.line).map((p) => (p as { id: string }).id)).toEqual(["loud"]);
    });

    test("stands_where_a_resting_lead_would_and_a_stuck_one_sits_on_the_step_with_its_sign", async () => {
      // The same place as a lead whose turn ended in the same slot, so the doorway's own rules (by the door, clear of the rest) hold for it.
      const spots = (t: Town) => layout(t, urgencyList(t, NOW), NOW, false).filter((p) => p.kind === "lead").map((p) => [p.id, p.at] as const);
      const ended = town([house("alpha", [lead("ask", needs("turn ended", 5)), lead("rest", needs("turn ended", 6))])]);
      const asking = town([house("alpha", [marked("ask", needs("permission", 5)), marked("rest", needs("turn ended", 6))])]);
      expect(spots(asking)).toEqual(spots(ended));
      const t = town([house("alpha", [marked("ask", needs("permission", 5)), marked("stuck", needs("stuck", 7, { reason: "loop" }))])]);
      const all = layout(t, urgencyList(t, NOW), NOW, false);
      const by = (id: string) => all.find((p) => p.kind === "lead" && p.id === id)!;
      expect(by("stuck")).toMatchObject({ pose: "stuck", sign: "rocks" });
      expect(by("ask")).toMatchObject({ pose: "rest", sign: null });
      expect(dist(by("ask").at, doorOf(all.find((p) => p.kind === "building")!))).toBeLessThan(0.7);
    });

    test("marking_a_session_that_stands_in_the_line_sends_it_to_the_door_and_the_unmarked_one_stays", async () => {
      const unmarked = town([house("alpha", [lead("a", needs("permission", 5)), lead("b", needs("permission", 6))])]);
      const mixedUp = town([house("alpha", [marked("a", needs("permission", 5)), lead("b", needs("permission", 6))])]);
      const pose = (t: Town) => Object.fromEntries(layout(t, urgencyList(t, NOW), NOW, false).filter((p) => p.kind === "lead").map((p) => [p.id, p.pose]));
      expect(pose(unmarked)).toEqual({ a: "wait", b: "wait" });
      expect(pose(mixedUp)).toEqual({ a: "rest", b: "wait" });
    });

    test("is_a_character_entry_as_before_so_morning_and_space_still_reach_it", async () => {
      const t = quiet();
      expect(characterEntries(urgencyList(t, NOW)).map((w) => w.id)).toContain("m-perm");
      expect(characterEntries(urgencyList(t, NOW)).map((w) => w.id)).toContain("sub-ask");
    });
  });

  test("burning_houses_go_oldest_failure_first_an_unknown_time_last_and_a_handled_fire_is_not_listed", async () => {
    // Catches two entries for one house, the newest fire first, and a fire someone is already fixing asking for you.
    const red = (n: number, redAt?: number) => parcel(n, { checks: "red", redAt });
    const t = town([
      withParcels(house("h1", []), [red(1)]),
      withParcels(house("h2", []), [red(7), red(5, 500), red(6, 50)]),
      withParcels(house("h3", [lead("fixer", { kind: "background" })]), [red(3, 20)]),
      withParcels(house("h4", []), [red(4, 300)]),
    ]);
    expect(ids(t)).toEqual(["/work/h2#6", "/work/h4#4", "/work/h1#1"]);
  });

  test("waiting_prs_put_a_ready_review_first_then_keep_house_order_and_pr_order_and_none_waits_where_a_lead_works_or_checks_run", async () => {
    const ready = { state: "ready", letter: "l1" } as const;
    const t = town([
      withParcels(house("a", []), [parcel(1), parcel(2, { review: ready })]),
      withParcels(house("b", []), [parcel(3, { checks: "none", review: ready })]),
      withParcels(house("c", [lead("worker")]), [parcel(4)]),
      withParcels(house("d", []), [parcel(5, { checks: "running" })]),
    ]);
    expect(ids(t)).toEqual(["/work/a#2", "/work/b#3", "/work/a#1"]);
  });

  test("a_pr_entry_has_its_own_key_project_words_and_tier_and_a_waiting_one_has_no_time", async () => {
    const t = town([
      withParcels(house("alpha", []), [parcel(12, { title: "Fix it", checks: "red", redAt: 900 })]),
      withParcels(house("beta", []), [parcel(13, { title: "Ship it" })]),
    ]);
    expect(urgencyList(t, NOW)).toEqual([
      { kind: "pr", key: "/work/alpha#12", project: "alpha", cwd: "/work/alpha", number: 12, title: "Fix it", need: "burning: checks failed", since: 900, tier: 3 },
      { kind: "pr", key: "/work/beta#13", project: "beta", cwd: "/work/beta", number: 13, title: "Ship it", need: "waits for you", since: Infinity, tier: 4 },
    ]);
  });

  test("a_fire_in_a_house_under_fog_is_quiet_first_in_tier_4_before_a_rate_limit_and_says_it_failed_when_last_read", async () => {
    // Catches a fire on a stale list shouting in tier 3, sorted behind a rate limit, or worded as a live failure.
    const fog = { parcelsAt: NOW - 4 * 60_000 };
    const t = withPrs();
    t.houses.push(
      withParcels(house("foggy", []), [parcel(1, { checks: "red", redAt: 900 }), parcel(2, { checks: "red", redAt: 100 })], fog),
      withParcels(house("never", []), [parcel(3, { checks: "red" })], { parcelsAt: undefined }),
    );
    expect(ids(t)).toEqual([
      "ask-oldest", "question-old", "plan-sub", "ask-new", "waiting-mid", // tier 1
      "stuck-mid", // tier 2
      "/work/gamma#8", // tier 3: only the house whose list is fresh
      "/work/foggy#2", "/work/never#3", // tier 4: a fire under fog first, the oldest failure first, an unknown last
      "limit-old", "limit-new", "/work/gamma#9", "/work/delta#4", "rest-old", "rest-g", "rest-d",
    ]);
    const entry = urgencyList(t, NOW).find((e) => e.kind === "pr" && e.key === "/work/foggy#2");
    expect(entry).toMatchObject({ tier: 4, need: "failed when last read", since: 100 });
  });

  test("a_house_under_fog_has_no_waiting_prs_and_the_page_judges_the_age_by_its_own_clock", async () => {
    const stale = { parcelsAt: NOW - 4 * 60_000 };
    const t = town([withParcels(house("a", []), [parcel(1)], stale)]);
    expect(ids(t)).toEqual([]);
    expect(ids(town([withParcels(house("a", []), [parcel(1)])]))).toEqual(["/work/a#1"]);
    // The page judges by its own clock: the same state is clear just inside the limit and foggy just outside.
    const h = town([withParcels(house("a", []), [parcel(1)], { parcelsAt: NOW - 3 * 60_000 })]);
    expect(urgencyList(h, NOW).map((e) => e.key)).toEqual(["/work/a#1"]);
    expect(urgencyList(h, NOW + 1)).toEqual([]);
  });

  test("the_castle_queue_and_morning_read_only_the_characters_so_a_pr_entry_changes_no_place", async () => {
    // Catches a PR entry shifting the queue or leaking into a character-only reader.
    const t = withPrs();
    const characters = characterEntries(urgencyList(t, NOW));
    expect(characters.map((w) => w.id)).toEqual([
      "ask-oldest", "question-old", "plan-sub", "ask-new", "waiting-mid", "stuck-mid", "limit-old", "limit-new", "rest-old", "rest-g", "rest-d",
    ]);
    expect(layout(t, urgencyList(t, NOW), NOW, false)).toEqual(layout(t, characters, NOW, false));
  });
});
