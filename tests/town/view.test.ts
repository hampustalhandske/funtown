import { describe, expect, test } from "vitest";
import { Vector3 } from "three";
import { house, lead, of, town } from "./fixtures.ts";
import { layout } from "../../web/src/town/layout.ts";
import { groundHeight } from "../../web/src/town/island.ts";
import { boardView, boundsOf, FOCUS, groundDistance, hazeFor, kingsView, viewOf } from "../../web/src/town/view.ts";
import { BOARD, BOARD_HEIGHT, BOARD_SIZE } from "../../web/src/town/interior.ts";
import { faceToWorld } from "../../web/src/town/board-pieces.ts";
import { FACE } from "../../web/src/town/trail.ts";
import { SMALLEST_WORD } from "../../web/src/town/board-press.ts";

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

describe("the king's place", () => {
  /** Where the board's face and its frame, the ledge at its foot included, land in a `width` by `height` window, in pixels from its left and top. */
  const onScreen = (width: number, height: number, halfWidth: number, halfHeight: number, middle = BOARD_HEIGHT) => {
    const { camera } = kingsView(width / height);
    const px = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const v = new Vector3(BOARD.x + sx * halfWidth, middle + sy * halfHeight, BOARD.z).project(camera);
      return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
    });
    const [xs, ys] = [px.map((p) => p.x), px.map((p) => p.y)];
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };

  test("the_board_is_630_px_wide_at_its_foot_in_a_1440_by_900_window_where_the_room_needs_no_step_back", () => {
    // Catches a view fitted to the room, one too near or too far to read the board from the back, and a 1440 by 900 window
    // stepped back for the stations, which all fit there from the king's own place.
    const face = onScreen(1440, 900, BOARD_SIZE.width / 2, BOARD_SIZE.height / 2);
    expect(face.right - face.left).toBeCloseTo(629.92, 1);
  });

  test("a_narrow_window_steps_back_until_the_board_and_its_ledge_fit_with_a_margin", () => {
    // Catches a fixed camera that cuts the board off in a narrow or a tall window.
    for (const [w, h] of [[900, 900], [600, 800], [390, 844]]) {
      const all = onScreen(w, h, BOARD_SIZE.width / 2 + 0.13, BOARD_SIZE.height / 2 + 0.6);
      expect(all.left, `${w} by ${h}`).toBeGreaterThan(0.02 * w);
      expect(all.right, `${w} by ${h}`).toBeLessThan(0.98 * w);
      expect(all.top, `${w} by ${h}`).toBeGreaterThan(0.02 * h);
      expect(all.bottom, `${w} by ${h}`).toBeLessThan(0.98 * h);
    }
  });
});

describe("the board view", () => {
  /** A face point (the trail model's pixels) in a `width` by `height` window seen from the board view, in pixels from its left and top. */
  const screen = (width: number, height: number, x: number, y: number) => {
    const { camera } = boardView(width / height);
    const [wx, wy, wz] = faceToWorld({ x, y });
    const v = new Vector3(wx, wy, wz).project(camera);
    return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
  };

  test("the_board_is_about_1280_px_wide_in_a_1440_by_900_window", () => {
    // Catches a close-up as far as the prototype's (about 1,100 px), where a 24 px canvas word is under 15 px on screen.
    const width = screen(1440, 900, FACE.width, FACE.height / 2).x - screen(1440, 900, 0, FACE.height / 2).x;
    expect(width).toBeGreaterThan(1280 * 0.97);
    expect(width).toBeLessThan(1280 * 1.1);
  });

  test("the_smallest_pressed_word_is_at_least_15_px_tall_anywhere_in_the_words_area_at_1440_by_900", () => {
    // Catches a view too far back or too slanted to read the smallest words (24 canvas px) comfortably.
    for (const [x, y] of [[70, 600], [70, 920], [1000, 760], [1978, 600], [1978, 920]]) {
      const [top, bottom] = [screen(1440, 900, x, y), screen(1440, 900, x, y + SMALLEST_WORD)];
      expect(bottom.y - top.y, `at ${x}, ${y}`).toBeGreaterThanOrEqual(15);
    }
  });

  test("a_narrow_window_steps_back_until_the_board_and_its_ledge_fit", () => {
    // Catches a close-up that cuts the board off in a narrow or a tall window.
    for (const [w, h] of [[900, 900], [600, 800], [390, 844]]) {
      const [a, b] = [screen(w, h, 0, 0), screen(w, h, FACE.width, FACE.height)];
      expect(a.x, `${w} by ${h}`).toBeGreaterThan(0);
      expect(b.x, `${w} by ${h}`).toBeLessThan(w);
      expect(a.y, `${w} by ${h}`).toBeGreaterThan(0);
      expect(b.y, `${w} by ${h}`).toBeLessThan(h);
    }
  });
});
