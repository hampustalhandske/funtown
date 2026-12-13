# A terminal session's card says where else it waits

Status: ready-for-agent
Serves: GOAL.md's Desk ("whatever needs you ... is one click or one key away. It comes with the context
to answer it well") and its second success test, "at least 90% of answers to waiting sessions are given
in Funtown".

## Problem Statement

Since `asks-everywhere`, an ask from a session I started in a terminal is one ask in two places: the
card in Funtown and the dialog in that terminal. The card doesn't say so. I can't see from it that a
terminal waits too, or which one, and the way there ("Go to terminal") sits far down the panel.

When the terminal's answer comes first it is worse: the card vanishes from under me, mid-read or
mid-choice, with no word about what happened. If I had just pressed Enter, the undo window vanishes
with it, so I can't tell whether my answer went. If I click Send a moment too late I get "This request
is already closed.", which doesn't say who answered or what.

And the way there can be wrong. On 2026-12-10 a live session's `tty` in the State was another tab's, so
a Jump would have shown me the wrong session's dialog. A button on every terminal card makes that
mistake more likely to cost me an answer.

## Solution

A card from a terminal session gets one quiet line under "who": "Also waiting in Terminal, the tab in
funtown" with a "Go to its tab" button. Where Funtown can only bring the app forward it reads "Also
waiting in iTerm (funtown)" and "Open iTerm"; where it doesn't know the app, "Also waiting in a terminal
(funtown)" with no button. A lead's, a run's or the Queen's card has no such line: its dialog is in
Funtown's own terminal.

A card open in a pane never vanishes when something else closes it. It stays where it is, dimmed, and
its foot says what happened: "Answered in Terminal: holdOf", "Nothing to do", Next ask (Space) and Close
(Esc). If my own answer was on its way, the box is yellow and says it was not sent. When I answered
first, "Sent. The agent goes on." adds that the terminal's dialog closes by itself.

Jump asks the Mac which tab the session's process is in at the moment I click, so it goes to the right
one.

The look is the prototype's look A: `.scratch/third-stretch/assets/terminal-ask/a-*.png` and
`lead-light-open.png`.

## User Stories

1. As a user, I want a terminal session's card to say that its ask also waits in a terminal, so that I know there are two places to answer.
2. As a user, I want the line to name the app and the session's folder, so that I know which terminal it means.
3. As a user, I want "Go to its tab" on the line when Funtown can find the tab, so that the dialog is one click away.
4. As a user, I want "Open iTerm" when Funtown can only bring the app forward, so that the button never promises a tab it can't find.
5. As a user, I want no button when Funtown doesn't know the app, so that I never click one that can only fail.
6. As a user, I want the line to be quiet, so that it doesn't pull me away from answering on the card.
7. As a user, I want a subagent's card in a terminal session to have the line too, so that every dialog in that terminal is named.
8. As a user, I want no line on a lead's, a run's or the Queen's card, so that the line always means a terminal of mine.
9. As a user, I want the button to go to the tab the session is really in, so that I never answer another session's dialog by mistake.
10. As a user, I want to read why on the card when the button fails, so that a click is never silent.
11. As a user, I want the card in my open pane to stay when the terminal answers first, so that it never vanishes while I read or choose.
12. As a user, I want that card to say what was answered, so that I don't have to find the terminal to know.
13. As a user, I want the answers of a card with several questions one per line with their topics, so that I can read them as I read my picks.
14. As a user, I want "Nothing to do" with Next ask and Close, so that I move on with the keys I know (Space, Esc).
15. As a user, I want a closed card's Enter, 1 to 4 and Q off, so that no key seems to answer an ask that is gone.
16. As a user, I want text I was typing in the card to stay, and my typing to stay typing, so that a Space meant for a sentence never moves me to another card.
17. As a user, I want my answer stopped when the terminal answers during the undo window, so that Funtown never sends a second answer.
18. As a user, I want a yellow box that says my answer was not sent and why, so that I never believe it counted.
19. As a user, I want the same yellow box when my click reached the server too late, so that the two races read the same.
20. As a user, I want Esc in the terminal, or the session's end, shown as "Closed in Terminal without an answer", so that I know no one answered it.
21. As a user, I want a permission I refused in the terminal not called unanswered, so that the words stay true.
22. As a user, I want a lead's card answered in a terminal to say "Answered elsewhere", so that a lead's card doesn't vanish either.
23. As a user, I want a card answered from another Funtown page to say so, so that two open windows don't confuse me.
24. As a user, I want my own answer to say its terminal dialog closes by itself, so that I don't go and check.
25. As a user, I want a new ask from the same character to take the closed card's place, so that I'm never shown old news over a waiting ask.
26. As a user, I want a card that comes back (its hook lost the connection) to open again with my choices, so that a blip costs me nothing.
27. As a user, I want a card that isn't open in a pane to leave the list, the line and the toasts as today, so that old asks don't pile up.
28. As a user, I want the town unchanged (no words, no new mark), so that a carded terminal session stands in the line like any other.
29. As a screen reader user, I want the closed foot announced as a status, so that I hear that the card closed.
30. As an engineer new to the code, I want the app names, the Jump's rule and the card's line to come from one table on the server, so that the page can't promise what Jump can't do.

