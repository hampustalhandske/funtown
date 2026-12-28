# What next recommends one step

Status: ready-for-agent
Serves: GOAL.md's Yard, "Before a run starts, you pick what it does from the short list of next steps your workflow
keeps, read and edit its exact prompt", and "One glance tells you what needs you, what's burning and where each
project is heading".

Gate: G0 of the fourth stretch's spec list. Spec 2 (`plan-and-next`, draft PR 71) is built and not merged. This branch
is stacked on it on purpose, because I can't merge now: each spec's PR sits on the one before, and this one is reviewed
against `feature/plan-and-next`. Before the live checks: note `claude --version`.

## Problem Statement

I open What next to press one thing, and the pane makes me work it out. The project has named its next step in its
phase file since spec 2, with its blanks filled, but the pane still lists my recipes as if it knew nothing. On a test
server on 2026-12-25 the step the file had named was row 2, my eye went to row 1, and starting it cost 39 keys and 3
decisions, 14 Tabs of them only to reach the first blank. Enter and Cmd+Enter in a blank did nothing and said nothing.

Four things make it more than a filled form:

- **I can start the same step twice.** Nothing remembers that I started it. The file goes on naming the step while its
  session works, and each phase move rewrites the file, so its time says nothing about when the step was named.
- **Often there is no step to name.** While a spec builds or its PR is open the workflow names none, and after a merge
  the file lags until a session starts there or main is pulled. An empty place would look like a fault.
- **I come back after a break to an old file.** Both of my other houses with a phase file were old on 2026-12-25, 6 and
  19 days. That is when I most want to know what I was about to do.
- **Nothing counts it.** No log says which recipe a start used, so I can't tell whether the recommended step is the one
  I press. Carry on (spec 5) may only be built once that count is good.

## Solution

What next opens with the answer. Two lines at the top say what last happened and where the plan stands. Under them,
under "Recommended", the project's next step is the first row, already open, its blanks filled from the phase file and
its exact prompt in view. **N, then Enter starts it.** I have 1.5 s to stop it with Esc.

- **The step is a recipe of mine.** Funtown matches the file's label to a recipe in my own recipes file and fills that
  recipe's prompt with one-word values. No other text of the phase file reaches a prompt.
- **A blank the file couldn't fill says why** and is dashed red. Enter takes me to it.
- **A started step says so:** "started 5 min ago", folded, and Enter won't start it again. That survives a restart of
  the server, and ends when the plan moves.
- **An old file's step is still shown,** filled, as "last known, 6 days old". Only a click on Start starts it.
- **No step has words of its own:** the spec is being built, its PR waits for me with the PR one press away, or a PR
  merged and the phase file hasn't caught up.
- **Every start leaves one line in a starts log** that says which row it came from and whether it went out as named.
- **The town shows it without words:** a small wooden signpost beside the house while a step is ready and nobody works
  there. A click on it opens What next. This is the last ticket and can be cut loose.

A house with no phase file opens the pane it has today. Only the keys are new there: the pane has the keyboard when it
opens, a picked row puts it in its first empty blank, and Cmd+Enter starts from any field.

## User Stories

Where the house stands

1. As a user, I want the first line of the pane to say what last happened in the house, so that I remember where I
   was before I choose.
2. As a user, I want that line to say who is working when a lead works, so that "finished a turn" never stands over a
   session that is busy right now.
3. As a user, I want it to name the newest merged PR or the newest finished turn, whichever is newer, so that it comes
   from what the tools report and not from the project's own word.
4. As a user, I want the merged PR's number to be a link, so that I can open what merged.
5. As a user, I want nothing said when the newest fact is over 7 days old, so that the line is never history.
6. As a user, I want the second line to say where the plan stands in the same words as the work view, so that I learn
   them once.
7. As a user with a phase but no plan, I want the second line to give the phase and its summary, so that the pane still
   says where the project stands.
8. As a user, I want an old file's line grey with its age, so that I don't take it for now.

The recommended step

9. As a user, I want the project's next step first and open when the pane opens, so that I read its exact prompt
   without a click.
10. As a user, I want it to be the same kind of row as any recipe, so that I can edit its fields, its prompt and its
    models as I do elsewhere.
11. As a user, I want it listed once, so that keys 1 to 9 mean one row each.
12. As a user, I want the reason the project gives shown as text in the row, so that I can read it without a mouse.
13. As a user, I want a blank the file filled to look filled by the file, so that I see each value that came from
    outside before it is sent.
14. As a user, I want a blank the file left or got wrong to say so in its place, so that an empty field is never a
    riddle.
15. As a user, I want a label to match my recipe whatever keyboard typed it, so that two labels that look the same are
    the same.
16. As a user, I want a label that matches none of my recipes said as such, so that I know why nothing is picked.
17. As a user, I want nothing from the phase file in a prompt but one-word values in my own recipe, so that a cloned
    repo can't write my prompts.
18. As a user, I want the pane to follow the file while I haven't touched it, so that a pane left open overnight never
    offers yesterday's step.
19. As a user, I want what I typed kept when the file changes under me, and to be told that it changed, so that I
    neither lose text nor start an outdated step by Enter.

Starting it

20. As a user, I want N then Enter to start the recommended step, so that the known step costs two keys.
21. As a user, I want Enter to wait a second after the row shows, so that an Enter meant for something else starts
    nothing.
22. As a user, I want 1.5 s in which Esc stops the start, so that a slip costs nothing.
23. As a user, I want Enter in a field never to start, so that typing is safe.
24. As a user, I want Cmd+Enter to start from any field of the open row, so that I don't have to reach the prompt.
25. As a user, I want picking a row to put the keyboard in its first empty blank, so that I type at once.
26. As a user, I want every refused Enter to say why, so that a key that does nothing is never a riddle.
27. As a user, I want Enter with a blank left to take me to that blank, so that the refusal is also the way on.
28. As a user, I want Enter to work after I opened the pane with the keyboard from the work view, so that the button I
    came from doesn't take it.

