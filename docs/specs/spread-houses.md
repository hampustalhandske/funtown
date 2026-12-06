# Spread the houses out

Status: ready-for-agent
Serves: GOAL.md's Look ("the island has a real landscape") and the Glance's "a long wait shows in
how a character stands": each house's doorway, where its parcels, resting leads and stuck folk
stand, gets its own ground. It is my own need: "the houses are spread out. Because now they are
to narrow".

## Problem Statement

The houses stand too close together. At five projects the tightest two are 3.7 apart and the
average is 4.9; at twelve the east four are 3.3 to 3.7 apart. A house's work spots reach 4.6
from its middle, so the folk of two close houses share ground, and I can't tell at a glance
whose doorstep a parcel or a stuck character is on. The south lane runs under Funtown's own
house. The town looks crowded round the square while open meadow lies empty further out.

## Solution

The first twelve lots move onto a wider ring round the square, on today's island. In house
order, each lot is the open spot nearest the square that stands at least 8 from every lot before
it; when no such spot is left, the gap drops by 0.5 and the next lots fill in between. At five
houses the tightest gap is 8.1 and the average 8.6; at twelve every house is at least 4.5 from
the next. Each house faces the harbour nearer it, with a small turn of its own. The island, the
lanes, the groves, the square, the quay, the cove, the castle and the camera stay as they are.
Past the twelfth lot, today's fallback rows go on as now.

Every house gets a new lot once when this ships (Funtown's own moves from west of the square to
east of it, by the pier). After that a house keeps its lot while the set of projects stays the
same, as today.

## User Stories

1. As a user, I want the houses spread out round the square, so that the village no longer
   looks crowded.
2. As a user, I want my first six houses at least 8 apart, so that each house and its folk have
   their own ground.
3. As a user, I want every house among the first twelve at least 4.5 from every other, so that
   even a full village never crowds as it does today (3.3).
4. As a user, I want the lots laid nearest the square first, so that a small town stays close to
   the castle's stair and the walks stay short.
5. As a user, I want a new house to fill in between the others once the ring has no room at the
   gap, so that the island does not have to grow for houses seven to twelve.
6. As a user, I want no house on a lane, on the square's edge, on the quay or by the lighthouse,
   so that the paths, the square and the harbour stay open.
7. As a user, I want each house on dry meadow with dry ground all round it, off the castle hill
   and the stair, so that a house never stands on the shore or a slope.
8. As a user, I want each house to face the harbour nearer it, with a small turn of its own, so
   that the village faces the water and never looks like a grid.
9. As a user, I want a house's door to have stepping stones to the nearest lane or the square,
   as today, so that every house is joined to the village.
10. As a user, I want the island, the lanes, the groves, the quay, the cove and the castle to
    stay as they are, so that the town I know keeps its shape.
11. As a user, I want the default view to show the whole village at about today's size, so that
    spreading the houses does not shrink what I see.
12. As a user, I want trees to stay clear of every house and door, as today, so that no tree
    hides a house or a character; a house on a grove's edge takes only the trees near it.
13. As a user, I want a house to keep its lot while my set of projects stays the same, so that
    I learn where each project lives.
14. As a user, I want houses past the twelfth to go on the open meadow as they do today, so that
    a thirteenth project still gets a house.
15. As a user, I want a character's walk from any house to the stair's foot to stay on land and
    follow the lanes and the square, so that the longer walks still look like real paths.
16. As a user, I want the longest walk from a house to the castle no longer than today's at
    twelve houses, so that an ask never takes much longer to reach the table.
17. As a user, I want the town to draw no more than it does today (the same draw calls, about
    1,000 more triangles), so that it stays smooth on my Retina Mac.
18. As a user, I want each house's work spots, doorway, parcels, resting leads and stuck folk
    to stand on its own ground, nearer its own house than any other, so that I can tell whose
    they are at a glance.
