# A plain start from Funtown

Status: ready-for-agent
Serves: GOAL.md's App, "a terminal that feels like the real one, for the times you still want it", and the
Desk's "one key away": starting a session and typing in it should be as quick here as in a terminal.

## Problem Statement

Most of my sessions start in a terminal, because there it is one word in a window that is already open. In
Funtown a plain start is slower and stranger. From the town, What next's "Your own prompt" needs a prompt,
always makes a worktree and offers no model. An empty session in the house's own folder exists only as the work
view's "New session" button. After a start from What next nothing opens: the pane closes, and I look for the new
character and press Show terminal before I can type.

And when I'd rather work in my own terminal app, nothing tells me that a session Funtown started can be opened
there. The one hint about moving, on a terminal session's panel, sends me to `/bg`, which gives the session a
new id without Funtown's settings.

## Solution

On the marked house I press **N, 0, Enter**, and a moment later I am typing in a new lead in the house's own
folder, its terminal in front of me. This is a **plain lead**.

"Your own prompt" in What next gets three choices: **Where** (in the house, or its own worktree), **Run on** and
**Agents on**. With no prompt it starts a plain lead. With a prompt it starts a run in its own worktree, as
today, unless I say "in the house". Key 0 picks the row.

After any start from Funtown, on both pages, the new session's panel opens by itself once the session is there:
a lead's with its terminal shown and the keyboard in it, a run's without. If I have moved on to something else,
it doesn't take my screen or my keyboard: a small note in the corner says it's ready, with an Open button.

The panel of a session Funtown started shows `claude attach <its short id>` with a Copy button, so I can open
the same session in my own terminal. The `/bg` hint is gone.

## User Stories

1. As a user, I want N, 0, Enter to give me a lead I can type in, so that starting here is as quick as in a
   terminal.
2. As a user, I want an empty prompt to be a valid start, so that I can think in the terminal and not in a form.
3. As a user, I want a plain lead to work in the house's own folder, so that it sees my checkout and my notes.
4. As a user, I want a typed prompt to start a run in its own worktree unless I say otherwise, so that what I do
   today starts the same thing tomorrow.
5. As a user, I want to send my own prompt to a lead in the house, so that a planning question needn't be a
   recipe.
6. As a user, I want my choice of place to hold while I type, so that nothing changes it behind me.
7. As a user, I want the row to say in words what Start will do now, so that I never guess where my session
   lands.
8. As a user, I want to be told why an empty prompt can't start in its own worktree, and what to do instead.
9. As a user, I want to choose the model of my own start and of its agents, so that a small job can run on
   Haiku.
10. As a user, I want Standard each time, so that yesterday's cheap choice doesn't carry over.
11. As a user, I want 0 to work the moment the pane opens, so that fast fingers aren't punished.
12. As a user, I want 1 to 9 to stay the recipes', so that I relearn nothing.
13. As a user, I want my recipe rows to look and start as they do, so that only what I asked for changes.
14. As a keyboard user, I want Enter after 0 to start, and one Shift+Tab to reach the prompt, so that I don't
    need the mouse.
15. As a user, I want a digit typed in the prompt to be a digit, so that "fix issue 10" is what I sent.
16. As a user, I want the new lead's terminal to open with the keyboard in it, so that my next key is my first
    word.
17. As a user, I want a run's panel to open without its terminal, so that I can watch it and Funtown's keys
    still work.
18. As a user, I want the same on the town and on the work view, New session included, so that a start is one
    thing.
19. As a user, I want to see that a start is on its way and that what I type goes to the new lead, so that I don't press
    again and needn't wait.
20. As a user, I want a slow start never to pull me out of what I opened meanwhile.
21. As a user, I want a start never to take the keyboard from a text box or a terminal, so that half a sentence
    never lands in the wrong session.
22. As a user, I want a button to the session that didn't open by itself, so that I needn't look for it.
23. As a user, I want to start two sessions in a row and get each of them, so that I can start the next while
    the first is coming: after a start from the keyboard, Esc gives me the page's keys back.
24. As a user, I want a failed start to keep all I typed and say why.
25. As a user, I want to hear of a failure even when I closed the pane before it came, so that I don't wait for
    nothing.
