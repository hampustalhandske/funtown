# The stats panel

Status: ready-for-agent
Serves: GOAL.md, "Glance: ... A small panel in the corner, like a game's resource bar, shows the
numbers worth knowing: usage left this week and in the current five-hour window, ... PRs merged
today and in total", and "the town never looks calm when it doesn't know". Tokens spent and open
issues, the panel's other two numbers, come later.

## Problem Statement

I can't see from the town how much of my Claude usage is left, or what got merged. To find out how
much is left I open a Claude session and type `/usage`. To find out what merged I open GitHub, one
project at a time. So I start work I can't finish in this window, and a good day's merges go by
unseen.

A number in the corner can also mislead me. If GitHub can't be reached, or no lead has replied for
hours, an old number that looks fresh is worse than none.

## Solution

Three round clay coins stand in the town's top-left corner, smaller cousins of the icon buttons:

1. **A parcel:** my PRs merged today, and a smaller number for all of them.
2. **An hourglass:** the share of the five-hour **usage window** left, with a ring round the coin
   that empties as I work.
3. **A calendar:** the same for the week.

The coins carry numbers and no words, so "no visible words on the town" holds. Words (what the
number is, when the window resets, when it was read and why it is old) show only in a small card
when I hover over a coin or focus it.

A number Funtown isn't sure of is grey, never in the fresh ink:

- one never read is a dash;
- an **old number** stays, grey, with a small clock and its age;
- a window that has reset is a dash with a reset badge until the next reply brings a new reading.

Under 15% left, a usage coin turns amber. Nothing on the panel is red and nothing moves.

The PR numbers come from `gh pr list`, asked every 10 minutes. Usage comes from the **status line**
(the line Claude Code draws under a session by running a command) of the leads Funtown starts. A
small script Funtown ships takes the two windows and the request count from Claude Code's input and
hands them to the local server. My own Claude settings are never changed for this. If I name my own
status line command, the script runs it, so I still see my line when I attach.

## User Stories

**Reading the panel**

1. As a user, I want to see how many of my PRs merged today, so that I can feel the day's progress.
2. As a user, I want to see how many of my PRs have merged in all, so that the total grows with the
   town.
3. As a user, I want the PR numbers to cover every project in the town, so that I don't add them up
   myself.
4. As a user, I want a PR counted once when two of my folders are checkouts of the same repo, so
   that the number is true.
5. As a user, I want only my own PRs counted, so that Dependabot's don't inflate the number.
6. As a user, I want "today" to start at my local midnight, so that it matches my day.
7. As a user, I want to see how much of the five-hour window is left, so that I know whether to
   start something big.
8. As a user, I want to see how much of the week is left, so that I can pace my week.
9. As a user, I want usage shown as what is left, not what is used, so that it reads like a game's
   resource.
10. As a user, I want a ring round each usage coin to show the share left, so that I can read it
    without the number.
11. As a user, I want each coin's picture to tell me which number it is, so that it needs no label.
12. As a user, I want a usage coin to turn amber under 15% left, so that I notice before I run out.

**The card**

13. As a user, I want to hover over a coin and read what its number means, so that I can learn the
    pictures.
14. As a user, I want the five-hour card to give the reset's clock time and how long that is from
    now, so that I can decide whether to wait.
15. As a user, I want the week's card to give the reset's day and time, so that I can plan ahead.
16. As a user, I want each card to say when its number was read, so that I can judge it.
17. As a user, I want a low window's card to say "Running low", so that amber has words too.
18. As a keyboard user, I want to reach each coin with Tab and see its card, so that I don't need a
    mouse.
19. As a screen reader user, I want each coin to have the same sentences as its card, so that I
    know what sighted users know.

**When Funtown isn't sure**

20. As a user, I want a number that has never been read to be a dash, so that I don't take it for
    zero.
21. As a user, I want a PR coin with no reading, because GitHub can't be read, to show a
    crossed-out cloud, so that I know the problem is the connection to GitHub.