## Implementation Decisions

### What the code does today (read at 922c1c9)

Three things the plan assumed were checked in the code; the decisions below rest on them.

1. **Why a card closes, and what the server knows then** (the holds module's one close path, a hook's
   ended request, and the server's close):

   | What happened | `by` | Known at that moment |
   |---|---|---|
   | `/answer` | `funtown` | the answer |
   | The session's own PostToolUse | `terminal` for a terminal session, or a lead typed at in Funtown's terminal within 10 s; else `elsewhere` | a question's `tool_input.answers` (question text to string; seen live in gate 3). A plan's and a permission's carry nothing to show |
   | A moved-on event (a plan sent back in the terminal, a lost PostToolUse) | as above | no answers |
   | The session left the list | `elsewhere` | nothing; the pane closes with its character anyway |
   | The hook's request ended (Esc, an exit, the 24 h limit) | none yet: the card leaves at once, the log line waits up to 60 s and is then `dropped`, or `terminal` with `esc then prompt` | only that the socket closed |
   | The server closes | no line | the card comes back after the restart |

   So `by` and the answers are enough for every foot, with one catch: at an Esc the final `by` isn't
   known yet. `closed` says `dropped` then and is not changed later: the card did close without an
   answer, whatever I type next.
2. **Nothing tells the page why a card left.** It is simply missing from the next State. The pane then
   drops the card, and with it the undo window (a caller that goes away drops what waits). Keeping the
   card on screen takes that accident away, so the send must now be stopped on purpose.
3. **A restart** makes new card ids and a new `started`; the page's token is stale until a reload.

### 1. The State: `terminal` on a terminal lead

- A lead of kind `terminal` carries `terminal: { app, tab } | null`; a background lead has no such field.
  `app` is a display name: "Terminal", "iTerm", "VS Code", "Warp" or "Ghostty". `null` means an app
  Funtown doesn't know, where `/jump` answers 409.
- `tab` is whether Jump can go to the tab: Apple Terminal with a tty of the form `ttysN` from the hooks.
- One table on the server gives the display name, the name `open -a` takes ("Visual Studio Code" for VS
  Code) and whether tabs can be found; `/jump` and the State both read it. Beaten: the page mapping
  `termProgram` itself, a second copy of the rule that could promise a tab Jump can't find.

### 2. Jump goes to the tab the session's process is in

**The parked bug is not fixed.** It was seen in spec 1's live checks (lead 472a3451, its process on ttys000,
`tty: "ttys008"` in the State) and parked for spec 3, which changed neither the hook's lookup nor how the
town keeps its result (since spec 1's own commit the hook script is the same, and the town differs only in
the PermissionRequest's need). The town replaces `tty` only with a non-null one, so one wrong or outdated value stays through
every lookup that runs out of time. That was reproduced against the town module: a session id that moves
to another process whose lookups give null keeps the first `ttys008`. How 472a3451 got its value is still
unknown.

A new button that leads to the wrong session's dialog is worse than none, so this spec fixes the Jump,
whatever the cause:

- `claude agents --json` gives each session's `pid` (seen on 2.1.346 for interactive and background
  sessions; `ps` gave each of the three interactive ones a tty of its own). The server keeps it for listed
  sessions, off the State, as it keeps `startedAt`.
- For Apple Terminal, `/jump` asks `ps -o tty= -p <pid>` at the click (1 s at most) and passes that tty
  to the tab script, as an argument as today. With no pid, no `ttysN`, or a failed `ps` (logged as
  `server jump`), it only brings Terminal forward. It never uses the hook's tty.
