# Ghost agents

Status: ready-for-agent
Serves: GOAL.md's Glance, "the town never looks calm when it doesn't know", and the Yard's
"Movement only shows what the agents already report, so it never costs a token".

## Problem Statement

Claude Code runs helpers of its own: after most turns a short agent with no agent type (a prompt
suggestion, a `/btw` answer) starts and stops inside my session. Funtown treats each one as one of
my lead's agents. It names it `-1`, `-2` and so on, keeps its last message as a letter and writes
that letter to the journal. About half the subagent letters in my journal come from these helpers.
Worse, one of them finishes a couple of seconds after the lead's own Stop, so its letter replaces
the lead's newest letter: I opened a lead and read "commit this" instead of its real reply, which
stayed hidden until the next turn.

The Yard specs that come next move figures on what the hooks report, and three facts they rest on
have only been read from docs and code, never seen on this Mac: which events these helpers send,
which events carry `permission_mode`, and whether a run in a worktree writes its own phase file.
Nothing on this Mac records event names today: the hook logs only errors, and the journal only
letters and stuck characters.

## Solution

1. **Ghost agents are ignored.** Any hook event from an agent with an empty agent type (a
   **ghost agent**) changes nothing in Funtown: no character, no letter, no journal line, and it
   never becomes the lead's newest letter. The lead's real reply stays its newest letter.
2. **An opt-in recorder of event names.** While I want it, the server writes one line per hook
   event to a file on my Mac: the event's name, the tool's name, the agent type, the permission
   mode, a time and small numbers for the session and the agent. Never what a tool was given, a
   prompt, a path or any text. It is off unless I switch it on, and I switch it on by creating the
   file and off by moving it away. With it on for one real working session I read the facts the
   Yard specs need, and write them down before spec 7's `to-spec`.

## User Stories

**Ghost agents**

1. As a user, I want a lead's newest letter to stay its own last reply when a ghost agent stops
   after it, so that opening a lead shows what it said, not "commit this".
2. As a user, I want no `-1`, `-2` figures beside my leads, so that the town shows only the agents
   my leads sent.
3. As a user, I want no journal line from a ghost agent, so that Morning shows only real work.
4. As a user, I want a ghost agent's events to leave the lead's stage, activity and needs as they
   were, so that a helper finishing never makes a lead look busy, stuck or done.
5. As a user, I want a ghost agent's event to start nothing for a session Funtown hasn't listed
   yet, so that a helper can't make a session appear.
6. As a user, I want an agent whose type is missing altogether (no `agent_type` field) still shown
   as today (`agent-1`), so that only the agents Claude Code marks as its own helpers disappear.
7. As a user, I want a typed agent's letter, character and journal line unchanged, so that
   ignoring ghosts loses nothing I use.
8. As a user, I want the steward and the cards never to hear a ghost agent's events, so that her
   turn and my open cards are judged only on real work.
9. As a user, I want `/events` to answer a ghost's post as it answers any other (204), so that the
   hook never logs an error for it.

**The recorder**

10. As a user, I want the recorder off unless I switch it on, so that nothing about my sessions is
    written without my word.
11. As a user, I want to switch it on by creating one empty file and off by moving that file away,
    without restarting the server, so that I can record exactly one working session.
12. As a user, I want the server never to create that file itself, so that "off" stays off even
    after a restart or an update.
13. As a user, I want one JSON line per hook event while it's on, so that I can read the file with
    `jq` or my eyes.
14. As a user, I want each line to hold only the event name, the tool name, the agent type and the
    permission mode, a time, a session number and an agent number, so that the file says what
    happened, never what was said.
15. As a user, I want a value that isn't a short name (a space, a slash, a newline, a long string)
    written as `?`, so that no input, prompt, path or text can reach the file whatever Claude Code
    sends.
16. As a user, I want "agent type absent" and "agent type empty" to read differently in the file,
    so that I can tell a ghost from an event with no agent type at all.
17. As a user, I want the permission mode written only when the event carries one, so that I can
    see which events carry it.
18. As a user, I want ghost agents' events recorded too, so that the file shows which events a
    ghost sends.
19. As a user, I want sessions and agents numbered 1, 2, 3 in the order the server first heard
    them, instead of their ids, so that I can follow one agent across its events without ids in
    the file.
20. As a user, I want only sessions in my added projects recorded, so that the recorder sees no
    more than Funtown already shows.
