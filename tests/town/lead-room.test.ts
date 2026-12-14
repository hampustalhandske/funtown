import { describe, expect, test } from "vitest";
import { WAITING_ON, type Lead } from "../../server/types.ts";
import { interior, leadSpot, type InPlaced } from "../../web/src/town/interior.ts";
import { BOARD_EDGE } from "../../web/src/town/lead-draw.ts";
import { leadPlaceAt, leadsAfter, placeWords, sitsAt } from "../../web/src/town/lead-places.ts";
import { DESK_BEHIND, SEAT, deskSpots, roomParts, stoolSpots } from "../../web/src/town/room.ts";
import { colourFor } from "../../web/src/town/kit/palette.ts";
import { char, house, lead } from "./fixtures.ts";

const RESTING = { stage: "needs_you", needs: "turn ended", since: 5 } as const;
const STUCK = { stage: "needs_you", needs: "stuck", reason: "rate limit", since: 5 } as const;
const waiting = { activity: `${WAITING_ON}2 agents` };
const leadsOf = (all: InPlaced[]) => all.flatMap((p) => (p.kind === "lead" ? [p] : []));
/** The room of `leads` just opened: every lead at the place it wants. */
const room = (...leads: Lead[]) => {
  const h = house("alpha", leads);
  return interior(h, new Map(), leadsAfter(new Map(), h, 0));
};

describe("interior, for leads", () => {
  test("each_lead_stands_at_its_seat_with_its_place_and_facing_and_a_lead_with_no_seat_is_not_placed", () => {
    const h = house("alpha", [lead("a1", { plan: true }), lead("a2", waiting), lead("a3")]);
    const [a1, a2, a3] = leadsOf(interior(h, new Map(), leadsAfter(new Map(), h, 0)));
    expect([a1.place, a2.place, a3.place]).toEqual(["table", "watch", "desk"]);
    expect(a1.at).toEqual(leadPlaceAt("table", 0, 0).at);
    expect(a2.at).toEqual(leadPlaceAt("watch", 0, 1).at);
    expect(a3).toMatchObject({ at: leadSpot(2), facing: 0 });
    expect(leadsOf(interior(h, new Map(), new Map()))).toEqual([]);
  });

  test("a_leads_pose_and_colour_are_as_before_wherever_it_stands", () => {
    const [a1, a2] = leadsOf(room(lead("a1", { ...STUCK, plan: true }), lead("a2", { ...RESTING })));
    expect([a1.pose, a2.pose]).toEqual(["stuck", "idle"]);
    expect(a1.colour).toBe(colourFor("alpha"));
  });
});

describe("interior, for a terminal-only lead", () => {
  test("its_places_and_its_subagents_are_the_same_as_an_unmarked_one_when_it_asks_or_is_stuck", () => {
    // The room does not change for a marked session: only the town's quiet and the list's words do.
    const kinds = [{ stage: "needs_you", needs: "question", since: 5 }, STUCK, RESTING, { stage: "working" }] as const;
    for (const over of kinds) {
      const sub = char("s1", { stage: "needs_you", needs: "plan", since: 6, role: "Plan" });
      const plain = house("alpha", [lead("a1", { ...over }, [sub]), lead("a2")]);
      const marked = house("alpha", [lead("a1", { ...over, terminalOnly: true }, [sub]), lead("a2")]);
      const places = (h: typeof plain) => interior(h, new Map(), leadsAfter(new Map(), h, 0));
      expect(places(marked)).toEqual(places(plain));
    }
  });
});

describe("interior, for a lead drawing", () => {
  const drawing = () => {
    const [before, after] = [house("alpha", [lead("a1", { phase: { phase: "Plan", at: 1 } })]), house("alpha", [lead("a1", { phase: { phase: "Build", at: 2 } })])];
    return { after, all: interior(after, new Map(), leadsAfter(leadsAfter(new Map(), before, 0), after, 1000)) };
  };

  test("a_lead_walking_to_the_board_or_drawing_stands_at_its_edge_facing_it_and_leaves_its_desk_behind", () => {
    const [a1] = leadsOf(drawing().all);
    expect(a1).toMatchObject({ place: "board", at: BOARD_EDGE, facing: Math.PI, pose: "work" });
    expect(deskSpots(drawing().all)).toEqual([{ x: leadSpot(0).x, z: leadSpot(0).z - DESK_BEHIND }]);
  });

  test("a_resting_lead_at_the_board_stands_and_leaves_no_stool", () => {
    const [before, after] = [house("alpha", [lead("a1", { ...RESTING, phase: { phase: "Plan", at: 1 } })]), house("alpha", [lead("a1", { ...RESTING, phase: { phase: "Build", at: 2 } })])];
    const all = interior(after, new Map(), leadsAfter(leadsAfter(new Map(), before, 0), after, 1000));
    expect(leadsOf(all)[0].place).toBe("board");
    expect(stoolSpots(all)).toEqual([]);
  });
});

