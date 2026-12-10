# server

The background server. It runs `claude` and `gh` as child processes, merges their answers with the hooks' events into
one town (houses, leads, subagents, cards, PRs, usage), and serves that town and the page (built into `web/dist/` by
`npm run build`) on 127.0.0.1:4777. The page, the Mac app and the hooks all talk to this one process.

## Where it starts

- `main.ts`: the run file. It reads the `FUNTOWN_*` paths, calls `startServer`, writes the run file and handles signals.
- `app.ts`: the request handler and `startServer`. Every route lives here, except the ones that start and stop sessions
  (`start-routes.ts`). It hands the work to the other modules: `town.ts` (the 2 s poll plus hook events, the town's
  state), `agents.ts` (runs `claude`), `workflow.ts` and `merged.ts` (phase file, `gh pr list`), `holds.ts` (cards),
  `terminal.ts` (`claude attach` and shells), `steward.ts` (the Queen), `journal.ts`, `errors.ts`.
- `types.ts`: the State the page reads. `CLAUDE.md` (Contracts) is the source of truth for fields and routes.

## How it talks to the rest

- The page and the app: HTTP, and `GET /stream` for the SSE `state` frames. Page POSTs carry the token in the page's
  `<meta name="funtown-token">` and a matching Origin.
- The hooks (`hooks/`): `POST /events` for every hook event and the status line's usage, and `POST /hold` for the ones
  that wait on an answer. Both refuse any Origin.
- `claude` (`--bg`, `agents --json`, `attach`, `stop`) and `gh` (`pr list` only): child processes, never through a
  shell, with the `CLAUDE*` variables dropped. `FUNTOWN_CLAUDE` and `FUNTOWN_GH` name other binaries.
- Files in `~/.funtown/`: projects, journal, answers, error log, run file. Tests point each one at a temp folder.

## In a fork

Run `gh repo set-default` in a fork. A repo with an `upstream` remote and no default repository reads the PR list of
the wrong repo, so the house's parcels and merged count come out wrong.

## Tests

`npm test` runs the whole suite (lint, build, Vitest, Playwright). Near a change, run the files that cover it:

    npx vitest run tests/endpoints.test.ts
    npx vitest run tests/prs.test.ts tests/merged.test.ts

The tests use the fake `claude` and `gh` in `tests/` (`fake-claude.ts`), never the real ones, and never the home folder.
