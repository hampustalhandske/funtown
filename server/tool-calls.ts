import { basename } from "node:path";
import type { Line } from "./holds.ts";
import { rate } from "./severity.ts";
import type { HookEvent, TownState } from "./town.ts";
import { ASKS, type Card } from "./types.ts";

/** One ask as a card and its tool call both name it. */
export type Ask = { session: string; agent: string | null; tool: string; input: Record<string, unknown> };
/** The same string for the same session, agent, tool and input: a hook's re-posts, a card and its PreToolUse. */
export const askKey = (ask: Ask) => JSON.stringify([ask.session, ask.agent, ask.tool, ask.input]);
/** The ask `event` of session `session` names; a tool input that isn't an object is `{}`. */
export function askOf(event: HookEvent, session: string): Ask {
  const input = event.tool_input;
  return { session, agent: event.agent_id ?? null, tool: event.tool_name ?? "", input: typeof input === "object" && input !== null ? input : {} };
}

/** Events that show a session went on past any request it had open. */
const MOVED_ON = ["Stop", "SubagentStop", "UserPromptSubmit", "SessionStart"];
/** How long after an ask another call's PreToolUse may still be a parallel sibling's. */
export const SIBLING_MS = 2000;

/**
 * True when `event` (at `at`, of the ask `key`) of the same session and agent shows that the open ask `open`, first heard
 * at `open.at`, was answered or that the session moved on: its own call's PostToolUse, a moved-on event, or another call's
 * PreToolUse over SIBLING_MS after it. Never another call's PostToolUse, a Notification or a PermissionRequest.
 */
export function endsAsk(open: { key: string; at: number; kind: Card["kind"]; tool: string; toolUseId?: string }, event: HookEvent, key: string, at: number): boolean {
  if (at <= open.at) return false;
  const name = event.hook_event_name ?? "";
  const same = key === open.key;
  const paired = open.toolUseId !== undefined;
  const own = event.tool_use_id === open.toolUseId;
  if (name === "PreToolUse") return !(paired ? own : same) && at - open.at > SIBLING_MS;
  // A session shows one question or plan at a time, so an unpaired one's tool finishing is its own.
  if (name === "PostToolUse") return paired ? own : open.kind === "permission" ? same : event.tool_name === open.tool;
  return MOVED_ON.includes(name);
}

/**
 * An open tool call: its PreToolUse seen at `at` (and by the server at `seen`), its PostToolUse not yet. `carded` when its
 * hold came, as a card or let go; `terminalOnly` when its session was so at any time since its PreToolUse.
 */
type Call = { ask: Ask; key: string; at: number; cwd: string; seen: number; carded: boolean; listed: boolean; terminalOnly: boolean };

/**
 * The open tool calls the hook events show, by `tool_use_id`, for pairing cards with them; an ask's
 * call whose card never came is logged `unshown` (through `write`) when the session moves past it.
 * A call lives until its PostToolUse, the end of its card or let-go hold, its session's Stop or SessionStart, its session leaving the
 * list, or `unlistedMs` with its session never listed. `terminalOnly` says whether a session is so now.
 */
