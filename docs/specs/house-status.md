# Where a house stands: the treasure-trail board

Status: ready-for-agent
Serves: GOAL.md's "One glance tells you what needs you, what's burning and where each project is
heading", and "Every project tells Funtown what to show ... in one small, standard form that
Funtown reads directly, so showing a project never needs AI or costs tokens".

## Problem Statement

When I walk into a house I can't tell where its project stands. The classroom's whiteboard is a
small card of words (the phase, the note, the steps as a list) seen from far off, at 382 px wide in
a 1440 by 900 window. It says nothing about how many tickets are open, blocked or done, what is
parked, or which PRs are open and how many have merged. An old phase file looks as current as one
written a minute ago: Funtown's own said "Map" for days while the build went on. A build that runs
in a worktree writes its phase file there, so the house keeps showing the main checkout's old
file. The parcel table by the door repeats the PRs as boxes, and an asking figure raises a slip
that competes with everything else. I want a picture I can read from the back of the room, more
fun than a list, with the words only when I press for them.

## Solution

The house's room is seen from the king's place, just behind and above me at the back of the aisle,
and its whiteboard, grown to 7 by 3.2, is the centrepiece: a treasure trail.

- A marker road runs from a start flag to an X, one round stop per step of the phase file. Done
  stops are filled in the project's colour with a tick; the road is inked up to the current stop
  and grey dots ahead. More than 10 steps snake out along the top and back along the bottom.
- The current work's tickets are stones beside the current leg: filled for done, hollow for open.
  A red gate crosses the road while a ticket is blocked.
- The lead's captain cap is a magnet on the current stop. A gold crown magnet is the one "your
  move" sign inside: on the gate for a blocked ticket, or on the current stop while someone in this
  house has a card.
- Open PRs are coins stuck on the last leg before the X, rimmed in their check colour, with the
  Queen's teal seal when her review is ready. Merged PRs heap in an open chest on the ledge.
- With no phase file the board shows the start flag, a rolled-up blank map, the cap upright on the
  ledge, and the coins and chest. An old phase file (last written over 3 days ago) greys, an eraser
  wipes swathes through it, and the cap lies fallen on the ledge; the coins and chest stay bright.
- A click on the board, or Enter, walks me up the aisle while the camera eases close: the press.
  The picture shrinks into the board's top, step names appear under the stops, and three columns of
  words fill the bottom: where the project is, the ticket counts, and the PRs and the newest parked
  idea. Esc walks me back.

The server reads the phase file's new optional fields (`summary`, `tickets`, `parked`) and its
modification time, picks the newest phase file among the house folder and its sessions' repo tops,
and passes on each house's merged-PR count. The plain list's house heading shows the summary, the
three counts and the file's age, with grey badges for an old or missing file. Nothing changes in
the town outside.

## User Stories

1. As a user, I want to see a house's room from the king's place, just behind and above me at the
   back, so that the whiteboard is the first thing I see when I walk in.
2. As a user, I want the whiteboard bigger (7 by 3.2) and about 624 px wide in a 1440 by 900
   window, so that I can read its picture from the back of the room.
3. As a user, I want the plan drawn as a road from a start flag to an X, one stop per step, so that
   where the project is reads as a place on a map, not a list.
4. As a user, I want done stops filled in the project's colour with a tick and the road inked up to
   the current stop, so that how far along it is reads at a glance.
5. As a user, I want the road ahead dotted grey, so that what is left reads as not yet walked.
6. As a user, I want a plan of more than 10 steps to snake out along the top and back along the
   bottom, so that up to 24 steps still fit.
7. As a user, I want a step back (Review to Build) to show by position only, so that the board
   says what the file says now and remembers nothing.
8. As a user, I want a phase that isn't among the steps to mark no stop, and a phase with no steps
   to get one stop, so that any workflow's file draws something honest.
9. As a user, I want the current work's tickets as stones beside the current leg, filled for done
   and hollow for open, so that how much is left reads from the back without counting words.
