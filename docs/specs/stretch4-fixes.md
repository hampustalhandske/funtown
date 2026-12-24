# The fourth stretch's fixes

Status: ready-for-agent
Serves: GOAL.md's Glance ("usage left this week and in the current five-hour window"), Desk ("what the agent proposes
and what the Queen suggests") and Yard ("the agents it sends out move between the jobs they're doing"), and the Look
of a crowded door.

Gate: G0 of the fourth stretch's spec list. W6 answered yes on 2026-12-22, so fix A (a reading from any posting
session) and its ADR 0012 line are in. W9 (the server reads the Pick part of the Queen's word) and W10 (ADR 0012's
post-script line changes) went ahead with no objection. `claude --version` is noted in the build's first block.

## Problem Statement

Four things in Funtown are wrong or thin, each small, each seen on a real day:

1. **Resting leads overlap at a door.** Six captains resting by one house merge into each other: their caps flare
   wider than the 0.5 the door's places are apart.
2. **The usage coins lag.** The five-hour coin said 99 left while `/usage` said 2% used. A reply from a session
   Funtown doesn't list moves nothing (25 posts, 0 coin frames in the measurement), and a lead that only waits on its
   subagents posts nothing, since its request count leaves their requests out (23 minutes frozen). A restart also
   loses each session's first reply, and the last post wins whether or not it is newer.
3. **The Queen's word is hard to use.** When I ask her, her pick is a line of text under the options, and I have to
   match it to the tiles myself. When her word fails, the card says "the reply lacks Pick" and hides a reply I could
   still read.
4. **A worker's panel says only "general-purpose-2".** I can't tell two workers of one type apart, or what either
   was sent to do, or on which model.

## Solution

1. Resting leads stand far enough apart that no two hats touch. A door holds a few fewer in its first places; a
   larger crowd stands in the rows again, each round a little off, as today.
2. The coins move on every reply on the Mac, of any session that posts, and keep moving while a lead's agents work
   when Claude Code refreshes the lead's status line then. A reading is decided by its numbers: a window is taken
   when it resets later than the one held, or at the same time with no more left. A stale repeat can never win, and a
   restart loses nothing.
3. When I ask the Queen, her pick shows on its tile: a purple "Queen's pick" ribbon at the tile's top left,
   opposite the green "Agent's pick" at its right, one per question. Both show when they agree. Her ribbon never
   chooses the tile: Enter still sends the agent's pick. When her word fails, the card says what happened in plain
   words, and an incomplete reply is shown as she wrote it.
4. A worker's panel is titled by what it was sent to do, "Research usage lag", with "general-purpose-2 · on Sonnet"
   under it. The work view's row and a worker's card say it too. The town shows no words, as before.

## User Stories

Door spacing

1. As a user, I want resting leads at one door never to overlap, so that I can count them at a glance.
2. As a user, I want a crowded door to stand in its rows as today, so that a busy house still reads as busy.
3. As a user, I want any two figures in a door's first places to stand at least the wider of their two hats apart, so
   that no two hats touch and a new hat never brings the overlap back.
4. As a user, I want every doorway place on dry ground and its own lot at every lot of the ring, as today.

Usage coins

5. As a user, I want the five-hour coin to move when any session on my Mac replies, so that it matches `/usage`.
6. As a user, I want the coin to keep moving while a lead only waits on its agents, when Claude Code gives new
   numbers then, so that the busiest moment isn't the frozen one.
7. As a user, I want the first reply after a server restart to move the coin, so that a restart costs nothing.
8. As a user, I want an old repeat from an idle session never to move the coin back, so that the coin only tells
   the newest truth.
9. As a user, I want a window that reset to show its new numbers as soon as any session posts them, so that the
   dash and "reset" badge last only until then.
10. As a user, I want an idle session's status line to cost no more than today (one Node start, no post), so that
    the fix doesn't slow my terminals.
11. As a user, I want an unlisted session's post to leave nothing in Funtown but the windows, so that sessions
    outside my projects stay outside it.
12. As a user, I want the coin's age words to stay honest, so that a coin with no new numbers says how old it is.