export function createToolCalls(town: TownState, opts: { unlistedMs: number; terminalOnly: (session: string) => boolean; write: (line: Line) => void }) {
  const { unlistedMs, terminalOnly, write } = opts;
  const calls = new Map<string, Call>();
  // the asks that ended and have their log line (`at` their hold's, `left` to their terminal or not), until their session leaves the list
  const over: { session: string; key: string; at: number; left: boolean }[] = [];
  // Both hooks take their time as they start, so a call's PreToolUse may be stamped a little after its own hold.
  const isOf = (key: string, at: number) => over.some((o) => o.key === key && at <= o.at + SIBLING_MS);

  /** Logs `call`, an ask whose card never came, `unshown`, while its session is listed. */
  const unshown = (call: Call) => {
    const lead = town.lead(call.ask.session);
    const kind = ASKS.get(call.ask.tool);
    if (!lead || !kind) return;
    const { severity } = rate({ kind, tool: call.ask.tool, input: call.ask.input, cwd: call.cwd });
    write({
      at: Date.now(), asked: call.at, lead: call.ask.session, project: basename(call.cwd), kind, session: lead.kind,
      by: "unshown", reason: call.terminalOnly ? "terminal-only" : "no permission request", severity: severity.level, source: severity.source, queen: false,
    });
  };

  return {
    /**
     * Notes the call `event` (at `at`, of `ask`) opens or ends. An uncarded ask's call ends, logged
     * `unshown`, on its PostToolUse, a later moved-on event of its agent, or its agent's next call's
     * PreToolUse more than SIBLING_MS after it.
     */
    event(event: HookEvent, ask: Ask, at: number): void {
      const name = event.hook_event_name ?? "";
      const id = event.tool_use_id;
      if (name === "PreToolUse" && id) {
        const cwd = typeof event.cwd === "string" ? event.cwd : "";
        const key = askKey(ask);
        // The call of an ask that is over stays out, so no later ask pairs with it.
        if (!isOf(key, at)) calls.set(id, { ask, key, at, cwd, seen: Date.now(), carded: false, listed: town.lead(ask.session) !== undefined, terminalOnly: terminalOnly(ask.session) });
      }
      for (const [callId, c] of calls) {
        if (c.ask.session !== ask.session || c.ask.agent !== ask.agent || c.carded || !ASKS.has(c.ask.tool)) continue;
        const ended = name === "PostToolUse" ? callId === id
          : name === "PreToolUse" ? callId !== id && at - c.at > SIBLING_MS
          : MOVED_ON.includes(name) && at > c.at;
        if (!ended) continue;
        unshown(c);
        calls.delete(callId);
      }
      if (name === "PostToolUse" && id) calls.delete(id);
      if (name === "Stop" || name === "SessionStart") for (const [callId, c] of calls) if (c.ask.session === ask.session) calls.delete(callId);
    },

    /** Pairs a card of `key` with its call, `own` when given, else the newest open call of the same ask; gives the call's id. */
    pair(key: string, own?: string): string | undefined {
      let id = own;
      if (!id) for (const [callId, c] of calls) if (c.key === key) id = callId;
      const call = id ? calls.get(id) : undefined;
      if (call) call.carded = true;
      return id;
    },

    /** Forgets the call `id`, whose ask is over: a call left by Esc gets no PostToolUse, and the same ask made again has its own. */
    forget(id: string): void {
      calls.delete(id);
    },

    /**
     * Notes that the ask of `key`, held at `at`, ended and has its log line, `left` to its session's terminal or not: a
     * PreToolUse of it that comes later adds no line.
     */
    ended(session: string, key: string, at: number, left: boolean): void {
      over.push({ session, key, at, left });
    },

    /** True when the hold of `key` at exactly `at` was left to its terminal before: a re-post of it. */
    wasLetGo: (key: string, at: number): boolean => over.some((o) => o.left && o.key === key && o.at === at),

    /** Notes that `session` is terminal-only from now on: its open calls count as such, also once the mark is off. */
    marked(session: string): void {
      for (const c of calls.values()) if (c.ask.session === session) c.terminalOnly = true;
    },

    /** Forgets the calls and ended asks of sessions that left the list, and the calls of sessions still unlisted `unlistedMs` after them. */
    refresh(): void {
      const now = Date.now();
      for (const [id, c] of calls) {
        if (town.lead(c.ask.session)) {
          if (!c.listed) c.terminalOnly = terminalOnly(c.ask.session);
          c.listed = true;
        } else if (c.listed || now - c.seen >= unlistedMs) calls.delete(id);
      }
      for (let i = over.length - 1; i >= 0; i--) if (!town.lead(over[i].session)) over.splice(i, 1);
    },
  };
}
