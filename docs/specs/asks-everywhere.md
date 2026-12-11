# Every ask reaches Funtown

Status: ready-for-agent
Serves: GOAL.md's Desk ("whatever needs you (a question, a permission ...) is one click or one key
away") and its second success test, "at least 90% of answers to waiting sessions are given in
Funtown", which stood at 5 of 96 on 2026-12-09.

## Problem Statement

Most of my asks never reach Funtown. A question or a plan from a session I started in a terminal
is never carded: Funtown holds questions and plans in PreToolUse, before the terminal draws its
dialog, so it lets a terminal session's ask go at once and logs it `unshown`. By 2026-12-09 that
was 86 of 96 asks, all questions, from 18 terminal sessions; Funtown held 5 answers. The character
already stands in the line and the app alerts for it, but when I open Funtown there is no card to
answer, so I go back to the terminal.

A lead's ask has the opposite problem. Its question is held before its dialog exists, so Funtown's
own terminal for that lead shows a spinner, and keys I type there become a queued message ("1",
Enter) instead of an answer.

Three smaller faults sit under this. A restart of the server (every `install-server`, every
`npm start` take-over, a crash) throws every open card away; today that only lets the dialog show,
but once a card sits beside a dialog that is already up, the card would be gone for good. A plan
approved on a card silently drops the session to the default mode, or, if Funtown sent a mode
back, would set one I can't see. And the code that closes a card when the terminal answered first
matches by tool and input, which never matches a question or a plan, because the PostToolUse adds
the answers to a question's input and sends a plan's as `{}`.

## Solution

Every ask (a question, a plan or a permission) of every listed session, a terminal session, a lead,
a run and the steward alike, becomes a card when Claude Code fires PermissionRequest, which it does
while the session's own dialog shows. The card sits beside the dialog, never in its place. I answer
in whichever place I'm looking at, and the first answer to reach Claude wins:

- **Answered on the card:** Funtown's hook answers the dialog; the terminal closes it and prints
  Claude's own lines ("Answered Claude's questions: ... → Red", "Allowed by PermissionRequest
  hook"). This works even while the terminal holds an unsent message of mine, where the terminal
  itself says "Send or clear your message to answer".
- **Answered in the terminal:** the session's own PostToolUse reaches Funtown within a second and
  the card leaves.
- **Esc in the terminal:** the card leaves. If I then type my answer as a message within a minute,
  the answers log counts it as answered in the terminal.

A lead's question now shows its dialog in Funtown's own terminal at once, so keys there answer it.

A plan approved on the card puts the session back in the mode it had before plan mode, and the Send
button says which: "Approve plan, back to auto", "Approve plan, back to manual" (Claude Code's name
for `default` since 2.1.341). It never puts a session back into `bypassPermissions`; then, or when no
earlier mode is known, it approves plainly and the button says "Approve plan, then manual".

A card survives a server restart: the server closes without a reply, and the hook posts the same ask
again every 2 s until the server is back, so the card returns with its first time and my answer
still reaches the session.

The answers log learns when each ask was carded (`asked`) and whether its session was a terminal
session or a background one (`session`), so the 90% count (spec 5) can tell "answered in the
terminal" from "missed".

Nothing new to look at: the card is spec 2's card. Saying on the card that a terminal session's ask
also waits in a terminal is spec 4.

## User Stories

