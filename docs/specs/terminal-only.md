# Terminal-only sessions, and the 90% count

Status: ready-for-agent
Serves: GOAL.md's second success test, "over five working days, at least 90% of answers to waiting
sessions are given in Funtown", which nothing can count today, and the Glance ("only the most urgent
thing is loud"), which a session I watch in its own terminal disturbs.

## Problem Statement

Since `asks-everywhere`, every ask of every session I start in a terminal is a card, a chime and an alert
in Funtown. For some sessions that is wrong: I sit in front of that terminal, the work is small, and I
answer there because it is much simpler. Funtown then chimes for asks I'm already reading, puts that
session at the head of the line, and fills the list with cards I'll never answer.

I can't tell Funtown to leave such a session alone. And I can't tell how the 90% test stands: the log has
every ask, but no command counts it, and the asks I chose to keep in a terminal would count as misses.

## Solution

I can mark a terminal session **terminal-only**. A "Terminal-only" button on its panel and on each of its
cards turns the mark on and off; starting a session with `FUNTOWN_TERMINAL_ONLY=1` in its environment marks
it from the start. Its asks then stay in its terminal: no card, no chime, no toast, no alert, no place in
the line. Its character still lives in the town, stands by its door when it waits, and is in the list with
the quiet things, so Space still reaches it. If it gets stuck it is loud like any other, because a crash
is something its terminal won't come and tell me.

A card I have open when I press the button doesn't vanish. It stays in its pane, dimmed, and says "Left to
Terminal: its answer is given there.", with the way to that terminal still beside it.

`npm run count-answers` prints GOAL.md's test over five working days: Funtown's share of the answers, and
beside it every number that was left out, so marking everything can never pass for meeting the test.

## User Stories

1. As a user, I want to mark a terminal session terminal-only from its card, so that the first card I don't want is the last.
2. As a user, I want the same button on the session's panel, so that I can mark it when nothing is asked.
3. As a user, I want to start a session terminal-only with a variable, so that a session I know is simple never cards, not even once.
4. As a user, I want the button to turn the mark off again, so that a change of mind costs one click.
5. As a user, I want my turning it off to hold until I start that session again, so that the variable doesn't overrule me, not even after Funtown restarts.
6. As a user, I want marks to survive a restart of Funtown, so that an `install-server` never cards a session I said no to.
7. As a user, I want a session I resume to keep its mark, so that I don't mark the same conversation twice.
8. As a user, I want a marked session's permissions, questions and plans all left to its terminal, its subagents' too, so that "only in the terminal" has no exceptions.
9. As a user, I want its dialog untouched when I mark it, so that I can answer it where I sit.
10. As a user, I want a card open in my pane to stay and say where its ask went, so that it doesn't vanish under me.
11. As a user, I want the button to its terminal to stay on that card, so that I can go and answer.
12. As a user, I want an answer still in its undo window stopped when the session is marked, with words that say so, so that I never believe it went.
13. As a user, I want a marked session that asks to be quiet (no chime, toast, system alert, menu bar mark or flag), so that Funtown doesn't call me to a terminal I'm looking at.
14. As a user, I want its character by its door and not in the line, so that the line holds only asks I answer in Funtown.
15. As a user, I want it still in the plain list, in grey, and reached by Space, so that Funtown never hides it.
16. As a user, I want a marked session that gets stuck to be loud, so that a crash in a terminal I left is not missed.
17. As a user, I want to see in the plain list and the panel that a session is terminal-only, so that I know why it makes no noise.
18. As a user, I want its letters, its place in its room and Morning unchanged, so that only the noise goes.
19. As a user, I want a lead, a run and the Queen never to be terminal-only, so that nothing I started in Funtown goes silent.
20. As a user, I want that to hold even when the variable reaches a background session by accident, so that a lead's ask is never lost.
21. As a user, I want to read why when the button fails, so that a click is never silent.
22. As a keyboard user, I want to reach the button with Tab and press it with Enter, so that I don't need the mouse.
23. As a user, I want one command that says how the 90% test stands, so that I don't count by hand.
24. As a user, I want answers typed in Funtown's own terminal for a lead counted as Funtown's, so that the test counts where I really was.
25. As a user, I want an Esc followed by a typed message counted as an answer in the terminal, so that the share isn't flattered.
26. As a user, I want terminal-only asks and asks closed with no answer left out of the share but printed beside it, so that I can see how much the share doesn't cover.
27. As a user, I want each day's share as well as the total, so that I see which day was off.
28. As a user, I want to count five days from a date I give, so that I can read the days after a change.
29. As a user, I want the count to say when it has fewer than five days, so that I don't read an early number as the result.
30. As a user, I want the count to show no project names, so that I can paste it anywhere.
31. As an engineer new to the code, I want one line in the log per ask whatever happened to it, so that the count can be trusted.

