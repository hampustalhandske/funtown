# The Yard: workers at their stations

Status: ready-for-agent
Serves: GOAL.md's Yard: "the work is visible as work ... the agents it sends out move between the
jobs they're doing ... Movement only shows what the agents already report, so it never costs a
token".

## Problem Statement

When I walk into a house, its helpers sit at student desks in rows facing the board, whatever they
are doing. An explorer reading the codebase, a test-writer and a reviewer look the same, and an
implementer that switches from tests to code doesn't move. Outside, every working lead and helper
stands in front of its house, so a busy town is a crowd of figures that need nothing from me, and
the few that do (an asker, a stuck one) are harder to pick out. A stuck character shows circling
stars in the town and dizzy stars in the room, while the menu bar already draws a stop sign. The
room is also expensive: it draws about 208 calls with clay meshes and outlines, where the same
room drawn as the town's instanced parts drew 38 in the prototype.

## Solution

The house's room becomes the Yard: its helpers sit on stools at five stations along the walls and
move between them as their work changes, and the town stops showing anyone at work.

- **Five stations, along the walls,** so the aisle from the king's place to the board stays
  clear: the planning table, the bench and the test bench on the right wall, inspection and the
  bookshelf on the left wall behind the leads. Each has its furniture and three stools.
- **Who sits where** comes from a worker's agent type: test-writer at the test bench, explorers and
  fetchers at the bookshelf, Plan at the planning table, reviewers at inspection, everyone else
  at the bench. A project's phase file may name other stations for its own agent names.
- **Only the implementer moves,** by what it last edited: a test file takes it to the test bench,
  any other file back to the bench.
- **It moves calmly:** a worker stays at least 20 s at a station; a change in between waits, and
  only the newest counts. Each keeps its stool in a crowd; a full station's next comer stands
  in a row past one end of its furniture.
- **Workers walk:** they come in by the door, walk to their station without crossing furniture,
  and leave by the door holding their letter.
- **Asking and stuck:** an asking worker keeps its stool (the crown on the board says it); a stuck
  one keeps its stool under a stop sign. The stop sign replaces the stars everywhere.
- **The room is drawn like the town:** the room's furniture as instanced parts, its folk as the
  town's animal folk.
- **Outside,** a working lead or helper is inside its house: nobody works in front of it any more.
  The town keeps what needs me and the one quiet sign that a house is busy: the chimney puffing,
  the fires (with one lead out throwing water while one is handled), the parcels, an asker walking
  out of the door to the castle's line and back in, the stuck on the doorstep under the stop
  sign, resting leads by the door, and the Queen's yard.

## User Stories

1. As a user, I want a house's helpers sitting at stations along its room's walls, so that I can
   see what kind of work is going on from the king's place.
2. As a user, I want five stations (bench, test bench, bookshelf, inspection, planning table),
   so that the main kinds of work each have a place I learn once.
3. As a user, I want the aisle from me to the board kept clear, so that the press still has its
   walk and nothing stands between me and the board.
4. As a user, I want no worker to cover the board from the king's place, so that the trail stays
   readable however many helpers are in.
5. As a user, I want every station's workers in view from the king's place in a 1440 by 900
   window, so that no worker sits outside the picture.
6. As a user, I want each station to have its own furniture (a workbench, a test bench with
   flasks, a bookshelf, an inspection stand with a lamp and glass, a planning table with a map),
   so that I can tell the stations apart without words.
7. As a user, I want a test-writer at the test bench, so that tests show as tests.
8. As a user, I want an explorer, Explore, web-fetch, cite-check or claude-code-guide at the
   bookshelf, so that reading shows as reading.
9. As a user, I want Plan at the planning table, so that planning shows as planning.
10. As a user, I want any agent type with "review" in its name, qa-spec and simplifier at
    inspection, so that reviews show as reviews and a new reviewer needs no code change.
11. As a user, I want the implementer, any type with "merge" in its name, general-purpose and every
    other type at the bench, so that building shows as building and an unknown type still sits
    somewhere sensible.
12. As a user, I want a plugin's agent type such as `workflow:merger` matched on its last part, so
    that plugin agents sit where their plain names would.
13. As a user, I want a project's phase file to be able to name a station for an agent type or
    name, so that a renamed or new workflow agent sits where it belongs without a Funtown change.
