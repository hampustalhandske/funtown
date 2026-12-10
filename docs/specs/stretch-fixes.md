# The third stretch's fixes

Status: ready-for-agent
Serves: GOAL.md's Glance ("usage left this week and in the current five-hour window") and its Desk
("every decision comes with what it means for your goals"), through live usage numbers, fewer
dropped events and fewer decisions left in prose.

## Problem Statement

Four small things wear on me before the stretch's big change (every ask carded) can rest on them.

- **The usage coins stand still.** They change only when a lead Funtown started replies. Most of my
  work runs in terminal sessions and runs, which tell Funtown nothing about usage, so the coins sit
  grey and old for most of the day while I spend the very windows they count.
- **The hook misses events under load.** Every hook call looks up its terminal (tty) by running
  `ps` up to four times, 300 ms each, out of an 800 ms budget. A background lead has no tty, so for
  every event of every lead and helper the lookup runs all four and finds nothing, and the post to
  the server gets what is left. `errors.log` holds 30 `find tty` timeouts and, since 2026-11-21,
  29 `post /events: TimeoutError` lines: each one an event the server never got. The next spec
  pairs cards with PostToolUse events, so a dropped event will leave a stale card.
- **Leads decide in prose.** Leads end turns with "which one do you want?" or pick between two
  ways alone and name the other in a line, with no card. Ticket 03 counted 16 such soft forks in
  901 letters and also found prose asks that never reach the Desk.
- **`server/` and `hooks/` have no README.** The workflow's rule asks for one in every top-level
  folder with a concern of its own, and every spec after this one changes both folders.

## Solution

1. **Two READMEs.** `server/README.md` and `hooks/README.md`, each under 60 lines: what the folder
   does, its entry points, how it talks to the rest, how to run its tests. The server's also says
   "run `gh repo set-default` in a fork" (a repo with an `upstream` remote and no default reads the
   wrong PR list).
2. **The hook looks up its tty only on the turn edges.** SessionStart, UserPromptSubmit and Stop
   look it up, the whole walk capped at 200 ms; every other event posts `tty: null` at once. The
   server already keeps a session's last tty, so Jump still finds the tab, and the post keeps at
   least 600 ms of its 800.
3. **Sharper ask text.** `hooks/ask.md` tells agents to ask every decision about the work on a card,
   never end a turn on a prose ask, ask first before a soft fork that is hard to undo, changes the
   goal or spec, or is medium or high, and otherwise go ahead and name the other way in one line.
   `hooks/letter.md`'s "Needs you:" line points decisions to the tool.