22. As a user, I want the PR card to say why GitHub couldn't be read, in gh's words, so that I can
    fix it.
23. As a user, I want a PR number older than 25 minutes to be grey with its age, so that I don't
    trust it as fresh.
24. As a user, I want a usage number older than 30 minutes to be grey with its age, so that I don't
    plan on an old number.
25. As a user, I want today's PR number to become a dash, not yesterday's count, when GitHub can't
    be read across midnight, so that yesterday's merges never look like today's.
26. As a user, I want a window that has reset to show a dash, a reset badge and its reset time, so
    that I know the old number is gone.
27. As a user, I want Funtown not to guess "100% left" after a reset, so that use outside Funtown
    doesn't make it wrong.
28. As a user, I want an idle lead that runs its status line again without a new reply to leave the
    numbers and their age alone, so that an old number never looks fresh.
29. As a user, I want the newest reply from any lead to win, so that I see the latest reading.
30. As a user, I want usage to show as not known after Funtown restarts, until a lead's reply
    brings a reading Funtown can trust, so that an old number never comes back as new.
31. As a user, I want the PR numbers to stay a dash until every project has been read once, so that
    a part of the total never looks like all of it.
32. As a user, I want numbers to keep ageing while the page has lost the server, so that they go
    grey on time.

**Keeping quiet**

33. As a user, I want the panel never to move, flash or count up, so that it never competes with
    the loud thing.
34. As a user, I want no red on the panel, so that red keeps meaning a burning house.
35. As a user, I want the panel to dim a little at night, so that it belongs to the town.
36. As a user, I want the panel and the icon buttons not to overlap in a narrow window, so that I
    can use both.
37. As a user, I want the panel only over the town, not in a classroom or the work view, so that
    it stays a glance and not a dashboard.
38. As a keyboard user, I want a focused row of the hidden town list to show over the coins, so
    that I can see where I am.

**Where usage comes from**

39. As a user, I want my own Claude settings left as they are, so that Funtown doesn't change my
    other sessions.
40. As a user, I want to name my own status line command, so that I still see my line when I attach
    to a lead.
41. As a user, I want my command to get Claude Code's input unchanged and its output shown as it
    is, so that my line looks the same in a lead.
42. As a user, I want the status line to be empty until I name a command, so that Funtown adds
    nothing of its own.
43. As a user, I want my line to show and no session to break when Funtown is off or slow, so that
    the script never gets in my way.
44. As a user, I want only the session id, the two windows, the request count and the time the
    script started to leave the script, so that the paths, costs and names in Claude Code's input go
    nowhere.
45. As a user, I want only sessions Funtown shows to count, so that "sessions only in listed
    projects" still holds.

## Implementation Decisions

**The merged PR numbers**

