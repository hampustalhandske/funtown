// The build check: reads a packed Funtown.app and exits non-zero naming each thing that is wrong.
// Run by `npm run build-app` after the pack: `node app/check-pack.ts [path to Funtown.app]`
// (default: the app Forge packed under `app/out`). Prints the app's path when all is well.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FuseState, FuseV1Options, getCurrentFuseWire } from "@electron/fuses";
import { BUNDLE_ID, FUSES_OFF, PAGE_MODULES } from "./forge.config.js";

/** Runs a command and gives its output (stdout then stderr: `codesign -dv` writes to stderr) and exit code. */
function run(command: string, args: string[]): { output: string; code: number } {
  const done = spawnSync(command, args, { encoding: "utf8" });
  if (done.error) throw new Error(`can't run \`${command} ${args.join(" ")}\`: ${done.error.message}`);
  return { output: `${done.stdout}${done.stderr}`, code: done.status ?? 1 };
}

/** The packed app Forge made under `app/out`: where `Funtown.app` sits in its one platform folder. */
function packedApp(): string {
  const out = join(dirname(fileURLToPath(import.meta.url)), "out");
  const folder = readdirSync(out).find((name) => name.startsWith("Funtown-darwin-"));
  if (!folder) throw new Error(`no packed app under ${out}: run \`npm run build-app\``);
  return join(out, folder, "Funtown.app");
}

const appPath = process.argv[2] ?? packedApp();
const problems: string[] = [];

const electron = join(appPath, "Contents/MacOS/Funtown");
const fuses = await getCurrentFuseWire(electron);
for (const fuse of FUSES_OFF) {
  if (fuses[fuse as keyof typeof fuses] !== FuseState.DISABLE) {
    problems.push(`fuse ${FuseV1Options[fuse]} is on`);
  }
}

// The page modules sit beside the packed `app` folder, as they sit beside `app/` in the checkout.
for (const file of PAGE_MODULES) {
  if (!existsSync(join(appPath, "Contents/Resources", file))) problems.push(`page module ${file} is not carried`);
}

const verify = run("codesign", ["--verify", "--deep", "--strict", appPath]);
if (verify.code !== 0) problems.push(`codesign --verify fails: ${verify.output.trim()}`);

const details = run("codesign", ["-dv", appPath]).output;
const flags = /flags=0x[0-9a-f]+\(([^)]*)\)/.exec(details)?.[1].split(",") ?? [];
if (!flags.includes("adhoc")) problems.push("signature is not ad-hoc");
if (flags.includes("runtime")) problems.push("hardened runtime is on");
if (!details.includes(`Identifier=${BUNDLE_ID}\n`)) problems.push(`identifier is not ${BUNDLE_ID}`);
if (!/Sealed Resources version=\d/.test(details)) problems.push("resources are not sealed");

if (problems.length > 0) {
  for (const problem of problems) console.error(`build check: ${problem}`);
  process.exit(1);
}
console.log(appPath);
