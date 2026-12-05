# The Mac app's window

Status: ready-for-agent
Serves: GOAL.md, "App: a native Mac app", and "The three-second glance: open the app on a real
day, and within three seconds you can name what needs you and what's burning". The glance starts
with opening something: an app in the Dock and Cmd-Tab, not a browser tab I have to find.

## Problem Statement

Funtown lives in a browser tab. To glance at the town I have to find the right tab among many,
and when I close it by accident the town is gone until I type the address again. In my head
Funtown is an app, not a web page ("In my head, it is an app"), and since the background server
now runs from login, the only thing missing is a window of its own.

A window brings its own questions. If the server isn't running (after a Node update, or after an
`npm start` that was killed hard), a blank window or Chrome's error page tells me nothing; I need
to be told what's wrong and what to run. Closing the window shouldn't stop anything: the server
keeps holding my sessions' asks either way. And because the window is a whole browser with Node
inside it, it must not be able to load anything but Funtown's own page.

## Solution

**The app**: Funtown's own window on the Mac, built from my checkout.

1. `npm run build-app` builds the app from my checkout, with the full free signature, and checks
   the packed app before it says it's done. I open the `Funtown.app` it names, or drag it to
   Applications.
2. Opening it shows a plain window in the Dock and Cmd-Tab, named Funtown, with the town from
   127.0.0.1:4777 in it, exactly as the browser tab shows it, work view included.
3. While the server doesn't answer, the window shows the app's own **waiting page**: the server
   isn't running, the address it tries, the command that starts the background server
   (`npm run install-server` in my Funtown checkout), and that it tries again every 2 seconds. As
   soon as the server answers, the town loads by itself.
4. The red button and Cmd+W hide the window; clicking the app in the Dock (or opening it again)
   brings it back. Cmd+Q quits the app. The server keeps running either way, so asks stay held.
5. Links to the outside world (a PR on GitHub, a link in a letter) open in my default browser.
   The window never opens a second window and never leaves Funtown's own page.
6. With the window open, shown or hidden, the town counts as open for held asks, exactly as a
   browser tab does today.

## User Stories

**Opening it**

1. As a user, I want Funtown in its own window with its own Dock icon, so that I find it with
   Cmd-Tab instead of hunting through browser tabs.
2. As a user, I want the window to show the town at 127.0.0.1:4777 as the browser does, so that
   nothing I learned changes.
3. As a user, I want the work view to open in the same window from the town, so that one window
   holds all of Funtown.
4. As a user, I want the window named Funtown, so that it reads as the app in the Dock, Cmd-Tab and
   the Window menu.
5. As a user, I want the window big enough for the town when it first opens, so that I don't have
   to resize it before I can read it.
6. As a user, I want opening the app a second time to bring the open window forward rather than
   start a second app, so that I never have two windows holding the same town.
7. As a user, I want the usual Edit menu's copy, paste and select all to work in the page's text
   boxes and terminals, so that the window behaves like any Mac app.
8. As a user, I want Cmd+R to reload the page, so that I can recover a page in a bad state without
   quitting.

**When the server isn't there**

9. As a user, I want the window to show a waiting page when the server doesn't answer, so that I
   see what's wrong instead of a blank window or Chrome's error page.
10. As a user, I want the waiting page to say the server isn't running and name the command that
    starts it (`npm run install-server` in my Funtown checkout), so that I can fix it in one line.
11. As a user, I want the waiting page to show the address it tries, so that the game never hides
    the tech.
12. As a user, I want the app to try the server again every 2 seconds and load the town by itself
    when it answers, so that I never have to reload by hand after starting the server.
13. As a user, I want the waiting page to say that it tries again every 2 seconds, so that I know
    I can just wait.
14. As a user, I want the waiting page to come up when I reload while the server is down, so that
    a reload never strands me on Chrome's error page.
15. As a user, I want the waiting page to be part of the app and fetch nothing from anywhere, so
    that it shows even with no server and no network.
16. As a user, I want the town, once loaded, to handle a lost server as it does in a browser tab
    (the fog), so that a server restart doesn't throw away the page I'm on.

**Hiding and quitting**

17. As a user, I want the red button to hide the window, not quit, so that the app keeps the town
    open for held asks and comes back instantly.
18. As a user, I want Cmd+W to hide the window the same way, so that the keyboard does what the
    button does.
19. As a user, I want clicking the app in the Dock to bring a hidden window back, so that I can
    always get to it.
20. As a user, I want Cmd+Q to quit the app, so that I can close it for real.
21. As a user, I want the server to keep running when I hide or quit the app, so that my sessions'
    asks stay held and the town is there in a browser tab too.
