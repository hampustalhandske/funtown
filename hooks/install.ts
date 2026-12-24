import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { REFRESH_S } from "../server/agents.ts";
import { isObject } from "../server/json.ts";
import { shellQuote } from "../server/shell-quote.ts";

const EVENTS = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PermissionRequest",
  "Notification",
  "Stop",
  "StopFailure",
  "SubagentStart",
  "SubagentStop",
];
const MARKER = "funtown-hook.ts";
const HOLD = "funtown-hold.ts";
const LETTER = "funtown-letter";
const ASK = "funtown-ask";
const MARKERS = [MARKER, HOLD, LETTER, ASK];
const STATUS_LINE = "funtown-status-line.ts";
/** Ends the command of a status line this installer wrapped. */
const STATUS_LINE_MARK = "# funtown-status-line";

type Command = { type?: string; command?: string; timeout?: number; async?: boolean };
type Group = { matcher?: string; hooks?: Command[] };
type Settings = { hooks?: Record<string, Group[]>; statusLine?: unknown };

/** What install did to a settings file. `statusLine` is the user's own one as it was, or null when there was none; absent when the file was never wrapped. */
type InstallRecord = { createdHooksKey: boolean; createdEvents: string[]; statusLine?: unknown };

const isWrapped = (statusLine: unknown) =>
  isObject(statusLine) && typeof statusLine.command === "string" && statusLine.command.trimEnd().endsWith(STATUS_LINE_MARK);

/**
 * The status line that runs Funtown's script on the user's own `command`, with the other fields of `own` kept. A
 * `/bin/sh` line, so a moved checkout or a missing `node` falls through to the user's command alone, and every
 * inserted word is one quoted word. The user's command is a shell string, so it runs through `/bin/sh -c`.
 * It runs on a timer of `REFRESH_S` seconds, or the user's own `refreshInterval` when that is a shorter positive number,
 * so a session that only waits on its agents still posts its new numbers.
 */
function wrapStatusLine(own: unknown): Record<string, unknown> {
  const fields = isObject(own) ? own : {};
  const script = shellQuote(join(import.meta.dirname, STATUS_LINE));
  const user = typeof fields.command === "string" && fields.command.trim() !== "" ? `/bin/sh -c ${shellQuote(fields.command)}` : undefined;
  const runScript = `[ -f ${script} ] && command -v node >/dev/null 2>&1 && exec node ${script}`;
  const command = user ? `${runScript} ${user}; exec ${user} ${STATUS_LINE_MARK}` : `${runScript}; exit 0 ${STATUS_LINE_MARK}`;
  const theirs = fields.refreshInterval;
  const refreshInterval = typeof theirs === "number" && theirs > 0 ? Math.min(theirs, REFRESH_S) : REFRESH_S;
  return { ...fields, type: "command", command, refreshInterval };
}

/**
 * Removes Funtown's hook commands and the groups that held only those. An event, or the
 * `hooks` key, that ends up empty is deleted only when `created` says install made it.
 */
function strip(settings: Settings, created?: InstallRecord): void {
  const hooks = settings.hooks;
  if (!hooks) return;
  for (const [event, groups] of Object.entries(hooks)) {
    const kept: Group[] = [];
    let touched = false;
    for (const group of groups) {
      const rest = group.hooks?.filter((h) => !MARKERS.some((m) => h.command?.includes(m)));
      if (rest && rest.length !== group.hooks?.length) touched = true;
      if (!group.hooks || !rest || rest.length > 0 || group.hooks.length === 0) {
        kept.push(rest ? { ...group, hooks: rest } : group);
      }
    }
    if (!touched) continue;
    if (kept.length > 0 || !created?.createdEvents.includes(event)) hooks[event] = kept;
    else delete hooks[event];
  }
  if (created?.createdHooksKey && Object.keys(hooks).length === 0) delete settings.hooks;
}

/** Says on stderr that the status line is Funtown's wrapper and is left as it is: without the install record the user's own command can't be known. */
const warnUnrecorded = () =>
  console.error("The status line in these settings is Funtown's wrapper and there is no record of your own, so it is left as it is, maybe not refreshed every 30 s: set it by hand.");

const [action, flag, custom, ...extra] = process.argv.slice(2);
const usage = "usage: install.ts install|uninstall [--settings <path>]";
if (action !== "install" && action !== "uninstall") throw new Error(usage);
if (flag !== undefined && (flag !== "--settings" || !custom || extra.length > 0)) {
  throw new Error(usage);
}
// Claude Code reads its settings from CLAUDE_CONFIG_DIR when set, else ~/.claude.
const path = custom ?? join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "settings.json");

const statePath = process.env.FUNTOWN_STATE ?? join(homedir(), ".funtown", "installed.json");
const state: Partial<Record<string, InstallRecord>> = existsSync(statePath)
  ? JSON.parse(readFileSync(statePath, "utf8"))
  : {};
const key = resolve(path);
const previous = state[key];

const settings: Settings = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
strip(settings, previous);
if (action === "install") {
  const command = `node ${shellQuote(join(import.meta.dirname, MARKER))}`;
  const createdHooksKey = settings.hooks === undefined || previous?.createdHooksKey === true;
  settings.hooks ??= {};
  const createdEvents: string[] = [];
  for (const event of EVENTS) {
    if (!(event in settings.hooks) || previous?.createdEvents.includes(event)) {
      createdEvents.push(event);
    }
    (settings.hooks[event] ??= []).push({ hooks: [{ type: "command", command, timeout: 2, async: true }] });
  }
  // The one hold hook: it waits (up to 24 h) while the session's own dialog shows, so any ask becomes a card beside it.
  const hold = { type: "command", command: `node ${shellQuote(join(import.meta.dirname, HOLD))}`, timeout: 86400 };
  settings.hooks.PermissionRequest.push({ hooks: [hold] });
  // At SessionStart, prints the user's own copy of `file` in ~/.funtown when there is one (empty = off), else the repo's.
  const sessionStart = settings.hooks.SessionStart;
  const printed = (file: string, marker: string) => {
    const command = `f="$HOME/.funtown/${file}"; if [ -e "$f" ]; then cat "$f"; else cat ${shellQuote(join(import.meta.dirname, file))}; fi # ${marker}`;
    sessionStart.push({ matcher: "startup|resume|clear|compact", hooks: [{ type: "command", command, timeout: 5 }] });
  };
  printed("letter.md", LETTER);
  printed("ask.md", ASK);
  state[key] = { createdHooksKey, createdEvents };
  // Wrapped already: the recorded original stands and only the wrapper is written again (the checkout may have moved).
  // A command the user edited since, or none, becomes the original.
  const wrapped = isWrapped(settings.statusLine);
  if (!wrapped || previous?.statusLine !== undefined) {
    const own = wrapped ? previous?.statusLine : (settings.statusLine ?? null);
    settings.statusLine = wrapStatusLine(own);
    state[key].statusLine = own;
  } else warnUnrecorded();
} else {
  // Only a status line this installer wrapped is put back; one the user edited since stays as it is.
  if (isWrapped(settings.statusLine) && previous?.statusLine !== undefined) {
    if (previous.statusLine === null) delete settings.statusLine;
    else settings.statusLine = previous.statusLine;
  } else if (isWrapped(settings.statusLine)) warnUnrecorded();
  delete state[key];
}
if (action === "install" || existsSync(path)) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`);
}
mkdirSync(dirname(statePath), { recursive: true });
writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