19. As a user, I want the house flag to fly over its own roof on every lot, so that it never
    names a neighbour.
20. As a developer, I want the lots as a fixed list with a test that each keeps its gap and
    stands on open ground, so that a later change to the island or the lanes that breaks the
    ring fails a test.
21. As a developer, I want working out a walk's route to cost a few milliseconds at most, so
    that the walk tests stay well inside Vitest's 5 s limit on a loaded machine and a busy
    state change never stalls a frame.

## Implementation Decisions

- **The lots (the island module):** the named list holds the twelve ring lots, in house order:
  `[9, 1.75], [0, 5.75], [-5.5, -1.75], [16, 5.75], [17.25, -2.25], [-13.5, -0.5], [-7.5, 5.5],
  [-2.25, 13], [-10.25, -6.25], [-17.75, 3], [-3.25, 2.5], [11.5, 5.5]`, laid at the gaps 8 (the
  first six), 7.5, 7.5, 6.5, 5.5, 4.5, 4.5. These are the lots of decision 17, found again by the
  prototype's rule on a quarter-unit grid; decision 17 printed them rounded to a tenth, which
  leaves lot 6 at 7.47 and lot 11 at 4.47 from an earlier lot and lot 1 with wet ground (0.18)
  within 2.2. The fixed list beat deriving the lots from the rule at load: the same lots, no
  grid scan of the island on every page load, and decision 17 allows either.
- **The ring rule, as the test holds it.** A ring lot is open when it is dry meadow (ground 0.3
  to 2 high), off the castle hill and the stair, at least 2.6 beyond the square's edge, clear of
  the quay by 1.5, of the lighthouse by 3.2 and of every lane's middle line by 2.0, with ground
  at least 0.2 high and off the hill and the stair everywhere 1.4 and 2.2 round it. Lot k stands
  at least its gap from every lot before it.
- **Past the twelfth lot:** the fallback rows go on as today (row by row from the back of the
  island at a spacing of 2.6, halving when one runs out), now after twelve named lots instead of
  twenty-five. The thirteen hand-set lots past twelve go: decision 17 says the fallback rows come
  after the ring.
- **Facing (the houses module):** every lot faces the nearer of the two harbours (the cove's
  middle and the west lobe's inner shore) with the turn from its index that the fallback lots
  have today. The twelve hand-set aims go. A turn per lot by hand beat nothing: the prototype's
  b-ring take used exactly this rule for all twelve, and it is what the user picked.
- **What stays:** the island's shape, the lanes, the groves, the square, the quay, the cove, the
  lighthouse, the castle, the doors' stepping stones, the trees' clearance rule, the work spots'
  rule and the camera's fit. No new part kind, shader, word or draw call.
- **A cheaper route (the walk module):** working out a walk's route sampled the ground every
  quarter unit along the straight way and all 24 ways in by the lanes, for every route, and
  looked up the stand-on height of each sample, which it never used. It costs about 6 ms a route
  on a quiet Mac and 19 ms on a loaded one; the walk tests' "stays on land" case runs 120 routes
  and came within a 3x slowdown of Vitest's 5 s limit. The route now looks at the ways shortest
  first and stops at the first that stays dry, and samples only the terrain's height. It gives
  the same route as before for every start and end. Beat: testing fewer lots (it hides the cost
  instead of removing it, and a walk is worked out in the page on every state change); raising
  the timeout (never).
- **Docs on this branch:** GLOSSARY gains Lot and The ring; the new-look spec's stories 8 and
  11 and its Lots line change as decision 17 words them; CLAUDE.md's Map entry for the houses
  module ("facing per lot") says each lot faces its nearer harbour; one CHANGELOG line.
- **Seams, taken on recommendation:** the existing pure seams only, the island's `lotOf`, the
  houses' `facingOf` and `doorOf`, `layout`, `treesFor` and the walk's `routeOf`; no new seam.
  Why: every rule here is a pure function of a house's index, so the highest seam is the one
  the town's own tests already use.

## Testing Decisions

- A good test here checks what I would see: where the houses stand, how far apart, which way
  they face, that walks stay on land, never how a module stores its lots.
- **The ring (island tests):** each of the first twelve lots stands at least its gap from every
  lot before it (8 for the first six, then 7.5, 7.5, 6.5, 5.5, 4.5, 4.5), and each is open by the
  ring rule above; the lots past twelve stand on open meadow, and the fallback rows' first pass
  (17 lots today, pinned in the test) stands each at least 2.6 from every lot before it.
- **Facing (houses tests):** the existing test that every house on the first lots and the
  fallback rows looks toward its nearer harbour, and that no two of the first 25 share a turn,
  hold for the new lots; the flag, door, chimney and tree tests run on the new lots unchanged.
- **Own ground (layout tests):** the existing crowded-town tests (every character on land
  inside its own lot, no two hit boxes overlapping, every house of a big town on its own lot off
  the stair, the square and the castle hill) hold on the new lots.
- **Walks (walk tests):** the existing route tests, all 40 lots, at Vitest's default timeout.
  The cheaper route changes no behaviour, so no new test fails first for it: the existing route
  tests hold its behaviour, and a timing of the route tests before and after goes in the PR
  report (a test on time would be flaky).
- **Browser tests:** the town's existing Playwright specs (houses, village, walk, parcels, the
  frame budget) run on the new lots; the frame budget's draw calls stay at 207 by day and 212 by
  night.