## Implementation Decisions

### What the code does today (read at 8709a55)

The planning was written before `asks-everywhere` and `terminal-line` were built. Checked against the code:

1. **A hold from a session the list doesn't show yet is never a card.** It waits, cardless, for up to
   `unlistedMs` and becomes a card at the poll that lists the session. Its dialog shows all the while:
   since ADR 0013 a hold blocks nothing. So a just-started marked session needs no answer before it is
   listed; it needs the mark applied in the same step as the listing.
2. **Before that listing the kind isn't known.** A background session's hooks can carry the variable too:
   `claude --bg` sessions take the claude daemon's environment, whatever shell that started from.
3. **An ask's PreToolUse can reach the server after its hold**, since the event hook is async. An open
   card pairs with it late. A hold already let go has nothing to pair with, so the call would look like an
   ask that never came, and be logged a second time as `unshown`, `no permission request`.
4. **`closed` says why a shown card left** (`funtown`, `terminal`, `elsewhere`, `dropped`), and a pane keeps
   a card only when `closed` has it. A card that leaves with no entry vanishes; an entry with a `by` the
   foot doesn't know reads "Answered elsewhere.".
5. **The town sets a character's need from its events, not from its cards.** A marked session's
   PermissionRequest still makes its lead "needs you: question", in tier 1 of the urgency list, so without
   a change to the tiers it would chime with no card. A subagent's ask shows on the subagent,
   with a card or not, and on its lead only while no hook has named the subagent.
6. **The urgency list is the one place that decides loudness.** The line, the flag, the chime, the toasts,
   the app's icon, menu and alerts all read it. Only where a character stands is decided apart from it, by
   its need. The app carries its own copy of the list's code in its pack.
7. **Space never presses a focused button or box on the page:** it walks the urgency list. Enter presses a
   focused button.
8. **Log lines from before `asks-everywhere` have no `session` and no `asked`.** In them `by: terminal` was
   written only for input in Funtown's own terminal for a lead.

### 1. The mark

- A mark belongs to a session id and is the user's: **on** or **off**. A session with neither is not
  terminal-only.
- **The button** sets on or off, any time.
- **The variable** sets on when the session starts or resumes with it (a SessionStart of source `startup`
  or `resume`), also over an off from before that start. Any other event or hold with it sets on only for
  a session that has neither, so a lost SessionStart costs nothing and a button's off holds for the rest of
  that start.
- Nothing else changes a mark. A marked session resumed without the variable stays marked. A new
  session id (`/clear`, `/bg`) starts with no mark: a session marked by the button must be marked again, and
  one with the variable marks itself at its first event.
- **Only a listed terminal session is terminal-only.** On a background session (a lead, a run, the Queen)
  the variable does nothing. Before the listing it is remembered with the session's other unlisted data
  and for as long; at the listing it becomes a mark, or is forgotten when the session is a background one.

Both ways were weighed in planning against a default per project (one project holds both kinds), a word
typed in the session (whether a hook sees a slash command is unknown) and guessing by watching (a wrong
guess hides a missed ask).

### 2. The marks file

- `~/.funtown/terminal-only-marks.json`, `{ "sessions": { "<id>": <ms> }, "off": { "<id>": <ms> } }`: the
  marked sessions, and the ones the user turned off. An id is in one of the two at most. The time is when
  the mark was made, moved on to when the session last left the list, and to now while the session is listed and the time
  is over a day old (at most one write a day), since a session that ends while the server is down is never seen leaving.