22. As a user, I want the app, shown or hidden, to count as an open page for held asks, exactly as
    a browser tab does today, so that hiding the window never releases an ask.
23. As a user, I want a hidden window to stop drawing the town, so that the app costs nothing
    while I don't look at it.

**Safe by construction**

24. As a user, I want the window to load only Funtown's own page on 127.0.0.1 or the app's own
    waiting page, so that the app can never become a browser for something else.
25. As a user, I want links to other sites to open in my default browser, so that a PR link works
    and the app stays Funtown only.
26. As a user, I want the page to never open a second window, so that a stray link can't spawn
    windows the app doesn't control.
27. As a user, I want Node switched off inside the page, with context isolation and the sandbox
    on, so that nothing the page shows can reach my files.
28. As a user, I want the app to refuse to start when told to load an address other than
    127.0.0.1, saying why, so that a wrong setting can't point it elsewhere.
29. As a user, I want the packed app's Node switches off (it can't run as plain Node, ignores
    `NODE_OPTIONS` and refuses a debugger flag), so that the app can't be turned into a Node
    runner.
30. As a user, I want the page and the server to keep every check they have today (the CSP, the
    Host, Origin and token checks), so that the app adds no hole a browser tab doesn't have.

**Building it**

31. As a user, I want one command that builds the app from my checkout, so that making the app is
    one line.
32. As a user, I want the build to carry the full free signature (identity "-", hardened runtime
    off), so that macOS treats the app as signed without a paid certificate and it starts.
33. As a user, I want the build to check the packed app's switches and signature and fail if one
    is wrong, so that a build that is less safe than planned never looks finished.
34. As a user, I want the build to print where the app is, so that I know what to open.
35. As a user, I want Electron and its build tools to install only when the app is built or
    tested, so that the server and the page need nothing new.
36. As a user, I want the app to carry no server code, so that it stays only a window and the
    server keeps running on my own Node.

**Plain and checkable**

37. As an engineer, I want the app tested in `npm test` and CI with a hidden window, so that a
    change that breaks the window is caught before merge.
38. As an engineer, I want the tests never to show a window, take focus or put an icon in my Dock,
    so that running the tests never interrupts me.
39. As an engineer, I want the tests to use their own app data folder and server, so that they
    never touch the app I use every day.
40. As an engineer, I want a README in `app/` that says how to build, open and check the app, so
    that I can do it without reading the code.

## Implementation Decisions

**Where it lives.** `app/`, beside spec 1's background-server modules, with its own package.json
and README (decision 05, item 5). The app's package.json has `"type": "module"` (so Node keeps
reading every `.ts` in `app/` as today), `productName` Funtown, its main file as `main`, and only
dev dependencies: `electron`, `@electron-forge/cli` and `@electron/fuses` (decision 08, item 5, and
decision 05, item 3). It has its own lock file. Electron, Forge and the fuses library install only
when the app is built or tested (decision 05, item 5). The root package.json gains no dependency.

**The main file is TypeScript, run as is.** Electron 45 carries Node 24, which strips types
itself; checked on this Mac (2026-12-05) both unpacked and packed: a `.ts` main file with type
annotations runs. No compile step and no bundler. Beat: a compile step with `tsc` or Forge's Vite
plugin, which adds a build and more packages for a file of about 150 lines.

**Modules.**

- **The main file** (Electron glue, side effects): the single-instance lock, the one window, its
  web preferences, the load of the town, the waiting page and its retry, the navigation and
  new-window handlers, hide on close, quit on Cmd+Q, show on the Dock's `activate` and on a second
  launch. It uses Electron's default menu (App, Edit, View, Window), which already gives Cmd+W,
  Cmd+Q, Cmd+R and copy and paste. Beat: a menu of its own, which spec 3 can add when the menu bar
  needs it.
- **The window rules** (pure, no Electron import, tested with Vitest): `serverUrlOf(env)`, the
  address the app loads (`FUNTOWN_URL`, else `http://127.0.0.1:4777`; anything that isn't `http:`
  on host `127.0.0.1` with a port throws a plain error naming the value), and
  `navigationOf(url, server)`, which says `"stay"` for the server's own origin, `"browser"` for any
  other `http:` or `https:` URL, and `"refuse"` for everything else (`file:`, `javascript:`,
  `data:` and the rest). Taken on recommendation: the same variable the hooks already read for
  the server's address, rather than a new one; and only `127.0.0.1`, as the binding line says,
  not `localhost`.
- **The waiting page**: a fixed HTML file, its stylesheet and one small script of its own, all in
  `app/`. A strict CSP (`default-src 'none'`, its own style and script only). Its script reads the
  address from the page's query string and writes it into the text; that is all it does. No
  outside fonts, images or scripts.
