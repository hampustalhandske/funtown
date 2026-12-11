# Answering a card is obvious

Status: ready-for-agent
Serves: GOAL.md's Desk ("whatever needs you ... is one click or one key away ... Short keyboard
commands do the rest") and its second success test, "at least 90% of answers to waiting sessions
are given in Funtown".

## Problem Statement

On the third stretch's own first card, a heavy card with four questions, I couldn't find how to
send. The only way was a click on a dark "Answer: ..." bar low in the card that didn't look like a
button, and Enter did nothing at all: no send and no word about why. Other keys are just as quiet:
1 to 4 do nothing on a card with several questions, Q does nothing on a heavy card, a number past
the last option does nothing, and a pane with two cards ignores every card key. Each silent key
makes me wonder whether Funtown is broken, and each lost moment pushes me back to the terminal,
which is the opposite of the 90% test. The next spec (`asks-everywhere`) turns every terminal ask
into a card (86 of 96 asks on 2026-12-09), so this has to be easy before the cards multiply.

## Solution

Every question and plan card ends in a foot that sticks to the bottom of the pane: the picks listed
one per line (on a card with several questions), then a real **Send button** in a primary colour
(green on a light card, red on a heavy one), labelled by what it sends: "Send: heldAsk", "Send 4
answers", "Approve plan", "Keep planning". While a question is unanswered it says "3 of 4 chosen"
beside it. The button is never greyed: a click on an incomplete card says what is missing and moves
there. A permission's foot holds Allow (in the same primary colour) and Deny.

Under the button, a **key line** says why whenever a key the card takes won't act: Enter on a heavy
card ("High stakes: Enter doesn't send this card. Click the Send button."), Enter in the card's
first second, Enter on an incomplete card, a number past the last option, any answer key on a
permission, Q when the Queen's word is off or already on its way. No card key is silent any more.

On a card with several questions, 1 to 4 choose in the **current question** (a green rule on its
left), which then moves to the next unanswered one. A plan takes 1 (Approve) and 2 (Keep planning).
Q asks the Queen on every card once its first second has passed. A pane holding two cards says "Two
cards here: click the one to answer" when a card key is pressed. ADR 0004 is kept as written: Enter
still sends only an armed low or medium card; only what a refused Enter shows changes. ADR 0003 is
kept: Q is one ask per press. Nothing the server sees changes.

The look is the prototype's take A: `.scratch/third-stretch/assets/answering/take-a-*.png` (the
shots show a greyed button on an incomplete card; the build keeps it enabled, see below).

## User Stories