- Read once at start; written whole through a temporary file, as the avatar is, on each change and when a
  time moves. Each write drops entries over 30 days old whose session isn't
  listed.
- An unreadable file is logged and means no marks, as the avatar's. A write that fails: the button gets a
  500 and nothing changes; a mark from the variable still holds in memory and the failure is logged.
- **`off` goes beyond the planning,** which kept `sessions` alone. Without it a restart forgets that I
  turned a session off, and that session's next event, which still carries the variable, marks it again:
  the very thing the planning's rule ("an unmark holds until the next start") rules out. Beaten: ignoring
  the variable on anything but a SessionStart (one lost hook post and the session cards all day).

### 3. The hooks

- The event hook and the hold hook add `funtown.terminal_only: true` when their environment has
  `FUNTOWN_TERMINAL_ONLY` set to exactly `1`; otherwise the field is absent. The status line script doesn't.
- The hold carries it too because the event hook has 800 ms and can lose its post.
- Funtown writes nothing into my shell setup; the README shows the variable and an alias.

### 4. Asks of a terminal-only session

- A hold of a listed terminal-only session gets 204 at once, for every kind and for its subagents, and is
  logged. It never shows as a card.
- A hold that waits for its session's listing is settled at the listing: terminal-only, it gets its 204
  and its log line then, in the same step, so no State ever has its card; any other becomes a card as today.
  **This departs from the planning's letter** ("the hold 204s on its own payload's flag before the session
  is listed") and keeps its purpose: the first ask is never carded. At once would be wrong for a background
  session with the variable, whose ask would then be in neither Funtown nor the log, and nothing is gained,
  since the dialog shows either way.
- **Turning the mark on** closes the session's open cards with 204; their dialogs stay. The mark counts
  before the cards go, so no State has the ask loud and without a card. Asks for the Queen's word on those
  cards end as for any closed card.
- **Turning it off** cards the next ask. An ask waiting at that moment stays in its terminal: its hook is
  gone. Its character does turn loud then, one chime included, because it does wait and I have just said
  that this session belongs in Funtown. Beaten: remembering such asks to keep them quiet, a state with one
  use that ends at the next answer.
- **The log:** one line per ask, `by: "unshown"`, `reason: "terminal-only"`, `session: "terminal"`, with the
  card's severity and whether the Queen's word was asked. `at` is when it was let go, `asked` the hook's time.
  A card that was shown and then left to its terminal is logged the same.
- **One ask, one line.** A PreToolUse that comes after its ask was let go belongs to that ask and adds no
  line, also when the mark was turned off in between. An ask of a terminal-only session whose
  PermissionRequest never comes gets its line as today, with the reason `terminal-only`, also when the mark was turned on
  after its PreToolUse. A PreToolUse that comes after its card closed in any other way adds no line either.
- The line of a card closed before the mark (an Esc whose minute is still running) is written as today.

### 5. The route and the State

- `POST /sessions/terminal-only { session, on }`, page token and Origin: 204, also when nothing changes; 400
  when `on` isn't a boolean or `session` a string; 404 for a session that isn't a listed terminal session;
  500 with the reason when the mark can't be saved.
- A terminal lead has `terminalOnly: true` while it is terminal-only; absent otherwise, and on every
  background lead.
- `closed` gets a fifth `by`, `"terminal-only"`, for a shown card closed by the mark. It has no `answers`.
  Beaten: `unshown`, the log's word (the card was shown); `elsewhere` (the foot would say it was
  answered); no entry (the card would vanish from the pane, which `terminal-line` ended).

### 6. A card open in a pane when its session is marked

The card stays as any closed card does, dimmed, with its keys and tiles off, by the same rules for how long
(the pane closes or moves on; a newer card of that character takes its place). What differs, because this
ask still waits in its terminal:

