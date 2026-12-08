# The Yard: the lead moves with its step

Status: ready-for-agent
Serves: GOAL.md's Yard: "Inside each project, the lead stands at its desk and moves when its attention
shifts to a new stage ... Movement only shows what the agents already report, so it never costs a
token".

## Problem Statement

When I walk into a house, its lead stands at the front left whatever it is doing. It looks the same
while it plans, while it waits for the helpers it sent out, while it rests after its turn, and
while it moves the project from one step to the next. The board shows the step the project is on,
but nothing in the room shows the moment a step changes: the cap just jumps to the next stop, and I
only notice if I was looking at the board.

## Solution

The lead moves with its work, and only on what its session reports.

- **A lead's place in the room**, the first that holds:
  1. in plan mode: the planning table;
  2. its turn ended with helpers still out: the watch spot, at the front left facing the room,
     clear of the board;
  3. otherwise: its desk at the front left, where it stands today.
- **A resting lead** sits on a stool at its desk. A lead that asks, is stuck or rests never walks
  for it: only its pose changes, where it is.
- **When a lead's own fresh phase changes to another step,** it walks to the board's left edge,
  the next leg of the trail draws itself on over about 1.5 s, and it walks back to its place.
- **A lead's phase** is the nearest phase file from its own folder up to its repo top (the folder
  itself and the top included, the first one found winning), so a run in its worktree reads its
  worktree's file. A worktree's own file is always fresh; the main
  checkout's file is fresh when it was written after the lead's session started, which survives a
  Funtown restart.
- **The board** still shows the house's newest phase file, whichever lead wrote it. Only a lead's
  own fresh phase walks it to the board.
- **Nothing changes outdoors.**

## User Stories

1. As a user, I want a lead to stand at its desk at the front left while it works, so that the
   room looks as it does today when nothing special is going on.
2. As a user, I want a lead in plan mode to stand at the planning table, so that I can see it is
   planning rather than building.
3. As a user, I want a lead to leave the planning table when plan mode ends, so that the room
   doesn't say it plans when it doesn't.
4. As a user, I want a lead whose turn ended with helpers still out to stand at the watch spot,
   facing the room, so that I can see it is waiting on its helpers.
5. As a user, I want the watch spot at the front left, so that the lead stays near its desk and
   the board.
6. As a user, I want plan mode to win over the watch spot, and the watch spot over the desk, so
   that one rule always gives one place.
7. As a user, I want a lead with no workflow to stand at its desk and move only on plan mode and
   on its helpers being out, so that Funtown never guesses a phase it doesn't know.
8. As a user, I want a resting lead to sit on a stool at its desk, so that a lead whose turn ended
   looks at rest.
9. As a user, I want an asking, stuck or resting lead to stay where it is and change only its
   pose, so that it is where I left it when I come to help.
10. As a user, I want a stuck lead to keep its stop sign wherever it stands, so that stuck reads
    the same at the desk, the planning table or the watch spot.
11. As a user, I want a lead to stay at least 20 s at a place before it moves again, so that the
    room stays calm when plan mode or its helpers flicker.
12. As a user, I want only the newest change to count while a lead waits out its 20 s, so that it
    never walks to a place it has already left behind.
13. As a user, I want a lead to walk between its places along the front of the room, so that it
    never crosses the stations, the desks, the board's ledge or the aisle I walk up.
14. As a user, I want a lead whose own fresh phase changes to walk to the board's left edge, so
    that I see the moment the project moves to another step.
15. As a user, I want the next leg of the trail to draw itself on over about 1.5 s once the lead
    reaches the board, so that the step change has a moment I can watch.
16. As a user, I want the cap to move to the new stop when the drawing ends, so that the cap and
    the ink agree.
17. As a user, I want the lead to walk back to its place when it has drawn, so that the room
    returns to calm.
18. As a user, I want the board to keep showing the old step until the lead reaches it, so that
    the drawing is the change and not a repeat of it.