1. As a user, I want a terminal session's question carded while its dialog shows, so that I can answer it from Funtown instead of finding the terminal.
2. As a user, I want a terminal session's plan carded the same way, so that I can approve or send back a plan from Funtown.
3. As a user, I want a terminal session's permission carded as it is today, so that nothing I rely on changes.
4. As a user, I want a lead's, a run's and the steward's asks carded by the same rule, so that every session works one way.
5. As a user, I want the terminal's dialog to show as soon as Claude asks, never held behind Funtown, so that the terminal stays as fast as it is without Funtown.
6. As a user, I want my answer on the card to close the terminal's dialog, so that the session goes on without me touching the terminal.
7. As a user, I want the terminal to print Claude's own lines for an answer given in Funtown, so that I can see later in the terminal what was answered and where.
8. As a user, I want my answer in the terminal to close the card within a second, so that I never answer an ask twice.
9. As a user, I want whichever answer reaches Claude first to win, so that the two places never fight.
10. As a user, I want a card to answer its dialog even while I have an unsent message typed in that terminal, so that a half-typed note doesn't block the session.
11. As a user, I want Esc in the terminal to close the card, so that a declined ask doesn't stay on the Desk.
12. As a user, I want Esc followed by my own typed answer counted as answered in the terminal, so that the 90% count doesn't call it a miss or leave it out.
13. As a user, I want a lead's question to show its dialog in Funtown's own terminal at once, with no spinner, so that I can answer it there too.
14. As a user, I want keys typed in a lead's dialog in Funtown's terminal to answer it, so that "1" and Enter never become a queued message.
15. As a user, I want a character waiting on a question to be waiting for a question, not a permission, from the first moment, so that its line and alert say the right thing and alert once.
16. As a user, I want a card to stay open while a parallel call of the same session runs in the background, so that it doesn't vanish while the dialog is still up.
17. As a user, I want a card closed once its session has clearly moved on (its own call finished, the turn ended, a new prompt, a new call well after the ask), so that a lost event doesn't leave a stale card.
18. As a user, I want a plan approved on the card to return the session to the mode it had before plan mode, so that approving in Funtown does what Claude's own dialog offers.
19. As a user, I want the Send button to name that mode ("Approve plan, back to auto"), so that I know what mode the session will be in before I click.
20. As a user, I want "manual" used for Claude Code's default mode, so that the button matches the words my terminal shows.
21. As a user, I want a card never to put a session back into bypassPermissions, so that a click in Funtown can't silently switch the safety checks off.
22. As a user, I want a plan with no earlier mode known to say "Approve plan, then manual", so that a plain approval isn't a hidden mode either.
23. As a user, I want "Keep planning" on the card to send my feedback and keep the session in plan mode, as today.
24. As a user, I want my open cards to come back after a server restart, so that `install-server` or a crash never loses an ask that is still waiting.
25. As a user, I want a card that comes back after a restart to keep its first time, so that its place in the line and its age stay true.
26. As a user, I want my answer on a card that came back after a restart to reach the session, so that the restart costs me nothing.
27. As a user, I want a card kept while no page is open, so that it is there when I open Funtown hours later.
28. As a user, I want a card to live as long as its dialog (up to 24 h), so that a long wait doesn't turn into a silent drop.
29. As a user, I want every ask of a listed session logged with when it was carded and when it closed, so that the 90% count can see how long I took.
30. As a user, I want each log line to say whether the session was a terminal session or a background one, so that "answered in the terminal" can mean either terminal and the count can tell them apart.
31. As a user, I want an ask whose PermissionRequest never came logged as unshown with that reason, so that a gap in Claude Code's hooks shows in the count instead of hiding.
32. As a user, I want an ask closed by its hook's time limit logged with that reason, so that a cap is never mistaken for an Esc.
33. As a user, I want Funtown to refuse to run on a Claude Code older than the version this was verified on, so that I never get a model that silently fails.
34. As a user, I want an old install of the hooks to keep working against the new server, so that the moment between a merge and `install-server` breaks nothing.
35. As a user, I want a hook that finds no server at all to give up at once, so that a Mac without Funtown running doesn't collect waiting processes.
36. As a user, I want the hold hook to stay in my own settings, so that auto mode keeps taking its answers (since 2.1.345 it ignores approvals from hooks in skills, commands and agents).
37. As an engineer new to the code, I want the Holds and Event contract lines, the READMEs and an ADR to say how one ask lives in two places, so that I don't bring the PreToolUse hold back.

## Implementation Decisions

### Gate (G0 and spec 3's checks, 2026-12-11)

