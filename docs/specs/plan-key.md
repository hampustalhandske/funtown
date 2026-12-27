# The plan on a key

Status: ready-for-agent
Serves: GOAL.md's "One glance tells you what needs you, what's burning and where each project is heading", and "the
detail is one key away".

Gate: G0 of the fourth stretch's spec list, with one change: I can't merge now, so spec 3 (`recommended-step`) has to be
built with its PR open, not merged. This branch is stacked on `feature/recommended-step` on purpose and is reviewed
against it. Before the live checks: note `claude --version`.

## Problem Statement

"Are the specs already planned out? What are their statuses?" I ask that each time I come back to a project. Line 2 of
What next answers half of it: which plan, which spec of how many, its name and its state. What the other specs are, what
is merged, what is written and waits, and what comes after this one is in the phase file and on Funtown's State, and no
page shows it. I open the planning folder to find out, right when I'm choosing what to start.

## Solution

**P shows the plan.** In What next, P unfolds the plan's specs right under line 2 and folds them again. A small button
with the P keycap at the end of that line does the same.

- One row per spec, in the plan's order: its number, its name and its state in the words line 2 uses.
- The current spec stands out by a dark rule, an amber ground, bold and the word "now". Merged and dropped specs are
  grey, dropped ones struck through.
- A line under the list says how old the phase file is.
- From the town, P opens What next for the house N would open, with the list shown.
- Once shown it stays shown until I fold it or reload the page, also when I close and open the pane.

P only shows and hides. It never starts, picks or changes anything. A house without a plan has no button and no list.

## User Stories

1. As a user, I want P in What next to show every spec of the plan with its state, so that I see what is done and what
   is left without opening the planning folder.
2. As a user, I want P again to fold the list, so that the pane is short when I don't need it.
3. As a user, I want a button for it at the end of line 2 with its key on it, so that I find it without the key sheet.
4. As a user, I want the list right under the line that says where the plan stands, so that the two read as one.
5. As a user, I want the same numbers and state words as line 2, so that I learn them once.
6. As a user, I want the current spec marked by a word as well as by colour, so that I find it at once.
7. As a user, I want no spec marked when no state is known, so that the list never claims a place it can't know.
8. As a user, I want merged and dropped specs grey, so that what is left stands out.
9. As a user, I want a done plan to show all its specs with none marked, so that I can still read what was built.
10. As a user, I want an old file's list grey with its age, so that I don't take it for now.
11. As a user, I want a long name to wrap, so that I can read all of it without a mouse.
12. As a user, I want a long plan to scroll inside its own box with the current spec in view, so that the recommended
    step stays near.
13. As a user, I want P on the town to open What next with the plan shown, for the house N would open, so that one key
    answers the question.
14. As a user, I want the list to stay shown when I open the pane again, so that I don't press P each time.
15. As a user, I want the list to follow the phase file while it is shown, so that it never disagrees with line 2.
16. As a user, I want P to leave the recommended step, its fields and Enter as they were, so that looking is free.
17. As a user, I want p in a field to be a letter, so that typing is safe.
18. As a user, I want P to do nothing in the 1.5 s before a start goes, so that the pane doesn't move under me then.
19. As a user of a screen reader, I want a named list, the current spec told as current and a button that says whether
    the list is shown, so that it isn't only a picture.
20. As a user, I want the key sheet to list P, so that I can look it up.
21. As a user with a house without a plan, I want nothing new in the pane, so that other projects lose nothing.

## Implementation Decisions

Each decision that had a real alternative ends with "Beat:", the one it beat and why. "Spec 2" is `plan-and-next`,
"spec 3" is `recommended-step`.

**The key**

1. **P in the pane** shows or hides the list, in a house with a plan. It works at once when the pane opens, since the
   pane has the keyboard then (spec 3, decision 34). It moves no focus. It has no arm second and no undo window, because
   it starts nothing.
2. **The page's key rules hold for it as they are:** never with Cmd, Ctrl or Option, never on a held key's repeats,
   never in a composition, not with Shift, and by the character typed, so any layout works.