19. As a user, I want a phase change that no lead of the house draws to draw itself on at once,
    so that the board never sits on an old picture.
20. As a user, I want a step back to show by position only, the ink shortened at once, so that
    the board never draws the trail backwards.
21. As a user, I want a rewrite of the same phase (a new summary or counts) never to walk the
    lead, so that only a real step change moves it.
22. As a user, I want a lead's first fresh phase after it started to count as a change, so that
    the first step of a new session is drawn too.
23. As a user, I want a lead that is asking or stuck when its phase changes to draw once it works
    again, so that the walk never interrupts a question to me.
24. As a user, I want the room I just opened to show everyone in place with the board already
    drawn, so that opening a room doesn't replay changes I wasn't there for.
25. As a user, I want a run in its worktree to read its worktree's own phase file, so that a run
    building a spec moves with its own steps, not the main checkout's.
26. As a user, I want a run whose folder moves from the main checkout into its worktree to pick
    up the worktree's file from then on, so that a run that starts in the main folder still
    moves with its own steps.
27. As a user, I want a lead in a subfolder of its project to read the project's phase file, so
    that a session started in `web/` still follows the project's steps.
28. As a user, I want a phase file older than the lead's session not to count as that lead's
    phase, so that a new session doesn't claim a step another session wrote.
29. As a user, I want a Funtown restart in the middle of a phase to keep each lead's fresh phase,
    so that after `npm start` or an update the leads are where they were.
30. As a user, I want the board to show the house's newest phase file whichever lead wrote it, so
    that the board still says where the project stands.
31. As a user, I want the frame pace at 60 while the trail draws itself on, and back to 30 when
    the room is calm, so that the drawing is smooth and a calm room costs little.
32. As a user, I want the room to draw the same number of calls with the lead walking or drawing
    as standing, so that the walk costs nothing extra to draw.
33. As a user, I want the room's accessible list to say where each lead is ("at its desk", "at
    the watch spot", "at the planning table", "at the board", "resting at its desk"), so that the
    plain words say what the picture shows.
34. As a user, I want a click on a lead, or its hover plate, to work wherever it stands, so that I
    can open its panel from the room.
35. As a user, I want no lead at the planning table or the watch spot to cover the board or any
    worker from the king's place, so that the trail and the stations stay readable.
36. As a user, I want the town outside unchanged, so that this spec only changes the room.
37. As a user, I want the Yard never to cost a token, so that watching costs nothing: every input
    is a hook event or a file Funtown already reads.
38. As a user, I want a decision record saying the Yard moves only on what agents report, so that
    a later change doesn't start guessing phases from the tool mix.

## Implementation Decisions

### Facts from the server

