# The Yard moves only on what agents report, never on a guessed phase

A lead in a house's room moves on three facts its session reports, and on nothing else: it is in
plan mode (the planning table), its turn ended with helpers still out (the watch spot), or its
own fresh phase file names another step (it walks to the board and draws the next leg of the
trail). With none of them it stands at its desk. A lead whose project has no workflow therefore
stands at its desk and moves only for plan mode and for helpers being out, however busy its
house is. Funtown never works out a phase from the tool mix, a Skill call or the Agent calls.

A lead's phase is the nearest `.claude/phase.json` from its own folder up to its repo top (the
first folder holding `.git`, a folder or a worktree's file, never above the house folder). A
file in a linked worktree is always fresh, since only its run writes it. Any other file is fresh
when it was written after the lead's session started (`startedAt` in `claude agents --json`).

We weighed two other ways:

- **Guessing a phase from the tool mix.** More motion for the projects with no workflow, but
  sometimes wrong: a lead that reads files may be exploring or checking, and the picture would
  say one. GOAL.md's "the town never lies" rules it out, and ADR 0005 already takes a phase from
  the project's own file.
- **One phase per house.** A house's newest phase file is what its board shows, but a run works
  in a worktree inside the house, and a lead reading the house's file would never move for what
  its run writes. Walking up past the repo top would also hand a run with no file of its own the
  main checkout's.

Fresh was also weighed against "written since Funtown first saw the lead". That would restart
at every server restart, and the workflow writes a phase once per step, so every lead would stand
at its desk until its next step. A session's start belongs to the session and survives the restart.

## Consequences

- The busiest house's lead can stand still. That is what its session reports, and it is what the
  room shows.
- A lead already in a phase when Funtown starts keeps it only if its file was written after the
  session started; one that started later than the file stands at its desk until the next write.
- A run that has not yet moved into its worktree reads the main checkout's file, which a write
  by the main lead after the run started makes fresh, until the run's first file write moves its
  folder.
- Plan mode is read from the `permission_mode` of the session's events, a subagent's too, which
  carry the lead's mode, so a mode entered with Shift+Tab or a flag counts as well as one entered
  by a tool call. After a restart it is unknown until the next such event.
- A new fact for the room to follow comes from a hook event or a file Funtown already reads; the
  Yard sends nothing to any agent and costs no token.
- Adding a guessed phase later means a new decision that replaces this one.