| Part | A card closed another way | Closed by the mark |
|---|---|---|
| The box | who answered, or that nobody did | plain: "Left to Terminal: its answer is given there." |
| The line under it | "Nothing to do." | "Nothing to do here." |
| The terminal line | dimmed, its Jump hidden | not dimmed, its Jump works; it says "Waiting in", without "Also" |
| The Terminal-only button on it | hidden | shown and pressed; it still turns the mark off |

- "Terminal" is the session's app, "the terminal" when Funtown doesn't know it, as in every other foot.
- The words hold before and after I answer in the terminal, so the card needs no second change.
- **My own answer was on its way.** In the undo window: it is cancelled, the box is yellow and adds "Your
  answer here was not sent: the session is terminal-only now." After the `/answer` left: the reply decides,
  as today; a 404 gives the same yellow box. An undo window of "Ask the Queen" is cancelled with no line.
- Turning the mark off again doesn't bring the card back; the next ask comes as a new card.
- Two cards in one pane both close and stay. A card that isn't in a pane leaves the list at once, as today;
  its row then says terminal-only.
- **The pressed button keeps its focus** and its place, so Enter on it again is the undo.

The planning didn't settle this. Beaten: letting the card go at once because the click was mine (the
variable and another page can mark it too, and the way to the dialog would go with it); closing the pane
(the panel holds the button that undoes it).

### 7. The Terminal-only button

- A plain button reading "Terminal-only", pressed or not, like Mute, with small words beside it: not pressed,
  "keep its asks in its terminal"; pressed, "its asks stay in its terminal". No icon and no new key. The specs and code call it a button, never a switch: in
  Funtown a switch is me leaving for a terminal.
- **On the panel** of a terminal session, and of its subagents, beside "Go to terminal". **On each card** of
  one, at the end of the terminal line, also when Funtown doesn't know the app.
- **On a subagent's open card** the terminal line reads "Its session is in Terminal, the tab in <folder>" (for an app
  Funtown doesn't know, "Its session is in a terminal (<folder>)"), not "Also waiting in": Claude Code shows a background
  subagent's dialog in the terminal only once Funtown lets the hold go. Its buttons are the same.
- It shows what the State says, not what was clicked. A click while one is posting does nothing; the button is
  faded and says it is busy then, but isn't disabled, which would drop the focus. A failure shows its reason beside it.
- It is a button and not a checkbox because Space walks the urgency list everywhere on the page, so a
  checkbox could not be ticked from the keyboard.

### 8. The town's quiet

| A terminal-only session that | Tier | Where its character stands |
|---|---|---|
| asks, or waits for input in any other way | 4, quiet | by its door, as a resting lead |
| is stuck | 2, loud, as any | on its doorstep, with its stop sign |
| is stuck on a rate limit, rests, works or is done | as any | as any |

- In tier 4 its asks come after the PRs that wait for me and before resting leads, oldest first: work has
  stopped there, which it hasn't for a resting lead. The page counts it as calm.
- With that the line, the flags, the chime, the toasts, the system alerts, the menu bar and the opens log
  follow by themselves, and they get no rule of their own. One marked while it stands in the line walks home.
- Marking drops an ask from the loud entries; the alert already posted for it stays until I dismiss it, and
  a click on it still opens the panel.
- The plain list's row says "terminal-only" where it says "terminal"; the town's hidden list adds the word
  after the role. Both keep the need ("question"). The room, the letters, the Morning view and the PRs
  don't change, except that the board has no crown for it, which only a card gives.
- The work view is as quiet: whatever a terminal-only session waits for but stuck, a turn that ended too, its row is grey,
  with no pink, pulse or red "needs you", and its house has no red border unless something else there needs me. The row and
  the panel say "waiting in its terminal: question", and its grey row in "Needs you" says terminal-only. An unmarked
  resting lead looks as before.
- This is W2, the user's answer: asks quiet, stuck loud. ADR 0006 gains one Consequences line.

### 9. The count

`npm run count-answers` reads the answers log (`FUNTOWN_ANSWERS`) and prints to the terminal. It writes
nothing, sends nothing and needs no server. The rule is W3, the user's answer:

