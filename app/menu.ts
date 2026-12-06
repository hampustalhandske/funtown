import type { Town } from "../server/types.ts";
import { clock, townFog } from "../web/src/glance.ts";
import type { Entry } from "../web/src/urgency.ts";
import { loudEntries } from "./loud.ts";

/**
 * One line of the menu bar icon's right-click menu. `kind` says what the line does: `open` (Open Funtown), `entry` (a
 * loud thing, its urgency `key` set), `work` (Open the work view), `login` (Start at login, a checkbox), `quit`, `text`
 * (a disabled line that only says something) or `separator`. `accelerator` is the key shown beside a line, in Electron's
 * words ("Control+Alt+F" shows as Ctrl+Option+F on a Mac); it is only shown, the line never registers it.
 */
export type MenuLine = { label: string; enabled: boolean; checked: boolean; accelerator?: string } & (
  | { kind: "open" | "work" | "login" | "quit" | "text" | "separator" }
  | { kind: "entry"; key: string }
);

/** What the menu is built from. `login` is whether Start at login is on, or null when the menu doesn't offer it (only the packed app does). */
export type MenuInput = {
  town: Town | null;
  /** When the app lost the server, or null while it has it. */
  lostAt: number | null;
  now: number;
  login: boolean | null;
  /** True when the summon key couldn't be registered: the menu then says so. */
  summonTaken: boolean;
};

/** The most loud lines the menu lists, so it fits the screen. */
const MAX_LOUD = 10;

/** The summon key, in Electron's words: the main file registers it, and Open Funtown shows it (as Ctrl+Option+F on a Mac). */
export const SUMMON_KEY = "Control+Alt+F";

/** What the menu and the app's log say when the summon key couldn't be registered. */
export const SUMMON_TAKEN = "Ctrl+Option+F is taken: the summon key is off";

const line = (kind: Exclude<MenuLine["kind"], "entry">, label: string, over: Partial<Pick<MenuLine, "enabled" | "checked" | "accelerator">> = {}): MenuLine =>
  ({ kind, label, enabled: true, checked: false, ...over });
const separator = (): MenuLine => line("separator", "", { enabled: false });
const text = (label: string): MenuLine => line("text", label, { enabled: false });

/** A loud entry in plain words: "<name> asks in <project>", "<name> is stuck in <project>" or "<project> is burning: #<n> checks failed". */
function wordsOf(entry: Entry): string {
  if (entry.kind === "pr") return `${entry.project} is burning: #${entry.number} checks failed`;
  return entry.tier === 2 ? `${entry.name} is stuck in ${entry.project}` : `${entry.name} asks in ${entry.project}`;
}

/**
 * The menu for `input`, the lines in order: Open Funtown; the loud entries (tiers 1 to 3) head first, at most 10, then
 * "and N more", or one line saying the server is lost (then no entry: the app knows nothing), or "Nothing needs you";
 * the summon key's line when it is taken; Open the work view; Start at login when offered; Quit. Pure: the same input
 * gives the same menu.
 */
export function menuOf(input: MenuInput): MenuLine[] {
  const fog = townFog(input.town, input.lostAt, input.now);
  const loud = loudEntries(input.town, input.lostAt, input.now);
  const middle: MenuLine[] = loud.slice(0, MAX_LOUD).map((entry): MenuLine => ({ kind: "entry", label: wordsOf(entry), enabled: true, checked: false, key: entry.key }));
  if (loud.length > MAX_LOUD) middle.push(text(`and ${loud.length - MAX_LOUD} more`));
  if (fog?.why === "lost") middle.push(text(`Can't see: lost the server at ${clock(fog.at)}`));
  else if (loud.length === 0) middle.push(text("Nothing needs you"));
  if (input.summonTaken) middle.push(text(SUMMON_TAKEN));
  return [
    line("open", "Open Funtown", { accelerator: SUMMON_KEY }),
    separator(),
    ...middle,
    separator(),
    line("work", "Open the work view"),
    ...(input.login === null ? [] : [line("login", "Start at login", { checked: input.login })]),
    separator(),
    line("quit", "Quit Funtown (the server keeps running)", { accelerator: "Command+Q" }),
  ];
}
