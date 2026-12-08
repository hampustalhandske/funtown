# What to run next from a house

Status: ready-for-agent
Serves: GOAL.md's Yard, as reworded on this branch: "Before a run starts, you pick what it does from
the short list of next steps your workflow keeps, read and edit its exact prompt, see which agents it
says it sends, and can run it or all its agents on another model."

## Problem Statement

When a project reaches its next step, I start it by hand: I open a terminal in the right folder,
remember which skill to call, type its arguments and the absolute paths into `.scratch/`, and hope
the session doesn't land in a worktree that can't see my notes. Funtown's "Background run" only takes
a bare prompt, always in a worktree, so a planning step (grill, map, tickets) started from it writes
its notes where the house never sees them. I can't say "grill this" or "build this ticket with only
the implementer" from the house, I can't see who a step sends before it starts, and I can't put a
step or its helpers on a cheaper model without editing files.

## Solution

A **What next** pane for a house lists its next steps, the **recipes** in a file I or my workflow
write (`~/.funtown/recipes.json`). Funtown ships none and knows no skill names.

- **Where it opens:** N on the marked house in the town or inside a house's room, and the plain
  list's "Next step..." button, which replaces "Background run". It is a pane on the right: Esc
  closes it.
- **The rows:** the recipes whose phases hold the house's phase come first, under "Fits <phase>
  now"; the rest follow in file order; "Your own prompt" is always last. Each row says where it
  starts ("in the house" or "own worktree") and the agents it says it sends, as the file writes
  them. Keys 1 to 9 pick a row.
- **The picked row** shows one field per blank, the prompt (filled from the fields until I edit it
  by hand, then the fields grey), and two model choices, **Run on** and **Agents on** (Standard,
  Opus, Sonnet or Haiku, Standard each time). Start is a click, or Cmd+Enter in the prompt; it
  waits while a blank is left ("Fill spec first").