The Queen's pick

13. As a user, I want her pick marked on its tile with a purple ribbon, so that I see it where I choose.
14. As a user, I want her ribbon on the left and the agent's on the right, in different colours and words, so that I
    never mistake one for the other.
15. As a user, I want both ribbons on a tile when they agree, so that agreement is visible.
16. As a user, I want one ribbon per question on a card of several questions, so that each question shows her pick.
17. As a user, I want every option she named on a multi-select question marked, so that her whole pick shows.
18. As a user, I want her pick on a plan marked on Approve or Keep planning.
19. As a user, I want no ribbon on a permission card, since it has buttons and her word names Allow or Deny.
20. As a user, I want her ribbon never to choose a tile and Enter still to send the agent's pick, so that asking her
    never changes what my keys send.
21. As a user, I want her slot to say her picks are marked on the options, so that I know where to look.
22. As a user, I want her slot to say when her pick for a question isn't marked (she named no option, or two on a
    single choice), so that I read her word there instead of trusting a missing ribbon.
23. As a user, I want a wrong mark to be impossible, so that a loose reading never marks a tile she didn't name.
24. As a screen reader user, I want the tile to say "The Queen's pick", so that the ribbon isn't only colour.

The Queen's failed word

25. As a user, I want a failed word titled "No answer from the Queen", so that I know at once she gave none.
26. As a user, I want the reason in one plain line (no answer in 5 minutes, her session closed, her turn ended in an
    error), so that I know whether to ask again.
27. As a user, I want an incomplete reply titled "The Queen's answer came back incomplete", with what she left out
    and her reply below as she wrote it, so that I can still use it.
28. As a user, I want Ask again (Q) on a failed word, as today.
29. As a maintainer, I want the technical reason in the error log, so that a failure can still be traced.

A worker's task

30. As a user, I want a worker's panel titled by what it was sent to do, so that I know its job.
31. As a user, I want its name and model under the title, so that I can tell two workers of one type apart.
32. As a user, I want "on its agent's model" when the call named none, so that I never see a model guessed.
33. As a user, I want a worker started under Agents on to show that model, since Agents on overrides the call.
34. As a user, I want the work view's row to show the task after the worker's name.
35. As a user, I want a worker's card to say "Research usage lag (general-purpose-2), under <lead>", so that I know
    who asks and for what.
36. As a user, I want the Queen's brief to name what the worker was sent to do, so that her word fits the job.
37. As a user, I want a long description cut at 80 characters and the prompt never shown, so that the panel stays
    short and nothing private leaks into it.
38. As a user, I want two workers of one type started in one message each to show their own task.
39. As a user, I want a worker with no known task to look as today, so that nothing breaks for older sessions.
40. As a user, I want the town to stay wordless, so that the task shows only in the page.

## Implementation Decisions

### What the code does today (read at abeb432)

1. **Door places.** The layout's doorway places (the porch, the step, the rows) are spaced by a typed 0.5 (`APART`
   and the porch's `step`); the captain's cap flares wider than the 0.41 body.
2. **The status line script** keeps per session only its last posted request count in the posted-counts file and
   starts its posting copy only when the count changed.
3. **The usage module** keeps each session's count and script start, takes a reading only from a listed session whose
   known count changed (the first event after a restart only sets the count), and the last reading wins.
4. **The steward's word** fails with a technical reason ("no reply in 5 minutes", "the steward left the list", "the
   steward's turn failed", "the reply lacks Pick, Why") shown as is; a reply missing a part is not kept on the word.
   The card's tiles carry only the agent's green ribbon.
5. **A subagent** is a Character with a name (`general-purpose-2`), a role, `edit` and `station`. Nothing reads the
   lead's Agent call. Spike v1-delegation showed the call's PreToolUse carries `description`, `prompt` and
   `subagent_type`, and its PostToolUse's `tool_response.agentId` equals SubagentStart's `agent_id`.

### 1. Door spacing (ticket 1)

