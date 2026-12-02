# The town, smooth on a Retina screen

Status: ready-for-agent
Serves: GOAL.md, "You want to open it: at least once a day you open it without needing to,
because it's a pleasant place to be", and the five-day test behind "Answers go through Funtown",
which can't start while the town lags.

## Problem Statement

On my Mac (Apple M3, built-in Retina screen) the town draws about 13 frames a second. It feels
laggy whether something moves or not, so I don't want to keep it open, and the five-day test can't
start.

The town was checked when the new look was built, and it met its targets: 30 frames a second
when calm and 60 while someone walks. But that check ran in a headless browser at a pixel ratio
of 1. My screen has a pixel ratio of 2, so the canvas holds four times the pixels, and nothing
measured that.

The cause is measured (local notes, 2026-12-02): the post passes at Retina size. A 4x multisampled
half-float target (each pixel drawn 4 times, with 16-bit colour) plus four tilt-shift blur passes
take about 70 ms of GPU work a frame. A frame has 33 ms at 30 frames a second and 17 ms at 60.
JavaScript (1 to 5 ms a frame), the server's stream and the town's size are not the cause, and
the shadow map makes no difference.

## Solution

The town looks as it does today and draws at its full pace on a Retina screen:

1. **Multisampling off** in the town's post passes. At a pixel ratio of 2 the edges look the same.
2. **The half-float target stays.** An 8-bit target was tried and left visible steps (banding) in
   the dark night sea.
3. **Two tilt-shift passes in place of four**, one across and one down, each blurring further, so
   that the sharp band and the softness above and below it look as they do today.
4. **The pixel ratio stays at the screen's**, so the town stays as sharp as it is.

I tried six variants on my own town, read-only, and picked this one (F). Measured headless at a
pixel ratio of 2, it takes about 13 ms of GPU work a frame, against 70 ms today.

Two checks keep it smooth:

- **A frame budget in the test suite:** a deterministic test that counts the work each frame asks
  of the GPU (full-window passes, the samples per pixel, draw calls) at a pixel ratio of 2. It runs
  on every push, so it never depends on the machine's speed. The four times multisampled target
  fails it, as would an extra full-window pass.
- **A frame-time benchmark on my Mac:** GPU frame time as a median and a p95 (the time 95% of
  frames come in under) over a few hundred frames, at pixel ratios of 1 and 2, run before a PR
  that changes how the town draws. The numbers go in the PR.

## User Stories

1. As a user on a Retina Mac, I want the town to draw at 30 frames a second when calm, as the
   new-look spec promises, so that it doesn't feel stuck.
2. As a user on a Retina Mac, I want the town to draw at 60 frames a second while someone walks or
   the camera eases, so that movement looks smooth.
3. As a user, I want moving the pointer over the town to bring 60 frames a second with no stutter,
   so that hover plates and clicks feel instant.
4. As a user, I want the town to look as it does today, so that the speed costs nothing I can see.
5. As a user, I want the edges of roofs, stairs and folk to look clean at a pixel ratio of 2 without
   multisampling, so that nothing looks jagged on my screen.
6. As a user, I want the night sky, the dark sea and the fog to stay smooth gradients with no
   visible steps, so that night looks as good as day.
7. As a user, I want the tilt-shift's sharp band where it is today, with the castle and the
   village sharp, so that the framing I approved stays.
8. As a user, I want the blur above and below the sharp band as soft as today, so that the toy
   look stays.
9. As a user, I want the town to stay as sharp as my screen allows, so that it doesn't look blurry
   on Retina.
10. As a user on a screen with a pixel ratio of 1, I want the town at least as smooth as today, so
    that an external monitor isn't slower.
11. As a user, I want day, dawn, dusk and night all to draw at the same pace, so that the hour never
    makes the town lag.
12. As a user, I want a house's classroom to draw at full pace at a pixel ratio of 2, so that going
    inside doesn't lag.
13. As a user, I want the town to stay smooth with my real sessions running, so that it holds up on
    a working day.
14. As a user, I want the town to stay smooth while a terminal, a card or the work view is open
    over it, so that the page never stutters when I answer.
15. As a user, I want a hidden window to draw nothing, as today, so that speed costs no power when
    I'm not looking.
16. As a user, I want the shadows, the sea, the sky, the ink outline and the lamps' glow as they
    are, so that the new look is kept whole.
17. As a user, I want a window resize to stay as quick as today, so that moving the window around
    doesn't stall the town.
18. As the developer, I want a test that fails when a change makes each frame ask much more of the
    GPU at a pixel ratio of 2, so that this lag can't come back unseen.
19. As the developer, I want that test to count work rather than time it, so that it passes or
    fails the same way on any machine, CI included.
20. As the developer, I want the frame-budget test to name which budget a frame went over (passes,
    samples or draw calls), so that a failure points at its cause.
21. As the developer, I want a benchmark that reports GPU frame time as a median and a p95 at pixel
    ratios of 1 and 2, so that I can compare a change's cost with numbers.
22. As the developer, I want the benchmark to run on a town like a busy day (twelve houses, an ask,
    a line of three, a burning house, a parcel pile), so that its numbers hold for real use.
23. As the developer, I want the benchmark to say whether each number meets its target, so that I
    don't read raw numbers against a list.
