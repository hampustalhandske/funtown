# web

The page: the town at `/` (`src/town/`, three.js through React Three Fiber) and the work view at `/work.html`, both
React, built by Vite into `dist/` and served by the server on 127.0.0.1:4777.

## Frame targets

The town is a WebGL canvas at the screen's pixel ratio, up to 2. On a Retina Mac that is four times the pixels of a
ratio of 1, so a change to how the town draws is checked there, not only at 1.

The frame pace (`src/town/pace.ts`) asks for 30 frames a second when calm, 60 while someone walks, the camera eases or
the pointer is on the town, and 0 while the window is hidden. A frame has 33 ms at 30 and 16.7 ms at 60. The targets are
the GPU's time to draw one frame of a busy town, by day (12:00) and by night (23:00, with the stars and the lamps' glow),
in Chromium on the Mac's GPU (ANGLE Metal), in a 1440x900 window:

| Pixel ratio | GPU frame time, median | GPU frame time, p95 |
|---|---|---|
| 2 | at most 16.7 ms | at most 25 ms |
| 1 | at most 12 ms | at most 16.7 ms |

At both ratios the town also reaches its pace: at least 28.5 frames a second calm and 57 with the pointer moving, 95%
of 30 and 60, as a rate counted over a few seconds of ticks lands just under the pace's own. Source: `docs/specs/town-speed.md`.

## The frame budget

Time depends on the machine, so `npm test` and CI hold the town to a budget it counts instead: the work each drawn frame
of the busy town asks of the GPU at a pixel ratio of 2, by day and by night, calm and with the pointer moving
(`tests/e2e/frame-budget.spec.ts`). It wraps the GL context from outside the page (`tests/e2e/frames.ts`).

| Budget | Limit | The town today |
|---|---|---|
| Full-window passes, each weighted by its framebuffer's samples per pixel | at most 5 | 4: the scene, the tilt-shift across and down, the output |
| Multisampled targets larger than a quarter of the canvas | none | none |
| Draw calls | at most 242 (the night's 212 plus 30) | 207 by day, 212 by night |

The canvas counts as one sample, and the shadow map, a fixed square, is not a full-window pass. A failure names the
budget it went over and the counted value, or the colour target drawn into whose size no wrapped call set.

## The benchmark

    npm run bench:frames

It is a browser test of its own (`tests/bench/frame-time.spec.ts`, config `playwright.bench.config.ts`). `npm test` and CI
never run it. Run it before a PR that changes how the town draws, on a quiet Mac on mains power, one run at a time:

    caffeinate -is npm run bench:frames

The numbers go in the PR. It opens the busy town (`tests/e2e/busy-town.ts`: twelve houses, an ask, a line of three, a
burning house, a signpost and a parcel pile) at a pixel ratio of 1 and then 2, each by day and by night (the page's clock pinned),
lets the camera settle, then:

1. counts the frames drawn over 8 s calm and over 5 s with the pointer moving over the town;
2. times about 300 drawn frames with the pointer moving: after each, it waits for the GPU to finish (reads one pixel back)
   and takes that wait as the frame's GPU time, and counts the draw calls the frame made.

It measures from outside the page, by wrapping the GL context, so no timing code ships in the product. For each ratio and
hour it prints the median and p95 GPU time, the frames a second calm and moving, and the draw calls a frame (median and
max), each against its target as met or MISSED, and it exits non-zero when one is missed, naming which.
