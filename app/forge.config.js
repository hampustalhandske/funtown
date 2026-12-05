// How Forge packs the Mac app: `electron-forge package`, no maker, no .dmg (`npm run build-app`).
// Not carried into the packed app itself.
import { join } from "node:path";
import { flipFuses, FuseV1Options, FuseVersion } from "@electron/fuses";

// The only files of `app/` the packed app carries: add a file's name here when the window needs
// it. Everything else (the server modules, tests, node_modules, this config) stays out.
const CARRIED = [
  "main.ts",
  "window-rules.ts",
  "waiting.html",
  "waiting.css",
  "waiting.js",
  "package.json",
];

/** Forge's `ignore` hook: true for a path (relative to `app/`, with a leading slash) to leave out. */
const leftOut = (path) => path !== "" && !CARRIED.includes(path.slice(1));

export default {
  packagerConfig: {
    name: "Funtown",
    appBundleId: "local.funtown.app",
    ignore: leftOut,
    // A free ad-hoc signature: identity "-" needs no certificate. The hardened runtime is off for
    // every file, because an ad-hoc app with it on cannot load its own signed framework.
    osxSign: {
      identity: "-",
      identityValidation: false,
      continueOnError: false,
      optionsForFile: () => ({ hardenedRuntime: false }),
    },
  },
  hooks: {
    // Turn the Node switches off on the extracted Electron. This runs before Forge signs the app,
    // so the signature covers the change.
    packageAfterExtract: async (_config, buildPath) => {
      await flipFuses(join(buildPath, "Electron.app"), {
        version: FuseVersion.V1,
        [FuseV1Options.RunAsNode]: false,
        [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
        [FuseV1Options.EnableNodeCliInspectArguments]: false,
        [FuseV1Options.EnableCookieEncryption]: false,
      });
    },
  },
};
