# An ask is carded beside its dialog, never in its place

Every ask (a question, a plan or a permission) of every listed session, a terminal session, a lead,
a run and the steward alike, becomes a card when Claude Code fires PermissionRequest, which it does
while the session's own dialog shows. The card and the dialog are one ask in two places: the first
answer to reach Claude wins, Funtown's through the hold hook's output (an allow with `updatedInput`,
or a deny), the terminal's by the user's keys. When the terminal wins, the session's PostToolUse for
that call (paired by the `tool_use_id` of its PreToolUse) or its next moved-on event closes the card.

We weighed keeping the hold in PreToolUse, before the dialog exists, as Funtown did for questions and
plans until now. It answers only in Funtown, so a terminal session's ask could never be carded (86
unshown asks by 2026-12-09, 5 of 96 answers in Funtown), and Funtown's own terminal for a lead showed
a spinner where keys typed became a queued message. Typing into the user's terminal, `claude attach`
and cross-session messages were ruled out: macOS refuses TIOCSTI, attach refuses a terminal session,
and a message can't answer a dialog.

## Consequences

- Nothing Funtown holds blocks a session any more, so no hold is released for want of a page, and the
  hook's time limit is 24 h (Claude Code 2.1.345 keeps a hook past 7200 s).
- When the terminal answers first, Claude leaves the hook waiting and untold and ignores its late
  output; Funtown learns from the PostToolUse within a second. A sibling call's events arrive while a
  dialog is up, so only the card's own call, the end of the turn, a new prompt or another call starting
  over 2 s after the card count as moving on.
- A hold survives a server restart: the server closes without a reply and the hook, once it has
  reached the server, re-posts the same ask every 2 s, so the card comes back with its first time. An
  event lost while the server was down can leave a card up until the session's next moved-on event.
- The terminal shows Claude's own lines for a Funtown answer ("Allowed by PermissionRequest hook");
  Funtown can't draw there. A card answers even while the terminal holds an unsent message.
- A plan approved on the card returns the session to its mode before plan mode, named on the button,
  and never to `bypassPermissions`.
- It rests on PermissionRequest firing for AskUserQuestion and ExitPlanMode and on `updatedInput`
  answering them, seen live on 2.1.340 and 2.1.345 (default, auto and plan modes, terminal and `--bg`);
  the minimum Claude Code is 2.1.345. An ask whose PermissionRequest never comes is logged unshown, so
  the gap stays visible.
- Since 2.1.345 auto mode ignores approvals from hooks in skills, commands and agents. The hold hook
  must stay in the user's settings.
- With a second answering PermissionRequest hook, the first answer wins whichever hook gives it, and
  the slower hook is not killed; the card still closes on the PostToolUse.