- The six first places are laid at the captain's cap's width in world units plus 0.05 (`DOOR_SPACING`), computed from
  the rig's hat parts at the folk's scale, not typed, so six resting captains fit. It replaces `APART` and the porch's
  `step`; the `rows` are re-laid from that spacing in the same shape (the second row out in front first, then the ends
  of the first).
- Any two figures in the first places stand at least the wider of their own two hats' widths plus 0.05 apart
  (`hatWidth`): a figure takes the first free place of its order that keeps that from everyone already there, so a
  stuck worker in a straw hat (or the implementer's hard hat, a little wider than the cap) skips a place too near
  another. Whoever finds no such place stands in the rows, where figures may overlap.
- The doorway's comment loses "room for five stuck, six resting and a thrower" and says what the strip holds at the
  new spacing. A larger crowd stands in the rows again, each round a little off, as today. No count sign: the town has
  no words.
- Ended sessions' placement keeps its rule with the same pairwise spacing in place of 0.5.
- Beaten: a larger typed number (goes stale with the next hat); shrinking the cap (changes the look the user chose).

### 2. Usage readings decided by their numbers, from any posting session (ticket 2)

- **Post script.** The posted-counts file keeps per session its last posted `requests` and each window as Claude Code
  gave it (`{ requests, five_hour?, seven_day?, at }`, each window `{ used_percentage, resets_at }`), with `at` as
  today. The script posts (and starts its detached copy) when the count or any of those four numbers differs from the
  last posted ones. A window present before and absent now is no
  change (Claude Code drops a window at its reset). An entry with only a count (written by the old script) counts as
  numbers unknown, so it posts once. An idle refresh repeats its numbers, so it costs one Node start and no post:
  ADR 0012's cost promise holds. The 24 h pruning, the atomic write and "a file it can't read counts as empty" stay.
- **Server.** A `StatusLine` event with a non-empty string `session_id` is a usage reading, from any session,
  listed or not (fix A). Each window is taken alone, by its numbers: valid as today (`used_percentage` 0 to 100, a
  `resets_at` in the future), and no further ahead than the window's length and an hour, and then taken when no window is held, or the held one's `resetsAt` is earlier, or the
  same and the new `left` is lower or equal. Taking it sets `at` to now, so two sessions posting the same numbers
  keep the coin's age fresh. `left` stays `Math.round(100 - used)`.
- The count no longer gates a reading. The usage module keeps no per-session memory: the count map, its
  out-of-order check and its expiry go, since a stale or out-of-order post loses by its numbers. A `requests` or
  `funtown.at` that is missing or malformed no longer drops the reading. The server keeps nothing else of an unlisted
  session's post.
- **Timer** (added after first test 1, the user's decision of 2026-12-23). A lead's `--bg` status line
  (`leadSettings` in `server/agents.ts`) and the wrapper `install-hooks` writes into the user's Claude settings carry
  `refreshInterval: 30` (seconds), or the user's own `refreshInterval` when it is a smaller positive number;
  `uninstall-hooks` restores the user's `statusLine` exactly as recorded, with or without their own `refreshInterval`.
  Claude Code then runs the status line every 30 s besides after each request, so a lead that only waits on its agents
  still posts its new numbers. A timer run with nothing new posts nothing, by the post script's rule above. ADR 0012's
  cost line now reads: one short Node run per session every 30 s, and the user's own status line command runs that
  often too.
- The page's coin rules (`usageCoin`: the dash and "reset" badge once `now >= resetsAt`, grey after 30 minutes with
  the age) don't change.
- Beaten: keep the count rule and add a timer (posts nothing new: Claude Code gives numbers only after a response);
  last write wins with fix A alone (a stale repeat from an idle session could move the coin back); a 5-minute age
  chip (decision 02 found no page cause; left out unless asked).

### 3. The Queen's pick on its tile, and her failed word (ticket 3)

- **Her reply's shape** (`steward-card.md`): the Pick part reads "1. Pick: the label of the option you would take,
  as written. On a card of several questions, one line per question under Pick, each `Q<n>: <label>`." The three
  labels stay, so the word's required labels don't change.
- **Reading it** (a pure `picksOf(card, text)` beside the card's brief): the Pick part is the text after the last line
  that starts with `Pick:` (after any list number, quote or Markdown marks; her reply ends with her own three parts, so
  an earlier one is quoted) up to `Why:`. Each question's text is its `Q<n>:` line, or the whole part on a one-question card or a plan. A match is
  an option label, " (Recommended)" dropped, equal to the text after trimming spaces, quotes, backticks and a final
  full stop, case ignored; else the one label the text holds whole, bounded by non-letters and not only inside a longer label it also holds (none or two: no
  match). A multi-select question marks each label the text holds whole. A plan matches Approve or Keep planning. A question
  with no `Q<n>:` line on a card of several gets no match.
- **On the State:** `word.picks?: (number[] | null)[]`, one entry per question in order (a plan has one), each the
  matched option indexes or null; only on a `ready` word of a question or plan card; a permission card gets none.
- **On the card:** each picked tile gets a "Queen's pick" ribbon at its top left in the Queen's purple (#6b4a8a, her slot's `--queen`),
  the agent's green one staying at its top right (on a tile too narrow for both in full, such as a low card's row of
  three, they read "Queen" and "Agent"); the tile is described by the words "The Queen's pick" for screen
  readers. The ribbon never chooses the tile, never moves the current question, and Enter, 1 to 4 and Send are
  unchanged (ADR 0003, amended). Her ready slot adds one line under her word: "Her picks are marked on the options
  with a purple ribbon." when every question matched (one pick: "Her pick is marked on its option with a purple
  ribbon."), and for each question that matched nothing (she named no option, or two on a single choice), "Her pick for
  question <n> isn't marked: read her word." (on a one-question card: "Her pick isn't marked: read her word.").
