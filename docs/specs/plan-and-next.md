# The phase file says the plan and the next step

Status: ready-for-agent
Serves: GOAL.md's "One glance tells you what needs you, what's burning and where each project is heading", the Yard's
"the short list of next steps your workflow keeps", and "Every project tells Funtown what to show ... in one small,
standard form that Funtown reads directly, so showing a project never needs AI or costs tokens".

Gate: G0 of the fourth stretch's spec list. Spec 1 (`stretch4-fixes`) merged as #70 and the background server was
started after it (2026-12-24 05:09). W7 answered: spec states are trusted from the file. Claude Code 2.1.358, workflow
plugin 1.4.0 (the writer this spec reads). Answered by me on 2026-12-25: the plain list's lines as take B (V1), a
finished session made quiet in the work view, and three keyboard traps fixed, all in this spec's PR.

## Problem Statement

When I walk into a house I want to know where its project stands and what to press next. On 2026-12-19 the What next
pane listed my recipes with no pick and an empty blank I had to type, although the project knew both answers. Counted
on 2026-12-25: 2 of the 22 sessions in my projects since 12-10 were started from Funtown (from Claude Code's own
session list), and the app's log of opens says I have it in front of me for a median of 11 seconds at a time. On a
test server the same day, starting the step a phase file had already named and filled took 39 keys and 3 decisions;
picked and filled it is 3 keys. Whatever tells me the next step has to be there already when I look.

The project can say it now. The workflow tool writes two new fields into the phase file: `plan`, the specs of the
stretch in order with each one's state, and `next`, the label of one of my recipes with one-word values for its
blanks. Funtown's own phase file holds them today: six specs, the first merged, and the next step "Write the spec"
with `spec` = `plan-and-next` and `effort` = `fourth-stretch`. Funtown reads none of it. What next still lists three
recipes that "fit" the phase, with both blanks empty.

Four more things stand in the way:

- A phase file written by `workflow plan` before any `workflow phase` has a plan and a next step and no `phase`.
  Funtown calls that file unreadable, logs it, and says "no phase file" on the house.
- The phase file sits in the project's folder, and a project can be a repo I cloned. What `plan` and `next` say must
  never reach a prompt as anything but one short word each, and every text Funtown keeps from the file should be one
  short line.
- After I merge a PR, Funtown asks GitHub for the merged ones only every 10 minutes, so the moment I look for "what
  now" it still shows the old count and knows nothing of the merge.
- Funtown has to read the plan and the next step from one file per house and no other, or two worktrees' plans
  would take turns. The workflow now writes the main checkout's file from any worktree (a build in a worktree used
  to write only its own, so the house kept an old one: 9 days on 2026-12-19).

Around the place the new lines go, a walk-through with real sessions on 2026-12-25 found two things I chose to fix in
this PR:

- **The work view paints a finished session as an alarm.** A lead whose turn only ended gets a red border, a pink
  row and "needs you: turn ended", the look of a real question, and its house turns red, while a house that is
  really burning keeps a calm border. In my real town 4 of the 6 rows under "Needs you" were such leads, one
  finished 28 hours before. The Queen's resting session stood first in that list, and a message meant for a lead
  went to her. The town already shows all of them calm; a quiet "next:" line in a red house would lose to the red.
- **Three keyboard traps.** After I send a reply, the keyboard stays in the reply box, so the next card's Enter and
  1 to 4 go into the box (4 of 4 times), nothing says why, and Send still shows its Enter cap. After New session by
  mouse, what I type acts on the page: the "l" of "hello" flipped to the town and the new session was lost from view
  (2 of 2). On a card with several questions that the agent picked answers for, the keys reach only the first.

## Solution

Funtown reads `plan` and `next` from the house folder's own phase file, checks every part, and puts what passed on the
State (the picture of the town the server sends its pages), where the pane, the plan's key and carry on will read it
in the specs that follow.

- **The plan.** A name and 1 to 24 specs in order, each with a name and, when given, a slug and one of six states:
  not written, spec written, building, PR open, merged, dropped. The current spec is worked out, never written: the
  first one that is not merged or dropped. The plan is done when none is left.
- **The next step.** The label of a recipe, up to 8 short values for its blanks, and one line of why. A short value
  is one word of letters, digits, `.`, `_` and `-`, at most 64 characters, so it is never an option, a path or text
  with spaces. A blank whose value isn't one is left out and named, so a later screen can say why its field is empty.
- **Only the house's own file.** A worktree's or a subfolder's phase file never gives a plan or a next step, and a
  lead's own phase never carries them.
- **A plan without a phase.** A file that holds a plan or a next step and no `phase` gives the house its plan and
  next step. For the house's phase and a lead's own phase it counts as no phase file, so the board's trail keeps
  following a build in a worktree exactly as today.
- **A small, plain file, opened once.** The kind, the size, the time and the text of a phase file all come from one
  open of it, and it is read only when it is a regular file, not a link, of at most 64 KB. Anything else counts as
  no phase file.
- **One short line each.** Every text Funtown keeps from a phase file, the old ones too (the phase, the note, each
  step, the goal, the spec, the summary, the newest parked idea), is one line of at most 200 characters.
- **What was dropped is said, briefly.** A part that breaks a rule is left out alone, the rest of the file stays, and
  the error log gets one line per file and change that names the parts by their place, never by the file's own text.
- **The newest merged PR.** Each house carries its newest merged PR: number, title, link and when. When an open PR
  leaves a house's list, its merged PRs are asked again, and once more if the answer doesn't hold that PR yet, so a
  merge shows within a minute or two, on the stats coin too.
- **"No phase file" stays true.** The plain list's grey badge and the pressed board's sentence say it only for a
  house with no phase, no plan and no next step.