- For each house whose PRs are polled today (never the steward's), the server runs
  `gh pr list --state merged --author @me --limit 1000 --json mergedAt,url`, once when it first
  sees the house and then every 10 minutes. It runs without a shell, with the house's folder as its
  working folder, a 30 s timeout and the same abort on close as the open-PR list. It is still only
  `pr list`, so "`gh` only `pr list`" holds. The interval is a server option, as the open list's is.
- `url` is asked for so that a PR two houses share is counted once. Adding up the houses beat
  nothing else and was simpler, but two checkouts of one repo would count each PR twice. The user
  chose this on 2026-11-30.
- A failed call keeps that house's last list and logs once until the call works again, under its
  own step `merged`, so it can't hide or repeat an open-list failure. gh's "no GitHub repo" answers
  count as a good, empty list, as they do for open PRs; the two calls share that rule. Output that
  isn't a list of `{ mergedAt, url }`, with a real date and a string, is a failure. A failed call is
  tried again at the next 10-minute turn, not sooner, to save GitHub's hourly budget.
- A house that goes away takes its list and its failure with it, and an answer that arrives after
  that is dropped.
- `today` is worked out when the State is made, from the kept merge times and the server's local
  midnight, so it rolls over without a new call. Both programs run on the same Mac, so they share
  a time zone.
- gh lists at most 1,000 PRs per house. Past that the total stops growing. This is a known limit
  and isn't shown.

**The State**

- The Town gains `stats`, always present:

  ```ts
  stats: {
    prs: { today?: number; total?: number; at?: number; error?: string };
    usage: { fiveHour?: UsageWindow; sevenDay?: UsageWindow };
  }
  type UsageWindow = { left: number; resetsAt: number; at: number };
  ```

- Every time in it is in milliseconds, like every other time in the State. Claude Code's
  `resets_at` is in seconds, so the server converts it.
- `prs.today`, `prs.total` and `prs.at` come together, and only when there is at least one polled
  house and every one has been read at least once. `at` is the oldest of the houses' last good
  reads, since a sum is only as fresh as its oldest part. Until then all three are absent: part of
  a sum shown as the whole would be wrong. The cost is that one project gh can never read keeps
  the coin a dash; its card names that project.
- `prs.error` is present while any polled house's last try failed. It is the first such house's
  project name and the first line of gh's error, "funtown: error connecting to api.github.com".
- `left` is 100 minus Claude Code's `used_percentage`, rounded to a whole number and kept between
  0 and 100. `at` is the server's clock when it took the reading.
- A window is absent until it is first read. After `resetsAt` passes it stays in the State, and
  **the page** judges that it has reset. Until now the plan was for the server to drop it at its
  reset, but then the page couldn't tell "reset" from "never read", and the chosen look shows both.
  Keeping it also needs no timer on the server. The user chose this on 2026-11-30.
- Nothing is stored across a restart. Saving the numbers was weighed; it would add a file for
  numbers the next reply brings back.

**The status line event**

- `POST /events` also takes
  `{ hook_event_name: "StatusLine", session_id, rate_limits, requests, funtown: { at } }`:
  - `rate_limits` is only `five_hour` and `seven_day`, each `{ used_percentage, resets_at }`, as
    Claude Code gives them; absent when Claude Code gives none;
  - `requests` is Claude Code's `prompt_cache.requests`, the number of API requests recorded for
    the session's main conversation; absent before the first one;
  - `funtown.at` is the time the script started, in milliseconds, as on a hook event. Two posts can
    arrive in the wrong order, and an older one would count as a reading and let a re-run of the
    newer one count too. So an event older than its session's last one is ignored. The user chose
    this on 2026-11-30.

  Reusing `/events` keeps its rule of refusing any `Origin` and adds no route.
- This event never reaches the town's event reducer, the holds or the steward. A status line run
  says nothing about what a lead is doing: in the reducer it would count as news from the lead and
  could undo a turn that ended.
- **What counts as a reading.** Claude Code also runs the status line when no reply has come: at
  the start of a session, when a window resets, when the permission mode changes, when the prompt
  cache expires. Those runs can repeat the session's last known numbers; in the live test on
  2026-11-20 an idle lead repeated its weekly number this way. So the server keeps each session's
  last `requests`, with an absent count kept as 0, and takes an event's windows only when:
  1. the session is a listed lead;
  2. the server already had a count for that session;
  3. the new count is different from it. It needn't be higher, since a resumed session may start
     its count again.
  The first event from a session only sets its starting count. A new lead's start event (no
  requests yet) does that before its first reply, so that reply counts. After a server restart, a
  running lead's first event only sets the starting count, and its next reply counts.
- The count is kept for sessions not listed yet too, since a new lead's start event usually comes
  before the 2 s poll lists it. A count for a session that isn't listed is forgotten once its last
  event is older than the time unlisted hook data is kept (10 s). An event from a session that
  isn't listed only updates its count, and its windows are dropped. Once the session is listed, its
  next reply counts, while a re-run of the dropped reply doesn't.
- An event that counts replaces each window it carries, all with the same `at`, so the newest
  counted reading wins. A window it doesn't carry stays as it was, because Claude Code leaves out a
  window that has reset.