Started already

29. As a user, I want a step I started to say when, so that I don't start it twice.
30. As a user, I want that kept over a restart of Funtown, so that an update in the middle of a step changes nothing.
31. As a user, I want a phase move not to make a started step look new, so that the mark can be trusted while its
    session works.
32. As a user, I want the step offered again once the plan has moved, so that "Orchestrate the plan" can run again
    after each merge.
33. As a user, I want a PR that merged before my start, and that Funtown reads after it, not to undo the mark, so that
    the order of polls doesn't matter.
34. As a user, I want a started step to stay startable by a click, so that a failed session never locks me out.

An old file, and no step

35. As a user coming back after a break, I want the last known step shown filled with its age, so that I can pick up
    where I was.
36. As a user, I want an old step started only by a click on Start, so that a key never starts something stale.
37. As a user, I want to read that the spec is being built and by whom, so that no step reads as fine and not as a
    fault.
38. As a user, I want to read that its PR waits for me and open it with one press, so that the pane still gives me the
    next thing to do.
39. As a user, I want "waits for you" said only when it does, so that a PR with running checks isn't called ready.
40. As a user, I want to be told when a PR merged after the file was written, and what moves the file, so that I know
    why the pane is behind.
41. As a user with a house without a phase file, I want the pane as it is today, so that projects outside the workflow
    lose nothing.

Counting

42. As a user, I want one line per start with the row it came from, so that I can count whether the recommendation is
    what I press.
43. As a user, I want that line to say whether the step went out as named, so that the gate before carry on rests on
    facts.
44. As a user, I want New session and my own prompt told apart, so that the count of starts knows them.
45. As a user, I want those lines kept long enough to count ten starts, so that a slow fortnight doesn't lose the first
    ones.
46. As a user, I want no prompt text and no free text in them, so that the log stays names and short words.

The town

47. As a user, I want a house with a step ready to show a signpost, so that I see from the town where I can go on.
48. As a user, I want it wordless, still and quiet, so that it never competes with an ask or a fire.
49. As a user, I want it gone while someone works there, once the step is started and when the file is old, so that it
    only stands for something I can start now.
50. As a user, I want a click on it to open What next, so that it leads where it points.
51. As a user of a screen reader, I want it in the town's list as a button, so that it isn't only a picture.

## Implementation Decisions

Each decision that had a real alternative ends with "Beat:", the one it beat and why.

**The shared rules**

1. One pure module (no clock, no files, no Node imports, since the page bundles it) holds the rules that both the
   server and the page follow: a recipe's blanks, the prompt fill, the recipe match, the same step, whether the plan
   moved, and how old an old file is. The blanks and the fill move there from the page's recipes module with their
   behaviour unchanged: one pass, `{house}` is the house's folder, an empty value leaves its blank. The 3-day rule
   moves there too, because the server now needs it (decision 21). Beat: a copy on each side, because carry on will
   fill on the server what this pane fills on the page, and the two must not drift.
2. **The recipe match.** Two labels match when they are equal after Unicode normalisation (NFC), turning each run of
   white space into one space, and trimming. Case counts. With two recipes of one label, the first in the file wins.
   Beat: ignoring case or matching loosely, because the wrong recipe is a wrong prompt.
3. **Blanks are read by their own keys.** A blank called `constructor` is empty until something fills it. Today's
   field reads the value without that check, so this is changed with the move.
4. **What a filled row holds.** Its fields start with the file's values for the blanks its prompt uses. A value for a
   blank the prompt doesn't use is ignored in silence, a refused one too. The values reach the prompt only through the
   fill. The label, the reason, the plan's words and the phase are shown as text and never put in a prompt.

**The server says which step is known and started**

5. A house on the State gains `recommended?: { started?: number; starting?: true }`. It is there when the house's next
   step matches a recipe in the recipes file. `started` is when that same step was last started, while it still counts
   as started (decisions 8 to 11); `starting` is there while a start of it is on its way (decision 7). It is absent
   with no next step and with an unknown label. It is given for an old file too: old is the page's judgement. Beat:
   the page matching alone, because the town has to know without opening the pane and the recipes file is not on the
   State.
6. The server reads the recipes file at each poll while any house has a next step. A file that can't be read gives no
   `recommended` and no log line, since the pane already says what is wrong with it.
7. **On its way.** From a `/runs` request with `row: recommended` until `claude` has answered it, the server holds that
   house's step as on its way: `recommended.starting` is true in a State frame sent at once, and another frame follows
   the answer, with `started` after a 201. `claude --bg` can take up to two minutes, and without this the same step
   could be started again from a reopened pane or from a second page. While one is on its way, a second request with
   `row: recommended` for the same house is answered 409 "This step is already starting." and starts nothing. On its way
   ends by itself 5 s after the start's time limit, whatever `claude` does, so a `claude` that never answers can't lock
   a house's step. The step then counts as started, as decision 13 has it for a start stopped at its time limit:
   `claude` may have started it, so it must not read ready.
**Started ("taken")**

8. **The rule.** The next step is started when some earlier start of the recommended row, in this house, was the same
   step, and either the plan hasn't moved since that start or that start's session is still at work. With several,
   the newest gives the time. A start whose `offer` is `changed` (decision 21) never counts: it was a start of
   something the file no longer named.
