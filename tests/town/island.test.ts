import { describe, expect, test } from "vitest";
import { HILL, castleAt, onHill, onStair } from "../../web/src/town/hill.ts";
import { groundColour, groundHeight, landHeight, lotOf, LIGHTHOUSE, QUAY, SQUARE } from "../../web/src/town/island.ts";
import { LANES, laneLine } from "../../web/src/town/village.ts";

/** Whether a ground colour reads as grass: green above both red and blue. */
const grassy = ([r, g, b]: [number, number, number]) => g > r && g > b;

describe("the castle hill", () => {
  test("the_ground_on_the_stair_rises_sixteen_even_steps_from_its_foot_to_the_forecourt", () => {
    const heights: number[] = [];
    // Up the stair's middle line in small strides, from just inside its foot to a little way onto the forecourt.
    for (let w = HILL.stair.foot - 0.01; w >= HILL.edge - 1; w -= 0.02) {
      const h = groundHeight(...castleAt(0, w));
      if (heights.length === 0 || Math.abs(h - heights[heights.length - 1]) > 1e-9) heights.push(h);
    }
    const rises = heights.slice(1).map((h, i) => h - heights[i]);
    expect(rises).toHaveLength(16);
    for (const rise of rises) expect(rise).toBeCloseTo(0.24, 9);
    expect(heights[heights.length - 1]).toBeCloseTo(4.2, 9);
  });

  test("the_castle_hill_is_painted_grass_at_any_slope_while_a_steep_face_elsewhere_is_rock", () => {
    const hill: [number, number][] = [];
    const meadow: [number, number][] = [];
    for (let z = -24; z <= 6; z += 0.75) {
      for (let x = -24; x <= 24; x += 0.75) {
        if (landHeight(x, z) > 0.3) (onHill(x, z) ? hill : meadow).push([x, z]);
      }
    }
    expect(hill.length).toBeGreaterThan(100);
    // Upright to a cliff: every slope on the hill stays green.
    for (const up of [1, 0.85, 0.7, 0.5, 0.3]) {
      for (const [x, z] of hill) expect(grassy(groundColour(x, z, groundHeight(x, z), up)), `(${x}, ${z}) at up ${up}`).toBe(true);
    }
    // The same cliff off the hill is bare rock somewhere.
    expect(meadow.some(([x, z]) => !grassy(groundColour(x, z, landHeight(x, z), 0.5)))).toBe(true);
  });
});

/** What the ring needs of a lot, as a reason for the first thing it breaks, or null when it is open. */
function ringFault({ x, z }: { x: number; z: number }): string | null {
  const h = landHeight(x, z);
  if (h < 0.3 || h > 2) return `ground ${h.toFixed(2)} is not dry meadow`;
  if (onHill(x, z) || onStair(x, z)) return "on the castle hill or the stair";
  if (Math.hypot(x - SQUARE.x, z - SQUARE.z) < SQUARE.radius + 2.6) return "too near the square";
  if (x > QUAY.from.x - 1.5 && x < QUAY.to.x + 1.5 && z > QUAY.from.z - 1.5) return "on the quay";
  if (Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 3.2) return "by the lighthouse";
  for (const lane of LANES) if (laneLine(lane, 120).some((p) => Math.hypot(p.x - x, p.z - z) < 2)) return "on a lane";
  for (const r of [1.4, 2.2]) {
    for (let a = 0; a < 360; a += 22.5) {
      const [px, pz] = [x + r * Math.cos((a * Math.PI) / 180), z + r * Math.sin((a * Math.PI) / 180)];
      if (landHeight(px, pz) < 0.2 || onHill(px, pz) || onStair(px, pz)) return `wet or steep ground ${r} away at ${a} degrees`;
    }
  }
  return null;
}

describe("the lots", () => {
  /** How far apart each of the first twelve lots must stand from every lot before it. */
  const GAPS = [8, 8, 8, 8, 8, 8, 7.5, 7.5, 6.5, 5.5, 4.5, 4.5];

  /** The least distance from lot `k` to any lot before it. */
  const nearestBefore = (k: number) => {
    let nearest = Infinity;
    for (let j = 0; j < k; j++) nearest = Math.min(nearest, Math.hypot(lotOf(j).x - lotOf(k).x, lotOf(j).z - lotOf(k).z));
    return nearest;
  };

  test("the_first_twelve_lots_each_stand_their_gap_from_every_lot_before_them", () => {
    for (let k = 1; k < GAPS.length; k++) expect(nearestBefore(k), `lot ${k}`).toBeGreaterThanOrEqual(GAPS[k]);
  });

  /** Lots 12 to 28: today's island, where the fallback rows' first pass (2.6 apart) runs out; lot 29 stands 2.55 from lot 8. */
  const FIRST_PASS = 17;

  test("the_fallback_rows_first_pass_stands_at_least_2_6_from_every_lot_before_it", () => {
    for (let k = GAPS.length; k < GAPS.length + FIRST_PASS; k++) expect(nearestBefore(k), `lot ${k}`).toBeGreaterThanOrEqual(2.6 - 1e-9);
  });

  test("the_first_twelve_lots_each_stand_on_open_ground_clear_of_the_square_quay_lighthouse_and_lanes", () => {
    for (let k = 0; k < GAPS.length; k++) expect(ringFault(lotOf(k)), `lot ${k}`).toBeNull();
  });

  test("the_lots_past_twelve_stand_on_open_meadow", () => {
    for (let k = GAPS.length; k < 40; k++) {
      const { x, z } = lotOf(k);
      const h = landHeight(x, z);
      expect(h, `lot ${k}`).toBeGreaterThanOrEqual(0.3);
      expect(h, `lot ${k}`).toBeLessThanOrEqual(2);
      expect(onHill(x, z) || onStair(x, z), `lot ${k}`).toBe(false);
    }
  });
});