10. As a user, I want the road under the stones to stay grey, so that filled against hollow carries
    the count alone.
11. As a user, I want a red gate across the road while a ticket is blocked, so that I see work has
    stopped and waits on someone.
12. As a user, I want the lead's captain cap on the current stop, so that I see where the lead is
    working.
13. As a user, I want one gold crown magnet as the only "your move" sign inside, so that I never
    have to weigh two signs.
14. As a user, I want the crown on the current stop (or the start flag) while someone in this house
    has a card, so that a waiting ask shows on the board too.
15. As a user, I want the crown on the red gate while a ticket is blocked and the file isn't old,
    so that I see which thing waits on me.
16. As a user, I want an asking figure inside to raise no slip, so that the crown is the one sign.
17. As a user, I want open PRs as coins on the last leg before the X, rimmed in their check colour,
    so that what is about to land sits next to the goal.
18. As a user, I want a coin whose Queen's review is ready to carry her teal seal, so that I see
    which PR has her word waiting.
19. As a user, I want a click on a coin to open the PR pane, as a parcel click does today, so that
    I can act on a PR from the board.
20. As a user, I want merged PRs heaped in an open chest on the ledge under the X, so that what has
    landed reads as treasure won.
21. As a user, I want the chest empty until the house's merged PRs are first read, so that it never
    shows a guess.
22. As a user, I want the parcel table by the door gone, so that the PRs show once, on the board.
23. As a user, I want a house with no phase file to show a start flag, a rolled-up blank map and
    the cap upright on the ledge, with the coins and chest as for any house, so that I see there is
    no plan without being told something is asking me.
24. As a user, I want no question mark on a board with no phase file, so that "no plan" is never
    read as "asking you".
25. As a user, I want a phase file last written over 3 days ago to grey, with eraser swathes and the
    cap fallen on the ledge, so that an old picture never looks current.
26. As a user, I want an old file's gate to fade with the rest and carry no crown, so that an old
    blocked ticket doesn't keep asking for me.
27. As a user, I want the coins and the chest to stay bright on an old file, so that what comes
    fresh from GitHub still reads as fresh.
28. As a user, I want no usage on the board, so that the stats panel stays the one place for it.
29. As a user, I want no words on the board at rest, so that the picture stays a picture.
30. As a user, I want to press the board with a click or with Enter, so that I get the words only
    when I want them.
31. As a user, I want the press to walk me up the aisle in about 1.8 s while the camera eases close,
    so that the change feels like stepping up to the board.
32. As a user, I want the pressed words at least 15 px on screen in a 1440 by 900 window, so that I
    can read them comfortably.
33. As a user, I want the press to shrink the picture into the board's top and name each step under
    its stop, so that the map and its words line up.
34. As a user, I want the press's left column to give the project, the step's name and number
    ("Build, step 6 of 8"), the spec when there is one, the summary and "Written 3 min ago", so
    that I know where the project is and how fresh that is.
35. As a user, I want the press's middle column to give the three ticket counts, blocked in red, so
    that I see exactly what the stones mean.
36. As a user, I want the press's right column to list the open PRs with their checks, the merged
    count and the newest parked idea, so that the coins and the chest have their numbers.
37. As a user, I want an old file's press to add "Not written since 28 Nov (7 days). It may no
    longer be true.", so that I know how far to trust it.
38. As a user, I want a press with no phase file to say "No phase file. Funtown shows what one
    says; any agent or workflow can write .claude/phase.json.", so that I know how to get a trail.
39. As a user, I want Esc to walk me back from the press before it leaves the room, so that one key
    steps back one layer at a time.
40. As a user, I want Enter to press the board only when no pane or card takes Enter, so that an
    answer key never moves the camera.
41. As a user, I want the leads at the front left by their desk, beside the board, so that no lead
    stands in front of it.
42. As a user, I want more leads in a row along the front left, then the front right, so that a
    busy house still keeps the board clear.
43. As a user, I want subagents to keep today's desks, so that this spec changes only what the
    board needs.
