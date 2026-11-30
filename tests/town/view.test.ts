import { describe, expect, test } from "vitest";
import { Vector3 } from "three";
import { house, lead, of, town } from "./fixtures.ts";
import { layout } from "../../web/src/town/layout.ts";
import { groundHeight } from "../../web/src/town/island.ts";
import { boundsOf, FOCUS, groundDistance, hazeFor, viewOf } from "../../web/src/town/view.ts";

const twelve = layout(town(Array.from({ length: 12 }, (_, i) => house(`p${i}`, [lead(`l${i}`)]))), [], 0, false);
/** The camera on the twelve-house town in a `width` by `height` window, and how far from it the ground in its middle is. */
const seen = (width: number, height: number) => {
  const { camera } = viewOf(boundsOf(twelve), width / height);
  return { camera, distance: groundDistance(camera.position.y, camera.getWorldDirection(new Vector3()).y) };
};

describe("the default view", () => {
  test("every_house_of_twelve_and_its_front_yard_lies_in_the_sharp_band", () => {
    // Catches a tilt-shift that blurs the houses at the village's near end.
    const { camera } = seen(1440, 900);
    for (const b of of(twelve, "building")) {
      for (const [dx, up, dz] of [[-2, 0, -2], [2, 0, -2], [-2, 0, 3], [2, 0, 3], [0, 3, 0]]) {
        const p = new Vector3(b.at.x + dx, groundHeight(b.at.x, b.at.z) + up, b.at.z + dz).project(camera);
        expect(Math.abs((p.y + 1) / 2 - FOCUS.middle), `${b.cwd} at ${dx}, ${up}, ${dz}`).toBeLessThanOrEqual(FOCUS.band);
      }
    }
  });

  test("the_village_is_as_clear_of_haze_in_a_narrow_window_as_in_a_wide_one", () => {
    // Catches a fixed haze, which swallows the island when a narrow window puts the camera far away.
    const hazeAt = ({ distance }: { distance: number }) => {
      const [near, far] = hazeFor(distance);
      return (distance - near) / (far - near);
    };
    const wide = seen(1440, 900);
    const narrow = seen(390, 844);
    expect(narrow.distance).toBeGreaterThan(wide.distance * 1.5);
    expect(hazeAt(narrow)).toBeCloseTo(hazeAt(wide));
    expect(hazeAt(wide)).toBeLessThan(0);
  });
});