G0 holds: spec 2 (`send-button`, #60) is merged and `npm run install-server` ran 2026-12-11 01:03; W4
(ADR 0013) was answered yes. The five gate checks ran on Claude Code **2.1.345** (the binary
auto-updated from 2.1.341 before the first run), Haiku, in `~/dev/funtown-livecheck`, with hooks only
from each run's own `--settings`. What they settle:

1. No changelog entry from 2.1.340 to 2.1.345 carries out 2.1.339's warning about hooks that edit tool
   input in auto mode. 2.1.341 shows `default` as **manual** (events still send `default`; `setMode`
   takes both). 2.1.345: auto mode ignores approvals from hooks of skills, commands and agents;
   settings and plugin hooks still approve.
2. **Passed, all 14 runs:** PermissionRequest fires for a question (terminal and `--bg`, auto and
   manual) and a plan while the dialog shows; allow with `updatedInput` answers; `setMode` restores
   `auto`, `acceptEdits`, `default` and `manual`; a plain allow falls to `default`; a deny keeps plan
   mode; a terminal answer first leaves the hook running and ignores its late output; Esc sends the
   hook SIGTERM; a bare allow leaves the dialog open.
3. Only Funtown's own hooks register PermissionRequest on this Mac. With a second answering hook on
   one ask, the first answer wins in every order, allow or deny, and the slower hook is not killed.
4. A hook with `timeout: 86400` was alive and its dialog answerable at 7260 s, terminal and `--bg`.
5. A sibling call's PreToolUse and PostToolUse arrive while the dialog is up (a Read's PreToolUse 76
   ms after the question's PermissionRequest). PermissionRequest fires, and the hook's answer closes
   the dialog, while the terminal holds an unsent message.

`tool_use_id`: on every PreToolUse (36 of 36) and PostToolUse (31 of 31), never on PermissionRequest
(0 of 25). Full write-up: `.scratch/third-stretch/assets/gate3/gate3-results.md`.

### 1. Pairing a card with its tool call, and when it closes (first ticket)

Today's match of a PermissionRequest card to its PostToolUse by tool and input never matches a
question or a plan, so this comes first, with a test for each card shape.

- **Pairing.** A card takes the `tool_use_id` of the same session's PreToolUse with the same agent,
  tool and input, whichever of the two reaches the server first: the holds module keeps the open
  PreToolUse calls it has seen (per session and agent, until their PostToolUse, the session's Stop or
  SessionStart, or the session leaving the list), and a PreToolUse that arrives after its card pairs
  with it then.
- **Closed by the session (the terminal won).** A paired card closes on the PostToolUse with its
  id. An unpaired question or plan card closes on a PostToolUse of the same tool from the same session
  and agent after the card (a session shows one question or plan at a time); an unpaired permission
  card keeps today's tool-and-input match.
- **Moved-on events** close any card of the same session and agent after its `at`: Stop,
  SubagentStop, UserPromptSubmit, SessionStart, and another call's PreToolUse that comes **more than
  2 s after the card**. Another call's PostToolUse never closes a card. Gate check 5 saw a sibling's
  PreToolUse 76 ms after the PermissionRequest; a call that starts after the user has acted in the
  terminal (a plan sent back there, a permission denied there) comes seconds later, after a model
  turn. Beaten: dropping another call's PreToolUse outright for a paired card (the gate's reading),
  because a plan sent back in the terminal fires no PostToolUse, so its card would stay up beside the
  next plan's card until the turn's Stop; keeping it with no window, because a batched Read would
  close a card whose dialog is still up (review L3).
- Funtown's own answer closes the dialog itself; the PostToolUse that follows finds no card.

### 2. Every ask is carded at PermissionRequest; the PreToolUse hold goes

- The holds module cards a PermissionRequest `/hold` of any tool: AskUserQuestion is a `question`,
  ExitPlanMode a `plan`, anything else a `permission`. A terminal session's question or plan is no
  longer released or logged `unshown` for being a terminal session's.
