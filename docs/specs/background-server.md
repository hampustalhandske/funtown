# The background server

Status: ready-for-agent
Serves: GOAL.md, "The three-second glance: open the app on a real day, and within three seconds
you can name what needs you and what's burning", and "Not a cloud service. It runs on your Mac".
The town can only be there at a glance if its server is already running when the Mac is on.

## Problem Statement

Funtown is only there while I keep a terminal open running `npm start`. If I forget, or close the
terminal, or the Mac restarts, the town is gone, my sessions' asks are no longer held, and I only
find out when I look. The Mac app that comes next can't load a town nobody started.

Running it in the background brings its own traps. While I work on Funtown itself I still want
`npm start` from a worktree, on the same port. That `npm start` rewrites every session's hooks to
point at its worktree, and the worktree is deleted when the work is merged; if the `npm start`
dies without cleaning up, every session's hooks point at a folder that no longer exists and no ask
is held. After a `git pull` I need the background server to pick up the new code without leaving an
"unclean exit" behind. And Node, `claude` and `gh` live on my shell's PATH, which a program started
at login doesn't have; after a Node update the old Node path is gone.

## Solution

The **background server**: the Funtown server as a macOS Launch Agent (macOS's way to start a
program at login and restart it after a crash) runs it, from my main checkout.

1. `npm run install-server`, in my main checkout, builds the page, writes the Launch Agent with
   the absolute paths of the Node, `claude` and `gh` it finds, and starts it. From then on the town
   is at 127.0.0.1:4777 whenever I'm logged in, and after a crash it comes back by itself.
2. The same command is the one to run after a `git pull`, after a Node update, and to bring the
   background server back after anything stopped it. It stops the old server with a normal stop,
   so no `server unclean-exit` line is left.
3. `npm run uninstall-server` stops it and removes the Launch Agent.
4. `npm start` still works the same from any checkout, main or a worktree: when the background
   server is installed it stops it first, says so and names the command that brings it back, serves
   from its own checkout, and hands the port back when it stops (Ctrl+C, a closed terminal, a kill
   that can be caught, or a crash). A hard kill can't be caught: then the background server stays
   stopped until I run the named command.
5. The background server reinstalls the hooks from its own checkout every time it starts, so a
   hand-back or a restart always puts the hooks back where the background server lives.
6. After a Node update that removes the Node the Launch Agent names, the server can't start. The
   first Claude session I start then writes one line to Funtown's error log naming the Node path
   that's gone and `npm run install-server`, the command that fixes it.

## User Stories

**Always there**

1. As a user, I want Funtown's server to start when I log in to my Mac, so that the town is there
   without opening a terminal.
2. As a user, I want the server to come back by itself after it crashes, so that a bug doesn't
   leave me without the town for the rest of the day.
3. As a user, I want the server to stay stopped when I stopped it on purpose, so that it doesn't
   fight me.
4. As a user, I want one command to install the background server, so that setting it up takes a
   minute.
5. As a user, I want the install command to tell me what it found and wrote (Node, `claude`, `gh`,
   the checkout, the log), so that I can see what will run at login.
6. As a user, I want the install command to refuse to run when it can't find `claude`, saying so,
   so that I don't install a server that can't list sessions.
7. As a user, I want the install command to install anyway when `gh` can't be found, with a
   warning, so that a Mac without GitHub's tool still gets the town.
8. As a user, I want the install command to refuse to run from a git worktree and name my main
   checkout, so that the background server never runs from a folder that gets deleted.
9. As a user, I want running the install command again to replace the old background server
   cleanly, so that I never end up with two.
10. As a user, I want one command to remove the background server, so that I can go back to
    `npm start` only.
11. As a user, I want removing it to leave my hooks, logs and Funtown files alone, so that removing
    the server removes only the server.
12. As a user, I want the background server's own output to go to a file in `~/.funtown/`, so that
    I can read why it stopped.
13. As a user, I want the background server to use my own `claude`, `gh` and Node by absolute path,
    so that it works with the short PATH a login program gets.
14. As a user, I want the sessions the background server starts to have my shell's PATH, so that
    their hooks, `git` and `npm` work as they do when I start Funtown from a terminal.
