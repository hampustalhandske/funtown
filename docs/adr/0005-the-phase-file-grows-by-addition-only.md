# The phase file grows by addition only and never carries what a tool reports

A project tells Funtown what Claude Code and GitHub can't through one small file,
`<project>/.claude/phase.json`. It grows only by addition: unknown fields are ignored, a field is
never changed in meaning, there is no version field, and the names `dates` and `practice` are kept
free for Life. It never carries what a tool already reports: the PR comes from `gh`, "next" is the
step after the phase in `steps`, and "now" is the phase plus what the agents are doing live.

v2 planned a bigger, versioned contract with `pr` and `escalation` fields. We took the small file
plus live signals instead, after GOAL.md's "one small, standard form" and "the town never lies": a
written PR number goes stale, a listed one doesn't.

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

## Consequences

- `goal` and `spec` join as optional one-line fields with the Desk; a value that isn't a string is
  dropped and the rest of the file stays.
- A project without the workflow needs no file, and nobody writes one for it by default.
