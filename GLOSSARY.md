# Funtown

Funtown shows every Claude Code session across your projects as a town you tend, with the real
terminal one key away. These are the words its specs and code use.

## Language

**The app**:
Funtown's own window on the Mac, showing the town and the work view. Say "Mac app" where the Mac
must be said.
_Avoid_: shell, wrapper, desktop app

**Background server**:
The Funtown server as the Launch Agent runs it, from the main checkout, at login and after a crash.
_Avoid_: daemon, service

**Waiting page**:
What the app's window shows while the server doesn't answer: the address it waits for and
`npm run install-server`. The app's own file, not the server's; the window tries again every 2
seconds and opens the town when the server answers.
_Avoid_: error page, splash

**Menu bar icon**:
The castle in the Mac's menu bar while the app runs, with its mark for the loud thing: the ask flag, a
stop sign or a flame; greyed under two wavy lines in fog. A left click shows the window, a right
click opens its menu.
_Avoid_: tray, status item (Electron's and Apple's words, for the code)

**Summon key**:
The global key (Ctrl+Option+F) that shows the app's window from any app, or hides it when it is in
front.
_Avoid_: hotkey, shortcut (the page's keys are shortcuts)

**Alert**:
A macOS notification the app posts for an entry in tiers 1 to 3 of the urgency list. A click on it
opens that entry.
_Avoid_: notification (the code's word), pop-up, toast (a toast is the page's own corner card)

**Open**:
A deliberate act that brings the app's window to the front: the summon key, the menu bar icon, its
Open Funtown item or the Dock (a loud line in its menu or an alert's click is an open too). The app
writes one line per open to the opens log.
_Avoid_: visit, session (a session is Claude's), launch

**Wanted open**:
An open that no alert, menu entry or newly loud thing called for.
_Avoid_: organic open, voluntary open

**Working day (of a test)**:
A local calendar day with at least one ask in the answer log (the five-day test sets its own bar
of five).
_Avoid_: workday, active day

**Open time**:
The time from the click or key that shows a session's terminal to its text being visible in it.
_Avoid_: load time, attach time

**Early attach**:
A session's `claude attach` started once its panel has been open 300 ms, before the terminal is shown.
_Avoid_: warm client, pre-attach, keep-alive

**Detach**:
Claude's attach client ends while the session keeps running.
_Avoid_: close, exit (Close session stops the session)

**Terminal sheet**:
The large sheet over the town or the list that holds a session's panel column and its terminal
while the terminal is shown.
_Avoid_: modal, overlay, fullscreen

**Typing place**:
A text box or the terminal, where every key is typing and Funtown takes none. Cmd+Esc leaves the
terminal.

**Dialog**:
A session's own ask on screen in a terminal, the user's own terminal or an attach (Funtown's own
terminal for a lead included).
_Avoid_: prompt (the user's message to Claude)

**Card**:
One open ask (a question, a plan or a permission) at the Desk, shown beside its session's dialog;
the first answer, on the card or in the dialog, closes both.

**First answer wins**:
Claude takes the first answer to reach it, from the card or the dialog, and ignores the other.

**Hold**:
The hook request a card rides on; it waits for the card's answer and never keeps the dialog from
showing. It comes back after a server restart.
_Avoid_: block

**Unshown**:
An ask of a listed session that never became a card, because no PermissionRequest came for it, or that
was left to its terminal because the session is terminal-only.

**Terminal-only**:
A terminal session the user keeps to its own terminal: its asks are never cards and never loud, though its
character still lives in the town and is loud when stuck. Set by the Terminal-only button or by
`FUNTOWN_TERMINAL_ONLY=1` when the session starts.
_Avoid_: hidden, muted, ignored

**The 90% count**:
GOAL.md's test as `npm run count-answers` reads it: the answers given in Funtown, its own terminal for a
lead included, over every ask of five working days, leaving out asks closed without an answer and
terminal-only sessions' asks, which it prints beside the share.
_Avoid_: score, rate

**Answered in the terminal**:
An answer typed in a dialog, the session's own terminal for a terminal session or Funtown's own for a
lead, or an Esc followed by the user's own message within a minute; the answers log's `by: terminal`.

**Terminal line**:
The line under "who" on a terminal session's card that names the terminal app and the folder its
dialog waits in, with the Jump when Funtown knows the app.
_Avoid_: banner, strip

**Jump**:
Funtown bringing a terminal session's terminal to the front: its own tab in Apple Terminal, the app
alone elsewhere ("Go to its tab", "Open iTerm", "Go to terminal").
_Avoid_: focus, switch (a switch is the user leaving Funtown for a terminal)

**Decision brief**:
What every card carries: who asks and where, the ask in one line, the goal it serves, the options
and where each leads, the agent's pick, how serious it is, and the Queen's word when asked.
_Avoid_: card (the thing on screen that shows it)

**Ask text**:
The short text printed at SessionStart that tells agents how to write their part of the brief.
_Avoid_: letter (the letter is a separate text, off on this Mac)

**Soft fork**:
A choice between two reasonable ways that a session made alone and named in its letter, with no
card. The ask text asks first when the choice is hard to undo, changes the goal or spec, or is
medium or high.

**Prose ask**:
A decision a session waits on but writes in its letter instead of asking with a tool; never carded
and never in the answers log.
_Avoid_: question (a question is asked with the tool and carded)

**Severity**:
How much a decision can cost if it goes wrong: low, medium, high, or not stated.
_Avoid_: door, priority, urgency (urgency orders the list)

**The agent's pick**:
The option the agent recommends: the first option whose label ends " (Recommended)".

**Bare permission**:
A permission no agent wrote a brief for; its card shows facts only.

**Heavy card**:
A card whose severity is high or not stated.
_Avoid_: urgent

**Stakes box**:
What a heavy card opens above its options: the reason, the exact command for a permission, the
agent's own words and the last step.

**Act row**:
A card's foot: the picks on a card with several questions, the Send button (or Allow and Deny on a
permission) and the key line; it sticks to the bottom of the pane.
_Avoid_: footer

**Send button**:
The one button at the foot of a question or plan card that sends the answer, labelled by what it
sends ("Send 4 answers", "Approve plan"), green on a light card and red on a heavy one; never greyed.

**Key line**:
The line under the Send button where a key the card takes, or a click on Send that can't send, says
why; it goes after 4 s. A pane with two cards has one above its cards, which says "Two cards here: click
the one to answer." when a card key is pressed.

**Current question**:
On a card with several questions, the one 1 to 4 choose in; marked by a green rule, it moves to the
next unanswered question after a single-select choice (wrapping to an earlier one), with none
unanswered to the one after, staying on the last, and stays on a multi-select.
_Avoid_: selected question, focused question

**Armed**:
A card Enter would answer right now.
_Avoid_: ready, active

**Undo window**:
The 1.5 s after Enter or Q before the send goes out; Esc stops it.

**The marked house**:
The house the arrow keys have reached; Enter goes in.
_Avoid_: selected, focused, cursor

**The Queen**:
The steward as the town shows her: the one session that reviews PRs and gives her word on cards
when asked. Say steward in the code and contracts.

**The Queen's word**:
Her second opinion on one card, asked for by the user: Pick, Why and Check first. Advice; it never
answers the card.
_Avoid_: suggestion, recommendation (the agent's pick is the recommendation)

**Queen's pick**:
The option her word names, marked on its tile with a purple ribbon at the top left, opposite the
agent's green one; one per question, both on a tile when they agree. It never chooses the tile:
Enter still sends the agent's pick.
_Avoid_: Queen's choice, her recommendation

**Ask the Queen**:
The user's act that sends one card to her for her word.

**Project**:
A folder the user added to Funtown.
_Avoid_: repo (two checkouts of one repo are two projects)

**House**:
One project in the town, holding every session in its folder or a folder inside it.
_Avoid_: building (the look's word for the model, not the idea)

**Run**:
A background session started from Funtown with a prompt; it works in its own worktree. A recipe with
`where: "house"` starts a lead, not a run.

**Plain lead**:
A lead started from Funtown in a house's own folder with no prompt or with the user's own, on the model
the user picked. Its panel opens with its terminal shown, ready to type in.
_Avoid_: empty session, blank lead

**Ended terminal session**:
A terminal session in an added project, not terminal-only, that left the session list less than 12
hours ago. It stands by its house's door, resting and greyed, never loud and never in the urgency
list, until Continue here, a resume by hand or the 12 hours.
_Avoid_: dead session, closed lead, ghost

**Continue here**:
Making an ended terminal session a lead: `claude --resume <its id> --bg` with a lead's settings and
the user's next message, in its own folder, under the same id, so its letters and answers stay with
it.
_Avoid_: move to background, /bg, import

**Recipe**:
A named next step for a house: a label, a prompt with blanks, where it starts (the house's folder or
a run's own worktree), the phases it fits and the agents it says it sends. Kept in
`~/.funtown/recipes.json`, which the user or the workflow writes; Funtown ships none.
_Avoid_: template, preset, lineup

**Blank**:
A `{name}` in a recipe's prompt that you fill before starting, one field per name. `{house}` is
filled with the house's folder and has no field.
_Avoid_: variable, placeholder

**What next (pane)**:
The pane that lists a house's recipes, the ones that fit its phase first and "Your own prompt" last,
and starts one.
_Avoid_: launcher, run form

**Run on, Agents on**:
The two model choices in the What next pane: the session's own model (`--model`), and every agent it
sends (`CLAUDE_CODE_SUBAGENT_MODEL` with `_FORCE`). Opus, Sonnet or Haiku; Standard adds no flag, so
the workflow's own models stand.
_Avoid_: lineup

**The lineup**:
The agents a recipe says it sends, and the model choices it starts with. No order: a run's agents
start at once.
_Avoid_: team, pipeline

**Worktree**:
A second checkout of the same repo on its own branch; a run's sits inside its project folder, so
the run stays in the project's house.

**Ghost agent**:
An agent with an empty agent type: one of Claude Code's own helpers, which Funtown ignores.
_Avoid_: internal agent (Claude Code's word, which may cover more)

**Dropped event**:
A hook event the server never got, because the hook's 800 ms ran out (`post /events: TimeoutError`
or `deadline exceeded` in `errors.log`).
_Avoid_: lost event

**Phase file**:
The one small file a project keeps (`.claude/phase.json`) to tell Funtown what Claude Code and
GitHub can't.
_Avoid_: status file, manifest

**Phase**:
Where a project stands in its own workflow, in that workflow's own word.
_Avoid_: stage (in the code a Stage is a character's state)

**Steps**:
A workflow's phases in order, as the phase file lists them.

**Next step**:
The recipe and the short values for its blanks that a project names for what comes after its current
work.
_Avoid_: suggestion, recommendation (the agent's pick), todo

**Recommended step**:
The project's next step once its label matches a recipe in the user's recipes file: What next shows it
first, its blanks filled.
_Avoid_: suggestion, the agent's pick (that is a card's)

**Started step**:
A recommended step the user has started from What next since the plan last moved, or whose session is
still at work.
_Avoid_: taken, done

**Signpost**:
The small wooden post with an arrow beside a house while its recommended step is ready and nobody of
the house works. A click opens What next there.
_Avoid_: sign (the stop sign over a stuck character), marker

**Starts log**:
The record of the sessions started from the page, one line each: which row the start came from and
what was on offer then, never the prompt. Kept 90 days in `~/.funtown/starts.jsonl`.
_Avoid_: journal (the week's letters), history

**Plan**:
The stretch a project is working through: its specs in order, each with a state. Not the plan card
or plan mode: the page says "the plan's specs" or the plan's name, and the State field is
`House.plan`, never on a lead.
_Avoid_: roadmap, map (the wayfinder's document), steps (the workflow's phases)

**The plan moved**:
A PR merged in the house, a spec of the plan changed state, or the house has another plan.
_Avoid_: progress

**Spec state**:
Where one spec of the plan stands, in the project's word: not written, spec written, building, PR
open, merged, dropped.

**Current spec**:
The plan's first spec not merged or dropped.
_Avoid_: active spec

**Short value**:
What a next step may put in a blank: one word of letters, digits, `.`, `_`, `-`, at most 64.
_Avoid_: argument, parameter

**The trail**:
A project's workflow drawn as a treasure trail on the classroom's whiteboard: a road from a start
flag to an X, with a stop for each step. Seen from the back of the room; its words show only on the
pressed board.
_Avoid_: map, chart

**Stop**:
One step on the trail: a mark on the road, done, now (the current step) or later.
_Avoid_: step (the step is the workflow's; the stop is its mark)

**Ticket stone**:
A stone beside the road for one counted ticket: done, open or blocked. It rides the current leg and
jumps to the next when the phase moves on.
_Avoid_: ticket (the count is Ticket counts)

**The gate**:
The red bar across the road at the first blocked ticket's stone.
_Avoid_: wall, barrier

**PR coin**:
A coin on the trail for an open PR, the newest six at most: on the last leg, or on the ledge when
there is no phase file.
_Avoid_: parcel (the town's box for the same PR)

**The chest**:
The chest at the road's end, heaped with coins for the merged PRs, each counted once by its link.
_Avoid_: trophy

**Cap magnet**:
The lead's captain's cap, a clay magnet: on the current stop, else on the ledge, fallen when the
phase file is old.
_Avoid_: badge, hat (the hats are the folk's)

**Crown magnet**:
The one "your move" sign: on the current stop while a card waits on you (on the start flag when no
stop is current), or on the gate when a ticket is blocked and the file is fresh. Absent when nothing
waits.
_Avoid_: alert, warning

**The press**:
Pressing the whiteboard: the king walks up to it, the picture shrinks into its top, and the words
show below it. A second click, or Esc, steps back.
_Avoid_: zoom, open (the board is always open; the press only reads it)

**The king's place**:
The back of the classroom's aisle, where you stand: the camera looks at the board from just behind
and above it.
_Avoid_: observer seat, back row

**The Yard**:
A house's room as a workshop: its helpers at stations along the walls, moving between them as their
work changes, with the aisle from the king's place to the board kept clear.
_Avoid_: classroom (its earlier look), workshop

**Station**:
Where a worker works inside a house: the bench, the test bench, the bookshelf, inspection or the
planning table, each with three stools. Its agent type picks it (a phase file's `stations` may name
another); the implementer goes to the test bench after a test edit and back to the bench after any
other. A full station's next comers stand in a row past one end of its furniture.
_Avoid_: job, desk

**Lead's desk**:
Where a lead stands in a house's room with nothing else to do: a desk at the front left, one place
for each of the house's leads in order (behind its place stands the desk itself, for the first
two). A resting lead sits on a stool there. Its other places are the planning table in plan mode
and the watch spot.
_Avoid_: Desk (the card panel in the page), station (a worker's place)

**Watch spot**:
Where a lead stands while its turn has ended with helpers still out: the front left of the room,
toward the room from the desks, facing the room and clear of the board.
_Avoid_: lookout, station (a worker's place)

**Fresh phase**:
A lead's own phase file while it counts as that lead's: the nearest `.claude/phase.json` from its
folder up to its repo top, always fresh in a linked worktree and, anywhere else, only when written
after the session started. When it changes to another step the lead walks to the board and draws
the next leg of the trail.
_Avoid_: current phase

**Worker's task**:
What a worker was sent to do: its lead's Agent call's description, as written and cut at 80
characters, with the model the call named. It titles the worker's panel and leads its row and its
card's who line; never its prompt.
_Avoid_: job, assignment, prompt

**Minimum stay**:
The 20 s a worker stays at a station before it moves to another; a change in between waits, and
only the newest counts. Arriving and leaving never wait.
_Avoid_: cooldown, debounce

**Stop sign**:
The one mark of a stuck character, in the town and in the room: a small red octagon with a white bar
on a short post above its head, as the menu bar draws it. Every stuck character shows it, still; in
the town the loud stuck one's rocks gently.
_Avoid_: stars, dizzy stars

**Goal (of a project)**:
One line on where the project is heading.
_Avoid_: intent, mission

**Summary (of a phase)**:
One plain line the phase file gives on where the project stands now; the plain list shows it where
the note would be, and while the house's plan is fresh and not done, the plan's line takes that
place.
_Avoid_: status line (that is Claude Code's bar)

**Ticket counts**:
How many tickets are open, blocked and done, as the phase file says (whole numbers, 0 or more).
Blocked means waiting on a person or a failed try, never on another ticket.
_Avoid_: ticket names (Funtown reads counts only)

**Parked idea**:
A thing the project set aside for later; the phase file names the newest.

**Old phase file**:
A phase file last written over 3 days ago; the page greys its phase and says "old: N days".
_Avoid_: stale

**Spec**:
The written plan for one feature, `docs/specs/<slug>.md`, built on its own feature branch; the
phase file's `spec` line names it.
_Avoid_: PRD, design doc

**Glance state**:
What the town says about a character or a house before you lean in. A character: working, asking,
stuck, resting, done. A house: no fire, handled, burning, or a PR waiting for you.

**Fire**:
A house with a failed PR: any of its PRs has a red check state. One thing, a check failed.
_Avoid_: broken, red house

**Burning**:
A fire while no lead of the house works. It is loud, tier 3 of the urgency list.

**Handled**:
A fire while any lead of the house works, a run in its worktree included. Not in the urgency list.

**Who holds the bucket**:
Any lead of the house that is working: it decides burning from handled.

**Fog**:
A house whose PRs Funtown could not look at lately: its PR list never worked since the server
started, or last worked over 3 minutes ago. Its fire is quiet (first in tier 4, "failed when last
read") and no PR waits for you there. The steward's own house, which has no PR list, is never in
fog. Fog is not a state of the house's work: Funtown could not look.
_Avoid_: neglect, stale, idle

**The loud thing**:
The one entry the town makes noise for: the head of the urgency list when it is in tiers 1 to 3.

**Calm**:
Nothing in tiers 1 to 3 and nothing unknown. Quiet entries (a rate limit, a PR waiting for you,
a resting lead) leave the town calm.

**A PR waiting for you**:
A PR with nothing failed and nothing running (green, or no checks), in a house where no lead
works and which is not in fog. A quiet entry, tier 4, never alerting.

**Check state**:
What a PR's checks say, as gh's buckets read them: red (any check failed, a workflow that never
started included), running (none failed, one still going), green (all settled: passed, neutral,
skipped or cancelled) or none (the PR has no checks, which is never green).
_Avoid_: CI status, build status

**Resting**:
A lead whose turn ended: it stays at its house with its letter, last in the urgency list (the Queen
is not listed while she only rests), never loud.
_Avoid_: idle, done

**Urgency list**:
The one ordered list of what needs you, in strict tiers (asks, stuck, burning, quiet); Space walks
it.
_Avoid_: queue, desk order

**Island**:
The whole town: one walkable landmass in open sea. A new project's house is added to it.

**Harbour village**:
The village round the cove, with its quay, pier and square: the centre of the island and of the
default view.

**Lot**:
The place on the island where a house stands. House i in town order stands on lot i. The first
twelve lots lie on the ring round the square, and the fallback rows come after them.
_Avoid_: plot, slot

**The ring**:
The rule that lays the first lots. Each lot is the open spot nearest the square at least the gap
(8) from every lot before it, and the gap drops by 0.5 when none is left.
_Avoid_: circle (the ring is broken by the castle hill and the cove)

**Castle**:
Your own house on the island, on its hill apart from the village. The older code calls it the hall.

**Castle hill**:
The higher, all-grass hill the castle stands on.

**Grand stair**:
The one broad, straight stone stair from the village square up the castle hill.

**Forecourt**:
The walled, paved place at the top of the grand stair, in front of the castle door, where the
table and the two thrones stand.

**Your throne, the Queen's seat**:
The two seats side by side behind the table: yours on the left, hers on your right. Hers is never
yours.

**The table**:
The stone table in front of the two thrones, where the head of the line lays its slip.
_Avoid_: desk (the Desk is the card panel in the page)

**Animal folk**:
The town's characters. The role sets the animal (lead cat, implementer beaver, explorer hare,
tester hedgehog, reviewer owl) and each wears its role's hat; you and the Queen are clay people
instead.

**Slip**:
An ask (a question, a permission or a plan) as a character carries it: a white card sealed in its
project's colour.
_Avoid_: letter (a letter is a finished turn)

**Parcel**:
An open PR as the town draws it: a box tied in its project's colour. Finished (green or no checks),
it lies on the pile beside the Queen's seat until merged or closed; otherwise at its house's door.

**The walk**:
A character's way from its door, across the square and up the grand stair to the castle, or back.
Drawn only; it never delays a card.

**The line**:
The characters waiting with an ask, oldest first: the head at the table, the next at the stair
head, the rest down the left half of the grand stair.
_Avoid_: queue (the Queen's request queue)

**The ask flag**:
The white-and-red signal flag a character in the line carries. Only the loud thing waves it; the
rest hold theirs still.
_Avoid_: banner (the castle's banners are your colours)

**The house flag**:
The small, still ask flag on a house while one of its characters is in the line.

**Quiet sign**:
A state drawn at or below the eaves, still, in project or neutral colours: a parcel, a resting
lead, a handled fire, the marked house.

**Last seen**:
How a fire under fog shows: the quiet fire, frozen, never loud.

**Stats panel**:
The round coins in the town's top-left corner: numbers and pictures only, with words in a hover
card on hover or keyboard focus. It holds the parcel coin (the PRs merged today and in all) and two
usage coins.
_Avoid_: dashboard, HUD (the HUD is the icon buttons)

**Old number**:
A number on the stats panel read longer ago than its limit (25 minutes for merged PRs, 30 for usage). It stays,
grey, with its age; it is never shown as fresh, and an old today's number read before local midnight
is a dash.
_Avoid_: stale, expired

**Usage window**:
One of Claude Code's two limits on how much you can use: the five-hour window and the week. The
panel shows the share left of each. A window that has reset shows a dash and a badge until a
session's next reply brings a new reading; Funtown never guesses 100% left.
_Avoid_: quota, limit

**Reading**:
A usage window's numbers taken from any listed session's status line run that came with a reply.
A run with the same request count as before is not a reading, so an idle session never makes a
number look fresh.
_Avoid_: poll, sample

**GPU frame time**:
How long the GPU takes to finish one frame of the town, from the frame's draw calls to the last pixel.
The frame-time benchmark reports it as a median and a p95 at pixel ratios of 1 and 2, against the
frame targets in `web/README.md`.
_Avoid_: FPS (frames a second is the pace, which can hold while the GPU is near its limit), render time

**Frame budget**:
The work one frame of the town may ask of the GPU, counted rather than timed: full-window passes
weighted by their samples per pixel, multisampled targets, and draw calls. A browser test in
`npm test` holds every frame of a busy town at a pixel ratio of 2 to it, so it fails the same way on
any machine.
_Avoid_: performance budget, frame target (that is the timed one)