- A PreToolUse `/hold` (an old install's) gets 204 at once and makes no card, so the moment between a
  merge and `install-server` is harmless.
- The installer drops the PreToolUse group with the `AskUserQuestion|ExitPlanMode` matcher and keeps
  the PermissionRequest group (one exists already; review L9's nit). The hold hook's `timeout` goes
  from 7200 to **86400** (gate check 4).
- **The reducer:** a PermissionRequest of AskUserQuestion sets its character's need to `question`,
  of ExitPlanMode to `plan`, anything else `permission` as today. The card sets the same need, so
  `since` stays and one ask alerts once. Beaten: leaving it `permission`, which changes `since` when
  the card arrives a moment later and alerts twice for one ask.
- **The no-page release goes,** and the `no page` reason with it: nothing blocks a session any more,
  and a card kept with no page open is there when I open Funtown. The page count stops reaching the
  holds.
- A hold from an unlisted session waits up to `unlistedMs` for listing, then gets 204, unlogged, as
  today. A listed session leaving the list closes its cards with 204.
- **A hold of the same session, agent, tool and input as an open hold is that ask:** the newer
  request takes the card over (same card id, same `at`) and the older one is ended with 204,
  unlogged. This covers a re-post after a lost connection and a second copy of the hook.
- Subagents follow the same rule; nothing special (a subagent has no AskUserQuestion; its
  permissions are carded with `agent` set, as today).

### 3. The hook output, and the plan's mode

All on `hookEventName: "PermissionRequest"`, `decision`:

- question, allow: `{ behavior: "allow", updatedInput: { ...input, answers } }`; a deny on a question
  stays refused (400), as today;
- plan, allow: `{ behavior: "allow", updatedInput: input }`, plus `updatedPermissions: [{ type:
  "setMode", mode: <restores>, destination: "session" }]` when the card has `restores`;
- plan, deny: `{ behavior: "deny", message: feedback || "Keep planning." }`;
- permission: unchanged (`allow`, or `deny` with "The user denied this in Funtown.").

**`restores`.** The server keeps, per session, the last `permission_mode` other than `plan` seen in
its events (memory only, not in the State). A plan card made while it is `default`, `auto`,
`acceptEdits` or `dontAsk` carries `restores` with that value as the events spell it; `default` is
sent as `default` (`setMode` takes it; gate check 2). `bypassPermissions`, an unknown value, or none
seen gives no `restores`, and Approve is a plain allow, which Claude Code turns into `default`. After a
restart the memory is empty until the session's next event with a mode, so a plan card that comes
back then approves plainly. Beaten: restoring whatever came last (review M5: a click could switch the
checks off unseen); no restore at all (a plain allow drops an auto session to manual, which Claude's
own dialog doesn't).

**The Send button** (spec 2's, on a plan card) names the mode the session lands in: `restores`
`default` "Approve plan, back to manual", `auto` "Approve plan, back to auto", `acceptEdits` "Approve
plan, back to accept edits", `dontAsk` "Approve plan, back to don't ask"; no `restores` "Approve plan,
then manual". "Keep planning" is unchanged. The undo window's words follow the label. The brief and
the tiles don't change.

### 4. A hold survives a restart (review H1)

- **The server,** on close, destroys every open hold's socket without a reply and logs nothing for
  it. Answer-log lines still waiting on the Esc rule (below) are written `dropped` at close.
- **The hook,** once its request has reached the server, re-posts the same body (the same
  `funtown.at`) every 2 s when the connection is reset or closed without a reply, and keeps retrying
  while refused, until the server replies (200 prints the answer, 204 exits) or Claude ends it (its
  timeout, Esc, the session's end). A hook whose first request is refused exits at once and logs
  nothing, as today, so a Mac where Funtown isn't running collects no waiting hooks. A 5xx is logged
  and exits, as today.
- The new server takes the re-post like any hold: it waits for its session's listing, then shows the
  card with its first `at` (the hook's own). The pairing is lost with the restart, so the card closes
  by the unpaired rules.
- Known limits, said in the ADR: an event the async hook posted while the server was down is lost,
  so a card whose dialog was answered during the restart stays until the session's next moved-on
  event; card ids change across a restart (the page sees the new start and loads the new cards); hook
  processes started before this spec is installed don't re-post, so the cards open at that one
  `install-server` are lost.
- Beaten: keeping holds in a file across restarts (the socket that carries the answer can't be kept,
  so the hook has to come back anyway); replying 204 at close (the hook exits and the card is gone).

### 5. The answers log

Every ask of a listed session appends one line to `answers.jsonl`:
`{ at, asked, lead, project, kind, session, by, reason?, severity, source, queen }`.

- `at` when it closed; `asked` the card's `at` (for `unshown`, the PreToolUse's `at`); `session`
  `terminal` or `background` (the State's `kind` of its session at close).
- `by`:
  - `funtown`: answered on the card (sent; Claude may have taken the terminal's answer in the same
    second, a known limit kept from ticket 05);
  - `terminal`: a terminal session's card closed by the session (its PostToolUse or a moved-on
    event); a lead's closed so within 10 s of input on Funtown's own `/term` socket for it, as
    today; or a card whose hook ended unanswered followed by the same session's UserPromptSubmit
    within 60 s, with `reason: "esc then prompt"` (review M4);
  - `elsewhere`: a lead's card closed by the session with no such input (my own `claude attach`, agent
    view), or the session left the list;
  - `dropped`: the hook ended unanswered (Esc, an exit) with no prompt within 60 s; when it ended 86400
    s or more after `asked`, `reason: "time limit"`;
  - `unshown`: never carded, `reason: "no permission request"`: a PreToolUse of AskUserQuestion or
    ExitPlanMode whose card never came before its PostToolUse or a moved-on event.
- A hook that ends unanswered takes its card away at once; only its log line waits for the 60 s rule.
- The `terminal session` and `no page` reasons go. No `seen` field (review M2: a page "open" means the
  app is running, nearly all day, so it would look like evidence and isn't). Old lines stay as written;
  readers take a missing `asked` or `session` as unknown.

### 6. The minimum Claude Code

`claude --version` minimum 2.1.325 becomes **2.1.345**, the version the gate verified (2.1.341 to
2.1.344 weren't run separately). The server's version check, the README's requirement and the
Contracts line change; below it the server says so as for any older version.

### 7. Contracts and docs on this branch

With the spec (this commit): ADR 0013 "An ask is carded beside its dialog, never in its place"; GLOSSARY
Dialog, Card (replaced), First answer wins, Hold, Unshown, Answered in the terminal.

With the tickets:

- **Holds line,** replaced:

  > - Holds: `/hold` (the hook `funtown-hold.ts`, PermissionRequest only, 24 h) is held as a card while
  >   the session's own dialog shows, for every ask (question, plan, permission) of every listed
  >   session, a terminal session, a lead, a run and the steward alike; a PreToolUse `/hold` gets 204
  >   at once. The first answer to reach Claude wins: a card answered in Funtown replies 200 with the
  >   PermissionRequest output (a question's `updatedInput` with its `answers`; a plan's input
  >   unchanged, with a `setMode` to the card's `restores` when it has one; a plan's deny with the
  >   feedback; a permission's allow or deny), which closes the dialog; a dialog answered first closes
  >   the card with 204 on its own PostToolUse (paired by the `tool_use_id` of the same session's
  >   PreToolUse with the same agent, tool and input; unpaired, a question's or plan's by the same
  >   tool's PostToolUse, a permission's by tool and input) or on the session's next moved-on event
  >   (Stop, SubagentStop, UserPromptSubmit, SessionStart, or another call's PreToolUse over 2 s after
  >   the card; another call's PostToolUse never). A hold from an unlisted session waits for listing up
  >   to `unlistedMs`, then gets 204 unlogged; a hold of the same session, agent, tool and input as an
  >   open one takes its card over (id and `at` kept), the older ending 204. A hold survives a restart:
  >   the server closes without a reply and the hook, once it has reached the server, re-posts the
  >   same event every 2 s until the server replies. `/answer { card, decision, answers?, feedback? }`
  >   (404 once the card closed). Every ask of a listed session appends one line to `answers.jsonl`:
  >   `{ at, asked, lead, project, kind, session, by, reason?, severity, source, queen }`, `at` when it
  >   closed, `asked` the card's `at`, `session` `terminal` or `background`; `by` funtown (sent),
  >   terminal (typed in a dialog: a terminal session's own, Funtown's own for a lead within 10 s, or
  >   Esc and the same session's UserPromptSubmit within 60 s, `reason` `esc then prompt`), elsewhere
  >   (a lead's closed with no input there, or the session left the list), dropped (the hook ended
  >   unanswered: Esc, an exit, or the time limit, `reason` `time limit`) or unshown (never carded,
  >   `reason` `no permission request`), with the card's kind and severity.

- **Event line,** one sentence added at its end: "A PreToolUse gives its `tool_use_id` to the card of
  the same session, agent, tool and input; one of AskUserQuestion or ExitPlanMode whose card never
  comes before the session moves on is logged `unshown`; a PermissionRequest of either sets its
  character's need to `question` or `plan`."
- **State line:** a plan card has `restores?` (`default`, `auto`, `acceptEdits` or `dontAsk`: the mode
  Approve sends back; never `bypassPermissions`).
- **`claude` line:** `--version` (min 2.1.345).
- **Map, `hooks/`:** `funtown-hold.ts` (sync, 24 h, PermissionRequest: waits on `/hold`; once it has
  reached the server, re-posts every 2 s after a lost connection).
- `server/README.md` (the holds: one ask in two places, the pairing, the restart) and `hooks/README.md`
  (the hold hook's one event, its re-post, and that it must stay a settings hook for auto mode to take
  its answers); `README.md`'s Claude Code requirement; one CHANGELOG line.

No line under "Decisions that bind" changes: `/events` and `/hold` still refuse any Origin with no body
limit, and Funtown still sends nothing.

### Taken on recommendation (none of these is the user's)

1. Another call's PreToolUse closes a card only when it comes over 2 s after the card. Why: the gate
   saw siblings at 76 ms; a plan or permission refused in the terminal fires no PostToolUse, and its
   card should still leave when the session's next call starts.
2. `restores` from the last non-plan `permission_mode` in the session's events, kept in memory. Why:
   ticket 05 decision 13; Claude's own dialog offers the same; a restart forgets it and falls back to a
   plain allow, which the button names.
3. Button words "back to manual", "back to auto", "back to accept edits", "back to don't ask", and
   "then manual" for a plain approval. Why: the words the terminal's footer uses ("manual mode on",
   "accept edits on"); `dontAsk`'s words weren't seen live.
4. The hook re-posts only after it once reached the server. Why: with no server at all, a retry loop
   would keep a Node process per ask for up to 24 h.
5. A hold matching an open one takes its card over. Why: one rule for a re-post and for two copies of
   the hook, and a pane keeps its card.
6. The `esc then prompt` line is written when the prompt comes or after 60 s, and `dropped` at a server
   close. Why: the card leaves at once either way; only the log waits.
7. `time limit` read from the close time (86400 s after `asked`). Why: the server can't see why the
   socket closed; the cap is the only close that late.
8. The seams below, not checked with the user (the map's no-question rule).

## Testing Decisions

- A good test drives what Funtown really receives and sends: hook payloads posted to `/events` and
  `/hold`, answers posted to `/answer`, the hook's exit and printed output, the `answers.jsonl` lines,
  the Town's cards and needs, the page's button. No test reads the holds module's maps or timers.
- **Seam 1, the server over HTTP** (Vitest, `start` with the fake `claude`): post events and holds,
  answer, read the Town and the answers log. Most of this spec lives here. Prior art:
  `tests/holds.test.ts` (`held`, `hold`, `evAt`, a room with a terminal and a background lead),
  `tests/answer-log.test.ts`. New cases, at least: a terminal session's question and plan carded at
  PermissionRequest and answered with the exact outputs above; PreToolUse `/hold` 204 at once with no
  card; pairing with the PreToolUse before and after the card; a paired card closed by its id's
  PostToolUse whose input differs (a question's with `answers`, a plan's `{}`); an unpaired question
  closed by the same tool's PostToolUse; a sibling's PreToolUse within 2 s and a sibling's PostToolUse
  leaving a card open, and another call's PreToolUse after 2 s closing it; the need `question` or
  `plan` from the PermissionRequest event with `since` unchanged when the card arrives; `restores`
  from the last non-plan mode, absent after `bypassPermissions` and with none seen, and the `setMode`
  in the output; a card kept with no page connected past `unlistedMs`; a duplicate hold taking the
  card over; every `by` and `reason` with `asked` and `session` (including Esc then a prompt within
  and after 60 s, and `no permission request`); the server's close sending no reply and logging
  nothing.
- **Seam 2, the hook as a process** (Vitest, the real `hooks/funtown-hold.ts` spawned): prior art
  `tests/hold-hook.test.ts` (a stub server, `runScript`, `refusedUrl`). New cases: re-posts every 2 s
  after a reset until a reply, with the same body; exits at once and logs nothing when the first try
  is refused; **the restart case end to end**: a real server on a fixed port with a listed lead, the
  hook holding a card, the server closed and started again on the same port, the card back with its
  first `at`, an answer printed by the hook. The two existing cases about a dropped connection and no
  server change with the behaviour (rewritten, not deleted).
- **Seam 3, the installer** (`tests/install.test.ts`): no PreToolUse hold group, the PermissionRequest
  group's timeout 86400, an old install's PreToolUse group stripped on reinstall.
- **Seam 4, the version** (`tests/agents.test.ts`): 2.1.344 reports a problem, 2.1.345 none; the fake
  `claude`'s default version is raised to match.
- **Seam 5, the page** (Playwright on a stubbed stream): the plan card's Send button names for each
  `restores` and for none, and the body posted is unchanged. Prior art `tests/e2e/send-button.spec.ts`,
  `tests/e2e/briefs.ts`.
- Existing cases that change with the behaviour are rewritten, never deleted without a replacement
  that catches the same break: `a_terminal_leads_question_is_released_at_once_but_its_permission_is_held`,
  the no-page cases in both files, `a_terminal_leads_question_or_plan_is_logged_unshown_...`,
  `any_ask_of_a_listed_lead_while_no_page_is_open_...`, and the question and plan fixtures, which
  move from PreToolUse to PermissionRequest.
- Commands: near a change `npx vitest run tests/holds.test.ts` (and the file it touches); the page
  `npx playwright test tests/e2e/send-button.spec.ts`; before the PR, `npm test`.

### Live checks (run by an agent in the review stage, never handed to the user)

Every check runs against the branch's own server on a second port, so my town, my answers log and my
background server are never touched (the "install-server with a card up" check restarts the test
server, never mine). Live `claude` runs on the subscription login need no go; never the paid API;
Haiku throughout.

**Setup (once):**

1. `uptime`; `claude --version` (record it; if not 2.1.345, record that too). In the branch's
   checkout `npm run build`.
2. `T=$(mktemp -d)`; `P=~/dev/funtown-livecheck` (trusted, no added project of mine; `git init -q "$P"`
   if missing; use `pwd -P`); write `["$P"]` to `$T/projects.json`.
3. Start the test server in the background, every path in `$T`:
   `FUNTOWN_PORT=4791 FUNTOWN_URL=http://127.0.0.1:4791 FUNTOWN_PROJECTS=$T/projects.json
   FUNTOWN_ANSWERS=$T/answers.jsonl FUNTOWN_JOURNAL=$T/journal.jsonl FUNTOWN_LOG=$T/errors.log
   FUNTOWN_RUN=$T/running.json FUNTOWN_SWITCHES=$T/switches.jsonl FUNTOWN_STEWARD=$T/steward
   FUNTOWN_AVATAR=$T/avatar.json FUNTOWN_RECORDER=$T/recorder.jsonl FUNTOWN_RECIPES=$T/recipes.json
   node server/main.ts`, its output to `$T/server.out`.
4. The branch's hooks for terminal sessions: `FUNTOWN_STATE=$T/installed.json node hooks/install.ts
   install --settings $T/claude-settings.json`. Check the file has a PermissionRequest hold with
   `timeout: 86400` and no PreToolUse group with the `AskUserQuestion|ExitPlanMode` matcher.
5. Write `$P/.claude/settings.local.json` as `{"env":{"FUNTOWN_URL":"http://127.0.0.1:4791"}}` (`--bg`
   leads take the claude daemon's environment, not the server's).
6. Terminal sessions run in a pty with gate 3's helper,
   `~/.claude/jobs/3fb711d8/tmp/gate3/scripts/ptylib.mjs` (`start`, `waitFor`, `send`, `type`; `term.mjs`
   shows its use): `claude --setting-sources project,local --settings $T/claude-settings.json --model
   haiku --permission-mode auto` in `$P`, with `FUNTOWN_URL=http://127.0.0.1:4791` and
   `FUNTOWN_LOG=$T/hook-errors.log` in its environment, so only the branch's hooks run and my installed
   ones never post to 4777. Answer "Allow external CLAUDE.md file imports?" with Esc if it shows. Menus
   take arrow keys and Enter.
7. Read the town with `GET http://127.0.0.1:4791/` for the token, then the State from `/stream` (or a
   headless Chromium page on `/work.html` at 1280 x 800, never a visible window). Answer cards with
   `POST /answer` carrying the page token and the Origin, as the page does.

Each check uses a fresh session unless it says so. Prompts ask for one tool call and a stop.

**Check 1, a terminal question answered on the card, then one answered in the terminal.**
1. Prompt: "Call AskUserQuestion once with the question 'Which colour?' (header 'low: Colour'),
   options 'Red' and 'Blue'. After the answer, reply with it in one word and stop."
2. Within 30 s the State has one card, `kind: "question"`, `lead` the session's id, and the session's
   character `needs: "question"`; the terminal shows the dialog (no spinner first).
3. Answer it: `{ card, decision: "allow", answers: { "Which colour?": "Blue" } }` gives 204. The
   terminal prints "→ Blue" and "Allowed by PermissionRequest hook"; the card leaves; within 5 s
   `$T/answers.jsonl` gains one line with `by: "funtown"`, `session: "terminal"`, `kind: "question"`
   and `asked` no later than `at`.
4. Same prompt again in the same session. When the card shows, press Enter in the terminal (Red).
   Within 2 s the card is gone from the State and a line with `by: "terminal"`, `session: "terminal"`
   is logged. A late `/answer` on that card id gets 404.

**Check 2, Esc then a typed message.** Same prompt. When the card shows, send Esc in the terminal: the
card leaves within 2 s and the terminal says the questions were declined. Within 10 s type "Green,
please" and Enter. Within 70 s one line with `by: "terminal"`, `reason: "esc then prompt"`. Repeat
with Esc and no message: after 60 s one line with `by: "dropped"` and no reason.

**Check 3, a plan back to its mode.**
1. Session in `--permission-mode auto`. Prompt: "Call EnterPlanMode. Then call ExitPlanMode with the
   plan 'Write hello.txt containing hi.' Once approved, write the file and stop."
2. The plan card has `restores: "auto"`; in the headless page its Send button reads "Approve plan,
   back to auto". Click it (or `/answer` allow). The terminal prints "Allowed by PermissionRequest
   hook" and its footer "auto mode on"; `$P/hello.txt` exists within 60 s; one line `kind: "plan"`,
   `by: "funtown"`.
3. A new session in `--permission-mode default`, same prompt: the card has `restores: "default"`, the
   button reads "Approve plan, back to manual", and after Approve the footer shows "manual mode on".
4. A plan sent back in the terminal: a new session, same prompt; when the plan card shows, choose
   the terminal's own "keep planning" option and type "Add a rollback step". The card leaves once the
   session's next call starts or its turn ends, and only one plan card is ever up at a time.
If a lead never enters plan mode, record what it did; change no code for it.

**Check 4, a lead's question in Funtown's own terminal.** Start a lead from the page with `POST /runs`
(`{ cwd: P, where: "house", model: "haiku", prompt }`, the check 1 prompt). It runs on my installed
hooks (the main checkout's, which still post a PreToolUse hold), which also proves an old install is
harmless against the new server. Open its panel in the headless page and Show terminal. Within 30 s
the terminal shows the question's dialog, not a spinner, and the State has its card. Choose Blue in the
terminal (arrow down, Enter): the card leaves; one line `by: "terminal"`, `session: "background"`.

**Check 5, a server restart with a card up (the card comes back).** A terminal session with the check
1 prompt, on the branch's hooks. When the card shows, note its `at`. Stop the test server (SIGTERM)
and start it again with the same command and port within 5 s. Within 15 s the State has the card again
with the same `at` and a new id; `$T/answers.jsonl` has no line for the first one. Answer the new card
with Blue: the terminal prints "→ Blue" and "Allowed by PermissionRequest hook"; one line `by:
"funtown"`.

**Teardown:** `/exit` each terminal session; stop each lead (`POST /sessions/stop` or `claude stop
<id>`, then `claude rm`); stop the server; remove `$P/.claude/settings.local.json` and `$T`. `$P` stays
trusted and holds only its `.git` (remove `hello.txt`, worktrees and the rest). Record the result lines,
the `answers.jsonl` lines and a screenshot of check 3's button in the PR's review notes.

Nothing here needs my eyes on a native window, so no step goes to me.

## Out of Scope

- The card saying where else its ask waits ("Also waiting in Terminal, the funtown tab"), Go to its
  tab, and what an open pane shows when the terminal won (`closed` in the Town): spec 4,
  `terminal-line`.
- Terminal-only sessions and the 90% count (`npm run count-answers`, how `by` and `reason` count):
  spec 5, `terminal-only`.
- Quieting alerts for a terminal in front. After this ships, count from `answers.jsonl` the terminal
  sessions' tier 1 asks answered in the terminal within 30 s of `asked`; if over half are, a terminal
  session's alert waits 30 s (review L10; parked until then).
- The Queen's word on a terminal ask: unchanged. A word still queued when the terminal answers is
  dropped unsent; one already pasted is kept in the journal.
- Morning and the journal: unchanged (asks are in neither).
- Keeping `restores` across a restart, or reading the mode from anywhere but the session's events.
- Telling Esc from an exit (the server sees only the socket close).

## Further Notes

- Planning: `.scratch/third-stretch/` (spec-list.md spec 3 and its gate results,
  decisions/05-one-ask-two-places.md, decisions/01, research/terminal-ask-hook-facts.md, decisions/02,
  review-2026-12-09.md H1, M2, M4, M5, M7, L1 to L4, L9, assets/gate3/gate3-results.md).
- Suggested ticket order: (1) pairing and closing, a test per card shape; (2) every ask at
  PermissionRequest: the PreToolUse hold gone, the installer, the reducer's need, the no-page release
  gone, the same-ask takeover; (3) the plan's mode: `restores`, the `setMode` output and the Send
  button's words; (4) the answers log: `asked`, `session`, `esc then prompt`, `time limit`, `no
  permission request`; (5) the restart: the server's silent close and the hook's re-post, with the end
  to end test; (6) the minimum version, the contract lines, the READMEs and the CHANGELOG. About 6
  tickets, at most 7. If `to-tickets` finds more than 8, the restart (5) becomes its own spec built
  straight after, never installed apart from this one.
- Since 2.1.345, auto mode ignores approvals from hooks that live in skills, commands or agents;
  settings and plugin hooks still approve. Funtown's hold is installed in my settings, so it works; it
  must never move into a skill or an agent.
- The first `install-server` after this merges restarts the background server under hook processes
  started by the old script, which don't re-post: any card open at that moment is lost once. Install
  with no card up.