14. As a user, I want the implementer to move to the test bench when it edits a test file and back
    to the bench when it edits any other file, so that I can see it switch between testing and
    building.
15. As a user, I want reading or running commands to leave the implementer where it is, so that it
    doesn't jump about on every tool call.
16. As a user, I want a worker to stay at least 20 s at a station before it moves again, so that
    the room stays calm when the edits alternate quickly.
17. As a user, I want only the newest change to count while a worker waits out its 20 s, so that
    it never walks to a station it has already left behind.
18. As a user, I want arriving and leaving to happen at once, never held by the 20 s, so that the
    room never shows a helper that has gone or hides one that came.
19. As a user, I want each worker to keep its stool while others come and go, so that nobody
    shuffles along when a neighbour leaves.
20. As a user, I want a newcomer to take the first free stool at its station, so that a gap is
    filled before anyone stands.
21. As a user, I want the next comer at a full station to stand in a row past one end of its furniture, so that a crowd
    shows as a crowd without blocking the aisle.
22. As a user, I want a worker to come in by the door and walk to its station, so that I see help
    arriving.
23. As a user, I want workers to walk around the furniture, never through it, so that the room
    looks like a real place.
24. As a user, I want a finished worker to walk out by the door holding its letter, so that I see
    the work being handed back.
25. As a user, I want a worker that moves stations to walk there, so that I see the switch.
26. As a user, I want the people who were there when I opened the room already in their places,
    so that opening a room doesn't replay everyone walking in.
27. As a user, I want an asking worker to stay on its stool, still, with no slip, so that the
    crown on the board stays the room's one "your move" sign.
28. As a user, I want a stuck worker to stay on its stool, slumped, under a stop sign, so that I
    can see who is stuck and where.
29. As a user, I want an asking or stuck worker never to move stations, so that it is where I left
    it when I come to help.
30. As a user, I want the stop sign (a small red octagon with a white bar) as the one mark of a
    stuck character in the town and in the room, so that it matches the menu bar's.
31. As a user, I want every stuck character in the town to show the stop sign, still, and the loud
    stuck one's sign to rock, so that only the most urgent thing moves.
32. As a user, I want the leads still at the front left of the room as today, so that this spec
    changes only the helpers' places.
33. As a user, I want the room's figures to be the town's animal folk, so that a helper looks the
    same inside and outside.
34. As a user, I want workers seated at their stations doing their animal's work with their arms,
    so that the room looks busy when it is.
35. As a user, I want the room to draw far fewer calls than today and the same number however
    many workers are in, so that a busy room runs at 60 fps on my Mac.
36. As a user, I want a calm room to keep the slow frame pace, and a room where someone walks to
    draw at 60, so that walking is smooth and a calm room costs little.
37. As a user, I want the room's accessible list to name each worker's station, so that the plain
    words say what the picture shows.
38. As a user, I want a click on a worker or its hover plate to work as today, so that I can open
    its panel from the room.
39. As a user, I want no working lead or helper standing in front of its house, so that the town
    shows only what needs me.
40. As a user, I want the chimney to keep puffing while anyone of a house works, so that I still
    see a busy house from the town.
41. As a user, I want an asking character to walk out of its house's door to the castle's line,
    and back in through the door when it is answered, so that the ask still has its walk.
42. As a user, I want the house flag to fly while one of its characters is in the line, as today.
43. As a user, I want a stuck character to sit on its house's doorstep under the stop sign, so
    that I can see it from the town.
44. As a user, I want a resting lead to stand by its door, as today, so that Space can walk to
    it.
45. As a user, I want a handled fire to keep one lead out throwing water, so that I can see
    someone is on it.
46. As a user, I want parcels at the door and on the Queen's pile as today, with a lead carrying a
    newly finished one up from its door, so that the PRs stay where they were.
47. As a user, I want the Queen and her helpers in the castle's yard unchanged.
48. As a user, I want a finished helper that was inside to leave without a walk down the lane, so
    that nobody appears outside just to leave.
49. As a user, I want a resting or stuck lead that goes while it stands outside to walk down the
    lane as today, so that its leaving still shows.
50. As a user, I want more stuck or resting characters than the doorway holds to sit or stand in
    further rows by the door, never on a neighbour's lot or in the sea.
51. As a user, I want the town's accessible list to keep every character, saying "inside" for one
    that works inside, so that the plain words still list everyone and its button still opens
    its panel.
