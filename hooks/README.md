# hooks

The scripts Claude Code runs on its own events, which tell the server what every session is doing and let it hold a
question until the user answers on a card. Each one exits 0, even when the server is down, so a broken server never fails a Claude turn.

## Where it starts

- `funtown-hook.ts`: async, runs on every event. It adds the time (`at`) and the terminal (`tty`), which it looks up only on
  SessionStart, UserPromptSubmit and Stop (within 200 ms; every other event posts `tty: null`), and posts the event to
  `/events`. It has 800 ms in all, and logs a failure to the error log instead of failing. When its environment has
  `FUNTOWN_TERMINAL_ONLY=1` (exactly `1`; empty, `0` and `true` count as unset) it adds `funtown.terminal_only: true`.
- `funtown-hold.ts`: sync, up to 24 h, for PermissionRequest only, which Claude Code fires while a session's own dialog
  shows, for a permission, a question or a plan alike. It waits on `/hold` and prints the hook output the server answers
  with (204 means released); printing nothing leaves the dialog standing. Once its request has reached the server, a
  lost connection (the server restarting) is not an answer: it posts the same event again every 2 s until the server
  replies. It adds `funtown.terminal_only: true` on the same rule, because the event hook can lose its post. It must stay a hook in the user's `settings.json`: since Claude Code 2.1.345, auto mode ignores approvals
  from hooks in skills, commands and agents.
- `funtown-status-line.ts`: the status line of every session, through the user's settings (wrapped by `install.ts`) or a lead's. It posts the session id, the two usage windows and the request count
  to `/events` and prints nothing of its own. Given arguments, it runs them as the user's own command and passes on
  its output.
  It posts only when the session's request count, or either window's used percentage or reset time, differs from the
  last ones it posted, kept in `~/.funtown/posted.json` (`FUNTOWN_POSTED`) as `{ [session]: { requests, five_hour?,
  seven_day?, at } }`, each window as Claude Code gave it; a window that is gone since is no change, and
  unchanged numbers post nothing and start no posting copy. Claude Code runs it after each request and every 30 s (the
  `refreshInterval` of a lead's status line and of the wrapper), so a lead that only waits on its agents still posts.
- `install.ts`: writes the scripts into Claude's `settings.json` (`~/.claude`, or `CLAUDE_CONFIG_DIR`). `npm run install-hooks` and `npm run uninstall-hooks` run it.
  The background server also reinstalls the hooks from its own checkout on every start.
  It also wraps the `statusLine` in the same file in `funtown-status-line.ts`, recording the user's own in
  `~/.funtown/installed.json`; uninstall puts it back exactly as recorded. The wrapper runs every 30 s
  (`refreshInterval`), or as often as the user's own `refreshInterval` when that is shorter. When the line is Funtown's wrapper but that record is gone, both leave it as it is (so it may have no 30 s timer) and print one line on stderr: set it by hand.
- `letter.md` and `ask.md`: the letter text and the ask text, printed at SessionStart. A file of the same name in
  `~/.funtown/` replaces each one; an empty file turns it off.

## How they talk to the rest

Only to the server on 127.0.0.1:4777 (`FUNTOWN_URL` changes it): `POST /events` for events, `POST /hold` for holds.
They share the JSON check in `server/json.ts` and the error log in `server/errors.ts`; the event hook and the hold hook
also share the variable's rule in `terminal-only.ts`. The three hook scripts read nothing in Claude's folder; only `install.ts` touches it, to write `settings.json`.

## Tests

`npm test` runs everything. The hook's and the status line's tests wait on the script's 800 ms post, so Vitest runs
them as a second group after the other files (`vitest.config.ts`). Near a change:

    npx vitest run tests/hook.test.ts
    npx vitest run tests/hold-hook.test.ts
    npx vitest run tests/status-line.test.ts tests/status-line-command.test.ts
    npx vitest run tests/install.test.ts

The tests start the scripts against a test server and never touch the real `~/.claude` or `~/.funtown`.