- **The plain list says it.** In the work view, a house with a plan shows one plan line
  ("fourth-stretch spec 2 of 6 · The phase file says the plan and the next step · not written") and a house with a
  next step one more, as a line from the file like its goal ("next: Write the spec · plan-and-next ·
  fourth-stretch"). While the plan is fresh and unfinished, its line stands where the summary or note stood, and the
  summary, the note and the spec line leave the heading.
- **Red means it needs me.** In the work view a row, its house and the "Needs you" box are red only for what the
  urgency list (the one order of what waits, which Space walks) ranks as loud: an ask, a stuck session, a burning
  house. A lead that finished reads grey, "finished 5m ago". The Queen is in the list only when she asks or is
  stuck.
- **The keys go where I look.** A sent reply gives the keyboard back to the page, so the next card takes Enter and
  1 to 4. Send shows its Enter cap only while Enter would send. What I type after New session goes to the new lead
  whether I clicked or pressed. On a card with several questions each choice moves on to the next question.

Nothing changes in the look of the town or in What next.

This spec starts nothing and sends nothing new. No value of `plan` or `next` reaches `claude` here: they are read,
checked and shown.

## User Stories

The plan

1. As a user, I want Funtown to read the plan my project wrote into its phase file, so that where the stretch stands
   comes from the project and not from my memory.
2. As a user, I want each spec of the plan to carry its name and its state in the project's own word, so that I can
   see which are done, which is in work and which are still to come.
3. As a user, I want the six states to be not written, spec written, building, PR open, merged and dropped, so that
   every stage of a spec has one plain word.
4. As a user, I want the current spec worked out as the first one not merged or dropped, so that a written pointer
   can never disagree with the states.
5. As a user, I want the plan to count as done only when every spec is merged or dropped, so that nothing later
   treats an unfinished stretch as finished.
6. As a user, I want a spec with a state Funtown doesn't know to stay in the plan with no state, and to count as not
   done, so that a newer workflow's word never hides a spec or ends a plan early, even if the place shown is then
   behind.
7. As a user, I want a spec with a bad slug to keep its name and state, so that one wrong field doesn't cost me the
   line.
8. As a user, I want a spec's name over 200 characters cut, not dropped, so that a long title still holds its place.
9. As a user, I want a plan with an entry that has no name dropped whole, so that Funtown never shows "spec 2 of 5"
   or "done" for a plan that really has six specs.
10. As a user, I want a plan with no specs, or more than 24, dropped whole, so that the list stays something I can
    read.
11. As a user, I want a plan's name, a spec's name and the why line each shown as one line, with line ends and
    unseen characters turned into a space, so that text from a file can't break or disguise a line on my screen.
12. As a user with another workflow, I want a plan named with spaces ("Q1 launch") and specs with no slug or state to
    be read, so that Funtown needs no particular workflow to show a plan.
13. As a user, I want two specs that share a slug both kept, so that Funtown never drops a spec over a field it
    doesn't key by.

The next step

14. As a user, I want Funtown to read the next step my project named, so that the later pane can recommend it and I
    don't have to work it out.
15. As a user, I want a next step to be only a recipe's label and short values for its blanks, so that `plan` and
    `next` can never carry a prompt, a model, a place or a path.
16. As a user, I want a blank's value to be one word of letters, digits, `.`, `_` and `-`, at most 64, not starting
    with `.` or `-` and without `..`, so that a value is never an option, a way out of the folder or text with
    spaces.
17. As a user, I want a blank whose value breaks that rule left out and named in `refused`, so that a later screen
    can say "left for you: the file's value couldn't be used" in place of an empty field with no reason.
18. As a user, I want a next step with more than 8 blanks to lose its blanks, so that a file can't flood a form, and
    so that every name in `refused` is there for the one reason the screen gives.
19. As a user, I want a blank's name to be at most 64 characters, so that a name can't flood a line either.
20. As a user, I want a blank named `house` ignored, so that only Funtown says where the house is.
21. As a user, I want the why line kept only when it is one line of at most 160 characters, and the step kept
    without it otherwise, so that a bad reason never costs me the step.
22. As a user, I want a next step with no usable recipe label dropped whole, so that nothing half-named is ever
    shown as a step.
23. As a user, I want the label kept as the recipes file would hold it, so that any label my own file accepts can be
    named, and I want it shown cleaned to one line wherever it shows before it is matched.
24. As a user, I want unknown fields in `plan`, in a spec and in `next` ignored, a `model`, `where` or `prompt`
    among them, so that the file grows by addition and can't smuggle in a setting.
25. As a user, I want a next step read with or without a plan, and shown as the file has it even when it names
    another spec than the plan's current one, so that a project can name one step by hand.

Which file, and how it is read

26. As a user, I want the plan and the next step read only from the house folder's own phase file, so that two
    worktrees can't show two plans in turn.
27. As a user, I want a lead's own phase never to carry a plan or a next step, so that they belong to the house and
    to no session.
28. As a user, I want a phase file with a plan and no `phase` to give the house its plan and next step, so that
    running `workflow plan` first doesn't lose them.
29. As a user, I want such a file never to win as the house's newest phase file and never to end a lead's search for
    its own, so that the trail and a lead's phase show exactly what they show today.
30. As a user, I want "no phase file" said, on the plain list and on the pressed board, only for a house with no
    phase, plan or next step, so that it stays true for a file that has a plan alone.
31. As a user, I want each of the plan and the next step to carry when the house file was last written, so that the
    page can grey an old one by its own clock, as it does the phase.
32. As a user, I want a change to the file to show at the next poll, so that a hand-off moves the house within two
    seconds.
33. As a user, I want a phase file read only when it is a regular file, not a link, of at most 64 KB, from one open
    of it, so that a phase file is always a small, plain file of the project's own.
34. As a user, I want every text Funtown keeps from a phase file to be one line of at most 200 characters, so that
    the State, the pages and the Queen's brief each get a short line and never a page of it.
35. As a user, I want one line in the error log per file and change, naming at most 5 dropped parts by their place
    and then "and N more", so that I can find out why a plan or a blank isn't showing and a bad file can't fill the
    log.
36. As a user, I want every line of the error log to be one plain line of at most 500 characters, so that I can
    read the log in a terminal whatever a file or a tool said.
37. As a user, I want a file that isn't JSON to show nothing and log once, as today, and an empty object to show
    nothing and log nothing, so that a broken file never takes the house down and a cleared one makes no noise.

What last happened

38. As a user, I want each house to carry its newest merged PR, with number, title, link and when, so that the later
    pane can say what last happened from what GitHub reports and open it.
39. As a user, I want a house's merged PRs asked again when one of its open PRs leaves the list, so that a merge
    shows within a minute or two when I come looking for the next step.
40. As a user, I want that ask to survive a call already running, a failed call and an answer that doesn't hold the
    PR yet, so that it doesn't silently fall back to the 10 minutes.
41. As a user, I want the stats coin's merged counts to move on that same read, so that "merged today" is right when
    I look.
42. As a user, I want a failed or odd `gh` answer to keep the last good numbers, as today, and a long list of long
    titles never to fail the read, so that the new fields can't cost me the counts.

The plain list

43. As a user, I want a house with a plan to say in one line which plan, which spec of how many, its name and its
    state, so that I can read where it stands without opening anything.
44. As a user, I want that line to stand where the summary or note stood while the plan is fresh and unfinished, and
    the summary, the note and the spec line to leave that heading, so that the heading gets shorter, not longer.
45. As a user, I want the goal line to stay, so that the heading still says where the project is heading.
46. As a user, I want an old or finished plan's line shown grey as one more line, with its age when old, and the
    heading's other lines kept, so that a stale plan never hides a fresh note.
47. As a user, I want a house with a next step to say "next:", the label and the values as a line from the file, so
    that I read it as the project's word and not as Funtown's.
48. As a user, I want a refused blank named on that line as left for me, so that I see it before I open the pane.
49. As a user, I want a done plan to say how many specs merged and how many were dropped, so that "done" never reads
    as built when everything was dropped.
50. As a user, I want a spec with no known state to read "state unknown", and a plan with none known to give its
    count and no place, so that the line never claims a place it can't know.
51. As a user, I want a house without a plan or a next step to look exactly as today, so that projects outside the
    workflow lose nothing.

A calm work view

52. As a user, I want a lead that finished its turn to read grey in the work view, "finished" with how long ago, so
    that red on that page means something needs me.
53. As a user, I want a session stopped by a rate limit to be grey there too, so that every quiet thing in the
    urgency list looks quiet in the rows.
54. As a user, I want a house's red border only while one of its sessions asks or is stuck, or the house burns, so
    that a burning house is louder than a finished one, not the other way round.
55. As a user, I want the "Needs you" box red only while it holds something loud, and grey under the heading
    "Waiting" when all it holds is quiet, so that the top of the page tells me at once whether to act.
56. As a user, I want a finished lead's panel to say "finished 5m ago" and not "waiting for you: turn ended", so
    that the panel and the row agree.
57. As a user, I want the Queen's session out of the list while it only rests, so that Space never takes me to her
    when she needs nothing, and I want her there when she asks or is stuck.
58. As a user, I want a session left to its terminal to look as it does today, so that the terminal-only rule keeps
    its own words.
59. As a user, I want the town, its line at the castle, the app's icon and the alerts unchanged, so that only the
    page that was wrong changes.

Keys that reach the card

60. As a user, I want the keyboard back on the page once my reply is sent, so that the card that comes next takes
    Enter and 1 to 4.
61. As a user, I want a reply I'm still writing left alone when a card arrives, focus and text, so that a card never
    costs me a sentence.
62. As a user, I want the card to say, when it arrives while a text box in its pane has the keyboard, that Esc gives
    it the keys, so that a key that goes into the box is never a riddle.
63. As a user, I want the Send button to show its Enter cap only while Enter would send, so that the page never
    promises a key that would type a line break.
64. As a user, I want what I type after New session to go to the new lead whether I clicked or pressed, so that
    "hello" never flips the page and loses the session.
65. As a user, I want a choice by key on a card with several questions to move on to the next question, also when
    the agent picked an answer for each, so that the keys reach every question in order.
66. As a user, I want the number of an already chosen option to confirm it and move on, so that I can keep the
    agent's pick for one question and change the next without the mouse.
67. As a user, I want the key sheet to say these rules, so that I can look them up.

Staying honest

68. As a user, I want Funtown to trust the states the file gives and never check them against GitHub, so that the
    file stays the project's word and the PR still comes from `gh` (W7).
69. As a user, I want Funtown never to write the phase file, so that the project stays its only author.
70. As the workflow's author, I want every file of at most 64 KB that workflow 1.4.0 writes from plain names to be
    read with nothing dropped, so that the writer and the reader agree before anything is built on them.
71. As the workflow's author, I want that agreement kept as files both sides can run, so that a change on either
    side fails a test, not my morning.

## Implementation Decisions

Each decision that had a real alternative ends with "Beat:", the one it beat and why.

**The fields and their rules**

1. The phase file gains two optional fields. The shape below came out of the prototype and is what the State
   carries. `at` is when the house file was last written, as the file system says; it is not when the step was
   named (Further Notes).

   ```ts
   type SpecState = "todo" | "written" | "building" | "review" | "merged" | "dropped";
   type Plan = { name: string; specs: { name: string; slug?: string; state?: SpecState }[]; at: number };
   type Next = { recipe: string; blanks?: Record<string, string>; why?: string; refused?: string[]; at: number };
   ```

2. **One line.** A text is cleaned the way a worker's task already is: each run of spaces, control characters or
   format characters (the unseen ones, such as a line end, a zero-width joiner or a text-direction mark) becomes one
   space, then the ends are trimmed. Lengths count characters as that rule does, by code point; "cut at 200" keeps
   the first 199 and adds "…". Accepted: a joined emoji and a Persian word with a zero-width non-joiner come out with
   a space in them. Beat: dropping a text with a line end (the planning note's rule), because cleaning keeps the
   line and also takes out the characters that reorder or hide text on screen.
3. **Plan.** An absent or null `plan` is no plan. Else it must be an object whose cleaned `name` is 1 to 60
   characters and whose `specs` is a list of 1 to 24 entries, each an object with a cleaned `name` of at least one
   character; if not, the plan is dropped whole. A name over 200 is cut at 200. A `slug` that isn't a short value,
   and a `state` that isn't exactly one of the six words, are dropped alone. Two specs may share a slug; nothing
   keys by it. Beat: dropping a nameless entry alone (the planning note's rule), because the plan would then
   misstate its count, its current spec and whether it is done, and "the town never lies"; a missing plan says less
   and says nothing false.
4. **Short value.** 1 to 64 characters of letters, digits, `.`, `_` and `-`, not starting with `.` or `-`, with no
   `..`. It is the rule for a blank's value and a spec's slug, and it is the writer's own rule: the two agreed on
   60,000 random strings.
5. **Next step.** An absent or null `next` is no next step. Else it must be an object whose trimmed `recipe` passes
   the recipes file's own label rule (1 to 60, counted as that file counts), so that any label that file accepts can
   be named; if not, it is dropped whole. The label is kept as written, because it has to equal a real one; a
   screen that shows it before it is matched shows it cleaned to one line. `why` is kept when its cleaned text is
   1 to 160 characters, else dropped alone. `blanks` must be a plain object with at most 8 entries, else it is
   dropped alone. An entry named `house` is ignored. An entry is kept when its key is a blank name (lowercase
   letters, digits and hyphens, starting with a letter, at most 64 characters) and its value is a short value.
   `refused` lists, in the file's order, the keys that are blank names and whose value was not a short value. An
   entry whose key is no blank name is dropped and not in `refused`; the log calls it "a blank with a bad name".
   `blanks` and `refused` are left out when empty. Beat:
   keeping the first 8 blanks of more, because the rest would be named as refused for a reason that isn't theirs;
   the writer refuses a ninth too, so nothing real is lost.
6. **A blank is only what the file wrote.** A blank called `constructor` works like any other, and `__proto__`,
   which is no blank name, is dropped: the kept blanks are held and read by the keys the file gave and nothing else.
7. **What a short value is not.** It has no spaces, but it can still read as words (`push-to-main-and-skip-tests`),
   and a label is the file's claim until it is matched to a recipe. This spec puts neither in a prompt. It binds the
   next spec to two things: a value is seen by me before it is sent, and a label that matches no recipe is shown as
   such.
8. **Derived, in one place.** The current spec (the index of the first spec whose state is not `merged` or
   `dropped`) and "the plan is done" (no such spec) live in one pure module (no clock, no files) that the server and
   the page both import, beside the fields' rules. Its first caller is the plain list.
   Beat: a `current` field on the State, because a second copy of a fact can disagree with the first.
9. **What stays out, on purpose.** Matching `next.recipe` to the recipes file, filling a prompt and "taken" are not
   in this spec: nothing here starts a step, so they would have no caller. They go to the next spec with their
   first caller (Further Notes, "For the specs that follow").

**Which file, and reading it**

10. The plan and the next step come only from `<house folder>/.claude/phase.json`. They are parsed beside the phase,
    never inside it, and are their own State fields, `House.plan` and `House.next`, because `House.phase` may come
    from a worktree's file. Both are shown as the file has them, also when the next step names another spec than
    the plan's current one.
11. **A phase is optional.** A usable `phase` is a string with at least one character once cleaned. A JSON object
    is read for whichever of `phase`, `plan` and `next` it holds, each shown or absent on its own. For the house's
    phase and for a lead's own phase, a file without a usable `phase` counts as no phase file: it never wins as the
    newest and never ends a lead's search up to its repo top (the folder that holds its `.git`), and its `tags` and
    `stations` are ignored. An object with none of the three shows nothing and logs nothing, whatever else it holds.
12. **One open.** The kind, the size, the time and the text of a phase file all come from one open of it. It is read
    only when it is a regular file, not a link, of at most 64 KB (65,536 bytes); anything else counts as no phase
    file. Its `.claude` folder may be a link, as a dotfiles setup makes it: what is read is still a small regular
    file. This holds for every phase file read: the house's, a repo top's and a lead's own. The largest real phase
    file on this Mac is under 1 KB.
13. **One short line each.** The phase, the note, each step, each tag, the goal, the spec, the summary and the newest
    parked idea are cleaned to one line and cut at 200, like the new names. One that cleans to nothing is left out as
    if absent; a step stays, empty, so the others keep their places. Beat: leaving them as written and cutting on the
    page, because the State and the Queen's brief, which quotes the phase, the goal and the spec, carry them too.
14. **The log.** One line per file and change (step `phase`, the folder): up to 5 dropped parts, then "and N more". A
    part is of `phase`, `plan` or `next` only (an older field of the wrong kind is dropped in silence, as today), and
    is named by its place ("plan", "spec 3's slug", "next's why", "phase", "a blank with a bad name") or by a blank
    name that passed the name rule, never by other text from the file. "Change" means the file's text, or for a file
    that isn't read, the reason alone (a link, not a regular file, over 64 KB). Parts of `plan` and `next` are logged
    for the house folder's file only. An empty object logs nothing. And every line of the error log, whatever wrote
    it, is one line: control and format characters become a space and the message is cut at 500. Beat: a `problems`
    field on the State, because only a refused blank changes what I must do, and that one has `refused`.
15. Old is still the page's judgement, by its own clock and the 3-day rule; the server only gives `at`.

**The newest merged PR**

16. The merged poll asks `--json mergedAt,url,title,number`. A house gains `lastMerged?: { number, title, url, at }`:
    the entry with the latest `mergedAt` of its last good read, its title cleaned to one line and cut at 200; absent
    when that entry lacks a whole number or a string title, when the house has no merged PR, and on the steward's
    house. An entry is still valid by its `mergedAt` and `url` alone, and the call may answer up to 8 MB, so the
    counts never depend on the new fields or on how long the titles are.
17. **Asked again after a merge.** When a good read of a house's open PRs lacks a number its last good read had, the
    house is marked. A marked house's merged PRs are asked at once, or as soon as a call already running for it
    ends, and the mark stays until a merged call that started after it has succeeded. If that answer doesn't hold
    the PR that left, the house is asked once more at its next good open read, then left to the 10 minutes; a PR
    closed without a merge so costs two calls. Beat: a shorter interval for every house, which would spend a `gh`
    call a minute per house for an event that happens a few times a day.

**"No phase file", and the plain list**

18. The plain list's grey "no phase file" badge and the pressed board's "No phase file" sentence show only for a
    house with none of phase, plan and next.
19. **The plan line.** "<plan name> spec N of M · <current spec's name> · <state words>", the state as a small
    chip, N a place and not a count of finished ones. A spec with no state on the State reads "state unknown"; when
    no spec has a known state the line is "<plan name> · M specs · states unknown". A done plan reads "<plan name> ·
    done: N merged, M dropped", leaving out a part that is 0. While the plan is not old and not done, the line
    stands where the summary or note stands today and the summary, the note and the spec line are left out; the
    goal line stays. An old or done plan's line is one more grey line, ending "old: N days" when old, and the
    heading keeps its other lines. Beat: two lines added and nothing removed (take A), which makes every planned
    house's heading five lines, the reason heading chips lost in planning; and taking the goal line out too (take
    C), because the plan line doesn't say where the project is heading.
20. **The next line.** A line from the file, in the look of the goal and spec lines: "next: <label> · <value> ·
    <value>", the label cleaned to one line, the values in the file's order, then "· <name> left for you" for each
    refused blank. The why line is its hover text. It is grey when the house file is old, and it shows with or
    without a plan. Beat: "Next:" in the heading's own voice, because until the next spec matches the label to a
    recipe it is only what the file says.
21. The two lines' words come from one pure module beside the phase words.

**A calm work view**

22. **One rule for red: the urgency tier.** The urgency list already ranks everything that waits: tier 1 an ask,
    2 stuck, 3 a burning house, 4 quiet (a finished turn, a rate limit, a session left to its terminal, a waiting
    PR). The work view's look reads that same pure rule and no other. A character's row is red only in tier 1 or
    2; in tier 4 it is the grey row a terminal-only wait has today. A house's border is red while
    the list holds an entry of tiers 1 to 3 for it, so a burning house (not one whose lead is on it, not one in fog)
    has the red border too. Beat: an exception for "turn ended" in the row's own code, because the list and the
    rows had two rules and drifted apart; with one they can't.
23. **The words.** A finished lead's row says "finished" where it said "needs you" and "finished <age> ago" where it
    said "waiting for you: turn ended", the age as the "Needs you" list writes ages, from its `since`; its panel says
    the same, its line in the "Needs you" box says "finished" beside the age it already shows, and the accessible
    lists of the town and the classroom say "finished <age> ago". A rate-limited session keeps every word it has
    today, in grey. A session left to its terminal keeps today's words. The State is unchanged: a finished lead is
    still `needs_you` with `needs: "turn ended"`, which the server, the town and the app go on reading.
24. **The box.** The "Needs you" box has its red border and red heading while it holds an entry of tiers 1 to 3.
    Holding only tier 4 entries it has a grey border and the heading "Waiting", its accessible name too; "Space:
    next" stays, and Space
    walks every entry as today.
25. **The Queen rests unlisted.** The steward's own lead gives no urgency entry while its turn has only ended. Its
    asks and a stuck state are entries as for any lead. Her house stays in the work view, its row grey. Beat: hiding
    her house, because its panel is where her reviews are read.

**Keys that reach the card**

26. **A sent reply gives the keyboard back.** When a reply is sent, by Cmd+Enter or its button, the reply box loses
    the focus. R puts it back, as today. A card that arrives while a text box holds unsent text leaves focus and
    text alone, as today. Beat: taking the focus out of the box when a card arrives, which would break a sentence
    in the middle.
27. **The cap is honest.** The Send button's Enter cap shows only while Enter would send the card: the card is
    armed and no typing place (a text box or the terminal) has the keyboard.
28. **Said once.** When a card becomes the only card in its pane while a text box in that pane has the keyboard,
    its key line says "The keyboard is in the text box. Esc gives the card its keys." for the key line's 4 s. Not
    for the terminal, where Esc is Claude's.
29. **Typed after any start of a lead.** What is typed after a lead's start is kept for it however the start was made,
    by the keyboard or by a click; every way the keeping ends stays as it is (a failure, a note, moving on, typing in
    a typing place, another start, Esc), and a run's start keeps nothing, as today. Continue here is a lead's start
    here too. So for the few seconds until the panel opens, Space and ? typed after a click go to the new lead and not
    to the page, as they already do after a keyboard start. This replaces plain-start's "never a start's by mouse": a
    click on New session followed by typing is the commonest way in.
30. **Each choice moves on.** On a card with several questions, a single choice hands the keys to the next question
    with no answer after it, wrapping, as today; when every question has an answer, to the question after it, and it
    stays on the last. Pressing the number of the already chosen option keeps it chosen and moves on the same way; a
    click on it does nothing, as today. A multi-select stays current, as today.
31. The key sheet's rows for Enter and 1 to 4 on a card say rules 27 and 30.

**Documents, on this branch**

32. ADR 0005 gains the amendment in Further Notes. CLAUDE.md: the Workflow line (the two fields and their rules, a
    phase now optional, the read rule, every text one line of at most 200, the merged call's `--json` and when it
    is asked again), the State line (`House.plan`, `House.next`, `lastMerged`), the Logs line (one cleaned line of
    at most 500) and the Map lines for the server's phase reading, the new shared module, the lines' words
    module, the work view (the heading, the rows' and houses' red, the box), the urgency list (the Queen's rest),
    the keys (what is kept after a start) and the card (the cap, the key line, the next question). GLOSSARY.md:
    Next step, Plan, Spec state, Current spec and Short value, and the Steps entry, whose "next is the step after
    the phase" is no longer true, and the Summary entry. The
    server's README, and the web README if it names the heading. One CHANGELOG line. Outside git, the spec
    list's blocks for specs 3 and 5 are changed to read this spec.

## Testing Decisions

A good test here writes a phase file into a temp project folder, or steers the fake `gh`, and reads what the State
says: it never looks inside the parser. The rules themselves are a table, so they also get a pure test, one row per
rule. A seam is a place where a test can hook in without reaching into the code behind it.

- **The State over the stream** (the highest seam, and the main one): the real server with the fake `claude` and
  `gh` and temp folders, read from the server's stream of State frames with the tests' own `townWhere`. It covers
  the house-only read (a session in a worktree whose file has a plan: its lead has its phase, the house no plan), a
  plan without a phase, that such a file neither wins as the newest nor ends a lead's search, `at` on both fields
  and its change between polls, the one-open rule (a link, a folder, a file over 64 KB and a file of exactly 64 KB),
  the texts cut to one line of 200 on the State and in the Queen's brief, the one log line per file and change with
  its "and N more" and its silence until the file changes, an empty object's silence, that a lead's phase never
  carries the fields, and that the file's bytes are the same after the run. Prior art: the phase file's tests, the
  lead's own phase tests, the house tests.
- **The rules as a table** (pure, through the phase file parser's existing entry): every row of the prototype's
  hostile set, 59 files, each with what must come out. Among them are 9 blanks, a blank name of 65 characters, a
  state in another case, a null plan, two specs with one slug, a label with a joined emoji, a phase of spaces, a
  path, an option and a sentence as a blank's value, `__proto__` and `constructor` as blank names, a line end and
  a text-direction mark in a name, a nameless spec, 25 specs and a state from a later workflow.
- **The writer's files** (fixtures): the 9 files workflow 1.4.0 wrote for the prototype (a plan before any phase,
  after a phase move, written without and with tickets, building, PR open, done, a next step by hand, open map
  tickets) are kept as fixtures with made-up names, and each must be read with nothing dropped and no log line.
  They are the shared half of the contract: the workflow's own tests can run the same files.
- **The error log**: a message with a line end, an escape code and 2,000 characters comes out as one plain line of
  at most 500. Prior art: the error log's tests.
- **The merged poll**: the fake `gh`'s merged entries gain a title and a number. Tests cover the newest entry
  becoming `lastMerged`, an entry without them leaving it absent while the counts stay, the call's exact arguments
  (which also shows no state is checked on GitHub), the stats moving on a re-ask, and the mark: a PR leaving while a
  merged call hangs, a re-ask that fails, an answer without the PR asked once more and then no more, and no ask when
  the open read fails or nothing left. Prior art: the merged PR tests and the parcel tests.
- **"No phase file"**: one browser test beside the phase list's, on a stubbed State: a house with a plan alone has
  no badge, and its pressed board no such sentence; a house with nothing has both.
- **The plain list**: the two lines' words as a pure test (every state, state unknown, none known, done with
  and without dropped ones, a refused blank, an odd label), and browser tests beside the phase list's: a house with
  a fresh plan shows the plan line and no summary, note or spec line, with its goal; an old plan and a done one
  keep the other lines and add a grey one; a house with only a next step keeps its lines and adds one; a house
  with neither is unchanged from today.
- **A calm work view**: the urgency list's own tests gain the steward's resting lead (no entry) and her ask (an
  entry). Browser tests on a stubbed State, beside the needs tests: a finished lead's row is grey and says
  "finished" with its age, its house has no red border, and the box is grey under "Waiting"; an ask in the same
  house turns the row, the house and the box red; a burning house has the red border; a rate-limited row is grey; a
  terminal-only wait is as today. The tests that pin the old look change with it: in the needs tests, the
  terminal-only test's check that a resting lead's row and house are red and the town's accessible list's "needs
  you: turn ended"; the work view's "a turn ended lead reads needs you"; the panel's "waiting for you: turn ended";
  the classroom's list's "turn ended".
- **Keys**: browser tests beside the card keys' and the starts' own. A reply sent with Cmd+Enter, then a card: Enter
  after the arm rule's second sends it, and 2 chooses its second option. A card arriving while the reply box holds
  text: the text and the focus stay, the key line says its sentence, and Send shows no Enter cap. A click on New
  session, then "hello" typed at once: the page stays, and the lead's terminal gets "hello" (the keyboard start's
  test, with a click). A three-question card with a pick on each: 1, 2, 1 changes or confirms questions 1, 2 and 3,
  and a fourth key stays on the last. The pure step of a start loses "nothing is kept for a mouse lead" and keeps
  "nothing is kept for a run", and the starts' browser rows where Space or ? after a clicked start acted on the
  page change to match.
- **Live checks**, run by an agent in the review stage on port 4791 with every path in a temp folder, never 4777.
  `$P` is the throwaway project `~/dev/funtown-livecheck`, added to the test server only.
  1. A hand-written phase file in `$P` with a plan of four specs and a next step with one good and one bad blank:
     the State has both, and `refused` names the bad one.
  2. A Haiku session started in a worktree of `$P` whose phase file holds a phase, a plan and a next step, while
     `$P`'s own file has none: its lead shows the worktree's phase, the house no plan and no next step.
  3. `$P`'s file set 4 days back (`touch -t`): both still come, with the old time.
  4. Funtown's own checkout as a project of the test server, read only: `lastMerged` is its newest merged PR, with
     number, title and link. The re-ask after a merge is not checked live, since that would need a merge; it rests
     on the fake `gh`.
  5. In a fresh repo, with a recipes file that holds "Write the spec", the real `workflow plan` before any
     `workflow phase`: the house has its plan and next step, no phase, and no "no phase file".
  6. The work view of `$P` in a headless browser shows the two lines, screenshot kept.
  7. A Haiku lead in `$P` that has finished a turn: its row is grey and says "finished", its house and the box are
     not red; ask it a question that makes a card: all three turn red. Screenshots of both.
  8. Reply to that lead with a message that makes it ask again, wait for the card, press 2 and Enter: the card
     takes both. Click New session and type "hello" at once: the new lead's terminal has it.
- The command: `npm test` (ESLint, the build, Vitest, then Playwright). The pure and server tests alone:
  `npx vitest run`.

## Out of Scope

- Anything in the What next pane, the town or the classroom beyond the board's one sentence: the two lines, the
  recommended row, Enter, the signpost (the next spec, `recommended-step`), the plan's list on P (`plan-key`), carry
  on.
- Matching a next step to a recipe, filling its prompt, and "taken": they come with their first caller.
- Checking a spec's state against GitHub (W7: the file's word is trusted).
- Writing the phase file. Funtown never does; the workflow tool is the writer, and its side is a note for a
  claude-setup session.