26. As a user, I want a started session that never shows up to be said, so that silence never means "maybe".
27. As a user, I want a start that finishes late never to close another pane I have opened since.
28. As a user with the town open in the app and in a browser, I want only the page I started from to open the
    panel.
29. As a user, I want to see the exact command that opens this session in my own terminal, so that Funtown hides
    nothing.
30. As a user, I want to copy it with one click and paste it without it running by itself.
31. As a user seeing it for the first time, I want to know how to leave without stopping the session.
32. As a user, I want a copy that fails to say so and leave the text selected, so that Cmd+C still works.
33. As a user, I want to be told why my own terminal, or Funtown's, suddenly has the wrong size, and what to do.
34. As a user, I want no advice to use `/bg`, so that a session never loses its letters because Funtown told me
    to.
35. As a user, I want the key sheet to list 0.
36. As an engineer new to the code, I want one place that starts sessions for both pages.

## Implementation Decisions

### What the code does today (read at 0a2d136)

The planning was written before `asks-everywhere`, `terminal-line` and `terminal-only`. Where a note and the
code differ, the code wins:

1. **New session doesn't show the terminal.** The planning says it does. It opens the new lead's panel with the
   terminal hidden; early attach starts a client out of view, and Show terminal reveals it. So "shown and
   focused" is new on both pages.
2. **"Unless you picked something else" looks at characters only.** New session compares the open character's
   panel. It doesn't see a PR's pane, What next, Settings, the key sheet or a text box being typed in, and two
   starts listed in one State open only the last, silently.
3. **The page knows its session by the short id.** `claude --bg` prints it, the 201 carries it, and a listed
   lead has it as `shortId`. Nothing else is needed.
4. **The session can be listed before the 201 arrives,** since the poll (every 2 s) and the reply are
   independent. A start itself may take up to 2 minutes before it fails.
5. **What next closes when the 201 comes, whatever is open then.** Start, Esc, N on another house: the first
   start's reply closes the second pane. If the first start failed, nobody is told.
6. **"Your own prompt" carries the next number** (1 with no recipes, none after the ninth), not 0. No row is
   drawn until the recipes file has been read, so a fast key is lost.
7. **A recipe row has no Where control.** The planning says the own row gains "the same" one. A recipe has a
   chip that says where; only Run on and Agents on can be reused.
8. **A lead's ask shows its dialog in every attached terminal.** The planning's worry that an attached terminal
   shows only a spinner ended with ADR 0013. An answer typed in my own attached terminal closes the card; the
   log says `elsewhere`.
9. **"Open in N places" counts Funtown's own terminals only,** so it never shows for my own terminal app.
10. **`/runs` already starts a lead in the house with a prompt and models.** Only the empty start lacks models.
11. **A disabled button drops the keyboard focus,** and Space never presses a button: it walks the urgency list.

### 1. The server

`POST /sessions { cwd, model?, agentsModel? }`: `model` and `agentsModel` are `opus`, `sonnet` or `haiku`, else
400 with nothing started, as on `/runs`. They reach `claude` as a lead's do today: `--model`, and the agents'
model in the `--settings` argument's `env`. With neither, the call is exactly today's. Everything else about the
route stays.

No new route and no new State field. Beaten: an empty prompt on `/runs`, whose rule is that a prompt is there.

### 2. What next's own row

- **Key 0** picks it and is its number on the row. 1 to 9 pick recipes only; a tenth recipe has no number, as
  today.
- **It is there at once,** before the recipes file has been read, and whatever the read gives. The recipes then
  appear above it, and what I typed or chose in it stays.
- **0 also moves the keyboard:** to Start, or to the prompt when Start can't start yet. So Enter presses Start,
  as any focused button. No new meaning for Enter. Pressed again, 0 moves the focus again and loses nothing.
  Picking by mouse moves no focus, as today. Beaten: focus in the prompt (Enter is a new line there, and a start
  by plain Enter while typing is what `what-next` ruled out).
- **Order in the row:** Where, Run on, Agents on, the prompt, the line that says what starts, Start. The prompt
  is last of the fields so that one Shift+Tab from Start reaches it. Recipe rows keep their order.