15. As a user, I want the background server to use my Claude config folder when I installed it
    with `CLAUDE_CONFIG_DIR` set, so that it reads and writes the same settings as my terminal.
16. As a user, I want my own status line command (`FUNTOWN_STATUSLINE`) carried into the
    background server when it was set at install, so that my leads keep my status line.
17. As a user, I want nothing else from the shell I installed from carried into the background
    server, so that a test's folder or port never leaks into the server I use every day.
18. As a user, I want the background server to restart the server without taking my Claude
    background sessions with it, so that a restart never ends my work.
19. As a user, I want the background server to run without the CPU and disk throttling macOS gives
    background jobs, so that the terminals in the page stay as quick as with `npm start`.

**After a pull**

20. As a user, I want one command after a `git pull` that rebuilds the page and restarts the
    background server, so that the town runs the code I just pulled.
21. As a user, I want that restart to stop the old server with a normal stop and wait for it to
    finish, so that it leaves no `server unclean-exit` line and loses no answer.
22. As a user, I want the restart to give the old server enough time to close its sessions and
    children before it is killed, so that a slow close is never cut short.
23. As a user, I want nothing to restart on its own after a pull, so that I choose when my open
    terminals close.

**Working on Funtown itself**

24. As a developer of Funtown, I want `npm start` to stop the background server and serve from
    its own checkout, so that I can try a change on the real port.
25. As a developer, I want `npm start` to wait until the background server has let go of the port
    before it serves, so that it doesn't fail on a busy port.
26. As a developer, I want `npm start` to say it stopped the background server and name the
    command that brings it back, so that I know what to run if this terminal dies.
27. As a developer, I want `npm start` to start the background server again when it stops (Ctrl+C,
    SIGTERM, a closed terminal or a crash), so that the town comes back on its own after I test.
28. As a developer, I want the background server, when it comes back, to point the hooks at its
    own checkout again, so that a deleted worktree never holds every session's hooks.
29. As a developer, I want an `npm start` killed hard to leave the background server stopped (not
    crashing over and over against a busy port), so that the error log stays quiet.
30. As a developer, I want the named command to restore the background server and the hooks after
    such a kill, so that I recover with one line.
31. As a developer, I want `npm start` to leave the background server alone when it never served
    because another server already held the port and it hadn't stopped the background server
    itself, so that two `npm start`s don't wake a third server into a fight.
32. As a developer, I want `npm start` to work as today when no background server is installed, so
    that nothing changes for someone who never installs one.
33. As a developer, I want closing the terminal running `npm start` to stop the server cleanly, so
    that a closed tab leaves no `server unclean-exit` line.
34. As a developer, I want the install command run while `npm start` holds the port to write the
    Launch Agent but not start it, and say so, so that the background server doesn't fail against
    the port every 10 seconds; `npm start`'s hand-back starts it.

**After a Node update**

35. As a user, I want to be told which command fixes the background server after a Node update
    removed the Node it used, so that I don't have to work out why the town is gone.
36. As a user, I want that told once per Claude session I start, in Funtown's error log, so that
    the log names the fix without filling up.
37. As a user, I want `npm start`'s hand-back to name the install command instead of starting a
    background server whose Node is gone, so that it doesn't start something that can't run.
38. As a user, I want the install command to pick up the Node I run it with, so that rerunning it
    after a Node update is the whole fix.

**Plain and checkable**

39. As an engineer, I want the README to say how to install, restart, remove and recover the
    background server, so that I can run it without reading the code.
40. As an engineer, I want to see the background server's state with macOS's own `launchctl print`,
    so that the game never hides the tech.
41. As an engineer, I want the Launch Agent to be a plain plist file in `~/Library/LaunchAgents`,
    so that I can read it, and remove it by hand if Funtown is gone.

## Implementation Decisions

**Where it lives.** A new top-level `app/` folder, with a README and a line in CLAUDE.md's Map
(decision 05, item 5). It holds plain Node modules run by the root's Node; nothing in it needs
Electron, so it gets no `package.json` of its own yet. Taken on recommendation: the app's own
`package.json` arrives with Electron in the next spec, and a `package.json` without a `type` would
change how Node reads these `.ts` files.

