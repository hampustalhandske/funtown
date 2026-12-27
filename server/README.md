# server

The background server. It runs `claude` and `gh` as child processes, merges their answers with the hooks' events into
one town (houses, leads, subagents, cards, PRs, usage), and serves that town and the page (built into `web/dist/` by
`npm run build`) on 127.0.0.1:4777. The page, the Mac app and the hooks all talk to this one process.

## Where it starts

- `main.ts`: the run file. It reads the `FUNTOWN_*` paths, calls `startServer`, writes the run file and handles signals.
- `app.ts`: the request handler and `startServer`. Every route lives here, except the ones that start and stop sessions
  (`start-routes.ts`; `POST /sessions` takes the same optional `model` and `agentsModel` as `POST /runs`, 400 for any other value; `POST /sessions/continue` runs `claude --resume <id> --bg` with a lead's settings in an ended terminal session's folder, and stops and refuses with 409 a copy, which Claude starts under a new id while the session is open elsewhere). It hands the work to the other modules: `town.ts` (the 2 s poll plus hook events, the town's
  state), `agents.ts` (runs `claude`), `workflow.ts` and `merged.ts` (phase file, `gh pr list`), `holds.ts` (cards),
  `terminal.ts` (`claude attach` and shells), `terminal-apps.ts` (the known terminal apps), `steward.ts` (the Queen), `journal.ts`, `starts.ts` (the starts log), `known-step.ts` (whether a house's next step is known, on its way and started), `errors.ts`.
- `types.ts`: the State the page reads. `CLAUDE.md` (Contracts) is the source of truth for fields and routes.

## How it talks to the rest

- The page and the app: HTTP, and `GET /stream` for the SSE `state` frames. Page POSTs carry the token in the page's
  `<meta name="funtown-token">` and a matching Origin.
- The hooks (`hooks/`): `POST /events` for every hook event and the status line's usage, and `POST /hold` for the ones
  that wait on an answer. Both refuse any Origin.
- `claude` (`--bg`, `agents --json`, `attach`, `stop`) and `gh` (`pr list` only): child processes, never through a
  shell, with the `CLAUDE*` variables dropped. `FUNTOWN_CLAUDE` and `FUNTOWN_GH` name other binaries.
- Files in `~/.funtown/`: projects, journal, starts log, answers, error log, run file. Tests point each one at a temp folder.
- The page's own meta tags: `app.ts` puts the token and the attach name in each HTML page it serves; `attach-name.ts` reads the name fresh from `~/.funtown/attach-name.txt` (`FUNTOWN_ATTACH_NAME`), one safe word, else `claude` and a `server attach-name` log line.

## The phase file's plan and next step

`parsePhase` in `workflow.ts` takes a phase file's text and time and gives `phase`, `plan` and `next`, each only when the
file holds a usable one, and `dropped`, the names of the parts that broke a rule ("plan", "spec 3's slug", "blank spec").
It throws when the text isn't a JSON object. A spec with a bad slug or an unknown state keeps its name; a plan with a
nameless spec goes whole. A blank whose value isn't a short value (one word of letters, digits, `.`, `_` and `-`, at most 64)
is left out and named in `next.refused`. Every text it keeps is one line of at most 200 characters (`one-line.ts`), except
the recipe label, which is only trimmed; one that cleans to nothing is left out, but a step stays, empty. `plan.ts` holds the types and what is worked out from a plan
(`currentSpec`, `planDone`); it is pure, so the page can import it. `recommended.ts`, pure too, holds the rules the server and
the page share about the recommended step: blanks and fill, the recipe match, the same step, whether the plan moved,
when a step was started and how old a phase file is. `tests/phase-files/` holds files the workflow plugin
wrote, which must be read with nothing dropped.

`app.ts` reads the files at each poll (`readPhaseFile`), each from one open (`readSmallFile` in `files.ts`): only a
regular file, not a link, of at most 64 KB is read. A house's `plan` and `next` come from its own folder's file, and
`app.ts` puts them beside `phase`, which may come from a worktree's file. A file with no usable `phase` is no phase
file for the house's phase or a lead's. Dropped parts get one `server phase` line per file and change of its text, at
most 5 named, those of `plan` and `next` for a house folder's own file only. Funtown never writes the file.

## The starts log

Beside the journal, `starts.ts` keeps `starts.jsonl` (`FUNTOWN_STARTS`): one line for every 201 of `POST /runs` and
`POST /sessions`, with the row the page says the start came from and, read from the house's phase file and the recipes
file before `claude` runs, whether the next step was on offer. It is a file of its own, kept 90 days, so the journal's
week doesn't cut it short and an older server's journal prune can't delete its lines. `CLAUDE.md` (Contracts, Starts)
has the lines' shape.

The server reads the recommended row's starts back when it opens the log, so a started step stays started over a restart.
`known-step.ts` works out each house's `recommended` from them, the phase file and the recipes
file (looked at each poll, read when it changed; one that can't be read leaves the recipes last read well at a start).
The poll that first sees the plan moved for a start adds its `over` line, which keeps it over when the plan goes back. A
start stopped at its time limit, or that `claude` still hangs on 5 s later, has no session to name, so it counts in memory
alone, until a restart.

## The error log

`errors.ts` writes it, for the server and the hooks alike: one line per error, made by `oneLine`, so control and format
characters are spaces and the message is at most 500 characters.

## The Queen's word

`steward.ts` pastes the brief `card-request.ts` makes into the steward's session and reads her reply at her Stop. A reply
holding the labels `Pick:`, `Why:` and `Check first:` makes the word `ready` with her letter's id and, on a question or
plan card, `picks`: `picksOf` in `brief-parts.ts` (the page imports it too) reads the text after the last line starting with
`Pick:` up to `Why:` (a card of several questions: each question's `Q<n>:` line) and gives, per question, the indexes of the options whose
labels it names, or null. Matching is exact (marks around the label, a full stop and case aside), else the one label
the text holds whole; two or none give null, never a guess. A permission card's word has no `picks`.

A word that fails carries its `reason` in plain words (`WORD_FAILS` and `incompleteReason` in `card-request.ts`: no
answer in 5 minutes, her session left the list, her turn ended in an error, her turn ended with no reply to read, or a
reply that left out some of its three parts), which the page shows as it is; the technical cause goes to the error log as `server steward`. A reply that
left out a part keeps its `letter` on the failed word so the page can show it as she wrote it.

## A worker's task

`town.ts` gives a subagent its `task` from the Agent call that started it: the call's PostToolUse carries
`tool_input.description` and `model` and `tool_response.agentId`, which equals the subagent's SubagentStart
`agent_id`. That join is the only one: a live test (Claude Code 2.1.355) saw two calls' SubagentStarts in the other
order in 4 of 6 rounds, so their order says nothing, while every PostToolUse came within 6 ms of them. A PostToolUse
that comes first is kept for its `agentId` until the subagent is heard, at most `unlistedMs`, and dropped with its
session. It joins before the stale check, so two calls' PostToolUses in either order both join. The description is made
one line (each run of spaces, control or format characters one space) and cut at 80 characters, the prompt never kept,
and `model` is set only when the call names one as one short word. The brief `card-request.ts`
makes for the Queen adds "Sent to: <description>" after Who on a worker's card.

## Usage readings

`usage.ts` keeps the two windows behind `stats.usage`. A `StatusLine` post on `/events` with a non-empty string
`session_id` is a reading from any session, listed or not, and never reaches the town, the holds or the steward. Each
window is taken alone by its numbers, once valid (a `used_percentage` of 0 to 100, a `resets_at` ahead of now by no more
than the window's length and an hour): when none is held, or the held one resets earlier, or at the same time with no
more `left`; taking it sets `at` to now. A stale repeat loses by its numbers, so the module keeps no per-session memory,
its `requests` and `funtown.at` decide nothing, and the first post after a restart counts. A lead's `--bg` status line
(`leadSettings` in `agents.ts`) carries `refreshInterval: 30`, so Claude Code also runs it every 30 s and a lead that
only waits on its agents still posts its new numbers; the script posts only when a number changed.

## Holds

`holds.ts` keeps the cards; `tool-calls.ts` the open tool calls they pair with. Every ask of a listed session (a question, a plan or a permission) arrives as a
`POST /hold` from the hold hook at PermissionRequest, while the session's own dialog shows, and becomes a card beside
it: one ask in two places, and the first answer to reach Claude wins. A card answered in Funtown replies 200 with the
hook's output, which closes the dialog. A dialog answered first leaves the hook waiting and untold, so the card closes
on the session's PostToolUse of the same call (paired by the `tool_use_id` of its PreToolUse, which carries the same
agent, tool and input) or on its next moved-on event: Stop, SubagentStop, UserPromptSubmit, SessionStart, or another
call's PreToolUse over 2 s after the card. Nothing Funtown holds blocks a session. A plan card carries `restores`, the
session's last mode other than plan, so Approve returns to it (never to `bypassPermissions`).

A hold survives a lost connection and a restart. The server closes without a reply, the hook re-posts the same ask
every 2 s, and the card comes back with its first time (and, while the server stayed up, its id). Known limits: an
event lost while the server was down can leave a card up until the session's next moved-on event, and a hook process
started by an older hold script doesn't re-post, so install with no card up.

`town.ts` keeps each session's newest letter by its id after the session leaves the list, until it is over 7 days old (checked at each list; a session never listed loses it with its other hook data after `unlistedMs`), so a lead that comes back under the same id has its `letter` again with no restart; `GET /letters?lead=` answers for a listed session and for an ended one.

When a good list no longer holds a terminal session in an added project, `ended.ts` keeps it for 12 hours as the house's `ended`, unless it was terminal-only, its pid is still listed under another id (a `/clear`), or a background session first listed in that list or the one before has its name and cwd (a `/bg` move); it goes when the session is listed again or its project is removed, and a failed list changes nothing.

An open ask, with a card or not, gives its character one need and one `since` in every State, and `town.ts` keeps it: the
first of the ask's two PermissionRequest posts (`/events` and `/hold`, in either order, each with its own time a few ms
apart) opens it, and `since` stays that post's time. While it is open, the Notification `permission_prompt` that Claude
Code sends about 6 s into any dialog, the list's `waiting`, a late PreToolUse of the same call and another call's
PostToolUse change nothing a State shows; they set the need only when no ask is open. It ends by the same rule as a card
(`endsAsk` in `tool-calls.ts`), in the frame its card is answered, or when the list says `idle` or, for the lead's own ask,
`busy`, which it never says while a lead's dialog shows. A hook that ended and an ask left to its terminal end nothing: the
dialog may still be open. The same call asked again after its end, or over 2 s later, is a new ask with a new `since`. The
asks are laid over the characters when the State is built (`withAsks`), so a lead's own stage goes on underneath: a
subagent's ask, carded or not, shows on the subagent alone, and on its lead only while no hook has named the subagent.

The list can see a dialog some ms before its hook's post. So when it says `waiting` and no ask is known, the lead shows it
(`input needed`, or the list's own words) only at the next poll that still says so, with `since` the first one's time.

A terminal-only session's asks stay in its terminal: its `/hold` gets 204 at once, for every kind and for its subagents,
and never shows as a card. The order is the listing, the mark, the cards: a poll lists the sessions, then settles the
holds that waited for it (a terminal-only session's gets its 204, any other becomes a card), then sends the State. Turning
the mark on (`setTerminalOnly` in `app.ts`, the one way to do it whoever marks) sets the mark first and then closes the
session's open cards with 204 in one frame (`leaveToTerminal`), so no State has the ask loud with no card. Their dialogs
stay. Turning it off cards the next ask. `tool-calls.ts` remembers each let-go ask until its session leaves the list, so
a PreToolUse that comes after it, or a re-post of its hold, adds no second line and no card, also once the mark is off.
A call is forgotten with its hold, so an ask left by Esc, whose call gets no PostToolUse, never takes the card of the same
ask made again; the waiting line keeps the call's id for a re-post.
It remembers a card closed with no PreToolUse seen in the same way, for a PreToolUse that comes late; a re-post of that one
is a card.

The State's `closed` lists the shown cards that closed in the last 60 s, oldest first, so a pane that showed a card can say
what became of it: `card` (its id), `by`, `at` (the closing event's own time, or with no event when the server closed it;
the next ask's hook can start before the server handles the event, and the page tells by `at` which came later) and, for
a question closed by its own PostToolUse, `answers` (the string answers whose key is one of the card's question texts). It is written where the card leaves: `/answer` (`funtown`), the
session's PostToolUse or a moved-on event (`terminal` or `elsewhere`), the session leaving the list (`elsewhere`), its session being marked (`terminal-only`, no `answers`) and a
hook whose request ended (`dropped`). The entry and the card's leaving share one State frame; an entry ends after 60 s
with a frame of its own, or at once when a hold takes the card's id over (a re-post). A hook that ended is `dropped`
here at once and stays so, because Esc is not yet known to be Esc: the answers log waits up to 60 s for the session's
prompt and may then say `terminal` (`esc then prompt`), but the card did close without an answer. `closed` is in
memory only: a restart empties it, the server's own close adds none, an ask that never became a card has none, and
nothing in `answers.jsonl` changes.

`answers.jsonl` gets one line per ask of a listed session: `at` (when it closed), `asked` (when it was carded),
`session` (`terminal` or `background`), `by` and `reason`. `by` is `funtown`, `terminal` (also `esc then prompt`: the
hook ended unanswered and the session's next prompt came within 60 s after it ended), `elsewhere`, `dropped` (`time limit` after 24 h)
or `unshown`, an ask whose PermissionRequest never came before its PostToolUse or a moved-on event, so a gap stays
visible. An ask left to the terminal of a terminal-only session is `unshown` with the `reason` `terminal-only`, the card's
severity and whether the Queen's word was asked, `at` when it was let go; so is one whose session was terminal-only at any
time since its PreToolUse and whose PermissionRequest never came. The open calls of a session not listed yet are kept for `unlistedMs`, so its first ask pairs once it is.

## The count

`npm run count-answers` (`count-answers.ts`) reads the answers log (`FUNTOWN_ANSWERS`, default `~/.funtown/answers.jsonl`)
and prints how GOAL.md's 90% test stands; it writes nothing, sends nothing and needs no server. Funtown's answers (`funtown`,
and `terminal` on a background session or a line with no `session`) over Funtown's plus the misses (`terminal` on a terminal
session, `elsewhere`, `unshown` with a reason other than `terminal-only`), cut to one decimal and never rounded up, over the
five latest local days with an ask, or with `--from <yyyy-mm-dd>` the first five from that day on. `dropped` and `unshown`
with `terminal-only` are left out and printed beside, and so are lines it can't read or whose `by` it doesn't know. Its tests
(`tests/count-answers.test.ts`) call `count`, `report` and `run` directly.

## Terminal-only marks

`marks.ts` keeps which terminal sessions the user marked terminal-only, and which they turned off, in
`~/.funtown/terminal-only-marks.json` (`FUNTOWN_TERMINAL_ONLY_MARKS`). `app.ts` reads it once at start, hands the
poll's list of sessions to `marks.listed` (a session with an entry that left the list gets its time moved to then, and a listed one whose time is over a day
old to now), and sets a mark through `POST /sessions/terminal-only { session, on }` (page token and Origin; 404 unless the session is a
listed terminal session, 500 with the reason when the file can't be written). The State carries `terminalOnly: true` on a
marked terminal lead. Each write replaces the whole file and drops entries over 30 days old whose session isn't listed.

`createVariable` (also in `marks.ts`) is the rule for `FUNTOWN_TERMINAL_ONLY=1`. `app.ts` calls `variable.see` on every
`/events` and `/hold` body, before the town, the holds and the tool calls see it, so the mark counts for that event; it
marks a listed terminal session on a SessionStart of source `startup` or `resume` (over an off too) or when the session has
neither a mark nor an off. A field from a session not listed yet is kept until `unlistedMs` after the last one, with whether a start came with it,
and `variable.listed` decides it at the poll, after `marks.listed` and before `holds.refresh`; a background session's is
forgotten.

## Jump

`POST /jump { lead }` brings a terminal lead's app to the front. One table, `terminal-apps.ts`, gives each known app
(Apple Terminal, iTerm, VS Code, Warp, Ghostty) its display name, the name `open -a` takes ("Visual Studio Code" for VS
Code) and whether Jump can find a tab; the State's `terminal: { app, tab }` and `/jump` both read it. `tab` is judged
from the hook's tty, Jump goes by the process's, so Jump may only bring the app forward where `tab` is true. An app not in the table gets 409; any other known app gets `open -a <name>`.

For Apple Terminal the tab comes from the session's process, not from the hook's tty (which has been seen naming
another tab). `agents --json` gives each listed session's `pid`; the server keeps it, off the State, until a list gives
none. At the click, `ps -o tty= -p <pid>` runs (no shell, the pid only as a positive integer, 1 s at most) and a tty of
the form `ttysN` goes to the tab script as an argument, never into its text. With no pid, no `ttysN` or a failed `ps`
(logged as `server jump`) it only runs `open -a Terminal`. `startServer`'s `ttyOf` replaces the `ps` call in tests.

## Merged PRs

`merged.ts` asks `gh` for each house's merged PRs every 10 minutes: the counts behind `stats.prs` and the house's
`merged`, and the newest one as `lastMerged`. When a good read of a house's open PRs lacks a number the read before had,
it asks again at once, or as soon as a running call ends, so a merge shows within a minute or two. A failed re-ask is
tried again at the next good open read. An answer without the PR is asked once more, then left to the 10 minutes, so a
PR closed without a merge costs two calls.

## In a fork

Run `gh repo set-default` in a fork. A repo with an `upstream` remote and no default repository reads the PR list of
the wrong repo, so the house's parcels, merged count and newest merged PR come out wrong.

## Tests

`npm test` runs the whole suite (lint, build, Vitest, Playwright). Near a change, run the files that cover it:

    npx vitest run tests/endpoints.test.ts
    npx vitest run tests/prs.test.ts tests/merged.test.ts

The tests use the fake `claude` and `gh` in `tests/` (`fake-claude.ts`), never the real ones, and never the home folder.