- A window is ignored when `used_percentage` isn't a finite number from 0 to 100, when `resets_at`
  isn't a finite number above 0 that a date can hold, or when `resets_at` has already passed. The
  other window still counts. An event with no string `session_id`, with a `requests` that isn't a
  whole number of 0 or more, or with a `funtown.at` that isn't a finite number, is ignored. All of these answer 204, like other ignored events.
- Two other ways to spot a re-run were weighed. Using Funtown's own hook events needs two
  processes' messages to arrive in order, so real replies would be missed. Trusting every run lets
  an idle lead mark an hours-old number as fresh. The user chose the request count on 2026-11-30.

**The status line script**

- `hooks/` gains the script. It reads Claude Code's input from stdin, then does two things at the
  same time:
  1. It posts the event to the server, at the URL the hooks use, with the hooks' 800 ms deadline,
     counted from the script's start. Only the fields above leave the script. A refused connection (Funtown is off) is not logged;
     any other failure writes one line to the error log with source `hook` and step `status line`.
     This is the hooks' rule.
  2. If it was given a command, it runs that command with exactly the bytes it read. The command's
     stdout goes straight through and the script exits with its exit code, because Claude Code
     blanks the line on a non-zero exit, as it would for the user's command alone. A command still
     running after 5 s is killed. One that can't start or is killed writes one log line, and the
     script exits 0.
  Without a command it prints nothing and exits 0. Input that isn't JSON still goes to the command
  unchanged; only the post is skipped, with one log line. The command's result never depends on
  the post.
- The user's command gets the script's environment without the `CLAUDE*` (except
  `CLAUDE_CONFIG_DIR`) and `AI_AGENT` variables, by the rule the server uses for the children it
  starts. That way a `claude` it starts doesn't act as part of the lead.
- The command comes from `FUNTOWN_STATUSLINE`, read when the server starts. Like every other
  Funtown setting it is an environment variable. It is split at spaces into a program and its
  arguments, and no shell is started, because "the one shell Funtown starts is the Shell tab's"
  binds. Running it through `sh -c` would allow quotes and pipes but would be a second shell. A
  command that needs them can be put in a script of its own. Empty or only spaces means none.
- The server puts the words into the lead's `statusLine.command` after the script's path, each as
  one single-quoted shell word, as the hook installer quotes its paths. Claude Code runs that
  string in its own shell, so the quoting is what keeps a word from being read as shell code. This
  beat having the script read the variable itself: nothing shows that a background session passes
  the server's variables on to its status line. A lead keeps the command it started with, so a
  change applies to leads started after the server restarts.

**How leads start**

- The settings Funtown passes with `claude --bg` gain
  `statusLine: { type: "command", command: "node '<script>' ..." }` beside
  `worktree.bgIsolation: "none"`. The steward starts through the same call, so she reports usage
  too. Runs (`--bg <prompt>`) get no `--settings` and stay as they are. Leads started before this
  ships don't report until they are started again.
- `--settings` replaces the user's own `statusLine` for that session only. The user's settings are
  never read or written for this. Putting the script in the user's own settings would keep usage
  always fresh, but Funtown would have to write them and know the status line command that is
  there now. The user chose the leads only.

**The panel in the page**

- One pure module turns `stats` and the page's clock into what each coin shows: its state (fresh,
  old, unknown, reset), its numbers, its age, whether it is low, and its card's sentences. One
  component draws that, on the town page only. The page's existing 5 s clock moves the ages, and
  no new timer is added. Working the states out in the page beat the server sending them, since
  the server would need timers and the states would stop changing when the page loses it.
- The rules, each limit one constant:
  - **PRs:** unknown when `total` is absent. Old when `at` is more than 25 minutes ago (two
    10-minute tries missed, and some slack). When it is old and `at` is before today's local
    midnight, today's number is a dash and the total stays, grey. The crossed-out cloud shows when
    it is unknown and there is an `error`.
  - **Usage:** unknown when the window is absent. **Reset** from the moment `resetsAt` arrives,
    which wins over old. Old when `at` is more than 30 minutes ago. **Low** when `left` is under
    15 and the number is fresh; an old number is only grey, so amber always means a reading
    Funtown trusts.
  These limits, "left" and amber under 15% were never reviewed by the user. They are the planning
  defaults, and cheap to change.
