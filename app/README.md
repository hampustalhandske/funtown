# app

The part of Funtown that runs on the Mac outside the page: the background server and the Mac app's
window, its menu bar icon, its summon key and its alerts. The app is only a window and a watcher over
the server; it never starts or stops it. The server modules
are plain Node modules run by the root's Node.
`package.json` here belongs to the Mac app alone: Electron and its build tools are dev
dependencies installed with `npm ci --prefix app` (`npm test` does it); the root has none.

- `main.ts`: the app's main file, run by Electron as it is. It opens one window (`window.ts`) on the town at
  `FUNTOWN_URL` (default `http://127.0.0.1:4777`) with Node off in the page, context isolation
  and the sandbox on. The window is named Funtown on every page. Closing the window (the red
  button, Cmd+W) hides it, so the page keeps its state; Cmd+Q quits, and the server keeps
  running. The Dock icon and a second launch bring the window back (a second launch quits at
  once). `FUNTOWN_APP_HIDDEN=1` (tests) never shows the window or a Dock icon.
  It also owns the native parts, all wired in this file: the menu bar icon (a left click shows the window
  and brings it to the front, a right click pops up the menu), the summon key (Ctrl+Option+F,
  registered as `Control+Alt+F` once the app is ready: it shows and fronts the window, or hides the
  app when the window is in front, so the app you were in gets the keyboard back; if another app has
  the key, a line goes to stderr and the menu says so), the alerts, Start at login (a checkbox in the
  menu, only in the packed app, read from macOS each time the menu opens) and the opens log. The
  window loads `<server>/?app`, which tells the page it is inside the app. The icon, the menu and
  the alerts are worked out again on every frame of the stream and every 5 seconds.
  In hidden mode (a test) none of them reaches the Mac: the main file puts a stand-in
  (`stand-in.ts`), `funtownNative`, on its `globalThis`. It holds the icon's state, the menu's lines, the alerts and
  the summon key's register result, and offers the acts a user would do (`click`, `press`,
  `clickLine`, `clickAlert`); the stream, the rules and the opens log run for real.
- `stream.ts`: the main file's own reading of the server's `/stream`. `readFrames` is the pure
  parser of the stream's text into `state` frames; `watchTown` is the one client, with the I/O: it
  keeps the newest town, opens the stream again every 2 s after a network error or an end, and counts the
  server as lost once the stream has been down `LOST_MS` (3 s, as on the page). A frame that doesn't
  parse is skipped (the first one logged) and a throw from the main file's listener is logged: neither
  ends the connection. While the app runs,
  its stream counts as an open page for held asks.
- `loud.ts`: the loud thing, pure. `loudEntries` are the urgency list's tiers 1 to 3 (none under a
  lost server) and `loudOf` their head, which the menu, the icon and the opens log read. `iconStateOf`
  is the icon's state: the loud thing's mark `ask`, `stuck` or `burning`; else `fog` when the server
  is lost or the session list failing; else `calm`. The urgency list is the page's own module, `web/src/urgency.ts`,
  which the main file imports (with the glance and brief modules) instead of a copy.
- `castle-<state>Template.png` and `castle-<state>Template@2x.png` for `calm`, `ask`, `stuck`,
  `burning` and `fog`: the icon's images, black on transparent, so that macOS recolours them for a
  light or a dark menu bar (the name ending `Template` says so). Calm and fog are 16 by 16 points,
  a state with a mark 24 by 16. `draw-icons.ts` makes them: it draws each shape as SVG and renders
  it with Playwright's headless Chromium at both sizes. To redraw, change a shape there and run
  `node app/draw-icons.ts` from the root (give it a path, such as `node app/draw-icons.ts
  /tmp/icons.png`, to also write a contact sheet of each image on a light and a dark strip, for
  looking at); commit the PNGs. It runs by hand, never in `npm test`, and is not packed.
- `menu.ts`: the pure model of the menu bar icon's right-click menu (`menuOf`: Open Funtown, the loud
  entries head first, at most 10 and then "and N more", or the lost-server line or "Nothing needs
  you", the summon key's taken line, Open the work view, Start at login only when given, Quit). The
  main file builds the menu from it on each right click. A loud line puts `#need=<key>` on the page the
  window holds (only the fragment changes, so no reload); the window loads `<server>/?app`. In hidden
  mode the stand-in `funtownNative` holds `menu` (the lines) and `clickLine(label)`.