- **Where** is a pair of buttons, "in the house" and "own worktree", one always pressed. Buttons and not radios
  or a list: a click on the one already pressed must count as a choice, and Space can't tick a radio here.
- **Run on and Agents on** are the recipes' own, at Standard each time the row is picked.
- The row's chip reads "in the house or own worktree".

**Until I choose, the place follows the prompt:** empty is in the house, anything typed is its own worktree.
Once I click one of the two, it holds until the row is picked anew.

| Prompt | Where | The line says | Start |
|---|---|---|---|
| empty | not chosen ("in the house" pressed) | "Starts a plain lead in alpha's own folder. With a prompt it starts a run in its own worktree, unless you pick where." | `/sessions` |
| empty | in the house | "Starts a plain lead in alpha's own folder." | `/sessions` |
| empty | own worktree | "Starts a run in its own worktree." | waits: "Write a prompt first, or pick in the house" |
| typed | not chosen ("own worktree" pressed) | "Starts a run in its own worktree." | `/runs`, as today |
| typed | in the house | "Starts a plain lead in alpha's own folder, with this prompt as its first message." | `/runs`, `where: "house"` |
| typed | own worktree | "Starts a run in its own worktree." | `/runs`, as today |

A prompt of only spaces is empty. No start from this row sends a `recipe`, so it adds no started line.

This is how the planning's two picks, "own worktree stays the default" and "N, 0, Enter starts a lead in the
house", are both true: the default holds for everything that could be started before. Beaten: "own worktree"
fixed as the default (N, 0, Enter then only says "write a prompt"); "in the house" for both (a habit would start
writing in my checkout).

### 3. A start, on both pages

One piece of code, shared by both pages, does every start: What next's rows and the work view's New session. It
lives with the page and not with the pane, so closing the pane loses nothing.

**While it starts** (until the server answers): Start, or New session, keeps its focus, looks busy, takes no second click, and
the text beside it says "Starting...", with "What you type goes to it." while keys are kept (below), as the note says
it. Nothing can call a start back, so Esc only closes the pane and ends the keeping.

**Then, by what comes:**

| What comes | What the user gets |
|---|---|
| 201, and the pane that started it is still open | That pane closes, and only that pane. The note: "Starting a lead in alpha..." ("a run") |
| 201 after that pane was closed or replaced | Nothing closes. The same note |
| A failure, the pane still open | As today: the reason in the row, all kept, the setup hint after a 500. The focus is still on Start, so Enter tries again |
| A failure after the pane was closed or replaced | A note: "Couldn't start a lead in alpha: <reason>", until closed, without the server's own "Couldn't start a session:" |
| The session is listed, and I haven't moved on | Its panel opens and the note goes |
| The session is listed, and I have moved on | The note: "The new lead in alpha is ready", with Open |
| Not listed 30 s after the 201 | The note: "The new lead in alpha didn't appear.", until closed. A later listing opens nothing |

New session's failure stays on its house's card, as today. Its "The new session didn't appear." line there goes:
the note says it on both pages.

**The note** is a small card in the corner where the toasts are, read out as a status, never focused by itself
and with no sound. It can be closed. "Ready" goes by itself after 30 s, when its panel is opened any other way,
or when the session leaves the list. From the click to the 201 the note shows only once the pane is gone, so one
start is never said twice. The note isn't a pane: Esc doesn't close it, and Space doesn't walk to it. Beaten:
keeping What next open until the listing (it would cover the town for a start I don't want to wait for, and
recipes close it at the 201 today).

A long reason shows about four lines and scrolls inside its note. The corner lies above the key sheet on both pages,
and over an open terminal sheet it stands above Hide terminal and Close session.

**Moved on** means, at the first moment the page knows both the id and its listing, any of:

- a pane is open that wasn't open at the click: a character's panel, a PR's pane, What next, Settings, Morning (a
  pane as any: Esc closes it), the key sheet, the "I had to switch" box;
- the keyboard is in a typing place: a text box or a terminal, the Shell tab's too.

The What next pane that started it doesn't count, nor does the focus in its prompt. The panel that was open when
I clicked New session may be replaced, as today, unless I'm typing in it. Closing a pane, walking with the
arrows and going into a house are not moving on: the panel opens over the room or the town. It is judged once. A
session that didn't open by itself then never does.