3. **What P does in each state of the pane:**

   | State | P |
   |---|---|
   | nothing touched, or a row open or folded | shows or hides the list |
   | a typing place has the keyboard (a field, the prompt, Run on, Agents on) | a letter there, or the select's |
   | the undo window (spec 3, decision 35) | nothing |
   | a run is on its way | shows or hides the list |
   | a lead is on its way and the page keeps what I type for it | goes to the lead, like every key |
   | the house has no plan | nothing |

   Where P does nothing, the key line says nothing. Beat: a sentence for the house without a plan, because nothing in
   such a pane promises P: it has no button and no list.
4. **Showing or hiding the list is not touching** (spec 3, decision 31). An untouched pane goes on following the file.
   It is no pick and no change to the row either: it doesn't stop the undo window, start Enter's second again or clear a
   refusal or a key line. Beat: counting it as touched, because then a pane I only looked at would hold on to
   yesterday's step.
5. **P from the town page** works exactly where N works: no pane and no key sheet open, and a marked house in the town
   or a classroom around me, its board pressed or not. It opens What next for the house N would open, with the list
   shown, also when I had folded it before. In a house without a plan it does what N does.
6. **On the work view** N does nothing, since no house is marked there, so P does nothing there either until What next
   is open. "Next step..." opens it, and then P works as in decision 1. Beat: P for some house of the list, because
   nothing on that page says which one.
7. **With another pane open** (a character's, a PR's, Settings, Morning) and no What next, P does nothing, as N. While
   What next is open, P stays its key also with the key sheet or Morning over it, as its digits do.

**The button**

8. It stands at the end of line 2, after the state chip or an old file's age, and wraps with the line. It is the keycap
   "P" and the word "plan", so its name is "P plan", in ink also when the line is grey. It is there only for a house
   with a plan, which always has a line 2.
9. **The word stays "plan" when the list is shown.** `aria-expanded` says whether it is, and `aria-controls` names the
   list's block while that is on the page. Folded, the block isn't in the page at all. Beat: the picture's "hide plan",
   because a screen reader would hear "hide plan, expanded", two answers to one question; the list under it and the foot
   line already tell the eye.
10. **A click** does what P does. The focus behaves as with every button: after a mouse click no button keeps it, a
    field that had it loses it and keeps its text (Enter's second then starts again, by spec 3's decision 35), and P and
    Enter work on the page. Pressed by Tab and Enter, the button keeps the focus, being the same element shown and
    hidden. In the undo window a mouse click still works and stops nothing, and so does Enter on the button when it has
    the focus, since Enter presses a focused button everywhere. While a start is on its way the button works too.

**The list**

11. **Where.** Under line 2, above the dashed rule that ends the two lines (spec 3, decision 23): first the list on a
    pale ground, then the foot line. No animation.