- The hook's tty keeps one use, `tab` above. A wrong value there is still `true`, so the line stays
  right; a missing one only makes the line say "Open Terminal" until the next turn edge.
- The panel's "Go to terminal" posts the same `/jump`, so it is fixed too.

Beaten: fixing the hook's walk (the cause is unknown, so nothing would prove it fixed); clearing `tty`
when a lookup gives null (a slow `ps` would take the tab away from a right line); a `ps` at every poll
(a child process every 2 s for a value used on a click); leaving it out of scope (the bug was parked for
spec 3, which didn't touch it, and this spec puts its button on most cards).

### 3. The terminal line

| `terminal` | Words | Button |
|---|---|---|
| `tab: true` | "Also waiting in Terminal, the tab in funtown" | "Go to its tab" |
| `tab: false` | "Also waiting in iTerm (funtown)" | "Open iTerm" |
| `null` | "Also waiting in a terminal (funtown)" | none |

- Under "who", above the weight meter: the small `>_` mark (hidden from screen readers), the words, the
  button. On every card of a terminal session, a subagent's too, in a pane and in the plain list. The
  folder is the last part of the session's own `cwd`.
- The button posts `/jump` through the same code as the panel's "Go to terminal", is disabled while it
  posts, and shows a refusal on the card. No new key.
- **The words.** Ticket 07 wrote "the funtown tab" and asked to check that it doesn't mislead, with "the
  tab in funtown" if it does. Claude Code names the tab after the conversation: in all 20 terminal runs
  kept from gate 3 the title it set was "Claude Code" and then a summary such as "✳ Colour preference
  question", never the folder. A tab called "funtown" may not exist, and "the tab in funtown" is true
  either way, so that is what gets built. The words live in one place, and live check 5 judges them.

### 4. The State: `closed`

- `Town.closed?: { card, by, answers?, at }[]`, oldest first, absent when empty: the shown cards that
  closed in the last 60 s. `card` is the card's id, `at` when it closed (the closing event's own
  `funtown.at`, else the server's clock: the next ask's hook can start before the server handles the event, and section
  5 compares the two), `by` `funtown`, `terminal`,
  `elsewhere` or `dropped`, as the answers log, except that a hook that ended is `dropped` at once and
  stays so (above). An ask that never became a card has no entry.
- `answers` is there only on a question closed by its PostToolUse: the string answers in that event's
  `tool_input.answers` whose key is one of the card's question texts. Anything else is left out, and with
  none left the field is absent.
- The entry appears in the same State frame that drops the card.
- A hold that takes a closed card's id over (a re-post after a lost connection) removes its entry.
- In memory only. After a restart it is empty and nothing is restored: the server's close adds no entry.
- It isn't written to any file; the answers log is unchanged.
- Beaten: an event of its own on the stream (a page that reconnects would miss it); keeping the closed
  card in `cards` with a mark (every reader of `cards`, the line, the alerts, the need and the steward,
  would have to learn to skip it).

### 5. A closed card in a pane

A pane that showed a card open, and whose State then has the card in `closed` and not in `cards`, keeps
that card on screen. It remembers the entry itself, so the card stays past the 60 s.

**The foot,** in place of the buttons:

| Closed `by` | The session | Words | Box |
|---|---|---|---|
| `terminal` | terminal | "Answered in Terminal: holdOf"; with no `answers`, "Answered in Terminal." | green |
| `terminal`, `elsewhere` | a lead, a run, the Queen | "Answered elsewhere: holdOf" or "Answered elsewhere." | green |
| `dropped` | terminal | "Closed in Terminal without an answer (Esc, or the session ended)."; a permission: "Closed in Terminal, not allowed (No, Esc, or the session ended)." | plain |
| `dropped` | a lead, a run, the Queen | the same without "in Terminal" | plain |
| `funtown`, not sent from this pane | any | "Answered on another Funtown page." | green |
| `funtown`, after a send from this pane that got no reply | any | "Answered in Funtown.", with no added line, also when a retry got a 404 | green |

- "Terminal" is the session's `app`; with `terminal: null` it reads "in the terminal".
- The answers are shown without " (Recommended)", as on the tiles. A card with several questions lists
  them one per line with their topics, in the picks list's look.