- **State, Lead: `phase?`.** The lead's own phase file, in the house phase's shape (`phase`,
  `note?`, `steps?`, `goal?`, `spec?`, `summary?`, `tickets?`, `parked?`, `at`), present only while
  it is fresh. Taken from decision 07, which gave it the house's shape.
  - **Which file:** the nearest `.claude/phase.json` from the lead's `cwd` up to its repo top (the
    first folder holding `.git`, a folder or a worktree's file, never above the house folder; the
    house folder when none does), the same repo top the house's newest-file rule already finds.
    Read at every 2 s poll, by the reader the house's phase already uses (an unreadable file is
    logged once and counts as none).
    - Beat: up to the house folder (decision 07's first rule). Why: a run's worktree lies inside
      the house, so walking up from a run that hasn't written its own file reached the main
      checkout's file (review finding 5).
  - **Fresh:** a file in a linked worktree (its repo top's `.git` is a file) is always fresh; any
    other file is fresh when its modification time is later than the lead's `startedAt` from
    `claude agents --json` (milliseconds since 1970, confirmed on every entry, live checks 2,
    check 4). A lead whose list entry has no `startedAt` has no fresh main-checkout file.
    - Beat: "written since Funtown first saw the lead" (decision 07's first rule). Why: every
      server restart (`npm start`'s take-over, the restart after a pull) reset it, and the
      workflow writes a phase once per step, so a lead stood at its desk for the rest of the
      phase (review finding 5). `startedAt` belongs to the session and survives the restart.
  - `startedAt` is read from the list and kept on the server only; it does not join the State.
  - Known edge, kept: a run that hasn't yet moved into its worktree reads the main checkout's
    file, which a main lead's write after the run started makes fresh. It lasts until the run's
    first file write moves its `cwd` (live checks 2, check 4); the live check watches it.
- **State, Lead: `plan?: true`.** Set while the lead's events carry `permission_mode: "plan"`,
  cleared by an event carrying any other value. Events without the field (SessionStart,
  SubagentStart, Notification, PermissionRequest) leave it as it is. A subagent's tool events and
  SubagentStop carry the lead's mode (recorder facts, 2026-12-06), so they set and clear it too.
  After a restart it is unknown (absent) until the lead's next such event.
  - The hook event type gains `permission_mode`; the hooks already post every field.
  - Beat: reading EnterPlanMode and ExitPlanMode tool calls. Why: plan mode is also entered by
    Shift+Tab and `--permission-mode plan`, which make no tool call; the field is on every event
    that matters (UserPromptSubmit, Pre/PostToolUse, Stop, SubagentStop).
- **Watching:** a lead whose turn ended with helpers still out is already `working` with the
  activity `waiting on N agents`. The page reads that, by one prefix constant shared from the
  State's types module, which the server's own text is built from, so the two cannot drift.
  - Beat: a new `Lead.watching` field. Why: the fact is already in the State; one shared constant
    keeps the contract in one place.
- No change to `House.phase` or the newest-file rule: the board reads it as spec 6 built it.

### The lead's places (page, pure, a new module beside `interior.ts`)

- **Places**, in the room's frame, all at the front of the room:
  - **the desk:** the lead's place today (`leadSpot(i)`, the i-th lead of the house), with its
    desk behind it for the first two. The desks are drawn at the desk places of the house's leads,
    wherever the leads stand, so a lead at the planning table leaves its desk behind.
  - **the stool at the desk:** a resting lead sits at its desk place on a stool, drawn there only
    while it sits. The third and later leads, who have no desk, sit on a stool at their place too.
  - **the watch spot:** at the front left, toward the room from the desks, facing the room; a
    second and later watcher stand beside it, a little off (the `again` rule). Clear of the board
    from the king's place.
  - **the lead's place at the planning table:** at the table's front end, between it and the
    board's right end, facing the table; a second lead stands by the table on the aisle's side,
    facing it. Changed during the build's review: see Further Notes.
  - **the board's edge:** just left of the board's left end, in front of the ledge, facing the
    board, where the lead draws.
  - Each place keeps at least 0.5 from every other place in the room (the leads', the stations'
    stools and standing rows), none covers the board's face or another figure from the king's
    place at 1440 by 900, and every one is in the king's view. The tests check this by projecting
    through the king's camera, not by numbers in the spec.
- **The rule** for a lead's wanted place, the first that holds: `plan` gives the planning table; a
  working lead whose activity starts with the shared `waiting on` prefix gives the watch spot;
  else the desk.
- **Memory, like the workers' seats:** `leadsAfter(before, house, now)` gives each lead its place,
  when it came there, the phase it last saw, and a draw when one is due or going. Rules:
  1. A lead not in `before` takes its wanted place at once, with its phase as seen; no draw.
  2. A lead gone from the house is dropped.
  3. A lead whose wanted place differs moves once it has been where it is at least `MIN_STAY_MS`
     (20 s), the same rule and constant as the workers; only the newest wanted place counts.
  4. An asking or stuck lead never moves and never starts a draw; it does once it works or rests
     again. A resting lead never moves either: rest changes only its pose.
  5. **A draw starts** when the lead's `phase.phase` differs from the phase it last saw, including
     absent to present, but not present to absent; a rewrite of the same phase is no change. It
     goes: walk from where it stands to the board's edge, `DRAW_MS` (1.5 s) drawing there, walk
     back to its place. A change that comes during a draw starts another after it, only the
     newest counting. The minimum stay counts from its return.
  6. The first seating of a room (no `before`) seats everyone at its wanted place, with no draw.
  - The draw's times are worked out from the route's length at the walk speed, so the model is
    pure: when the lead arrives at the board (`drawAt`), when it leaves it, and when it is back.
  - With it, `nextLeadChange(leads, house, now)`: the first moment a waiting move or a draw's
    next part comes due, or Infinity, so the page draws again then, as `nextMoveAt` does.
- **`interior(house, seats, leads)`** places each lead at its place, or at the board's edge while
  it draws, with a pose: `draw` while at the board, its usual pose otherwise, and sitting when it
  rests at its desk.
- **Routes:** a lead walks between its places along the front of the room: out from its place to a
  lane in front of the board's ledge and the desks, along it, and in. The lane clears the desks,
  the ledge, the planning table, every station's stools and standing places. A pure route function
  beside `roomRoute`, tested like it. A lead that comes into or leaves the room goes by the
  corridor along the right wall to the lane's end and then the lane, so no lead place needs a way
  in at its own depth between the stools. Changed during the build's review: see Further Notes.
  - Beat: `roomRoute`, which crosses only at the back. Why: every lead place is at the front, and
    a lead going from the planning table to the board would walk the whole room twice.

### The board's draw-on (page, `trail.ts` and the classroom)

- **The board holds its picture:** while a lead of the house is walking to the board to draw, the
  board keeps the picture it showed before the change. At the draw's `drawAt` it takes the new
  picture with its ink easing from the old share (`inked`) to the new over `DRAW_MS`; the cap
  stays on the old stop until the ink ends and then sits on the new one, and a crown on the
  current stop stays with the cap. The press's words and the accessible list change at once. A
  lead that asks or is stuck holds nothing: the board draws on at once and the lead's draw, when
  it may start, is a gesture over a board that has already drawn. Changed during the build's
  review: see Further Notes.
- **With no lead drawing** (the house's newest file changed but no lead's own fresh phase did, or
  the house has no lead), the new picture draws on at once over `DRAW_MS`.
- **A step back** (the new share is shorter) takes the new picture at once, with no draw-on, held
  or not.
- The ink's share at a time is a pure function (`inkedAt`) of the old share, the new one, the
  start and `now`, eased; tested on its own.
- The face is repainted on each frame while it draws, and only then.
- **Frame pace:** `framePace` gains `drawing`: 60 while the board draws on, as while anyone walks.
  The board sets it through `motion`, the one place walking and easing are read.

### The room as drawn (`Classroom.tsx`, `acts.ts`)

- The lead is the cat in the captain's cap as today. At the desk and the watch spot it stands
  (working: today's clipboard act); at the planning table it works at the table; at the board it
  takes a new `draw` act: facing the board, its right arm raised to it, holding the stick prop
  that the `track` act already carries, as a marker. No new part kind.
- A resting lead sits on the stool at its desk, still (the seated `stand`), with the stool drawn
  from the room's existing stool part.
- The stop sign follows a stuck lead wherever it stands, as spec 7 drew it.
- Draw calls: the lead's walk, its stool and the draw add no part kind, so the room draws the same
  number of calls.
- **The room's accessible list** names each lead's place: "at its desk", "resting at its desk",
  "at the watch spot", "at the planning table", "at the board".

### Docs on this branch

- ADR 0010: "The Yard moves only on what agents report, never on a guessed phase" (decision 07's
  "ADR to write", with "From the review" on which file and freshness).
- GLOSSARY: **Lead's desk** (not "Desk", which is the card panel), **Watch spot**, **Fresh phase**.
- CLAUDE.md: the State line (`Lead.phase`, `Lead.plan`), the Workflow line (the phase file is also
  read per lead, the file unchanged), and the Map (the lead's places module, `interior.ts` and
  `Classroom.tsx` drawing the lead's places and draw, `trail.ts` and the board's draw-on,
  `pace.ts` `drawing`, `acts.ts` `draw`).
- CHANGELOG: one line.

## Testing Decisions

- A good test drives a public seam and checks what the user or the page receives: the state frame
  the server sends, the places and times a pure function gives, what the accessible list says, the
  frame pace and the draw calls. It never checks private helpers or pixels it doesn't have to.
- **Seam 1, the server's state** (Vitest, a real server on port 0 with the fake `claude` and `gh`,
  temp folders, hook events posted to `/events`): a lead's `phase` from its own folder's file; from
  a subfolder, the repo top's file; never from above the repo top (a run's worktree with no file
  of its own has none, though the house folder has one); a worktree's file fresh whatever its time;
  a main-checkout file absent while older than the lead's `startedAt` and present once written
  after it; the same after a server restart; a lead whose `cwd` moves into a worktree taking up
  the worktree's file. `plan` set by an event with `permission_mode: "plan"`, by a subagent's tool
  event too, cleared by another value, kept by SessionStart and SubagentStart. Prior art:
  `tests/server.test.ts`, `tests/phase.test.ts`, the fake's `startedAt` in `tests/fake-claude.ts`.
- **Seam 2, the pure page modules** (Vitest): the place rule's order; `leadsAfter` for arriving,
  leaving, a move before and after 20 s, only the newest counting, asking, stuck and resting never
  moving; a draw on a phase change, none on the same phase, on present to absent or on first sight;
  a draw held while asking and started once working; the draw's times from the route; every lead
  place in view from the king's camera at 1440 by 900, none covering the board's face or a worker,
  and at least 0.5 from every other place; the lead's route clear of the desks, the ledge, the
  furniture and every place; `inkedAt` easing and the hold; `framePace` at 60 while drawing.
  Prior art: `tests/town/interior.test.ts`, `tests/town/room-walks.test.ts`,
  `tests/town/trail.test.ts`, `tests/town/pace.test.ts`, `tests/town/view.test.ts`.
- **Seam 3, the page in a browser** (Playwright, headless, a stubbed stream, one spec at a time):
  the room's accessible list says "at the planning table" for a lead in plan mode, "at the watch
  spot" for one waiting on agents and "at the board" while one draws after its phase changes; the
  room's draw calls are the same before and during a draw; the frame pace is 60 while the board
  draws (a frame-rate test skips on CI only, as spec 6's and 7's do). Prior art:
  `tests/e2e/classroom.spec.ts`, `tests/e2e/room-walks.spec.ts`, `tests/e2e/pace.spec.ts`,
  `tests/e2e/frames.ts`.
- Every new test is seen to fail first. No threshold or budget is raised.
- **Command:** `npm test`.

### Live checks (by hand, recorded in the PR's review notes, not in `npm test`)

1. A real lead through phases: a `/workflow:to-spec` then `/workflow:to-tickets` session, watched
   in its house's room; the lead walks to the board at each `workflow phase` and the leg draws on.
2. A run in its worktree: a `--bg` run that enters its worktree and writes its own phase; its lead
   draws its own step, and the main lead's write does not walk it once it is in the worktree.
3. A server restart mid-phase (`npm start` taking over, then handing back): every lead keeps its
   phase and nobody walks.
4. Plan mode on and off: Shift+Tab into plan mode in a terminal lead; it walks to the planning
   table on its next prompt and back to its desk after leaving plan mode, each after its 20 s.
5. Headless PNGs: a lead at the planning table, at the watch spot, resting at its desk, and at the
   board mid-draw.

## Out of Scope

- Stations per step (decision 07's first model): the trail's stops are the steps.
- Anything outdoors: the town keeps today's places.
- Guessing a phase from the tool mix, a Skill call or Agent calls (ADR 0010).
- The Queen's yard: unchanged.
- A lead's slip or the line inside: the crown on the board is the one "your move" sign.
- The workflow plugin writing the phase more often (W11, carried by the user in claude-setup).
- What to run next from a house (spec 9).

## Further Notes

- Every pick not marked as the user's is taken on recommendation, from decision 07 (with "From the
  review" and "After the redirection"), decision 02, the whiteboard brainstorm's E3 and
  spec-list.md's spec 8.
- Taken on recommendation in this spec, each with its why:
  - a resting lead keeps its place and changes pose (decision 07: rest never moves anyone); at its
    desk it sits on the stool (spec-list's "a resting lead sits on the stool by its desk"), and at
    the planning table it stands at rest: both texts hold, and plan-mode turns end often, so a lead
    walking to its desk at every turn end would be restless;
  - the minimum stay applies to the lead too (decision 07: "for everyone");
  - the lead's draw starts at once, not after its 20 s: the step change is the moment to show;
  - the board holds its old picture until the lead reaches it: otherwise the ink would be drawn
    before the lead is there to draw it;
  - the cap moves when the ink ends rather than riding the ink: the clay pieces are built per
    picture, and moving them every frame would rebuild them each frame;
  - a change no lead draws still draws on: the board must never sit on an old picture;
  - a step back jumps (spec-list: "a step back shows by position only");
  - the watching fact read from the activity's shared prefix rather than a new field;
  - `Lead.phase` in the house phase's shape (decision 07);
  - the lead's front lane rather than the workers' back crossing;
  - the `draw` act with the `track` act's stick: no new part kind;
  - the lead's places module beside `interior.ts`: `interior.ts` is near 300 lines;
  - the three test seams of specs 6 and 7: no new seam.
- Changed during the build's review, taken on recommendation, why: **the board holds only while a
  lead is walking to it.** A lead that asked or was stuck while its phase changed held the board
  on its old picture without an end (and so did a step back), for as long as the question stayed
  open. Now only a lead on its way to the board holds it, and for the time that walk takes; an
  asking or stuck lead holds nothing, a step back never waits, and the lead's later draw is kept
  as a gesture (story 23), the simpler of that and dropping it, since the memory already works so.
- Changed during the build's review, taken on recommendation, why: **the crown stays with the cap
  while the ink draws.** The crown on the current stop jumped to the new stop while the ink and
  the cap were still on the old one, so the board said "your move" at a stop the trail had not
  reached.
- Changed during the build's review, taken on recommendation, why: **the places in the room.**
  The second place at the planning table stood behind its stools, about nine tenths hidden from
  the king's place; the table's front end has room for one lead only (the planners on their stools
  hide everything to its right, and the planning crowd's standing places are there), so the
  second stands by the table on the aisle's side (2.2, -2.5), facing it. Every first place keeps
  clear of the board's face and of every worker's place, is no more than half hidden by any one
  worker, and no more than half hidden by another lead's place, the desks and the board's edge
  included; so the watch spots moved to (-3.05, -2.6) and (-2.45, -2.65) and the board's edge to
  (-3.65, -3.45). Since the aisle-side place cannot be reached from the door at its own depth
  between the right wall's stools, a lead now comes in and leaves by the corridor along the right
  wall and the lane (`leadInRoute`, `leadOutRoute`), not by `roomRoute`.
- Facts this rests on: `startedAt` in ms on every list entry (live checks 2, check 4); a run's
  `cwd` moves into `<repo>/.claude/worktrees/<name>` on its first write, and its `workflow phase`
  writes the worktree's own file (recorder facts, 2026-12-06, fact 3); `permission_mode` on
  UserPromptSubmit, Pre/PostToolUse, Stop and SubagentStop, absent on SessionStart and
  SubagentStart, a subagent's events carrying the lead's mode (recorder facts, fact 2).
- The spec-list calls this the second to wait: the most fragile part, while the board already
  shows the step.
- No new package, no shader, no words in the room's picture, no binding line changes.
