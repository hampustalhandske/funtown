// How Forge packs the Mac app: `electron-forge package`, no maker, no .dmg (`npm run build-app`).
// Not carried into the packed app itself.
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { flipFuses, FuseV1Options, FuseVersion } from "@electron/fuses";

/** The checkout's root, the folder above `app/`. */
const CHECKOUT = join(import.meta.dirname, "..");

// The only files of `app/` the packed app carries: add a file's name here when the window needs
// it. Everything else (the server modules, tests, node_modules, this config) stays out.
export const CARRIED = [
  "main.ts",
  "window-rules.ts",
  "waiting.html",
  "waiting.css",
  "waiting.js",
  "package.json",
  "loud.ts",
  "alerts.ts",
  "stream.ts",
  "menu.ts",
  "opens.ts",
  "opens-log.ts",
  "stand-in.ts",
  "window.ts",
  // the menu bar icon's images, made by `draw-icons.ts` (itself left out): each state at 1x and @2x
  ...["calm", "ask", "stuck", "burning", "fog"].flatMap((state) => [`castle-${state}Template.png`, `castle-${state}Template@2x.png`]),
];

// The page modules the main file imports, by path from the checkout's root (the folder above
// `app/`). The hook below copies each into the packed app at the same path relative to the main
// file, so one import path works unpacked and packed. Add a module here when the main file, or a
// module it loads, imports it; `tests/carry.test.ts` fails until it is listed.
export const PAGE_MODULES = ["web/src/urgency.ts", "web/src/glance.ts", "web/src/brief.ts", "server/brief-parts.ts"];

/** The bundle id of the packed app; `check-pack.ts` checks the signature carries it. */
export const BUNDLE_ID = "local.funtown.app";

/** The Node fuses turned off on the packed app; `check-pack.ts` checks each one is off. */
export const FUSES_OFF = [
  FuseV1Options.RunAsNode,
  FuseV1Options.EnableNodeOptionsEnvironmentVariable,
  FuseV1Options.EnableNodeCliInspectArguments,
  FuseV1Options.EnableCookieEncryption,
];

/** Forge's `ignore` hook: true for a path (relative to `app/`, with a leading slash) to leave out. */
const leftOut = (path) => path !== "" && !CARRIED.includes(path.slice(1));

export default {
  packagerConfig: {
    name: "Funtown",
    appBundleId: BUNDLE_ID,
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
        ...Object.fromEntries(FUSES_OFF.map((fuse) => [fuse, false])),
      });
    },
    // Carry the page modules into the packed app's resources, beside its `app` folder (`buildPath`)
    // as `web/` is beside `app/` in the checkout, with a `package.json` there so Node reads them as
    // ES modules. Also before signing, so the signature covers them.
    packageAfterCopy: async (_config, buildPath) => {
      const resources = dirname(buildPath);
      for (const file of PAGE_MODULES) {
        await mkdir(dirname(join(resources, file)), { recursive: true });
        await copyFile(join(CHECKOUT, file), join(resources, file));
      }
      await writeFile(join(resources, "package.json"), `${JSON.stringify({ type: "module" })}\n`);
    },
  },
};