21. As a user, I want the status line's posts left out, so that the file holds hook events only.
22. As a user, I want a write that fails for another reason than "no file" logged once in the
    error log, not on every event, so that a broken recorder is diagnosable and quiet.
23. As a user, I want the file to stay on my Mac and be read by nothing in Funtown, so that it is
    mine to read and delete.
24. As a user, I want numbered steps for the live check, so that after the merge I can turn the
    recorder on, read the three facts, and turn it off.

## Implementation Decisions

- **The ghost rule lives in the town's reducer.** An event is a ghost's when it has an `agent_id`
  and its `agent_type` is the empty string. The reducer ignores it before anything else (before
  the stale-event check, before a lead is created for an unknown session) and reports it as not
  applied, as it does for a stale event. So the holds' and the steward's event hooks, which run
  only on applied events, never see it. It beat filtering at `/events` (the reducer is where
  "ignored" already means "no character, no letter, no journal line", and it keeps the rule beside
  the code it protects) and filtering only letters (the ghost's figure would still show).
- **Absent is not empty.** An agent event with no `agent_type` field keeps today's handling
  (`agent-<n>`). Why: the docs mark Claude Code's own helpers with an empty type; an absent type
  has not been seen, and treating it as a ghost could hide real agents.
- **The recorder is a server module behind `/events`, not a hook change.** It records every
  `/events` post except a `StatusLine`, before the reducer sees it (so ghosts and stale events are
  recorded too), and only from a session whose `cwd` is an added project or a folder inside one
  (the server's existing in-project rule; with no projects file, every session, as that rule
  says). It beat a second hook in the user's settings (the user's settings stay untouched, and
  the installed hooks run from the main checkout, so a hook change would reach live sessions while
  it's built) and a field on the existing error log (that log is for errors, read by people
  looking for one).
- **The switch is the file itself.** The recorder appends only while its file exists, opening it
  for append without create; "no such file" means off and is silent. The default path is
  `~/.funtown/recorder.jsonl`; `FUNTOWN_RECORDER` names another path (tests always do), passed to
  the server as a `recorder` path option. The Launch Agent doesn't carry it: the default path is
  the user's. It beat an environment switch (`FUNTOWN_RECORD=1`): the background server gets its
  environment from the Launch Agent's plist, so switching on would mean a reinstall twice; the
  file needs no restart, and moving it away both ends the recording and keeps it to read.
- **A line's shape:** `{ at, session, agent?, event, tool?, agent_type?, permission_mode? }`.
  `at` is the server's clock in ms since 1970. `session` is a number per session id, from 1 in the
  order the server first heard it while recording; `agent` the same per agent id, present only
  when the event has an `agent_id`. `event`, `tool`, `agent_type` and `permission_mode` are copied
  only when the event carries them as a short name (letters, digits, `_ . : -`, at most 64
  characters, empty allowed); a key present with any other value (a longer or odd string, a
  number, null, an object) is written as `?`. `tool`, `agent_type` and `permission_mode` are
  present exactly when the event has the key, so `""` and absent differ. Nothing else from the payload is read. The numbering restarts with the server;
  `at` tells runs apart.
- **A failed write** other than "no such file" goes to the error log once, under step `recorder`,
  and not again until a write succeeds. The recorder never throws into `/events`.
- **No hook change.** The hook already forwards the whole payload to `/events`, so
  `permission_mode` and `agent_type` arrive as Claude Code sends them.