- **A failed word in plain words.** The steward module writes the plain sentence as the word's `reason` and logs the
  technical one (`server steward`). Titles: "No answer from the Queen"; for an incomplete reply, "The Queen's answer
  came back incomplete". Lines:
  - no reply in 5 minutes: "She didn't answer within 5 minutes."
  - the steward left the list: "Her session closed before she answered."
  - her turn failed: "Her turn ended in an error, so no answer came."
  - her turn ended with no reply to read: "Her turn ended without an answer."
  - a reply missing parts: "She answered, but left out her pick, so nothing is marked on the options. Her reply is
    below as she wrote it." The missing parts are named in plain words: "her pick", "why", "what to check first",
    joined with commas and "and"; "so nothing is marked on the options" only when the pick is missing. The failed
    word keeps the reply's `letter`, and the slot shows it through `LetterById` as a ready word does.
  - then Ask again (Q), as today.
  The page tells the two titles apart by the `letter` on a failed word.
- Beaten: take B (a "Q" seal and a dashed purple outline: reads as focus, and Q is also the key); take C (a purple
  ground and "The Queen would take this": grows each tile by a line and tints it like a chosen tile); a loose match
  (could mark the wrong tile; no mark is the safe failure); the page writing the sentences (two places would own the
  words).

### 4. A worker's task (ticket 4)

- **Source.** The lead's `PostToolUse` on `Agent`: `tool_input.description` and an optional `model`, and
  `tool_response.agentId`, equal to SubagentStart's `agent_id`.
- **Join.** The PostToolUse join alone, because of first test 4: SubagentStarts came reversed against their
  PreToolUses in 4 of 6 rounds, so an order join would put the wrong task on most pairs, while every call's
  PostToolUse came within 6 ms of the SubagentStarts with its `agentId`. The subagent that `agentId` names gets that
  call's task, the panel showing it from then on. A PostToolUse that comes before its SubagentStart is kept for that
  `agentId` and joins when the subagent is first heard; one whose subagent isn't heard within `unlistedMs` is
  dropped, and with its session. The join comes before the stale check, so two calls' PostToolUses arriving in either
  order both join. A ghost agent never takes a call. Every call in the first tests came back `async_launched`; a
  foreground agent (not seen in this version) would show its task only at its end. Until then, no task: it shows as
  today.