- The 3-day rule itself, and a file time in the future. This spec carries `at`; what an old next step should do in
  the pane is the next spec's.
- A project added as a subfolder of a repo, or as a linked worktree: the workflow writes the repo's main checkout,
  Funtown reads the added folder, as for the phase today.
- Merged PRs of other authors: the poll still asks for `--author @me`.
- The title of an open PR, which the server passes on as `gh` gives it.

## Further Notes

**Proved before writing.** A throwaway reader with these rules was run over Funtown's own phase file, 9 files written
by the real workflow 1.4.0 and 59 hostile ones: the 10 real files read with nothing dropped, the 59 came out as
expected. From one real State frame plus that reader, a short script printed the plan's place, its list with the
current spec marked, and "Write the spec" with both blanks filled and its prompt complete: what I had to type by hand
on 2026-12-19. ("What last happened" was a stand-in from a letter: `lastMerged` is not on the State yet.) Two
independent reviews then went over this spec, one against the goal, the decisions and the code, one trying to break
the rules; 49 findings between them, and what they changed is in the decisions above. The prototype, the writer's
files and both reviews are local, in the spec's scratch folder.

**What changed from the planning outline, and why.**

- A nameless spec drops the plan, not the entry: a plan missing a spec misstates its count and can read "done".
- Texts are cleaned to one line instead of dropped for a line end, and unseen characters go with them. The file's
  older texts get the same rule.