9. **The same step.** The labels match (decision 2) and, for every blank of the recipe's prompt that the next step
   gives a value now, that value equals the one the file gave at the start (the line's `named`) or, where the file
   gave none then, the one the start was sent with (its `blanks`). A blank with neither counts as another value.
   Blanks the prompt doesn't use are ignored, and so is one the next step gives no value. So a value I change before
   I start doesn't make the step look new afterwards, and neither does a file that later fills in the word I typed.
   Beat: comparing with what was sent alone, because then `high` in the file and `medium` typed by me would leave the
   step ready, and Enter would start it twice. Beat: comparing every blank of both sides, because then a file that
   later fills in the word I had typed myself would name a new step.
10. **The plan moved** when one of these holds, in what the State carries:
    - the house's `lastMerged` merged after the start, and the house's phase file was written after that merge
      (`lastMerged.at` is later than the start's time, and the next step's `at` is later than `lastMerged.at`). Until
      the file is that new it hasn't caught up: the step stays started, and its row adds "#71 merged since, and the
      phase file hasn't caught up. It moves when a session starts here or main is pulled.";
    - the house has a plan now and had none at the start, or one with another name;
    - a spec that is in both the plan at the start and the plan now has another state. A spec is known by its slug,
      else its name; when two share one, the first counts. A state the file doesn't give is a state of its own.

    A spec that was added, removed or renamed doesn't move the plan. A plan that is gone doesn't either: a file in the
    middle of a rewrite says nothing. Once a poll has seen the plan move, that start is over for good, also when the
    states later go back to what they were: the server appends an `over` line for it (decision 19), so a restart
    doesn't bring it back.

    One gap is accepted: after a merge, a phase move that rewrites the file without catching up (no session started
    there, main not pulled) offers the step again.

    Beat: a merge alone, because after I merge the step's own PR the unpulled file still names the step, and N, Enter
    would do finished work again.

    Beat: the file's time, because `workflow phase` rewrites the file while the step stays (seen one second apart).
    Beat: the count of merged PRs, because a PR I merged before the start is often read after it, and the count is
    absent until the first read after a restart; a merge has a time of its own.
11. **At work** means the start's session is listed and is working, asks or is stuck, or one of its subagents does; not
    when its turn has ended. Without this, "Orchestrate the plan" would look new after the first merge it makes
    possible, and Enter would start a second orchestrator beside the first.
12. **Where it is kept: the starts log.** A file of its own, `~/.funtown/starts.jsonl` (`FUNTOWN_STARTS`; `startServer`
    takes the path as `starts`; tests always set it), holds one line per start and the `over` lines (decision 19). The
    server rebuilds its starts from it when it opens. Beat: memory only, because every update restarts the server,
    often while a step runs. Beat: the journal, because a server from before this spec drops every line it doesn't
    know when it opens the journal, and while these PRs are unmerged an older background server will open it; the
    count before carry on rests on these lines. If a line can't be written, that is logged (`server starts`), once
    until a write succeeds, and the start counts in memory until a restart.
13. A start counts only once `claude` has answered with a session. A failed start records nothing. One exception: a
    `claude --bg` stopped at its time limit may have started anyway. The 500 of either route, for any start that ends
    so, adds "It may have started anyway: look for it in its house before you try again." A recommended start that
    ends so also counts as started, in memory until a restart: it has no session to be at work and no line in the log,
    and when the plan moves it is over in memory alone.
14. **From a prototype.** The rules of 8 to 11 were run as a throwaway script over 22 cases: a phase move, a restart, a
    merge read late, a merge after, a session still at work, a spec moved, added and renamed, another plan, the plan or
    the step gone for one poll, a file that completes a blank, a label in another Unicode form. All came out as written
    then. The review changed three things the script doesn't have: a merge counts only under a newer file, the same
    step reads `named`, and a seen move is written down. The reviewer's own sequences showed those cases, and the table
    tests carry all of them. The heart of it, as it stands now:

    ```ts
    type Picture = { name: string; states: Map<string, SpecState | null> }; // by slug, else name
    const moved = (then?: Picture, now?: Picture) =>
      !!now && (!then || then.name !== now.name ||
        [...now.states].some(([key, state]) => then.states.has(key) && then.states.get(key) !== state));
    const merged = (start) => !!lastMerged && lastMerged.at > start.at && next.at > lastMerged.at;
    const over = (start) => start.over || moved(start.plan, planNow) || merged(start);
    const counts = (s) => s.offer !== "changed" && sameStep(s, next) && (!over(s) || atWork(s.shortId));
    const started = starts.filter(counts).at(-1)?.at;
    ```

**The `step` field on `/runs` and `/sessions`**

15. Both routes take an optional `step`:

    ```ts
    type StartRow = "recommended" | "other" | "own" | "new";
    type Sent = "named" | "filled" | "edited";
    step?: { row: StartRow; sent?: Sent; blanks?: Record<string, string> }
    ```

    The recipe's label stays in `/runs`' own `recipe` field. Beat: the planned `step { recipe, blanks }`, because two
    labels in one request can disagree, and because it couldn't tell New session from an empty own prompt: both are the
    same `/sessions` call today.
16. **400, and nothing starts,** when `step` is present and any of these holds: it isn't a plain object; `row` isn't one
    of the four words; `row` is `recommended` or `other` on `/sessions`, or `new` on `/runs`; `row` is `recommended` or
    `other` and there is no `recipe`; `row` is `own` and there is one; `sent` or `blanks` comes with another row than
    `recommended`; `row` is `recommended` and `sent` isn't one of its three words; `blanks` isn't a plain object, has
    more than 8 entries, or has a key that isn't a blank name of at most 64 characters, the name `house`, or a value
    that isn't a short value. Unknown fields of `step` are ignored. A request without `step` works as today.
17. **What the page sends.** `row` is where the start came from: `recommended`, also when the file is old or the step
    was started before; `other` for any other recipe row; `own` for "Your own prompt"; `new` for New session. `blanks`
    is what the row's fields held, only the values that are short values, under names of at most 64 characters: first
    the blanks the file named or refused, then the others in the prompt's order, at most 8.

    `sent` compares the prompt that is sent with the recipe, and "the file's values" are the ones this row was
    filled with:
    - `named`: equal to the recipe filled with the file's values and nothing else;
    - `filled`: equal to the recipe filled with the fields, where every blank the file filled still has the file's
      value and I typed at least one it had left;
    - `edited`: anything else, a changed filled blank or a prompt changed by hand.

    It goes by the text and not by whether I touched it, so a value typed over with itself is still `named`. A start
    sent as `named` posts the file's own values as its `blanks`, whatever the fields hold then.
18. **What is never trusted.** `step` says nothing about what runs: the prompt, the place, the folder and the models
    come from the fields that carry them today, by their own rules, and nothing in `step` reaches `claude`. `row` and
    `sent` are the page's word, since only the page knows what it showed; they are only logged. Whether a step was on
    offer is worked out by the server.

**One line per start, in the starts log**

19. Every 201 of `/runs` and `/sessions` appends one line to the starts log:

    ```ts
    { kind: "start"; at: number; cwd: string; shortId: string;
      row?: StartRow; recipe?: string; sent?: Sent; blanks?: Record<string, string>;
      offer?: "ready" | "started" | "old" | "changed"; named?: Record<string, string>;
      model?: Model; agentsModel?: Model;
      plan?: { name: string; specs: [key: string, state: SpecState | null][] } }
    { kind: "over"; at: number; shortId: string }
    ```

    `at` is when the request came, by the server's clock, `cwd` the house's folder, `shortId` the new session's.
    `row`, `sent` and `blanks` are `step`'s, absent without one. `named` and `plan` are only on a `recommended` line:
    `named` is the values the next step gave for the blanks of the recipe's prompt, `plan` the plan as it stood, a
    spec's key its slug, else its name cut at 64 characters. `offer`, `named` and `plan` are read from the house's
    phase file and the recipes file themselves when the request comes, not from the last poll, and before `claude`
    runs, since the new session may rewrite the file. The prompt is never in the line. An `over` line is appended when
    a poll first sees the plan moved for a start (decision 10). Continue here writes none: it starts no new work. The
    steward's own start writes none. The journal is untouched, and Morning shows nothing of this log.
20. **Kept for 90 days.** When the server opens the log it drops the lines over 90 days old, through a temporary file
    and a rename. A line it can't read is kept as it is, so no version deletes another's lines. Beat: the journal's 7
    days, because ten starts can take longer than that.
21. **`offer`** is the house's next step as it stood at the request. It is absent when no next step matched a recipe,
    except on a `recommended` line, where that is `changed`. A `recommended` line is `changed` too when the posted
    `recipe` doesn't match the next step's label, or when `sent` is `named` or `filled` and a value the file gives for
    a blank of the prompt differs from the posted one, or when `sent` is `named` and the file no longer gives a
    posted blank's value at all: the row showed a step the file no longer names (decision 31).
    Else `old` when the file was over 3 days old; else `started`, also while one is on its way; else `ready`.
    A recipes file that can't be read at that moment is no changed step: the server judges by the recipes it last
    read well, and with none ever read the line has no `offer` and the start isn't remembered.
    `started` is judged at the request, with the plan as the file gives it then, also when no poll has seen the plan
    move yet; the `over` line is still the poll's to write.
22. **The count this makes possible.** The gate before carry on: 10 starts of the recommended step by hand, at least 9
    sent as named. Take the lines whose `offer` is `ready` and whose `row` is `recommended`, `other` or `own`. There
    must be 10, and in at least 9 of the latest 10 `row` is `recommended` and `sent` is `named`. So another row, an
    edited prompt and a changed blank each count against it. `filled` does too, because carry on would have had to stop
    there; it has its own word so that it can be counted the other way. A changed model is in the line and doesn't
    count. A `changed` line is left out: it wasn't a start of the step on offer. No command prints this count here: spec
    5 reads it.

**The two lines**

23. They show for a house with a phase, a plan or a next step, right under the title, with a dashed rule under them.
    With neither line there is no rule. Their words come from a pure function beside the plan line's words.
24. **Line 1, what last happened,** in ink. The first that holds:
    - a lead of the house or one of its subagents asks or is stuck (never the steward, and not an ask that is left to
      its terminal, the urgency list's own rule): "<name> asks you" or "<name> is stuck", by the lead's name, the first
      in the house's order, an ask before a stuck one;
    - leads of the house work: "<name> is working"; with more, "<name> and 2 more are working", the first in the
      house's order;
    - a lead's ask is left to its terminal: "<name> waits in its terminal";
    - the newest of `lastMerged`, a lead whose turn has ended and an ended session: "Merged #68 Continue here, 3 h
      ago", "<name> finished 20 min ago" (by the `since` that the work view's "finished 20m ago" reads) or "<name>
      ended in its terminal 20 min ago" (by `endedAt`), the ages as the phase badge writes them. On a tie, the merge.
      `#68` is a link to the PR that only a click follows, opened as "Open PR" is;
    - nothing when that is over 7 days old by the page's clock, or there is none.

    No letter is read: a session's newest letter may be a subagent's report. Beat: the summary, because it is the
    project's word and belongs to line 2.
25. **Line 2, where the plan stands,** muted. With a plan, the work view's plan line, word for word ("fourth-stretch
    spec 3 of 6 · What next recommends one step · not written"), its old and done forms too. With no plan, "<phase> ·
    <summary, else note>", or the phase alone, and " · old: 6 days" when old. Grey when old. With only a next step, no
    line 2. Beat: the picture's "spec 2 of 7, ..., phase file 5 days old", because one fact gets one wording.

**The Recommended section**

26. Its heading is "Recommended", above every other row, and what stands under it is the first that holds:
    - **the recipes couldn't be read** (the request failed, or the file gave no recipe and a problem): no section; the
      problem under the list says it;
    - **a next step that matches:** its row (decisions 27 to 31);
    - **a next step that matches nothing:** a yellow note, 'The next step names "<label>", which isn't in <the file
      read>. Nothing is picked.' The label is cleaned to one line; one with nothing that shows reads "The next step
      names a recipe by a label with no visible characters. Nothing is picked.";
    - **a plan and no next step:** a plain note (decision 32);
    - else no section, and no heading.

    Until the recipes have been read the pane shows the two lines and "Your own prompt", as it shows that row today.
    The word "next step" on this pane is only ever the project's.

    The pane decides what matches, from its own read of `/recipes` and the shared match. The State's `recommended`
    gives it only `started` and `starting`. While the pane is untouched it reads `/recipes` again whenever the house's
    `recommended` comes or goes, so the two agree within a poll.
27. **The row** is the same element as any recipe row, under the recipe's own label, with digit 1. It is in no other
    list; the rest keep today's order and take the digits after it. One exception follows from decision 31: a step that
    first matches while I have that same recipe open in the lower list leaves that row where it is, with my text, until
    I pick another. "Other steps" has its heading whenever anything
    stands above it. The `why`, when there is one, is a line in italics under the label. The footer adds "The next step
    is from <project>'s phase file." when there is a next step.
28. **Its tag and whether it is open** when the pane first shows it:

    | The step | Tag | On arrival | Enter and Cmd+Enter |
    |---|---|---|---|
    | file fresh, not started | next step | open | start it |
    | file fresh, started | started 5 min ago | folded | say why not |
    | file old, started or not | last known, 6 days old | open | say why not |

    Old wins over started; an old row that was started adds "started 5 days ago" after its tag. A folded row opens as
    any row does. Start, the button, starts all three. Beat: a note in place of an old step (planning's first pick),
    because a return after a break is when I ask. Beat: starting an old row by Cmd+Enter, because "only by a click" is
    easier to trust with no exception.

    If a row was picked before the recipes came (N, 0 and typing at once works today), the recommended row arrives
    folded and the picked row stays open with its text.
29. **Its fields.**
    - Filled by the file and unchanged: pale amber, "from the next step" beside it.
    - Refused by the server and empty: dashed red, the placeholder "type <name>", "left for you: its value wasn't one
      short word" beside it.
    - In the prompt, neither filled nor refused, and empty: dashed red, the same placeholder, "left for you: the next
      step doesn't give it".
    - Typed or changed by me: today's plain field, no words. Back to the file's value: amber again.

    The words are tied to the field for a screen reader. In other rows fields look as today.
30. **The prompt is not marked.** The picture tints the values inside the prompt. The prompt box is a text box, which
    can't tint words, and drawing a second text behind it breaks when it is resized or scrolled. The fields above
    carry the colours. Beat: that second layer.
31. **The pane follows the file until I touch it.** Touched means that I picked a row, changed anything in one, have the
    keyboard in one, or a start is waiting or on its way. Untouched, the section always shows the State as it is now:
    another step replaces the row, reads the recipes again and starts Enter's second again, and a started step that
    becomes ready opens as on arrival and starts that second again. Touched, the row and everything in it stay, and the
    pane stays touched until it closes. A next step that first appears, or first matches a recipe, after the pane was
    touched arrives as a folded row, and nothing else moves. When the house's next step is then another one (another
    label, value or refused blank), the row says "The phase file now names another next step. Close and open this pane
    to see it.", or, when there is none any more, "The phase file no longer names this step.", and Enter and Cmd+Enter
    don't start it. A changed `why` or file time alone is no other step. The tag, the ages and the two lines always
    follow the State. Beat: holding what the pane opened with, as the order of the other rows does, because the app
    stays open for days.
32. **A plan and no next step.** The first that holds, where <spec> is the current spec's name:
    - the current spec is `building` and a lead of the house or one of its subagents asks or is stuck, by line 1's
      rule: "<spec> is being built: <name> asks you." or "<spec> is being built: <name> is stuck.";
    - the current spec is `building` and a lead of the house works: "<spec> is being built: <name> is working.";
    - the current spec is `building` and a lead's ask is left to its terminal: "<spec> is being built: <name> waits in
      its terminal.";
    - it is `building` or `review`, and `lastMerged` is newer than the plan's file, and the last good read holds no
      open PR: "#71 merged 5 min ago, and the phase file hasn't caught up: it still says <state words>. It moves when a
      session starts here or main is pulled.";
    - the plan is old: "The phase file is 6 days old and names no next step.";
    - `review`, and a PR of the house waits for me by the glance's own rule: "<spec>: its PR waits for you.";
    - `review`, and the house has open PRs: "<spec>: its PR is open.";
    - `review`, the PR list was read in the last 3 minutes and is empty: "The phase file says <spec>'s PR is open, but
      GitHub lists no open PR of yours here.";
    - `review` otherwise: "The phase file says <spec>'s PR is open." and then the house's fog words;
    - `building`: "The phase file says <spec> is being built, but no lead works here.";
    - the plan is done: "The plan is done, and the phase file names no next step.";
    - else: 'The phase file names no next step for "<spec>" (<state words>).'

    Under a `review` sentence stand the house's open PRs as buttons, three of them, those with failed checks first, then
    those that wait for me, then the newest, then "and 2 more": "#71 The
    phase file says..., draft, checks passed". A press opens the PR's own pane in Funtown in place of this one. The
    file doesn't say which PR is the spec's, so all are listed and none is called the one. Beat: opening GitHub at
    once, because the PR pane is where checks and the Queen's review are.
33. A phase and no plan and no next step: the two lines, no section.

**Keys**

34. **The pane takes the keyboard when it opens:** the focus goes to the pane itself, not to a control, so the button
    that opened it doesn't take the Enter meant for the step. When the recipes come later nothing moves the focus. This
    holds in every house.
35. **Enter starts the recommended row** outside typing places, with no key sheet or other pane over this one, when
    the row is open, fresh, not started, with no
    start of it on its way, not held by decision 31, with no blank left and a prompt that isn't empty, and once it has
    been so for the arm rule's second (as a card: the second starts again when the focus leaves a typing place and
    when the window comes to the front). Then the undo window, 1.5 s: in Start's place stands "Starting <label>... Esc
    to undo", and the pane scrolls just enough to show that line and as much of the row above it as fits, so the
    window and the prompt it sends are never out of view. What starts is what the row held at Enter.

    In the window Esc stops it. Space sends it at once and, unlike on a card, opens nothing else. Cmd+Enter in a field
    sends it at once and ends the window. Enter, the digits and every other page key do nothing, and nothing typed
    then is kept for the new lead. A change to the row, another pick or decision 31's change of step stops it, and the
    key line says "Not started: the row changed."; closing the pane stops it and says nothing. When the window ends,
    Enter's conditions are checked once more, `recommended.starting` among them; if one fails nothing starts and the
    key line says why. For a pane that was covered then, it says "Not started: something else was open over this
    pane." once the pane shows again. A covered pane doesn't count down Enter's second either: it starts again when
    the pane is uncovered.

    Start shows the Enter cap only while Enter would start. A click on Start, and Cmd+Enter, start at once as today:
    each is a deliberate act on this row.
36. **Every refused Enter says why** in one key line, for 4 s. The key line stands at the top of the pane's list,
    under the two lines, in every house. The first that holds:

    | When | The key line |
    |---|---|
    | a start is on its way, from this pane or another page | nothing: the row says "Starting..." |
    | the house has no phase, plan or next step | nothing, as today |
    | no next step | There is no next step to start. |
    | the recipes aren't read yet | One moment: reading your recipes. |
    | the recipes couldn't be read | Your recipes couldn't be read: the note below says why. |
    | the label has nothing that shows | No step is picked: the next step's label has no visible characters. |
    | no recipe matches | No step is picked: "<label>" isn't in your recipes file. |
    | another row is open | Enter starts only the recommended step. Click Start, or press Cmd+Enter in a field. |
    | the step changed under me | The next step has changed. Close and open this pane to see it. |
    | the file is old | This step is from a phase file 6 days old. Click Start to start it. |
    | the step was started | You started this step 5 min ago. Click Start to start it again. |
    | the step is ready, its row folded | Opened. Enter starts it a second from now. (Enter opens the row.) |
    | a blank is left | Fill effort first. The keyboard goes to that field. |
    | the prompt is empty | Write a prompt first. |
    | within the second | One moment: Enter starts this a second after it shows. |

    When the row is folded, the old and the started line end "Press 1 to open it." in place of the sentence about Start.
    Cmd+Enter in the recommended row says the same for the changed, old, started, blank and empty rows; in any other
    row, in every house, it says the blank and the empty line. On a focused button Enter presses that button, as
    everywhere.

    While a start of the step is on its way from another page, the row keeps its tag and stays open or folded as it
    was, "Starting..." stands in Start's place, or after the tag of a folded row, and Start, Enter and Cmd+Enter
    start nothing. An open row whose step
    becomes started while the pane is untouched stays open: a row folds only on arrival.
37. **Picking a row puts the keyboard in its first empty blank,** by its digit or by a click, in every recipe row. The
    digit of the row that is open already does it too, so 1 reaches the blank the recommended step has left. With no
    empty blank the focus stays on the pane. Opening the pane is no pick and moves nothing into a field, so a digit
    pressed at once still picks. A digit pressed in a blank is typed there; Esc leaves the field. 0 is unchanged.
    With the prompt edited by hand the row's fields are off, as today. Then the keyboard goes to the prompt instead,
    with the first blank left in it selected (`{effort}`), for the digit, for Enter and for Cmd+Enter, and the key
    line reads "Fill {effort} in the prompt first."
38. **Cmd+Enter starts from any field of the open row:** a blank, the prompt, Run on, Agents on, in the own row too.
    With a blank left it goes to that blank. While text is being composed it does nothing.
39. The words beside Start: "Fill effort first, then Enter starts it" or "Enter starts it" on a recommended row that
    Enter can start; "Click Start to start it" on an old or started one and on one held by decision 31, or, while such a
    row has a blank left, "Fill effort first", since Start waits then; on the others
    today's wait words, else "Cmd+Enter in a field starts too".
40. The key sheet gains "Enter, the What next pane: starts the recommended step, a second after it shows; Esc stops it
    for 1.5 s; when it won't it says why" and "Cmd+Enter, a field of the open row: starts it". Its row for 1 to 9 says
    that the keyboard goes to the first empty blank.

**The signpost (the last ticket)**

41. **When.** A house has one while it has `recommended` with neither `started` nor `starting`, its next step's file
    isn't old by the page's clock, and nobody of the house works by the rule its chimney smokes by, so smoke and
    signpost never show together. A blank left for me doesn't hide it. It isn't in the urgency list and makes no sound,
    toast, flag or line. While the server is lost it stays as it was, like everything else.
42. **What.** A wooden post with an arrow board in the project's colour, about 1.1 high, below the eaves, its board
    about 0.6 long and turned to face the town's camera, so it is never seen edge-on, with its tip pointing away from
    the house. Made of the box part alone, the tip a box turned 45 degrees, and drawn with the town's other still
    things, so it adds no part kind. It doesn't move.
43. **Where.** Each lot has one place, the same whoever stands there today. The candidates, in the house's own frame:
    1.8, 2.1 or 2.7 left or right of its middle, and 1.2 or 0.6 back, level, or 0.6, 1.2, 1.8 or 2.4 forward. A
    candidate is clear when the post's foot and the tip of its board are on dry ground, it is on its own lot and 1.0
    from the ways folk walk, and its click target is outside every house of the ring and of the lots before it, and
    off every place where anyone can stand with full doors, the line's places at the stair's foot too, and every
    parcel. Of the clear ones the lot takes the one most toward the town's camera, so the post stands on the side of
    the house that I see. A lot with no clear candidate has no signpost: all twelve lots of the ring have one, 29 of
    the first 60. One gap is accepted: with all twelve lots built, the harbour lot's post is behind its neighbour's
    roof. Beat: one fixed spot left of the house (this spec's first pick), because in the built town half the posts
    hid behind their own roofs.
44. **A click** opens What next for that house. Its hover plate reads "Next step: <label>", the label cleaned to one
    line. In the town's list it is a button after its house: "<project>, signpost, next step ready". Its target ends
    before the house's own. In a room there is none; N opens the pane there.

**Cloned repos**

45. A cloned repo's phase file has today's time, so it is fresh, and it can recommend one of my recipes with values of
    its choosing. By hand that is accepted: it is my recipe, the values are one word each and amber, the prompt is in
    view, and I press Enter and have 1.5 s. Carry on has no one looking, so it refuses a file tracked in git (spec 5).

**Documents, on this branch**

46. In the ticket that changes the thing. CLAUDE.md: the map lines for the shared module, the start routes, the What
    next pane and its rules, the keys and the town's door; the State line (`House.recommended`); a Starts line in the
    Contracts (the file, its two lines, 90 days); the Env line (`STARTS`); `/runs` and `/sessions` (`step`, the 409).
    GLOSSARY.md: the terms in Further Notes. The server's README names the starts log beside the journal. The web README
    names no pane today and gets nothing. One CHANGELOG line, written with the keys and extended by the signpost's
    ticket. No ADR: 0011 holds, since a step is still a recipe of my file and `where` is still the recipe's.

## Testing Decisions

A good test does what I do, or what the phase file, `gh` or `claude` does, and reads what comes out: a State frame, a
line of the starts log, the arguments the fake `claude` got, the words on the page. It never looks inside a module. The
planning is done, so I picked the seams (the places a test can hook in) without another question. All of them exist
already; the highest is the State over the stream, and nothing new is needed.

- **The State over the stream** (the main seam): the real server with the fake `claude` and `gh` in temp folders, read
  as the phase file's tests do. A step that matches, one that doesn't, and a recipes file that appears, changes and
  breaks between polls. Then started: post `/runs` with `step`, and see `started` in the next frame; rewrite the file
  with another phase and it stays; restart the server on the same starts log and it stays; change the current spec's
  state and it goes; put the state back and restart, and it stays gone; a fake merge dated before the start leaves it;
  one dated after leaves it under an older file and ends it once the file is rewritten, and not while the session still
  works; another value for a blank in the file ends it, and a value I changed before the start doesn't leave it ready.
  On its way: while the fake `claude` holds the first start, `starting` shows and a second `recommended` request gets
  409; a fake `claude` that outlives the time limit leaves the step started. Prior art: the phase file's, the merged
  PRs' and the runs' tests, and the hold tests that restart a server.
- **The routes and the starts log** (HTTP, the same server): each 400 of decision 16 with nothing started; a request
  without `step` as today; the exact arguments to `claude` the same with and without it; the exact line for each row and
  each `offer`, `changed` among them (a label the file no longer names, and a value it has since changed); the file read
  at the request, not the last poll's; no line for a failed start or a continue; no prompt text in the file; the journal
  unchanged by a start; a line of 89 days kept, one of 91 dropped and one that can't be read kept at open; a log that
  can't be written logged once, the start still counted. Prior art: the runs, recipes and journal tests.
- **The shared rules as a table** (pure): the match (NFC, spaces, case, two of one label), the blanks and the fill (the
  existing tests move with them, plus `constructor`), and the prototype's 22 cases for the same step and the plan
  moved.
- **The pane's words as a table** (pure): the two lines (an ask, a stuck lead, the 7-day limit), every row of
  decisions 28 and 32 in their order, `sent` for
  each way a prompt can differ. Prior art: the plan line's words.
- **The pane in a browser** on a stubbed State, beside the What next tests: N then Enter posts the right body after the
  second and the undo window; Enter too early, Esc in the window, Enter in a field; opened by keyboard from the work
  view's button; a refused and a missing blank, with 1, the text and Cmd+Enter; each key line of decision 36; the old
  row and the started row, by key and by click; an unknown label; the pane following a changed step untouched, and
  holding it touched with the typed text kept; a PR button opening the PR pane; and a house with no phase file showing
  the rows and words it shows today. Also: Enter before the recipes are read; the own row picked before they come;
  the keyboard in a field holding the row while the file changes; a folded started row turning ready, untouched and
  touched; the undo window stopped by another pick, a changed row, a changed step and a closed pane, and Space, Enter
  and a digit in it; `starting` arriving in the window; recipes that can't be read; and a blank left in a prompt
  edited by hand.
- **The signpost**: the layout's own tests (when it stands; at all twelve lots a place that is dry, on its lot, clear
of every house and of everyone with full doors, and on the camera's side of its house) and one browser test (the list's
  button opens the pane). The frame budget's test must stay green, with a signpost at one of the busy town's houses.
- Tests that pin today's behaviour and change with it: "Cmd+Enter in the prompt starts too", and the picks after which
  a digit is pressed on the page.
- **Live checks,** run by an agent in the review stage. Port 4791, never 4777; every `FUNTOWN_*` path in a temp folder
  `$T`, never the real `~/.funtown`; every browser headless. `$P` is `~/dev/funtown-livecheck`, added to the test
  server only, with its `FUNTOWN_URL` set in its local settings. The recipe is cheap ("Say the word {word}, then the
  word {other}"), on Haiku.
  1. A hand-written phase file in `$P` with a plan and a next step, `word` good and `other` refused. The pane shows two
     lines, the open row, one amber and one red field, and Start waits. Press 1, type the word, Esc out of the field,
     wait a second, Enter: a run starts. Open the pane again: "started just now", folded. Rewrite the file with
     another phase: still started. Restart the server: still started. Read the starts log: one line, `recommended`,
     `filled`, `ready`. Then both blanks good, with another value for `word`, by N and Enter alone: `named`.
  2. `next` with a label that isn't in the file: the yellow note, and Enter says why. The file set 4 days back
     (`touch -t`): "last known, 4 days old", filled; Enter and Cmd+Enter say why; a click on Start starts it.
  3. A house with no phase file: the pane beside the base branch's, two screenshots with the same words and rows. The
     base's first, from a server built in a throwaway worktree of `feature/plan-and-next` on the same port and stopped
     before this branch's starts.
  4. The town: the signpost stands while the step is ready, goes while a lead works there and once the step is
     started, and a click opens What next. Screenshots of each.
- The command: `npm test` (ESLint, the build, Vitest, then Playwright). The pure and server tests alone:
  `npx vitest run`.

## Out of Scope

- The plan's list on P (`plan-key`), carry on (`carry-on`, `carry-on-shows`), and the command that prints the count.
- The three keyboard traps and the calm work view: spec 2 did them. The work view's "next:" line stays as it is.
- Choosing a step for a house whose file names none, and filling the blanks of other recipe rows from what the house
  knows (parked 2026-12-19).
- Starting any other row by plain Enter.
- Recording a start from another row, a terminal or a continue as the started step.
- Checking which PR belongs to a spec, or a spec's state against GitHub.
- A next step outside a plan: the workflow writes one only by hand today.
- Of the parked line of 2026-12-25 this spec takes two that sit in the pane: the reason is text and not a hover (5),
  and a label that doesn't show has words (7). The rest stays parked, those two on the plain list as well.

## Further Notes

**What this spec changed from the planning, and why.**

- `step` carries the row and how it was sent, not a second label. The start line needed both, and New session and an
  empty own prompt were the same call.
- Starts are kept in a log of their own and not in the journal, where an older server would delete them.
- The plan's move is judged by the merge's time and by the specs both plans have, not by the merged count or by any
  change of the plan.
- A session still at work keeps its step started, whatever merges meanwhile.
- The pane follows a changed file until it is touched. The planning didn't say.
- The prompt isn't tinted, and the signpost stands where each lot shows it best, not always right of the door.
- A digit after a pick is typed into the blank, so looking through rows by digits needs Esc between two that have
  blanks. That is the price of the keyboard going to the blank.

**Where the prototypes are.** Local, in the spec's scratch folder: the started rule's 22 cases and the signpost's
search. They are throwaway and nothing imports them.

**Tickets, about 850 lines with tests.**

1. The shared rules: the module, the moved blanks and fill, the match, the same step, the plan moved, the 3-day rule.
   Blocked by nothing.
2. The start line: `step` on both routes with its 400s, the starts log and its 90 days, the page sending `row` from
   every start it has today. After 1.
3. Known and started: the recipes read at the poll, `House.recommended`, the starts rebuilt from the log, on its way
   and its 409, the `over` line. After 2.
4. The two lines, and the words for a plan with no next step, with the PR buttons. After 1.
5. The recommended row: the match, the fields, the tags, the notes, following the file, `sent` and `blanks` in the
   post. After 3 and 4.
6. The keys: the pane's focus, Enter with its second and undo window, the key line, the first empty blank, Cmd+Enter
   from any field, the key sheet. The CHANGELOG line and the last documents. After 5.
7. The signpost. After 3 and 6. Cut it loose if the PR grows too big; nothing else needs it.

**For the specs that follow.**

- `plan-key` (4): its button goes at the end of line 2, which shows only for a house with a plan. P is free on this
  pane. The pane has the focus when it opens, so P works at once.
- `carry-on` (5): use the shared module for the match, the fill and the same step; its rule 7 is decision 9 with every
  blank filled. Started here is a mark for a person: a click passes it, and it is written after `claude` has answered.
  Carry on needs its own record, written before the start and refusing when the write fails, and it must count the
  `recommended` start lines too. The accepted gap of decision 10 is not good enough there. A file with a time in the
  future is never old here; carry on has to treat it as old itself. `offer` and `row` are there for the gate: decision
  22 says how to read them.
- `carry-on-shows` (6): the read-only row is this row with its fields off, and Start now is its Start. The lantern
  hangs on this signpost, so it needs ticket 7. The strip goes between the two lines and the section.
- For the claude-setup session: `plan sync` need not avoid touching the file for Funtown's sake, since started no
  longer rests on its time.

**Terms to pin in GLOSSARY.md.**

- **Recommended step**: the project's next step once its label matches a recipe in the user's recipes file: What next
  shows it first, its blanks filled. _Avoid_: suggestion, the agent's pick (that is a card's).
- **Started step**: a recommended step the user has started from What next since the plan last moved, or whose session
  is still at work. _Avoid_: taken, done.
- **The plan moved**: a PR merged in the house, a spec of the plan changed state, or the house has another plan.
  _Avoid_: progress.
- **Starts log**: the file that holds one line per session started from Funtown: the row it came from, and for a
  recommended step whether it went out as named. _Avoid_: journal (that is the letters' and Morning's).
- **Signpost**: the small wooden post with an arrow beside a house while its recommended step is ready and nobody works
  there. Quiet; a click opens What next. _Avoid_: flag, stop sign.