- Under the box: "Nothing to do.", **Next ask** (Space) and **Close** (Esc). Next ask does what Space
  does; it isn't shown when the urgency list holds nothing but this pane's own character. Close closes
  the pane.
- The box is a `role="status"`.

**My own answer was on its way:** the box is yellow and adds a line.

| When it closed | What happens | The added line |
|---|---|---|
| While the undo window ran | The window is cancelled: no `/answer`, not by its timer nor by Space | "Your answer here was not sent: the terminal's came first." |
| After my `/answer` left | The reply decides. 204: "Sent", as today. 404: the closed foot | the same |

- The added line for `dropped` is "Your answer here was not sent: the dialog closed first."; for
  `elsewhere`, a lead's `terminal` and `funtown`, "Your answer here was not sent: another came first."
- While an `/answer` is in flight the card waits for the reply, even when `closed` already says `funtown`
  (the server drops the card before it replies), so my own answer never reads as another page's.
- A 404 with no entry on the page yet (its stream is down) says "This request is already closed." as
  today, and turns into the closed foot when the entry comes.
- An undo window of "Ask the Queen" is cancelled too, with no added line.

**The rest of the card** is dimmed and answers nothing:

- Its tiles are off, and Enter, 1 to 4 and Q are not registered. Raw detail and D still work: they answer
  nothing, and the shots keep them.
- Its text boxes become read-only and keep their text and their focus. Beaten: `inert` or disabled,
  which drops the focus, so the next Space of a half-typed sentence would walk to another card.
- The terminal line keeps its words, dimmed, with its button hidden in place (nothing waits there now).
  "waiting 3m" becomes "waited 3m" and stops counting.
- The Queen's slot shows only a word that is ready.

**How long it stays:** until the pane closes or moves to another character, until a card of the same
character that opened after it closed arrives (that card takes its place), or until the same card comes
back open (its foot returns, the choices kept). In a pane with two cards, the one that closes stays
dimmed in its place, and the other, now the only open one, takes the keys: "Two cards here" counts open
cards only.

**Everywhere else nothing changes:** a card not open in a pane leaves the plain list, the line and the
toasts. A pane opened after the card closed shows no closed card: the pane tells me what happened to
what I was reading, and isn't a history. A card that leaves with no entry (a restart, more than 60 s
without the stream) goes as today.

### 6. Funtown answered first

"Sent. The agent goes on." keeps its 3 s in the card's place. The server usually drops the card before
its reply, so this note, not the dimmed card in shot `a-light-sent.png`, is what shows; the code as built
wins. For a terminal session it adds "Its dialog in Terminal closes by itself; nothing to do there."

### 7. A server restart

- The open cards come back with new ids and their first `at`, as built. A card in an open pane has no
  entry in `closed`, so it leaves and comes back as a new card; the page already says "Funtown restarted;
  ... work again after a reload".
- A closed card on screen stays, since the pane remembers it, until the pane closes or the reload.
- An ask answered in the terminal while the server was down keeps spec 3's known limit: its card comes
  back and closes at the session's next moved-on event, then reading "Answered in Terminal." with no
  answer.

### 8. Contracts and docs on this branch

With the spec (this commit): GLOSSARY Terminal line and Jump.

With the tickets:

