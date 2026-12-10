# Usage comes only from Funtown's own leads

Superseded by ADR 0012 (2026-12-09): usage now comes from every listed session's status line.

The usage left in the five-hour window and the week reaches Funtown only through the status line
of a lead Funtown starts. A lead's `claude --bg` call carries `--settings` with a `statusLine`
that runs `hooks/funtown-status-line.ts`, which posts the session id, the two windows, the
request count and its start time to `/events` and prints nothing of its own. Funtown never reads
or writes the user's own Claude settings for this. A run (`--bg <prompt>`) gets no settings and
reports nothing.

Context: Claude Code gives usage nowhere else in a form Funtown may take. "No reading Claude's
folder" binds, and the status line input is the one place that carries `rate_limits`. The panel
the stats-panel spec adds says "not known yet" for as long as no such lead has replied, and that
includes the time the user spends working in a plain terminal session.

We weighed one other way to get the numbers:

- **The script in the user's own `settings.json`.** Every session on the machine would report, so
  usage would stay fresh whatever the user was doing. But Funtown would have to write the user's
  settings and know the status line command already there, to run it after its own. The installer
  already edits that file for hooks; a second kind of entry there, with a command that isn't
  Funtown's, is a bigger step than the user chose.

## Consequences

- A lead started before this shipped doesn't report until it is started again.
- A lead's status line is empty until `FUNTOWN_STATUSLINE` names a command: `--settings` replaces
  the user's own `statusLine` for that session, and the script prints nothing of its own.
- Usage can go old while the user works elsewhere, so the page judges a number by its age and
  greys it, rather than the server judging it.
- The script sends only the session id, the two windows, the request count and its start time,
  and only to this Mac. The start time lets the server ignore a late post. A change in Claude
  Code's input shape makes the numbers go old, never wrong.
- Moving to the user's own settings later means the installer owns a status line entry; this
  decision is cheap to reverse.