- **The Forge config**: the packed app's name, bundle id (`local.funtown.app`, next to the
  Launch Agent's `local.funtown.server`), the files it carries (an allowlist: the main file, the
  window rules, the waiting page's files and package.json; nothing else from `app/`, no
  `node_modules`), the full free signature and the fuses (below).
- **The build check**: a script that reads the packed app's fuses with `@electron/fuses` and its
  signature with `codesign`, and exits non-zero naming every one that's wrong.

**Web preferences.** `nodeIntegration` off, `contextIsolation` on, `sandbox` on, `webSecurity` on,
no preload script: the page talks only to the server (binding line). `backgroundThrottling` stays
on, so a hidden window stops drawing (decision 08: no drawing while the window is hidden) while
its event stream stays connected. A neutral background colour so the window doesn't flash white.
The window opens at 1280 by 800 points, centred, with a minimum of 800 by 560. Taken on
recommendation: decision 05 left the size open; remembering the window's place is out of scope.

**Loading, the waiting page and the retry.** At start the window loads the server's address. When
a load of the main frame fails (any error but an aborted navigation), the main file loads the
waiting page with the address in its query string and starts a 2 s retry: each try is a GET of the
server's address from the main process; the first answer of any status loads the town, and no
answer waits 2 s more. Only one retry runs at a time, and it stops once the town loads. Once the
town is loaded, a lost server is the page's own business (its fog), as in a browser tab; a
reload that fails brings the waiting page back. Taken on recommendation: the retry lives in the
main file, so the waiting page needs no network access; beat a retry by `loadURL` alone, which
flashes Chrome's error page every 2 s.

**The waiting page's words** (decision 05, item 4, and the review's fix on decision 05): Funtown's
server isn't answering at the address; to start it, run `npm run install-server` in your Funtown
checkout (the same command after a Node update or a hard-killed `npm start`); it tries again every
2 seconds. Plain text, the command in a code block. Taken on recommendation: the app doesn't read
the Launch Agent to name the exact folder, since the packed app has no reliable way to know the
checkout and spec 1 already prints the folder where it matters.

**Navigation and new windows** (binding line). `will-navigate` and `will-redirect` let through
only `"stay"`; a `"browser"` URL is opened with `shell.openExternal` and the navigation stopped; a
`"refuse"` one is stopped. The waiting page itself is loaded only by the main file, never navigated
to by the page. `setWindowOpenHandler` always denies, and opens a `"browser"` URL in the default
browser; a same-origin `target="_blank"` (none today) is denied. Beat: opening same-origin new
windows in the app, which the binding line refuses.

**Hide and quit** (decision 05, item 7). The window's `close` hides it unless the app is quitting
(`before-quit` sets that). Electron's default menu sends Cmd+W through the same `close`. Cmd+Q
quits. The Dock's `activate` and a second launch (`second-instance`) show and focus the window.
`window-all-closed` never quits the app. The app starts and stops nothing of the server.

**Hidden mode, for tests.** `FUNTOWN_APP_HIDDEN=1` keeps the window hidden for the app's whole
life (no show on ready, on `activate` or on a second launch) and sets the app's activation policy
to accessory, so it has no Dock icon and never takes focus. Nothing else changes. Tests also pass
`--user-data-dir` with a temp folder, so they never share the real app's data or its
single-instance lock.

**The packed app** (decision 04, the user's decision on alerts; decision 05, item 3, and its
default on `cookieEncryption`). `electron-forge package` only, no maker and no .dmg. Signing:
`osxSign` with identity `-`, identity validation off, and the hardened runtime off for every
file (an ad-hoc app with it on can't load its own framework, decision 04). Fuses, flipped on the
extracted Electron before it is signed: `RunAsNode`, `EnableNodeOptionsEnvironmentVariable`,
`EnableNodeCliInspectArguments` and `EnableCookieEncryption` all off; the rest left as Electron
ships them. Checked on this Mac (2026-12-05): this packs, `codesign --verify --deep --strict`
passes with `flags=0x2(adhoc)` and sealed resources, the fuses read back off, and the packed `.ts`
main file runs. Beat: `@electron-forge/plugin-fuses`, a package the notes don't name, when the
named `@electron/fuses` does the same in one Forge hook.

**The build command.** `npm run build-app` at the root installs the app's dependencies from its
lock file, packs, runs the build check and prints the app's path. Taken on recommendation: one
command, so a pack is never left unchecked.

**`npm test` and CI.** `npm test` installs the app's dependencies from its lock file before the
browser tests, and the app's smoke test runs among them (decision 05, item 8). CI runs `npm test`
as today; it caches Electron's download keyed on the app's lock file. ESLint ignores the packed
output; git ignores the app's `node_modules` and packed output.

**Contract changes (CLAUDE.md).**

- Binding line, the user's word (decision 05): "The app's window loads only Funtown's own page on
  127.0.0.1, or the app's own waiting page bundled in it, with Node off inside it (context
  isolation and the sandbox on), new windows refused and outside links opened in the default
  browser."
