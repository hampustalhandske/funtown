import { appendFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import { basename, dirname } from "node:path";
import type { LogError } from "./errors.ts";
import { rate } from "./severity.ts";
import type { HookEvent, TownState } from "./town.ts";
import type { Card } from "./types.ts";

type By = "funtown" | "terminal" | "elsewhere" | "unshown" | "dropped";
type Hold = {
  card: Card;
  toolUseId: string | undefined;
  /** The request waiting for the reply: the newest one of the same ask. */
  res: ServerResponse;
  shown: boolean;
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

/** An open tool call: a PreToolUse seen and its PostToolUse not yet. */
type Call = { session: string; agent: string | null; tool: string; input: string };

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
 * `plan` seen in any of its events (a subagent's too; kept in memory only), when that is one of
 * RESTORABLE; approving then also sets that mode for the session. `bypassPermissions`, an unknown
 * value or none seen gives no `restores` and a plain allow. The page's body never names a mode.
 *
 * Releases (204): the session moving on (`event`, below), the session leaving the list
 * (`refresh`), no listing within `unlistedMs` (unlogged), a newer hold of the same ask taking
 * the card over, and the server closing. A card is kept with no page open.
 *
 * Take-over: a hold of the same session, agent, tool and input as an open hold is that ask (a
 * re-post after a lost connection, a second copy of the hook): the newer request takes the
 * card, which keeps its id and `at`, and the older request ends 204, unlogged.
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
 * Every ask of a listed lead appends one line to `answerLog`, when given: `{ at, lead,
 * project, kind, by, severity, source, queen }` once its card closes. A card released as
 * answered elsewhere within TERMINAL_MS after input to its lead on a `/term` socket (`typed`)
 * is logged `terminal`. `asked` says whether the Queen's word was asked for a card. `changed`
 * runs whenever the open cards change.
 */
export function createHolds(
  town: TownState,
  opts: { unlistedMs: number; answerLog?: string; asked: (card: Card) => boolean; logError: LogError; changed: () => void },
) {
  const { unlistedMs, answerLog, asked, logError, changed } = opts;
  const holds = new Map<string, Hold>();
  // open tool calls by tool_use_id
  const calls = new Map<string, Call>();
  // each session's last permission_mode other than "plan"
  const modes = new Map<string, string>();
  const forget = (session: string) => {
    for (const [id, c] of calls) if (c.session === session) calls.delete(id);
  };

  const log = (card: Card, by: By) => {
    if (!answerLog) return;
    const line = {
      at: Date.now(), lead: card.lead, project: basename(card.cwd), kind: card.kind, by,
      severity: card.severity.level, source: card.severity.source, queen: asked(card),
    };
    try {
      mkdirSync(dirname(answerLog), { recursive: true });
      appendFileSync(answerLog, `${JSON.stringify(line)}\n`);
    } catch (err) {
      logError("answer log", err);
    }
  };

  /** Closes `hold`: replies 200 with `output` or 204 without, logs `by` when it was a card; resolves once the reply is sent. */
  const close = (hold: Hold, by: By, output?: object): Promise<void> => {
    holds.delete(hold.card.id);
    clearTimeout(hold.timer);
    if (hold.shown) log(hold.card, by);
    changed();
    return new Promise((resolve) => {
      hold.res.once("close", resolve);
      if (hold.res.destroyed) return resolve();
      if (output) hold.res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(output), resolve);
      else hold.res.writeHead(204).end(resolve);
    });
  };

  /** Closes `hold` as dropped when `res`, its current request, closes before the card does. */
  const watch = (hold: Hold, res: ServerResponse) =>
    res.on("close", () => {
      if (hold.res === res && holds.get(hold.card.id) === hold) void close(hold, "dropped");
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
      const hold: Hold = { card, toolUseId, res, shown: lead !== undefined };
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
      if (typeof event.permission_mode === "string" && event.permission_mode !== "plan") modes.set(sid, event.permission_mode);
      const id = typeof event.tool_use_id === "string" ? event.tool_use_id : undefined;
      const json = JSON.stringify(inputOf(event));
      if (name === "PreToolUse" && id && town.lead(sid)) calls.set(id, { session: sid, agent, tool: event.tool_name ?? "", input: json });
      if (name === "PostToolUse" && id) calls.delete(id);
      if (name === "Stop" || name === "SessionStart") forget(sid);
      for (const hold of holds.values()) {
        const { card } = hold;
        if (card.lead !== sid || card.agent !== agent) continue;
        const same = event.tool_name === card.tool && json === JSON.stringify(card.input);
        if (name === "PreToolUse" && hold.toolUseId === undefined && same && id) {
          hold.toolUseId = id;
          continue;
        }
        if (at <= card.at) continue;
        const paired = hold.toolUseId !== undefined;
        let moved: boolean;
        if (name === "PreToolUse") moved = !(paired ? id === hold.toolUseId : same) && at - card.at > SIBLING_MS;
        // A session shows one question or plan at a time, so an unpaired one's tool finishing is its own.
        else if (name === "PostToolUse") moved = paired ? id === hold.toolUseId : card.kind === "permission" ? same : event.tool_name === card.tool;
        else moved = MOVED_ON.includes(name);
        if (moved) void close(hold, hold.typedAt !== undefined && Date.now() - hold.typedAt <= TERMINAL_MS ? "terminal" : "elsewhere");
      }
    },

    /** Matches holds to the current list: a newly listed lead's hold becomes a card, a gone lead's card is released. */
    refresh(): void {
      for (const c of calls.values()) if (!town.lead(c.session)) forget(c.session);
      for (const hold of holds.values()) {
        const lead = town.lead(hold.card.lead);
        if (hold.shown && !lead) void close(hold, "elsewhere");
        else if (!hold.shown && lead) {
          hold.shown = true;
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

    /** Releases every hold. */
    close(): void {
      for (const hold of holds.values()) void close(hold, "elsewhere");
    },
  };
}