- **What starts:** a recipe with `where: "house"` starts a new lead in the house's folder with the
  prompt as its first message (a lead's settings: no worktree, the status line). Any other recipe,
  and "Your own prompt", starts a run in its own worktree, as "Background run" did. Run on adds
  `--model`; Agents on adds `CLAUDE_CODE_SUBAGENT_MODEL` and `_FORCE` through `--settings`;
  Standard adds nothing. The prompt sent is the prompt shown, one argument.
- **Afterwards:** the new lead's panel shows one line, such as "Grill this · Run on Standard ·
  Agents on Haiku", while the server runs.

With no recipes file the pane holds only "Your own prompt", which is today's run form.

## User Stories

1. As a user, I want to press N on the marked house, so that I can start its next step without
   leaving the town.
2. As a user, I want N inside a house's room to open that house's What next pane, so that I can
   start the next step while looking at its board.
3. As a user, I want the plain list's "Next step..." button in each house, so that the work view
   offers the same pane.
4. As a user, I want "Next step..." to replace "Background run", so that there is one way to start
   a run with a prompt.
5. As a user, I want the pane to list the recipes from a file I write, so that my workflow's steps
   are mine to name and change.
6. As a user, I want Funtown to ship no recipes and to know no skill names, so that a workflow
   rename never needs a Funtown change.
7. As a user, I want the recipes file read each time the pane opens, so that an edit shows without
   a restart.
8. As a user, I want the recipes that fit the house's phase listed first under "Fits <phase> now",
   so that the likely next step is at the top.
9. As a user, I want no recipe put first when the house's phase file is old or missing, so that a
   stale phase doesn't steer me.
10. As a user, I want the other recipes in the file's order, so that I decide their order.
11. As a user, I want "Your own prompt" always last, so that a bare prompt is always there.
12. As a user, I want each row to say whether it starts in the house or in its own worktree, so
    that I know where its writes land.
13. As a user, I want each row to say which agents it says it sends, as the file writes them, so
    that I see who does the work before I pick.
14. As a user, I want a row whose recipe names no agents to say nothing of agents, and one with an
    empty list to say "sends no agents", so that the row never claims what the file doesn't.
15. As a user, I want keys 1 to 9 to pick a row outside a typing place, so that I can pick without
    the mouse.
16. As a user, I want one field per blank in the picked recipe, so that a blank used three times
    is typed once.
17. As a user, I want `{house}` filled with the house's folder and given no field, so that absolute
    paths into `.scratch/` need no typing.
18. As a user, I want the prompt to show the text with the fields filled in, so that I read exactly
    what will be sent.
19. As a user, I want to edit the prompt by hand, so that I can add or change anything before it
    starts.
20. As a user, I want the fields to grey and stop filling once I edit the prompt by hand, so that a
    field never overwrites my edit.
21. As a user, I want Start to wait while a blank is still in the text, with words such as "Fill
    spec first", so that a bare `{spec}` never reaches a session.
22. As a user, I want the prompt sent to be exactly the prompt shown, so that nothing is added
    behind my back.
23. As a user, I want Start on a click or on Cmd+Enter in the prompt, so that it never starts by
    accident.
24. As a user, I want a planning recipe (`where: "house"`) to start a new lead in the house's
    folder with the prompt as its first message, so that its `.scratch/` notes land where the
    house sees them.
25. As a user, I want that lead to have a lead's settings (no worktree, the status line), so that
    it behaves like a New session that already has its prompt.
26. As a user, I want a building recipe to start a run in its own worktree, so that it builds on a
    branch apart from my checkout.
27. As a user, I want a "Run on" choice of Standard, Opus, Sonnet or Haiku, so that I can run the
    session itself on another model.
28. As a user, I want an "Agents on" choice of Standard, Opus, Sonnet or Haiku, so that I can run
    every agent it sends on another model, even one whose agent file names its own model.
29. As a user, I want Standard to add no flag, so that my workflow's own models stand.
30. As a user, I want both choices to start at Standard every time, so that a cheap choice from
    last time never carries over unseen.
31. As a user, I want no model choices on "Your own prompt", so that today's run form stays as it
    was.
32. As a user, I want no Fable in the choices, so that the costliest model is never one click away.
33. As a user, I want the new lead's panel to show the recipe and the models it started with, so
    that I can tell later what I set.
34. As a user, I want that line only on sessions started from a recipe, so that other leads' panels
    don't change.
35. As a user, I want the pane to close once a start worked, so that I see the new figure arrive.
36. As a user, I want a failed start to show the server's reason in the pane and keep my text, so
    that I can fix it and retry.
37. As a user, I want a recipes file that isn't valid to show what was dropped in the pane, so that
    I can fix the file.
38. As a user, I want a bad entry dropped alone and the rest kept, so that one typo doesn't empty
    the list.
39. As a user, I want Esc to close the pane, so that it works like every other pane.
40. As a user, I want the key sheet to list N and 1 to 9, so that I can find the keys.
41. As a user, I want the pane to open over the room as it is drawn, so that the board stays in
    view while I pick.
42. As a user, I want the server to refuse a model outside Opus, Sonnet and Haiku, a `where` other
    than house or run, and a recipe label over 60 characters, so that only allowed arguments reach
    `claude`.
43. As a user, I want the models to reach `claude` only as arguments, so that the environment
    Funtown gives `claude` still drops `CLAUDE*`.
44. As a user, I want a recipe to start only from my click, so that Funtown still sends no request
    to a running lead.
45. As a user, I want `FUNTOWN_RECIPES` to name another recipes file, so that tests and other setups
    can point elsewhere.

## Implementation Decisions

### Gate result (2026-12-07, the orchestrator)

The gate is met. W5 (GOAL.md's "in what order" and "adding another builder" dropped for the new Yard
sentence), W6 (the round-1 answers reshaped: a recipes file you or the workflow write; "the agents a
recipe says it sends, no order") and W7 (the go for two Haiku runs) were answered yes on 2026-12-05.
The two Haiku runs ran on Claude Code 2.1.337, still the installed version on 2026-12-07, so they
were not rerun:

- **A house-folder start with a prompt works.** The full command
  `claude --bg --model <m> --settings '<lead settings with bgIsolation "none", the env pair and a
  statusLine command>' "<prompt>"` started, ran the prompt, stayed in the folder, and its status line
  received the session JSON. Without `bgIsolation: "none"` a `--bg` session in a git repo moves into
  a worktree on its first file write.
- **`_FORCE` beats an agent file's model.** `--settings` `env` with `CLAUDE_CODE_SUBAGENT_MODEL` and
  `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` ran an agent whose file says `model: opus` on the forced model.
  Without `_FORCE` the file's `model:` wins.
- **From the same live checks:** a `--bg` prompt that starts with `/` runs a project's slash command;
  a plugin skill prompt (`/workflow:park ...`) runs only when the plugin is enabled for that session
  (with none it answered "Unknown command" and sat blocked); a worktree run's Write or Edit into the
  main checkout's `.scratch/` is refused at once ("This session is isolated in the worktree"), so a
  recipe that writes `.scratch/` with Write or Edit must start in the house.
- **W13** (`workflow recipes`) isn't built. This spec builds on a hand-written recipes file.

### The recipes file

- `~/.funtown/recipes.json`, or the file `FUNTOWN_RECIPES` names; `startServer` takes it as the
  `recipes` path. Funtown never writes it.
- Shape: `{ "recipes": [ { label, prompt, where?, phases?, sends? } ] }`.
  - `label`: a string of 1 to 60 characters after trimming.
  - `prompt`: a non-empty string, at most 16 KB, not starting with `-` (the `/runs` rule).
  - `where`: `"house"` or `"run"`; absent means `"run"`.
  - `phases`: phase names the recipe fits, a list of strings.
  - `sends`: the agents the recipe says it sends, a list of strings, shown as written.
- An entry with a bad `label`, `prompt` or `where` is dropped; a bad `phases` or `sends` is dropped
  alone and the entry kept. Unknown fields are ignored. Every drop is named in `problem`.
- No file gives `{ recipes: [] }` and no problem. A file that can't be read or isn't JSON of that
  shape gives `{ recipes: [], problem }`, whose words name the file and the reason. The pane shows
  the problem; it isn't logged, since the pane says it where the user acts.
- Read on every `GET /recipes`, so an edit shows the next time the pane opens.
- Beat a table built into Funtown (round 1's "a table Funtown keeps") and reading the workflow
  plugin's own folder: both make a workflow rename a Funtown change, and the second reads Claude's
  folder. ADR 0011.

### The server

- **The first ticket is a refactor.** `server/app.ts` is at 967 lines and the standards cap a file
  near 1,000. The routes that start and stop sessions (`/sessions`, `/sessions/stop`, `/runs`) move
  into a module of their own, with no change in behaviour, in its own commit. `/recipes` and the
  started lines are added there.
- **`POST /runs { cwd, prompt, where?, model?, agentsModel?, recipe? }`.** `where` is `"house"` or
  `"run"` (absent: run); `model` and `agentsModel` are `"opus"`, `"sonnet"` or `"haiku"`; `recipe`
  is the label, 1 to 60 characters. Any other value, or a field of the wrong type, answers 400 and
  starts nothing. The prompt rules, the start folders (404), the token and Origin (403) and the 500
  with a text reason stay as they are.
- **What `claude` gets** (never through a shell, each one argument, the prompt last):
  - `where: "run"`: `--bg [--model m] [--settings {"env":{...}}] <prompt>`; the settings argument
    only with `agentsModel`.
  - `where: "house"`: `--bg [--model m] --settings <a lead's settings, plus "env" with
    agentsModel> <prompt>`.
  - The env pair: `CLAUDE_CODE_SUBAGENT_MODEL: <agentsModel>` and `CLAUDE_CODE_SUBAGENT_MODEL_FORCE:
    "1"`.
  - A New session (`/sessions`) is unchanged.
  - Funtown adds no `enabledPlugins`: a recipe that calls a plugin's skill relies on the project's
    own settings enabling it, as a session started by hand does.
  - Never `--agent` or `--agents`: an `--agent` session gives its helpers that agent's name (the
    ghost rule), and no flag removes agents from a run. "Only the implementer" is the recipe's own
    words.
- **`GET /recipes`** with the page token alone (as `/letters`): 200 with `{ recipes, problem? }`;
  403 without the token.
- **`Lead.started?: { recipe, model?, agentsModel? }`** on the State: set on the lead whose short id
  a `/runs` start with a `recipe` gave, held in memory by short id. It is dropped once that session,
  having been listed, leaves the list, and a server restart drops it. A start without a recipe sets
  nothing.
- Beat writing the started line into the journal or a file: the user's round 1 asked for one line in
  the panel, and a restart losing it costs nothing the session's own terminal doesn't show.

### The page

- **A pure recipes module** (no React) holds the rules both pages share:
  - the order: fitting recipes first (a recipe fits when its `phases` holds the house's phase name,
    compared without case, and the phase file is not old), the rest in file order, "Your own
    prompt" last;
  - the blanks: a `{name}` of lowercase letters, digits and hyphens, starting with a letter; one
    field per name, in order of first use; `{house}` is the house's folder and has no field;
  - the fill: each blank replaced by its field's value in one pass over the recipe's prompt, so a
    value holding `{x}` is never filled again; an empty field leaves its blank;
  - what Start waits on: the first of the recipe's blanks still in the text ("Fill <name>
    first"), or an empty prompt. "Your own prompt" has no blanks.
- **The What next pane** is one component both pages use, like the PR pane, in a `pane` layer: Esc
  closes it. It fetches `/recipes` when it opens.
  - Heading "What next in <project>". With fitting recipes, the sections "Fits <phase> now" and
    "Other steps"; without, one list.
  - Each row: its number (1 to 9, none after the ninth), the label, a chip "in the house" or "own
    worktree", and "sends a, b" / "sends no agents" / nothing, by `sends`.
  - Picking a row (click or its number outside a typing place) opens it in place and closes the
    one open before; picking another row starts afresh: fields empty, the prompt from the recipe,
    both choices at Standard.
  - The picked recipe: its fields, the prompt box ("sent exactly as shown"), Run on and Agents on
    (Standard, Opus, Sonnet, Haiku), a line saying where it starts, and Start. "Your own prompt"
    shows only the prompt box and Start.
  - Editing the prompt by hand greys the fields and they stop filling it; a new pick undoes that.
  - Start (a click, or Cmd+Enter in the prompt box) posts `/runs` with the house's folder, the
    prompt as shown, `where`, the models chosen other than Standard and the recipe's label (none
    for "Your own prompt"). While it waits, Start is disabled. A 201 closes the pane; a failure
    shows its reason in the pane and keeps everything.
  - A `problem` from `/recipes` shows under the list, as written.
  - The footer: "From ~/.funtown/recipes.json, written by you or your workflow." (the default
    path; `FUNTOWN_RECIPES` is for tests and other setups).
- **Opening it:**
  - In the town: N with a marked house, and N inside a room (that room's house), only while no
    other pane, panel, Settings or the key sheet is open, as the arrows' rule.
  - On the work view: the "Next step..." button of each house, where "Background run" was. The old
    inline run form goes.
  - Opening What next closes the PR pane and Settings; opening one of those, or a character's
    panel, closes What next. One pane on the right at a time.
  - Inside the room, the pane opens over the room as drawn; the camera and the press don't change.
- **The started line:** a lead with `started` shows one line in its panel, "<recipe> · Run on
  <Standard|Opus|Sonnet|Haiku> · Agents on <...>".
- **The key sheet** gains N ("The marked house, or the room you're in: What next") and 1 to 9 ("The
  What next pane: picks that row").
- Beat take B (prompt first, chips above one text box): a blank used three times must be typed over
  three times, a chip click wipes typed text, and the chips hide where a recipe starts and who it
  sends until clicked.

### Decisions that bind

None changes. The prompt is one argument; the models are allow-listed arguments; the env rides
inside the `--settings` argument, so `claudeEnv()` still drops `CLAUDE*` from the environment. A
recipe starts a new session from the user's click, as "Background run" did, so "only the steward
gets requests" holds. `~/.funtown/` is Funtown's folder, not Claude's.

### Taken on recommendation (none of these is the user's)

1. Take A, the pick list (decision 11).
2. `where` absent means run, as "Background run" did.
3. A phase fits without case, and only when the file isn't old.
4. A blank's name: lowercase letters, digits and hyphens, starting with a letter; the fill is one
   pass.
5. The `/recipes` problem shows in the pane and isn't logged.
6. `Lead.started` only with a recipe; dropped when the session leaves the list.
7. N opens the pane only when the arrows would work (no other pane open), and one pane on the right
   at a time between What next, the PR pane, Settings and the panel.
8. The refactor moves the start and stop routes, the group the feature touches, out of
   `server/app.ts`.
9. The seams below, without a check with the user (the build runs without the user).

## Testing Decisions

- A good test drives the public seam and names the break it catches: what reaches `claude`, what the
  server answers, what the user sees and can press. No test of how the code is written, no mocks of
  Funtown's own modules.
- **Seam 1, the server over HTTP with the fake `claude`** (prior art: `tests/runs.test.ts`,
  `tests/houses.test.ts`, `tests/letters.test.ts`):
  - the refactor keeps every existing test green unchanged;
  - `/runs` with each `where` and model choice gives the exact argv (`s.fake.started()`), the env
    pair only inside `--settings`, a lead's settings for `house`, none for a run without
    `agentsModel`;
  - 400 for a bad `where`, model, `agentsModel`, `recipe` or field type, with nothing started;
  - `Lead.started` appears on the lead whose short id the start gave, only with a recipe, and goes
    when the session leaves the list;
  - `/recipes`: no file, a good file, a file that isn't JSON, entries with each bad field (dropped
    whole or alone, named in `problem`), `FUNTOWN_RECIPES` through the option, 403 without the token,
    an edit seen on the next call.
- **Seam 2, the page's pure recipes module** in Vitest (prior art: `web/src/urgency.ts`'s tests): the
  order (fit, old file, no phase, file order, own prompt last), blanks and `{house}`, the one-pass
  fill, what Start waits on.
- **Seam 3, the pages in Playwright** (prior art: `tests/e2e/pr-pane.spec.ts`,
  `tests/e2e/workview.spec.ts`, `tests/e2e/key-sheet.spec.ts`): N on a marked house and in a room,
  "Next step..." on the work view, number keys, fields filling and greying after a hand edit, Start
  waiting on a blank, Cmd+Enter, the post's body as the fake `claude` receives it, the pane closing
  on 201 and showing a 500's reason, Esc, the started line in the lead's panel, and the key sheet.
- Tests never run the real `claude`; the fake is `claude` and `gh`.
- Command: `npm test` (Vitest, then Playwright); near a change, `npx vitest run <file>` and
  `npx playwright test <spec>`.

## Out of Scope

- `--agents` per agent, more builders, an agent left out by flag, an order of agents (parked: "A
  run's lineup that sets how many builders ...").
- An "unblock" recipe triggered by the blocked count, and a recipes file per project.
- `workflow recipes` in the plugin (W13, a claude-setup session's work).
- A model choice on New session or on "Your own prompt".
- Keeping the started line across a server restart.
- Showing a running agent's model: no hook reports it (decision 16).

## Further Notes

- **Live checks for the user:**
  1. Write `~/.funtown/recipes.json` by hand from the planning folder's
     `assets/what-to-run-next/recipes.example.json`, with every recipe that writes `.scratch/` with
     Write or Edit set to `where: "house"` (a worktree run's write there is refused). A ready copy is
     in `.scratch/what-next/recipes.json`.
  2. Open the pane on Funtown's own house (N on the marked house, and in its room): the recipes that
     fit the phase come first, and the row chips say where each starts and who it sends.
  3. Start "Grill this" with Agents on Haiku on a throwaway topic: a new lead appears in the house
     folder (no worktree), its panel shows the started line, and its first message is the prompt as
     shown. Close it with Close session.
  4. Start "Your own prompt" from the work view's "Next step...": a run in its own worktree, as
     "Background run" did.
- `{house}`'s paths are absolute, so a run in a worktree still reads the main checkout's `.scratch/`
  (a Read there is a permission card in default mode, silent in auto mode).
- The take pages' board still shows a "working" count and a parked count, since dropped; the board
  is spec 6's treasure trail, and the pane opens over it.
- **From the end review (taken on recommendation):** `GET /recipes` also gives `file`, the path it
  read, and the pane's footer names that file, since a fixed `~/.funtown/recipes.json` was untrue
  under `FUNTOWN_RECIPES`; a 500 from a start shows the setup hint in the pane, as the old run form
  did; a start whose session is never listed within the unlisted wait drops its started line.