- Map: `app/` gains the main file, the window rules, the waiting page and the Forge config, with
  their own package.json.
- Commands: `npm run build-app`; `npm test` also installs the app's dependencies and runs its
  smoke test.
- Env: `FUNTOWN_APP_HIDDEN` (tests); the app reads `FUNTOWN_URL`.
- Holds: unchanged.

**GLOSSARY.** "Waiting page": what the app shows while the server doesn't answer. _Avoid_: error
page, splash.

## Testing Decisions

- A good test drives the app the way macOS and the user do: it launches the unpacked app through
  Playwright's Electron driver against a real server, looks at what the window shows, and closes,
  hides or quits it through Electron's own calls. It never asserts on how the main file is
  written. No test shows a window, takes focus or opens a browser: every launch sets
  `FUNTOWN_APP_HIDDEN=1` and a temp `--user-data-dir`, and the default browser is the one thing
  faked (the main process's `shell.openExternal` is replaced from the test and records its URL).
- Seams, highest first:
  1. **The app, unpacked, through Playwright's Electron driver** (one spec file in the browser
     tests, against the browser tests' own server): the town loads from `FUNTOWN_URL`; the page
     has no Node (`require` and `process` undefined) and the window's preferences say sandbox and
     context isolation; the waiting page with the address when nothing answers, then the server's
     page once a server starts on that port, without a reload; closing the window hides it and the
     app keeps running; quitting ends the process with code 0; a `window.open` makes no new window;
     an outside link reaches the default browser (the fake) and the window stays on the town.
  2. **The window rules** (Vitest, no Electron): `serverUrlOf` accepts the default and a
     `127.0.0.1` address and throws on another host, another scheme or no port; `navigationOf`
     gives stay, browser and refuse for each kind of URL.
  3. **The build check**, run by `npm run build-app` on the real packed app (not in `npm test`:
     packing takes about half a minute and the check reads the result of the pack). Seen to fail
     first against a pack without the fuses.
- Prior art: the browser tests in `tests/e2e/` (the server and fake `claude` the Playwright config
  starts), the spawned-process tests in `tests/main.test.ts`.
- Commands: `npx vitest run` (fast); `npm test` (eslint, build, Vitest, the app's dependencies,
  Playwright with the app's smoke test); `npm run build-app` (the packed app and its check).

## Out of Scope

- The menu bar icon, the summon key, alerts, start at login and the opens log: spec 3.
- Esc hiding the window (left to spec 3, decision 05).
- A .dmg, a Developer ID signature and notarization (ADR 0001; the map's out of scope).
- An app icon of its own; the app shows Electron's default icon until a later spec draws one.
- Remembering the window's size and place between launches.
- Installing the app into Applications or updating it after a pull: the user rebuilds with the
  same command.
- The app starting, stopping or owning the server.
- Any change to the page, the server or the holds: the app's page counts as an open page as a
  browser tab does today (second review, finding 1; cut 5 withdrawn).
- A permission handler for the page's requests (notifications and the like): the page is
  Funtown's own and spec 3 owns alerts.
- Turning on fuses beyond the four named (the asar ones, the file protocol one).

## Further Notes

- Every pick is the user's (decisions 05, 04, 08, ADR 0001) except those marked "taken on
  recommendation" above. The seams were not checked with the user (no question round in this
  build); the recommended seams above are the ones built, taken on recommendation: the browser
  tests' Playwright already drives a real server, and the decisions name Playwright's Electron
  driver unpacked plus a separate check of the packed app.
- Live checks, by the user at the Mac (each shows a window on the screen, so none is run by an
  agent):
  1. The packed app starts: `npm run build-app` passes its check; opening the `Funtown.app` it
     names shows a window titled Funtown with the town.
  2. The waiting page, then the town: with the background server stopped, the app shows the
     waiting page naming `npm run install-server` and the address; after that command, the town
     appears within about 2 s without a click.
  3. Close hides, Cmd+Q quits, the server keeps running: the red button and Cmd+W hide the
     window, a click on the Dock icon brings it back; Cmd+Q quits; the town still loads in a
     browser tab at 127.0.0.1:4777 afterwards.
