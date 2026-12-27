import { Vector3 } from "three";
import { describe, expect, test } from "vitest";
import type { Character, House, Lead, Parcel, Town } from "../../server/types.ts";
import { char, dist, house as houseOf, lead, of, parcel as parcelOf, samples, town } from "./fixtures.ts";
import { characterEntries, urgencyList } from "../../web/src/urgency.ts";
import { DOOR_SPACING } from "../../web/src/town/doorway.ts";
import { layout } from "../../web/src/town/layout.ts";
import { keyOf } from "../../web/src/town/placed.ts";
import { colourFor, hatFor } from "../../web/src/town/kit/palette.ts";
import { onHill, onPlateau, onStair } from "../../web/src/town/hill.ts";
import { landHeight, LIGHTHOUSE, SQUARE, TOWN_CAMERA } from "../../web/src/town/island.ts";
import { FOOT_PLACES } from "../../web/src/town/line.ts";
import { LANES, laneLine } from "../../web/src/town/village.ts";
import { PILE_DROP } from "../../web/src/town/court.ts";
import { routeOf } from "../../web/src/town/walk.ts";
import { doorOf, footprintOf, houseToWorld, VARIANTS, worldToHouse } from "../../web/src/town/houses.ts";
import { signpostParts } from "../../web/src/town/houseParts.ts";
import { PartList } from "../../web/src/town/parts.tsx";
import { hatWidth, hitOf } from "../../web/src/town/rig.ts";
import { FOLK_SCALE } from "../../web/src/town/folk-parts.ts";

const house = (project: string, leads: Lead[], parcels?: Parcel[]): House => houseOf(project, leads, { parcels });
const parcel = (number: number, checks: Parcel["checks"] = "none"): Parcel => parcelOf(number, { checks });
const needs = (since: number, over: Partial<Character> = {}): Partial<Character> => ({ stage: "needs_you", needs: "permission", since, ...over });

const place = (t: Town) => layout(t, urgencyList(t, 1_000_000), 1_000_000, false);
type Placed = ReturnType<typeof place>[number];