**What I type goes to the new lead** from a lead's start by the keyboard (Enter on Start or New session, Cmd+Enter in the
prompt, which moves the focus to Start) until its terminal opens. The wait is about 4 s, nearly all of it `claude --bg`.

- **Kept, in order:** every character (with Option too), Space, Enter, Shift+Enter, Backspace and pasted text. None of it acts
  on the page. Esc, the arrows, the mouse, Tab, Cmd and Ctrl, typing places and Enter on another button work as ever.
- **Sent once:** the panel and its terminal's focus come in one go, and all of it goes in before anything typed after. Enter
  submits; a pasted line break doesn't. The terminal holds everything until Claude turns bracketed paste on (the sign that
  it reads keys; an Enter sent earlier is lost), then types the text as pastes and each special key alone, and waits 1 s
  after an Enter before what follows it, which Claude would else put in the same message. If Claude doesn't turn it on within
  10 s, all of it goes in anyway, so the terminal never stays deaf.
- **Thrown away, all of it and for good:** the start fails, its note says ready or didn't appear, I move on, I type in any
  typing place, I make another start, or I press Esc. Never sent to another session, nor by a note's Open. After Esc the
  page keys act again at once, Esc still closes what it closes, and the lead still opens by itself unless I move on.
- **A sentence that goes on over a failure** acts on nothing: the page keys, and Enter on Start, come back once I have paused
  for 1 s, or at Esc or a click. So the reason stays on screen and no lead starts unasked.
- **Whose it is:** the latest start's, if the keyboard made it and it is a lead's. Never a run's, nor a start's by mouse.

A letter with an accent typed by a dead key arrives without its accent: the browser makes it only in a text box.

**Which session is mine:** the listed lead whose `shortId` is the 201's id, whichever of the two comes first.
Never "the newest in the house": a lead I start in a terminal, or another page's, may come at the same time. The
memory is the page's: another open page opens nothing, and a reload, or L to the other page, forgets the start.
The session then just appears in the town.

**Two starts in flight** are kept apart by their ids:

- Listed one after the other: the first opens, unless I have typed something for the second, whose words would then go on in
  the first one's terminal: then the first gets the Ready note. The second finds a new panel open, so it gets the Ready note.
- Listed in the same State: the one started last opens, the other gets the note.
- One failing or never appearing says so for itself and changes nothing for the other.

**What opens:** a lead (a plain one, New session's, or a recipe's with `where: "house"`) opens with its terminal
shown and focused. A run opens its panel only, with no focus moved. The Ready note's Open opens the same way. Either first closes
what would lie over the new panel: the key sheet, Settings, Morning, the "I had to switch" box.
Every other way to a panel is unchanged: terminal hidden.

### 4. The keyboard, from N to the first word

1. N opens the pane; 0 picks the row and focuses Start; Enter starts. One start at a time per pane: until it is
   answered the other rows are off (dimmed, `aria-disabled`) and a click, 1 to 9 and 0 pick nothing, so the row keeps its
   "Starting...", its choices and its text, also after a failure. Esc still closes the pane, and another start can go
   from a new one or from New session.
2. From then until the terminal has the keyboard, what I type is kept for the new lead (section 3), and the words beside Start
   and the note say so. Beaten: keys that stay Funtown's (L would flip the page and forget the start); keys that do nothing (a
   task typed straight after Enter started the lead on its tail, 3 of 3 in the live checks of 2026-12-14).
3. The terminal takes the keyboard when it opens. Every key is Claude's, Esc and Space too. Cmd+Esc goes to the
   panel, and Esc there closes it; the session keeps running. All as today.
4. The page only moves focus inside itself. It never brings a window to the front.
5. A card that comes in an opened run's panel is safe from a stray Enter by the arm rule (1 s), as everywhere.

### 5. The attach line

On the own panel of every background session Funtown lists (a lead, a run, the Queen), with the terminal shown
or not, at the end of the panel's lines. None on a terminal session's panel or a subagent's.

