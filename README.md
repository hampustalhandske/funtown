# Funtown

A local web page for running your Claude Code work. It shows the Claude Code sessions in
the projects you add in Settings as a small town (`/`), with a work view (`/work.html`) that
opens a background session's live terminal in the page and lets you answer permission
requests, questions and plans from cards.

Early and in progress.

## Requirements

- macOS
- Node.js 22.18 or later
- Claude Code 2.1.345 or later (`claude --version`)

## Run it

    npm install
    npm start               # serves http://127.0.0.1:4777

`npm start` builds the page, then adds Funtown's hooks to Claude Code's `settings.json` (in
`$CLAUDE_CONFIG_DIR` when set, else `~/.claude`), so they stay current with each update;
`npm run install-hooks` does only that step. `npm run uninstall-hooks` removes them again,
leaving your own hooks as they were.

### Run it in the background

Funtown's server can run as a macOS Launch Agent (macOS's way to start a program at login and
restart it after a crash), so the town is at http://127.0.0.1:4777 whenever you are logged in,
with no terminal open. In your main checkout, not a git worktree, which would be deleted
(the command refuses and names the main checkout):

    npm run install-server

It builds the page, writes `~/Library/LaunchAgents/local.funtown.server.plist` with the
absolute paths of the Node you ran it with and the `claude` and `gh` it finds on your PATH
(`FUNTOWN_CLAUDE` and `FUNTOWN_GH` win when set), and starts it. It prints what it wrote. It
refuses when it can't find `claude`; without `gh` it installs and warns that pull requests
won't show. The server's output goes to `~/.funtown/server.log`. It reinstalls the hooks from
the main checkout every time it starts. A server you stopped on purpose stays stopped; one that
crashed comes back.

Run `npm run install-server` again after a `git pull` (it stops the old server normally and
starts the new one), after a Node update (the plist names the Node that was used, so a removed
Node means the server can't start; the first Claude session you start or resume then adds a
`background-server` line to `~/.funtown/errors.log` naming this command), and after a
hard-killed `npm start`. If another server holds the port when you run it, it writes the Launch
Agent but doesn't start it; if that server is an `npm start`, it starts it when it stops.

`npm start` still works from any checkout. When the background server is installed it says so
first and names `npm run install-server` in its checkout, stops it, serves from its own checkout, and
starts the background server again when it stops (Ctrl+C, a closed terminal, a kill that can be
caught, or a crash). A `kill -9` can't be caught, so the background server stays stopped until
you run `npm run install-server`. Without a background server, `npm start` is as before.

To see its state:

    launchctl print gui/$(id -u)/local.funtown.server

To remove it:

    npm run uninstall-server

That stops it and deletes the plist. The hooks (`npm run uninstall-hooks`), `~/.funtown` and
the log stay.

### The app

Funtown also comes as a Mac app: a window on the town, so it opens from the Dock instead of a
browser tab. It is only a window; the server has to run on its own (the background server above).
Build it in your checkout:

    npm run build-app

It prints the path of the `Funtown.app` it packed (under `app/out`). Open it, or drag it to
Applications. With no server running, its window shows a waiting page that names
`npm run install-server` and opens the town as soon as the server answers. Closing the window
hides it (the Dock icon brings it back); Cmd+Q quits the app, and the server keeps running. The
app is signed ad hoc, for free, and Node is switched off inside it. More in
[app/README.md](app/README.md).

### Your own status line

The status line of a lead Funtown starts, and of the steward, is empty until you name a
command, such as the one in your own Claude Code settings:

    FUNTOWN_STATUSLINE="/path/to/status-line.sh --short" npm start

Funtown splits it at spaces and runs it without a shell, so quotes, pipes, variables and `~`
do nothing. If you need them, put them in a script of your own that starts with a `#!` line
and is executable, and name its full path. The command gets the input Claude Code sends, and
5 seconds; if it can't start or is killed, `~/.funtown/errors.log` says why. A lead keeps the
command it started with, so a change only applies to leads started after you restart Funtown.

## Privacy

