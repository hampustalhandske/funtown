# Continue here

Status: ready-for-agent
Serves: GOAL.md's Desk and its test "at least 90% of answers to waiting sessions are given in Funtown": a session I
began in a terminal can move into Funtown without losing who it is, so its later asks, letters and answers are
Funtown's.

Gate: G0 holds (spec 6, plain-start, #67, merged into main and installed). The five-working-day count of where new
sessions start, which the planning set as this spec's gate (decision 08's kill criterion, review M6), is skipped by my
decision of 2026-12-17; it stood at Funtown 0, terminal 7 after three days. Nothing here waits on the count. W5
answered yes: ADR 0014 is written with this spec. `claude --version` on 2026-12-17: 2.1.351, past the 2.1.345 that
spec 3's gate verified, so that gate's runs 1 to 4 are run again before the build (G0, item 4), with the build gate
checks below.

## Problem Statement

Most of my sessions start in a terminal. When I'm done typing there and want the session to go on where I can see
it, answer it and leave it running, Funtown offers nothing. The moment I exit the terminal, the session leaves the
list and its character is gone from the town, with its letter. The only way I know to move it, `/bg`, gives it a new
id and none of Funtown's settings: its letters and answers no longer join up, and it has no status line. Spec 6 took
the `/bg` hint off the panel for that reason and left nothing in its place.

## Solution

When I exit a terminal session that lives in one of my projects, its character doesn't vanish. For 12 hours it
stays by its house's door, in the resting pose and greyed: an **ended terminal session**. It is never loud, never in
the line, never in the urgency list.

I click it, or its greyed row in the work view, and its panel opens with its newest letter and a message box. I
write what I want next and press **Continue here** (or Cmd+Enter). Funtown runs `claude --resume <its id> --bg` with
a lead's settings and my message, in its own folder. The same session, under the same id, becomes a lead in the
house: its panel opens with its terminal shown, its letters still there, and its asks come as cards from then on.

If its terminal is in fact still open, Claude would only make a copy: Funtown stops the copy at once and says "The
terminal is still open; exit it first."

A live terminal session's panel says how to get there: "To bring it here: type /exit in its terminal, then Continue
here keeps its id and letters." When I do, the open panel turns into the ended session's panel in place.

## User Stories

1. As a user, I want a terminal session I exited to stay in its house for a while, so that I can pick it up after
   lunch.
2. As a user, I want it to look ended and not resting, so that I never mistake it for a session waiting on me.
3. As a user, I want an ended session never to chime, toast, flag, alert or join the line, so that the town stays
   calm about things that wait on nobody.
4. As a user, I want Space never to walk to an ended session, so that the urgency list stays what needs me.
5. As a user, I want an ended session gone after 12 hours, so that yesterday's terminals don't crowd my doors.
6. As a user, I want only the newest three by each door, so that a busy day doesn't bury a house.
7. As a user, I want every ended session listed in the work view, so that the plain list hides none of them.
8. As a user, I want an ended session's panel to show its newest letter, so that I remember where it stopped.
9. As a user, I want to see when it ended and in which folder, so that I pick the right one.
10. As a user, I want to continue it with one message and one press, so that moving it costs no more than typing my
    next line.
11. As a keyboard user, I want Cmd+Enter in the message box to continue it, and Enter to make a new line.
12. As a user, I want the continued session to keep its id, so that its letters, cards and answers stay one story.
13. As a user, I want its panel to open with its terminal shown and the keyboard in it, as any lead I start, so that
    I can go on typing.
14. As a user, I want what I type while it starts to reach it, as after any start from the keyboard.
15. As a user, I want a slow continue never to take my screen if I moved on, and a note with Open instead.
16. As a user, I want a continue that fails to say why and keep my message.
17. As a user, I want a continue whose terminal is still open to be refused with no copy left running, so that I
    never have two sessions with one past.
18. As a user, I want a second press, or a second page, never to start a second copy.
19. As a user, I want a session whose folder is gone, or no longer in an added project, to say so, so that Funtown
    never starts work somewhere I didn't add.
20. As a user, I want a session I marked terminal-only to leave no ended character and offer no Continue here, so
    that "keep it in its terminal" holds after it ends too.
21. As a user, I want a session I moved with `/bg` not to also stand there as ended, so that one session is one
    character.
22. As a user, I want `/clear` in a terminal not to leave an ended copy of the old id behind while the terminal still
    runs.
23. As a user, I want the live terminal session's panel to tell me how to bring it here, without advice that costs
    it its id.
