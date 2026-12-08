import { describe, expect, test } from "vitest";
import { STATIONS, WAITING_ON, type Lead } from "../../server/types.ts";
import { MIN_STAY_MS, STOOLS, leadSpot, placeOf, standingRoom } from "../../web/src/town/interior.ts";
import { BOARD_EDGE } from "../../web/src/town/lead-draw.ts";
import { leadPlaceAt, leadsAfter, nextLeadChange, wantedPlace, type LeadSeats } from "../../web/src/town/lead-places.ts";
import { furnitureOf, SEAT } from "../../web/src/town/room.ts";
import type { Spot } from "../../web/src/town/layout.ts";
import { boardFaceUnder, coveredBy, depthOf, figureBox, inside } from "./screen.ts";
import { house, lead } from "./fixtures.ts";

const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const waiting = { activity: `${WAITING_ON}2 agents` };
const planning = { plan: true } as const;
/** A lead asking you, stuck, resting (its turn ended) and done. */
const ASKING = { stage: "needs_you", needs: "question", since: 5 } as const;
const STUCK = { stage: "needs_you", needs: "stuck", reason: "rate limit", since: 5 } as const;
const RESTING = { stage: "needs_you", needs: "turn ended", since: 5 } as const;
const alpha = (...leads: Lead[]) => house("alpha", leads);
/** The place of lead `id` in `seats`. */
const placeOf_ = (seats: LeadSeats, id: string) => seats.get(id)?.place;

describe("wantedPlace", () => {
  test("plan_mode_wins_over_waiting_on_agents_and_that_wins_over_the_desk", () => {
    expect(wantedPlace(lead("a1", { ...planning, ...waiting }))).toBe("table");
    expect(wantedPlace(lead("a1", waiting))).toBe("watch");
    expect(wantedPlace(lead("a1"))).toBe("desk");
  });

  test("a_lead_watches_only_while_it_works_and_only_for_the_shared_waiting_on_words", () => {
    // Catches a watch on any activity, or on a lead that asks while its helpers are out (it keeps its place).
    expect(wantedPlace(lead("a1", { activity: "running tests" }))).toBe("desk");
    expect(wantedPlace(lead("a1", { activity: `${WAITING_ON}1 agent` }))).toBe("watch");
    expect(wantedPlace(lead("a1", { ...ASKING, ...waiting }))).toBe("desk");
    expect(wantedPlace(lead("a1", { stage: "done", ...waiting }))).toBe("desk");
  });
});