> **Also in your own terminal**
> `claude attach ab12cd34`  [Copy]
> Run this to open the same session there. Ctrl+Z leaves (/exit doesn't); the session keeps running.

- `/exit` is named because a first-time user will type it, and in an attached terminal it opens Claude's list of
  sessions instead of leaving.
- **One more sentence, about the width:** "The session takes the size of the terminal that opened or was resized last. If yours gets too narrow, resize it. If the one here looks wrong, close this panel and open it again." Live check 6 ran on
  2026-12-14, before this was built, 3 times per step on Claude Code 2.1.346: the rule isn't the narrowest terminal, as
  the planning had it, but the one that attached or was resized last, height too. An open panel narrowed a 200-column
  terminal to 103; closing the panel or resizing the terminal gave the 200 back. Early attach stays as it is.
- **Copy** puts exactly the command on the clipboard, with no line end, so a paste never runs by itself. The
  button says "Copied" for 2 s, also to a screen reader.
- **The clipboard needs a secure context** (a page the browser trusts) and may still refuse, for example when
  the window isn't in front. `http://127.0.0.1` and `http://localhost`, the only addresses Funtown answers on,
  count as secure, and the app's window loads the first. Whether the browser has no clipboard or it refuses, the
  result is the same: the command is selected and the line says "Couldn't copy. It's selected: press Cmd+C."
  Never a button that does nothing. The app gets no new permission and no code.
- The command is plain text I can select by hand. It names `claude` as every engineer has it, unless I gave my
  own command's name: in my shell plain `claude` is a guard that refuses, so a pasted line would fail there.
- **The name** is the one word in `~/.funtown/attach-name.txt` (`FUNTOWN_ATTACH_NAME` names another file), read
  fresh each time the page is served and put in it as `<meta name="funtown-attach-name">`. One word of letters,
  digits, `_`, `.` and `-`, not starting with `-`, at most 64; spaces and line ends around it are dropped. No
  file means `claude`. Anything else, or a file that can't be read, also means `claude` and is logged (`server
  attach-name`), because the line is made to be pasted in a shell. Funtown never writes the file and never runs
  the name; the sessions it starts still use `FUNTOWN_CLAUDE`. Beaten: a variable, which the background server
  would lose at the next `install-server` from a shell without it; `command claude attach`, which would step
  round a guard someone built on purpose; a State field, for a thing that only changes by hand.
- The terminal session's line "press ← or type /bg in its terminal to open it here" goes, with nothing in its
  place. A clean way in is spec 7's.

### 6. What doesn't change

Recipe rows: their order, keys, fields, prompt, choices and what they send. Only what opens afterwards is new,
as after any start. Terminal-only sessions: they're terminal sessions, so they have no attach line. The 90%
count: an answer typed in my own terminal attached to a lead is `elsewhere`, a miss, because it wasn't given in
Funtown.

### 7. Contracts and docs on this branch

With the spec (this commit): GLOSSARY's Plain lead.

With the tickets, each its own lines:

- **CLAUDE.md, Contracts, the `claude` line:** `POST /sessions { cwd, model?, agentsModel? }`, the same values
  and 400 as `/runs`; 201 `{ id }`. It isn't spelled out there today.
- **CLAUDE.md, Map:** `start-routes.ts` (the models); `recipes.ts` (the own row's place, what Start waits on);
  `WhatNext.tsx` ("keys 1 to 9 pick a row" becomes the recipes', 0 the own row; its choices); the new module for
  starts and its note; the new module for the attach line; the background lead's panel (which starts show the
  terminal). The key sheet's line names only its keys, so it stays.
- **The key sheet:** 1 to 9 "Picks that recipe."; 0, in the What next pane, "Picks your own prompt and goes to
  Start: Enter starts."
- **CLAUDE.md, Contracts, for the attach name:** the file and its rule, the meta tag, and `ATTACH_NAME` in the Env
  line's paths.
- **server/README.md:** one sentence on `POST /sessions`'s models and one on the attach name. `hooks/README.md` and `app/README.md` don't
  change.
- **README.md:** a short part, "In your own terminal": the attach line, Ctrl+Z, and the attach name's file.
- **CHANGELOG:** one line for the plain start, one for what opens after a start, one for the attach line.

No line under "Decisions that bind" changes. No ADR: every choice here is easy to take back.

### Taken on recommendation

1. The place follows the prompt until it is chosen (section 2).
2. 0 focuses Start; the prompt stands last of the fields (section 2).
3. A house recipe's lead also opens with its terminal (section 3): the planning speaks of "the new lead", and it
   is one.
4. The note in the corner, its words and its 30 s (section 3).
5. "Moved on" counts every pane and every typing place (section 3).
6. New session follows the same rules, terminal shown included (section 3).
7. The attach line on runs and the Queen too: it is true for each of them (section 5).
8. `claude attach` as plain text (section 5). Its name as a setting is the user's own choice (2026-12-14).
9. The seams below, not checked with the user (the no-question rule).

## Testing Decisions

- A good test drives what a user does and sees, or what reaches `claude`: no test of a component's state or of
  how starts are remembered.
- **Seam 1, the server over HTTP with the fake `claude`** (Vitest; prior art `tests/runs.test.ts`,
  `tests/houses.test.ts`): `/sessions` with each model choice gives the exact arguments, with no prompt; with
  neither, today's; a model outside the three, or of the wrong type, gives 400 and starts nothing; 403 and 404
  as before. The served page carries the attach name: the file's word, changed between two loads, and `claude`
  for no file, an empty one, two words, a `;`, a leading `-` and an unreadable file, each bad one logged.
- **Seam 2, pure rules** (Vitest; prior art `tests/recipes.test.ts`):
  - the own row: the table in section 2, every line, with a prompt of spaces, and text typed and then deleted;
  - the starts, as a pure step from (the starts, the town, what is open, the time) to (what opens, the notes).
    **Every order is replayed:** 201 then listing; listing then 201; two starts in both orders and in one State;
    a failure beside a success; moved on by each kind of pane and by a typing place; the panel of the click
    still open; 30 s with no listing, and a listing after it; a listed lead with another short id in the same
    house; a session that leaves the list while its note stands.
- **Seam 3, the pages** (Playwright; prior art `tests/e2e/what-next.spec.ts`, `tests/e2e/panel.spec.ts`,
  `tests/e2e/terminal.spec.ts`), only what the others can't catch, since CI is slow:
  - N, 0, Enter on the town: the right call to the fake, the sheet open, and a typed key reaching the fake's
    attach;
  - 0 before a delayed `/recipes` reply, a prompt typed, then the reply: the text is still there;
  - a run's panel opens with its terminal hidden and the focus not in it;
  - Start, Esc, N on another house, then the delayed 201: the second pane stays. The same with a failure: the
    note;
  - the listing while I type in another lead's terminal: all the keys reach that one, the note shows, Open
    opens;
  - a failed start: the focus is still on Start;
  - New session on the work view: the terminal shown;
  - the attach line's text on a lead, none on a terminal session or a subagent, no `/bg`; Copy with the page's
    clipboard replaced by a stand-in that records, one that refuses and none at all. **No test writes the Mac's
    real clipboard.**
- **Seam 4, the app's smoke test** (`tests/e2e/app.spec.ts`): one more check in the first test, that the hidden
  window's page is a secure context and has a clipboard to write to. It writes nothing.
- **Tests that change because the behaviour does,** and only there: `what-next.spec.ts` (the own row's number
  and chip, its Run on, an empty prompt that could not start, the picks by "1" with no recipes),
  `projects.spec.ts` (New session), `terminal.spec.ts` and `letters.spec.ts` (the `/bg` line). Nothing else is
  loosened.
- Commands: near a change `npx vitest run <file>` and `npx playwright test tests/e2e/<file>` (the full path: the
  word `plain-start` matches this worktree's own path); before the PR, `npm test`.

### Live checks (run by an agent in the review stage, never handed to the user)

Real Claude sessions against the branch's own server on port 4791. My town, my background server, my real
`~/.funtown` and my clipboard are never touched. Nothing opens or comes to the front of my screen: terminals are
hidden ptys, the browser is headless and the app is never started.

**Setup (once):**

1. `uptime` and `claude --version`, recorded. In the branch's checkout `npm ci` if needed, `npm run build`. `env
   | grep -c '^FUNTOWN_'` prints 0, or unset them first.
2. `T=$(mktemp -d)`; `P` is the trusted livecheck folder that `.scratch/third-stretch/START-HERE.md` item 4
   names, as `pwd -P` gives it. `["$P"]` goes to `$T/projects.json`.
3. `$T/bin/claude-logged`: a small executable script that appends its arguments as one JSON line to
   `$T/calls.jsonl`; when the first is `--bg`, sleeps the seconds in `$T/slow` if that file is there, and exits
   1 with "refused by the check" if `$T/refuse` is; then `exec`s the real `claude` by its absolute path.
4. Start the test server in the background with the command in `docs/specs/terminal-only.md`, Live checks, setup
   step 4 (every path in `$T`), without its `PATH` stand-ins and with `FUNTOWN_CLAUDE=$T/bin/claude-logged`.
   Keep its pid.
5. `$P/.claude/settings.local.json` is `{"model":"haiku","env":{"FUNTOWN_URL":"http://127.0.0.1:4791"}}`, so
   that Standard is cheap here and the leads' hooks reach this server.
6. Headless Chromium at 1280 x 800 with the page's clipboard replaced by a recorder, and a recorder of every
   `/stream` frame to `$T/frames.jsonl`.
7. Note every session id the checks start. Only those are stopped.

**Check 1, N, 0, Enter.** On the town page, an arrow to mark the house, then N, 0, Enter as real keys with no
wait between them.
1. `$T/calls.jsonl` has one `--bg` with `--settings` and no prompt. The State has one new background lead, `cwd`
   = `$P`.
2. With nothing more pressed, the sheet is open on that lead and the focused element is in its terminal.
   Screenshot; the time from Enter to the focus.
3. Type "Write the word ready to hello.txt, then reply with it." and Enter; allow the write on its card if it
   asks. The reply shows in the terminal, `hello.txt` is in `$P` itself, and `git -C $P worktree list` has one
   line.
4. Cmd+Esc, Esc: the panel is closed, the lead still listed.
5. The same start again, with the task and Enter typed at once, with no wait for the terminal: the lead gets the task whole, as
   one message.

**Check 2, the choices.** On the work view, "Next step...", 0:
1. Empty, Run on Haiku, Agents on Haiku, Start: the call has `--model haiku`, the two agent variables inside
   `--settings`, and no prompt. `/status` typed in its terminal names Haiku.
2. "in the house" with the prompt "Reply with one word.": the call ends in exactly that prompt; the panel opens
   with the terminal, the reply in it.
3. The same prompt with no place chosen: no `bgIsolation` in the call; the panel opens, its terminal hidden, the
   focus not in it.
4. "own worktree", empty: Start can't be pressed and the words say why.

**Check 3, moved on.** With `5` in `$T/slow`:
1. Start a plain lead, Esc, open check 1's lead with its terminal, and type one letter every 200 ms until 3 s
   after the new lead is listed. Every letter is in check 1's terminal and none in the new one; the note says
   ready; Open opens it, focused.
2. Start one, Esc, N on the house again, type a prompt. At the 201 and at the listing the pane and its text
   stay.
3. Two plain starts, 1 s apart, with nothing typed after them: two leads, the first listed open, the other by its note. If one
   frame lists both, or the first is listed while the second's What next pane is open, the last one is open. Say which happened.
4. `touch $T/refuse`, start one: the reason in the row, the focus on Start. Start again and Esc at once: the
   note has the reason. Remove both files.

**Check 4, the attach line.** Read the command from check 1's panel, as text, and press Copy: the recorder has
the same text with no line end. It says `claude`. Then write `claude-mine` to the test server's attach-name file and
reload: the line and the copy say `claude-mine attach <id>`. In the pty below `claude-mine` is a function that runs the
real `claude`, and `claude` one that refuses.
1. In a hidden pty of 120 columns run `bash --noprofile --norc -i` with the real `claude` on its `PATH` and
   `TERM_PROGRAM=ghostty`, and send the copied text: it stands at the prompt and doesn't run. Send Enter: the
   same conversation shows.
2. A prompt typed there shows in Funtown's terminal, and the reverse.
3. Ask it there to call AskUserQuestion with two options: the dialog shows in the pty and a card shows in
   Funtown. Answer in the pty: the card closes, and the log has one line. Record its `by`.
4. `/exit` in the pty: record what it shows; it should be Claude's list of sessions, not the shell. Attach again
   if needed, then Ctrl+Z: the shell's prompt is back and the lead is still listed. If either differs, the
   line's words change with it.

**Check 5, the same on a run and the Queen's panel.** The run of check 2: its attach line opens it in the pty,
and Ctrl+Z leaves. The Queen isn't started for this; her line is read in a browser test.

**Check 6, the width rule.** Already run once before the attach line was built, from the panel as it was then.
1. A hidden pty of 200 columns attached to a lead that rests, with no panel open anywhere. Its width `W` is the
   longest run of `─` Claude draws after a fresh screen; note it (about 200).
2. Open the lead's panel and leave its terminal hidden. Read `cols` from the page's `/term` address (`F`, under
   200). After 2 s measure `W` again in what the pty drew since.
3. Show the terminal, measure. Hide it and close the panel, wait 2 s, measure. If it is still narrow, resize the
   pty to 199 and back, and measure.
4. Repeat steps 1 and 2 with a second pty in place of the panel, 90 columns, so that the cause isn't Funtown's
   page.

5. The other order: the panel opens first, then the 200-column pty attaches, and the pty is resized while the panel is
   open.

Expected, as seen on 2026-12-14: the size is that of the terminal that attached or was resized last. Anything else, on
a newer Claude Code, is written down as seen, and section 5's sentence is made to say that. In the review stage steps 2
and 5 are run once more, with the sentence on the panel. The table of numbers goes to the review notes.

**Teardown:** stop and remove each noted session (`claude stop`, `claude rm`); stop the server, the browser and
the ptys by pid; remove `$P/.claude`, the run's worktree and branch and `hello.txt`, so that only `.git` is left
in `$P`; copy `calls.jsonl`, the log lines, the numbers and the screenshots to the review notes, then remove
`$T`.

**What this does not prove:**

- **Ghostty, Terminal, iTerm or any other real terminal app.** A pty with Ghostty's name runs the same `claude
  attach`, so the width and the keys should be the same; how the app itself draws a narrow session, and whether
  it takes Ctrl+Z for itself, is unproven.
- **The real clipboard, in a browser and in the app's window.** The smoke test shows that the app's page has one
  to write to. If it refuses, the fallback is what a user sees.
- **The app with its window in front:** that the terminal has the keyboard there too. It is the same page and
  the same focus call as in the headless browser.
- **My own shell:** the line with my own name in it. Check 4 uses a stand-in function of that name in the hidden shell.

## Out of Scope

- Continue here, an ended terminal session and what replaces the `/bg` hint: spec 7, if the count earns it.
- A key on the town that starts a lead without the pane (Shift+N), and a terminal command that starts one.
  Parked in planning.
- Funtown's terminal as a place for the whole day: pop-out window, full width. Parked.
- A whole attach command in a user's own words (only its name can change), and opening a terminal app from Funtown.
- The models on New session, and a started line for a start without a recipe: the terminal itself names the
  model.
- Keeping a start across a reload or the flip to the other page; calling a start back.
- Any change to early attach, or to the width Funtown asks for.

## Further Notes

- **After the merge** `npm run install-server`. The app needs no rebuild: it loads the page from the server, and
  the urgency list it carries doesn't change.
- **Then the count that gates spec 7:** over the five working days after this ships, new sessions started in
  Funtown against new terminal sessions. That is a script under `.scratch/`, not part of this branch. The same
  days can serve the 90% count.
- A plain lead that is never typed in stays listed, resting by its door, until Close session.
- The work view's file is near its 1,000 lines, so the starts and the attach line are modules of their own.
- Planning: `.scratch/third-stretch/` (spec-list.md spec 6; decisions/08, picks 1 to 6 and option C;
  decisions/04 and its research; the review's M6 and L6).
- Suggested order, 4 tickets: (1) `/sessions` takes the models; (2) a start on both pages: the shared starts,
  the note, what opens and with which focus, New session; (3) the own row: Where, the models, 0, the line's
  words, the key sheet; (4) the attach line and the `/bg` hint, beginning with live check 6. 1, 2 and 4 need
  nothing and can be built side by side (2 and 4 both touch the panel, in different places); 3 needs 1 and 2.
  Each changes its own contract lines and adds its own CHANGELOG line; 1's goes with 3's.
