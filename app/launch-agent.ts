import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/** The Launch Agent's label, and the name of its plist. */
export const LABEL = "local.funtown.server";

/** How long `bootout` waits for the job to be gone: the plist's `ExitTimeOut` and some. */
const GONE_WITHIN_MS = 40_000;

/** The plist's path under the home folder `home`. */
export const plistPath = (home = homedir()) => join(home, "Library", "LaunchAgents", `${LABEL}.plist`);

const ESCAPES: [string, string][] = [["&", "&amp;"], ["<", "&lt;"], [">", "&gt;"], ['"', "&quot;"], ["'", "&apos;"]];
const escapeXml = (text: string) => ESCAPES.reduce((t, [from, to]) => t.replaceAll(from, to), text);
// `&amp;` last, so `&amp;lt;` reads back as `&lt;`, not `<`.
const unescapeXml = (text: string) => [...ESCAPES].reverse().reduce((t, [from, to]) => t.replaceAll(to, from), text);

/** The variables the background server gets from the installing shell's `env`, in this order; nothing else. */
const CARRIED = ["FUNTOWN_CLAUDE", "FUNTOWN_GH", "PATH", "LANG", "LC_ALL", "LC_CTYPE", "CLAUDE_CONFIG_DIR", "FUNTOWN_STATUSLINE"];

/** The listed variables of `env` that are set, with every `node_modules` entry dropped from `PATH` (npm adds the checkout's own). */
export function launchEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of CARRIED) {
    const value = env[name];
    if (value === undefined) continue;
    out[name] = name === "PATH" ? value.split(":").filter((dir) => !dir.split("/").includes("node_modules")).join(":") : value;
  }
  return out;
}

const plistKey = (name: string, value: string) => `  <key>${name}</key>\n  ${value}`;
const plistString = (text: string) => `<string>${escapeXml(text)}</string>`;

/** The plist text that runs `node` on the background entry of `checkout` with `env`, logging to `log`. */
export function plistText({ node, checkout, env, log }: { node: string; checkout: string; env: Record<string, string>; log: string }): string {
  const vars = Object.entries(env).map(([name, value]) => `    <key>${escapeXml(name)}</key>\n    ${plistString(value)}`);
  const entry = join(checkout, "app", "background.ts");
  const lines = [
    plistKey("Label", plistString(LABEL)),
    plistKey("ProgramArguments", `<array>\n    ${plistString(node)}\n    ${plistString(entry)}\n  </array>`),
    plistKey("WorkingDirectory", plistString(checkout)),
    plistKey("EnvironmentVariables", `<dict>\n${vars.join("\n")}\n  </dict>`),
    plistKey("KeepAlive", "<dict>\n    <key>SuccessfulExit</key>\n    <false/>\n  </dict>"),
    plistKey("RunAtLoad", "<true/>"),
    plistKey("StandardOutPath", plistString(log)),
    plistKey("StandardErrorPath", plistString(log)),
    plistKey("ExitTimeOut", "<integer>30</integer>"),
    plistKey("AbandonProcessGroup", "<true/>"),
    plistKey("ProcessType", plistString("Interactive")),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n${lines.join("\n")}\n</dict>\n</plist>\n`;
}

/** The Node and checkout a plist written by `plistText` names; nothing for any other text. */
export function readPlist(text: string): { node: string; checkout: string } | undefined {
  const stringOf = (name: string) => new RegExp(`<key>${name}</key>\\s*<string>([^<]*)</string>`).exec(text)?.[1];
  const program = /<key>ProgramArguments<\/key>\s*<array>\s*<string>([^<]*)<\/string>/.exec(text)?.[1];
  const checkout = stringOf("WorkingDirectory");
  if (stringOf("Label") !== LABEL || program === undefined || checkout === undefined) return undefined;
  return { node: unescapeXml(program), checkout: unescapeXml(checkout) };
}

/** The error-log line that tells the user how to fix a background server whose `node` is gone. */
export const missingNodeLine = (node: string, checkout: string) =>
  `the background server can't start: its Node (${node}) is gone; run npm run install-server in ${checkout}`;

/** `launchctl`'s path: `FUNTOWN_LAUNCHCTL` when set (tests), else the system's. */
function launchctlPath(): string {
  const set = process.env.FUNTOWN_LAUNCHCTL;
  // Under Vitest a missing fake would reach the real launchctl and load a real Launch Agent.
  if (!set && process.env.VITEST) throw new Error("FUNTOWN_LAUNCHCTL must name a fake launchctl in tests");
  return set || "/bin/launchctl";
}

const domain = () => `gui/${process.getuid!()}`;
const target = () => `${domain()}/${LABEL}`;

/** Runs `launchctl <args>`; gives its exit code and what it printed. */
function launchctl(...args: string[]) {
  const r = spawnSync(launchctlPath(), args, { encoding: "utf8" });
  if (r.error) throw r.error;
  return { status: r.status, message: `${r.stderr}${r.stdout}`.trim() };
}

/** True when launchd has the job loaded. */
export const isLoaded = () => launchctl("print", target()).status === 0;

/**
 * Boots the job out (a normal stop: SIGTERM) and waits until `launchctl print` no longer finds
 * it, because `bootout` returns before the job has exited. Does nothing when it isn't loaded.
 */
export async function bootout(): Promise<void> {
  if (!isLoaded()) return;
  const r = launchctl("bootout", target());
  if (r.status !== 0 && isLoaded()) throw new Error(`launchctl bootout failed: ${r.message}`);
  const deadline = Date.now() + GONE_WITHIN_MS;
  while (isLoaded()) {
    if (Date.now() > deadline) throw new Error(`the background server was still running ${GONE_WITHIN_MS / 1000} s after it was told to stop`);
    await sleep(100);
  }
}

/** Blocks until `launchctl print` no longer finds the job; false when it is still there after `GONE_WITHIN_MS`. For an `exit` handler, which can't await. */
export function waitGoneSync(): boolean {
  const deadline = Date.now() + GONE_WITHIN_MS;
  while (isLoaded()) {
    if (Date.now() > deadline) return false;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
  return true;
}

/** Loads the job from the plist at `plist` into the user's domain; throws with `launchctl`'s message when it fails. */
export function bootstrap(plist: string): void {
  const r = launchctl("bootstrap", domain(), plist);
  if (r.status !== 0) throw new Error(`launchctl bootstrap failed: ${r.message}`);
}