52. As a user, I want the town to draw fewer calls than today when its characters work inside, so
    that a busy day costs less.
53. As a user, I want the room and the town to add no shader and no words, so that the binding
    lines hold.

## Implementation Decisions

### Facts from the server

- **State, subagent: `edit?: "test" | "code"`.** The kind of the subagent's last Edit, Write,
  MultiEdit or NotebookEdit, set on its PreToolUse. A test file is one with a path segment
  `test`, `tests` or `__tests__`, or a file name containing `.test.`, `.spec.` or `_test`; any
  other file is code. Absent until the first edit; never set on a lead (the lead's place is
  `yard-lead`'s).
  - Beat: the page reading `activity` text for edits. Why: `activity` is "Edit" with no path, and
    the path is in the hook payload only.
- **Workflow: an optional `stations` map in the phase file,** `{ "<agent type or name>":
  "<station>" }`, the station one of `bench`, `test-bench`, `bookshelf`, `inspection`,
  `planning`. Added by ADR 0005's rule: optional, unknown values dropped (a value that isn't one
  of the five, or a non-object map), the rest of the file kept. It is read from the house's shown
  phase file (spec 6's newest-file rule), as `tags` is.
- **State, character: `station?`,** set by the server from that map, for a subagent only: its name,
  else its agent type, else its type's last part after a `:`. Absent when the map names neither.
  - Beat: sending the map on `House.phase` and resolving it in the page. Why: `tags` already
    resolves per character on the server, and the page then needs one field, not a second
    lookup table.
- The live facts this rests on (spec 5's recorder, 2026-12-06): a subagent sends SubagentStart
  with its `agent_type`, then its own PreToolUse and PostToolUse with `agent_id` and
  `agent_type`, then SubagentStop. Ghost agents are already ignored (spec 5).

### The room's model (page, pure, `interior.ts`)

- **Station ids:** `bench`, `test-bench`, `bookshelf`, `inspection`, `planning`.
- **The role table,** taken from decision 07 with "job" read as station; the cart is parked, so a
  merger sits at the bench:

  | Station | Agent types |
  |---|---|
  | test-bench | test-writer |
  | bookshelf | explorer, Explore, web-fetch, cite-check, claude-code-guide |
  | planning | Plan |
  | inspection | any type with "review" in it (any case), qa-spec, simplifier |
  | bench | implementer, any type with "merge" in it, general-purpose, every other type, none |

  A plugin type is matched on its last part after `:`. Exact names match by case as Claude Code
  sends them; the "review" and "merge" patterns ignore case.
- **A worker's wanted station,** the first that holds: the server's `station`; for the
  implementer (its type's last part is `implementer`), `edit: "test"` gives the test bench and
  anything else the bench; else the role table.
- **The places, in the room's own frame** (the board at the front, -z; the door at the back
  right): stations sit along the side walls in the floor band the king's camera sees. Measured
  with spec 6's camera at 1440 by 900, the floor is in view only up to about z = 1.5 on the
  walls' lines; so:
  - right wall, front to back: the planning table, the bench, then the test bench;
  - left wall, front to back: inspection, then the bookshelf, behind the leads.
  - Beat: the bookshelf at the back left (spec-list.md, taken on recommendation then). Taken on
    recommendation now, why: the back of the room is behind the camera's view, so a worker there
    could never be seen.
  - Each station's furniture stands between its workers and the aisle; its three stools stand
    in a row behind it, on the wall side, 0.5 apart, and its workers sit on them facing the room
    and their work, so the king sees their faces and the furniture covers at most half of them.
    The bookshelf is a low, open bookcase, so its readers show above it. Every place keeps at
    least 2 units from the aisle's middle line (the king's press walk runs from x = 0 to
    x = 1.25), and no two places are nearer than 0.5.
  - A full station's next comers stand in a row across the room just past one end of its
    furniture, the first nearest the aisle: past the back end, but in the front-right corner for
    the planning table, whose back end is the bench's, and in front of the bookshelf for
    inspection, its second comer by the wall, where it hides no lead. A crowd past its row stands
    in it again, each round a little off.
  - Changed during the build's review, taken on recommendation, why: with the workers facing the
    wall, the king saw only their backs, and the furniture stood behind them, hidden.
- **The leads** keep spec 6's place at the front left, left of the board and in front of
  inspection: the first two side by side at the front, the third between and behind them, where
  from the king's place none hides another and no worker hides any; a fourth and later stand again
  from the first place, a little off. Taken on recommendation, why: houses with more than two
  leads are rare, and side by side each lead has its desk behind it.
- **The king's place** stays spec 6's in a window as wide as 1440 by 900, where every station is
  in view. In a narrower window the camera steps back along its line of sight until the board,
  the first three leads and every station's stools and first standing row are in view. Changed
  during the build's review, taken on recommendation, why: at 1024 by 768 a wall's back stools
  were out of view.
- **Measured** (spec 6's camera, 1440 by 900): the floor along both walls is in view from about
  z = -4 to z = 1.5. The tests check every place by projecting it through the camera, not by
  these numbers.
- **Seating with memory:** `seatsAfter(before, house, now)` gives each worker (key: the
  character's key) its station, its place index there (stools first, then standing places) and
  when it came there. Rules:
  1. A worker not in `before` takes its wanted station at once, at the lowest free index there.
  2. A worker no longer in the house (done, or gone) is dropped at once; its place stays free
     until a newcomer takes it. Nobody shifts up.
  3. A worker whose wanted station differs from its own moves only once it has been there at
     least 20 s (`MIN_STAY_MS`), to the lowest free index at the new station. Until then nothing
     changes; since the wanted station is worked out afresh each time, only the newest counts.
  4. An asking or stuck worker never moves; it moves once it works again, at once if its 20 s
     are over.
  - With it, `nextMoveAt(seats, house, now)`: the first moment a waiting move comes due, so the
    page draws again then, or Infinity.
  - The first seating of a room (no `before`) seats everyone at its wanted station, with `now` as
    its start.
- **`interior(house, seats)`** places leads as spec 6 does and each worker at its seat, with its
  station and whether it sits or stands. A done subagent is not placed.
- **Routes inside:** `roomRoute(from, to)`: from the door or a place, straight out to a corridor
  along its side wall, behind the stools, along it, and straight in to the place; never through a
  station's footprint, a stool or the board's ledge. Workers cross the aisle only at the back, in
  front of the king's place.

### The room as drawn (page, `Classroom.tsx`)

- **Furniture** as instanced parts (`parts.tsx`'s kinds, one mesh per kind): the floor, walls,
  door, board frame and ledge (already parts), the leads' desk, the five stations' pieces and
  their stools. The kit's clay pieces with drei's outlines (`Floor`, `Wall`, `Door`,
  `TeacherDesk`, `StudentDesk`, `SeatedFigure`) go from the room. The prototype's pieces
  (`assets/whiteboard-3d/src/room.js` and its yard kit) are the look; the bookshelf is new, built
  from the same kinds.
- **The room has a fixed size,** the prototype's floor, no longer grown by how many sit in it;
  `roomOf` and the camera bounds follow it.
- **Figures** are the town's animal folk in one `FolkLayer`: the leads as cats in captain's caps,
  standing; the workers seated on their stools facing their work, doing their animal's work with
  their arms (a seated form of each work act: the legs bent and the body dropped, as the town's
  `sit` does). An asking worker sits still, turned a little toward the room, with no slip. A
  stuck worker sits slumped (`stuck`) under the stop sign. A standing worker works standing.
  The king keeps his avatar and walk, drawn in the town's ink (People.tsx's way) rather than
  drei's outline.
- **Walks:** a worker that comes later walks in from the door; one that moves walks to its new
  place; a leaver walks from its place to the door holding its letter (the `rest` act's letter
  prop) and is dropped when it gets there. They all walk at the town's pace along `roomRoute`,
  using the town's walk model (stops, `stepOf`), and set `motion.walking`, so the frame pace is
  60 while anyone walks and 30 when the room is calm.
  - Beat: today's leaver sped up to reach the door within `LEAVE_MS`. Why: a walk across the
    room at that speed is a dash; kept until it reaches the door, it walks.
- **Picking and plates** work as today: a worker is picked by its own body (`hitOf`), its plate
  names it, and a click opens its panel. The room's accessible list adds the station's words:
  "at the bench", "at the test bench", "at the bookshelf", "at inspection", "at the planning
  table", and "standing" when it stands.

### The stop sign (`Fire.tsx`)

- A small red octagon with a white bar across it, on a short post above the head: two part kinds
  (an eight-sided disc and a bar) in one instanced mesh each, however many there are. It replaces
  `Stars` in the town and `Dizzy` in the room, and adds no shader.
- **In the town,** every stuck character shows it, still; the loud stuck character's sign rocks
  gently (the loud thing alone moves). Taken on recommendation, why: one mark for stuck
  everywhere (decision 06), while only the most urgent thing is loud (GOAL.md); today's stars
  show only on the loud one.
- **In the room,** a stuck worker or lead shows it, still: the room's loud sign is the crown.

### The town without work spots (`layout.ts`, `walk.ts`, `folk.ts`)

- **Inside:** a working lead or subagent of a house (and a done lead) is placed with pose
  `inside` at its house's door. It is not drawn, has no hit target and no hover, and the frame
  pace ignores it, except while it walks: a walk that starts from `inside` starts at the door,
  and a walk that ends at `inside` ends at the door, where the figure goes in. The town's
  accessible list keeps it, with "inside".
  - Beat: leaving inside characters out of the layout. Why: a placement at the door gives the
    walk out and the walk home their door for free, through `walksAfter` as it is.
- **Who stands outside:** an asker in the line; a stuck one on the doorstep (two places by the
  step, then the rows in front of it); a resting lead by the door (three places, then the rows);
  the house's first working lead throwing water while its fire is handled, at the rows' first
  place, facing its roof; the Queen's yard as today. The rows hold seven, so five stuck, six
  resting and a thrower each have a place of their own, at least 0.5 apart, the most the strip
  in front of the door holds at every lot; a larger crowd stands in the rows again, each round a
  little off, never on another's spot. Every outside place is on dry ground, on its own lot and
  clear of the line's places; a pure test checks it for every lot. Changed during the build's
  review, taken on recommendation, why: with two places in the rows, a third stuck and a fourth
  resting lead stood on each other.
- **`workSpots`, `ownGround` and their constants go.**
- **Leaving:** a character that leaves the town while `inside` is dropped at once (it leaves the
  room, not the lane). One that leaves while it stands outside (resting or stuck) walks down the
  lane as today.
- **Carrying:** a lead that carries a newly finished parcel to the pile starts from its door when
  it is inside and goes back in at the end, by `walksAfter` as today.
- **Draw calls:** a folk part kind with no instance draws nothing (three.js skips an instanced
  draw with no instances), so a town whose folk are inside draws fewer calls. No code is needed
  for that beyond placing fewer folk; the test pins it.

### Docs on this branch

- GLOSSARY: The Yard, Station (re-pinned: where a worker works inside), Minimum stay, Stop sign.
- CLAUDE.md: the State line (`edit`, `station`), the Workflow line (`stations`), and the Map
  (`interior.ts` stations, seats, the role table, the stay and the crowding; `Classroom.tsx`
  drawn instanced; `layout.ts` no work spots and who stands outside; `walk.ts` walks from and to
  the door; `Fire.tsx` the stop sign in place of the stars).
- CHANGELOG: one line.

## Testing Decisions

- A good test drives a public seam and checks what the user or the page receives: the state frame
  the server sends, the places a pure function gives, what the accessible list says, the draw
  calls a frame makes. It never checks private helpers or pixels it doesn't have to.
- **Seam 1, the server's state** (Vitest, a real server on port 0 with the fake `claude` and
  `gh`, temp folders, hook events posted to `/events`): a subagent's `edit` after an Edit of a
  test file, a Write of a code file and a NotebookEdit, and none after a Read or Bash; never on a
  lead; `station` from a phase file's `stations` by name, by type and by a plugin type's last
  part; an unknown station value and a non-object map dropped while the rest of the file stays.
  Prior art: `tests/server.test.ts` (events posted to a real server), `tests/phase.test.ts`.
- **Seam 2, the pure page modules** (Vitest): the role table against the real agent names below;
  the wanted station with and without `station` and `edit`; `seatsAfter` for arriving, leaving,
  a move before and after 20 s, only the newest change counting, asking and stuck never moving,
  each keeping its stool, a gap filled by the next comer, standing in a row past a full station's furniture; every
  place in view from the king's camera at 1440 by 900 and none covering the board; `roomRoute`
  clear of every footprint; the town's layout with no working folk outside, the outside places
  dry and on their own lot for every lot, the thrower's place, the walks from and to the door,
  leaving from inside dropped and from outside down the lane. Prior art:
  `tests/town/interior.test.ts`, `tests/town/layout.test.ts`, `tests/town/walk.test.ts`,
  `tests/town/view.test.ts`, `tests/town/fire.test.ts`.
- **Seam 3, the page in a browser** (Playwright, headless, a stubbed stream, one spec at a time):
  the room's accessible list names each worker's station; a stuck worker draws the stop sign and
  no stars; the room's draw calls are the same with 1 and with 12 workers and below today's for
  the same house (today's count measured on `main` and written into the test as its ceiling);
  the town draws fewer calls when its characters work than when they rest by their doors; a
  working character's button in the town's list says "inside"; an asker appears at its door and
  walks up. A test that asserts a frame rate (60 while a worker walks) skips on CI, as spec 6's
  room pace tests do. Prior art: `tests/e2e/classroom.spec.ts`, `tests/e2e/walk.spec.ts`,
  `tests/e2e/fire.spec.ts`, `tests/e2e/frames.ts`.
- Tests that relied on work spots or on desks are stale on purpose and change with the ticket
  that removes them; the frame budget's ceiling is not raised.
- Every new test is seen to fail first.
- **Command:** `npm test`.

### The real agent names (this Mac's agent list, 2026-12-06)

| Agent type | Station |
|---|---|
| implementer | bench, test bench on a test edit |
| test-writer | test bench |
| explorer, Explore, web-fetch, cite-check, claude-code-guide | bookshelf |
| Plan | planning table |
| ui-reviewer, workflow:simplifier | inspection |
| workflow:merger, general-purpose, claude, twin, statusline-setup | bench |

`twin` checks a PR against its spec but has no "review" in its name; it sits at the bench unless a
phase file's `stations` says `inspection`.

### Live checks (by hand, recorded in the PR's review notes, not in `npm test`)

1. A real `/workflow:implement-spec` build seen in the room at 60 fps on a quiet Mac (the user's
   steps, after `uptime`, alone).
2. The 20 s minimum stay by eye: an implementer switching between test and code edits.
3. The role table against the real agent names above, by watching a build's agents sit down.
4. The town at five houses draws fewer calls than `main` for the same stubbed town.
5. Headless PNGs: the room mid-build with workers at each station, a crowded station, an asking
   and a stuck worker under the stop sign, the town at five houses without work spots, an asker
   walking out of its door.

## Out of Scope

- The lead's places in the room (its desk, the watch spot, the planning table in plan mode) and
  its walk to the board on a step change: `yard-lead`.
- `Lead.phase`, `Lead.plan` and ADR 0010: `yard-lead`.
- The cart: parked; parcels stay at the door and on the Queen's pile.
- Anything new outdoors: no step board, pennant, red tag or courtyard.
- Overlaps drawn as two workers at one place; red and green test runs.
- The workflow plugin writing `stations` (claude-setup item 6, carried by the user).
- Changing the 20 s after a real day's counting (closed: the live check tunes it by eye).
- The menu bar's stop sign (spec 3 draws its own).

## Further Notes

- Every pick not marked as the user's is taken on recommendation, from decisions 06, 07, 08 and
  18 and spec-list.md's spec 7, with their reasons. The user confirmed on 2026-12-06 that the
  town keeps the chimney smoke for a busy house and the line at the castle for asks; the Yard adds
  the workers inside and replaces nothing else outside.
- Taken on recommendation in this spec, each with its why:
  - the bookshelf on the left wall, not the back left: the back is out of the camera's view;
  - three stools a station: the prototype's "a few", and three fit each wall's in-view band;
  - the leads two side by side at the front left and one between and behind them: from the
    king's place none hides another;
  - the workers behind their furniture, facing the room: facing the wall, they showed their backs;
  - the king's camera stepping back in a narrow window until every station is in view;
  - seven places in the doorway's rows, 0.5 apart: two held too few;
  - every stuck character in the town shows the sign, the loud one's rocking: one mark, one loud
    thing;
  - the leaver holds the letter the `rest` act already carries: no new part;
  - `stations` resolved per character on the server, like `tags`;
  - the three test seams (the server's state, the pure page modules, the page in a browser):
    spec 6's own seams, so no new one is needed.
- The prototype measured 38 draw calls for a mid-build room drawn as instanced parts, against
  today's 208.
- No new shader, no words in the town or the room's picture, no new package.
