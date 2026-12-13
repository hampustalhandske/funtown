import { execFileAsync } from "./agents.ts";
import type { Lead } from "./types.ts";

/**
 * The terminal apps Funtown knows, by the `TERM_PROGRAM` their sessions' hooks report: `name` is
 * what the page calls the app, `open` what `open -a` takes, `tabs` whether Jump can find a session's
 * tab in it (only Apple Terminal). The State's `terminal` and `POST /jump` both read this table.
 */
export const TERMINAL_APPS: Record<string, { name: string; open: string; tabs: boolean }> = {
  Apple_Terminal: { name: "Terminal", open: "Terminal", tabs: true },
  "iTerm.app": { name: "iTerm", open: "iTerm", tabs: false },
  vscode: { name: "VS Code", open: "Visual Studio Code", tabs: false },
  WarpTerminal: { name: "Warp", open: "Warp", tabs: false },
  ghostty: { name: "Ghostty", open: "Ghostty", tabs: false },
};

/** What a tty must look like before it reaches a command or the tab script. */
export const isTty = (tty: string | null | undefined): tty is string => typeof tty === "string" && /^ttys\d+$/.test(tty);

/** The known app for a hook's `TERM_PROGRAM`, or undefined. An own-property check, so "constructor" is not an app. */
export const terminalApp = (termProgram: string | null) =>
  termProgram !== null && Object.hasOwn(TERMINAL_APPS, termProgram) ? TERMINAL_APPS[termProgram] : undefined;

/**
 * A terminal lead's `terminal` for the State: the app's display name and whether Jump can go to its
 * tab (Apple Terminal with a hook tty of the form `ttysN`); null for an app Funtown doesn't know.
 */
export function terminalOf(lead: Pick<Lead, "termProgram" | "tty">): NonNullable<Lead["terminal"]> | null {
  const app = terminalApp(lead.termProgram);
  return app ? { app: app.name, tab: app.tabs && isTty(lead.tty) } : null;
}

/**
 * The tty of process `pid` as `ps` names it ("ttys003"), or null when `ps` gives it none ("??" or nothing).
 * Runs `ps` without a shell, `pid` only as an integer argument, and rejects when `ps` fails or takes over 1 s.
 */
export async function ttyOfPid(pid: number): Promise<string | null> {
  if (!Number.isInteger(pid) || pid <= 0) throw new Error(`not a process id: ${pid}`);
  const { stdout } = await execFileAsync("ps", ["-o", "tty=", "-p", String(pid)], { timeout: 1_000 });
  const tty = stdout.trim();
  return tty === "" || tty === "??" ? null : tty;
}