44. As a user, I want the house to show the newest-written phase file among its folder and its
    sessions' repo tops, so that a build running in a worktree shows on the board.
45. As a user, I want a run that moves into its worktree on its first write to switch the house to
    that worktree's file once it is the newest, so that the board follows the run.
46. As a user, I want a read-only run that never moves to leave the house on the house folder's
    file, so that nothing changes when nothing was written.
47. As a user, I want the phase file to carry an optional one-line summary, ticket counts (open,
    blocked, done) and the newest parked idea, so that any workflow can tell Funtown where it is
    without Funtown knowing its names.
48. As a user, I want a field with a wrong type dropped and the rest of the file kept, so that one
    bad value never blanks the board.
49. As a user, I want each house to carry its merged-PR count from the call Funtown already makes,
    so that the chest costs no new gh call.
50. As a user, I want two houses in one repo to show the same merged count, so that the count is
    honest about where it comes from.
51. As a user, I want the plain list's house heading to show the summary (the note when there is
    none), chips for the three counts and the file's age, so that the words view says the same as
    the board.
52. As a user, I want a grey "old: N days" badge on an old file and a grey "no phase file" badge in
    the plain list, so that the list warns as the board does.
53. As a user, I want the board's words in the page's accessible list, so that a screen reader can
    read the board without pressing it.
54. As a user, I want a calm room to keep the frame pace at 30, so that the board costs no battery
    while nothing moves.
55. As a user, I want the board drawn with one extra draw call and no new shader, so that the room
    stays as cheap as today's.
56. As a user, I want the town outside unchanged (no step board, no pennant, no red tag), so that
    the town still shows only what needs me.

## Implementation Decisions

### The phase file (server)

- `parsePhase` reads three more optional fields, by ADR 0005's rule (addition only, unknown fields
  ignored, a wrong value dropped and the rest kept):

  ```
  summary?: string                                     one plain line
  tickets?: { open?: number, blocked?: number, done?: number }
  parked?:  { newest?: string }
  ```

  - Each count must be a whole number of 0 or more; any other value is dropped. A `tickets` that
    isn't an object, or keeps no count, is dropped. A `parked` that isn't an object, or whose
    `newest` isn't a string, is dropped.
  - A `summary` or `newest` that isn't a string is dropped. Strings are passed on as written; the
    page cuts each at 200 characters.
  - Blocked means waiting on a person or a failed try, never on another ticket; Funtown only shows
    the number, the writer decides.
- **No `tickets.names`.** The user's answer to W15 ("For now counts are enough") settles it: the
  press shows counts only, and a `names` field is ignored like any unknown field. The planning
  notes agree (decision 18's last section, the spec list's last section and its gate line); the
  older lines in the spec list's spec 6 section that mention names predate that answer.
- The server reads the file's modification time and passes it as `at` (ms). The page judges "old"
  from `at` and its own clock, as it does fog: over 3 days (one constant) is an old phase file.
  - Beat: a time field in the file. Why: the disk's time can't be forgotten or faked by a writer.
- `House.phase` gains `summary?`, `tickets?`, `parked?` and `at`.

### Which phase file a house shows (server)

- At every poll, a house's candidates are its own folder and the repo top of each listed session in
  it: the first folder up from the session's current `cwd` that holds `.git` (a folder or a
  worktree's file), never climbing above the house folder; none found means the house folder.
- The house shows the newest-written candidate that parses (by modification time; a tie keeps the
  house folder's). An unreadable candidate is logged once until it changes, as today, and skipped.
- Because the rule reads each session's current `cwd` at every poll, a run that starts in the main
  folder and moves into `<repo>/.claude/worktrees/<name>` on its first write switches the house to
  its worktree's file as soon as that file is the newest. A read-only run never moves and reads the
  house's file.
- The characters' tags come from the shown file, as they come from the house's file today.
- Beat: the house folder's file only (decision 18's first pick). Why: a build in a worktree wrote a
  file the board never saw (second review, finding 2, fix b).