1. As a user, I want a button at the foot of every question and plan card that looks like a button, so that I find how to send without help.
2. As a user, I want the Send button labelled by what it sends ("Send: heldAsk", "Send 4 answers", "Approve plan"), so that I know what a click does before I click.
3. As a user, I want the Send button green on a light card and red on a heavy one, so that its colour tells me how much the click weighs.
4. As a user, I want the foot to stay at the bottom of the pane while a long card scrolls, so that the Send button is always on screen.
5. As a user, I want the foot to stay on screen in a short pane too, so that a small window never hides the button.
6. As a user, I want my picks listed one per line above the Send button on a card with several questions, so that I can read all four answers in one place before I send.
7. As a user, I want an unanswered question shown as "not chosen yet" in that list, so that I see the gap without scrolling.
8. As a user, I want "3 of 4 chosen" beside the button while a question is unanswered, so that I know the card isn't ready.
9. As a user, I want a click on Send on an incomplete card to say what is missing and take me to it, so that a click is never dead.
10. As a user, I want the Send button never greyed, so that I never click a button that does nothing.
11. As a user, I want a heavy card to say "High stakes: click to send" beside its button at all times, so that I know Enter isn't the way before I try it.
12. As a user, I want Enter on a heavy card to say "High stakes: Enter doesn't send this card. Click the Send button." and ring the button, so that I learn the rule at the moment I hit it.
13. As a user, I want Enter in a card's first second to say "One moment: Enter sends a second after the card shows", so that the arm rule explains itself.
14. As a user, I want Enter on an incomplete card to say "1 left: choose an answer for Size first" and make that question current, so that the next number I press answers it.
15. As a user, I want Enter on an armed light card to work exactly as today (the undo window, then the send), so that the habit I have keeps working.
16. As a user, I want the key line to go after 4 s and be replaced by a newer one, so that it never piles up or goes stale.
17. As a user, I want the key line read out by a screen reader (a status), so that it reaches me without looking.
18. As a user, I want 1 to 4 to choose in the current question of a card with several questions, so that I can answer a four-question card from the keyboard.
19. As a user, I want the current question marked by a green rule and the number keycaps only on its options, so that I see which question my keys go to.
20. As a user, I want the current question to move to the next unanswered one after a choice, so that 1, 3, 2, 1 answers four questions in a row.
21. As a user, I want a click on an option to move the current question on too, so that the mouse and the keys keep the same place.
22. As a user, I want a multi-select question to stay current after a choice, so that I can choose several options in it.
23. As a user, I want a number past the last option to say "Size has 3 options", so that a wrong number is never silent.
24. As a user, I want 1 and 2 to choose Approve and Keep planning on a plan, and 3 or 4 to say "A plan has two answers", so that plans take the same keys.
25. As a user, I want Enter or a number on a permission to say "A permission is answered by a click: Allow or Deny.", so that I know why the keys don't answer it.
26. As a user, I want Allow on a permission shown as the primary button and Deny beside it, so that the two choices look like buttons too.
27. As a user, I want Enter in an "Other" box to leave the box, keep my text and say "Typed. Press Enter again to send", so that typing my own answer flows into sending it.
28. As a user, I want that line to say "Typed. Click the Send button to send." on a heavy card or a card that takes no keys, so that the line never promises a key that won't work.
29. As a user, I want Enter in a plan's note to make a new line, so that I can write a note of several lines.
30. As a user, I want Q to ask the Queen on a heavy card once its first second has passed, so that I can get her word on exactly the cards that need it most.
31. As a user, I want Q to say "The Queen's word is off for this card" when her word is off or it is her own card, so that Q is never silent.
32. As a user, I want Q to say "The Queen is already on it" while her word is queued or being written, and "Her word is on the card" once it is ready, so that a second Q explains itself.
33. As a user, I want Q in a card's first second to say "One moment" like Enter, so that both keys follow the same arm rule.
34. As a user, I want the Q keycap on "Ask the Queen" only when Q would ask, and the Enter keycap on the Send button only when Enter would send, so that a keycap always means the key works now.
35. As a user, I want the Queen's slot above the foot on every card, so that the Send button is always the last thing on the card.
36. As a user, I want a pane with two cards to say "Two cards here: click the one to answer" when I press Enter, 1 to 4, Q or D, so that I know why the keys don't act.
37. As a user, I want the undo window to name what it sends ("Sending 4 answers...", "Sending heldAsk...", "Sending Approve plan..."), so that I can stop the right thing with Esc.
38. As a user, I want the undo window and "Sent. The agent goes on." to take the foot's place, so that they show where the button was.
39. As a user, I want a click on Send on a complete card to send at once, as today, so that the mouse path stays one click.
40. As a user, I want D, Esc, Space and the keys inside a terminal or a text box to work exactly as today, so that nothing I know changes.
41. As a user, I want the key sheet to list the new key rules (1 to 4 on several questions and plans, Q on every card, "says why"), so that I can look them up.
42. As a user, I want the same card, foot and keys in the town's panes and in the work view, so that answering works the same on both pages.
43. As a user, I want the answer Funtown sends to be the same as today, so that the agents and the answers log see no change.

## Implementation Decisions

### Gate (G0, 2026-12-10)

- Spec 1 (`stretch-fixes`) is merged as #59 and the background server runs it. The "want to open
  it" test hold is lifted (the user: "build and ship now"). Nothing else waits: take A keeps ADR 0004.

### The card's behaviour per shape (the core; from ticket 14's pick)

"Armed" is ADR 0004's rule, unchanged: the only card in its pane, on screen for 1 s since it
appeared, since focus left a typing place and since the window came to the front; no repeats.
"Settled" below means that second has passed, whatever the card's level. "Says" means the key line.