- **State.** A subagent's `task?: { description, model? }`: the description on one line (each run of spaces, control
  or format characters one space), cut at 80 characters, never inside one, with an ellipsis (as the phase file's text
  is cut), never the prompt; `model` only when the call names one as one short word (letters, digits, `_ . -`, at most
  40), as written.
- **Page.**
  - The subagent's panel title is the description, with "<name> · on <Model>" under it (the model capitalised), "on
    its agent's model" when the call named none. When the lead has `started.agentsModel` (Agents on forces every
    agent's model), the line names that model.
  - The work view's row shows the description after the name.
  - A subagent's card's who line reads "<description> (<name>) · <project> · under <lead> · waiting ...", in place of
    "<name> (<role>)".
  - With no `task`, everything shows as today.
- **The Queen's brief** adds "Sent to: <description>" after its Who line on a subagent's card.
- The town shows no words (unchanged).
- Beaten: the join by order at SubagentStart (first test 4: the order is not kept); showing the prompt (long, may hold
  anything); a model guessed from the agent definition (Funtown doesn't read Claude's folder).

### 5. ADRs, contracts and words on this branch

With the spec (the spec's commits):

- **ADR 0012** gains an "Amended (fourth stretch)" section: the post script's line (fix B, W10) and the server's
  unlisted-session line (fix A, W6), in decision 08's words.
- **ADR 0003** gains an "Amended (fourth stretch)" section: once asked, her pick is marked on its tile; Enter still
  takes the agent's.
- **CLAUDE.md:** the Event line's StatusLine sentence; `stats.usage`; the Map's status line script and `usage.ts`
  lines (they name the count rule); the AnswerCard line ("her pick marked on its tile with her ribbon"); the Letters
  line narrowed ("the Pick part of the steward's own word on a card is read"); the State's `word` (`picks?`, a failed
  word's `letter`) and a subagent's `task`.
- **GLOSSARY.md:** Queen's pick, Worker's task.

With the tickets: `server/README.md` and `hooks/README.md` (ticket 2; `server/README.md` also tickets 3 and 4), the
CHANGELOG line of each ticket.

No line under "Decisions that bind" changes. Funtown sends nothing new: the post script already posts from every
session, and only to this Mac.

### Taken on recommendation (decision 08, the user's answers of 2026-12-22)

1. One PR, four tickets, smallest first; none blocks another.
2. Fix A in (W6 yes), fix B in (W10 no objection).
3. Fix B ships even if the status line doesn't refresh during subagent work: it still removes the restart loss and the
   last-write race; the first test says which, and the PR says so.
4. Take A for her mark; her picks read from `Q<n>:` lines with exact matching; her ribbon never chooses a tile.
5. No mark on permissions.
6. Plain sentences written by the server, the failed reply shown.
7. The worker join by order at SubagentStart, corrected by `agentId`; the description as written, cut at 80. Changed
   by first test 4: the PostToolUse join alone.
8. Door spacing from the rig's widest hat. Changed in the end review (the build lead's call, 2026-12-23): the first
   places are laid by the captain's cap, and any two figures in them stand at least the wider of their own two hats
   apart, so six resting captains still fit and a wider hat gets its room.
9. The stale house phase file left to specs 2 and the workflow; the 5-minute age chip left out.

### Beyond decision 08, added here

1. A plain line in her slot for a one-question card and for one pick (08 gave only the several-questions wording).
2. The missing parts of an incomplete reply named in plain words, joined (08 gave "left out her pick (or why, or what
   to check first)").
3. A worker's model line names the lead's Agents on model when it has one, since Agents on forces every agent's model.
4. A PostToolUse that arrives before its SubagentStart joins ahead.
5. First test 6 below (the same `resets_at` across sessions), since the numbers rule compares resets.
6. The Map's status line and `usage.ts` lines in CLAUDE.md change with the Event line, since they name the count rule.
7. From the end review: her slot's line for an unmatched question says "isn't marked" (it may have named two options,
   not none); the posted-counts file keeps each window as Claude Code gave it; and the failed word's words gain "Her
   turn ended without an answer." for a turn that ended with no reply to read.