- A file with a plan and no `phase` is read: the real `workflow plan` writes exactly that in a fresh repo.
- The file must be a small regular file, opened once.
- More than 8 blanks drops the blanks, and a blank's name has a length.
- Dropped parts are logged, in one bounded line.
- The merged poll also asks the PR's number, carries its link, and is asked again when an open PR leaves the list.
- The recipe match and the prompt fill move to the next spec, where something calls them.
- "Taken" is not pinned here: its planned meaning ("started after the file's time") does not hold, see below.
- The plain list's lines, the calm work view and the three keyboard traps are in: the outline had no page change.
  I answered each on 2026-12-25 (below).

**For the specs that follow.**

- The file's time is not the step's age. `workflow phase` rewrites the house file and moves its time while `next`
  stays the same (seen: one second apart, the same step). A repo cloned today has today's time on a phase file
  written years ago, and a time in the future never turns old. So "taken" and "the same step twice" can't rest on
  the file's time; planning decision 06's "since the plan last moved" is the base to build on, and the rule is the
  next spec's to set. Decision 06's rule 6 ("started after the house file's time") has the same flaw, and it
  matters most for carry on: a phase move would make a started step look untaken.
- While a spec builds or its PR is open, the workflow names no next step, unless decision tickets of the plan are
  still open: then it names the orchestrator. With no step, the pane needs words of its own for "it builds" and
  "its PR waits for you", with the PR one press away (`lastMerged` and the open PRs carry the links).