- **Contract lines** (CLAUDE.md, not binding): the Event line gains "an event with an `agent_id`
  and an empty `agent_type` (a ghost agent's) is ignored: no character, no letter, no journal
  line"; the Letters line gains "never from a ghost agent"; the Logs line gains the recorder, its
  switch and its file, names only; the Env line gains `RECORDER`; the Map names the recorder
  module. No line under "Decisions that bind" changes: the recorder keeps names only and stays on
  the Mac.
- **GLOSSARY** gains "Ghost agent": an agent with an empty agent type, one of Claude Code's own
  helpers, which Funtown ignores. _Avoid_: internal agent (Claude Code's word, which may cover
  more).
- **No ADR.** Nothing here is hard to reverse.
- **The seams were taken on recommendation** (no one to ask): the server's HTTP surface alone.
  Why: both changes are visible there (the State, `/letters`, the journal file, the recorder file),
  and it's the seam the letters and stuck tests already use.

## Testing Decisions

- A good test posts hook events to a real server started on port 0 with a fake `claude`, then
  reads only what a user or the page could read: the State on `/stream`, `GET /letters`, the
  journal file, the recorder file and the error log. No test reaches into the reducer's maps.
- **Ghost agents**, at the server seam, prior art the letters and stuck tests: a ghost's
  SubagentStop after the lead's Stop leaves the Stop's letter as the newest; ghost SubagentStart,
  tool events and SubagentStop make no subagent; no journal line; the lead's stage and activity
  unchanged; a ghost event for an unlisted session starts no hook data; an agent with no
  `agent_type` is still `agent-1`; a typed agent unchanged.
- **The recorder**, at the server seam with temp paths: no file means nothing written and no file
  made; a created file gets one line per event with exactly the allowed keys; a payload full of
  text (tool input, prompt, message, cwd) leaves none of it in the file; a value with a space, a
  slash or a newline, or over 64 characters, is `?`; `""` and absent agent type differ; ghost
  events recorded; `StatusLine` and a session outside the added projects not recorded; numbering
  by first heard; moving the file away stops recording and nothing recreates it; a failing write
  (the path a folder) logged once. The recorder file's default path, at the `main` seam (prior art the
  main tests), is under `~/.funtown/` of the HOME it runs with, and `FUNTOWN_RECORDER` overrides
  it.
- Each new test is seen failing first.
- Commands: `npx vitest run tests/<file>.test.ts` while building; the full suite is `npm test`.

## Out of Scope

- Telling which helper a ghost is (prompt suggestion, `/btw` or another): the rule needs only the
  empty type.
- A ghost's ask on `/hold`: unchanged. The recorder will show whether ghosts call tools at all.
- Ghost letters already in the journal from before this change: not filtered. They age out within
  the journal's 7 days, and a filter on the old `-<n>` names would stay in the code for a week's
  use. Until then a restart may show one as a lead's newest letter.
- Counting signals over a day (decision 15, closed by cut 4) and tuning the Yard's 20 s.
- Recording skill names, tool inputs, file paths or anything beyond the four names.
- Reading the recorder file anywhere in Funtown, pruning it, or a page switch for it.
- A session started with `--agent` (its helpers would carry that agent's name): Funtown starts
  none that way.

## Further Notes

**The live check** (the user's, after the merge, over one real working session already planned;
no session is started for it, so no extra tokens):

1. Pull main in the main checkout and run `npm run install-server`, so the background server runs
   the recorder.
2. Switch it on: `touch ~/.funtown/recorder.jsonl`.
3. Work as usual for one session in an added project that sends agents (a spec build is ideal:
   implementers in worktrees that run `workflow phase`). Use plan mode once if the work allows.
4. Switch it off: `mv ~/.funtown/recorder.jsonl ~/.funtown/recorder-$(date +%F).jsonl`.
5. **Which events a ghost sends:** `jq -c 'select(.agent_type == "") | .event' <file> | sort |
   uniq -c`. Only `"SubagentStop"` means ghosts send only that; `"SubagentStart"` or
   `"PreToolUse"` lines mean they start and use tools. `jq -c 'select(.agent_type == "") |
   [.agent, .event]' <file>` shows one ghost's events together.
6. **Which events carry `permission_mode`:** `jq -r '[.event, has("permission_mode")] | @tsv'
   <file> | sort | uniq -c`; `jq -r 'select(.permission_mode) | .permission_mode' <file> | sort |
   uniq -c` for its values (`plan` while in plan mode).
7. **A run's worktree writes its own phase file:** during the session, for a run in
   `<repo>/.claude/worktrees/<name>` that ran `workflow phase`, check that
   `<repo>/.claude/worktrees/<name>/.claude/phase.json` exists and was written then (`ls -l`), and
   whether the main checkout's `.claude/phase.json` changed at the same time. The recorder can't
   show this: it keeps no paths.
8. Write the three answers down in the planning folder before spec 7's `/workflow:to-spec`.

Sources: the planning folder's spec list (spec 5, cut 4), decisions 02, 07 and 15, the yard-signals
research (288 of 558 subagent letters with an empty type, median 2.6 s after the lead's Stop), the
two reviews (findings 8, 15; second review finding 3) and the bug parked 2026-11-27.