- `alerts.ts`: the alerts, no Electron import. Which entries alert is `alertsOf` in
  `web/src/urgency.ts`, the one rule of the page's `useAlerts` and the main file (nothing before the
  first town or while the server is lost; a new key or a changed `since` of tiers 1 to 3 alerts).
  `alertWords` is the title, subtitle and body of each kind. `alertPoster`, given Electron's
  `Notification` class, posts each as a silent alert, closes an entry's earlier alert first, opens the
  entry on a click and logs a `failed` alert once per start. In hidden mode no `Notification` is built: the stand-in holds `alerts`
  (key, title, subtitle, body) and `clickAlert(key)`.
- `opens.ts`: the opens log's pure state machine, no Electron and no files. `opensStep` takes timed
  events (an act with its `how`: key, icon, menu, entry, alert, dock; the app became active or
  resigned; the window hid; quit) and the loud thing then (`loudOf`), and gives the line of an open
  when it ends: `{ at, how, loud?, new, until }`. An activation with no act before it is `front`; the
  first one after launch is no open. An act within 1 s after a `front` open began takes it over (macOS
  may make the app active before Electron reports a Dock click or an alert's click); its `loud` and
  `new` stay those of the open's start. `opens-log.ts` `opensLog` feeds it and appends each line to `FUNTOWN_OPENS` (default `~/.funtown/opens.jsonl`, folder
  made); a failed write is logged and ignored, and a hidden run with no `FUNTOWN_OPENS` writes no log.
  In hidden mode the stand-in's acts feed it, and `did-become-active` / `did-resign-active` can be emitted.
- `window.ts`: `openWindow`, the one window: its web preferences, the navigation guard (by
  `navigationOf`), the waiting page and its retry every 2 s, and closing that only hides it.
- `window-rules.ts`: the pure rules, no Electron: `serverUrlOf` says which address the window
  loads and refuses anything but `http://127.0.0.1:<port>`; `navigationOf` says what the window
  does with any other address (a click, `window.open` or a redirect): `stay` for the server's own
  origin, `browser` for another `http:` or `https:` address (opened in the default browser), else
  `refuse`. A new window is never made.
- `waiting.html`, `waiting.css`, `waiting.js`: the waiting page, which the window shows while the
  server doesn't answer. It names the address it waits for and `npm run install-server`, loads
  nothing from outside the app, and the window tries the server again every 2 seconds and opens
  the town when it answers.
- `forge.config.js`: how Forge packs the app (and exports the bundle id and fuse list
  `check-pack.ts` checks): name Funtown, bundle id `local.funtown.app`, only the files in its
  `CARRIED` list (add a file's name there when the window needs it; the icon's images are on it), the page modules the main
  file imports (its `PAGE_MODULES` list, copied beside the packed `app` folder as `web/` sits
  beside `app/`, so one import path works unpacked and packed; `tests/carry.test.ts` fails when
  the main file loads a file on neither list), a free ad-hoc signature
  with the hardened runtime off, and the four Node fuses (`RunAsNode`,
  `EnableNodeOptionsEnvironmentVariable`, `EnableNodeCliInspectArguments`,
  `EnableCookieEncryption`) turned off before signing.
- `check-pack.ts`: the build check. It reads the packed app's fuses, signature and carried page
  modules and exits non-zero naming each one that is wrong or missing, else prints the app's path.

`npm run build-app` (at the root) installs these dependencies, packs to `app/out` and runs the
check. Open the `Funtown.app` it prints (under `app/out/Funtown-darwin-<arch>/`), or drag it to
Applications. The app shows the town only while the background server runs
(`npm run install-server`); otherwise it shows the waiting page. `npm test` runs the app's smoke
test, `tests/e2e/app.spec.ts`, which starts the app hidden against the browser tests' real
server, run with a fake `claude`.

- `launch-agent.ts`: the Launch Agent (label `local.funtown.server`). It builds the plist's text
  and reads it back, picks the environment the background server gets, wraps `launchctl`
  (`FUNTOWN_LAUNCHCTL` names another one, for tests) and words the line that names the fix
  when the plist's Node is gone. Nothing runs when it is imported.
- `install.ts`: behind `npm run install-server` and `npm run uninstall-server`. It refuses in a
  git worktree and without `claude`, writes or removes the plist, and starts or stops the job.
- `background.ts`: what the Launch Agent runs. It reinstalls the hooks from its own checkout
  (`serve.ts`), then starts the server like `server/main.ts`.
- `take-over.ts`: what `npm start` runs after the build. It stops the background server, serves
  from its own checkout and starts the background server again when it exits.

How to install, recover and remove the background server is in the [README](../README.md).