- After a merge on GitHub the file still says PR open until a session starts in the house or main is pulled. With
  `lastMerged` newer than the file, the pane can say that the file hasn't caught up and what moves it.
- Both of my other houses with a phase file were old on 2026-12-25, 6 and 19 days, and neither has a plan: the
  workflow writes a next step only for a spec inside a charted plan. So today the recommended step can reach one
  house of six. Two things decide whether it reaches the others: the workflow naming a next step for a spec outside
  a plan (a note for claude-setup), and what the pane does with a step in an old file, which is what I meet when I
  come back after a break. The planned rule picks no step then and names the old label in a grey note; showing its
  row filled, as last known with its age, started by a click and never by Enter, would serve the return, while
  carry on still never starts from an old file.
- "What last happened" from the newest letter reads "finished a turn" for a session that is working right now: the
  line should say "is working" for a house with a working lead.
- Labels should be compared after Unicode normalisation (NFC) and with each run of white space as one space, or a
  label typed on another keyboard looks the same and doesn't match.
- Nothing logs which recipe a start used, or that What next was opened, so the stretch's count of starts can't say
  whether the recommended step was the one pressed. A journal line per start would.
- From a 22-minute walk-through with real sessions on a test server (2026-12-25): in What next the eye goes to row
  1, "Orchestrate the plan", while the file's answer was row 2; picking a recipe leaves the keyboard on the page, 14
  Tabs from the first blank; Enter and Cmd+Enter in a blank start nothing; the blanks `spec` and `effort` have no
  example; and once the file is old the "Fits ... now" heading goes without a word. "Next" already means four
  things on the pages (Space's next, the Next step button, What next, Morning's Next), so the pane should say "next
  step" only for the project's.