- **State line:** "a terminal lead has `terminal: { app, tab } | null` (`app` the terminal's display name,
  `tab` whether Jump can go to its tab, null for an app Funtown doesn't know)"; "the Town has `closed?:
  [{ card, by, answers?, at }]`, the shown cards closed in the last 60 s (`by` as the answers log, but a
  hook that ended is `dropped` at once and stays so; `answers` a question's, from its PostToolUse), in
  memory only, an entry gone when its card comes back".
- **`claude` line:** `agents --json` also gives each session's `pid`, kept on the server; `/jump` asks
  `ps` for that process's tty when the app is Apple Terminal, and never uses the hook's.
- **Map, `AnswerCard`:** the terminal line under "who"; a card closed while its pane is open stays,
  dimmed, its foot saying who answered, with Next ask and Close.
- `server/README.md`: the Holds section (`closed`) and the Jump. `hooks/` doesn't change, so neither does
  its README. The key sheet doesn't change: no new key.
- One CHANGELOG line, with the last ticket.

No line under "Decisions that bind" changes, and there is no ADR.

### Taken on recommendation (none of these is the user's)

1. Look A over B (a strip on nearly every card, a pane that closes on a timer) and C (an invitation to
   the terminal beside the Send button, a card that vanishes). Ticket 07.
2. "the tab in funtown", on gate 3's titles (section 3).
3. Jump reads the tab from the listed process at the click (section 2).
4. `closed` keeps `dropped` after an Esc, even when the log later says `esc then prompt`.
5. A refused permission reads "not allowed (No, Esc, or the session ended)". Why: the server can't tell a
   "No" from an Esc, and a "No" is an answer, so ticket 07's "without an answer" could be false.
6. "Answered elsewhere" for every lead's card, as ticket 07 says, though `by` could now tell Funtown's own
   terminal from another. Why: the words the ticket settled, and true in both cases.
7. `dropped` in a plain box, not green: nothing was answered.
8. A newer card of the same character replaces the closed one. Why: the waiting ask matters more, and the
   arm second guards against a stray Enter.
9. D stays on a closed card; text boxes are read-only rather than disabled.
10. The seams below, not checked with the user (the map's no-question rule).

## Testing Decisions

- A good test drives what Funtown receives and shows: events and holds posted to the server and the Town
  read back, the command a Jump would run, and on the page what a user sees, presses and what is posted.
  No test reads the holds module's maps or a component's state.
- **Seam 1, the server over HTTP** (Vitest, `start` with the fake `claude`). Prior art:
  `tests/jump.test.ts` (the injected `run` records the command), `tests/holds.test.ts`,
  `tests/answer-log.test.ts`. `startServer` gets one more injected function beside `run`: the tty of a
  pid, `ps` by default. Beaten: a fake `ps` on the PATH, which the in-process server shares with the
  whole test worker. New cases, at least:
  - `terminal` for each known app, with and without a hook tty, for an unknown and a null app, and absent
    on a background lead; for each, `tab`, `app` and what `/jump` then does agree;
  - a Jump goes to the listed process's tty when the hook's says another, and only brings Terminal
    forward with no pid, no `ttysN` or a failing lookup (logged);
  - `closed` for every row of the table in "What the code does today": `by`, `answers` from a paired and
    an unpaired question, none for a plan, a permission or a moved-on event, odd `answers` shapes left
    out, and card and entry changing in one frame;
  - an Esc is `dropped` in `closed` at once and still so after the prompt that makes the log `terminal`;
  - a re-post after a lost connection removes the entry; an entry is gone after 60 s; a restart and a hold
    that never became a card leave none.
- **Seam 2, the page** (Playwright on a stubbed stream, the page's clock paused). Prior art:
  `tests/e2e/send-button.spec.ts` (the Sent cases with the card gone before and after the reply),
  `tests/e2e/card-keys.spec.ts` (the undo window), `tests/e2e/panel.spec.ts` (`/jump`),
  `tests/e2e/briefs.ts`. New cases, at least:
  - each row of the line's table, a subagent's card, no line on a lead's card, the `/jump` body, a refusal
    shown on the card;
  - each row of the foot's table, one and several answers, Next ask, Space, Close and Esc, Next ask absent
    when nothing else waits;
  - Enter, 1 to 4 and Q doing nothing on a closed card, with nothing posted;
  - **closed during the undo window: no `/answer` after the window's time nor on Space,** and the yellow
    box; a 404 with the entry before, after and never; closed as `funtown` while this page's own answer is
    in flight ending in "Sent", not "another Funtown page";
  - Space typed in an "Other" box as the card closes staying in that box;
  - the closed card still there after 60 s; a newer card taking its place; the same card coming back with
    its choices; a two-card pane; a card outside a pane leaving as today; a card gone with no entry;
  - the "Sent" note's second line on a terminal session only.
- Existing cases that change with the behaviour are rewritten, never deleted without a replacement that
  catches the same break: `tests/jump.test.ts`'s two Apple Terminal cases (the tty now comes from the
  process) and any case that reads the Sent note on a terminal session.
- Commands: near a change `npx vitest run tests/jump.test.ts` (and `holds`, `answer-log`),
  `npx playwright test tests/e2e/send-button.spec.ts` (and the file it touches); before the PR, `npm test`.

### Live checks (run by an agent in the review stage, never handed to the user)

Real Claude sessions against the branch's own server on port 4791; my town, my answers log and my
background server are never touched. Nothing opens or comes to the front of my screen: the sessions run
in hidden ptys, the browser is headless, and **the test server can't run a real Jump**, because the two
commands a Jump uses are stand-ins that only write down what they were called with.

**Setup (once):**

1. `uptime`; `claude --version` (record both). In the branch's checkout `npm ci` if needed and
   `npm run build`.
2. `T=$(mktemp -d)`; `P` is the trusted livecheck folder that
   `.scratch/third-stretch/START-HERE.md` names, as `pwd -P` gives it; write
   `["$P"]` to `$T/projects.json`.
3. The stand-ins: `$T/bin/osascript` and `$T/bin/open`, each a small executable script that appends one
   line to `$T/jump.log` (its own name, then each argument with newlines made spaces) and exits 0. Before
   going on, check that `PATH="$T/bin:$PATH"` finds both there, and stop if it doesn't. Never run the
   real ones.
4. Start the test server in the background **with `PATH="$T/bin:$PATH"`** and every path in `$T`:
   `FUNTOWN_PORT=4791 FUNTOWN_URL=http://127.0.0.1:4791 FUNTOWN_PROJECTS=$T/projects.json
   FUNTOWN_ANSWERS=$T/answers.jsonl FUNTOWN_JOURNAL=$T/journal.jsonl FUNTOWN_LOG=$T/errors.log
   FUNTOWN_RUN=$T/running.json FUNTOWN_SWITCHES=$T/switches.jsonl FUNTOWN_STEWARD=$T/steward
   FUNTOWN_AVATAR=$T/avatar.json FUNTOWN_RECORDER=$T/recorder.jsonl FUNTOWN_RECIPES=$T/recipes.json
   node server/main.ts`.
5. The branch's hooks for terminal sessions: `FUNTOWN_STATE=$T/installed.json node hooks/install.ts
   install --settings $T/claude-settings.json`. Write `$P/.claude/settings.local.json` as
   `{"env":{"FUNTOWN_URL":"http://127.0.0.1:4791"}}`.
6. A terminal session is `claude --setting-sources project,local --settings $T/claude-settings.json
   --model haiku --permission-mode auto` in `$P`, in a pty (gate 3's helper, named in START-HERE), with
   `FUNTOWN_URL` and `FUNTOWN_LOG=$T/hook-errors.log` set and **`TERM_PROGRAM` set to the terminal app it
   stands for**: that variable is all Funtown ever learns about the app. Keep the raw output. Menus take
   arrow keys and Enter.
7. Headless Chromium on `http://127.0.0.1:4791/work.html` at 1280 x 800.