| Card | 1 to 4 | Enter | Enter in "Other" | Q (settled) | Click Send |
|---|---|---|---|---|---|
| Low or medium, one question | Choose that option (toggle on multi-select); past the last: says "<topic> has N options" | Complete and armed: undo window, then sends. Not settled: says "One moment: Enter sends a second after the card shows". Incomplete: says "Choose an answer first" | Leaves the box, keeps the text, says "Typed. Press Enter again to send" (the arm second restarts) | Asks the Queen, undo window | Complete: sends at once. Incomplete: says what is missing |
| Low or medium, several questions | Choose in the current question, then it moves to the next unanswered | Complete and armed: undo window, then sends. Incomplete: says "N left: choose an answer for <topic> first" and makes that question current | As above | As above | Complete: sends at once. Incomplete: says what is missing and makes it current |
| High or not stated question | As the light shape of the same count | Incomplete: says what is missing first (as above). Complete: says "High stakes: Enter doesn't send this card. Click the Send button." and rings the button | Says "Typed. Click the Send button to send." | As above | As the light shape |
| Medium plan | 1 Approve, 2 Keep planning; 3 or 4 say "A plan has two answers: 1 Approve, 2 Keep planning." | Armed: undo window, then sends the chosen one. Not settled: the "One moment" line | The note is a textarea: Enter is a new line | As above | Sends at once |
| High or not stated plan | As the medium plan | Says the high-stakes line and rings the button | As above | As above | Sends at once |
| Permission, any level | Says "A permission is answered by a click: Allow or Deny." | Says the same | (none) | As above | Allow or Deny, at once |

- Order of Enter's checks on a question: incomplete first, then not settled, then heavy, then the
  undo window. A plan: not settled, then heavy, then the undo window.
- `<topic>` is the question's header without its level word (`topicOf`), else "question N".
- "Rings the button": a 1 s outline around the Send button.
- Q's other answers: no `word` on the card (her word off, or her own card) says "The Queen's word is
  off for this card"; `queued` or `writing`, or an ask in its undo window, says "The Queen is
  already on it"; `ready` says "Her word is on the card"; `idle` or `failed` asks (one request per
  press, ADR 0003). Q before the second has passed says "One moment: Q asks a second after the card
  shows".
- Unchanged: D shows and hides the raw detail; Esc closes the undo window first; Space sends a
  waiting undo at once; every key stays the terminal's inside a terminal and the text box's inside
  a typing place (except the "Other" box's own Enter above, which the card handles on the box).

### The foot

- One foot at the bottom of every card, the card's last block before the tail (raw detail, last
  step, newest letter). It holds, in order: on a card with several questions the picks list (one
  line per question: its topic, else "Question N", then the typed text or the chosen labels as
  shown, else "not chosen yet" in red italics); the button row; the key line.
- The button row, question card: the Send button, then "N of M chosen" while incomplete (one
  question: "Choose an answer to send"), then on a heavy complete card "High stakes: click to send"
  in the severity's colour. Plan card: the Send button, then the high-stakes note on a heavy plan.
  Permission: Allow ("Allow once" on a heavy card) as the primary button and Deny as an outlined
  one, then "A permission is a click". This replaces today's "Click to answer" hint.
- Send button labels: one question "Send: <the answer>" (the shown label, the typed text, or the
  labels joined by ", " on a multi-select; just "Send" when nothing is chosen); several questions
  "Send N answers"; plan "Approve plan" or "Keep planning" by the chosen tile. Today's "Answer:
  ..." on heavy cards goes.
- Colour: primary green on a low or medium card, the high red on a high or not stated card (the
  colours from `brief.ts`'s `SEVERITY` and the prototype's green; one place sets them).
- Never disabled while the card is open. It is disabled only while a send is posting (as today), so
  a double click sends once.
- A click on Send on an incomplete card: the key line names the first missing question, that
  question becomes current, its heading turns red while the line shows, and it scrolls into view in
  the pane.
- The Enter keycap shows on the Send button only while Enter would send (armed and complete, light
  card). The Q keycap shows on "Ask the Queen" only while Q would ask.
- Sticky: the foot sticks to the bottom of the pane's scrolling lines (as the act row does today in
  a panel), with the paper background and a top rule. In the plain list (no pane) it stays in
  flow, as now.
- The undo window ("Sending <what>... Esc to undo") and "Sent. The agent goes on." take the foot's
  place. `<what>`: one question's answer, "N answers", "Approve plan" or "Keep planning".