describe("layout", () => {
  test("a_working_lead_is_inside_its_own_building_at_its_door_in_that_projects_colour", async () => {
    const all = place(town([house("alpha", [lead("a1")]), house("beta", [lead("b1")]), house("gamma", [lead("c1")])]));
    const buildings = of(all, "building");
    expect(buildings.map((b) => b.cwd).sort()).toEqual(["/work/alpha", "/work/beta", "/work/gamma"]);
    for (const b of buildings) expect(b.colour).toBe(colourFor(b.cwd.split("/").pop()!));
    for (const l of of(all, "lead")) {
      const own = buildings.find((b) => b.cwd === l.cwd)!;
      expect(l.colour).toBe(own.colour);
      // Working means being inside its own building: placed at its own door, not at another one.
      expect(l.pose).toBe("inside");
      expect(dist(l.at, doorOf(own))).toBeLessThan(1e-9);
    }
  });

  test("a_working_subagent_is_its_roles_animal_in_its_hat_and_clothes_at_its_leads_house", async () => {
    const roles = ["implementer", "Plan", "code-reviewer", "statusline-setup"];
    const subs = roles.map((role, i) => char(`x${i}`, { role }));
    const all = place(town([house("alpha", [lead("a1", {}, [...subs, char("untyped")])])]));
    const hats = of(all, "hat");
    expect(hats.map((h) => h.id).sort()).toEqual(["untyped", "x0", "x1", "x2", "x3"]);
    for (const h of hats) {
      expect(h.lead).toBe("a1");
      expect(h.cwd).toBe("/work/alpha");
      expect(h.pose).toBe("inside");
    }
    const byId = Object.fromEntries(hats.map((h) => [h.id, [h.animal, h.hat, h.clothes]]));
    expect(byId).toEqual({
      x0: ["beaver", "hardhat", ["toolbelt"]], x1: ["hare", "wizard", []], x2: ["owl", "tophat", []], x3: ["beaver", "cap", []], untyped: ["beaver", "cap", []],
    });
    expect(of(all, "lead").map((l) => [l.animal, l.hat, l.clothes])).toEqual([["cat", "captain", ["scarf", "apron"]]]);
  });

  test("a_done_subagent_is_not_placed_but_its_working_sibling_is", async () => {
    const all = place(town([house("alpha", [lead("a1", {}, [char("gone", { stage: "done" }), char("here")])])]));
    expect(of(all, "hat").map((h) => h.id)).toEqual(["here"]);
  });

  test("a_lead_missing_from_the_town_is_not_placed_with_its_hats", async () => {
    const both = town([house("alpha", [lead("a1", {}, [char("x1")]), lead("a2", {}, [char("x2")])])]);
    const one = town([house("alpha", [lead("a2", {}, [char("x2")])])]);
    expect(of(place(both), "lead").map((l) => l.id).sort()).toEqual(["a1", "a2"]);
    const after = place(one);
    expect(of(after, "lead").map((l) => l.id)).toEqual(["a2"]);
    expect(of(after, "hat").map((h) => h.id)).toEqual(["x2"]);
  });

  test("needs_you_waits_and_stuck_sits_and_a_waiting_subagent_wears_its_hat", async () => {
    const all = place(town([
      house("alpha", [
        lead("waiter", needs(1)),
        lead("stuck-lead", needs(2, { needs: "stuck", reason: "rate limit" }), [
          char("q-sub", { ...needs(3), role: "Plan" }),
          char("s-sub", { ...needs(4, { needs: "stuck", reason: "loop" }), role: "implementer" }),
          char("w-sub", { role: "implementer" }),
        ]),
        lead("worker"),
      ]),
    ]));
    const pose = Object.fromEntries(all.flatMap((p) => (p.kind === "lead" || p.kind === "hat" ? [[p.id, p.pose]] : [])));
    expect(pose).toEqual({ waiter: "wait", "stuck-lead": "stuck", "q-sub": "wait", "s-sub": "stuck", "w-sub": "inside", worker: "inside" });
    expect(of(all, "hat").find((h) => h.id === "q-sub")!.hat).toBe(hatFor("Plan"));
  });

  test("a_terminal_only_leads_asks_rest_by_its_door_its_subagents_too_and_only_stuck_sits_on_the_step", async () => {
    // Catches a marked ask left waiting in the line, and a marked stuck one that went quiet with it.
    const all = place(town([
      house("alpha", [
        lead("marked", { ...needs(1), terminalOnly: true }, [
          char("q-sub", { ...needs(2, { needs: "question" }), role: "Plan" }),
          char("s-sub", { ...needs(3, { needs: "stuck", reason: "loop" }), role: "implementer" }),
          char("w-sub", { role: "implementer" }),
        ]),
        lead("plain", needs(4)),
      ], [parcel(7)]),
    ]));
    const pose = Object.fromEntries(all.flatMap((p) => (p.kind === "lead" || p.kind === "hat" ? [[p.id, p.pose]] : [])));
    expect(pose).toEqual({ marked: "rest", "q-sub": "rest", "s-sub": "stuck", "w-sub": "inside", plain: "wait" });
    expect(of(all, "building")[0].flag).toBe(true); // the plain lead's flag only
    expect(all.filter((p) => "line" in p && p.line).map((p) => (p as { id: string }).id)).toEqual(["plain"]);
    // Resting at its house, it can bring the finished PR up as any resting lead does.
    expect(of(all, "parcel")[0].carrier).toBe("character:marked");
  });

  test("the_queue_follows_the_urgency_order_so_swapping_it_swaps_the_spots", async () => {
    const t = town([house("alpha", [lead("old", needs(10))]), house("beta", [lead("new", needs(20))])]);
    const [first, second] = characterEntries(urgencyList(t, 1_000_000));
    expect([first.id, second.id]).toEqual(["old", "new"]);
    const spot = (all: Placed[], id: string) => of(all, "lead").find((l) => l.id === id)!.at;
    const oldestFirst = layout(t, [first, second], 1_000_000, false);
    const newestFirst = layout(t, [second, first], 1_000_000, false);
    expect(spot(oldestFirst, "old")).toEqual(spot(newestFirst, "new"));
    expect(spot(oldestFirst, "new")).toEqual(spot(newestFirst, "old"));
    expect(spot(oldestFirst, "old")).not.toEqual(spot(oldestFirst, "new"));
  });

  test("an_open_parcel_is_placed_once_at_its_buildings_cwd_with_its_number", async () => {
    const all = place(town([house("alpha", [lead("a1")], [parcel(12), parcel(11)]), house("beta", [lead("b1")], [parcel(7)])]));
    expect(of(all, "parcel").map((p) => `${p.cwd}#${p.number}`).sort()).toEqual(["/work/alpha#11", "/work/alpha#12", "/work/beta#7"]);
  });

  test("the_lead_marked_steward_is_the_queen_wherever_its_folder_is_and_none_without_a_mark", async () => {
    const steward = house("elsewhere", [lead("st1", { name: "steward", kind: "background", shortId: "st1short", steward: true })]);
    expect(of(place(town([steward, house("alpha", [lead("a1")])])), "queen").map((s) => s.id)).toEqual(["st1"]);
    expect(of(place(town([house("alpha", [lead("a1")])])), "queen").map((s) => s.id)).toEqual([null]);
  });

  test("a_lead_in_the_default_steward_folder_or_named_by_a_review_is_no_queen_without_the_mark", async () => {
    const folder = house("steward", [lead("st1", { name: "steward", kind: "background", shortId: "s" })]);
    folder.cwd = "/home/me/.funtown/steward";
    const reviewed = house("alpha", [lead("a1")], [{ ...parcel(1), review: { state: "ready", steward: "a1", letter: "L" } }]);
    const ended = house("beta", [lead("b1")], [{ ...parcel(2), review: { state: "ready", steward: "ended-one", letter: "L" } }]);
    expect(of(place(town([folder, reviewed, ended])), "queen").map((s) => s.id)).toEqual([null]);
  });

  test("a_done_lead_and_a_working_one_are_inside_and_a_lead_whose_turn_ended_rests", async () => {
    const all = place(town([house("alpha", [lead("finished", { stage: "done" }), lead("ended", needs(3, { needs: "turn ended" })), lead("busy")])]));
    expect(Object.fromEntries(of(all, "lead").map((l) => [l.id, l.pose]))).toEqual({ finished: "inside", ended: "rest", busy: "inside" });
  });

  test("ended_sessions_stand_by_the_door_after_the_resting_leads_greyed_three_at_most_the_newest_with_the_leads_key", async () => {
    // Catches an ended session placed before a resting lead, a fourth one drawn, or a key that is not the lead's own.
    const gone = (id: string, endedAt: number) => ({ sessionId: id, name: id, cwd: "/work/alpha", endedAt });
    const t = town([house("alpha", [lead("rest1", needs(3, { needs: "turn ended" })), lead("busy")]), { ...house("beta", [lead("b1")]), ended: [gone("b-old", 1)] }]);
    t.houses[0].ended = [gone("n1", 50), gone("n2", 40), gone("n3", 30), gone("n4", 20)];
    const all = place(t);
    const mine = of(all, "lead").filter((l) => l.cwd === "/work/alpha");
    expect(mine.map((l) => l.id)).toEqual(["rest1", "busy", "n1", "n2", "n3"]);
    const ended = mine.filter((l) => l.ended);
    expect(ended.map((l) => [l.id, l.lead, l.pose, l.sign, l.line])).toEqual(["n1", "n2", "n3"].map((id) => [id, id, "rest", null, undefined]));
    expect(ended.map(keyOf)).toEqual(["character:n1", "character:n2", "character:n3"]);
    expect(mine.find((l) => l.id === "rest1")!.ended).toBeUndefined();
    // Each has a place of its own by the door, apart from the resting lead's.
    const door = doorOf(of(all, "building")[0]);
    const resting = mine.filter((l) => l.pose === "rest");
    for (const [i, a] of resting.entries()) {
      expect(dist(a.at, door), `${a.id} by its door`).toBeLessThan(2.5);
      for (const b of resting.slice(0, i)) expect(dist(a.at, b.at), `${a.id} clear of ${b.id}`).toBeGreaterThan(0.49);
    }
    // Another house's ended session stands at its own door.
    const other = of(all, "lead").find((l) => l.id === "b-old")!;
    expect(other.cwd).toBe("/work/beta");
    expect(dist(other.at, doorOf(of(all, "building")[1]))).toBeLessThan(2.5);
  });

  test("a_house_with_ended_sessions_places_its_leads_as_one_without_and_the_ended_are_never_in_the_line_or_the_urgency_list", async () => {
    const leads = () => [lead("rest1", needs(3, { needs: "turn ended" })), lead("ask", needs(4)), lead("stuck", needs(5, { needs: "stuck", reason: "loop" }))];
    const without = town([house("alpha", leads())]);
    const withEnded = town([{ ...house("alpha", leads()), ended: [{ sessionId: "n1", name: "n1", cwd: "/work/alpha", endedAt: 9 }] }]);
    const [before, after] = [place(without), place(withEnded)];
    expect(after.filter((p) => !("ended" in p && p.ended))).toEqual(before);
    // It is no lead: the urgency list, and so the line, the flag and the sign, never hold it.
    expect(urgencyList(withEnded, 1_000_000).map((e) => e.key)).toEqual(urgencyList(without, 1_000_000).map((e) => e.key));
    const n1 = of(after, "lead").find((l) => l.id === "n1")!;
    expect(n1.line).toBeUndefined();
    expect(n1.sign).toBeNull();
  });

  test("at_every_house_whichever_way_it_faces_the_stuck_sit_on_its_doorstep_a_resting_lead_stands_by_its_door_and_the_working_are_inside_at_it", async () => {
    // Six houses, so the lots that face east (4 and 5) are among them, and "its own" door is told apart from the others'.
    const all = place(town(Array.from({ length: 6 }, (_, i) => house(`p${i}`, [
      lead(`stuck${i}`, needs(2, { needs: "stuck", reason: "loop" }), [char(`stuck-sub${i}`, { ...needs(4, { needs: "stuck", reason: "x" }), role: "implementer" })]),
      lead(`rest${i}`, needs(3, { needs: "turn ended" }), [char(`w${i}a`, { role: "implementer" }), char(`w${i}b`, { role: "explorer" })]),
      lead(`work${i}`),
    ], [parcel(i + 1, "running")]))));
    const folk = [...of(all, "lead"), ...of(all, "hat")];
    const parcels = of(all, "parcel");
    for (const b of of(all, "building")) {
      const door = doorOf(b);
      // How far in front of the house's middle a spot is, along the way it faces; its front wall is under 1 out.
      const out = (p: { x: number; z: number }) => (p.x - b.at.x) * Math.sin(b.facing) + (p.z - b.at.z) * Math.cos(b.facing);
      const mine = folk.filter((f) => f.cwd === b.cwd);
      for (const f of mine) expect(f.facing, `${f.id} faces out from its house`).toBeCloseTo(b.facing);
      // A stuck worker in a hat wider than the cap (the implementer's hard hat) beside the stuck lead in front of the door
      // takes the place beyond the porch, so no two hats touch: still at its own door.
      for (const f of mine.filter((f) => f.pose === "stuck")) expect(dist(f.at, door), `${f.id} on its own doorstep`).toBeLessThan(f.hat === "captain" ? 0.9 : 1.35);
      for (const f of mine.filter((f) => f.pose === "rest")) expect(dist(f.at, door), `${f.id} by its door`).toBeLessThan(1);
      for (const f of mine.filter((f) => f.pose === "inside")) expect(dist(f.at, door), `${f.id} inside, at its own door`).toBeLessThan(1e-9);
      for (const p of parcels.filter((p) => p.cwd === b.cwd)) expect(out(p.at), `parcel ${p.number} outside the front wall`).toBeGreaterThan(1.1);
      expect(mine.map((f) => f.pose).sort()).toEqual(["inside", "inside", "inside", "rest", "stuck", "stuck"]);
    }
  });

  test("nobody_works_outside_a_house_whatever_its_stage_only_the_stuck_the_resting_and_the_waiting_stand_about", async () => {
    const all = place(town([
      house("alpha", [
        lead("a-work", {}, [char("a-sub", { role: "implementer" }), char("a-done", { stage: "done" })]),
        lead("a-done-lead", { stage: "done" }),
        lead("a-rest", needs(3, { needs: "turn ended" })),
        lead("a-stuck", needs(4, { needs: "stuck", reason: "x" })),
        lead("a-ask", needs(5)),
      ]),
    ]));
    const poses = Object.fromEntries([...of(all, "lead"), ...of(all, "hat")].map((f) => [f.id, f.pose]));
    expect(poses).toEqual({ "a-work": "inside", "a-sub": "inside", "a-done-lead": "inside", "a-rest": "rest", "a-stuck": "stuck", "a-ask": "wait" });
  });

  test("every_place_outside_a_house_is_dry_clear_of_the_line_and_the_houses_and_on_its_own_lot_for_every_lot_of_the_ring", async () => {
    // The ring's twelve lots, each with more stuck and resting folk than its doorway's first places hold, three ended sessions
    // and a handled fire, so its thrower stands out too.
    const handled = { parcels: [parcel(1, "red")], parcelsAt: 999_000 };
    const houses = Array.from({ length: 12 }, (_, i) => ({
      ...houseOf(`p${i}`, [
        lead(`work${i}`),
        ...Array.from({ length: 7 }, (_, k) => lead(`rest${i}-${k}`, needs(10 + k, { needs: "turn ended" }))),
        lead(`s${i}`, needs(30, { needs: "stuck", reason: "x" }), Array.from({ length: 8 }, (_, k) => char(`s${i}-${k}`, needs(31 + k, { needs: "stuck", reason: "x" })))),
      ], handled),
      ended: [1, 2, 3].map((k) => ({ sessionId: `e${i}-${k}`, name: `e${i}-${k}`, cwd: `/work/p${i}`, endedAt: 10 * k })),
    }));
    const all = layout(town(houses, { listedAt: 1_000_000 }), [], 1_000_000, false);
    const buildings = of(all, "building");
    expect(buildings.map((b) => b.fire)).toEqual(Array(12).fill("handled"));
    const outside = [...of(all, "lead"), ...of(all, "hat")].filter((f) => f.pose !== "inside");
    expect(outside.filter((f) => f.pose === "bucket")).toHaveLength(12);
    // A door full of the living draws no ended session.
    expect(outside).toHaveLength(12 * (1 + 7 + 9));
    for (const f of outside) {
      const [own, next] = [...buildings].sort((p, q) => dist(f.at, p.at) - dist(f.at, q.at));
      expect(own.cwd, `${f.id} on its own lot`).toBe(f.cwd);
      expect(dist(f.at, own.at), `${f.id} nearer its own house than ${next.cwd}`).toBeLessThan(dist(f.at, next.at));
      expect(landHeight(f.at.x, f.at.z), `${f.id} on dry ground`).toBeGreaterThanOrEqual(0.12);
      expect(onPlateau(f.at.x, f.at.z) || onStair(f.at.x, f.at.z) || onHill(f.at.x, f.at.z), `${f.id} off the castle's hill`).toBe(false);
      expect(dist(f.at, SQUARE), `${f.id} off the square`).toBeGreaterThan(0.9);
      expect(dist(f.at, LIGHTHOUSE), `${f.id} off the lighthouse`).toBeGreaterThan(LIGHTHOUSE.radius + hitOf(f.animal).radius);
      for (const place of FOOT_PLACES) expect(dist(f.at, place), `${f.id} clear of the line's places`).toBeGreaterThan(0.85);
      for (const b of buildings) {
        const [across, forward] = worldToHouse(b, f.at);
        const { across: a, forward: w } = footprintOf(b.variant);
        expect(across > a[0] && across < a[1] && forward > w[0] && forward < w[1], `${f.id} off ${b.cwd}`).toBe(false);
      }
    }
  });

  test("a_hats_width_is_read_from_its_parts_at_the_folks_scale", async () => {
    // Catches a width measured wrong: the straw hat's widest part is its brim, a cylinder of radius 0.5.
    expect(hatWidth("straw")).toBeCloseTo(2 * 0.5 * FOLK_SCALE, 6);
  });

  test("the_doors_grid_is_the_captains_cap_plus_a_little_so_six_resting_captains_fit", async () => {
    // Catches a typed spacing that a change to the cap would leave behind.
    expect(DOOR_SPACING).toBeCloseTo(hatWidth("captain") + 0.05, 9);
  });

  /** Every role a subagent outside a house can have, one per hat it wears (`undefined` is the plain cap). */
  const ROLES = [undefined, "implementer", "test-writer", "explorer", "Plan", "general-purpose", "ui-reviewer", "code-reviewer"];
  /** How far apart two figures of one door's first places must stand: the wider of their two hats, and 0.05. */
  const apart = (f: { hat: Parameters<typeof hatWidth>[0] }, g: { hat: Parameters<typeof hatWidth>[0] }) => Math.max(hatWidth(f.hat), hatWidth(g.hat)) + 0.05;

  test("no_two_hats_touch_at_a_door_for_every_pair_of_hats_that_can_stand_outside", async () => {
    // Catches one spacing for every hat: two stuck workers in straw hats, or a straw hat beside a resting captain, would
    // overlap at the captain's spacing. Each pair stands at least the wider of its two hats plus 0.05 apart.
    const stuck = (id: string, role: string | undefined) => char(id, needs(31, { needs: "stuck", reason: "x", role }));
    for (const [i, a] of ROLES.entries()) {
      for (const b of ROLES.slice(i)) {
        const twoStuck = place(town([house("p", [lead("l", {}, [stuck("a", a), stuck("b", b)])])]));
        const withResting = place(town([house("p", [lead("l", needs(10, { needs: "turn ended" }), [stuck("b", b)])])]));
        for (const all of [twoStuck, withResting]) {
          const folk = [...of(all, "lead"), ...of(all, "hat")].filter((f) => f.pose !== "inside");
          expect(folk.length, `${a} and ${b}`).toBeGreaterThanOrEqual(2);
          for (const [k, f] of folk.entries()) for (const g of folk.slice(k + 1)) expect(dist(f.at, g.at), `${a} and ${b}: ${f.id} (${f.hat}) and ${g.id} (${g.hat})`).toBeGreaterThanOrEqual(apart(f, g) - 1e-9);
        }
      }
    }
  });

  test("at_every_lot_of_the_ring_the_first_places_of_a_door_are_a_hats_width_apart_two_stuck_three_resting_and_a_thrower", async () => {
    // Catches a doorway whose first places stand closer than the widest hat, so the resting captains merge into each other.
    const handled = { parcels: [parcel(1, "red")], parcelsAt: 999_000 };
    const houses = Array.from({ length: 12 }, (_, i) => houseOf(`p${i}`, [
      lead(`work${i}`),
      ...Array.from({ length: 3 }, (_, k) => lead(`rest${i}-${k}`, needs(10 + k, { needs: "turn ended" }))),
      lead(`s${i}`, needs(30, { needs: "stuck", reason: "x" }), [char(`s${i}-0`, needs(31, { needs: "stuck", reason: "x" }))]),
    ], handled));
    const all = layout(town(houses, { listedAt: 1_000_000 }), [], 1_000_000, false);
    const outside = [...of(all, "lead"), ...of(all, "hat")].filter((f) => f.pose !== "inside");
    expect(outside).toHaveLength(12 * 6);
    // One door's figures a hat's width apart; a neighbour's at least 0.5 away, so no two crowds of the ring meet.
    for (const [i, f] of outside.entries()) for (const g of outside.slice(i + 1)) expect(dist(f.at, g.at), `${f.id} and ${g.id}`).toBeGreaterThanOrEqual((g.cwd === f.cwd ? DOOR_SPACING : 0.5) - 1e-9);
  });

  test("resting_leads_at_one_door_never_touch_up_to_the_most_the_first_places_hold_and_then_stand_in_the_rows_again", async () => {
    // Catches the six captains that merged: up to six at a door none is closer than the spacing; a seventh and further ones
    // stand in the rows again, never on another's exact spot.
    const door = (rest: number) => {
      const all = place(town([house("p", Array.from({ length: rest }, (_, k) => lead(`rest${k}`, needs(10 + k, { needs: "turn ended" }))))]));
      return of(all, "lead").filter((f) => f.pose === "rest");
    };
    for (const rest of [2, 3, 4, 5, 6]) {
      const folk = door(rest);
      expect(folk).toHaveLength(rest);
      for (const [i, f] of folk.entries()) for (const g of folk.slice(i + 1)) expect(dist(f.at, g.at), `${rest}: ${f.id} and ${g.id}`).toBeGreaterThanOrEqual(DOOR_SPACING - 1e-9);
    }
    const crowd = door(9);
    expect(crowd).toHaveLength(9);
    for (const [i, f] of crowd.entries()) for (const g of crowd.slice(i + 1)) expect(dist(f.at, g.at), `${f.id} and ${g.id}`).toBeGreaterThan(1e-6);
  });

  test("ended_figures_join_the_resting_and_the_rest_outside_a_house_stand_a_hats_width_apart_at_every_lot_of_the_ring", async () => {
    // Catches ended sessions placed on top of the resting leads: two resting and three ended at one door, then the fullest the
    // strip holds (two stuck, three resting, a thrower: none of them has room), at every lot of the ring and for every house variant.
    const gone = (id: string, endedAt: number) => ({ sessionId: id, name: id, cwd: "/work/p", endedAt });
    const handled = { parcels: [parcel(1, "red")], parcelsAt: 999_000 };
    const ring = (rest: number, stuck: number, fire: boolean) => Array.from({ length: 12 }, (_, i) => ({
      ...houseOf(`p${i}`, [
        lead(`work${i}`),
        ...Array.from({ length: rest }, (_, k) => lead(`rest${i}-${k}`, needs(10 + k, { needs: "turn ended" }))),
        ...(stuck ? [lead(`s${i}`, needs(30, { needs: "stuck", reason: "x" }), Array.from({ length: stuck - 1 }, (_, k) => char(`s${i}-${k}`, needs(31 + k, { needs: "stuck", reason: "x" }))))] : []),
      ], fire ? handled : {}),
      ended: [gone(`e${i}-1`, 30), gone(`e${i}-2`, 20), gone(`e${i}-3`, 10)],
    }));
    for (const [rest, stuck, fire, count] of [[2, 0, false, 5], [1, 1, false, 5], [3, 2, false, 6], [3, 2, true, 6]] as const) {
      const all = layout(town(ring(rest, stuck, fire), { listedAt: 1_000_000 }), [], 1_000_000, false);
      const outside = [...of(all, "lead"), ...of(all, "hat")].filter((f) => f.pose !== "inside");
      expect(outside, `${rest} resting, ${stuck} stuck, fire ${fire}`).toHaveLength(12 * count);
      // One door's figures a hat's width apart; a neighbour's at least 0.5 away, so no two crowds of the ring meet.
      for (const [i, f] of outside.entries()) for (const g of outside.slice(i + 1)) expect(dist(f.at, g.at), `${f.id} and ${g.id}`).toBeGreaterThanOrEqual((g.cwd === f.cwd ? DOOR_SPACING : 0.5) - 1e-9);
    }
  });

  test("past_the_doorways_places_a_crowd_stands_again_a_little_off_never_on_the_same_spot", async () => {
    // Catches a wrap that puts the thirteenth figure exactly on the first one's place. Up to a second round of the rows
    // everyone keeps a visible gap; past it, no two share a spot.
    const outsideOf = (rest: number, stuck: number) => {
      const all = place(town([house("p", [
        ...Array.from({ length: rest }, (_, k) => lead(`rest${k}`, needs(10 + k, { needs: "turn ended" }))),
        lead("s", needs(30, { needs: "stuck", reason: "x" }), Array.from({ length: stuck - 1 }, (_, k) => char(`s${k}`, needs(31 + k, { needs: "stuck", reason: "x" })))),
      ])]));
      return [...of(all, "lead"), ...of(all, "hat")].filter((f) => f.pose !== "inside");
    };
    const pairs = (folk: ReturnType<typeof outsideOf>) => folk.flatMap((f, i) => folk.slice(i + 1).map((g) => ({ f, g })));
    const round = outsideOf(9, 10);
    expect(round).toHaveLength(19);
    for (const { f, g } of pairs(round)) expect(dist(f.at, g.at), `${f.id} and ${g.id}`).toBeGreaterThan(0.19);
    const crowd = outsideOf(20, 20);
    for (const { f, g } of pairs(crowd)) expect(dist(f.at, g.at), `${f.id} and ${g.id}`).toBeGreaterThan(1e-6);
  });

  test("the_stuck_take_the_places_by_the_step_the_resting_three_side_by_side_by_the_wall_and_what_is_left_over_a_hats_width_apart", async () => {
    // Catches resting leads that pile into one row on the wall, stuck ones pushed off the step, or two folk of one door closer
    // than a hat's width while the strip has places free.
    const building = of(place(town([house("p", [lead("l")])])), "building")[0];
    const door = doorOf(building);
    const out = (p: { x: number; z: number }) => (p.x - building.at.x) * Math.sin(building.facing) + (p.z - building.at.z) * Math.cos(building.facing);
    const outside = (all: Placed[], prefix: string) => [...of(all, "lead"), ...of(all, "hat")].filter((f) => f.id.startsWith(prefix)).sort((p, q) => p.id.localeCompare(q.id)).map((f) => f.at);
    const resting = (n: number) => Array.from({ length: n }, (_, k) => lead(`rest${k}`, needs(10 + k, { needs: "turn ended" })));
    const stuckLead = lead("s", needs(30, { needs: "stuck", reason: "x" }), [char("s0", needs(31, { needs: "stuck", reason: "x" }))]);
    // Three resting stand side by side by the wall, then the others further along the strip, none closer than a hat.
    const rest = outside(place(town([house("p", resting(6))])), "rest");
    expect(new Set(rest.slice(0, 3).map((p) => out(p).toFixed(2))).size).toBe(1);
    // Two stuck sit by the step, one left of the door and one in front of it; four resting stand beyond them.
    const mixed = place(town([house("p", [stuckLead, ...resting(4)])]));
    const stuck = outside(mixed, "s");
    expect(stuck).toHaveLength(2);
    for (const p of stuck) expect(dist(p, door), "by the step").toBeLessThan(0.9);
    for (const p of outside(mixed, "rest")) expect(dist(p, door), "beyond the stuck").toBeGreaterThan(Math.max(...stuck.map((q) => dist(q, door))));
    const folk = [...stuck, ...outside(mixed, "rest")];
    for (const [i, f] of folk.entries()) for (const g of folk.slice(i + 1)) expect(dist(f, g)).toBeGreaterThanOrEqual(DOOR_SPACING - 1e-9);
  });

  test("no_two_folk_hit_boxes_overlap_on_the_ground_among_those_outside_nor_in_the_line", async () => {
    // Catches a click on one folk landing on its neighbour's box. Twelve houses with stuck and resting folk and a long line.
    const houses = Array.from({ length: 12 }, (_, i) => house(`p${i}`, [
      lead(`l${i}`, {}, Array.from({ length: 4 }, (_, k) => char(`s${i}-${k}`, { role: k % 2 ? "implementer" : "Explore" }))),
      lead(`q${i}`, needs(10 + i)),
      lead(`u${i}`, needs(40 + i)),
      lead(`r${i}`, needs(70 + i, { needs: "turn ended" })),
      lead(`t${i}`, needs(80 + i, { needs: "stuck", reason: "x" })),
    ]));
    const all = place(town(houses));
    const folk = [...of(all, "lead"), ...of(all, "hat")].filter((f) => f.pose !== "inside");
    expect(folk.length).toBe(12 * 4);
    for (const [i, f] of folk.entries()) {
      for (const g of folk.slice(i + 1)) {
        expect(dist(f.at, g.at), `${f.id} and ${g.id}`).toBeGreaterThan(hitOf(f.animal).radius + hitOf(g.animal).radius);
      }
    }
  });

  test("no_two_things_stand_on_one_spot_in_a_crowded_town", async () => {
    const crowd = (p: string, n: number) =>
      Array.from({ length: n }, (_, i) => lead(`${p}${i}`, i % 3 === 0 ? needs(i + 1) : {}, [
        char(`${p}${i}-h1`, { role: "implementer" }),
        char(`${p}${i}-h2`, { role: "implementer" }),
        char(`${p}${i}-h3`, { ...needs(100 + i), role: "Plan" }),
        char(`${p}${i}-h4`, { ...needs(200 + i, { needs: "stuck", reason: "x" }), role: "Plan" }),
      ]));
    const steward = house("steward", [lead("st1", { name: "steward", kind: "background", shortId: "s", steward: true })]);
    const all = place(town([
      house("alpha", crowd("a", 4), [parcel(1), parcel(2), parcel(3)]),
      house("beta", crowd("b", 3), [parcel(4)]),
      house("gamma", crowd("c", 1)),
      steward,
    ]));
    expect(all.length).toBeGreaterThan(40);
    // Those inside all stand at their door, where nothing is drawn.
    const spots = all.filter((p) => !("pose" in p && p.pose === "inside")).map((p) => `${p.at.x.toFixed(3)},${p.at.z.toFixed(3)}${p.kind === "parcel" ? `,${p.lift.toFixed(3)}` : ""}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  test("the_same_state_gives_the_same_places_on_every_call", async () => {
    const make = () => town([
      house("alpha", [lead("a1", needs(5), [char("x1", { role: "Plan" }), char("x2", { ...needs(6), role: "Explore" })])], [parcel(3)]),
      house("beta", [lead("b1")]),
    ]);
    const t = make();
    expect(layout(t, urgencyList(t, 1_000_000), 1_000_000, false)).toEqual(layout(t, urgencyList(t, 1_000_000), 1_000_000, false));
    const u = make();
    expect(layout(u, urgencyList(u, 1_000_000), 1_000_000, false)).toEqual(layout(t, urgencyList(t, 1_000_000), 1_000_000, false));
  });

  test("every_house_of_a_big_town_stands_on_its_own_lot_on_land_off_the_stair_the_square_and_the_castle_hill", async () => {
    // Sixty houses: past the island's first twelve lots, past its last named lot and into the fallback rows.
    const houses = Array.from({ length: 60 }, (_, i) => house(`p${i}`, [lead(`l${i}`)]));
    const buildings = of(place(town(houses)), "building");
    expect(buildings.map((b) => b.cwd)).toEqual(houses.map((h) => h.cwd));
    const spots = buildings.map((b) => b.at);
    for (const [i, { x, z }] of spots.entries()) {
      expect(landHeight(x, z), `house ${i} on land`).toBeGreaterThan(0.2);
      expect(onStair(x, z) || onHill(x, z), `house ${i} off the stair and the hill`).toBe(false);
      expect(Math.hypot(x - SQUARE.x, z - SQUARE.z), `house ${i} off the square`).toBeGreaterThan(SQUARE.radius + 1);
      for (const other of spots.slice(0, i)) expect(dist(other, { x, z }), `house ${i} clear of the houses before it`).toBeGreaterThan(1.2);
    }
  });

  test("a_house_keeps_its_lot_by_its_place_in_house_order_whatever_its_name_or_the_houses_after_it", async () => {
    const named = (names: string[]) => of(place(town(names.map((n) => house(n, [lead(`${n}-lead`)])))), "building").map((b) => b.at);
    const first = named(Array.from({ length: 30 }, (_, i) => `a${i}`));
    expect(named(Array.from({ length: 31 }, (_, i) => `b${i}`)).slice(0, 30)).toEqual(first);
    // The first house of any town stands on the island's first lot, east of the square by the pier.
    expect(first[0]).toEqual({ x: 9, z: 1.75 });
  });
});

/** A house of `project` whose next step was named at `at` and matches a recipe, with `over` laid on top. */
const ready = (project: string, leads: Lead[] = [], over: Partial<House> = {}, at = 999_000): House => ({
  ...house(project, leads), next: { recipe: "Build one ticket", at }, recommended: {}, ...over,
});

describe("the signpost", () => {
  const posts = (h: House, now = 1_000_000) => layout(town([h]), [], now, false).filter((p) => p.kind === "signpost").length;

  test("stands_beside_a_house_whose_next_step_is_ready_a_blank_left_or_not", () => {
    // Catches a signpost that never stands, or that a blank left for the user hides.
    expect(posts(ready("p"))).toBe(1);
    expect(posts(ready("p", [], { next: { recipe: "Build one ticket", refused: ["ticket"], at: 999_000 } }))).toBe(1);
    // A lead that rests, asks or is stuck is not working: its chimney doesn't smoke.
    expect(posts(ready("p", [lead("r", needs(1, { needs: "turn ended" })), lead("a", needs(2)), lead("s", needs(3, { needs: "stuck", reason: "x" }))]))).toBe(1);
  });

  test("does_not_stand_while_the_step_is_started_unmatched_old_or_someone_works", () => {
    // Catches a signpost inviting a second start, or standing beside a smoking chimney.
    expect(posts(ready("p", [], { recommended: { started: 5 } }))).toBe(0);
    expect(posts(ready("p", [], { recommended: { starting: true } }))).toBe(0);
    expect(posts(ready("p", [], { recommended: undefined }))).toBe(0);
    expect(posts(ready("p", [], { next: undefined }))).toBe(0);
    expect(posts(ready("p", [], {}, 0), 3 * 86_400_000 + 1)).toBe(0);
    expect(posts(ready("p", [], {}, 0), 3 * 86_400_000)).toBe(1);
    expect(posts(ready("p", [lead("w")]))).toBe(0);
    expect(posts(ready("p", [lead("r", needs(1, { needs: "turn ended" }), [char("sub")])]))).toBe(0);
  });

  type Post = Extract<Placed, { kind: "signpost" }>;
  /** The ground `length` out along a post's arrow from its foot (negative: back past the post), `side` to the front of it. */
  const alongArrow = (post: Post, length: number, side = 0) =>
    houseToWorld({ at: post.at, facing: Math.atan2(TOWN_CAMERA.x, TOWN_CAMERA.z) }, [post.away * length, 0, side]);
  /** How far the arrow's far end is from the post. */
  const TIP = 0.65;
  /** The ground the post's click target covers: from just behind the post to past the arrow's tip, 0.24 deep. */
  const targetOf = (post: Post) =>
    [-0.12, 0, 0.22, 0.44, 0.67].flatMap((length) => [-0.12, 0, 0.12].map((side) => alongArrow(post, length, side)));
  /** A full door at each of `n` houses whose step is ready: seven resting, nine stuck and six parcels. */
  const fullTown = (n: number) => layout(town(Array.from({ length: n }, (_, i) => ({
    ...ready(`p${i}`, [
      ...Array.from({ length: 7 }, (_, k) => lead(`rest${i}-${k}`, needs(10 + k, { needs: "turn ended" }))),
      lead(`s${i}`, needs(30, { needs: "stuck", reason: "x" }), Array.from({ length: 8 }, (_, k) => char(`s${i}-${k}`, needs(31 + k, { needs: "stuck", reason: "x" })))),
    ], { parcels: Array.from({ length: 6 }, (_, k) => parcel(100 * i + k, "running")), parcelsAt: 999_000 }),
  })), { listedAt: 1_000_000 }), [], 1_000_000, false);

  test("at_every_lot_of_the_ring_it_stands_dry_on_the_cameras_side_clear_of_every_house_door_parcel_and_walk", () => {
    // Catches a post hidden behind its own house, in the sea, in a wall, on a neighbour's lot or in the way of a full door.
    const all = fullTown(12);
    const buildings = of(all, "building");
    const posts = of(all, "signpost");
    expect(posts).toHaveLength(12);
    const folk = [...of(all, "lead"), ...of(all, "hat")].filter((f) => f.pose !== "inside");
    for (const post of posts) {
      const own = buildings.find((b) => b.cwd === post.cwd)!;
      const toward = (post.at.x - own.at.x) * TOWN_CAMERA.x + (post.at.z - own.at.z) * TOWN_CAMERA.z;
      expect(toward, `${post.cwd} on the camera's side`).toBeGreaterThan(0);
      for (const point of [post.at, alongArrow(post, TIP)]) expect(landHeight(point.x, point.z), `${post.cwd} dry`).toBeGreaterThanOrEqual(0.12);
      for (const b of buildings) if (b !== own) expect(dist(post.at, own.at), `${post.cwd} on its own lot`).toBeLessThan(dist(post.at, b.at));
      for (const point of targetOf(post)) {
        for (const b of buildings) {
          const [across, forward] = worldToHouse(b, point);
          // The house's own click target is a box this far round its middle.
          expect(Math.abs(across) < 1.6 && Math.abs(forward) < 1.6, `${post.cwd} ends before ${b.cwd}'s target`).toBe(false);
          for (const variant of VARIANTS) {
            const { across: a, forward: w } = footprintOf(variant);
            expect(across > a[0] && across < a[1] && forward > w[0] && forward < w[1], `${post.cwd} outside ${b.cwd} as a ${variant}`).toBe(false);
          }
        }
        for (const f of folk) expect(dist(point, f.at), `${post.cwd} and ${f.id}`).toBeGreaterThan(hitOf(f.animal).radius);
        for (const p of of(all, "parcel")) expect(dist(point, p.at), `${post.cwd} and parcel ${p.number}`).toBeGreaterThan(0.35);
      }
      const ways = [...LANES.flatMap((lane) => samples(laneLine(lane, 40))), ...buildings.flatMap((b) => [FOOT_PLACES[0], PILE_DROP].flatMap((to) => samples(routeOf(doorOf(b), to, doorOf(b)))))];
      expect(Math.min(...ways.map((step) => dist(post.at, step))), `${post.cwd} off the way folk walk`).toBeGreaterThanOrEqual(1);
    }
  });

  test("its_board_is_turned_to_the_camera_and_points_away_from_the_house_at_every_lot", () => {
    // Catches a board seen edge-on, which reads as a stick, and an arrow into its own house.
    const all = fullTown(12);
    for (const post of of(all, "signpost")) {
      const own = of(all, "building").find((b) => b.cwd === post.cwd)!;
      const list = new PartList();
      signpostParts(list, post);
      const [wood, board, tip] = list.parts.map(({ matrix }) => ({ at: new Vector3().setFromMatrixPosition(matrix), front: new Vector3().setFromMatrixColumn(matrix, 2).normalize(), size: new Vector3().setFromMatrixScale(matrix) }));
      expect(board.front.angleTo(new Vector3(TOWN_CAMERA.x, 0, TOWN_CAMERA.z)), post.cwd).toBeLessThan(1e-6);
      expect(board.size.x).toBeCloseTo(0.6);
      expect(wood.size.y).toBeCloseTo(1.1);
      expect(dist(tip.at, own.at), post.cwd).toBeGreaterThan(dist(post.at, own.at));
    }
  });

  test("at_the_first_60_lots_no_post_or_arrow_tip_is_over_water", () => {
    const all = layout(town(Array.from({ length: 60 }, (_, i) => ready(`p${i}`))), [], 1_000_000, false);
    expect(of(all, "signpost")).toHaveLength(29);
    for (const post of of(all, "signpost")) {
      for (const point of [post.at, alongArrow(post, TIP)]) expect(landHeight(point.x, point.z), `${post.cwd} dry`).toBeGreaterThanOrEqual(0.12);
    }
  });

  test("stands_on_the_same_spot_whoever_is_at_the_door_and_however_many_houses_follow", () => {
    // Catches a post that jumps while it stands.
    const spots = (all: Placed[]) => new Map(of(all, "signpost").map((p) => [p.cwd, p.at]));
    const [empty, full] = [spots(layout(town(Array.from({ length: 12 }, (_, i) => ready(`p${i}`))), [], 1_000_000, false)), spots(fullTown(12))];
    expect(empty).toEqual(full);
    expect(spots(fullTown(1)).get("/work/p0")).toEqual(full.get("/work/p0"));
  });
});