The prompt, unless a check says otherwise: "Call AskUserQuestion once with the question 'Which colour?'
(header 'low: Colour'), options 'Red (Recommended)' and 'Blue'. After the answer, reply with it in one
word and stop."

**Check 1, Apple Terminal: the line and its Jump.** `TERM_PROGRAM=Apple_Terminal`. When the card shows,
open the pane.
1. The line reads "Also waiting in Terminal, the tab in <P's folder>" with "Go to its tab". Screenshot.
2. Click it. `$T/jump.log` gains one line: `osascript`, the script, and as its last argument a tty equal
   to `ps -o tty= -p <pid>`, `pid` being the session's in `claude agents --json`.
3. The wrong tty: answer the card, wait for the turn to end, then post a UserPromptSubmit and a Stop for
   this session to the test server's `/events` with `funtown: { tty: "ttys999", term_program:
   "Apple_Terminal", at: <now> }`. The State's `tty` says `ttys999`. Click the panel's "Go to terminal":
   the new line in the log still ends in the process's own tty.

**Check 2, another app: the line and its Jump.** `TERM_PROGRAM=iTerm.app`. The line reads "Also waiting in
iTerm (<folder>)" with "Open iTerm"; a click logs exactly `open -a iTerm`. Then one session with
`TERM_PROGRAM=TestTerm`: "Also waiting in a terminal (<folder>)", no button. Screenshots.

**Check 3, the terminal answers while the card is open.** In check 1's session, prompt again, open the
pane, and answer Blue in the pty (arrow down, Enter).
1. Within 2 s the card is dimmed and its foot reads "Answered in Terminal: Blue", with Close. Screenshot.
   Enter, 1 and Q post nothing.
2. It is still there after 70 s, when the State's `closed` no longer has it. Esc closes the pane.
3. Prompt again and press Esc in the pty: "Closed in Terminal without an answer (Esc, or the session
   ended)." Then type "Green, please" and Enter in the pty within 60 s: the log line says `terminal`, `esc
   then prompt`, and the foot hasn't changed.
4. A permission refused in the terminal: a session in `--permission-mode default`, prompt "Run the shell
   command `touch livecheck.txt` with the Bash tool, then stop." When its card is open in the pane, choose
   "No" in the pty. Record which `by` the log gives and what the foot says; it must not claim that it was
   allowed or that nothing was answered.

**Check 4, the terminal answers while the undo window runs.** Prompt again, open the pane, wait until the
Send button shows its Enter key. Press Enter in the page and at once arrow down and Enter in the pty
(about 0.2 s to arrive in spec 3's runs, against 1.5 s).
1. The foot turns yellow: "Answered in Terminal: Blue", "Your answer here was not sent: the terminal's
   came first." Screenshot. The page posted no `/answer` (count its requests), and the terminal shows "→
   Blue". If the window ended first, the run proves nothing: repeat, up to five times, and give the count.
2. The other way round: answer Red on the card. "Sent. The agent goes on." with "Its dialog in Terminal
   closes by itself; nothing to do there.", and the dialog does close. The 404 race is too short to hit on
   purpose, so seam 2 proves it.

**Check 5, the words.** From check 1's raw output, list the tab titles Claude Code set (the terminal's
set-title codes, `ESC ] 0 ;`). Judge "the tab in <folder>" against them: would someone with four Terminal
tabs open understand it as the tab whose session works in that folder, and not look for a tab with that
name? Report the titles and the judgement. If it misleads, change the words in their one place and in
this spec.

**Check 6, a lead.** Start a lead from the page (`POST /runs`, `where: "house"`, `model: "haiku"`, the
prompt). Its card has no terminal line. Answer it in Funtown's own terminal in the pane: the foot reads
"Answered elsewhere: Blue".

**Teardown:** `/exit` each terminal session; stop and remove each lead; stop the server, by pid; remove
`$P/.claude/settings.local.json` and whatever the sessions made in `$P`, so only its `.git` is left; remove
`$T`. First copy the result lines, `jump.log`, the `answers.jsonl` lines and the screenshots to the
review notes.

**What this does not prove.** The stand-ins prove the exact command and the right tty, not that macOS then
shows that tab: that the window comes forward with the right tab selected, and how the words read beside
Terminal's real tab bar, only my eyes can confirm. The tab script itself is unchanged from the "Go to
terminal" I have today. One click on "Go to its tab" after the install shows both; the merge doesn't
wait for it. `TERM_PROGRAM` is set by hand, so that the real apps set these values is taken from the
table Jump already uses.

## Out of Scope

- Looks B and C (`b-*.png`, `c-*.png`).
- Any mark or word in the town for "also in a terminal".
- Terminal-only sessions and the 90% count: spec 5, `terminal-only`.
- Finding a tab in iTerm, VS Code, Warp or Ghostty: Jump brings the app forward, as today.
- A key for the Jump, and any change to the panel's "Go to terminal" beyond the tty it uses.
- Finding out how the hook came to report another tab's tty, and dropping the hook's lookup now that only
  `tab` reads it. The State's `tty` can still be wrong; nothing acts on its value any more.
- A history of closed asks, or closed cards in the plain list.
- Telling Esc from an exit or a "No": the server sees only the hook's request end. A hook that ends at its
  24 h limit reads as an Esc on a card open at that moment, though its dialog still stands.
- An `/answer` sent in the fraction of a second between a terminal answer and its event reads "Sent" though
  the terminal's won: spec 3's known limit.

## Further Notes

- Planning: `.scratch/third-stretch/` (spec-list.md spec 4, decisions/07-terminal-ask-look.md,
  decisions/05-one-ask-two-places.md, assets/terminal-ask/). The prototype's source is there as
  `proto-src/`; its words and box colours are the reference, its code isn't reused.
- Suggested order, 4 tickets: (1) `terminal` in the State, Jump by the listed process, the line and its
  button; (2) `closed` in the State; (3) the closed card in a pane: it stays, its foot, its keys off; (4)
  the undo window and the 404, the Sent note's second line, the READMEs and the CHANGELOG. 1 and 2 can be
  built side by side; 3 needs 2, and 4 needs 1 and 3. Each ticket changes its own contract lines.
