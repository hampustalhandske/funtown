# Usage comes from every listed session's status line

Supersedes ADR 0009.

`npm run install-hooks` wraps the status line command in the user's own Claude settings in
Funtown's status line script, so every session on the Mac, a terminal session or a run as much as a
lead, reports its usage windows when a reply comes. The installer records the user's `statusLine`
as it was and `uninstall-hooks` puts it back. A lead and the steward keep their own `--settings`
status line, which replaces the user's for that session, as before.

Context: ADR 0009 took usage only from leads Funtown started. Most of the user's work runs in
terminal sessions and runs, so the coins stood still and grey for most of the day. Claude Code
gives `rate_limits` only to the status line, and only after an API response; no hook field, no
`claude agents --json` row and no other `claude` command carries it, and `/usage` would need
Claude's credentials, which "no reading Claude's folder" rules out. So no source moves between
replies; what can change is how many sessions report. The server already took a reading from any
listed session whose request count changed; only the senders were missing. The installer already
reads and writes this one settings file for the hooks; it reads nothing else in Claude's folder.

We weighed two other ways:

- **Keep ADR 0009** (only Funtown's leads report). The user said no: the coins should be live.
- **Only runs carry the status line in their `--settings`.** Terminal sessions, where most replies
  happen, would still report nothing. With the user's settings wrapped, runs report through them
  anyway, since `--settings` merges over the user's settings.

## Consequences

- Every session on the Mac starts Funtown's Node script on each status line refresh (Claude Code
  debounces them at 300 ms). The script starts its detached posting copy only when the session's
  request count changed since its last post (kept in `~/.funtown/posted.json`), so an idle
  session costs one Node start per refresh, not two.
- The user's status line now depends on Funtown's checkout and on `node`. The installed command
  checks both first and runs the user's own command alone when either is gone, so a moved checkout
  or a Node update never blanks it. A script that is there but fails to load is not covered.
- The user's command runs through `/bin/sh -c`, as the shell string it is; its output and exit code
  pass through unchanged.
- With no status line of the user's own, the installer writes one that runs the script alone:
  Claude Code then shows an empty status line in every session.
- Sessions in no added project post too. They send only the session id, the two windows, the
  request count and the script's start time, only to this Mac, and the server takes no reading
  from a session it doesn't list.
- A status line command the user edits by hand after an install is rewrapped at the next install
  (every start of the background server), and an uninstall leaves a hand-edited one alone.
- Cheap to reverse: `uninstall-hooks` restores the user's command, and leads keep working as they
  did under ADR 0009.

## Amended (fourth stretch, 2026-12-22)

Spec `stretch4-fixes`. The coins lagged: a reply of a session Funtown doesn't list moved nothing,
and a lead waiting on its agents posted nothing, since its request count leaves their requests out.

- In place of "The script starts its detached posting copy only when the session's request count
  changed": the script starts its posting copy when the session's request count or either window's
  used percentage or reset time changed since its last post, and the server takes a window by its
  numbers (a later reset, or the same reset and no more left), not by the request count. An idle
  refresh repeats its numbers and still costs one Node start and no post.
- In place of "the server takes no reading from a session it doesn't list": the server takes a
  usage reading from any session that posts, listed or not, by its numbers (a later reset, or the
  same reset and no more left); it keeps nothing else of an unlisted session's post.
- Added after the spec's first test 1 (2026-12-23): by default Claude Code ran a lead's status
  line only after the lead's own requests, so a lead that only waited on its agents ran it not once
  in 5 min 38 s. `statusLine.refreshInterval` (seconds, accepted by Claude Code 2.1.355) also runs
  it on a timer. A lead's `--bg` status line and the wrapper `install-hooks` writes carry
  `refreshInterval: 30`, or the user's own value when it is smaller; `uninstall-hooks` restores the
  user's `statusLine` as recorded, with or without their own `refreshInterval`. Cost: one short
  Node run per session every 30 s, which posts nothing unless a number changed, and the user's own
  status line command runs that often too.
- The title's and the file name's "listed" is kept so that links to this ADR still work; since this
  amendment it no longer holds: usage comes from every session's status line, listed or not.