- The ages read "52 min", and from an hour "2 h", as in the chosen look.
- The card's sentences, with times in the local 24-hour clock:
  - PRs: "3 of your PRs merged today, 128 in all." then "Read 12:56, 4 min ago. Checked every 10
    minutes." When old: "Old: read 12:08, 52 min ago." With today's number a dash: "128 of your
    PRs merged in all; today's are not known." When unknown: "PRs merged: not known yet." Whenever
    there is an `error`, it adds "Couldn't read <error>." as the last sentence.
  - Usage: "41% left in this five-hour window." (or "this week.") plus " Running low." when low,
    then "Resets at 16:40, in 3 h 40 min." (the week: "Resets Monday at 09:00."), then "From a
    lead's reply at 12:54, 6 min ago." When old: "Old: from a lead's reply at 10:55, 2 h 5 min
    ago. No newer reading since." The sketch said "No lead has replied since", which Funtown can't
    know: after a restart it passes over one reply on purpose.
  - Unknown: "Usage left in this five-hour window: not known yet." then "It arrives with a reply
    from a lead that Funtown started."
  - Reset: "The five-hour window reset at 12:38." (the week: "The week's window reset Monday at
    09:00.") then "How much is left shows after a lead's next reply."
- **The look** is the chosen sketch, S2 Coins. Its sizes, shapes and colours are carried over and
  its icons are drawn in our own strokes:
  - a column at the left edge, 16 px from the top and the left, with a 10 px gap. Each coin is
    46 px, paper with a 2.5 px ink edge and the icon buttons' hard shadow. A paper tag tucked under
    its right edge holds the number;
  - on the parcel's tag, today's number, a thin divider, then a small stack of crates with the
    total;
  - the ring is green (`#4f9a8b`), or amber (`#d39a2c`) when low, with the low number in a darker
    amber (`#8a5a0c`). An old coin has grey paper (`#ece7e0`), grey icon and number (`#8d8592`),
    and a dashed grey ring. The total and its crates turn that grey too, and an old coin's age is
    `#6d6573`. At 0% left there is no ring. An unknown or reset coin has no ring fill and a dotted outline;
  - the card opens to the coin's right, 260 px wide;
  - the parcel's string is tan, not red.
- The panel dims (brightness 0.86, saturation 0.9) when the town's own clock light says night. It
  has no animation or transition.
- Under 600 px wide, the panel moves below the row of icon buttons, and its cards stay inside the
  window. In a wider window where the first coin's card could reach the icon buttons, the card opens
  lower, clear of them. Panes, the terminal sheet and Morning draw over it. A focused row of the hidden town list
  draws over the coins, but under Morning and the icon buttons.
- Each coin can be focused, and its name for screen readers is all its card's sentences. A coin
  does nothing when clicked, takes no key of its own and adds no layer, so every key in the key
  sheet works as today while one is focused. The card shows on hover or keyboard focus only, with
  no state to close, so a click never keeps it open.

**Contracts and docs that change, with this spec**

- CLAUDE.md, Event: add "a lead's status line posts `{ hook_event_name: "StatusLine", session_id,
  rate_limits, requests, funtown: { at } }`, which never reaches the reducer, is ignored when it is
  older than its session's last one, and counts as a usage reading only from a listed lead whose
  `requests` changed".
- CLAUDE.md, State: add "the Town has `stats`: `prs` (`today`, `total`, `at`: the oldest house's
  last good read, all absent until every polled house is read once; `error` while a house's last
  try failed) and `usage` (`fiveHour`, `sevenDay`: `left`, `resetsAt`, `at`, absent until read and
  kept after a reset, which the page judges)".
- CLAUDE.md, Workflow: add "merged PRs, each counted once by its link, from `gh pr list --state
  merged --author @me --limit 1000 --json mergedAt,url` every 10 minutes".
- CLAUDE.md, `claude`: the settings of a lead's `--bg` are `bgIsolation: "none"` and `statusLine`,
  which is Funtown's script followed by the words of `FUNTOWN_STATUSLINE`.
- CLAUDE.md, Env: add `STATUSLINE` (the user's status line command, split at spaces, no shell).
- CLAUDE.md, the Map: `hooks/` gains the script; `server/` and `web/` gain their new modules. "No
  visible words on the town" stays as it is, and the panel is numbers only.
- "Decisions that bind" does not change.
- ADR 0009, "Usage comes only from Funtown's own leads": why the panel can say "not known" while I
  work in a terminal, the alternative (the script in the user's own settings), and the cost.
- GLOSSARY.md gains: stats panel, usage window, reading, old number.
- README.md: the Privacy part gains the second `gh pr list` and the status line script (what it
  sends, and only to this Mac), and the README says how to set `FUNTOWN_STATUSLINE`.
- CHANGELOG.md gets its lines, as usual.

## Testing Decisions

- **A good test** checks what the user or the next program sees: the State a page gets, the
  arguments `claude` and `gh` get, what the script prints and posts, the numbers and sentences on
  the page. It never checks component state or class names that carry no meaning. Each test names
  the break it catches. Time goes through Vitest's or Playwright's clock, or as the `now` a pure
  function takes; short intervals come from the server's own options, never from a real 10-minute
  wait.
- **Three seams, all existing**, agreed with the user on 2026-11-30:
  1. **The server, in Vitest, over HTTP**, with the real server and the fake `claude`, which is
     also `gh`, **plus the script run as a child process**, as the hook tests run theirs. It
     covers:
     - merged PRs: the exact call; today from local midnight; the total over houses; a PR in two
       houses counted once; no numbers until every house is read; `at` as the oldest read; a failed
       call keeping the numbers and `at`, setting `error` and logging once; `error` gone once gh
       works; "no GitHub" as a good, empty list; a malformed list as a failure; a removed project's
       PRs leaving the sum; the steward's house not asked; no new try before the interval;
     - readings: a new lead's start event and then its first reply counting, with the start event
       sent before the lead is listed; the same count changing nothing, not even `at`; a lower
       count counting; an event older than the session's last one changing nothing, not even the
       count; the first event after a restart only setting the starting count; an
       unlisted session never counting, and once it is listed its next reply counting but not a
       re-run; the newest reading winning across leads; a missing window staying; each invalid value ignored without
       losing the other window; a window that has already reset ignored; seconds turned into
       milliseconds; an `Origin` refused;
     - a StatusLine event leaving a lead's stage, an ended turn, its cards and its letters as they
       were;
     - start settings: a lead and the steward get `statusLine` and `bgIsolation`; a run gets
       neither; `FUNTOWN_STATUSLINE` words with a quote, `$(...)` and `;` each stay one literal
       word when a shell reads the command;
     - the script: posts only the allowed fields; prints nothing without a command; gives the
       command the exact bytes and passes on its output and exit code; hides the `CLAUDE*`
       variables; still prints the line when the server is off (and logs nothing), when it hangs
       and when the input isn't JSON; a command that can't start, or runs past 5 s, writes one log
       line and exits 0.
     The fake gh answers `--state merged` from a list of its own and records those calls apart from
     the open-list calls, so the tests that pin the open call stay as they are.
  2. **The page's pure functions, in Vitest**, like the Glance tests: both sides of each limit (25
     minutes, 30 minutes, 15%, the reset moment), reset over old, old never low, midnight with a
     fresh reading and with an old one, every card's sentences, and the age words.
  3. **The town page, in Playwright** (one spec file at a time) on a stubbed state stream under
     Playwright's clock, like the fog spec: each of the sketch's six states (all known, PRs
     unreadable, no usage yet, window reset, old numbers, running low); no words outside the cards;
     a card on hover and on focus, and its sentences as the coin's name; a fresh number turning
     old while the page has lost the server; no coins in a classroom or the work view; no overlap
     with the icon buttons and no sideways scroll at 390 px; a focused town-list row over the
     coins; Space still walking the urgency list with a coin focused. The shared town fixture gains
     an empty `stats`, so the other specs' towns stay valid.
- **Prior art:** the PR, server, endpoint, steward, hook and main tests (server); the Glance tests
  (pure); the fog, glance and village specs (page).
- **Live checks, not tests.** They use the real `claude`, so each needs the user's go, and they run
  one at a time at the end:
  - a lead started from Funtown: its first reply brings both windows; `requests` goes up with a
    reply and stays the same on a run with no reply, such as a permission mode change. If it
    doesn't hold, stop and ask, since the age rule rests on it;
  - whether the windows are the account's: two leads that reply close together report the same
    resets, and shares that agree;
  - an attached lead's status line is empty without `FUNTOWN_STATUSLINE`, and shows the named
    command's output with it;
  - leads start when the server runs without `CLAUDE_CONFIG_DIR` set by hand. Setting it by hand
    got leads refused as untrusted on 2026-11-20;
  - the real `gh` merged call in one project, checked against GitHub's own count.
- **Commands:** `npm test` (lint, build, Vitest, Playwright), and Playwright one spec at a time.

## Out of Scope

- Tokens spent (it needs telemetry switched on in every session) and open issues (it needs another
  `gh` command than `pr list`).
- The script in the user's own Claude settings, and usage from sessions Funtown didn't start
  (runs included).
- Cost in dollars, how full a session's context is, and usage history.
- Saving the numbers across a restart.
- Per-project numbers, or any list or chart of them.
- Sounds, toasts or an entry in the urgency list for low usage.
- Totals past 1,000 merged PRs in one house.
- Quotes, pipes or variables in `FUNTOWN_STATUSLINE`.
- Changes to the `workflow` plugin's own status line.

## Further Notes

- The planning notes this spec builds on are in the local planning folder and untracked: the stats
  panel, whether the status line runs in a background session, usage and token numbers, what gh can
  tell about a PR, and the spec list (spec 5, its gate, disagreement 5). The chosen sketch is S2
  Coins.
- **The user confirmed** in the review on 2026-11-20: S2 Coins; numbers only, with words on hover;
  the data and its event; merged PRs every 10 minutes; usage only through the settings of leads
  Funtown starts; a status line command the user names, with nothing printed until then. **On
  2026-11-30** they confirmed three changes to that plan (`requests` on the event, a reset window
  staying in the State, `url` in the merged call) and the three test seams. After the end review,
  also on 2026-11-30, they approved `funtown.at` on the event, kept the sketch's grey for old
  numbers (2.89:1, under WCAG's 4.5:1), and chose `#6d6573` for an old coin's age (4.54:1).
- **Decided while writing, not reviewed by the user:** the PR numbers stay a dash until every
  project is read; `stats` is always present and `prs.today`, `total` and `at` are optional; the
  command is split at spaces with no shell; the steward reports too; the panel isn't drawn in a
  classroom or the work view; an old number is never amber. From the end review: the card opening
  lower near the icon buttons, and only on hover or keyboard focus; the focused town-list row
  under Morning and the icon buttons; no ring at 0%; a reset time no date can hold being invalid.
- The documentation of `prompt_cache.requests` says it counts the main conversation's API requests
  this session. It doesn't say that the count changes with every reply that brings new
  `rate_limits`, and the live test on 2026-11-20 recorded the field without watching it change.
  Hence the live check.
- **Risky parts:** that count; Claude Code's status line input changing shape in an update (the
  windows then go old and grey, never wrong); a lead's status line being empty until a command is
  named; GitHub's hourly budget (about 11% for all of Funtown's calls at four projects, an
  estimate).
- This spec changes what `npm start` serves from the main checkout. On 2026-11-30 the local notes
  showed no sign that the five-day test had started.
