# Funtown knows no workflow's names: next steps are recipes in a file the user or the workflow writes

A house's next steps (grill this, write the spec, build one ticket with only the implementer, run
the full pipeline) are recipes in `~/.funtown/recipes.json`: each a label, a prompt with blanks,
where it starts (in the house's folder or a run's own worktree), the phases it fits and the agents
it says it sends. The user writes the file, or the workflow prints it. Funtown reads it each time
the What next pane opens, ships none, and never names a skill, an agent or a phase in its code.

We weighed two other ways:

- **A table built into Funtown** (the first answer on "the lineup": "the standard comes from a table
  Funtown keeps"). The workflow renames its skills and agents between versions, and every rename
  would then be a Funtown change and a release.
- **Reading the workflow plugin's own folder** for its skills and agent files. That reads Claude's
  folder, which a binding line rules out, and it would still guess which skills are next steps and
  in which phase.

## Consequences

- Surprising without context: with no recipes file, the What next pane holds only "Your own
  prompt", which is the old run form.
- One setup step (write or print the file) is traded against no Funtown change for a workflow
  rename. A rename that breaks a recipe shows as a prompt that names a skill that no longer exists,
  in the user's own file.
- A recipe's `sends` is what the recipe says, shown as written; Funtown can't check it, and no flag
  removes agents from a run, so "only the implementer" lives in the prompt's words.
- The models a recipe starts with are flags Funtown sets (`--model`, and
  `CLAUDE_CODE_SUBAGENT_MODEL` with `_FORCE` through `--settings`), never fields of the file, so a
  recipe can't reach `claude` with anything but its prompt.
- A recipe that calls a plugin's skill runs only where the project enables that plugin; Funtown adds
  no `enabledPlugins`.
