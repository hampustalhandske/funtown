# A terminal session joins Funtown by resume under its own id, never by /bg

A terminal session moves into Funtown only after its terminal has exited, by Continue here:
`claude --resume <full id> --bg --settings <a lead's settings> <message>` in its own folder. Claude
Code continues it in the background under the same session id, with Funtown's settings (no
worktree, Funtown's status line), so its letters, cards and answers-log lines stay joined to one
lead. Funtown never runs or advises `/bg` for this.

We weighed `/bg` (or `←` on an empty prompt), which Claude Code's own docs point at and which works
while the terminal is still open. It gives the session a new id and a new start time and carries
only the settings the terminal was started with, so the moved session has no Funtown status line
and its earlier letters and answers belong to an id that is gone. Spec 6 took the `/bg` hint off the
panel for that reason.

## Consequences

- Surprising without context: to bring a session here the user first exits it. Funtown keeps an
  exited terminal session in its house for 12 hours as an ended terminal session, so there is
  something to click.
- While the terminal is still open, the same command makes a copy under a new id. Funtown tells a
  copy by the printed id, stops it at once and says the terminal is still open; the stopped copy
  stays in `claude agents --all`, since Funtown never removes a conversation.
- A session moved with `/bg` anyway is simply a new background session to Funtown; its old id is not
  shown as ended.
- It rests on `--resume <id> --bg` keeping the id after the terminal exits, seen live on 2.1.340 and
  rechecked at the build's start on the installed version.