24. As a user, I want the panel I had open to become the ended panel when I type /exit, so that I can write my
    message straight away.
25. As a user, I want a session I resume in my own terminal instead to stop being ended at once.
26. As a user, I want a lead's earlier letter still on it after it continues, and after any time it left and came
    back under the same id.
27. As a user, I want removing a project to drop its ended sessions too.
28. As an engineer, I want the exact command Funtown ran named in the glossary and the Contracts, so that nothing is
    hidden.
29. As an engineer new to the code, I want the ended sessions kept in one place on the server and drawn from one
    State field.

## Implementation Decisions

### What the code does today (read at f3945c0)

The planning predates specs 3 to 6. Where it and the code differ, the code wins:

1. **A session that leaves the list is forgotten whole.** The reducer's forget drops the lead with its newest letter.
   The journal still has the letter, and a server start reloads every session's newest letter of the last 7 days, so
   today a lead that comes back under the same id shows its letter only after a restart.
2. **`/letters?lead=` answers only for a listed lead** (404 otherwise).
3. **A terminal session has no short id;** the list gives it `kind: interactive`, a `pid` and a `name`. The server
   keeps the pid (for Jump), off the State.
4. **Starts run through one module,** `startBackground` in the agents module, which returns the short id from stdout
   and only stdout. Its failure reason is stderr.
5. **The page's starts machinery** (`Starts.tsx`, `starts.ts`) already does all a Continue needs once it has a 201
   with a short id: open the lead's panel with its terminal when listed, the Ready and failure notes, "moved on",
   keys kept for a lead started by the keyboard.