- Beat: merging every session's file. Why: two files can disagree, and one newest file is the
  truth the writer last wrote.

### Merged PRs per house (server)

- `House.merged?: number`: the house's merged PRs, each counted once by its link, from the house's
  last good read in the merged-PR poll the server already makes (every 10 minutes). Absent until
  the house's first read; a failed read keeps the last count. A folder with no GitHub repo reads 0.
  The steward's house, never polled, has none.
- Two houses in one repo show the same count.
- Beat: a new gh call per house. Why: the stats panel's call already returns every merged PR with
  its link, per house.

### The room from the king's place (page)

- **The camera** stands at the king's place: a view fixed relative to the board, about where the
  prototype put it (behind and above the king at the back of the aisle, slightly right, looking at
  a point just under the board's middle), so the board is about 624 px wide (43% of the width) in a
  1440 by 900 window. In a narrower window the view steps back until the board and its ledge fit
  with a margin. It is a pure function in the view module, beside `viewOf`.
  - Beat: today's fit of the whole room. Why: it puts the board at 382 px and its top outside the
    tilt-shift's band, and it changes with the number of desks.
- **The board** is 7 by 3.2 on the front wall, with a deep ledge at its foot (deep enough for the
  chest and a fallen cap). The room is wide enough for it and for the leads beside it.
- **The leads** stand at the front left by their desk, beside the board. More leads stand in a row
  back along the front left, then the front right. From the king's place no lead's figure covers
  the board.
- **The parcel table goes.** Open PRs are coins on the board. A coin is a pickable thing like a
  parcel today: a click opens the PR pane, its hover plate names the PR, and it is a button in the
  accessible list.
- **No slip inside.** A lead or subagent with a card shows no raised slip in the room; a stuck one
  keeps its stars. The crown magnet is the one "your move" sign.
- **Subagents keep today's desks** until the next spec. The aisle up the middle stays clear for the
  press's walk.

### The trail's model (page, pure)

- `boardOf` becomes the trail's pure model: from the house, whether any of its characters has a
  card, and the page's clock, it gives everything the painter and the pieces need, in the face's
  own coordinates (a 2048 by 936 canvas): the state (`none`, `old` or `fresh`), the road's route,
  each stop with its place and state (done, now, later), the inked length, each ticket stone's
  place and state, the gate's place, where the cap goes (on the current stop, upright on the ledge,
  or fallen on the ledge), where the crown goes (on the gate, on the current stop, on the start
  flag, or nowhere), each drawn coin's place, rim and seal, the chest's coin count, and the press's
  words.