12. **The rows' content** comes from one pure function beside the plan line's words, from the plan and the page's clock.
    One row per spec in the file's order:
    - its **number**, its place from 1, the N of line 2's "spec N of M". It is plain text with no keycap look, because
      the digits pick recipes and never specs;
    - its **name**, as the State has it: one cleaned line of at most 200 characters. It wraps, inside a long word too,
      and is never cut on the page. Beat: one line with an ellipsis, because the rest would need a hover;
    - the **tag** of decision 14, on the current spec only;
    - its **state chip**, in spec 2's words, from the one table that has them: "not written", "spec written",
      "building", "PR open", "merged", "dropped", and "state unknown" for a spec without a state. It never wraps or
      shrinks. Beat: no chip for an unknown state (planning's pick), because line 2 already says "state unknown" for the
      same spec.

    A slug is not shown. Two specs may share a slug or a name, so nothing on the page keys by either.
13. **The current spec** is spec 2's: the first that isn't merged or dropped, by the shared function. When no spec of
    the plan has a known state none is marked, as line 2 then gives no place ("states unknown"). Its row carries
    `aria-current="step"`, and no other row does.
14. **The look.**

    | Row | Look |
    |---|---|
    | current, file fresh | ink rule at left, pale amber ground, bold name, tag "now", amber chip (grey if unknown) |
    | current, file old | the rule in the muted colour, no amber, bold name, tag "last known", grey chip |
    | merged | muted text; the chip pale green |
    | dropped | muted text, the name alone struck through; the chip grey |
    | any other | ink text; the chip pale blue for spec written, building and PR open, grey for the other two |

    Old is spec 2's 3-day rule by the page's clock. In an old file every row's text is muted and every chip grey. Muted
    text and the chips' words keep a contrast of at least 4.5 to 1 on their ground. Beat: "now" on an old file, because
    the page can't know that; "last known" is spec 3's word for the same thing.
15. **The foot line,** muted, under the list and outside its scroll: "From <project>'s phase file, written 2 h ago. P
    folds it." with the age in the phase badge's words. For an old file: "From <project>'s phase file, old: 6 days. P
    folds it." P is a keycap. The time is the plan's own `at`.
16. **A done plan** shows every row as the table has merged and dropped rows, and none marked. **A plan of one spec** is
    a list of one row. Neither has words of its own; line 2 has said it.
17. **A long plan.** A file may hold up to 24 specs (spec 2, decision 3). The list is as tall as its rows up to 15rem or
    35% of the window's height, whichever is less, then scrolls inside itself. A plan of seven one-line names fits
    without scrolling in a window 800 px high. Beat: letting it grow, because the list stays shown, and N then Enter
    would start a step pushed out of view.
18. **Its scroll.** The list puts its current spec in view when it is shown, and again when the current spec's place or
    the plan's name changes. A State frame that changes neither leaves my scroll alone. Only the list scrolls for this,
    never the pane. With no current spec it starts at the top. Tab reaches a list that scrolls, and the arrows scroll
    it.
19. **The pane's scroll.** When P or the button shows the list, the pane scrolls just enough to bring line 2 and the
    list into view, so P never seems dead far down the pane. Hiding it, or opening the pane with it shown already (by P
    from the town too), scrolls the pane nothing; the list still puts its current spec in view.
20. **For a screen reader** it is an ordered list named "The plan's specs", and stays a list although its own numbers
    are drawn as text. A row reads in the order number, name, tag, state: "3 What next recommends one step now
    building". Showing it announces nothing beyond the button's state, and it is no live region.
21. **It is not one of the recipe lists.** The pane's look for a recipe row must not reach these rows, and no digit,
    pick or "open row" may ever find one.
22. **The list is no layer.** Esc closes the pane as today, with the list shown or not. Beat: Esc folding it first,
    because a list that stays shown would cost one more Esc at every closing.

**Shown or hidden is kept**

23. One yes or no for the page, in memory, held above the pane with the state both pages share; it starts as no. P, the
    button and P from the town set it, and nothing else does. So N, "Next step..." and the signpost open the pane as I
    left it, in every house. A reload starts hidden, and so does L, since the two pages are two page loads. Beat: one
    per house, because the wish to see the plan is mine and not a house's. Beat: keeping it over a reload, because one
    press brings it back.
24. In a house without a plan it isn't changed, by P from the town either.

**Following the State**

25. While shown, the rows, the marks, the chips and the ages follow every State frame and the page's clock, together
    with line 2. Another plan takes the old one's place in the same list, still shown.
26. **When the plan goes** the button, the list and the foot go in that frame. When the button had the focus the page
    has it, so the keys go on working. What decision 23 keeps is not changed, so a plan that comes back shows its list
    again as I had it. Beat: hiding for good, because a file in the middle of a rewrite can lose its plan for one poll.

**The phase file is not trusted**

27. The list shows only what spec 2 has read, cleaned and bounded: at most 24 names of one line and 200 characters, and
    states from six words. Names are shown as text, never as HTML, a link or a style. The chip's colour comes from the
    known state and never from the file's own word. Nothing here is put in a prompt, a request or a log, and the server
    is not changed.

**The key sheet, and documents on this branch**

28. The key sheet gains a row after N's: key "P"; where "The What next pane; town with a marked house, classroom, no
    pane open"; what "Shows or hides the plan's specs, each with its state, the current one marked. Outside the pane it
    opens What next with them shown. In a house without a plan there is nothing to show."
29. In the ticket that changes the thing: CLAUDE.md's map lines for the What next pane (the button, the list, what is
    kept), the module with the plan line's words (the rows), the keys (P beside N) and the key sheet if its line names
    rows. One CHANGELOG line. No ADR, no new glossary term: Plan, Spec state and Current spec are spec 2's.

## Testing Decisions