## Testing Decisions

- A good test drives what a user or the State sees: the coin's numbers after posts, the tiles' ribbons, the panel's
  words, the places at a door. No test of a map's contents or of how a call is stored.
- **Seam 1, pure rules** (Vitest; prior art `tests/town/layout.test.ts`, `tests/usage.test.ts`,
  `tests/steward.test.ts`'s brief tests):
  - Layout: every pair of figures in a door's six first places at least the wider of their two hats plus 0.05 apart,
    for every pair of hats that can stand outside; the grid the captain's cap plus 0.05, checked against `hatWidth`,
    and `hatWidth` checked once against a hat of known size; every place on dry ground and its own lot at every lot of
    the ring, and a neighbour's figures at least 0.5 away; a crowd past the first places stands in the rows again, each
    round off. Only the first places keep the spacing: the rows may overlap.
  - Usage: a later reset wins; the same reset with less left wins, with equal left refreshes `at`, with more left
    loses; an earlier reset loses; an unlisted session's reading counts; the first event of a session counts (no
    count needed); a malformed window is skipped alone; a reset in the past is skipped; a fractional
    `used_percentage` rounds as today.
  - `picksOf`: one question exact, quoted, backticked, with " (Recommended)", with a full stop, case; a label held
    whole in a sentence; two labels held: none; a label inside a longer word: none; several questions by `Q<n>:`
    lines, one missing; multi-select; a plan's Approve and Keep planning; no Pick part.
- **Seam 2, the status line script** (Vitest, prior art `tests/status-line.test.ts`): posts on a new count; posts on
  a changed window with the same count; no post when nothing changed; an old-format entry posts once; a window that
  disappears posts nothing.
- **Seam 3, the server over HTTP with the fake `claude`** (Vitest; prior art `tests/steward.test.ts`,
  `tests/server.test.ts`, `tests/stuck.test.ts`):
  - Usage: posts of an unlisted session move `stats.usage`; a restart, then one post: it moves.
  - Word: each failure gives its plain `reason`; an incomplete reply keeps its `letter`; a ready word carries `picks`;
    the error log keeps the technical reason.
  - Task: two Agent calls of one type whose SubagentStarts come in the other order: each subagent's `task` is the
    call its PostToolUse names; a PostToolUse before its SubagentStart; one stamped before the lead's last event; a
    ghost agent takes none; a call with no `model`; a long description cut at 80; a PostToolUse whose subagent never
    starts dropped after `unlistedMs`.
- **Seam 4, the pages** (Playwright; prior art `tests/e2e/queen.spec.ts`, `tests/e2e/cards.spec.ts`,
  `tests/e2e/panel.spec.ts`, `tests/e2e/workview` rows in `phase-list.spec.ts`), only what the others can't catch:
  - a three-question card with a ready word: the purple ribbons on the named tiles, both ribbons on an agreed tile,
    the slot's line; Enter after the arm sends the agent's picks;
  - a failed word: each title and line; the incomplete reply shown with Ask again;
  - a subagent with a task: its panel title and model line, its row, its card's who line.
- **Tests that change because the behaviour does,** and only there: `usage.test.ts` (the count rule goes),
  `status-line.test.ts` (posts on numbers), `queen.spec.ts` and `steward.test.ts` (the failed words), layout tests that
  assert 0.5. Nothing else is loosened.
- Commands: near a change `npx vitest run <file>` and `npx playwright test tests/e2e/<file>`; before the PR,
  `npm test`.

### First tests (decision 08 left them unverified)