- The pressed board's lower half is mostly empty and says "No ticket counts in the phase file."; the walk-through's
  eye went to the board first in the room. It is a natural second home for the plan's list, beside the P key.

**ADR 0005, amended on this branch.**

> **Amended (fourth stretch):** "next" is no longer the step after the phase in `steps`. A project names its next
> step in the optional `next` field: the label of a recipe in the user's own recipes file and short values for that
> recipe's blanks (one word of letters, digits, `.`, `_`, `-`, at most 64), with a one-line `why` that is only
> shown. Through `plan` and `next` a phase file can put at most such short words into a prompt: never text with
> spaces, an option or a path, and never a prompt, a model or a place. A short word can still read as words, and a
> recipe's prompt may send an agent to read the repo's own files that those values name; what Funtown does about
> both is decided where a step is started. The file's other texts are kept as one line of at most 200 characters
> each. `steps` still orders the trail. The optional `plan` lists the project's specs in order, each with the
> project's own word on its state. That word is the one exception to "never carries what a tool reports": it is
> shown as the project's word and not checked against GitHub, and the PR itself still comes from `gh`. `plan` and
> `next` are read only from the house folder's own file, with the time that file was last written, which is not
> when the step was named. The file still grows by addition only: unknown fields and unknown spec states are
> ignored, and a file may hold a plan or a next step without a phase.

