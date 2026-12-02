# The town's frame targets and the frame-time benchmark

The town is a WebGL canvas (`src/town/`) at the screen's pixel ratio, up to 2. On a Retina Mac that is four times the
pixels of a ratio of 1, so a change to how the town draws is checked there, not only at 1.

## Frame targets

The frame pace (`src/town/pace.ts`) asks for 30 frames a second when calm, 60 while someone walks, the camera eases or
the pointer is on the town, and 0 while the window is hidden. A frame has 33 ms at 30 and 16.7 ms at 60. The targets are
the GPU's time to draw one frame of a busy town, in Chromium on the Mac's GPU (ANGLE Metal), in a 1440x900 window:

| Pixel ratio | GPU frame time, median | GPU frame time, p95 |
|---|---|---|
| 2 | at most 16.7 ms | at most 25 ms |
| 1 | at most 12 ms | at most 16.7 ms |

At both ratios the town also reaches its pace: at least 27 frames a second calm (90% of 30) and 54 with the pointer
moving (90% of 60). The source is `docs/specs/town-speed.md`.

## The frame budget

Time depends on the machine, so `npm test` and CI hold the town to a budget it counts instead: the work each drawn frame
of the busy town asks of the GPU at a pixel ratio of 2, in a 1440x900 window, calm and with the pointer moving
(`tests/e2e/frame-budget.spec.ts`). It wraps the GL context from outside the page, as the frame-pace test does.

| Budget | Limit | The town today |
|---|---|---|
| Full-window passes, each weighted by its framebuffer's samples per pixel | at most 5 | 4: the scene, the tilt-shift across and down, the output |
| Multisampled targets larger than a quarter of the canvas | none | none |
| Draw calls | at most 239 (the busy town's 209 plus 30) | 207 |

The canvas counts as one sample, and the shadow map, a fixed square, is not a full-window pass. A failure names the
budget it went over and the counted value.

## The benchmark

    npm run bench:frames

It is a browser test of its own (`tests/bench/frame-time.spec.ts`, config `playwright.bench.config.ts`). `npm test` and CI
never run it. Run it before a PR that changes how the town draws, on a quiet Mac on mains power, one run at a time:

    caffeinate -is npm run bench:frames

The numbers go in the PR. It opens the busy town (`tests/e2e/busy-town.ts`: twelve houses, an ask, a line of three, a
burning house and a parcel pile) at a pixel ratio of 1 and then 2, lets the camera settle, then:

1. counts the frames drawn over 8 s calm and over 5 s with the pointer moving over the town;
2. times about 300 drawn frames with the pointer moving: after each, it waits for the GPU to finish (reads one pixel back)
   and takes that wait as the frame's GPU time, and counts the draw calls the frame made.

It measures from outside the page, by wrapping `requestAnimationFrame` and the GL context's draw calls, so no timing code
ships in the product. For each ratio it prints the median and p95 GPU time, the frames a second calm and moving, and the
draw calls a frame (median and max), each against its target as met or MISSED, and it exits non-zero when one is missed,
naming which.