- The Queen's slot moves above the foot on every card (today it sits under the act row on a light
  card). Taken on recommendation: with the foot sticky and last, the Send button is always the
  lowest thing on the card, as in every take A shot; under it, her slot would scroll behind the
  sticky foot.

### The key line

- A line under the button row, `role="status"`, one message at a time: a new one replaces the old,
  and it goes 4 s after it showed, when a choice is made, and when the card sends.
- Its look: the prototype's pale yellow strip.

### The current question

- On a card with several questions only. It starts at the first question with nothing chosen and no
  typed text, else the first question. Its fieldset carries a green rule on its left and
  `aria-current="true"`; only its options show the 1 to 4 keycaps. Each question's heading carries
  its number in a small dark circle.
- A choice in question i (by key or click) on a single-select question moves the current question
  to the next unanswered one after i, wrapping to an earlier one; when none is left it stays on i.
  On a multi-select it stays on i. Focusing a question's "Other" box makes it current.
- Taken on recommendation: wrapping (the prototype looked only after i). Why: with question 3 left
  empty and question 4 answered by click first, the keys should still reach 3.

### keys.ts and the panes

- The card registers Enter, 1 to 4 and Q whenever it takes keys (the only card in its pane) and is
  open (not posting, not sent, no undo window running), armed or not; the card decides whether to
  act or say why. `useArmed` and `useUndo` keep their behaviour; the card reads the arm clock for
  "settled" and works out "armed" itself.