| A line | In the share |
|---|---|
| `by: funtown` | Funtown's |
| `by: terminal`, `session: background`, or with no `session` (an old line) | Funtown's: typed in Funtown's own terminal for a lead. Also on a line of its own |
| `by: terminal`, `session: terminal` (`esc then prompt` too) | a miss |
| `by: elsewhere` | a miss |
| `by: unshown` with any reason but `terminal-only` | a miss |
| `by: unshown`, `reason: terminal-only` | left out; printed beside |
| `by: dropped` | left out; printed beside |

- **Share** = Funtown's over Funtown's and the misses. It is cut to one decimal, never rounded up, and 90% is
  judged on the whole numbers, so 89.96% reads 89.9% and "not met".
- **Days.** A working day is the glossary's: a local calendar day with at least one ask in the log, a day
  with only left-out asks included. An ask belongs to the day it was asked (an old line to the day it
  closed). The count takes the five latest, today included, or with `--from <yyyy-mm-dd>` the first five
  from that day on. With fewer than five it gives the share so far, says "3 of 5 working days" and doesn't
  judge the test.
- **Printed:** each day's share with its two numbers; the total and whether the test is met; then, each on
  its own line, the answers typed in Funtown's own terminal, the asks closed without an answer, and the
  terminal-only asks with their part of all asks and how many sessions they came from. A day, or a total,
  with nothing to divide says "nothing to count". No project, session id or question text.
- A line that can't be read, or has a `by` the table doesn't know, is left out and counted on a line of its
  own, so a change to the log never shifts the share silently. No log file, or a `--from` that isn't a date,
  is one line of error and exit code 1.
- It lives in one server module: a pure count from the log's text and a date to the numbers, the printing,
  and the few lines that run them. Its docstring gives the rule and says that `funtown` means sent, not taken:
  an answer sent in the instant the terminal answered is logged as Funtown's.
- Beaten: counting only `by: funtown` (an answer typed in Funtown is given in Funtown); a minimum wait before
  an ask counts (it changes the test I kept); weekdays only (a second meaning of working day).

### 10. Contracts and docs on this branch

With the spec (this commit): GLOSSARY Terminal-only and The 90% count, Unshown refined; ADR 0006's line.

With the tickets, each its own lines:

- **Event:** "both hooks post `funtown.terminal_only: true` when the session's environment has
  `FUNTOWN_TERMINAL_ONLY=1`".
- **Holds:** "a terminal-only session's `/hold` gets 204 at once (one waiting for its listing, at the
  listing), for every ask, logged `unshown` with `reason` `terminal-only`; marking a session closes its open
  cards the same way".
- **State:** `terminalOnly: true` on a terminal lead; `closed`'s `by` may be `terminal-only`.
- **Terminal-only,** a new line: the route and its answers, who can be marked, what the variable sets and
  when, the file and its two maps, the 30 days.
- The page token's route list; Env `TERMINAL_ONLY_MARKS`, and `startServer`'s option for it;
  `FUNTOWN_TERMINAL_ONLY` as the one variable read from a session's environment and not the server's.
- **Commands:** `npm run count-answers`. **Map:** the count's module, the marks' module, the button, tier 4's
  new entry and where its character stands.
- `server/README.md` (Holds, the marks, the count), `hooks/README.md` (the variable), the README (the
  variable, an alias, the count), and one CHANGELOG line with the last ticket. The key sheet doesn't change.

No line under "Decisions that bind" changes.

### Taken on recommendation