describe("leadsAfter", () => {
  const T = 1_000_000;
  const seated = (l: Lead[], now = T) => leadsAfter(new Map(), alpha(...l), now);

  test("a_room_first_shown_seats_everyone_at_the_place_they_want_at_once", () => {
    const seats = seated([lead("a1", planning), lead("a2", waiting), lead("a3")]);
    expect([...seats.keys()]).toEqual(["a1", "a2", "a3"]);
    expect([placeOf_(seats, "a1"), placeOf_(seats, "a2"), placeOf_(seats, "a3")]).toEqual(["table", "watch", "desk"]);
    expect(seats.get("a1")!.since).toBe(T);
  });

  test("a_desk_lead_stands_at_its_houses_nth_desk_and_watchers_and_planners_take_the_lowest_free_place", () => {
    const seats = seated([lead("a1"), lead("a2", waiting), lead("a3", waiting), lead("a4")]);
    expect(seats.get("a1")!.at).toEqual(leadSpot(0));
    expect(seats.get("a4")!.at).toEqual(leadSpot(3));
    expect(seats.get("a2")!.at).toEqual(leadPlaceAt("watch", 0, 1).at);
    expect(seats.get("a3")!.at).toEqual(leadPlaceAt("watch", 1, 2).at);
    // A seat gone leaves its place free for the next comer, and nobody shifts up.
    const before = seats;
    const after = leadsAfter(before, alpha(lead("a1"), lead("a3", waiting), lead("a5", waiting)), T + 1);
    expect(after.get("a3")!.at).toEqual(leadPlaceAt("watch", 1, 1).at);
    expect(after.get("a5")!.at).toEqual(leadPlaceAt("watch", 0, 2).at);
  });

  test("a_lead_gone_from_the_house_is_dropped_and_a_newcomer_takes_its_place_at_once", () => {
    const before = seated([lead("a1"), lead("a2", planning)]);
    const after = leadsAfter(before, alpha(lead("a2", planning), lead("a3", planning)), T + 1000);
    expect([...after.keys()]).toEqual(["a2", "a3"]);
    expect(after.get("a3")).toMatchObject({ place: "table", index: 1, since: T + 1000 });
  });

  test("a_lead_that_wants_another_place_moves_only_after_it_has_been_where_it_is_for_twenty_seconds", () => {
    const before = seated([lead("a1")]);
    const flipped = alpha(lead("a1", planning));
    expect(leadsAfter(before, flipped, T + MIN_STAY_MS - 1).get("a1")).toMatchObject({ place: "desk", since: T });
    expect(leadsAfter(before, flipped, T + MIN_STAY_MS).get("a1")).toMatchObject({ place: "table", since: T + MIN_STAY_MS });
  });

  test("only_the_newest_wanted_place_counts_while_a_lead_waits_out_its_time", () => {
    // Catches a lead that walks to a place it has already left behind: plan on, then helpers out with plan off.
    let seats = seated([lead("a1")]);
    seats = leadsAfter(seats, alpha(lead("a1", planning)), T + 5000);
    seats = leadsAfter(seats, alpha(lead("a1", waiting)), T + 10_000);
    expect(placeOf_(seats, "a1")).toBe("desk");
    expect(placeOf_(leadsAfter(seats, alpha(lead("a1", waiting)), T + MIN_STAY_MS), "a1")).toBe("watch");
    // Wanting its own place again cancels the move.
    seats = leadsAfter(seats, alpha(lead("a1")), T + 15_000);
    expect(placeOf_(leadsAfter(seats, alpha(lead("a1")), T + 3 * MIN_STAY_MS), "a1")).toBe("desk");
    expect(leadsAfter(seats, alpha(lead("a1")), T + 3 * MIN_STAY_MS).get("a1")!.since).toBe(T);
  });

  test("an_asking_stuck_or_resting_lead_never_moves_and_moves_once_it_works_again", () => {
    // Catches a lead that walks away from the question it asked, or from where it rests.
    for (const quiet of [ASKING, STUCK, RESTING, { stage: "done" } as const]) {
      const before = seated([lead("a1", quiet)]);
      const wanting = alpha(lead("a1", { ...quiet, ...planning }));
      expect(placeOf_(leadsAfter(before, wanting, T + 10 * MIN_STAY_MS), "a1"), JSON.stringify(quiet)).toBe("desk");
      expect(placeOf_(leadsAfter(before, alpha(lead("a1", planning)), T + 10 * MIN_STAY_MS), "a1")).toBe("table");
    }
  });

  test("a_lead_that_has_been_waiting_to_move_while_it_asked_moves_as_soon_as_it_works_again", () => {
    const before = seated([lead("a1")]);
    expect(placeOf_(leadsAfter(before, alpha(lead("a1", { ...ASKING, ...planning })), T + 5 * MIN_STAY_MS), "a1")).toBe("desk");
    expect(placeOf_(leadsAfter(before, alpha(lead("a1", planning)), T + 5 * MIN_STAY_MS), "a1")).toBe("table");
  });

  test("the_desk_follows_the_leads_place_in_the_house_when_a_lead_before_it_leaves", () => {
    const before = seated([lead("a1"), lead("a2")]);
    expect(before.get("a2")!.at).toEqual(leadSpot(1));
    expect(leadsAfter(before, alpha(lead("a2")), T + 1).get("a2")!.at).toEqual(leadSpot(0));
  });

  test("the_next_change_is_the_first_waiting_move_coming_due_and_infinity_with_none", () => {
    const before = seated([lead("a1"), lead("a2")]);
    expect(nextLeadChange(before, alpha(lead("a1"), lead("a2")), T + 1)).toBe(Infinity);
    const later = alpha(lead("a1"), lead("a2", planning));
    expect(nextLeadChange(before, later, T + 1)).toBe(T + MIN_STAY_MS);
    // Already due: now. An asking lead's move is not waited for.
    expect(nextLeadChange(before, later, T + MIN_STAY_MS + 7)).toBe(T + MIN_STAY_MS + 7);
    expect(nextLeadChange(before, alpha(lead("a1"), lead("a2", { ...ASKING, ...planning })), T + 1)).toBe(Infinity);
  });

  test("the_same_house_and_memory_always_give_the_same_seats", () => {
    const h = alpha(lead("a1", planning), lead("a2", waiting));
    const before = seated([lead("a1")]);
    expect(leadsAfter(before, h, T + 1)).toEqual(leadsAfter(structuredClone(before), structuredClone(h), T + 1));
  });
});