Run once by the build lead's agent before the ticket they name, in the livecheck folder with a hidden pty, `--model
haiku` on the subscription login, never the paid API. A result that differs changes the spec before that ticket.

1. **Ticket 2:** does a lead's status line run with changed `rate_limits` while only its subagents work, on the
   installed Claude Code? If not, cause B has no fix inside ADR 0012; the numbers rule still ships, and the PR says so.
   Result (2026-12-22, Claude Code 2.1.355): no, as installed a lead's status line did not run for 5 min 38 s while
   only its agents worked. With `statusLine.refreshInterval` 10 it ran every 10 s and its `rate_limits` changed while
   its request count stayed. So ticket 2 adds a 30 s timer (section 2, Timer); whether a `--bg` session honours it is
   live check 1's.
   (Live check 1 repeats it at length.)
2. **Ticket 2:** a window reset against the dash and "reset" badge: a session open past a reset posts a new window,
   and the coin leaves the dash at that post. Watched when a reset falls inside the build; else noted as not seen.
3. **Ticket 2:** a fractional `used_percentage`, if Claude Code ever sends one: the coin's `left` against `/usage`.
   Noted as not seen if none comes.
4. **Ticket 4:** a lead starts two agents of one type in one message: their SubagentStarts come in the order of
   their PreToolUses. If not, the order join is replaced by the PostToolUse join alone before the ticket, and the
   panel shows the task from that point.
5. **Ticket 4:** an Agent call that names a model carries it as `tool_input.model`, and its words (`sonnet`,
   `haiku`, `opus`). If the field is named otherwise, the ticket reads that one.
6. **Ticket 2:** two sessions report the same `resets_at` for the same window (the measurement's data had both on
   the hour). If they differ by seconds, resets within 60 s count as the same window.

### Live checks (run by an agent in the review stage, never handed to me)

Set up as the spec list says: `$P` = `~/dev/funtown-livecheck` (no added project of the real server; only `.git`
left in it after), a test server on port 4791 (never 4777) with every `FUNTOWN_*` path in a temp `$T`, `$P/.claude/
settings.local.json` carrying `env.FUNTOWN_URL`. Never the real `~/.funtown`, every browser headless, nothing in
front of me. Live `claude` on the subscription login, Haiku where the check allows.

1. **A lead that only waits on its agents.** A lead in `$P` starts two subagents that work about 10 minutes; record
   every `StatusLine` post of the lead. Does it post changed `rate_limits` while only they work? The answer goes in
   the PR, either way, with the coin's frames beside the posts.
2. **A restart.** Restart the test server; the first post after it (from any session, an unlisted one too) moves the
   coin.
3. **The Queen.** A three-question card from a lead in `$P`, Q pressed: ribbons on the right tiles (screenshot),
   Enter still sends the agent's picks (the answers in the hook's output). A word made to fail (the steward stopped
   mid-word): the plain title and line; with a reply missing a part, her reply shown.
4. **Two workers.** A lead starts two `general-purpose` agents in one message, each with its own description and
   model: each panel and row shows its own (screenshots).
5. **A crowded door.** Six resting leads at one door, a headless town screenshot zoomed on the door: no caps touch.

**Teardown:** stop and remove every session started, by id; stop the server, the browser and the ptys by pid; leave
only `.git` in `$P`; copy the posts, the log lines and the screenshots to the review notes, then remove `$T`.

## Out of Scope

- The house's phase file going stale while worktrees write theirs (settled by spec 2, `plan-and-next`, and the
  workflow writing the main checkout's file).
- The coin's age chip after 5 minutes instead of 30.
- A count sign at a crowded door, or words in the town.
- The Queen's mark on permission cards; her word asked by herself (ADR 0003 stands).
- Showing a worker's prompt, or reading its agent definition for its model.
- Any change to the page's coin rules.

## Further Notes

- **After the merge** `npm run install-server` (it reinstalls the hooks, so the new post script runs). The app needs
  no rebuild: nothing it carries changes.
- An unlisted session's posts were already sent to the server; fix A only stops throwing their numbers away.
- Planning: `.scratch/fourth-stretch/` (spec-list.md spec 1, G0 and W6, W9, W10; decisions/08 whole with the review
  fixes; decisions/02 and research/usage-coins-lag.md; review-2026-12-21.md finding 11; assets/08-take-a.png and
  08-failed-word.png).
- Ticket order: (1) door spacing; (2) usage readings by their numbers, from any posting session; (3) the Queen's pick
  and her failed word; (4) a worker's task. None blocks another. Each adds its own README and CHANGELOG lines.