**Modules.**

- **The Launch Agent module** (pure, no side effects at import). It owns the label
  (`local.funtown.server`), the plist path (`~/Library/LaunchAgents/<label>.plist` under the home
  folder), the plist text built from `{ node, checkout, env, log }`, reading the plist back into
  `{ node, checkout }` (or nothing when it isn't one of ours), the environment the background
  server gets from the installing shell's environment, and the line that names the fix when the
  Node is gone. It also wraps `launchctl`: is the job loaded, boot it out and wait until it is gone,
  bootstrap it. `launchctl` is `/bin/launchctl` unless `FUNTOWN_LAUNCHCTL` names another (tests).
- **The install command** (`install` and `uninstall`), behind `npm run install-server` (which
  builds the page first) and `npm run uninstall-server`.
- **The background entry**: what the Launch Agent runs. It reinstalls the hooks from its own
  checkout, then starts the server as `server/main.ts` does today.
- **`npm start`'s take-over**: what `npm start` runs after the build. It takes over, reinstalls
  the hooks from its own checkout, sets up the hand-back, then starts the server in the same
  process.
- **The event hook**: one added check (below).
- **The server's run file**: SIGHUP joins SIGINT and SIGTERM as a clean stop.

**The plist.** The research and decision 05's defaults:

- `ProgramArguments`: the Node found at install (the absolute path of the Node running the
  install command), then the background entry's absolute path. `WorkingDirectory`: the checkout.
- `KeepAlive` as `{ SuccessfulExit: false }`: restart after a crash or a failed start, never after
  a clean stop (decision 05's default). Beat `KeepAlive: true`, which would fight every clean
  stop, and `{ Crashed: true }`, which wouldn't restart after the server's own crash handler exits 1.
  `RunAtLoad: true`, written out though `KeepAlive` implies it.
- `StandardOutPath` and `StandardErrorPath`: one file, `~/.funtown/server.log` (05's default:
  launchd's output in `~/.funtown/`).
- `ExitTimeOut`: 30 seconds between the stop's SIGTERM and a SIGKILL. Taken on recommendation: the
  server's close waits for its `claude` and `gh` children, and launchd's default here is 5 s; a
  SIGKILL would leave an `unclean-exit` line.
- `AbandonProcessGroup: true`. Taken on recommendation: by default launchd kills every process in
  the job's process group when it ends, and whether anything `claude --bg` starts stays in that
  group is unknown (research, "still unknown" 7); a restart must never end a background session.
  The server's own close already ends its ptys.
- `ProcessType: Interactive`. Taken on recommendation: unset, launchd throttles the job's CPU and
  disk I/O (`man launchd.plist`), and the server drives terminals the user types into.
- `EnvironmentVariables`: `FUNTOWN_CLAUDE` and `FUNTOWN_GH` (decision 05, item 6), plus `PATH`,
  `LANG`, `LC_ALL`, `LC_CTYPE`, `CLAUDE_CONFIG_DIR` and `FUNTOWN_STATUSLINE` when the installing
  shell has them, and nothing else. `PATH` drops every entry inside a `node_modules` folder (npm
  adds the checkout's own). Taken on recommendation: launchd's PATH is `/usr/bin:/bin:/usr/sbin:/sbin`
  (checked on this Mac), so without the shell's PATH the sessions the server starts can't find
  `node` for their hooks; carrying any other `FUNTOWN_*` variable would let a test's paths or port
  into the everyday server.
- Every string is XML-escaped.

**Finding the paths.** `FUNTOWN_CLAUDE` and `FUNTOWN_GH`, when already set, win; else the first
executable `claude` and `gh` on the installing shell's PATH, kept as found (not resolved through
symlinks, so `claude`'s own updates keep working). No `claude`: the install stops with a message
and writes nothing. No `gh`: it installs and warns that PRs won't show.

**Install.** In order: refuse in a linked git worktree (the checkout's git dir differs from its
common dir), naming the main checkout; find the paths; write the plist (making the folder); if the
job is loaded, boot it out and wait until `launchctl print` no longer finds it (up to 40 s, the
exit timeout and some); then, if the server's port still accepts connections (another server,
such as an `npm start`), say so and leave the job unloaded; else bootstrap it. Print what it wrote
and where the log is. A restart is bootout and bootstrap, not `launchctl kickstart -k`, because
the plist must be read again after it is rewritten. Checked on this Mac (macOS 14.6, 2026-12-05):
`bootout` and `kickstart -k` both send SIGTERM; `bootout` returns before the job has exited (in
25 ms, against a job that took 3 s to exit), so the wait is needed; `kickstart -k` waits for the exit.

**Uninstall.** Boot the job out if it is loaded, wait until it is gone, remove the plist. Leaves
the hooks, `~/.funtown/` and the log alone, and says so; `npm run uninstall-hooks` stays separate.

**The background entry.** Runs `hooks/install.ts install` with the same Node, from its own
checkout and with its own environment (so `CLAUDE_CONFIG_DIR` applies), and waits for it. A failed
hook install is logged as `server hooks: ...` in the error log and the server still starts, so a
broken `settings.json` never keeps the town down. Then it starts the server exactly as
`server/main.ts` does (same run file, same `unclean-exit` check, same signals).

**`npm start`'s take-over.** The start script becomes the build, then the take-over (the hooks
install moves inside it). When the plist exists:

1. If the job is loaded, boot it out, wait until it's gone, and remember that this run stopped it.
2. Print one line: the background server is stopped while this runs, and if this is killed, run
   `npm run install-server` in the background server's checkout (read from the plist).
3. Reinstall the hooks from this checkout, as `npm start` does today.
4. On process exit (which a clean stop by signal, a failed start and a crash all reach through
   `process.exit`), hand back: if the plist still exists and this run either stopped the job or got
   to serve, bootstrap it, unless the plist's Node is gone, in which case print the fix instead.
   A failed bootstrap prints `launchctl`'s message and doesn't change the exit code.

With no plist, the take-over only reinstalls the hooks and serves, as `npm start` does today. It
takes over whatever port it serves on: a background server is always on the default port, and
serving beside it on another port is out of scope. Beat: a separate child process for the server
with the parent handing back, which needs signal forwarding; one process with an `exit` handler is
simpler, and `execFileSync` works inside it.

**SIGHUP.** The server treats SIGHUP like SIGINT and SIGTERM: close, remove the run file, exit 0.
A closed terminal tab sends SIGHUP; today that kills the server uncleanly and leaves an
`unclean-exit` line, and with the take-over it would also skip the hand-back.

**After a Node update.** launchd can't start a job whose program is missing: it records exit 78
(EX_CONFIG) and writes nothing to the job's output file (checked on this Mac with a missing
program, 2026-12-05). So the line naming the fix comes from the event hook, which runs with the
Node on Claude's own PATH: on a **SessionStart** event (source startup or resume, so once per
session) whose post to `/events` is refused, it reads the plist (when there is one) and, if the
Node it names doesn't exist, appends `<ISO> hook background-server: the background server can't
start: its Node (<path>) is gone; run npm run install-server in <checkout>` to the error log.
Other events, a missing plist and a present Node add nothing; any other error on the way (a plist
or module it can't load) is logged under the same step. It stays inside the hook's 800 ms and still exits 0. Beat: a shell
wrapper as the Launch Agent's program, which could log it at login but would add a shell the
binding lines don't allow; a log line on every refused event, which would fill the log.

**Contract changes (CLAUDE.md, none binding).**

- Commands: `npm run install-server` (install, and the one command after a pull, after a Node
  update or after a hard-killed `npm start`); `npm run uninstall-server`; `npm start` takes over
  from the background server and hands back.
- Env: the Launch Agent sets `FUNTOWN_CLAUDE` and `FUNTOWN_GH`; `FUNTOWN_LAUNCHCTL` (tests).
- Map: `app/`: the Launch Agent module, the install command, the background entry and
  `npm start`'s take-over.
- Logs: launchd's output goes to `~/.funtown/server.log`; the hook's `background-server` line.
- The hooks line: reinstalled from the background server's checkout on every start; the event
  hook's SessionStart check.

**GLOSSARY.** "Background server": the Funtown server as the Launch Agent runs it, from the main
checkout, at login and after a crash. _Avoid_: daemon, service.

## Testing Decisions

- A good test drives the commands and scripts as the user and launchd do (spawned with Node, with
  a temp home folder, a fake `launchctl`, the fake `claude` and another port) and checks what they
  leave behind: the plist's keys, the `launchctl` calls and their order, the hooks in a temp
  `settings.json`, the error log's lines, exit codes and printed lines. No test runs the real
  `launchctl`, loads a Launch Agent, or touches the real home folder or port 4777; the test helper
  always sets `FUNTOWN_LAUNCHCTL` and `HOME`.
- The fake `launchctl`: a small script that appends each call's arguments to a file and keeps a
  "loaded" flag in a file, so `print` answers loaded or not, `bootout` clears it (optionally after a
  delay, to test the wait) and `bootstrap` sets it.
- Seams, highest first:
  1. **The install command** (install, uninstall): the plist written (program, entry, checkout,
     keys, the carried and dropped variables, escaping), refusal in a linked worktree and without
     `claude`, the warning without `gh`, bootout before bootstrap with the wait, no bootstrap
     while the port is held, uninstall's bootout and removal.
  2. **`npm start`'s take-over**, spawned as `npm start` runs it: bootout before serving and the
     printed line; the hand-back's bootstrap after SIGINT, SIGTERM, SIGHUP and a crash; none after a
     hard kill; none with no plist; none when it never served and didn't stop the job; the fix
     printed instead when the plist's Node is gone; the hooks written from its own checkout.
  3. **The background entry**: on start, the temp `settings.json` holds the hooks pointing at its
     checkout, and the server serves; a broken `settings.json` logs `server hooks:` and it still
     serves.
  4. **The event hook**: one `background-server` line on a refused SessionStart with a plist whose
     Node is missing; none with the Node present, without a plist, or on another event.
  5. **The server's run file**: SIGHUP exits 0 and leaves no run file.
  6. **The Launch Agent module's pure parts** (Vitest, no processes): plist text and reading it
     back, the environment filter, the PATH filter, the fix line.
- Prior art: `tests/main.test.ts` (spawning the server and checking the error log and run file),
  `tests/install.test.ts` (the hooks installer against a temp `settings.json`), `tests/hook.test.ts`
  (the hook against a refused URL), the fake `claude` in `tests/fake-claude.ts`.
- Commands: `npx vitest run` (fast); `npm test` (eslint, build, Vitest, Playwright). No Playwright
  spec: the page doesn't change.

## Out of Scope

- The Mac app, its waiting page (which will also name `npm run install-server`), the menu bar icon
  and the summon key: the next two specs.
- Starting the Mac app at login.
- Running `npm install` after a pull; the install command rebuilds the page only.
- A stable Node path (a symlink, `nvm alias`): a Node update is fixed by rerunning the install.
- Serving an `npm start` on another port beside the background server.
- Rotating `~/.funtown/server.log`.
- Any change to what the page shows.

## Further Notes

- Every pick is the user's (decision 05) or the first review's fix (finding 6), except those marked
  "taken on recommendation" above. Seams were not checked with the user (no question round in this
  build); the recommended seams above are the ones built, taken on recommendation: they are the
  ones the existing tests already use.
- `kickstart -k`'s signal, an open question in the research, was answered on this Mac: SIGTERM.
  The restart still uses bootout and bootstrap, for the reread plist.
- Live checks, run by the user at the Mac (they install a real Launch Agent, use port 4777 and
  rewrite the real hooks):
  1. A real logout and login starts the background server: the town loads at 127.0.0.1:4777 with
     no terminal open, and `launchctl print gui/$(id -u)/local.funtown.server` shows it running.
  2. `npm start` from a worktree, then `kill -9` its Node: the background server stays stopped,
     the printed line named `npm run install-server` in the main checkout, and running it there
     brings the server back with the hooks pointing at the main checkout.
  3. `npm run install-server` after a pull leaves no new `server unclean-exit` line in
     `~/.funtown/errors.log`.
  4. After a Node update (or, to try it without one, an install run with a copied Node that is then
     deleted), the server doesn't start, and the first Claude session started afterwards leaves a
     `hook background-server` line in `~/.funtown/errors.log` naming `npm run install-server`.