- **The route:** one winding row up to 10 steps; more snake out along the top and back along the
  bottom (24 at most, the contract's cap). Stops sit by position along the route. The current leg
  (from the current stop to the next, or to the X from the last) is drawn longer when it holds
  stones; the last leg holds the coins.
- **Stops:** before the current one done, the current one now, after it later. A phase not among
  the steps marks no stop (every stop later). A phase with no steps gets one stop.
- **Stones:** one per counted ticket (done, then blocked, then open), beside the road on the current
  leg; with no current stop, on the first leg. At most 30 stones are drawn; above that the 30 keep
  the done share, rounded, and the press gives the exact numbers. Stones are spaced and big enough
  to read from the king's place (smaller past 18). No `tickets` field draws no stones.
  - The stones ride the current leg and jump to the next leg with the phase (the spec list's pick 2,
    "accept the jump"): `tickets` holds the current work's tickets, so the stones say what is left
    of the work now. The glossary's "Ticket stone" says so.
- **The gate:** one red gate across the road at the first blocked stone while `tickets.blocked > 0`.
  On an old file it fades with the rest.
- **The cap magnet:** on the current stop; upright on the ledge with no phase file or no current
  stop; fallen on the ledge when the file is old.
- **The crown magnet** (one at most):
  - while a character of this house has a card: on the current stop, or the start flag when there
    is none;
  - else while a ticket is blocked and the file isn't old: on the gate;
  - else none.
  - The card wins when both hold, taken on recommendation: an ask is tier 1 of the urgency list
    (ADR 0006) and is live, while a blocked count is only as fresh as the file.
- **Coins:** the first 6 open PRs (newest number first) are drawn on the last leg; the press lists
  every one. Each rim is its check colour: green, amber while running, red, grey for none. A coin
  whose review is `ready` carries the Queen's teal seal. With no phase file there is no last leg:
  the coins lean on the ledge beside the chest (the prototype's place).
- **The chest:** on the ledge under the X (at the ledge's right with no phase file); it heaps at most
  40 drawn coins for `House.merged`, and is empty while `merged` is absent.
- **No file:** the start flag and a rolled-up blank map, the cap upright on the ledge, the coins and
  the chest. No question mark.
- **Old file:** the same model as fresh, with the state `old`: the painter greys it and wipes eraser
  swathes through it, the cap lies fallen, the gate carries no crown. Coins and chest stay bright.
- **No usage on the board.**

### The press's words (page, pure)

- Part of the same model. Three columns under the shrunk picture, and each step's name under its
  stop:
  - **left:** the project; the step's name and number ("Build, step 6 of 8"), or the phase alone
    when it isn't among the steps; "Spec: <spec>" when the file has one; the summary (the note when
    there is none); "Written 3 min ago".
  - **middle:** "Tickets", then the three counts ("7 done", "4 open", "1 blocked", blocked in red
    when above 0); "No ticket counts in the phase file." without `tickets`.
  - **right:** "PRs", one line per open PR (number, title cut to fit, check state, "draft" when
    so), at most 6 then "and N more"; "N merged" ("merged: not read yet" while absent); "Newest
    parked idea" and its line when there is one.
- **Old file:** a band across the words: "Not written since 28 Nov (7 days). It may no longer be
  true." (day and short month in the page's locale, whole days).
- **No file:** the left column holds the project and "No phase file. Funtown shows what one says;
  any agent or workflow can write .claude/phase.json."; the right column the PRs as above.
- Ages read "Written just now", "3 min ago", "2 h ago", "4 days ago". Strings are cut at 200
  characters, then to fit their column with "…".
- The same words are the board's lines in the page's accessible list, always (pressed or not),
  replacing today's board lines, so a screen reader reads the board without the press.

### Drawing the board (page)

- The face is one `CanvasTexture` (2048 by 936, about 10 MB with mipmaps) on a plane with a plain
  `MeshBasicMaterial`, casting no shadow and with no outline. It is repainted only when the model
  (or the press) changes, compared by value: a new state frame with the same facts repaints
  nothing. The page re-evaluates the model once a minute for the age (old crossing, "Written N min
  ago").
  - The canvas stays 2048 wide at a pixel ratio of 2, taken on recommendation: the pressed board is
    about 2,500 device pixels wide there, so 4096 (about 40 MB) would buy little. The live check at
    ratio 2 confirms the pressed words stay sharp; if they don't, the width becomes 3072.
- Words are in the bundled Recursive, painted after `document.fonts.load`; shapes paint at once.
- The clay pieces (cap, crown, chest, coins, the rolled-up map is painted, not clay) are the
  town's part kinds drawn as instances through `Parts`, placed from the model's face coordinates,
  never `Clay` meshes. Their draw calls don't grow with how many coins, stones or merged PRs there
  are. The board's frame and ledge are parts too, so the board and its pieces cost about +1 draw
  call over today's whiteboard; the live check measures it.
- No new shader. The fixed CSP holds: the canvas is painted from the page's own code.
- Pace: the face's repaint marks the texture for upload and the next calm frame draws it; a calm
  room stays at 30.

### The press (page)

- **Opening it:** a click on the board, or Enter in the room when no pane or card takes Enter (and
  no typing place has focus). The king walks up the aisle in about 1.8 s while the camera eases to
  the board view.
- **The board view:** a pure view in the view module, about 15% closer than the prototype's
  close-up, so the board is about 1,280 px wide in a 1440 by 900 window and the smallest pressed
  word (24 px on the canvas) is at least 15 px on screen. In a narrower window it steps back until
  the board fits.
- **What changes:** the face repaints with the picture shrunk into its top, step names under each
  stop, and the words; the pieces move with the shrunk picture.
- **Closing it:** Esc walks the king back and the camera eases back. The press is a new kind in
  `useLayer`'s order, between the pane and the classroom: Esc closes an open pane first, then the
  press, then the room. A second click on the board also closes it. Leaving the room closes it.
- Coins stay pickable while pressed. The board's button in the accessible list says whether it is
  pressed (`aria-pressed`).

### The plain list (page)

- The house heading keeps the phase badge, the goal and the spec, and gains: the summary (the note
  when there is none, in the note's place), chips for the three counts (blocked in red when above
  0, none without `tickets`), and "written <age>".
- A grey "old: N days" badge on an old file; the phase badge greys too.
- A grey "no phase file" badge on a house with no phase file, except the steward's house (not a
  project), taken on recommendation.

### Nothing new in the town

- No step board, no pennant, no red tag. What the town keeps outside is the next spec's.

### Contract lines (CLAUDE.md)

- **Workflow:** the phase-file shape gains `summary?`, `tickets?: { open?, blocked?, done? }` and
  `parked?: { newest? }` with the rules above; add "Funtown also reads the file's modification time;
  a file last written over 3 days ago is an old phase file" and "a house's phase is the
  newest-written phase file among the house folder and its listed sessions' repo tops".
- **State:** `House.phase` gains `summary?`, `tickets?`, `parked?` and `at`; `House.merged?: number`,
  the house's merged PRs, each counted once by link, absent until the house's first read.
- **Map:** `interior.ts` (`boardOf` the trail's pure model, the leads at the front left, no parcel
  table), `Classroom.tsx` (the king's-place camera, the canvas board, the clay pieces, the press),
  `view.ts` (the king's-place and board views), `keys.ts` (the press's layer), `merged.ts` (per
  house), the plain list's house heading; "words only on the board" becomes "words only on the
  pressed board".
- **Binding lines:** none change. Words stay inside a house and show only on the press (and in the
  plain list). No new shader.
- **GLOSSARY:** Summary (of a phase), Ticket counts, Parked idea, Old phase file, Spec, The trail,
  Stop, Ticket stone, The gate, PR coin, The chest, Cap magnet, Crown magnet, The press, The king's
  place.
- A CHANGELOG line.

### Taken on recommendation (no question was asked; each with its why)

1. No `tickets.names`: the user's W15 answer, which the gate line repeats.
2. One crown, the card winning over a blocked ticket: an ask is tier 1 and live.
3. Stones and gate on the first leg when no stop is current: the counts still read at a glance.
4. At most 30 stones and 6 coins drawn, 40 merged coins in the chest: the prototype's stress board
   stayed readable at those numbers; the press gives the exact ones.
5. The canvas stays 2048 wide at ratio 2: the pressed board is about as wide in device pixels.
6. The press's words are also the board's lines in the accessible list, and the board's button
   carries `aria-pressed`: a screen reader reads the board, and the browser tests read the same
   words without reading pixels.
7. A second click on the board closes the press: the click that opened it is the natural undo.
8. "Spec: <spec>" on the press's left column: the glossary pins "Spec" because the board shows it.
9. No "no phase file" badge on the steward's house: it is not a project.

## Testing Decisions

- A good test drives a public seam and checks what the user or the page receives: the state frame
  a server sends, the model a pure function returns, what the accessible list says, what a key
  does. It never checks private helpers or pixels it doesn't have to.
- **Seam 1, the server's state** (Vitest, a real server on port 0 with the fake `claude` and `gh`,
  temp folders): the new fields and their drop rules; `at` follows the file's modification time;
  the newest-file rule across the house folder and a listed session's worktree (a folder with a
  `.git` file inside the house), including a session whose `cwd` moves from the main folder into
  its worktree between polls, and a read-only session that never moves; an unreadable newer file
  is skipped and logged once; `House.merged` counts by link, is absent until the first read, keeps
  its count after a failed read, and two houses in one repo agree. Prior art: `tests/phase.test.ts`,
  `tests/merged.test.ts`, `tests/houses.test.ts`.
- **Seam 2, the pure page modules** (Vitest): the trail model (stops by position, a step back, a
  phase not among the steps, no steps, more than 10 steps in two rows, stones and their cap, the
  gate, the cap's three places, the crown's rule, coins and seals, the chest, no file, an old file
  at 3 days, the press's words and the band and the no-file line, cuts); the leads' spots (none
  covers the board from the king's place); the king's-place and board views (the board's width on
  screen at 1440 by 900, the smallest pressed word at least 15 px, the board fitting a narrow
  window). Prior art: `tests/town/interior.test.ts`, `tests/town/view.test.ts`.
- **Seam 3, the page in a browser** (Playwright, headless, a stubbed stream, one spec at a time):
  the room opens with the board's words in the accessible list; a coin opens the PR pane; a click
  on the board and Enter press it (`aria-pressed`), Enter with a pane open doesn't; Esc closes a
  pane, then the press, then the room; no slip inside; the town shows no words before and after;
  the board's draw calls don't grow with coins and merged PRs, and a calm room keeps pace 30. Prior
  art: `tests/e2e/classroom.spec.ts`, `tests/e2e/pace.spec.ts`, `tests/e2e/frames.ts`
  (`watchFrames`).
- **The plain list** (Playwright): the summary, the chips, the age and the two grey badges. Prior
  art: `tests/e2e/glance.spec.ts`, `tests/e2e/panel.spec.ts`.
- Every new test is seen to fail first.
- **Command:** `npm test` (Vitest, then the Playwright specs, one at a time).

### Live checks (by hand, recorded in the PR's review notes, not in `npm test`)

1. The board from the king's place at 1440 by 900 at pixel ratios 1 and 2, rendered headless to
   PNG: about 624 px wide; the canvas stays 2048 wide and its memory is noted.
2. A hand-written phase file with the new fields (summary, tickets with a blocked one, parked),
   rendered at rest and pressed.
3. A run's worktree whose `cwd` moves on its first write: the house switches to its file once that
   file is the newest (on the user's Mac, with a real `--bg` run; written as steps with expected
   results).
4. An old file (written over 3 days ago) and no file, rendered at rest and pressed.
5. A calm room: pace 30, and the draw calls against today's room for the same house (target +1).
6. The pressed words at least 15 px on screen at 1440 by 900.
7. The frame-time benchmark is for a quiet Mac, run by hand after `uptime`, never beside other work.

## Out of Scope

- Ticket names on the press (W15: no); Funtown finding names itself is parked.
- Workers at stations, the room drawn as instanced parts, the stop sign (the next spec,
  `yard-workers`); the lead walking to the board on a step change (`yard-lead`).
- Anything new in the town outside: no step board, pennant or red tag.
- Usage on the board.
- Remembering done stops across a step back, or drawing stones on the leg where they were cut (an
  optional `tickets.step` field could come later by ADR 0005's rule).
- The workflow plugin writing the new fields (claude-setup items W9 to W12, carried by the user to
  a session there); this spec builds on hand-written files.
- An "Ask the Queen where this stands" button.

## Further Notes

- The look is the user's pick: take A, the treasure trail, in the planning folder's whiteboard
  prototype, with its four changes (stones beside the road, no question mark, the tickets' leg
  settled as "accept the jump", pieces as instanced parts and the crown as the one sign). The
  optional 3-second blind read was skipped at the user's "go"; if the stones still misread in use,
  B's doors go under the trail.
- The prototype measured +1 draw call for the board in a room drawn entirely as instanced parts.
  Today's room still draws its walls, desks and figures as clay meshes; the board's frame and ledge
  move to parts here, the rest moves in the next spec.
- Phase-file text reaches the page only as canvas text and React text: no raw HTML, the fixed CSP
  stays.