6. **Terminal-only marks outlive the listing** (the marks file keeps a session's time when it leaves the list), so
   the server can tell, after a session ends, that it was marked.
7. **The panel's terminal section** shows Go to terminal and the Terminal-only button; spec 6 removed the "press ← or
   type /bg" line there with nothing in its place (CHANGELOG 2026-12-14 17:30). A background session's panel has the
   attach line, whose hint stays as it is.

### 1. Ended terminal sessions, on the server

When a good list no longer holds a session that the last list held, the reducer records it as ended if all of these
hold:

- it was a terminal session (`kind: interactive`), not the steward;
- its `cwd` is inside an added project (the house rule: `houseOf` gives an added project's folder);
- it is not terminal-only (no mark in the marks, whether set by the button or the variable);
- no session still listed has its pid (a `/clear` or anything else that changes the id inside the same process);
- no background session first listed in this list or the one before has its `name` and `cwd` (a `/bg` move, which
  keeps the name and cwd and gives a new id; the new row is listed up to half a second before the old one goes, so
  one list can hold both).

The record is `{ sessionId, name, cwd, endedAt, letter? }`: the lead's name as it was shown, its own folder, the
server's clock when the list first lacked it, and its newest letter's `at`. Memory only, like `started`: a restart
forgets them. Beaten: a file (parked in the planning; a restart is rare and a terminal session can always be resumed
by hand).

A record goes when: 12 hours have passed since `endedAt`; the session is listed again, whatever its kind (I resumed
it in a terminal, or Continue here worked); or its project is removed. Checked at every list and at every change of
projects. (A mark can't arrive while it is ended: only a listed session can be marked.)

### 2. Letters by session id

The reducer keeps each session's newest letter by its id whether or not it is listed, as the journal does: an entry
goes once it is older than the journal's 7 days. A session never listed loses its letter with its other hook data after
`unlistedMs`: only a session that was listed keeps it. `/letters?lead=` answers for a listed session and for an ended one;
404 for any other. So a continued session, a background lead that was stopped and woken by an attach, and a terminal
session resumed by hand all show their letter again under the same id. Beaten: carrying the letter on the ended
record and handing it back at a Continue (two paths for one fact; a resume by hand would still lose it).

### 3. The State

A house gains `ended?: [{ sessionId, name, cwd, endedAt, letter? }]`, newest first, absent when empty. Leads,
`cards`, `closed` and every other field are unchanged. An ended session is never a lead, so nothing that reads leads
(the urgency list, glance, the line, alerts, the menu bar, the opens log, the 90% count, the room) sees it. Beaten:
an ended lead with a new stage (every reader of leads would need to learn to skip it).

### 4. `POST /sessions/continue { session, message }`

Page token and Origin, as every start route; 64 KB body cap. In the start routes module.

| Case | Answer |
|---|---|
| `session` not a string or not a lowercase UUID, `message` not a string | 400 |
| `message` empty, over 16 KB, or starting with `-` (the prompt rule of `/runs`, its words) | 400 with the reason |
| no ended record for `session` (unknown, expired, listed again, never a terminal session) | 404 |
| a continue of this session already in flight, or one answered 201 and not yet listed (for `unlistedMs` at most) | 409 "It is already continuing here." |
| its `cwd` no longer exists as a folder | 409 "Its folder is gone: <cwd>" |
| its `cwd` is no longer inside an added project, its real path read at the request | 404, as unknown: removing the project drops its ended records (section 1) |
| Claude printed a short id that is not the first 8 characters of `session` (a copy) | the copy is stopped with `claude stop <copy id>`, then 409 (below) |
| `claude` failed | 500 "Couldn't continue the session: <reason>", as `/sessions` |
| `claude` ran past `startMs` and was killed | 500 as above, adding "It may have started anyway: look for it in its house before you try again."; 409 "It is already continuing here." for `unlistedMs` |
| otherwise | 201 `{ id }`, the short id |

The call is `claude --resume <session> --bg --settings <leadSettings> <message>` in the record's `cwd` (its real path), through the
same runner as every start (no shell, the cleaned environment, `startMs`), with `--settings` exactly a lead's (no
worktree, Funtown's status line). No `--model`, no agents' model: the session goes on with what Claude resumes it on.
The message is the last argument, one word. The id, cwd and message reach the child only as arguments.

**A copy** is told by the id, not by words: `--resume <id> --bg` keeps the id when it continues and prints a new one
when it copies, on its `backgrounded · <id>` line, the only place the id is read from. The runner gives the stderr too. The 409's text is "The terminal is still open; exit it first." when
the stderr's `note:` line says the session is open in another Claude Code process, else "Claude started a copy
instead: <the note line, or 'no reason given'>". Either way it adds "The copy is stopped." When `claude stop` fails,
the 409 says "The copy <id> is still running: close it from its panel." and the failure is logged (`server
continue`). The stopped copy stays in `claude agents --all`; Funtown never removes a conversation. Beaten: parsing
the note's wording as the rule (live-only words that may change between versions).

Why a 409 can happen at all: an ended record exists only while the list lacks the session, so the terminal being open
is a race (the list lags, or I resumed it by hand a moment ago) or a session Claude saved with background options of
its own ("keeps its own saved options, so the flags you passed started a copy").

The record stays through the 201 so that the character stands still until the lead is listed (a gap would make it
walk down the lane and back); it goes when the session is listed.

### 5. The town

An ended session is drawn by its house's door in the **resting pose, greyed**: its costume's colours faded toward
grey, no letter, flag or sign. It stands in the resting leads' places (the porch, then the rows), after the house's
resting leads; at most the three newest per house are drawn. Its key is the lead's own, `<lead>/<lead>`, so a resting
terminal lead that exits stays where it stood and turns grey, and a continued one walks in at the door as any lead
that starts working. Clicking it opens its panel; hovering shows its name as a resting lead's does. It is not drawn
in the room (`#in=`): the room shows leads, and the house's door is where an ended session waits. Nothing about it is
loud, so it never changes the frame pace except while it walks.

No prototype was made: the look is the resting pose that exists, greyed.

### 6. The work view

The house's list gains one greyed row per ended session after its leads: "<name> · ended in its terminal <age> ago",
`<age>` in the phase badge's words. Clicking it opens the same panel. No count chip, no red border, no "Needs you"
row.

### 7. The ended session's panel

- Its name; "Ended in its terminal <age> ago"; its folder, relative to the house when inside it.
- Its newest letter (the Letters part, by session id).
- A message box (a typing place: Enter is a new line, Cmd+Enter continues), with a **Continue here** button below it,
  disabled only while the message is empty (with the words "Write its next message first." beside it) or while a
  continue posts.
- The line under it: "Runs it again here under the same id, with your message first. Its terminal must be closed."
- No Go to terminal, no Terminal-only button, no attach line, no Close session.

Continue here is a lead start for the starts machinery: posted through it, "Starting..." beside the button, no
second press, keys typed after a keyboard start kept for the lead, and when the lead is listed its panel replaces this
one with its terminal shown and focused. Its notes say "Continuing <name> in alpha...", "<name> in alpha is ready"
(Open), "<name> in alpha didn't appear.", and, after the panel is gone, "Couldn't continue <name> in alpha:
<reason>". While the panel is open a failure shows in it, the message kept and the focus still on the button, so
Enter tries again. This panel doesn't count as moving on, as What next's pane doesn't for its own start.

A selection of a terminal lead that becomes ended stays open and shows this panel (the same character key); the
message box doesn't take the focus by itself. A selection whose ended record goes (12 h, resumed by hand, project
removed) closes, as a selection whose character leaves the town does today, unless the session is listed as a lead
in the same State, when it shows the lead's panel.

### 8. The live terminal session's panel

Beside Go to terminal and the Terminal-only button, for a terminal lead that isn't terminal-only, one small line:
"To bring it here: type /exit in its terminal, then Continue here keeps its id and letters." None on a terminal-only
session's panel, a subagent's or a background lead's.

**Reconciling with spec 6.** The planning's words added "(or /bg: a new id)". Spec 6 removed the `/bg` hint on
purpose (user story 34: no advice to use `/bg`), and ADR 0014 says a session joins by resume, never by `/bg`. So the
line names only `/exit` and Continue here, and `/bg` appears nowhere on the page. The attach line's hint on a
background session ("Ctrl+Z leaves (/exit doesn't)") is about the other direction and stays: the two never show on
one panel, since a terminal session has no attach line and a background one no `/exit` line.

### 9. Contracts and docs on this branch

With the spec (this commit): ADR 0014, GLOSSARY's Ended terminal session and Continue here.

With the tickets, each its own lines:

- **CLAUDE.md, Contracts, State:** a house's `ended?: [{ sessionId, name, cwd, endedAt, letter? }]`, newest first,
  absent when empty: the terminal sessions in an added project, not terminal-only, that left the list less than 12 h
  ago, neither by a `/bg` move nor by an id change inside a process still listed; memory only; gone when listed
  again or when its project is removed.
- **CLAUDE.md, Contracts, `claude`:** `--resume <full id> --bg --settings <a lead's settings> <message>` (Continue
  here, in the ended session's `cwd`; no `--model`); `POST /sessions/continue { session, message }` with its answers
  (table in section 4).
- **CLAUDE.md, Contracts, the token list:** `/sessions/continue` with the Origin.
- **CLAUDE.md, Contracts, Letters:** the newest letter is kept by session id for the journal's 7 days, listed or
  not, once its session was listed; `GET /letters?lead=` also for an ended session.
- **CLAUDE.md, Map:** the reducer's ended records; `start-routes.ts` (`/sessions/continue`); `layout.ts` (ended
  sessions by the door, greyed, three at most); the panel and the work view's ended rows.
- **server/README.md:** one sentence on ended sessions and one on `/sessions/continue`. `hooks/README.md` doesn't
  change.
- **README.md:** one sentence in "In your own terminal": exit the terminal, then Continue here.
- **CHANGELOG:** one line for ended sessions in the town and the work view, one for Continue here and the panel's
  line, one for letters kept under the same id.

No line under "Decisions that bind" changes: resume runs only in an added project, and id, cwd and message reach the
child only as arguments.

### Taken on recommendation

1. The count is not a condition anywhere (my decision of 2026-12-17).
2. The ended record's rules for `/bg` (same name and cwd) and `/clear` (same pid still listed): one session, one
   character (section 1).
3. A copy is told by the printed id, the note only words the reason (section 4).
4. The copy is stopped, never removed (section 4).
5. Letters kept by session id for all sessions, not only ended ones (section 2).
6. The record stays until listed after a 201, and a second continue is a 409 (section 4).
7. At most three drawn per door; none in the room; all in the work view (sections 5 and 6).
8. No model choice on Continue here (out of scope below).
9. Continue here is a start for the starts machinery, with its notes and kept keys (section 7).
10. The `/exit` line without `/bg` (section 8).
11. The seams below, not checked with me (the no-question rule).

## Testing Decisions

- A good test drives what reaches `claude`, what the State says and what I see: no test of the reducer's maps or of
  how a record is stored.
- **Seam 1, the server over HTTP with the fake `claude`** (Vitest; prior art `tests/runs.test.ts`,
  `tests/stop.test.ts`, `tests/terminal-only.test.ts`, `tests/letters.test.ts`). The fake lists sessions and records
  its calls; it learns two things: `--resume <id> --bg` prints `backgrounded · <first 8 of id>`, or, when the test
  says so, a new id with a `note:` line on stderr, and `stop` records the id.
  - Ended: a terminal session in an added project leaves the list: the house's `ended` has it with its name, cwd and
    letter. Not for a background lead, the steward, a session outside every added project, a marked one (by the
    button and by the variable), a session whose pid is still listed under a new id, or one that left as a new
    background session with its name and cwd appeared. Gone at 12 h (an injected clock), when listed again, when its
    project is removed. Replay the orders: leave and come back in consecutive lists; leave in the same list as a
    `/bg` row appears; the list failing in between (no change).
  - Continue: each line of the table in section 4, with the exact arguments for the 201 (the `--settings` JSON a
    lead's, the message last, no `--model`), the copy stopped with its id on a 409, a stop that fails, two posts at
    once (one call to `claude`), a post after the 201 and before the listing.
  - Letters: a lead leaves and comes back under the same id: `/letters?lead=` gives its letter at each step; an ended
    session's letter is served; an id that is neither gives 404.
- **Seam 2, pure rules** (Vitest; prior art `tests/town/` and `tests/starts.test.ts`): the layout places ended
  sessions after resting leads, three at most, the newest, with the lead's key; the starts step with a Continue: 201
  then listing, listing then 201, moved on, a failure with the panel open and after it closed.
- **Seam 3, the pages** (Playwright; prior art `tests/e2e/panel.spec.ts`, `tests/e2e/starts.spec.ts`,
  `tests/e2e/workview.spec.ts`), only what the others can't catch:
  - a terminal lead's panel open, the fake list drops it: the panel turns into the ended panel, the line under Go to
    terminal gone; type a message, Cmd+Enter: the fake's call, then the lead's panel with its terminal focused;
  - the work view's greyed row opens the same panel; the town's urgency list, the line and the Space walk don't hold
    it;
  - a 409 for a copy: the words in the panel, the message kept, the focus on the button;
  - no `/bg` anywhere on a terminal lead's or an ended session's panel; no `/exit` line on a terminal-only one.
- **Tests that change because the behaviour does,** and only there: `letters.test.ts` (a lead that left keeps its
  letter by id), and any layout test that counts the folk by a door. Nothing else is loosened.
- Commands: near a change `npx vitest run <file>` and `npx playwright test tests/e2e/<file>` (the full path: the word
  `continue-here` matches this worktree's own path); before the PR, `npm test`.

### Build gate checks (at the build's start, before the first ticket)

The facts below were seen live on Claude Code 2.1.340 (research/moving-a-session.md, cite-checked) or are not known.
The installed version is 2.1.351. Each is run once, by the build lead's agent, in the trusted livecheck folder
(`.scratch/third-stretch/START-HERE.md`, item 4) with a hidden pty, `--model haiku` on the subscription login,
against no Funtown server; every session started is stopped and removed by id afterwards. A different result
changes the spec before any ticket starts.

1. **Resume keeps the id.** `claude` in a pty, one prompt, `/exit`; then `claude --resume <full id> --bg --settings
   '<a lead's settings JSON>' "Reply with one word."`: stdout `backgrounded · <first 8>`; `claude agents --json` has
   a background row with the same `sessionId`; the status line runs (the probe of the research, section 4).
2. **Open terminal, copy.** The same with the pty's session still open: a new short id on stdout and a `note:` on
   stderr naming another Claude Code process. Record the note's words exactly.
3. **`/clear` keeps the pid.** `claude` in a pty, a prompt, `/clear`, a prompt: does the interactive row's
   `sessionId` change in `claude agents --json`, and does its `pid` stay? If the pid changes, section 1's `/clear`
   rule is replaced before the build, and the case written down.
4. **`/bg` keeps the name and cwd.** `/bg` in a pty session: the new background row has the old `name` and `cwd`.
   Seen on 2.1.351 (3 runs): it is listed 0.1 to 0.3 s after Enter, before the old row goes (0.39 to 0.44 s), so a
   list can hold both; section 1's rule counts a background row first listed in this list or the one before, and
   the tests replay both orders.

Results on 2.1.351, 2026-12-17: checks 1 to 4 pass (4 with the timing above). Check 1 also showed that a resumed
row's `startedAt` is new and its `name` becomes the message; nothing here relies on either. Check 2's note, exactly:
`note: session <old 8> is open in another Claude Code process, so this started a copy as <new 8>. The original
conversation is unchanged.` Check 3: the id changes at `/clear`, the pid and `startedAt` stay. Check 5: runs 1 to 3
pass; run 4 (the 24 h hold) is not settled, since the Mac slept during it, and the sleep-free pass on 2.1.345 stands.
5. **Spec 3's gate runs 1 to 4** again on 2.1.351 (G0, item 4).

### Live checks (run by an agent in the review stage, never handed to me)

Real Claude sessions against the branch's own server on port 4791, set up as `docs/specs/plain-start.md`, Live
checks, setup steps 1 to 7 (the logging `claude`, the livecheck folder as the one project, haiku, a headless browser
recording `/stream`). My town, my background server and my real `~/.funtown` are never touched; nothing comes to the
front of my screen. The terminal session is a hidden pty running the real `claude` in the livecheck folder with
`FUNTOWN_URL` pointing at the test server (through the folder's `.claude/settings.local.json`).

1. **Resume with no terminal open keeps the id.** In the pty, `claude`, then "Write the word one to a.txt and reply
   with it." Note the session id and the letter in its panel. Type `/exit`. Within one poll the house's `ended` has
   the id, the town shows it greyed by the door (screenshot) and the open panel is the ended panel. Write "Now reply
   with the word two." and Cmd+Enter. `calls.jsonl` has `--resume <id> --bg --settings ... "Now reply with the word
   two."`; the State lists a background lead with the same `sessionId` and short id = its first 8; the panel opens
   with its terminal shown and focused, the reply "two" in it; `ended` no longer has it; no worktree was made.
2. **With the terminal open: 409 and no copy left running.** A second pty session, its id noted. Post `POST
   /sessions/continue` for it while it runs. A listed session has no ended record, so the check makes the list lag on
   purpose: while `$T/hide` names the id, the logging `claude` drops that row from `agents --json`, which ends the
   session in Funtown's eyes while its terminal stays open. The answer is
   409 with "The terminal is still open; exit it first."; `calls.jsonl` has the `--resume` and a `stop <copy id>`;
   `claude agents --json` lists no running copy; the pty's session still answers a prompt.
3. **Earlier letters stay on the lead.** After check 1, the continued lead's panel shows the letter from before the
   exit until its new turn writes one, and `/letters?lead=<id>` gives a letter at every step (before the exit, while
   ended, after the continue). After the new turn, its letter is the newest.
4. **The panel line.** A third pty session's panel shows the `/exit` line and no `/bg`; marked terminal-only, the
   line is gone, and after `/exit` no ended character appears.

**Teardown:** stop and remove each noted session and the copy by id (`claude stop`, `claude rm`); stop the server,
the browser and the ptys by pid; leave only `.git` in the livecheck folder; copy `calls.jsonl`, the log lines and the
screenshots to the review notes, then remove the temp folder.

**What this does not prove:** a real terminal app (the pty stands in for it); a resume after a session was moved
with `/bg` and stopped (Claude's saved-options case, which section 4 words generically); a restart while sessions are
ended (they are forgotten by design).

## Out of Scope

- Keeping ended sessions across a server restart (a file). Parked in the planning.
- Choosing the model, or the agents' model, for a Continue.
- Continue here for a background session that was stopped (Close session keeps the conversation; attaching wakes it,
  which already works), or for a session outside every added project.
- Moving a lead back into a terminal (the attach line covers watching it there).
- `/bg` from Funtown's side, now or later (ADR 0014).
- Ended sessions in the room, the Morning view or the urgency list.
- Funtown's terminal as an all-day place, and a terminal command that starts a lead (parked, decision 08 E and F).

## Further Notes

- **After the merge** `npm run install-server`. The app needs no rebuild: the urgency list it carries doesn't change.
- An ended session costs nothing in Claude Code: it is a record in Funtown's memory, and the conversation is Claude's
  own, resumable by hand with `claude --resume <id>` whatever Funtown shows.
- A continued session is a background lead: its later asks are carded with `session: background` in the answers log,
  its earlier lines keep `terminal`. The 90% count reads both by `by`, unchanged.
- Planning: `.scratch/third-stretch/` (spec-list.md spec 7, W5, W6; decisions/08 picks 7 to 10, chunk 2 and "What a
  top engineer would still ask"; decisions/04 and research/moving-a-session.md; decisions/06 pick 8; review M6;
  destination.md).
- Suggested order, 4 tickets: (1) letters by session id and `/letters` for an ended session; (2) ended records on
  the server and the State field, with the `/bg` and `/clear` rules; (3) `POST /sessions/continue`, the copy rule and
  its Contracts lines; (4) the page: the town's greyed figure, the work view's row, the ended panel through the
  starts machinery, the live panel's `/exit` line. 1 needs nothing; 2 needs 1; 3 needs 2; 4 needs 2 and 3 (it can
  start on 2 with the route stubbed by the fake). Each adds its own Contracts and CHANGELOG lines.