Funtown listens on 127.0.0.1 only and sends nothing off your machine itself; a planned
opt-in "Suggest" button will show the exact text before sending it. It runs `gh pr list`
in each project every minute, and a second `gh pr list --state merged` every 10 minutes
for the merged-PR numbers on the stats panel, so GitHub sees those requests, and it starts one steward
session in `~/.funtown/steward` to review the pull requests you ask it to (an empty
`~/.funtown/steward.md` turns that off) and to give its word on a card when you ask for it
(the card's text goes to that session; an empty `~/.funtown/steward-card.md`
turns that off). Nothing is sent to it unless you ask. Sessions come from
`claude agents --json`, terminals from `claude attach`; the server never reads Claude
Code's own files. The only Claude Code file Funtown touches is `settings.json`, where the
installer adds and removes its own hook entries and wraps your own `statusLine` command there
(`uninstall-hooks` puts it back as it was). `npm run install-server` writes one more
file, the Launch Agent plist in `~/Library/LaunchAgents`. Every session on this Mac, and the steward,
runs a small status line script (`hooks/funtown-status-line.ts`) that sends this Mac's own
server the session id, the two usage windows (the share used and when each resets), the
session's request count and the time the script started, nothing else. It prints only what
your own status line command prints, if you have one. Each ask of a session you've added adds a line
to `~/.funtown/answers.jsonl`: when it was asked and closed, where it was answered (on a card in Funtown,
in a terminal, elsewhere, dropped when its hook ended unanswered, or never shown because Claude Code sent
no permission request for it), with its kind, how serious it was and whether you asked the Queen for her word.

## In your own terminal

Every background session (a lead, a run, the Queen, also one you started with `claude --bg`) can be opened in your own
terminal app too. Its panel ends with "Also in your own terminal": the command `claude attach <id>` and a Copy button. Paste it in a terminal. Ctrl+Z
leaves it and the session keeps running; `/exit` doesn't leave, it opens Claude's list of sessions. The session takes
the size of the terminal that opened or was resized last, so resize yours if it gets too narrow, and close the
panel and open it again if the one in Funtown looks wrong.

A session you began in your own terminal and want to go on here: type `/exit` in its terminal. Its character stays by its house's door, greyed, for 12 hours, and its panel then has a box for your next message and a Continue here button (not `/bg`, which would give it a new id).

If `claude` in your shell is something else (a function or alias that refuses to run, say), put the command's name,
one word, in `~/.funtown/attach-name.txt` (`FUNTOWN_ATTACH_NAME` names another file). Funtown reads it each time the
page loads and never runs it; anything but one word of letters, digits, `_`, `.` and `-` is logged and ignored.

## Terminal-only sessions

A terminal session you answer in its own terminal can be marked terminal-only, so its asks stay there: no card, no
chime, no alert. The "Terminal-only" button on a session's panel and cards sets the mark. To start a session marked,
set `FUNTOWN_TERMINAL_ONLY=1` in its environment (only exactly `1` counts); an alias does it, and Funtown writes
nothing into your shell setup:

    alias claude-quiet='FUNTOWN_TERMINAL_ONLY=1 claude'

The mark is set when the session starts or resumes with the variable, also over a button's off from before. Any other
event with it marks a session that has neither a mark nor an off, so a button's off holds for the rest of that start.
It does nothing on a background session (a lead, a run, the Queen).

## The 90% count

    npm run count-answers
    npm run count-answers -- --from 2026-12-08

Reads `~/.funtown/answers.jsonl` and prints how often an ask was answered in Funtown (its own terminal for a
background session included) rather than in a terminal session or elsewhere, over the five latest days with an ask;
`--from` starts the five days at that date. Asks closed without an answer and asks of terminal-only sessions are
left out of the share and printed beside it, as are lines it can't read. It writes and sends nothing and needs no
server.

## Development

    npm test

Tests use a fake `claude` and never run the real one. Changes are listed in
[CHANGELOG.md](CHANGELOG.md).

## License

MIT, see [LICENSE](LICENSE).