4. **Usage from every session** (the user's yes on W1, ADR 0012). `npm run install-hooks` wraps the
   status line command in my own `~/.claude/settings.json` in Funtown's status line script, so
   every session on the Mac (terminal sessions and runs too) reports its usage when a reply comes;
   `uninstall-hooks` puts my command back as it was. Two guards: when Node or the script is gone,
   my own command runs alone, so my status line never blanks; and the script starts its posting
   copy only when the session's request count changed since its last post.

## User Stories

1. As a user, I want the usage coins to move when a terminal session replies, so that the five-hour
   and week numbers are true while I work outside Funtown.
2. As a user, I want a run's replies to move the coins too, so that a long build in a worktree
   keeps the numbers fresh.
3. As a user, I want my own status line to look exactly as before in every session, so that
   Funtown's wrapper is invisible.
4. As a user, I want my status line to keep showing when Funtown's checkout is moved or deleted, so
   that a Funtown mistake never blanks every session I run.
5. As a user, I want my status line to keep showing when `node` isn't on the PATH any more, so that
   a Node update can't blank it either.
6. As a user, I want `uninstall-hooks` to put my own status line command back exactly as I wrote it,
   so that leaving Funtown leaves my settings as they were.
7. As a user, I want my other status line fields (padding, refresh interval) kept as they are, so
   that only the command is wrapped.
8. As a user, I want the installer, which runs at every start of the background server, to wrap my
   command only once, so that my settings never grow a wrapper inside a wrapper.
9. As a user, I want a status line command I change by hand after installing to be taken as my new
   command at the next install, so that my edit wins and is wrapped.
10. As a user, I want `uninstall-hooks` to leave a status line command I changed by hand alone, so
    that it never undoes my own edit.
11. As a user, I want each session to post its usage at most once per new request count, so that
    an idle session's refreshes cost one Node start, not two.
12. As a user, I want the posts to carry only the session id, the two windows, the request count
    and the script's start time, only to this Mac, so that wrapping every session shows Funtown
    nothing new.
13. As a user, I want a lead Funtown starts to keep its own status line settings, so that leads
    work as they do now.
14. As a user, I want the hook to stop missing its 800 ms when many agents run, so that no event is
    dropped on a busy hour.
15. As a user, I want Jump to still find a terminal session's tab, so that the tty change costs me
    nothing.
16. As a user, I want a terminal session's tty known again by its next prompt after a server
    restart, so that Jump comes back without a new session.
17. As a user, I want agents to ask every decision about the work with a card, so that decisions
    reach the Desk instead of hiding in a letter.
18. As a user, I want an agent to ask before a choice that is hard to undo, changes the goal or
    spec, or is medium or high, so that big forks are mine.
19. As a user, I want an agent to decide a small fork alone and name the other way in one line, so
    that I am not asked about trivia.
20. As a user, I want quizzes and brainstorms to stay in prose, so that the ask text doesn't turn
    the work itself into cards.
21. As a user, I want the letter's "Needs you:" line kept for things a tool can't ask, so that the
    letter never holds a decision.
22. As a user, I want my own `~/.funtown/ask.md` and `letter.md` overrides to keep winning, so that
    the new text never replaces mine.
23. As a developer, I want a README in `server/` and `hooks/`, so that I can find a folder's entry
    points and tests without reading CLAUDE.md's map.
24. As a developer, I want the server's README to say "run `gh repo set-default` in a fork", so
    that a fork's PR list is right.
25. As a developer, I want the Event contract to say the tty comes only on the turn edges, so that
    later specs don't rely on it on every event.
26. As a developer, I want ADR 0012 to record why usage now comes from every session and what it
    costs, so that the reversal of ADR 0009 is on file.

## Implementation Decisions

### Gate (G0, 2026-12-09)

- The "want to open it" test clause is waived: the user said "build and ship now".
- The end page is answered: W1 yes (this spec's item 4 and ADR 0012), W4 yes, the rest as
  recommended.
- The second stretch's last spec (#58) is merged and the user ran `npm run install-server` from the
  main checkout at 08:18 after it. `claude --version` is 2.1.340.

### 1. The READMEs (first ticket)

- `server/README.md` and `hooks/README.md`, each under 60 lines, written from CLAUDE.md's map and
  Contracts, never copying them whole: what the folder does, its entry points (`server/main.ts`
  and `app.ts`; the three hook scripts and `install.ts`), how it talks to the rest (HTTP on
  127.0.0.1:4777, SSE `state`, the hooks' posts, `claude` and `gh` as children), how to run its
  tests (`npm test`; `npx vitest run <file>` near a change).
- The server's README carries the fork note. The map gains one line naming both READMEs.
- Every later spec that changes either folder updates its README in the same commit (the workflow's
  rule).

### 2. The hook's tty (hook script only)

- `findTty` runs only when the event's `hook_event_name` is SessionStart, UserPromptSubmit or Stop.
  Every other event gets `tty: null` with no `ps` call. `term_program` and `at` are unchanged.
- The whole walk (up to four ancestors) is capped at 200 ms from its start; each `ps` call gets what
  is left of that cap, never more. A timeout is still logged as `find tty`.
- The server already keeps a session's last non-null tty, so nothing changes there. After a server
  restart a terminal session's tty comes back on its next prompt or turn end.
- Beat: a tty cache file under `~/.funtown/` (a new file for what the server already keeps); a
  shorter `ps` timeout on every event (still four `ps` calls for every background event).
- Contract change: the Event line reads `funtown: { tty, term_program, at }`, `tty` set only on
  SessionStart, UserPromptSubmit and Stop, else null; the map's hooks line reads "every event to
  `/events` with tty on the turn edges".

### 3. The ask text and the letter text

- `hooks/ask.md` becomes, in full, ticket 09's proposed text: the first line ("Ask every decision
  about the work with the AskUserQuestion tool. Never end a turn with one in prose ...; questions
  that are the work itself, such as a quiz or a brainstorm, stay in prose") and the soft-fork line
  ("When you choose between two reasonable ways and go ahead alone, ask first if the choice is
  hard to undo, changes what the goal or spec asks for, or is medium or high. Otherwise go ahead
  and name the other way in one line at the end of the turn") replace today's first line; the other
  six lines stay as they are.
- `hooks/letter.md`'s "Needs you:" line becomes "only when the user must do something you can't ask
  with a tool (a decision goes in AskUserQuestion before the letter); else leave it out."
- Both are shipped text, printed at SessionStart; the user's `~/.funtown/` overrides still win.
  Both stay under SessionStart context's 10,000 characters.
- Beat (ticket 09): a Funtown-side mark on prose asks, which would parse letters (ADR 0002 and
  "never parsed" rule it out).

### 4. Usage from every session (W1 yes; ADR 0012)

**The installer** (`hooks/install.ts`, run by `install-hooks` and at every background server start):

- Install reads the `statusLine` in the settings file it already edits. When its `command` is not
  already Funtown's, the installer records the whole `statusLine` object (or that there was none) in
  its install record in `~/.funtown/installed.json`, beside the record it keeps for hooks.
- It then writes a `statusLine` whose `command` is a short `/bin/sh` line, marked by a trailing
  `# funtown-status-line` comment: when `node` is on the PATH and the script file exists, it `exec`s
  `node <script> /bin/sh -c <the user's command>`; otherwise it `exec`s `/bin/sh -c <the user's
  command>` alone (the fall-through). Every inserted word is one single-quoted word
  (`shellQuote`). With no user command, the script runs alone and prints nothing.
- The other fields of the user's `statusLine` (`padding`, `refreshInterval`, any other) are kept.
- Install again (the marker is there): the recorded original stands, nothing is wrapped twice. A
  command without the marker (the user edited it) becomes the new original and is wrapped.
- Uninstall: when the command carries the marker, the recorded `statusLine` is put back as it was
  (deleted when there was none); when it doesn't, it is left alone. Either way the record goes.
- Why `/bin/sh -c`: the user's command is a shell string, and the script takes a program and its
  words with no shell. Beat: splitting it at spaces as `FUNTOWN_STATUSLINE` does (breaks quotes and
  pipes the user may have).
- Why the shell check and not a guard inside the script: a moved checkout or a missing `node`
  never reaches the script at all. A present script that fails to load is not covered; the
  checkout is the one `install-server` builds and tests.

**The status line script** (`hooks/funtown-status-line.ts`):

- Before it posts (and before it starts its detached posting copy when it runs a command), it reads
  the input's `session_id` and `prompt_cache.requests` (absent = 0) and the posted-counts file,
  `FUNTOWN_POSTED` (default `~/.funtown/posted.json`): `{ [session]: { requests, at } }`. When the
  session's last posted count equals this one, it posts nothing and starts no copy. Otherwise it
  writes the new count (by a temporary file and a rename) and posts as today.
- Entries older than 24 h are dropped on each write. Two sessions writing at once may lose one
  entry; the cost is one extra post, which the server's own count rule already ignores.
- A file that can't be read or parsed counts as empty; a write that fails is logged as
  `status line` and the post goes ahead.
- The user's command still runs first and its output and exit code pass through unchanged; the
  check never holds it up.

**Runs and leads:**

- Taken on recommendation: a run gets no `statusLine` in its `--settings`. Claude Code merges
  `--settings` over the user's settings (that is how Funtown's hooks reach every lead and run), so
  a run already gets the wrapped command from the user's own settings. Item (a) of the plan (a run's
  `--bg` carries the status line) would add nothing.
- A lead and the steward keep their `--settings` `statusLine` with `FUNTOWN_STATUSLINE`, as now; it
  replaces the user's for that session, so it is never wrapped twice.

**The server:** nothing changes. It already takes a reading from any listed session whose request
count changed (`town.cwds()` is the whole session list), and keeps an unlisted session's count for
the unlisted time.

**Contract changes:**

- The `claude` line's binding words "never the user's own settings" are changed on this branch,
  with the user's yes: a lead's settings are still never read from the user's own; the user's own
  `statusLine` is touched only by `install-hooks`, which wraps it, and `uninstall-hooks` restores it
  (ADR 0012).
- Event line: the StatusLine sentence says "any listed session's status line posts", not only a
  lead Funtown started.
- Commands: `install-hooks` also wraps the user's status line, `uninstall-hooks` restores it.
- Env: `FUNTOWN_POSTED`, the posted-counts file (default `~/.funtown/posted.json`).
- Map: the status line script's line says it runs in every session, through the user's settings or
  a lead's, and names the posted-count check.

### Docs on this branch

- With the spec: ADR 0012 (supersedes 0009, which is marked so); the `claude` line's binding words;
  GLOSSARY: Dropped event, Soft fork, Prose ask added; Reading and Usage window say "a session's"
  for "a lead's".
- With the tickets: the two READMEs, `hooks/ask.md` and `letter.md`, the Event, Commands, Env and
  map lines above, and one CHANGELOG line for the branch.

### Taken on recommendation (none of these is the user's)

1. Item (a) dropped as redundant under (b) (see Runs and leads). Why: `--settings` merges, so a run
   reads the wrapped command from the user's settings.
2. The fall-through as a `/bin/sh` check for `node` and the script file. Why: it covers the two
   failures review M9 names without a second program.
3. The user's command run through `/bin/sh -c`. Why: it is a shell string; a space split breaks
   quotes and pipes.
4. With no user status line, the installer still writes one with the script alone. Why: usage is
   the point; Claude Code then shows an empty status line, which the ADR names.
5. The posted-counts file is one JSON file with a 24 h prune, `FUNTOWN_POSTED`. Why: one small file
   on the `FUNTOWN_<NAME>` pattern; a lost entry costs one post.
6. The seams below, not checked with the user (the map's no-question rule).

## Testing Decisions

- A good test runs the real script or the real installer as a process and checks what the user or
  the server sees: the file it writes, the bytes a command prints, the body the server gets, the
  lines in the error log. No test of how the code is written, no mocks of Funtown's own modules.
- **Seam 1, the hook as a process** (prior art: `tests/hook.test.ts`, the slow fake `ps` on the
  PATH and the capture server): a PreToolUse, PostToolUse and Notification post `tty: null` with
  no `ps` call (a fake `ps` that records its calls); SessionStart, UserPromptSubmit and Stop look
  it up; with a `ps` that hangs, the walk ends within about 200 ms and the post still arrives; at
  least 600 ms remain for the post.
- **Seam 2, the installer as a process** (prior art: `tests/install.test.ts`, settings and state in
  a temp folder): the wrap with and without a user command; other `statusLine` fields kept;
  install twice wraps once; a hand-edited command is rewrapped and is what uninstall restores;
  uninstall restores the original `statusLine` exactly, deletes one Funtown wrote alone, and leaves
  a hand-edited one; the installed command run by `/bin/sh` with a checkout path holding shell
  characters prints the user command's output; the fall-through prints it alone with `node` off
  the PATH and with the script path gone.
- **Seam 3, the status line script as a process** (prior art: `tests/status-line.test.ts` and
  `tests/status-line-command.test.ts`): the same count twice posts once; a new count posts again;
  with a command, an unchanged count starts no posting copy and still passes the command's output
  and exit code on; an unreadable posted-counts file posts and logs nothing new; old entries are
  pruned; `FUNTOWN_POSTED` names the file (tests always set it).
- **Seam 4, the server over HTTP** (prior art: `tests/usage.test.ts`): a StatusLine from a listed
  terminal session whose count changed moves `stats.usage`; one from an unlisted session doesn't.
  Add it only if no such test exists.
- The ask and letter text: the existing install tests keep checking that both print and fit
  10,000 characters; no test of their wording.
- The hook and status line tests run in the second Vitest group, as now.
- Tests never run the real `claude` or `gh`, and never touch the real `~/.claude` or `~/.funtown`.
- Command: `npm test`; near a change, `npx vitest run tests/hook.test.ts` (and the other files).

### Live checks (by hand, recorded in the PR's review notes, not in `npm test`)

1. A busy hour of leads and helpers after `install-server`: no new `find tty` or
   `post /events: TimeoutError` line in `~/.funtown/errors.log`; a terminal session's Jump still
   brings its tab to the front.
2. A new session prints the new ask text at SessionStart (ask it what its SessionStart context
   says about soft forks).
3. A terminal session's reply moves the usage coins (their age resets); a run's does too.
4. My own status line in a terminal session looks as it did before the install.
5. With the checkout moved away (or the script renamed for a minute), my status line still shows
   (the fall-through); moved back, the coins move again.
6. `npm run uninstall-hooks` restores my status line command byte for byte; `install-hooks`
   wraps it again.

## Out of Scope

- Wrapping a lead's or the steward's status line through the user's settings instead of
  `FUNTOWN_STATUSLINE` (leads work as they do).
- A usage source between replies: none exists (ticket 10); `/usage` would read Claude's
  credentials.
- Counting dropped events in the State: `errors.log` already records each.
- Spec 8's (`yard-lead`) four live checks: on the end page as the user's to-do list.
- Showing a subfolder project's run in its worktree, and `gh pr list` in a fork with no default
  set: chosen behaviour, the README line covers the second.
- A Funtown mark on prose asks (ADR 0002).

## Further Notes

- **After it ships:** rerun ticket 09's `candidates.py` and `prose-asks.py` over the 7 days after,
  and count asks per day in `answers.jsonl` (every `by`), so a rise in interruptions shows (review
  L7). Do it before spec 3 changes what the log holds.
- Two of the plan's items were already fixed and are not here: one project as two houses (#41,
  ADR 0007) and the helper's "-1" letter (#54).
- The tty fix comes before spec 3 (`asks-everywhere`), whose PostToolUse pairing would leave a
  stale card on each dropped event (review L4).
- `npm start` from a worktree reinstalls the hooks, and so the status line wrapper, from that
  worktree; when the worktree goes, the fall-through keeps the status line, and the background
  server's next start rewraps from the main checkout.
- Planning: `.scratch/third-stretch/` (spec-list.md spec 1, decisions 09 and 10, the review).
