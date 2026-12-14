import { appendFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import { basename, dirname } from "node:path";
import type { LogError } from "./errors.ts";
import { rate } from "./severity.ts";
import type { HookEvent, TownState } from "./town.ts";
import { askKey, askOf, createToolCalls, endsAsk } from "./tool-calls.ts";
import { askKindOf, RESTORABLE, type Card, type Closed, type Lead, type Restorable } from "./types.ts";

/** Every `by` a line of the answers log can have. */
export const BYS = ["funtown", "terminal", "elsewhere", "unshown", "dropped"] as const;
type By = (typeof BYS)[number];
/** One line of the answers log. */
export type Line = {
  at: number; asked: number; lead: string; project: string; kind: Card["kind"]; session: Lead["kind"];
  by: By; reason?: string; severity: Card["severity"]["level"]; source: Card["severity"]["source"]; queen: boolean;
};
type Hold = {
  card: Card;
  /** The card's ask (see `askKey`). */
  key: string;
  toolUseId: string | undefined;
  /** When the town first heard of the card's ask, which its character's `since` stays at. */
  since: number;
  /** The request waiting for the reply: the newest one of the same ask. */
  res: ServerResponse;
  /** The kind of the card's session when it was last listed; undefined while it never was, so no card shows. */
  session: Lead["kind"] | undefined;
  timer?: NodeJS.Timeout;
  /** When input last reached the lead's terminal socket while the card was open. */
  typedAt?: number;
};

const DENIED = "The user denied this in Funtown.";
/** How long after input on Funtown's own terminal for its lead a card's close still counts as answered there. */
const TERMINAL_MS = 10_000;
/** The hook's own cap: a hook that ends this long after its card was asked ran out of time. */
const TIME_LIMIT_MS = 86_400_000;

/** The log line of a card whose hook ended unanswered, waiting on its session's prompt; `key`, `id` and `toolUseId` are the card's, for a re-post. */
type Wait = { line: Line; key: string; id: string; toolUseId: string | undefined; timer: NodeJS.Timeout };

/** The card kind a held hook payload asks for; null for any event but a PermissionRequest (an old install's PreToolUse hold). */
const kindOf = (event: HookEvent): Card["kind"] | null => (event.hook_event_name === "PermissionRequest" ? askKindOf(event.tool_name) : null);
const isRestorable = (mode: string | undefined): mode is Restorable => RESTORABLE.some((m) => m === mode);

/** The hook output for `body` (a POST /answer) on `card`, or null when the body doesn't fit the card's kind. */
function hookOutput(card: Card, body: Record<string, unknown>): object | null {
  const { decision, answers, feedback } = body;
  if (decision !== "allow" && decision !== "deny") return null;
  const allow = decision === "allow";
  const verdict = (decision: object) => ({ hookSpecificOutput: { hookEventName: "PermissionRequest", decision } });
  if (card.kind === "permission") return verdict(allow ? { behavior: "allow" } : { behavior: "deny", message: DENIED });
  if (card.kind === "question") {
    if (!allow) return null;
    const questions = Array.isArray(card.input.questions) ? (card.input.questions as { question?: unknown }[]) : [];
    const picked: Record<string, string> = {};
    for (const q of questions) {
      const text = q?.question;
      if (typeof text !== "string") return null;
      const given = (answers as Record<string, unknown> | undefined)?.[text];
      if (typeof given !== "string" || !given) return null;
      picked[text] = given;
    }
    return verdict({ behavior: "allow", updatedInput: { ...card.input, answers: picked } });
  }
  if (allow) {
    const restore = card.restores ? { updatedPermissions: [{ type: "setMode", mode: card.restores, destination: "session" }] } : {};
    return verdict({ behavior: "allow", updatedInput: card.input, ...restore });
  }
  if (feedback !== undefined && typeof feedback !== "string") return null;
  return verdict({ behavior: "deny", message: feedback?.trim() || "Keep planning." });
}

/** The string answers in `event`'s `tool_input.answers` whose key is one of `card`'s question texts; undefined when none are. */
function answersOf(card: Card, event: HookEvent): Record<string, string> | undefined {
  const given = event.tool_input?.answers;
  const questions = Array.isArray(card.input.questions) ? (card.input.questions as { question?: unknown }[]) : [];
  if (typeof given !== "object" || given === null || Array.isArray(given)) return undefined;
  const kept: Record<string, string> = {};
  for (const { question } of questions) {
    const value = typeof question === "string" ? (given as Record<string, unknown>)[question] : undefined;
    if (typeof value === "string") kept[question as string] = value;
  }
  return Object.keys(kept).length ? kept : undefined;
}

/**
 * Held hook requests (`POST /hold`): each PermissionRequest is a card once its session is listed,
 * replied 200 with the hook output when answered in Funtown and 204 when released; any other
 * event's hold gets 204 at once. The rules (pairing, moved-on events, take-over, restart, the
 * Esc-then-prompt window) are server/README.md's Holds and CLAUDE.md's Contracts. Every ask of a
 * listed session appends one line to `answerLog`, when given; `asked` says whether the Queen's
 * word was asked for a card, `terminalOnly` whether a session is a listed terminal-only one, whose asks are let go with
 * 204 and never carded, `promptMs` (60 s) is the Esc-then-prompt window, `closedMs` (60 s)
 * how long `closed()` keeps a shown card that closed, and `changed` runs whenever the open or
 * closed cards change.
 */
export function createHolds(
  town: TownState,
  opts: { unlistedMs: number; promptMs?: number; closedMs?: number; answerLog?: string; asked: (card: Card) => boolean; terminalOnly: (session: string) => boolean; logError: LogError; changed: () => void },
) {
  const { unlistedMs, promptMs = 60_000, closedMs = 60_000, answerLog, asked, terminalOnly, logError, changed } = opts;
  const holds = new Map<string, Hold>();
  // lines of cards whose hook ended unanswered, waiting for the session's prompt
  const waiting = new Set<Wait>();
  // each listed session's last permission_mode other than "plan", and the `at` of its newest event with any mode
  const modes = new Map<string, { mode?: string; at: number }>();

  // the shown cards that closed in the last `closedMs`, in the order the server closed them; never written anywhere
  const recent: { entry: Closed; timer: NodeJS.Timeout }[] = [];
  const forget = (id: string): boolean => {
    const i = recent.findIndex((r) => r.entry.card === id);
    if (i < 0) return false;
    clearTimeout(recent[i].timer);
    recent.splice(i, 1);
    return true;
  };

  /**
   * Notes that `card` closed `by`, at `at` (the closing event's own time: the next ask's hook can start before the server
   * handles the event, and must still be newer than the entry), with `answers` of a question's own PostToolUse; the
   * caller runs `changed` after.
   */
  const remember = (card: Card, by: Closed["by"], { at = Date.now(), answers }: { at?: number; answers?: Record<string, string> } = {}) => {
    const entry: Closed = { card: card.id, by, ...(answers ? { answers } : {}), at };
    const timer = setTimeout(() => {
      forget(card.id);
      changed();
    }, closedMs);
    recent.push({ entry, timer });
  };
  const write = (line: Line) => {
    if (!answerLog) return;
    try {
      mkdirSync(dirname(answerLog), { recursive: true });
      appendFileSync(answerLog, `${JSON.stringify(line)}\n`);
    } catch (err) {
      logError("answer log", err);
    }
  };
  const calls = createToolCalls(town, { unlistedMs, terminalOnly, write });
  /** The line for `card` closing now by `by`; `session` is its session's kind now, else `last`, when it was last listed. */
  const lineOf = (card: Card, by: By, last: Lead["kind"]): Line => ({
    at: Date.now(), asked: card.at, lead: card.lead, project: basename(card.cwd), kind: card.kind, session: town.lead(card.lead)?.kind ?? last, by,
    severity: card.severity.level, source: card.severity.source, queen: asked(card),
  });

  /** Ends `hold`'s request: 200 with `output` or 204 without, with no log line and no frame; resolves once the reply is sent. */
  const end = (hold: Hold, output?: object): Promise<void> => {
    holds.delete(hold.card.id);
    clearTimeout(hold.timer);
    if (hold.toolUseId) calls.forget(hold.toolUseId);
    return new Promise((resolve) => {
      hold.res.once("close", resolve);
      if (hold.res.destroyed) return resolve();
      if (output) hold.res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(output), resolve);
      else hold.res.writeHead(204).end(resolve);
    });
  };
  /** Ends `hold`'s request as `end` does and sends the frame without its card. */
  const release = (hold: Hold, output?: object): Promise<void> => {
    const sent = end(hold, output);
    changed();
    return sent;
  };
  /** Leaves `hold`'s ask to its session's terminal, where it stays open, with no frame: 204, its one log line and, when its card was `shown`, its entry in `closed()`. */
  const letGo = (hold: Hold, shown: boolean) => {
    write({ ...lineOf(hold.card, "unshown", "terminal"), reason: "terminal-only" });
    if (shown) remember(hold.card, "terminal-only");
    calls.ended(hold.card.lead, hold.key, hold.card.at, true);
    town.showAsk(hold.card.lead, hold.key);
    void end(hold);
  };
  /** Closes `hold` as `release` does and, when its card was shown, logs it `by` and notes it in `closed()` (with the closing event's `at` and a question's own `answers`) before the frame that drops it. */
  const close = (hold: Hold, by: Exclude<By, "unshown">, { output, ...event }: { output?: object; at?: number; answers?: Record<string, string> } = {}): Promise<void> => {
    if (hold.session) {
      write(lineOf(hold.card, by, hold.session));
      remember(hold.card, by, event);
      if (!hold.toolUseId) calls.ended(hold.card.lead, hold.key, hold.card.at, false);
    }
    town.answered(hold.card.lead, hold.key);
    return release(hold, output);
  };

  const drop = (wait: Wait) => {
    waiting.delete(wait);
    clearTimeout(wait.timer);
  };
  /** Writes a waiting line: `terminal` for a prompt, else `dropped`, with `time limit` when the hook ended that late. */
  const settle = (wait: Wait, prompted: boolean) => {
    drop(wait);
    const { line } = wait;
    const reason = prompted ? "esc then prompt" : line.at - line.asked >= TIME_LIMIT_MS ? "time limit" : undefined;
    write({ ...line, by: prompted ? "terminal" : "dropped", ...(reason ? { reason } : {}) });
  };

  /** When `res`, `hold`'s current request, closes before the card does: the card goes at once, its line waits `promptMs` for the session's prompt. */
  const watch = (hold: Hold, res: ServerResponse) =>
    res.on("close", () => {
      if (hold.res !== res || holds.get(hold.card.id) !== hold) return;
      // `dropped` at once, whatever the log later says about the next prompt.
      if (hold.session) remember(hold.card, "dropped");
      void release(hold);
      if (!hold.session) return;
      if (!hold.toolUseId) calls.ended(hold.card.lead, hold.key, hold.card.at, false);
      const wait: Wait = { line: lineOf(hold.card, "dropped", hold.session), key: hold.key, id: hold.card.id, toolUseId: hold.toolUseId, timer: setTimeout(() => settle(wait, false), promptMs) };
      waiting.add(wait);
    });

  return {
    /** Holds `event` (a parsed `/hold` body) until its card closes, or replies 204 at once when it isn't held. */
    hold(event: HookEvent | null, res: ServerResponse): void {
      const kind = event ? kindOf(event) : null;
      const sid = event?.session_id;
      const lead = typeof sid === "string" ? town.lead(sid) : undefined;
      if (!event || !kind || typeof sid !== "string") {
        res.writeHead(204).end();
        return;
      }
      const ask = askOf(event, sid);
      const key = askKey(ask);
      const at = typeof event.funtown?.at === "number" ? event.funtown.at : Date.now();
      // A re-post of an ask already left to its terminal, whose 204 was lost, also once the mark is off.
      if (calls.wasLetGo(key, at)) {
        res.writeHead(204).end();
        return;
      }
      // A re-post of an ask whose hook lost its connection is that ask, not a drop: it takes the card's id and cancels its waiting line.
      let id: string = randomUUID();
      let shown = false;
      let own = event.tool_use_id;
      for (const wait of waiting) {
        if (wait.key !== key || wait.line.asked !== at) continue;
        drop(wait);
        id = wait.id;
        own ??= wait.toolUseId;
        shown = forget(id);
      }
      const same = [...holds.values()].find((h) => h.key === key);
      if (same) {
        // The older request ends first, so its closing socket finds the card no longer its own.
        const older = same.res;
        same.res = res;
        older.writeHead(204).end();
        watch(same, res);
        return;
      }
      const made = { id, lead: sid, agent: ask.agent, kind, tool: ask.tool, input: ask.input, cwd: typeof event.cwd === "string" ? event.cwd : "", at };
      const suggestions = Array.isArray(event.permission_suggestions) ? { suggestions: event.permission_suggestions } : {};
      const mode = modes.get(sid)?.mode;
      const restores = kind === "plan" && isRestorable(mode) ? { restores: mode } : {};
      const card: Card = { ...made, ...suggestions, ...restores, ...rate(made) };
      const toolUseId = calls.pair(key, own);
      const hold: Hold = { card, key, toolUseId, since: town.asked(event, sid, at, toolUseId), res, session: lead?.kind };
      if (terminalOnly(sid)) {
        letGo(hold, shown);
        changed();
        return;
      }
      if (!lead) hold.timer = setTimeout(() => void release(hold), unlistedMs);
      holds.set(card.id, hold);
      watch(hold, res);
      changed();
    },

    /** Answers the card `body.card` from a POST /answer body; gives 204 once the hold has its reply, 404 or 400. */
    async answer(body: Record<string, unknown>): Promise<204 | 400 | 404> {
      const hold = typeof body.card === "string" ? holds.get(body.card) : undefined;
      if (!hold?.session) return 404;
      const output = hookOutput(hold.card, body);
      if (!output) return 400;
      await close(hold, "funtown", { output });
      return 204;
    },

    /**
     * Notes the tool calls a hook event opens or ends, pairs cards with them, and releases the
     * holds it shows were answered elsewhere. Takes stale events too: a PreToolUse posted after
     * its card still pairs, and each rule compares the event's own `at`.
     */
    event(event: HookEvent): void {
      const at = event.funtown?.at;
      const name = event.hook_event_name;
      const sid = event.session_id;
      // A ghost agent's event (an agent_id with an empty agent_type) is ignored here as in the town.
      if (typeof at !== "number" || !name || typeof sid !== "string" || (event.agent_id !== undefined && event.agent_type === "")) return;
      const ask = askOf(event, sid);
      const { agent } = ask;
      if (name === "UserPromptSubmit") {
        for (const wait of waiting) if (wait.line.lead === sid && at >= wait.line.at && at - wait.line.at <= promptMs) settle(wait, true);
      }
      // Only an event newer than the last one with a mode moves it, so a late post can't restore an older mode.
      const mode = event.permission_mode;
      const last = modes.get(sid);
      if (typeof mode === "string" && town.lead(sid) && (!last || at > last.at)) modes.set(sid, { mode: mode === "plan" ? last?.mode : mode, at });
      calls.event(event, ask, at);
      const id = event.tool_use_id;
      const key = askKey(ask);
      for (const hold of holds.values()) {
        const { card } = hold;
        if (card.lead !== sid || card.agent !== agent) continue;
        if (name === "PreToolUse" && hold.toolUseId === undefined && key === hold.key && id) {
          hold.toolUseId = calls.pair(key, id);
          continue;
        }
        const moved = endsAsk({ key: hold.key, at: card.at, kind: card.kind, tool: card.tool, toolUseId: hold.toolUseId }, event, key, at);
        const typed = hold.typedAt !== undefined && Date.now() - hold.typedAt <= TERMINAL_MS;
        if (moved) void close(hold, town.lead(sid)?.kind === "terminal" || typed ? "terminal" : "elsewhere", { at, answers: name === "PostToolUse" && card.kind === "question" ? answersOf(card, event) : undefined });
      }
    },

    /**
     * Leaves the open cards of the listed `session` to its terminal, in one frame, and its open calls with no card yet;
     * call it once the session is terminal-only, whoever marked it, so no frame has the ask loud with no card. Its holds
     * that still wait for the listing are settled by `refresh`.
     */
    leaveToTerminal(session: string): void {
      calls.marked(session);
      const open = [...holds.values()].filter((h) => h.session && h.card.lead === session);
      for (const hold of open) letGo(hold, true);
      if (open.length) changed();
    },

    /**
     * Matches holds to the current list: a newly listed lead's hold becomes a card, or is let go when the lead is
     * terminal-only, and a gone lead's card is released. The new leads come first, so the frame of a card that goes
     * never shows a new lead's ask without its card.
     */
    refresh(): void {
      calls.refresh();
      for (const session of modes.keys()) if (!town.lead(session)) modes.delete(session);
      let carded = false;
      for (const hold of holds.values()) {
        const lead = town.lead(hold.card.lead);
        if (hold.session || !lead) continue;
        if (terminalOnly(lead.id)) {
          letGo(hold, false);
          continue;
        }
        hold.session = lead.kind;
        clearTimeout(hold.timer);
        carded = true;
      }
      for (const hold of holds.values()) if (hold.session && !town.lead(hold.card.lead)) void close(hold, "elsewhere");
      if (carded) changed();
    },

    /** Notes that input reached `lead`'s terminal socket: its open cards may be answered there. */
    typed(lead: string): void {
      for (const hold of holds.values()) if (hold.session && hold.card.lead === lead) hold.typedAt = Date.now();
    },

    /** The shown cards closed in the last `closedMs`, oldest first. */
    closed(): Closed[] {
      return recent.map((r) => r.entry).sort((a, b) => a.at - b.at);
    },

    /** The open cards, oldest first. */
    cards(): Card[] {
      return [...holds.values()].filter((h) => h.session).map((h) => h.card).sort((a, b) => a.at - b.at);
    },

    /** When the town first heard of each open card's ask, by card id. */
    sinces(): Map<string, number> {
      return new Map([...holds.values()].map((h) => [h.card.id, h.since]));
    },

    /**
     * Ends every hold without a reply (its socket is destroyed, so its hook re-posts to the next
     * server) and logs nothing for it, then writes the waiting lines as they stand.
     */
    close(): void {
      for (const hold of [...holds.values()]) {
        // Gone from `holds` first, so the closing socket finds the card no longer its own.
        holds.delete(hold.card.id);
        clearTimeout(hold.timer);
        hold.res.destroy();
      }
      for (const wait of waiting) settle(wait, false);
      for (const { timer } of recent.splice(0)) clearTimeout(timer);
    },
  };
}