24. As the developer, I want the benchmark kept apart from the test suite, so that `npm test` stays
    deterministic and the benchmark runs only on a quiet Mac.
25. As the developer, I want the benchmark to measure from outside the product, so that no timing
    code ships in the page.
26. As the developer, I want the frame targets written down in this spec and the README, so that a
    later spec adding detail knows its budget.
27. As the developer, I want before and after numbers in the PR, so that the gain is on record.
28. As the user, I want a live check in a visible Chrome window with my real sessions, so that the
    fix is proven where I felt the lag.

## Implementation Decisions

- **The post chain:** the town's render target has no multisampling and keeps half-float colour.
  Beat: multisampling 2 (19 frames a second, still too slow); an 8-bit target (2 ms faster, but it
  bands at night).
- **The tilt-shift:** two separable passes, one across and one down, in place of two of each. Each
  pass blurs by about the square root of 2 times today's amount, which matches the width of two
  passes in a row, and the focus and band stay at the view's `FOCUS`. The shader itself stays as
  approved: only its pass count and amount change, so no new shader is added. Beat: no blur at all
  (it loses the approved look); keeping four passes (46 ms with multisampling and 17 ms without,
  for blur nobody could tell from two).
- **The pixel ratio** stays the canvas's default, the screen's up to 2. Beat: a cap at 1.5 (the
  fastest at 60 frames a second, but slightly softer on Retina; F is fast enough without it).
- **The frame pace** (30 calm, 60 moving, 0 hidden) is unchanged.
- **The classroom** draws without the town's post passes and keeps the canvas's own antialiasing.
  It is checked, not changed, unless the live check finds it over target.
- **Frame targets.** GPU time per frame, measured from outside the product by waiting for the GPU
  to finish after each drawn frame, in Chromium on the Mac's GPU (ANGLE Metal), with a 1440x900
  window and the benchmark's busy town:
  - pixel ratio 2: median at most 16.7 ms (a 60 fps frame), p95 at most 25 ms;
  - pixel ratio 1: median at most 12 ms, p95 at most 16.7 ms (one 60 fps frame);
  - at both, the frame pace's 30 and 60 frames a second are reached.
  The first ticket confirms these against the busy town before they are fixed in the README. If
  F can't meet them there, it stops and reports rather than loosening a target.
- **The frame budget** (deterministic), counted per drawn frame at a pixel ratio of 2 by wrapping
  the GL context from outside the product, as the frame-pace browser test already does:
  - full-window passes, each weighted by its samples per pixel, at most 5 (F has the scene pass,
    two blur passes and the output pass; today's chain counts 9 or more);
  - no multisampled target larger than a quarter of the canvas;
  - draw calls at most the new-look count plus a margin, fixed by the first ticket from the busy
    town's count (233 when the new look was measured).
  A failure names the budget it went over and the counted value.
- **The benchmark** is a browser test of its own, run by its own command and its own config,
  never by `npm test` or CI. It prints each number with its target and whether it met it, and
  fails when one is missed.
- The README of `web/` gains the frame targets, the budget and the benchmark's command.

## Testing Decisions

- A good test here checks what the page asks of the GPU or what the user would see, measured from
  outside the product, never the post chain's internals (pass objects, uniform values).
- **Seam: the town page in a real browser**, as `tests/e2e/pace.spec.ts` does. It counts frames by
  wrapping `requestAnimationFrame` and the GL context's draw calls. Prior art: that spec, and
  `tests/e2e/warm-up.ts` for the busy-town stub through `stubStream`.
  - The frame-budget test: a 1440x900 page at a device scale factor of 2, the busy town, a few
    seconds calm and a few with the pointer moving. It must fail on today's main (see it fail
    first) and pass with F.
  - The look: a screenshot of the island by day and by night at a pixel ratio of 2 is compared
    by eye with today's in the PR, not pinned in a test (pixel tests on a GPU differ between
    machines).
  - The pace tests stay as they are and must still pass.
- **The benchmark:** the same seam, timed. It is run once before the fix and once after, on a quiet
  Mac on mains power (`caffeinate -is`), one run at a time, and the PR carries both.
- **Live check, once at the end:** a visible Chrome window on the Retina screen with real
  sessions. The town by day and by night, the pointer moving, a lead walking, and a classroom,
  with frames a second read from outside the product by a throwaway script under `.scratch/`.
  Night and the classroom are looked at for banding and jagged edges.
- **Commands:** `npm test` (lint, build, Vitest, Playwright; the frame-budget test included); the
  benchmark by its own command, named in the `web/` README.

## Out of Scope

- Dragging the camera around the town (parked 2026-12-02).
- The frame pace's rule of 30 frames a second when calm.
- The 4096 shadow map: it made no measurable difference.
- Capping the pixel ratio, or a setting for quality.
- The terminal's and the work view's own speed.
- A new drawing stack or WebGPU.

## Further Notes

- The measurements, the six variants, the pictures (A as shipped and F, by day, by night and the
  night sea) and the scripts that took them are in `.scratch/town-speed/` (local only).
- GLOSSARY.md gains **frame budget** (the work a frame may ask of the GPU, counted) and **GPU
  frame time** (how long the GPU takes to finish one frame).
- After this spec is merged, the five-day test is next.