- A pane holding two or more cards (both pages' `Cards` in a pane) registers Enter, 1 to 4, Q and D
  and shows "Two cards here: click the one to answer" in a key line at the top of the pane's cards,
  with the same 4 s rule. Its cards still take no keys. Taken on recommendation over opening the
  oldest card's keys: two cards of one character are rare, and a key that may land on the card I'm
  not reading is the stray answer ADR 0004 guards against.
- Enter in an "Other" box is handled on the box itself (not composing, no modifier): it blurs the
  box, which already restarts the arm second through `keys.ts`'s focus-leave rule, and shows the
  "Typed" line.

### Contracts, ADRs and docs

- No contract change: `/answer`'s body is exactly today's for every card. No server change.
- ADR 0004 kept as written (take B, "Enter twice on heavy cards", would change it and is not built).
  ADR 0003 kept. No new ADR.
- CLAUDE.md Map, changed with the tickets: the `AnswerCard` line (the foot: picks, Send button, key
  line, sticky; the Queen's slot above the foot; Enter, 1 to 4 and Q reach the only card in a pane
  armed or not and the card says why when it won't act; 1 to 4 in the current question and on
  plans; Q on every card once settled, one ask per press; a two-card pane's line) and the `keys.ts`
  line (Enter and 1 to 4 reach the only card in a pane armed or not; the card decides).
- The key sheet (`KeySheet.tsx`'s rows): Enter ("sends a light card when the Send button shows the
  Enter key; on any other card it says why"), 1 to 4 ("an open card: chooses in the current
  question, or Approve and Keep planning on a plan; never sends"), Q ("an open card, a second after
  it shows; one ask per press").
- GLOSSARY, with this spec: Send button, Key line, Current question added; Act row reworded as the
  card's foot. CHANGELOG: one line for the branch, with the last ticket.

### Taken on recommendation (none of these is the user's)

1. Take A over B (Enter twice on heavy cards: changes ADR 0004, which the user decided) and C (one
   question per step: hides three of four questions on a heavy card, whose rule is to show
   everything uncut, and adds a step per answer). Ticket 14.
2. The Send button never greyed (found while shooting: a greyed button is itself a dead click).
3. The Queen's slot above the foot on every card (see The foot).
4. The current question wraps (see The current question).
5. A two-card pane says why on Enter, 1 to 4, Q and D rather than opening the oldest card's keys.
6. One question with nothing chosen reads "Send" and "Choose an answer to send", not "0 of 1
   chosen".
7. "Allow" becomes the primary button on a permission, as in the high-permission shot.
8. One test seam, below, not checked with the user (the map's no-question rule).

## Testing Decisions

- A good test drives the page as I do (keys, clicks, a narrow window) and checks what I see and
  what reaches the server: the button's name and place on screen, the key line's text, which
  question is current, and the body of each `POST /answer` (or that none went). No test of
  component state, class names beyond the existing `.answer-card` hooks, or how the code is split.
- **One seam: the page in Playwright on a stubbed stream**, with the page's clock paused so the arm
  second, the undo window and the key line's 4 s pass only on `clock.runFor`. Prior art:
  `tests/e2e/card-keys.spec.ts` (keys, arm, undo, `POST /answer` capture), `tests/e2e/cards.spec.ts`
  (the brief, the sticky act row at 1280 x 800), the fixtures in `tests/e2e/briefs.ts`, and
  `tests/e2e/key-sheet.spec.ts`.
- New cases, at least: every row of the table above (each cell that says something checks the exact
  line and that no answer was posted); the four-question heavy card answered by keys only up to the
  high-stakes line, then by a click; the current question's `aria-current` moving after 1 to 4 and
  after a click, wrapping, and staying on a multi-select; a click on an incomplete Send naming and
  scrolling to the missing question; the key line gone after 4 s; the Send button and the picks
  list inside the viewport at 1280 x 600 before and after scrolling a long heavy card; the two-card
  pane's line; Q on a heavy card posting `/word` after the second, and each of Q's "says" lines;
  Enter in "Other" leaving the box with the text kept; Enter in a plan's note making a new line.
- Existing cases that change with the behaviour (rewritten, never deleted without a replacement
  that catches the same break): the three `enter_never_answers_*` cases (now "says why" and the
  hint words), `two_cards_in_one_pane_take_no_card_keys` (now says the line, still sends nothing),
  `number_keys_toggle_on_a_multi_select_and_do_nothing_on_a_card_with_several_questions` (now
  chooses in the current question), `a_high_question_opens_its_stakes_first_and_its_button_names_the_act`
  (the new label), and every case that reads the "Answer: ..." or "Click to answer" text or the
  undo window's words.
- Commands: near a change `npx playwright test tests/e2e/card-keys.spec.ts` (and `cards.spec.ts`,
  `key-sheet.spec.ts`), one spec at a time; before the PR, `npm test`.

### Live checks (run by an agent in the review stage, never handed to the user)

Both run against the branch's own server on a second port, so my town and my answers log are never
touched. Live `claude` runs on the subscription login need no go; never the paid API.

**Setup (once):**

1. `uptime`; then in the branch's checkout `npm run build`.
2. `T=$(mktemp -d)`; `P=~/dev/funtown-livecheck`, the one fixed project folder I trusted for every
   live check (a fresh temp folder asks me to trust it, which stops the lead). Make it with
   `git init -q "$P"` when it is missing, and use its real path (`pwd -P`); write `["$P"]` to
   `$T/projects.json`.
3. Start the server in the background with every path in `$T`:
   `FUNTOWN_PORT=4791 FUNTOWN_URL=http://127.0.0.1:4791 FUNTOWN_PROJECTS=$T/projects.json
   FUNTOWN_ANSWERS=$T/answers.jsonl FUNTOWN_JOURNAL=$T/journal.jsonl FUNTOWN_LOG=$T/errors.log
   FUNTOWN_RUN=$T/running.json FUNTOWN_SWITCHES=$T/switches.jsonl FUNTOWN_STEWARD=$T/steward
   FUNTOWN_AVATAR=$T/avatar.json FUNTOWN_RECORDER=$T/recorder.jsonl FUNTOWN_RECIPES=$T/recipes.json
   node server/main.ts`. Its leads do not inherit `FUNTOWN_URL`: `claude --bg` hands the session to a
   long-running `claude daemon`, and the session gets the daemon's environment, so the installed hooks
   would post to the default 4777 (my town). Write `$P/.claude/settings.local.json` as
   `{"env":{"FUNTOWN_URL":"http://127.0.0.1:4791"}}` before starting any lead; the teardown removes it.
4. Open headless Chromium (the repo's Playwright, never a visible window) on
   `http://127.0.0.1:4791/work.html` at 1280 x 600. Start each lead from the page with
   `fetch("/runs", { method: "POST", headers: { "content-type": "application/json",
   "x-funtown-token": <the page's funtown-token meta> }, body: JSON.stringify({ cwd: P, where:
   "house", model: "haiku", prompt }) })` (expect 201). Don't press Q (no Queen session).

**Check 1, a real heavy four-question card.** Prompt: "Call the AskUserQuestion tool once, with
exactly these four questions and nothing else first. 1: header 'high: Focus', question 'Which
focus should we take?', options 'Asks (Recommended)', 'Play', 'Houses'. 2: header 'medium: Order',
question 'Fixes first?', options 'Fixes first', 'Alongside (Recommended)'. 3: header 'low: Size',
question 'How many specs?', options 'Five', 'Seven', 'Nine', none recommended. 4: header 'medium:
Test', question 'Test first?', options 'Yes (Recommended)', 'Later'. After the answers come back,
reply with the four answers in one line and stop." Then on the page:

1. Open the lead's pane; wait (up to 90 s) for a group named "question request" with "High" in its
   meter.
2. The Send button: a button named "Send 4 answers", red, inside the viewport (ratio 1); "3 of 4
   chosen" beside it; the picks list shows "not chosen yet" for Size. Scroll the pane's lines to the
   bottom and to the top: the button stays in the viewport both times. Screenshot.
3. Wait 1.5 s, press Enter: the key line reads "1 left: choose an answer for Size first." and the
   Size question has `aria-current="true"`. Press 3: Size shows "Nine". Press Enter: the key line
   reads "High stakes: Enter doesn't send this card. Click the Send button." Wait 2 s:
   `$T/answers.jsonl` is absent or empty. Screenshot.
4. Click "Send 4 answers": the card says "Sent. The agent goes on." and leaves; within 5 s
   `$T/answers.jsonl` has one line with `kind: "question"` and `by: "funtown"`; within 60 s the
   lead's newest letter (`GET /letters?lead=` with the token) names Asks, Alongside, Nine and Yes.

**Check 2, a plan approved with the button.** Prompt: "Call the EnterPlanMode tool. Then call
ExitPlanMode with the plan 'Write hello.txt containing hi.' Once approved, write the file and stop."
On the page: wait for a group named "plan request"; its Send button is named "Approve plan"; click
it. Proof: one more `answers.jsonl` line with `kind: "plan"` and `by: "funtown"`, and `$P/hello.txt`
exists within 60 s. If the lead never enters plan mode, record what it did and report it; change no
code for it.

**Teardown:** stop each lead (`POST /sessions/stop` from the page, or `claude stop <id>`), stop the
server, remove `$T` and `$P/.claude/settings.local.json`. `$P` stays in place, trusted, and after a run
holds only its `.git` (delete `hello.txt`, the worktrees and the rest the leads made). Record the
result lines, the two screenshots and the `answers.jsonl` lines in the PR's review notes.

Nothing here needs my eyes on a native window, so no step goes to me.

## Out of Scope

- Take B (Enter twice on heavy cards) and take C (one question per step): the weighed options in
  `.scratch/third-stretch/assets/answering/take-b-*.png` and `take-c-*.png`.
- Any change to ADR 0004's arm rule, the undo window's 1.5 s, or which cards Enter sends.
- Cards from terminal sessions, and the plan's mode named on its button ("Approve plan, back to
  auto"): spec 3, `asks-everywhere`, which builds on this foot.
- Cmd+Enter in a plan's note, and any new key beyond the table.
- Opening the oldest card's keys in a two-card pane.
- The Queen's pick marked on the tiles (ADR 0003's rule stands), and her word on every card.
- Any server, hook or contract change.

## Further Notes

- Planning: `.scratch/third-stretch/` (spec-list.md spec 2, decisions/14-answering-feels-easy.md,
  assets/answering/notes.md and proto-src/, the prototype card on the real `brief.ts`, `keys.ts`
  and `card.css`).
- Suggested ticket order: the foot and the Send button (labels, colours, never greyed, sticky,
  picks list, the Queen's slot above); the key line and Enter's lines; the current question and 1
  to 4 on several questions and plans; Q on every card and the two-card pane; the key sheet, Map
  and CHANGELOG. About 4 to 5 tickets.
- It comes before spec 3 because spec 3 multiplies the cards; spec 3's plan button label ("Approve
  plan, back to auto") is this spec's Send button with the mode added.
