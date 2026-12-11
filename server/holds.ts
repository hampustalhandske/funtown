import { appendFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import { basename, dirname } from "node:path";
import type { LogError } from "./errors.ts";
import { rate } from "./severity.ts";
import type { HookEvent, TownState } from "./town.ts";
import type { Card, Lead } from "./types.ts";

type By = "funtown" | "terminal" | "elsewhere" | "unshown" | "dropped";
/** One line of the answers log. */
type Line = {
  at: number; asked: number; lead: string; project: string; kind: Card["kind"]; session: Lead["kind"];
  by: By; reason?: string; severity: Card["severity"]["level"]; source: Card["severity"]["source"]; queen: boolean;
};
type Hold = {
  card: Card;
  toolUseId: string | undefined;
  /** The request waiting for the reply: the newest one of the same ask. */
  res: ServerResponse;
  shown: boolean;
  /** The kind of the card's session when it was last listed. */
  session?: Lead["kind"];
  timer?: NodeJS.Timeout;
  /** When input last reached the lead's terminal socket while the card was open. */
  typedAt?: number;
};

const DENIED = "The user denied this in Funtown.";
/** How long after input on Funtown's own terminal for its lead a card's close still counts as answered there. */
const TERMINAL_MS = 10_000;
/** Events that show a session went on past any request it had open. */
const MOVED_ON = ["Stop", "SubagentStop", "UserPromptSubmit", "SessionStart"];
/** How long after a card another call's PreToolUse may still be a parallel sibling (gate check 5 saw 76 ms). */
const SIBLING_MS = 2000;
/** The hook's own cap: a hook that ends this long after its card was asked ran out of time. */
const TIME_LIMIT_MS = 86_400_000;

/** A log line waiting on its session's prompt, with `key`, the ask it belongs to (see `askKey`). */
type Wait = { line: Line; key: string; timer: NodeJS.Timeout };
/** Names one ask: a session, agent, tool and input, the same across a hook's re-posts. */
const askKey = (card: Card) => JSON.stringify([card.lead, card.agent, card.tool, card.input]);

/** An open tool call: a PreToolUse seen (at `at`, in `cwd`) and its PostToolUse not yet; `carded` once a card is paired with it. */
type Call = { session: string; agent: string | null; tool: string; input: string; at: number; cwd: string; carded: boolean };
/** The tools whose call is an ask: one with no card before the session moves on is logged `unshown`. */
const ASKS: Record<string, Card["kind"]> = { AskUserQuestion: "question", ExitPlanMode: "plan" };

/** An event's tool input as a card keeps it: the object, or `{}`. */
const inputOf = (event: HookEvent): Record<string, unknown> => {
  const input = event.tool_input;
  return typeof input === "object" && input !== null ? input : {};
};

/** The card kind a held hook payload asks for: any PermissionRequest is one; null for any other event (an old install's PreToolUse hold). */
function kindOf(event: HookEvent): Card["kind"] | null {
  if (event.hook_event_name !== "PermissionRequest") return null;
  return event.tool_name === "AskUserQuestion" ? "question" : event.tool_name === "ExitPlanMode" ? "plan" : "permission";
}

/** The modes a plan's approval can put the session back in: `bypassPermissions` is never restored. */
const RESTORABLE = ["default", "auto", "acceptEdits", "dontAsk"] as const;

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

/**
 * Held hook requests (`POST /hold`), each one a card once its session is listed: every
 * PermissionRequest, a question or plan too, which Claude Code fires while the session's own
 * dialog shows. The card sits beside the dialog and blocks nothing. A hold is replied to when
 * its card closes: 200 with the hook output when answered in Funtown, 204 when released. Any
 * other hook event's `/hold` (an old install's PreToolUse) gets 204 at once, with no card.
 *
 * Plan mode: a plan card carries `restores`, the session's last `permission_mode` other than
 * `plan` seen in any of its events while it is listed (a subagent's too; kept in memory only and
 * forgotten when the session leaves the list), when that is one of
 * RESTORABLE; approving then also sets that mode for the session. `bypassPermissions`, an unknown
 * value or none seen gives no `restores` and a plain allow. The page's body never names a mode.
 *
 * Releases (204): the session moving on (`event`, below), the session leaving the list
 * (`refresh`), no listing within `unlistedMs` (unlogged), a newer hold of the same ask taking
 * the card over. A hook that ends unanswered (its socket closes with no
 * reply: Esc, an exit, its time limit) takes its card away at once. A card is kept with no page open.
 *
 * Take-over: a hold of the same session, agent, tool and input as an open hold is that ask (a
 * re-post after a lost connection, a second copy of the hook): the newer request takes the
 * card, which keeps its id and `at`, and the older request ends 204, unlogged. A hold with the
 * same `at` as a waiting line's `asked` and the same ask cancels that line: the hook's connection
 * was lost and it posted again, so the ask goes on and is logged once, when its card closes.
 *
 * Restart: the server's close (`close`) destroys every open hold's socket with no reply and
 * logs nothing for it. The hook re-posts the same body (its own `funtown.at`) to the next server,
 * which takes it like any hold, so the card comes back with its first `at` and a new id and the
 * answer reaches the session; the pairing is lost, so the card closes by the unpaired rules.
 *
 * Pairing: a card takes the `tool_use_id` of its session's PreToolUse with the same agent,
 * tool and input, whichever reaches the server first (a PermissionRequest carries no id). The
 * open calls a listed session's PreToolUse events start are kept until their PostToolUse, the
 * session's Stop or SessionStart, or the session leaving the list. A card of the same session
 * and agent closes as answered elsewhere on: the PostToolUse with its id; unpaired, a question
 * or plan on a PostToolUse of its tool and a permission on one of its tool and input; Stop,
 * SubagentStop, UserPromptSubmit or SessionStart; another call's PreToolUse more than
 * SIBLING_MS after the card. Only events after the card's `at` close it; another call's
 * PostToolUse never does.
 *
 * Every ask of a listed session appends one line to `answerLog`, when given: `{ at, asked, lead,
 * project, kind, session, by, reason?, severity, source, queen }`. `at` is when it closed,
 * `asked` the card's `at` (for `unshown`, the PreToolUse's), `session` the session's kind
 * (`terminal` or `background`) at the close, `queen` whether the Queen's word was asked for the
 * card (the `asked` option). `by` is one of:
 * - `funtown`: answered on the card;
 * - `terminal`: a terminal session's card closed by the session (above); a lead's closed so
 *   within TERMINAL_MS after input to it on a `/term` socket (`typed`); or a card whose hook
 *   ended unanswered followed within `promptMs` (default 60 s) by the same session's
 *   UserPromptSubmit, with `reason` "esc then prompt", written at the prompt;
 * - `elsewhere`: a lead's card closed by the session with no such input, the session leaving the
 *   list;
 * - `dropped`: the hook ended unanswered and no prompt came within `promptMs`, written then or at
 *   the server's close, with `reason` "time limit" when it ended TIME_LIMIT_MS or more after `asked`;
 * - `unshown`: never carded, `reason` "no permission request": a listed session's PreToolUse of
 *   AskUserQuestion or ExitPlanMode with no card paired with it before its PostToolUse or a later
 *   Stop, SubagentStop, UserPromptSubmit or SessionStart of the same agent.
 * A hold from a session never listed, and a tool call that is not an ask, are never logged.
 * `changed` runs whenever the open cards change.
 */
export function createHolds(
  town: TownState,
  opts: { unlistedMs: number; promptMs?: number; answerLog?: string; asked: (card: Card) => boolean; logError: LogError; changed: () => void },
) {
  const { unlistedMs, promptMs = 60_000, answerLog, asked, logError, changed } = opts;
  const holds = new Map<string, Hold>();
  // lines of cards whose hook ended unanswered, waiting for the session's prompt
  const waiting = new Set<Wait>();
  // open tool calls by tool_use_id
  const calls = new Map<string, Call>();
  // each listed session's last permission_mode other than "plan"
  const modes = new Map<string, string>();
  const forget = (session: string) => {
    for (const [id, c] of calls) if (c.session === session) calls.delete(id);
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
  /** The line for `card` closing now by `by`, its session of kind `session`. */
  const lineOf = (card: Card, by: By, session: Lead["kind"]): Line => ({
    at: Date.now(), asked: card.at, lead: card.lead, project: basename(card.cwd), kind: card.kind, session, by,
    severity: card.severity.level, source: card.severity.source, queen: asked(card),
  });
  /** The kind of `hold`'s session now, else when it was last listed. */
  const sessionOf = (hold: Hold) => town.lead(hold.card.lead)?.kind ?? hold.session ?? "background";

  /** Closes `hold`: replies 200 with `output` or 204 without, logs `by` when it was a card and `by` is given; resolves once the reply is sent. */
  const close = (hold: Hold, by: By | null, output?: object): Promise<void> => {
    holds.delete(hold.card.id);
    clearTimeout(hold.timer);
    if (hold.shown && by) write(lineOf(hold.card, by, sessionOf(hold)));
    changed();
    return new Promise((resolve) => {
      hold.res.once("close", resolve);
      if (hold.res.destroyed) return resolve();
      if (output) hold.res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(output), resolve);
      else hold.res.writeHead(204).end(resolve);
    });
  };

  /** Writes a waiting line: `terminal` for a prompt, else `dropped`, with `time limit` when the hook ended that late. */
  const settle = (wait: Wait, prompted: boolean) => {
    waiting.delete(wait);
    clearTimeout(wait.timer);
    const { line } = wait;
    const reason = prompted ? "esc then prompt" : line.at - line.asked >= TIME_LIMIT_MS ? "time limit" : undefined;
    write({ ...line, by: prompted ? "terminal" : "dropped", ...(reason ? { reason } : {}) });
  };

  /** Logs `call`, an ask whose card never came, `unshown`, while its session is listed. */
  const unshown = (call: Call) => {
    const lead = town.lead(call.session);
    if (!lead) return;
    const made = { kind: ASKS[call.tool], tool: call.tool, input: JSON.parse(call.input) as Record<string, unknown>, cwd: call.cwd };
    const { severity } = rate(made);
    write({
      at: Date.now(), asked: call.at, lead: call.session, project: basename(call.cwd), kind: made.kind, session: lead.kind,
      by: "unshown", reason: "no permission request", severity: severity.level, source: severity.source, queen: false,
    });
  };

  /** When `res`, `hold`'s current request, closes before the card does: the card goes at once, its line waits `promptMs` for the session's prompt. */
  const watch = (hold: Hold, res: ServerResponse) =>
    res.on("close", () => {
      if (hold.res !== res || holds.get(hold.card.id) !== hold) return;
      void close(hold, null);
      if (!hold.shown || !answerLog) return;
      const wait: Wait = { line: lineOf(hold.card, "dropped", sessionOf(hold)), key: askKey(hold.card), timer: setTimeout(() => settle(wait, false), promptMs) };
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
      const made = {
        id: randomUUID(),
        lead: sid,
        agent: event.agent_id ?? null,
        kind,
        tool: event.tool_name ?? "",
        input: inputOf(event),
        cwd: typeof event.cwd === "string" ? event.cwd : "",
        at: typeof event.funtown?.at === "number" ? event.funtown.at : Date.now(),
      };
      const suggestions = Array.isArray(event.permission_suggestions) ? { suggestions: event.permission_suggestions } : {};
      const mode = modes.get(sid);
      const restores = kind === "plan" && RESTORABLE.includes(mode as never) ? { restores: mode as Card["restores"] } : {};
      const card: Card = { ...made, ...suggestions, ...restores, ...rate(made) };
      // A re-post of an ask whose hook lost its connection is that ask, not a drop: its waiting line is cancelled.
      for (const wait of waiting) {
        if (wait.key !== askKey(card) || wait.line.asked !== card.at) continue;
        waiting.delete(wait);
        clearTimeout(wait.timer);
      }
      const json = JSON.stringify(card.input);
      const same = [...holds.values()].find(({ card: c }) => c.lead === sid && c.agent === card.agent && c.tool === card.tool && JSON.stringify(c.input) === json);
      if (same) {
        // The older request ends first, so its closing socket finds the card no longer its own.
        const older = same.res;
        same.res = res;
        older.writeHead(204).end();
        watch(same, res);
        return;
      }
      // The newest open call of the same agent, tool and input is this card's, unless the hold names its own.
      let toolUseId = event.tool_use_id;
      if (!toolUseId) for (const [id, c] of calls) {
        if (c.session === sid && c.agent === card.agent && c.tool === card.tool && c.input === json) toolUseId = id;
      }
      const paired = toolUseId ? calls.get(toolUseId) : undefined;
      if (paired) paired.carded = true;
      const hold: Hold = { card, toolUseId, res, shown: lead !== undefined, session: lead?.kind };
      if (!lead) hold.timer = setTimeout(() => void close(hold, "elsewhere"), unlistedMs);
      holds.set(card.id, hold);
      watch(hold, res);
      changed();
    },

    /** Answers the card `body.card` from a POST /answer body; gives 204 once the hold has its reply, 404 or 400. */
    async answer(body: Record<string, unknown>): Promise<204 | 400 | 404> {
      const hold = typeof body.card === "string" ? holds.get(body.card) : undefined;
      if (!hold?.shown) return 404;
      const output = hookOutput(hold.card, body);
      if (!output) return 400;
      await close(hold, "funtown", output);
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
      const agent = event.agent_id ?? null;
      if (name === "UserPromptSubmit") for (const wait of waiting) if (wait.line.lead === sid && at > wait.line.asked) settle(wait, true);
      if (typeof event.permission_mode === "string" && event.permission_mode !== "plan" && town.lead(sid)) modes.set(sid, event.permission_mode);
      const id = typeof event.tool_use_id === "string" ? event.tool_use_id : undefined;
      const json = JSON.stringify(inputOf(event));
      const cwd = typeof event.cwd === "string" ? event.cwd : "";
      if (name === "PreToolUse" && id && town.lead(sid)) calls.set(id, { session: sid, agent, tool: event.tool_name ?? "", input: json, at, cwd, carded: false });
      const ended = name === "PostToolUse" && id ? [id] : MOVED_ON.includes(name) ? [...calls.keys()] : [];
      for (const callId of ended) {
        const c = calls.get(callId);
        if (!c || c.session !== sid || c.agent !== agent || !ASKS[c.tool] || c.carded || (name !== "PostToolUse" && at <= c.at)) continue;
        unshown(c);
        calls.delete(callId);
      }
      if (name === "PostToolUse" && id) calls.delete(id);
      if (name === "Stop" || name === "SessionStart") forget(sid);
      for (const hold of holds.values()) {
        const { card } = hold;
        if (card.lead !== sid || card.agent !== agent) continue;
        const same = event.tool_name === card.tool && json === JSON.stringify(card.input);
        if (name === "PreToolUse" && hold.toolUseId === undefined && same && id) {
          hold.toolUseId = id;
          const c = calls.get(id);
          if (c) c.carded = true;
          continue;
        }
        if (at <= card.at) continue;
        const paired = hold.toolUseId !== undefined;
        let moved: boolean;
        if (name === "PreToolUse") moved = !(paired ? id === hold.toolUseId : same) && at - card.at > SIBLING_MS;
        // A session shows one question or plan at a time, so an unpaired one's tool finishing is its own.
        else if (name === "PostToolUse") moved = paired ? id === hold.toolUseId : card.kind === "permission" ? same : event.tool_name === card.tool;
        else moved = MOVED_ON.includes(name);
        const typed = hold.typedAt !== undefined && Date.now() - hold.typedAt <= TERMINAL_MS;
        if (moved) void close(hold, town.lead(sid)?.kind === "terminal" || typed ? "terminal" : "elsewhere");
      }
    },

    /** Matches holds to the current list: a newly listed lead's hold becomes a card, a gone lead's card is released. */
    refresh(): void {
      for (const c of calls.values()) if (!town.lead(c.session)) forget(c.session);
      for (const session of modes.keys()) if (!town.lead(session)) modes.delete(session);
      for (const hold of holds.values()) {
        const lead = town.lead(hold.card.lead);
        if (hold.shown && !lead) void close(hold, "elsewhere");
        else if (!hold.shown && lead) {
          hold.shown = true;
          hold.session = lead.kind;
          clearTimeout(hold.timer);
          changed();
        }
      }
    },

    /** Notes that input reached `lead`'s terminal socket: its open cards may be answered there. */
    typed(lead: string): void {
      for (const hold of holds.values()) if (hold.shown && hold.card.lead === lead) hold.typedAt = Date.now();
    },

    /** The open cards, oldest first. */
    cards(): Card[] {
      return [...holds.values()].filter((h) => h.shown).map((h) => h.card).sort((a, b) => a.at - b.at);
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
    },
  };
}
