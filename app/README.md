# app

The part of Funtown that runs on the Mac outside the page. Today it holds the background server;
the Mac app's window joins it. The server modules are plain Node modules run by the root's Node.
`package.json` here belongs to the Mac app alone: Electron and its build tools are dev
dependencies installed with `npm ci --prefix app` (`npm test` does it); the root has none.

- `main.ts`: the app's main file, run by Electron as it is. It opens one window on the town at
  `FUNTOWN_URL` (default `http://127.0.0.1:4777`) with Node off in the page, context isolation
  and the sandbox on. `FUNTOWN_APP_HIDDEN=1` (tests) never shows the window or a Dock icon.
- `window-rules.ts`: the pure rules, no Electron: `serverUrlOf` says which address the window
  loads and refuses anything but `http://127.0.0.1:<port>`.
- `forge.config.js`: how Forge packs the app: name Funtown, bundle id `local.funtown.app`, only the
  files in its `CARRIED` list (add a file's name there when the window needs it), a free ad-hoc
  signature with the hardened runtime off, and the four Node fuses (`RunAsNode`,
  `EnableNodeOptionsEnvironmentVariable`, `EnableNodeCliInspectArguments`,
  `EnableCookieEncryption`) turned off before signing.
- `check-pack.ts`: the build check. It reads the packed app's fuses and signature and exits
  non-zero naming each one that is wrong, else prints the app's path.

`npm run build-app` (at the root) installs these dependencies, packs to `app/out` and runs the
check. Open the `Funtown.app` it prints, or drag it to Applications.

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
