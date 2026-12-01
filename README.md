# Funtown

A local web page for running your Claude Code work. It shows the Claude Code sessions in
the projects you add in Settings as a small town (`/`), with a work view (`/work.html`) that
opens a background session's live terminal in the page and lets you answer permission
requests, questions and plans from cards.

Early and in progress.

## Requirements

- macOS
- Node.js 22.18 or later
- Claude Code 2.1.325 or later (`claude --version`)

## Run it

    npm install
    npm start               # serves http://127.0.0.1:4777

`npm start` first adds Funtown's hooks to Claude Code's `settings.json` (in
`$CLAUDE_CONFIG_DIR` when set, else `~/.claude`), so they stay current with each update;
`npm run install-hooks` does only that step. `npm run uninstall-hooks` removes them again,
leaving your own hooks as they were.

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
installer adds and removes its own hook entries. Every lead Funtown starts, and the steward,
runs a small status line script (`hooks/funtown-status-line.ts`) that sends this Mac's own
server the session id, the two usage windows (the share used and when each resets), the
session's request count and the time the script started, nothing else. It prints only what
your own status line command prints, if you named one. Leads you start elsewhere don't
report. Each ask of a session you've added adds a line
to `~/.funtown/answers.jsonl`: where it was answered (on a card in Funtown, in Funtown's own
terminal, elsewhere, or never shown because it came from a terminal session or no page was
open), with its kind, how serious it was and whether you asked the Queen for her word.

## Development

    npm test

Tests use a fake `claude` and never run the real one. Changes are listed in
[CHANGELOG.md](CHANGELOG.md).

## License

MIT, see [LICENSE](LICENSE).