- Prior art: `tests/town/houses.test.ts`, `tests/town/walk.test.ts`, `tests/town/layout.test.ts`.
- Commands: `npx vitest run tests/town` for the town's own tests; `npm test` for the full suite.

### Live checks (on my Mac, after merge)

1. **The town at five and twelve houses.** Open Funtown with my projects: the houses stand on a
   loose ring round the square, the closest two about 8 apart, none on a lane, each facing the
   water. A busy town of five and of twelve houses, drawn headless to PNG, is attached to the PR
   report for a first look.
2. **Frame time, on a quiet Mac.** Run `uptime` first; go on only with a load average under 1.5,
   on mains power, nothing else running. Then `caffeinate -is npm run bench:frames`. Expected:
   every target met (ratio 2: median at most 16.7 ms, p95 at most 25 ms; ratio 1: median at
   most 12 ms, p95 at most 16.7 ms), draw calls 207 by day and 212 by night as today, and GPU
   times close to main's (about 14 ms at a ratio of 2 and 10.9 ms at 1, from the town-speed
   change).
3. **The longest walk.** In a town of twelve, a lead of the house furthest from the stair (the
   west hamlet's) asks: it walks from its door by the west lane and the square to the stair's
   foot and up, never over the water, in about 9 s (about 22 units at 2.4 a second), no longer
   than today's longest.

## Out of Scope

- Growing the island (take B+, every house 8 apart) if the town passes about nine projects and
  feels tight; decision 17 names it as the next step, and the user chose not to plan it now.
- Houses that grow, and the town hall that levels up (parked).
- Lots saved per project: lots by house order stand.
- Moving the lanes, groves, lighthouse or the camera.
- The Yard's step board and cart by each door, which the prototype drew for scale.

## Further Notes

- Source: decision 17 ("Spread the houses out"), whose three picks are the user's: take B, the
  wider ring; the gap 8; fill in between past six. Decision 10's "The user's words" gives the
  need.
- From the prototype: +0 draw calls and about +1k triangles; the camera's fit is 103% of today's
  size at five houses and 100% at twelve; the average walk from a door to the stair's foot goes
  from 7.4 to 9.5 units at five (about 0.9 s more) and from 11.3 to 12.8 at twelve, the longest
  about the same; seven fewer trees at twelve (28, today 35). Frame time was not measured then.
- Binding lines: none change. ADR: none.