describe("the lead's places", () => {
  /** Every worker's place, a full room: its stools and standing places twice over. */
  const WORKERS = STATIONS.flatMap((s) => Array.from({ length: STOOLS + standingRoom(s) }, (_, i) => ({ name: `${s} ${i}`, ...placeOf(s, i) })));
  const tall = (w: (typeof WORKERS)[number]) => (w.standing ? 1.5 : SEAT + 1.5);
  const LEAD_TOP = 1.45;
  /** The first two places of each kind, where its first two leads stand, and the board's edge. */
  const FIRST: [string, Spot][] = [
    ["watch 0", leadPlaceAt("watch", 0, 0).at], ["watch 1", leadPlaceAt("watch", 1, 0).at],
    ["table 0", leadPlaceAt("table", 0, 0).at], ["table 1", leadPlaceAt("table", 1, 0).at], ["board", BOARD_EDGE],
  ];
  /** The desks' places and the first three leads', which every other place keeps clear of. */
  const DESKS: [string, Spot][] = [0, 1, 2].map((i) => [`desk ${i}`, leadSpot(i)]);

  test("every_lead_place_is_in_view_from_the_kings_place_in_a_1440_by_900_and_a_1024_by_768_window", () => {
    // Catches a place off the edge of the king's picture, where the lead would stand out of sight.
    for (const [width, height] of [[1440, 900], [1024, 768]]) {
      for (const [name, at] of FIRST) expect(inside(figureBox(at, LEAD_TOP, width, height), width, height), `${name} at ${width}x${height}`).toBe(true);
      for (const k of [1, 2, 3, 4, 5]) for (const place of ["watch", "table"] as const) {
        expect(inside(figureBox(leadPlaceAt(place, k, 0).at, LEAD_TOP, width, height), width, height), `${place} ${k} at ${width}x${height}`).toBe(true);
      }
    }
  });

  test("no_lead_place_is_more_than_half_hidden_by_any_one_worker_of_any_station_seated_or_standing_from_the_kings_place", () => {
    // Catches a lead at the table that the workers on their stools or in the front corner stand in front of, where only its hat shows.
    for (const [name, at] of FIRST) {
      for (const w of WORKERS.filter((w) => depthOf(w.at, 1) < depthOf(at, 1))) {
        expect(coveredBy(figureBox(at, LEAD_TOP), [figureBox(w.at, tall(w))]), `${name} hidden by ${w.name}`).toBeLessThanOrEqual(0.5);
      }
    }
  });

  test("no_lead_place_is_more_than_half_hidden_by_another_lead_place_from_the_kings_place", () => {
    // Catches two leads of one room standing so that one shows only its head behind the other: the desks, the watch spots,
    // the planning table's places and the board's edge, taken pairwise (a lead is in one place at a time, so each pair is one possible sight).
    const all = [...DESKS, ...FIRST];
    for (const [name, at] of all) {
      for (const [other, there] of all.filter(([n]) => n !== name)) {
        if (depthOf(there, 1) < depthOf(at, 1)) expect(coveredBy(figureBox(at, LEAD_TOP), [figureBox(there, LEAD_TOP)]), `${name} hidden by ${other}`).toBeLessThanOrEqual(0.5);
      }
    }
  });

  test("the_first_two_places_of_each_kind_and_the_boards_edge_cover_none_of_the_boards_face_and_none_of_any_workers_place", () => {
    for (const [name, at] of FIRST) {
      const box = figureBox(at, LEAD_TOP);
      expect(boardFaceUnder(box), `${name} over the board`).toBe(0);
      for (const w of WORKERS.filter((w) => depthOf(at, 1) < depthOf(w.at, 1))) {
        expect(coveredBy(figureBox(w.at, tall(w)), [box]), `${name} over ${w.name}`).toBe(0);
      }
    }
  });

  test("the_first_two_places_of_each_kind_keep_half_a_unit_from_every_desk_place_worker_place_and_other_lead_place", () => {
    const others: [string, Spot][] = [...DESKS, ...WORKERS.map((w): [string, Spot] => [w.name, w.at])];
    const all = FIRST;
    for (const [name, at] of all) {
      for (const [other, there] of [...others, ...all.filter(([n]) => n !== name)]) expect(dist(at, there), `${name} to ${other}`).toBeGreaterThanOrEqual(0.5);
    }
  });

  test("watchers_and_planners_stand_a_little_off_each_other_and_the_first_two_of_each_stand_clear_of_every_stations_furniture", () => {
    for (const place of ["watch", "table"] as const) {
      const spots = Array.from({ length: 6 }, (_, k) => leadPlaceAt(place, k, 0).at);
      spots.forEach((a, i) => spots.slice(i + 1).forEach((b, j) => expect(dist(a, b), `${place} ${i} and ${i + 1 + j}`).toBeGreaterThan(0.3)));
      for (const at of spots.slice(0, 2)) {
        for (const s of STATIONS) {
          const { x0, x1, z0, z1 } = furnitureOf(s);
          expect(at.x > x0 - 0.1 && at.x < x1 + 0.1 && at.z > z0 - 0.1 && at.z < z1 + 0.1, `${place} at ${at.x}, ${at.z} in ${s}'s furniture`).toBe(false);
        }
      }
    }
  });

  test("a_desk_place_is_the_houses_nth_lead_spot_and_a_lead_faces_the_room_or_its_work", () => {
    expect(leadPlaceAt("desk", 0, 3).at).toEqual(leadSpot(3));
    expect(leadPlaceAt("watch", 0, 0).facing).toBe(0);
    expect(leadPlaceAt("desk", 0, 0).facing).toBe(0);
    // The planner at the table's front end faces the table, across the room; the second stands by the table on the aisle's side and faces it.
    expect(leadPlaceAt("table", 0, 0).facing).toBe(0);
    expect(leadPlaceAt("table", 0, 0).at.z).toBeLessThan(furnitureOf("planning").z0);
    expect(leadPlaceAt("table", 1, 0).facing).toBeCloseTo(Math.PI / 2);
    expect(leadPlaceAt("table", 1, 0).at.x).toBeLessThan(furnitureOf("planning").x0);
  });
});
