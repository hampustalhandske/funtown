import { describe, expect, test } from "vitest";
import { ACTIVE_MS, framePace, type Activity } from "../../web/src/town/pace.ts";

const NOW = 100_000;
/** A calm, visible, connected town at NOW, with `over` laid on top. */
const calm = (over: Partial<Activity> = {}): Activity => ({ now: NOW, hidden: false, lost: false, walking: false, easing: false, drawing: false, pointerAt: null, key: null, ...over });
/** A press of `name` `ago` milliseconds before NOW; `elsewhere` when a typing place, a pane or a card takes it. */
const press = (name: string, ago = 10, elsewhere = false) => ({ at: NOW - ago, name, elsewhere });

describe("the frame pace", () => {
  test("a_calm_town_draws_30_frames_a_second", () => {
    // Catches a calm town that burns a full 60 for nothing.
    expect(framePace(calm())).toBe(30);
  });

  test("a_hidden_window_and_a_lost_server_draw_nothing_whatever_else_is_going_on", () => {
    // Catches a hidden window drawing for a walker, and a lost town still drawing the camera easing.
    const busy = { walking: true, easing: true, pointerAt: NOW, key: press("Enter", 0) };
    expect(framePace(calm({ hidden: true }))).toBe(0);
    expect(framePace(calm({ lost: true }))).toBe(0);
    expect(framePace(calm({ hidden: true, ...busy }))).toBe(0);
    expect(framePace(calm({ lost: true, ...busy }))).toBe(0);
  });

  test("a_walker_or_the_camera_easing_draws_60", () => {
    expect(framePace(calm({ walking: true }))).toBe(60);
    expect(framePace(calm({ easing: true }))).toBe(60);
  });

  test("a_board_drawing_on_draws_60_and_a_hidden_window_or_lost_server_still_draws_nothing", () => {
    // Catches a drawn-on trail that stutters at the calm 30, and a hidden window drawing for it.
    expect(framePace(calm({ drawing: true }))).toBe(60);
    expect(framePace(calm({ drawing: true, hidden: true }))).toBe(0);
    expect(framePace(calm({ drawing: true, lost: true }))).toBe(0);
  });

  test("the_pointer_or_a_key_on_the_town_draws_60_for_a_short_while_and_then_the_town_calms", () => {
    // Catches a pointer that never lets go of 60, and one that lets go before the mouse has stopped.
    expect(framePace(calm({ pointerAt: NOW - 10 }))).toBe(60);
    expect(framePace(calm({ pointerAt: NOW - ACTIVE_MS + 1 }))).toBe(60);
    expect(framePace(calm({ pointerAt: NOW - ACTIVE_MS }))).toBe(30);
    for (const name of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Enter", " ", "Escape"]) {
      expect(framePace(calm({ key: press(name) })), name).toBe(60);
      expect(framePace(calm({ key: press(name, ACTIVE_MS) })), name).toBe(30);
    }
  });

  test("a_key_the_town_has_no_use_for_does_not_count_as_using_it", () => {
    // Catches a letter, a digit that picks on a card or a lone Shift holding the town at 60 frames.
    for (const name of ["a", "L", "1", "?", "Tab", "Shift", "Meta", "F5"]) expect(framePace(calm({ key: press(name) })), name).toBe(30);
  });

  test("the_towns_own_keys_do_not_count_when_a_terminal_a_text_box_a_pane_or_a_card_takes_them", () => {
    // Catches a terminal's typing, or the Enter that answers a card, holding the town at 60 frames.
    for (const name of ["Enter", " ", "ArrowUp", "Escape"]) expect(framePace(calm({ key: press(name, 10, true) })), name).toBe(30);
  });
});