1. `off` in the marks file (section 2).
2. An early hold settled at the listing, not before (section 4).
3. `closed`'s `terminal-only`, the foot's words and the live Jump (section 6).
4. A button, named so, with Mute's pressed look (section 7).
5. Its asks between the waiting PRs and the resting leads in tier 4 (section 8).
6. Old `terminal` lines with no `session` counted as Funtown's, on what wrote them (section 9).
7. Days by when an ask was asked; today included (section 9).
8. The seams below, not checked with the user (the map's no-question rule).

## Testing Decisions

- A good test drives what Funtown receives and shows: events, holds and the route posted to the server, the
  State, the hook's reply, the log's lines and the marks file read back; on the page, what a user sees,
  presses and what is posted. No test reads a module's maps or a component's state.
- **Seam 1, the server over HTTP** (Vitest, `start` with the fake `claude`). Most of the spec is here. Prior
  art: `tests/holds.test.ts`, `tests/answer-log.test.ts`, `tests/avatar.test.ts` (a small file and its route),
  `tests/hold-restart.test.ts`. At least:
  - a marked session's question, plan, permission and subagent's ask each get 204 at once, no card in any
    State frame, one line;
  - marking with two cards open: both 204, one line each, `closed` entries by `terminal-only`, and no frame with
    the card gone and `terminalOnly` not yet set;
  - **one line per ask** with the PreToolUse before the hold, after it, and after it with the mark turned off
    between; and an ask with no PermissionRequest in a marked session;
  - a hold with the variable before the listing: no frame with its card, 204 at the listing; the same from a
    background session: a card, no `terminalOnly`, nothing in the file;
  - the variable on a SessionStart (`startup`, `resume`), on a later first event, on a hold alone; after a
    button's off, on a later event or a SessionStart of source `compact` (stays off), **after a restart (stays off)**, on a new
    start (on again);
  - a restart keeps a mark; an unreadable file is logged and means none; an unwritable one gives 500 and no
    mark; the 30 days with the clock moved, a listed session kept;
  - the route's 204, 400, 403, 404 (unknown, background, the Queen).
- **Seam 2, the hooks as processes** (`tests/hook.test.ts`, `tests/hold-hook.test.ts`): the field with `1`,
  absent with nothing, empty, `0` and `true`. The helper that runs a hook clears the variable, so the suite
  gives the same result when run from a marked session.
- **Seam 3, the pure rules** (Vitest): the urgency list (`tests/town/urgency.test.ts`: every need in a marked
  session, its place in tier 4, stuck in tier 2, `alertsOf` on marking and unmarking), the places
  (`tests/town/layout.test.ts`: by the door, not in the line, no house flag; stuck on the step), the app's
  loud entries (`tests/menu.test.ts`), and the count: every row of its table, old lines, the 90% edge,
  a day with only left-out asks, fewer than five days, `--from`, an ask over midnight, bad lines, and a check
  that no project name is printed.
- **Seam 4, the page** (Playwright on the stubbed stream), only what the others can't catch, since CI is
  slow: the button on a card and on a panel posts the right body, and none on a lead's; a refusal shown; a
  second click while posting posts nothing; Enter on it presses it with the focus kept; the closed card's
  row of section 6 with its Jump working; **marked during the undo window: no `/answer`** and the yellow box; a
  404 after the mark; the plain list's row. Prior art: `tests/e2e/closed-card.spec.ts`,
  `tests/e2e/answer-on-its-way.spec.ts`, `tests/e2e/terminal-line.spec.ts`.
- Commands: near a change `npx vitest run <file>` and `npx playwright test tests/e2e/<file>` (the full path,
  never the word `terminal-only`, which matches this worktree's own path); before the PR, `npm test`.

### Live checks (run by an agent in the review stage, never handed to the user)

Real Claude sessions against the branch's own server on port 4791. My town, my background server and my real
`~/.funtown` are never touched, except that check 7 reads my answers log. Nothing opens or comes to the
front of my screen: sessions run in hidden ptys, the browser is headless, the app is never started, and
Jump's commands are stand-ins.

**Setup (once):**

1. `uptime` and `claude --version`, both recorded. In the branch's checkout `npm ci` if needed, `npm run
   build`. `env | grep -c '^FUNTOWN_'` prints 0, or unset them first.
2. `T=$(mktemp -d)`; `P` is the trusted livecheck folder that `.scratch/third-stretch/START-HERE.md` item 4
   names, as `pwd -P` gives it. Write `["$P"]` to `$T/projects.json`.
3. Stand-ins `$T/bin/osascript` and `$T/bin/open`: small executable scripts that append their name and
   arguments as one line to `$T/jump.log` and exit 0. Check that `PATH="$T/bin:$PATH"` finds both there; stop
   if it doesn't.
4. Start the test server in the background with `PATH="$T/bin:$PATH"` and every path in `$T`:
   `FUNTOWN_PORT=4791 FUNTOWN_URL=http://127.0.0.1:4791 FUNTOWN_PROJECTS=$T/projects.json
   FUNTOWN_ANSWERS=$T/answers.jsonl FUNTOWN_JOURNAL=$T/journal.jsonl FUNTOWN_LOG=$T/errors.log
   FUNTOWN_RUN=$T/running.json FUNTOWN_SWITCHES=$T/switches.jsonl FUNTOWN_STEWARD=$T/steward
   FUNTOWN_AVATAR=$T/avatar.json FUNTOWN_RECORDER=$T/recorder.jsonl FUNTOWN_RECIPES=$T/recipes.json
   FUNTOWN_TERMINAL_ONLY_MARKS=$T/marks.json node server/main.ts`. Keep its pid.
5. The branch's hooks: `FUNTOWN_STATE=$T/installed.json node hooks/install.ts install --settings
   $T/claude-settings.json`. Write `$P/.claude/settings.local.json` as
   `{"env":{"FUNTOWN_URL":"http://127.0.0.1:4791"}}`.
6. A terminal session is `claude --setting-sources project,local --settings $T/claude-settings.json --model
   haiku --permission-mode auto` in `$P`, in a pty (gate 3's helper, named in START-HERE), with
   `FUNTOWN_URL=http://127.0.0.1:4791`, `FUNTOWN_LOG=$T/hook-errors.log`, `FUNTOWN_POSTED=$T/posted.json` and
   `TERM_PROGRAM=Apple_Terminal` set. Menus take arrow keys and Enter. Keep the raw output.
7. Headless Chromium on `http://127.0.0.1:4791/work.html` at 1280 x 800, and a recorder of every `/stream`
   frame to `$T/frames.jsonl` for the whole run.

The prompt, unless a check says otherwise: "Call AskUserQuestion once with the question 'Which colour?'
(header 'low: Colour'), options 'Red (Recommended)' and 'Blue'. After the answer, reply with it in one word
and stop."

**Check 1, the button on a real card.** Prompt; when the card shows, open the pane and press "Terminal-only"
on the card.
1. Within 2 s the card is dimmed, its box says "Left to Terminal: its answer is given there.", and the State
   has no card, `terminalOnly: true` on the session and a `closed` entry by `terminal-only`. Screenshot.
2. The dialog still stands in the pty. "Go to its tab" logs one line in `$T/jump.log`.
3. Answer Blue in the pty: the terminal goes on. The log has **exactly one** line for this ask, `unshown`,
   `terminal-only`.
4. Prompt again: the dialog shows, no frame has a card, and the log gains one line, the same.

**Check 2, the quiet.** While check 1's second dialog waits, on the work view and on the town page: no toast, the
"Needs you" row is in grey, the town's hidden list doesn't put the character in the line, Space opens its
panel. Screenshots of the list, the panel and the town.

**Check 3, the variable.** A new session with `FUNTOWN_TERMINAL_ONLY=1` in its process environment and the
prompt given as its first argument, so that the ask comes as early as it can. No frame in `$T/frames.jsonl`
ever has a card of it, not the first ask's either; the State has `terminalOnly: true`; one log line.

Then a background lead that has the variable. My installed hooks are main's and don't post it, so give `$P`
the branch's for this part only: add `"FUNTOWN_TERMINAL_ONLY": "1"` to the `env` in
`$P/.claude/settings.local.json`, point its `FUNTOWN_URL` at a small forwarding proxy on port 4792 that
notes each post's `funtown` field in `$T`, and run `FUNTOWN_STATE=$T/installed-p.json node hooks/install.ts
install --settings $P/.claude/settings.local.json`. Start the lead from the page (`POST /runs`, `where:
"house"`, `model: "haiku"`, the prompt). The proxy saw `terminal_only: true` (if not, this part proves
nothing: say so). Its ask **is** a card, the lead has no `terminalOnly`, and `$T/marks.json` doesn't hold
it. Stop the lead and the proxy, and write the settings file again as in setup step 5.

**Check 4, turning it off.** In check 3's terminal session, with no ask open, press the panel's button. Prompt
again: the ask is a card; answer it there. Stop the test server by pid and start it again with the same
command; prompt again: **still a card**, though the session still has the variable. Then `/exit` and resume it
with the variable (`--resume <id>`): its next ask is not a card.

**Check 5, stuck is loud.** In a marked session, prompt: "Run the shell command `true` with the Bash tool six
times, one call at a time, each with the description 'loop'." Five equal calls in a row are stuck. If the
model varies them, post a StopFailure for that session to the test server's `/events`, with `funtown: { at:
<now> }`, and say which of the two was used. The State says `needs: "stuck"`, the entry is in tier 2 (not grey), and
a toast shows. Screenshot.

**Check 6, the undo window.** An unmarked session's card in a pane: Enter, and at once a click on
"Terminal-only". The box is yellow with "Your answer here was not sent: the session is terminal-only now."; the
page posted no `/answer`; the dialog still stands. If the window ended first, repeat, up to five times, and
give the count.

**Check 7, the count on the real log. It may only read it.** `LOG` is the default path of the answers log.
1. Before: `SIZE=$(stat -f %z "$LOG")` and `head -c $SIZE "$LOG" | shasum`.
2. Run `npm run count-answers`, then with `--from` of the first day it showed: the same five days. Run it on
   `$T/answers.jsonl` through `FUNTOWN_ANSWERS` too: fewer than five days, and it says so.
3. Count the same days by the table in section 9 with a separate read-only script that shares no code, kept in
   `$T`: every number agrees.
4. After: `head -c $SIZE "$LOG" | shasum` is the same (my own server may have added lines after it).
5. The output and its numbers go to the review notes in `.scratch/` only: never a tracked file, a commit message
   or the PR.

**Teardown:** `/exit` each terminal session; stop and remove the lead; stop the server and the browser by pid;
remove `$P/.claude` and whatever the sessions made in `$P`, so only its `.git` is left; remove `$T` after copying
the result lines, the log lines, `marks.json` and the screenshots to the review notes.

**What this does not prove.** The app's own icon, menu and alerts: they read the same list, its pure tests
cover it, and starting the app would put it in front of me.

## Out of Scope

- A default per project. Parked; `FUNTOWN_TERMINAL_ONLY` in a project's own Claude settings (`env`) may already
  do it, since the hooks get that environment.
- Keeping a let-go ask's hold open to log when its terminal answered it, or to card it when the mark is turned off.
- A "Continue here" for a terminal-only session, and the plain start: specs 6 and 7.
- Marking a lead, a run or the Queen.
- The count on the page, in the app or on a schedule, and any change to GOAL.md's test.
- Waiting 30 s before an alert for a terminal session (`asks-everywhere`'s parked rule).

## Further Notes

- **After the merge, rebuild the app.** The packed app carries its own copy of the urgency list, so an app from
  before this spec keeps alerting for a terminal-only session until `npm run build-app` is run and the app is opened
  again. `npm run install-server` alone isn't enough.
- A session that was running before the install has the new hooks at once (they are scripts in the checkout),
  but the variable is read from the environment it was started with.
- The first honest window for the test is the one after `plain-start`, when every part is in. Lines from before
  `asks-everywhere` count as they stand; `--from` leaves them out.
- Planning: `.scratch/third-stretch/` (spec-list.md spec 5, W2 and W3; decisions/06, 05, 02 and 07; the review's
  M3, M4, M8, L4, L5, L11 and L12).
- Suggested order, 5 tickets: (1) the mark, its file, its route, the State, the holds and the log; (2) the
  hooks' variable and the rule for on and off; (3) the town's quiet; (4) the button and the closed card's
  foot; (5) the count. 5 needs nothing, 3 only `terminalOnly` in the State's types, so both can be
  built beside 1; 2 and 4 need 1. Each changes its own contract lines; the last to land adds the CHANGELOG line.