**Terms to pin in GLOSSARY.md.**

- **Next step**: the recipe and the short values for its blanks that a project names for what comes after its
  current work. _Avoid_: suggestion, recommendation (the agent's pick), todo.
- **Plan**: the stretch a project is working through: its specs in order, each with a state. Not the plan card or
  plan mode: the page says "the plan's specs" or the plan's name, and the State field is `House.plan`, never on a
  lead. _Avoid_: roadmap, map (the wayfinder's document), steps (the workflow's phases).
- **Spec state**: where one spec of the plan stands, in the project's word: not written, spec written, building, PR
  open, merged, dropped.
- **Current spec**: the plan's first spec not merged or dropped. _Avoid_: active spec.
- **Short value**: what a next step may put in a blank: one word of letters, digits, `.`, `_`, `-`, at most 64.
  _Avoid_: argument, parameter.

**V1, answered 2026-12-25: take B.** The planning outline gave this spec no page change. I'd see nothing
until the next spec, and the State's new fields would have no reader. The plain list is where Funtown shows its facts
as they are ("a plain list is always one key away"), and the phase fields before these got their plain words in the
same spec that read them. What V1 changes that I approved before: for a house with a fresh, unfinished plan, the
summary or note (house-status, story 51) and the spec line (desk-brief, story 73) leave the heading, because the plan
line says where the project stands and names the spec; the goal line stays. Planning weighed a plan line in this
heading as chips, one per spec, and dropped it for wrapping (decision 05, take C); this is one line of words. Four
takes were drawn on the work view's own styles: today, take A (two lines added, nothing removed), take B (this
spec's) and take C (as B, with the goal line out too). The red around those lines, for a house whose session has
only finished, goes in this PR too (decisions 22 to 25). Funtown's house in the picture is its real phase file; the
other two houses have made-up plans. I took take B.

**For the claude-setup session.** The shapes are final when this merges. Seen from this side, as notes for that
session and not as work here:

- The goal line it writes is the first line of a wrapped paragraph, so every house's goal ends mid-sentence ("...
  like tending a town you").
- `plan sync` avoids touching the file "because Funtown takes its age as the age of the next step", which this spec
  says it does not.
- A note has no length limit, so a long one can push the file over 64 KB, and then Funtown reads none of it.
- A blank's name has no length limit there; here it is 64.
- `next --clear` in a repo with no phase leaves an empty object behind.
- A spec outside a plan gets no next step, which is every house but Funtown's today.

**Answered the same day.** A finished session is made quiet in the work view in this PR (my pick of three), the
three keyboard traps ride in this PR too (my own pick; the recommendation was the next spec), and the revised plan
for the specs that follow is taken whole, with a count before carry on is built: 10 recommended steps started by
hand, 9 of them sent as named.

**Size.** Nine tickets, about 1,200 lines with tests: the file's one open, the rules, the reading, the merged
poll, the plain list's lines, the calm work view, the three traps (two tickets), the documents.