describe("the desks and stools", () => {
  test("the_first_two_desks_stand_behind_the_front_desk_places_wherever_the_leads_stand", () => {
    // Catches a desk that follows its lead to the planning table or the watch spot, leaving the front empty.
    const desks = deskSpots(room(lead("a1", { plan: true }), lead("a2", waiting), lead("a3")));
    expect(desks).toEqual([0, 1].map((i) => ({ x: leadSpot(i).x, z: leadSpot(i).z - DESK_BEHIND })));
    expect(deskSpots(room(lead("a1")))).toEqual([{ x: leadSpot(0).x, z: leadSpot(0).z - DESK_BEHIND }]);
    expect(deskSpots(room())).toEqual([]);
  });

  test("a_resting_lead_at_its_desk_sits_on_a_stool_there_and_no_other_lead_does", () => {
    const all = room(lead("a1", RESTING), lead("a2"), lead("a3", { ...STUCK }), lead("a4", { stage: "done" }));
    expect(stoolSpots(all)).toEqual([leadSpot(0), leadSpot(3)]);
    expect(leadsOf(all).map(sitsAt)).toEqual([true, false, false, true]);
  });

  test("a_resting_lead_that_stands_elsewhere_stands_at_rest_with_no_stool", () => {
    // A lead rests where it was: at the planning table or the watch spot it stands.
    const [working, resting] = [house("alpha", [lead("a1", { plan: true }), lead("a2", waiting)]), house("alpha", [lead("a1", { ...RESTING, plan: true }), lead("a2", RESTING)])];
    const seats = leadsAfter(leadsAfter(new Map(), working, 0), resting, 1000);
    expect(leadsOf(interior(resting, new Map(), seats)).map((l) => [l.place, l.pose])).toEqual([["table", "idle"], ["watch", "idle"]]);
    expect(stoolSpots(interior(resting, new Map(), seats))).toEqual([]);
  });

  test("the_stool_is_drawn_at_the_leads_place_only_while_it_sits", () => {
    const [base, stooled] = [roomParts("#abc", [], []), roomParts("#abc", [], [leadSpot(0)])];
    const near = (parts: typeof base) => parts.filter((part) => Math.hypot(part.matrix.elements[12] - leadSpot(0).x, part.matrix.elements[14] - leadSpot(0).z) < 0.2);
    expect(stooled.length).toBe(base.length + 4);
    expect(near(base)).toHaveLength(0);
    expect(near(stooled)).toHaveLength(4);
    expect(Math.max(...near(stooled).map((part) => part.matrix.elements[13]))).toBeLessThanOrEqual(SEAT);
  });
});

describe("what the room's list says of a lead", () => {
  test("each_place_has_its_words_and_a_resting_lead_at_its_desk_says_so", () => {
    expect(placeWords({ place: "desk", pose: "work" })).toBe("at its desk");
    expect(placeWords({ place: "desk", pose: "idle" })).toBe("resting at its desk");
    expect(placeWords({ place: "desk", pose: "queue" })).toBe("at its desk");
    expect(placeWords({ place: "desk", pose: "stuck" })).toBe("at its desk");
    expect(placeWords({ place: "watch", pose: "work" })).toBe("at the watch spot");
    expect(placeWords({ place: "table", pose: "work" })).toBe("at the planning table");
    expect(placeWords({ place: "watch", pose: "idle" })).toBe("at the watch spot");
    expect(placeWords({ place: "board", pose: "work" })).toBe("at the board");
    expect(placeWords({ place: "board", pose: "idle" })).toBe("at the board");
  });
});