A good test presses P or the button on a page fed a State, and reads what I would: the words, the marks, what has the
focus and what was posted. The planning is done, so I picked the seams without another question. Both exist already, and
the browser one is the highest that can show this, since the server doesn't change.

- **The pane in a browser on a stubbed State** (the main seam), beside the What next tests:
  - P and the button each show and hide the list; `aria-expanded`, and `aria-controls` naming a block that is there;
    the focus after P, after a mouse click and after Tab and Enter;
  - the rows' words in order; one `aria-current="step"`; none for a done plan and for one with no known state;
  - p in a blank and in the prompt is typed; P in the undo window does nothing and the start still goes as named; Cmd+P
    is left to the browser; P while a run is on its way, and while a lead is, with the letter reaching the lead;
  - after P an untouched pane still takes a changed next step, and Enter still starts the recommended step;
  - a digit with the list shown picks a recipe;
  - the list follows a changed state, a replaced plan, a plan that goes and comes back, and a file that turns old;
  - 24 specs: the list scrolls in itself with the current spec in view, and a new frame leaves my scroll alone; a name
    of 200 characters without a space widens nothing at 390 px; a name holding HTML shows as its characters;
  - closed and opened again it is shown, also for another house; after a reload it is hidden;
  - a house without a plan: no button, and P changes nothing.
- **P on the town page**, beside N's tests: a marked house, no mark, in a room, in a house without a plan, with another
  pane open, and after I had folded the list. On the work view with no pane it does nothing.
- **The rows as a table** (pure), beside the plan line's words: each state and none; the current spec first, in the
  middle, without a state among known ones, none known, none left; one spec; two with one slug; fresh and old at the
  3-day edge; the foot's words.
- **The key sheet's tests** gain P's row; the test at 390 px holds for it.
- **Live checks,** run by an agent in the review stage. Port 4791, never 4777; every `FUNTOWN_*` path in a temp folder,
  never the real `~/.funtown`; every browser headless. `$P` is `~/dev/funtown-livecheck`, added to the test server only,
  with a hand-written phase file: a plan of four specs, merged, building, not written and dropped. Screenshots of 1 and
  2.
  1. P in the pane shows the list, and P again hides it.
  2. P on the town with `$P`'s house marked opens What next with the list shown.
  3. The second row, and no other, carries `aria-current="step"`.
  4. With the list shown, close the pane and open it with N: it is still shown.
  5. Take the plan out of the file: within a poll the button and the list are gone, and P does nothing in the pane.
- The command: `npm test` (ESLint, the build, Vitest, then Playwright). The pure tests alone: `npx vitest run`.

## Out of Scope

- The plan anywhere else: on the pressed board (planning's take B, a natural second home for the same rows) and as chips
  in the work view's heading (take C, dropped for wrapping).
- Opening a spec, its PR or its tickets from a row, and starting a step for a spec that isn't the next step.
- Checking a state against GitHub: the file's word is trusted (W7).
- A key for the plan on the work view with no pane open.
- Remembering the list over a reload.
- Any change to the State, the phase file or the server.

## Further Notes

**What this spec changed from the planning, and why.** The planning is decision 05, take A.

- The button's word stays "plan"; the picture has "hide plan" (decision 9).
- A spec with no state reads "state unknown"; planning gave it no chip (decision 12).
- The current spec of an old file is tagged "last known", not "now" (decision 14).
- A plan with no known state marks no spec; planning's rule would mark the first (decision 13).
- A long list scrolls inside itself; planning drew seven specs and set no limit (decision 17).
- The pictures' "Last:" and "Plan:" and the shaded card around the two lines are gone: spec 3 set those lines.

**Tickets, about 250 lines with tests.**

1. The list in the pane: the rows' pure function, the button, the list and its foot, P in the pane, what is kept, and
   their tests. CLAUDE.md's lines for the pane and the words. Blocked by spec 3's build.
2. P from the town and a room, the key sheet's row, CLAUDE.md's keys line, the CHANGELOG line. After 1.

**For the specs that follow.**

- `carry-on` (5): nothing here for it. The list reads the plan and has no say in what is started.
- `carry-on-shows` (6): its strip goes between the two lines and the Recommended section, so under this list's foot and
  the dashed rule. P is taken on this pane and wherever N works. Pressing P must not count as an act that stops a
  countdown, for the reason in decision 4.
