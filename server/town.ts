import { randomUUID } from "node:crypto";
import { basename, relative, resolve } from "node:path";
import type { Listed } from "./agents.ts";
import { EndedSessions, type ListedRow } from "./ended.ts";
import type { Journal } from "./journal.ts";
import { isObject } from "./json.ts";
import { oneLine } from "./one-line.ts";
import { houseOf } from "./projects.ts";
import { terminalOf } from "./terminal-apps.ts";
import { askKey, askOf, endsAsk, SIBLING_MS } from "./tool-calls.ts";
import { askKindOf, WAITING_ON, type Card, type Character, type EndedSession, type House, type Lead, type Letter, type Stage, type Station, type Town } from "./types.ts";
import { shownPhase, type PhaseFile } from "./workflow.ts";

/** The hook payload fields the reducer reads. */
export type HookEvent = {
  hook_event_name?: string;
  session_id?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  tool_use_id?: string;
  /** On a PostToolUse: what the tool gave back; an Agent call's carries the started subagent's `agentId`. */
  tool_response?: unknown;
  /** On a PermissionRequest: the rules Claude Code offers to always allow, as sent. */
  permission_suggestions?: unknown;
  /** The session's permission mode ("plan", "default", ...); on most events but not SessionStart or SubagentStart. */
  permission_mode?: string;
  /** On a SessionStart: how the session began (`startup`, `resume`, `clear` or `compact`). */
  source?: string;
  cwd?: string;
  agent_id?: string;
  agent_type?: string;
  notification_type?: string;
  error?: string;
  last_assistant_message?: string;
  background_tasks?: { id: string; type: string; status: string }[];
  funtown?: { tty?: string | null; term_program?: string | null; at?: number; terminal_only?: true };
};

/** How long an unlisted session's newest letter is kept: as long as the journal keeps it. */
const LETTER_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/** The longest letter text. */
const MAX_LETTER_TEXT = 65_536;

/** How many of a hook event's `background_tasks` are subagents still running or pending, leaving out `except`. */
function runningAgents(tasks: HookEvent["background_tasks"], except?: string): number {
  return (tasks ?? []).filter((t) => t.type === "subagent" && (t.status === "running" || t.status === "pending") && t.id !== except).length;
}

/** The ids of a hook event's `background_tasks` that are subagents still running or pending. */
function runningIds(tasks: HookEvent["background_tasks"]): Set<string> {
  return new Set((tasks ?? []).filter((t) => t.type === "subagent" && (t.status === "running" || t.status === "pending")).map((t) => t.id));
}

/** The longest task description a subagent shows. */
const MAX_TASK = 80;
/** A model an Agent call names, kept only as one short word: `sonnet`, or a full model id. */
const MODEL = /^[\w.-]{1,40}$/;

/**
 * The subagent an Agent call's PostToolUse names (`tool_response.agentId`) and the task that call gives it (its
 * description on one line, cut at MAX_TASK characters, its `model` only when it names one as one short word), or undefined
 * for any other event or one without both.
 */
function launchedTask(event: HookEvent): { agentId: string; task: NonNullable<Character["task"]> } | undefined {
  if (event.hook_event_name !== "PostToolUse" || event.tool_name !== "Agent") return undefined;
  const agentId = isObject(event.tool_response) ? event.tool_response.agentId : undefined;
  const { description, model } = event.tool_input ?? {};
  if (typeof agentId !== "string" || agentId === "" || typeof description !== "string") return undefined;
  const cut = oneLine(description, MAX_TASK);
  if (cut === "") return undefined;
  return { agentId, task: typeof model === "string" && MODEL.test(model) ? { description: cut, model } : { description: cut } };
}

function waitingOn(n: number): string {
  return `${WAITING_ON}${n} ${n === 1 ? "agent" : "agents"}`;
}

/** Text shown for a tool call: "Bash: <command>" for Bash, the tool name otherwise. */
function describeTool(event: HookEvent): string | null {
  const tool = event.tool_name;
  if (!tool) return null;
  const command = event.tool_input?.command;
  return tool === "Bash" && typeof command === "string" ? `Bash: ${command}` : tool;
}

/** The file a PreToolUse edits (Edit, Write, MultiEdit, NotebookEdit), or undefined. */
function editedFile(event: HookEvent): unknown {
  const input = event.tool_input;
  if (event.tool_name === "NotebookEdit") return input?.notebook_path;
  return ["Edit", "Write", "MultiEdit"].includes(event.tool_name ?? "") ? input?.file_path : undefined;
}

/** `edit`'s kind for the file `path`: "test" for one with a segment `test`, `tests` or `__tests__` or a name containing `.test.`, `.spec.` or `_test`, else "code". */
function editKind(path: string): NonNullable<Character["edit"]> {
  const segments = path.split("/");
  const name = segments[segments.length - 1];
  const inTests = segments.some((s) => s === "test" || s === "tests" || s === "__tests__");
  return inTests || [".test.", ".spec.", "_test"].some((m) => name.includes(m)) ? "test" : "code";
}

/** `path` with a worktree's `/.claude/worktrees/<name>` cut off, so a worktree's files match the main tree's. */
const mainTree = (path: string) => path.replace(/\/\.claude\/worktrees\/[^/]+/, "");

/** `c` with the phase file's labels for its role, then its name (no repeats), or `c` itself when there are none. */
function withTags<C extends Character>(c: C, tags: Map<string, string[]> | undefined): C {
  const labels = new Set([...((c.role && tags?.get(c.role)) || []), ...(tags?.get(c.name) ?? [])]);
  return labels.size > 0 ? { ...c, tags: [...labels] } : c;
}

/** `c` with its station from the phase file: its name's, else its agent type's, else the type's last part after a `:`, or `c` itself when none matches. */
function withStation<C extends Character>(c: C, stations: Map<string, Station> | undefined): C {
  const station = stations?.get(c.name) ?? (c.role === undefined ? undefined : (stations?.get(c.role) ?? stations?.get(c.role.slice(c.role.lastIndexOf(":") + 1))));
  return station ? { ...c, station } : c;
}

/** Identical tool calls in a row that make a character stuck. */
const LOOP_CALLS = 5;

/** Why a Notification needs the user, or null when it does not. */
function notificationNeed(type: string | undefined): string | null {
  if (type === "permission_prompt") return "permission";
  if (type === "elicitation_dialog") return "question";
  if (type === "idle_prompt") return "turn ended";
  return null;
}

/**
 * An open ask of a session, known by its `key` (see `askKey`): first heard at `at`, its call's id once known. `shown` once it
 * shows without its card: its own event came, or it was left to its terminal.
 */
type OpenAsk = { key: string; agent: string | null; kind: Card["kind"]; at: number; tool: string; toolUseId?: string; shown: boolean };

/**
 * A copy of `lead` in which each character with an ask in `asks` or a card in `cards` needs the user for it, since the
 * oldest of them was first heard (`sinces`, by card id). An ask of a subagent no hook has named yet shows on the lead. A
 * card shows over being stuck, an ask without one doesn't.
 */
function withAsks(lead: Lead, asks: OpenAsk[], cards: Card[], sinces: ReadonlyMap<string, number>): Lead {
  const shown: Lead = { ...lead, subagents: lead.subagents.map((a) => ({ ...a })) };
  const oldest = new Map<Character, number>();
  const show = (agent: string | null, kind: Card["kind"], since: number, overStuck: boolean) => {
    const who: Character = shown.subagents.find((a) => a.id === agent) ?? shown;
    if (who.needs === "stuck" && !overStuck) return;
    oldest.set(who, Math.min(since, oldest.get(who) ?? Infinity));
    Object.assign(who, { stage: "needs_you", activity: null, needs: kind, since: oldest.get(who) });
    delete who.reason;
  };
  for (const ask of asks) if (ask.shown) show(ask.agent, ask.kind, ask.at, false);
  for (const card of cards) if (card.lead === lead.id) show(card.agent, card.kind, sinces.get(card.id) ?? card.at, true);
  return shown;
}

/**
 * Holds the sessions `claude agents --json` lists and the hook data for them. Only listed
 * sessions are on the Town; hook data for a session the list doesn't show is kept for
 * `unlistedMs`, so a session that just started keeps its first events.
 */
export class TownState {
  private leads = new Map<string, Lead>();
  // listed session id -> its cwd, in list order
  private listed = new Map<string, string>();
  // unlisted session id -> when its first hook event arrived
  private heard = new Map<string, number>();
  private agentCounts = new Map<string, number>();
  // session id + agent id ("" for the lead) -> `funtown.at` of the last event applied to it
  private lastAt = new Map<string, number>();
  // session id -> when the server last applied an event of its lead (Date.now())
  private leadHeardAt = new Map<string, number>();
  // session id + agent id ("" for the lead) -> its last tool call and how many times in a row
  private calls = new Map<string, { sig: string; count: number }>();
  // session id -> its open asks (its lead's and its subagents', with or without a card), in the order heard
  private asks = new Map<string, OpenAsk[]>();
  // session id -> when the list first said it waits, with no ask known, since its lead's last event
  private waitingSince = new Map<string, number>();
  // session ids whose lead's own last turn event was Stop: a "busy" list (background
  // commands still running) doesn't make them working again
  private turnEnded = new Set<string>();
  // session id -> its newest letter (its own or a subagent's); one of a session in `leftLetters` is kept until it is
  // over LETTER_KEEP_MS old, one of a session never listed goes with its other hook data
  private newestLetter = new Map<string, Letter>();
  // the session ids that left the list with a newest letter, which is kept for them
  private leftLetters = new Set<string>();
  private letterCount = 0;
  // unique per start, so letter ids never repeat across restarts
  private readonly idPrefix = randomUUID();
  // session id + agent id -> the task an Agent call's PostToolUse gave a subagent not heard yet, and when (Date.now())
  private tasks = new Map<string, { task: NonNullable<Character["task"]>; at: number }>();
  // session id + agent id of the subagents whose handback report is already their letter
  private handedBack = new Map<string, true>();
  // session ids whose failed turn the list reported and the journal already holds, while the list keeps saying failed
  private failedSeen = new Set<string>();
  // session id -> the files its run and its subagents edited, absolute, worktree part cut off
  private touched = new Map<string, Set<string>>();
  // house folder -> its project's phase file
  private phases = new Map<string, PhaseFile>();
  // house folder -> the plan and next step its own phase file names
  private plans = new Map<string, Pick<House, "plan" | "next">>();
  // listed session id -> its own fresh phase file
  private leadPhases = new Map<string, PhaseFile>();
  // listed session id -> when the session started, from the list (ms); kept here only, never on the State
  private startedAt = new Map<string, number>();
  // listed session id -> its process id, from the last list that gave one; never on the State
  private pids = new Map<string, number>();
  // short id -> what the start that gave it said and when (ms); kept until that session, once listed, leaves the list, or until `unlistedMs` pass unlisted
  private starts = new Map<string, { started: NonNullable<Lead["started"]>; at: number }>();
  // the short ids in `starts` the list has shown
  private startsListed = new Set<string>();
  // the session ids first listed in the last good list
  private firstListedLast = new Set<string>();
  private ended = new EndedSessions();
  // the folders the user added as projects, in the order added
  private projects: readonly string[] = [];
  // the folders where a shell runs
  private shells: readonly string[] = [];
  // cwds where a session has been listed since the server started
  private seen = new Set<string>();
  private readonly journal: Journal | undefined;
  private readonly claude: Town["claude"];
  private readonly unlistedMs: number;
  private readonly started = Date.now();
  // when `claude agents --json` last gave a good session list (Date.now()); undefined before the first
  private listedAt: number | undefined;

  /**
   * `claude` is the version check's result, carried on every snapshot; `unlistedMs` how long
   * unlisted hook data is kept. With a `journal`, each kept letter and each time a character
   * becomes stuck is appended to it, and the letters it kept at open are the starting letters.
   */
  constructor(claude: Town["claude"], unlistedMs: number, journal?: Journal) {
    this.claude = claude;
    this.unlistedMs = unlistedMs;
    this.journal = journal;
    for (const e of [...(journal?.kept ?? [])].sort((a, b) => b.at - a.at)) {
      if (e.kind !== "letter") continue;
      if (!this.newestLetter.has(e.lead)) this.newestLetter.set(e.lead, e.letter);
    }
  }

  /**
   * Applies one hook event and gives true, or false when it is ignored (no session or name,
   * a ghost agent's, or older than the last one applied to its character). An event for an
   * unknown session starts its hook data.
   *
   * A ghost agent is one of Claude Code's own helpers: an `agent_id` with an empty `agent_type`.
   * Its events change nothing, so no character, letter or journal line comes from it. An absent
   * `agent_type` is not a ghost's.
   */
  apply(event: HookEvent): boolean {
    const sid = event.session_id;
    if (!sid || !event.hook_event_name) return false;
    if (event.agent_id !== undefined && event.agent_type === "") return false;
    const at = event.funtown?.at;
    const key = `${sid}\0${event.agent_id ?? ""}`;
    // Before the stale check: a PreToolUse stamped before its own PermissionRequest still pairs with it.
    this.endAsks(event, sid, at ?? Date.now());
    // Before it too: two calls' PostToolUses come within milliseconds and may arrive in either order.
    this.joinTask(event, sid);
    if (typeof at === "number") {
      if (at < (this.lastAt.get(key) ?? -Infinity)) return false;
      this.lastAt.set(key, at);
    }
    const lead = this.heardLead(sid);
    if (typeof event.permission_mode === "string") {
      if (event.permission_mode === "plan") lead.plan = true;
      else delete lead.plan;
    }
    if (event.funtown?.tty) lead.tty = event.funtown.tty;
    if (event.funtown?.term_program) lead.termProgram = event.funtown.term_program;

    const inSubagent = event.agent_id !== undefined;
    const name = event.hook_event_name;
    if (!inSubagent) {
      this.leadHeardAt.set(sid, Date.now());
      this.waitingSince.delete(sid);
      if (name === "Stop") this.turnEnded.add(sid);
      else if (name !== "Notification" && name !== "SubagentStart" && name !== "SubagentStop") this.turnEnded.delete(sid);
    }
    const when = typeof at === "number" ? at : Date.now();
    const stuckBefore = this.stuckIds(lead);
    // These events end a stuck state; any other leaves a stuck character as it is.
    const unsticks = name === "SessionStart" || name === "UserPromptSubmit" || name === "PreToolUse";
    const set = (c: Character, stage: Stage, activity: string | null, needs?: string, reason?: string): void => {
      if (c.needs === "stuck" && !unsticks) return;
      this.mark(c, stage, activity, when, needs, reason);
    };
    if (name === "SessionStart" || name === "UserPromptSubmit") {
      this.dropSession(sid, [this.calls]);
      for (const a of lead.subagents) if (a.needs === "stuck") this.mark(a, "done", null, when);
    }
    switch (name) {
      case "SessionStart":
      case "UserPromptSubmit":
        set(lead, "working", null);
        break;
      case "PreToolUse":
      case "PostToolUse": {
        const activity = name === "PreToolUse" ? describeTool(event) : null;
        const target = inSubagent ? this.agent(lead, event) : lead;
        let loop = false;
        if (name === "PreToolUse") {
          const sig = JSON.stringify([event.tool_name, event.tool_input]);
          const last = this.calls.get(key);
          const count = last?.sig === sig ? last.count + 1 : 1;
          this.calls.set(key, { sig, count });
          loop = count >= LOOP_CALLS;
        }
        if (loop) set(target, "needs_you", activity, "stuck", `loop: ${activity ?? event.tool_name}`);
        else set(target, "working", activity);
        if (activity) target.step = activity;
        const file = name === "PreToolUse" ? editedFile(event) : undefined;
        if (typeof file === "string" && file !== "") {
          if (inSubagent) target.edit = editKind(file);
          const files = this.touched.get(sid) ?? new Set();
          files.add(mainTree(resolve(typeof event.cwd === "string" ? event.cwd : "/", file)));
          this.touched.set(sid, files);
        }
        const handback = event.tool_input?.message;
        if (name === "PostToolUse" && event.tool_name === "SubagentHandback" && inSubagent && typeof handback === "string") {
          this.handedBack.set(key, true);
          this.addLetter(lead, target, handback, when, event.cwd);
        }
        break;
      }
      case "PermissionRequest":
        this.asked(event, sid, when);
        this.showAsk(sid, askKey(askOf(event, sid)));
        // What the lead goes back to once its ask is over.
        if (!inSubagent) set(lead, "working", null);
        break;
      case "Notification": {
        const need = notificationNeed(event.notification_type);
        // It comes about 6 s into any dialog, a subagent's too, and an open ask already says which and whose.
        if (need && this.openAsks(sid).length === 0) set(lead, "needs_you", null, need);
        break;
      }
      case "Stop": {
        // Running subagents keep the lead working until a Stop finds none.
        const busy = runningAgents(event.background_tasks);
        this.finishSubagents(lead, runningIds(event.background_tasks), when);
        if (busy > 0) set(lead, "working", waitingOn(busy));
        else set(lead, "needs_you", null, "turn ended");
        this.addLetter(lead, lead, event.last_assistant_message, when, event.cwd);
        break;
      }
      case "StopFailure":
        this.mark(inSubagent ? this.agent(lead, event) : lead, "needs_you", null, when, "stuck", (event.error ?? "").replace(/_/g, " ").trim() || "error");
        break;
      case "SubagentStart": {
        const sub = this.agent(lead, event);
        sub.stage = "working";
        if (event.agent_type) sub.role = event.agent_type;
        break;
      }
      case "SubagentStop": {
        const sub = this.agent(lead, event);
        set(sub, "done", null);
        if (lead.stage === "working" && lead.activity?.startsWith(WAITING_ON) && this.turnEnded.has(sid)) {
          const left = runningAgents(event.background_tasks, event.agent_id);
          set(lead, "working", left > 0 ? waitingOn(left) : null);
        }
        if (!this.handedBack.has(key)) this.addLetter(lead, sub, event.last_assistant_message, when, event.cwd);
        break;
      }
    }
    this.noteStuck(lead, stuckBefore, when, event.cwd);
    return true;
  }

  /**
   * Makes `list` (one good `claude agents --json` result) the sessions on the Town: sets each
   * one's name, kind, short id and stage, and forgets sessions that left the list and hook data
   * unlisted for longer than `unlistedMs`. A terminal session that left is kept as ended unless
   * `isMarked` says it is terminal-only (see `EndedSessions.listed`). `askedAt` is when the list
   * was asked for: a lead whose hook events arrived after that keeps the stage they set, since the list is older.
   */
  sync(list: Listed[], askedAt: number, isMarked: (sessionId: string) => boolean): void {
    const next = new Map<string, string>();
    for (const s of list) {
      const lead = this.leads.get(s.sessionId) ?? this.newLead(s.sessionId);
      this.heard.delete(s.sessionId);
      lead.cwd = s.cwd;
      if (typeof s.startedAt === "number") this.startedAt.set(s.sessionId, s.startedAt);
      else this.startedAt.delete(s.sessionId);
      if (Number.isInteger(s.pid) && s.pid! > 0) this.pids.set(s.sessionId, s.pid!);
      else this.pids.delete(s.sessionId);
      lead.name = s.name || lead.name || `lead-${this.nextNumber(`${s.cwd}\0lead`)}`;
      lead.kind = s.kind === "interactive" ? "terminal" : "background";
      lead.shortId = lead.kind === "background" ? (s.id ?? null) : null;
      const stuckBefore = this.stuckIds(lead);
      if (s.status !== "waiting") this.waitingSince.delete(s.sessionId);
      const hookIsNewer = (this.leadHeardAt.get(s.sessionId) ?? -Infinity) > askedAt;
      if (lead.needs === "stuck") {
        // stays stuck until the lead's SessionStart, UserPromptSubmit or PreToolUse
      } else if (s.state === "failed") {
        // the list's own record of a failed turn, which also outlives a Funtown restart
        this.mark(lead, "needs_you", null, Date.now(), "stuck", "error");
      } else if (hookIsNewer) {
        // keep the stage the newer hook event set
      } else if (s.status === "busy" && this.turnEnded.has(s.sessionId)) {
        // its turn ended; the list says busy only for background commands still running
      } else if (s.status === "busy") {
        lead.stage = "working";
        delete lead.needs;
        delete lead.since;
        // The list says waiting while a lead's dialog shows. Its subagents' asks may have no dialog yet, so they stay.
        this.keepAsks(s.sessionId, (o) => o.agent !== null);
      } else if (s.status === "waiting") {
        // A hook may already have named this wait; the list's wording differs, so keep it.
        // The list can see a dialog some ms before its hook's post, so one with no ask known shows at the next poll.
        const since = this.waitingSince.get(s.sessionId);
        if (lead.stage !== "needs_you" && this.openAsks(s.sessionId).length === 0) {
          if (since === undefined) this.waitingSince.set(s.sessionId, Date.now());
          else this.mark(lead, "needs_you", null, since, s.waitingFor ?? "input needed");
        }
      } else if (s.status === "idle") {
        this.mark(lead, "needs_you", null, Date.now(), "turn ended");
        this.asks.delete(s.sessionId);
        this.finishSubagents(lead, new Set(), Date.now());
      }
      if (s.state !== "failed") this.failedSeen.delete(s.sessionId);
      else if (this.failedSeen.has(s.sessionId)) stuckBefore.add(lead.id);
      else this.failedSeen.add(s.sessionId);
      this.noteStuck(lead, stuckBefore, Date.now(), s.cwd);
      next.set(s.sessionId, s.cwd);
      this.seen.add(s.cwd);
    }
    const left = [...this.listed].filter(([sid]) => !next.has(sid)).map(([sid, cwd]) => this.rowOf(sid, cwd));
    for (const { sessionId } of left) {
      this.leftLetters.add(sessionId);
      this.forget(sessionId);
    }
    const fresh = (sid: string) => !this.listed.has(sid) || this.firstListedLast.has(sid);
    this.ended.listed([...next].map(([sid, cwd]) => this.rowOf(sid, cwd)), left, fresh, this.projects, isMarked);
    this.firstListedLast = new Set([...next.keys()].filter((sid) => !this.listed.has(sid)));
    const shortIds = new Set(list.map((s) => s.id));
    for (const [id, { at }] of this.starts) {
      if (shortIds.has(id)) this.startsListed.add(id);
      else if (this.startsListed.delete(id) || Date.now() - at > this.unlistedMs) this.starts.delete(id);
    }
    this.listed = next;
    this.listedAt = Date.now();
    this.expire();
  }

  /**
   * Notes that `event` (a PermissionRequest of session `sid` at `at`, from the event hook or the hold hook, `toolUseId` its
   * call's id when known) asks the user something and gives the time the ask was first heard. The two posts of one ask
   * carry the same call and times under SIBLING_MS apart, so the second one opens nothing.
   */
  asked(event: HookEvent, sid: string, at: number, toolUseId?: string): number {
    this.heardLead(sid);
    const ask = askOf(event, sid);
    const key = askKey(ask);
    const asks = this.openAsks(sid);
    let open = asks.find((o) => o.key === key && Math.abs(at - o.at) <= SIBLING_MS);
    if (!open) {
      open = { key, agent: ask.agent, kind: askKindOf(event.tool_name), tool: ask.tool, at, shown: false };
      this.asks.set(sid, [...asks.filter((o) => o.key !== key), open]);
    }
    open.toolUseId ??= toolUseId;
    // A session list asked for before this is older than the ask.
    this.leadHeardAt.set(sid, Date.now());
    this.waitingSince.delete(sid);
    return open.at;
  }

  /** Shows the open ask of `key` of session `sid` also when it has no card. */
  showAsk(sid: string, key: string): void {
    for (const ask of this.openAsks(sid)) if (ask.key === key) ask.shown = true;
  }

  /** Notes that the card of the ask `key` of session `sid` closed: its character works on, and the same call asked again is a new ask. */
  answered(sid: string, key: string): void {
    this.keepAsks(sid, (o) => o.key !== key);
  }

  /**
   * Forgets hook data that has waited longer than `unlistedMs` for its session to be listed (a never-listed session's
   * letter with it), the tasks kept as long for a subagent not heard yet, the letters of sessions that left the list once over 7 days old, and ended sessions over 12 hours old.
   */
  expire(): void {
    const now = Date.now();
    this.ended.expire();
    for (const [sid, letter] of this.newestLetter) if (!this.listed.has(sid) && now - letter.at > LETTER_KEEP_MS) this.newestLetter.delete(sid);
    for (const sid of this.leftLetters) if (this.listed.has(sid) || !this.newestLetter.has(sid)) this.leftLetters.delete(sid);
    for (const [sid, at] of this.heard) if (now - at > this.unlistedMs) this.forget(sid);
    for (const [key, { at }] of this.tasks) if (now - at > this.unlistedMs) this.tasks.delete(key);
  }

  /** The listed lead with this session id, or undefined. */
  lead(sessionId: string): Lead | undefined {
    return this.listed.has(sessionId) ? this.leads.get(sessionId) : undefined;
  }

  /** The listed background lead with this short id, or undefined. */
  byShortId(shortId: string): Lead | undefined {
    for (const sid of this.listed.keys()) if (this.leads.get(sid)!.shortId === shortId) return this.leads.get(sid);
    return undefined;
  }

  /** Remembers `started` for the background session that gets this short id; it shows on that lead until the session, once listed, leaves the list. One not listed within `unlistedMs` is forgotten. */
  noteStart(shortId: string, started: NonNullable<Lead["started"]>): void {
    this.starts.set(shortId, { started, at: Date.now() });
  }

  /** The ended terminal session `sessionId` (its record, without the letter), or undefined when it isn't ended now. */
  endedSession(sessionId: string): Omit<EndedSession, "letter"> | undefined {
    return this.ended.get(sessionId);
  }

  /** Each listed session's cwd by session id, in list order. */
  cwds(): ReadonlyMap<string, string> {
    return this.listed;
  }

  /** Sets each house's phase file by the house's folder; a folder not in `phases` has none. */
  setPhases(phases: Map<string, PhaseFile>): void {
    this.phases = phases;
  }

  /** Sets each house's plan and next step by the house's folder; a folder not in `plans` has neither. */
  setPlans(plans: Map<string, Pick<House, "plan" | "next">>): void {
    this.plans = plans;
  }

  /** Sets each listed lead's own fresh phase file by session id; a session not in `phases` has none. */
  setLeadPhases(phases: Map<string, PhaseFile>): void {
    this.leadPhases = phases;
  }

  /** When the listed session `sessionId` started (ms since 1970), or undefined when the list gave none. */
  startedAtOf(sessionId: string): number | undefined {
    return this.startedAt.get(sessionId);
  }

  /** The process id of the listed session `sessionId`, or undefined when the list gave none (or none that is a positive integer). */
  pidOf(sessionId: string): number | undefined {
    return this.pids.get(sessionId);
  }

  /** The phase file of the house in the folder `house`, if it has one. */
  phase(house: string): PhaseFile | undefined {
    return this.phases.get(house);
  }

  /** Sets the folders the user added as projects, in the order added, and forgets the ended sessions none of them holds. */
  setProjects(projects: readonly string[]): void {
    this.projects = projects;
    this.ended.keepIn(projects);
  }

  /** Sets the folders where a shell runs. */
  setShells(shells: readonly string[]): void {
    this.shells = shells;
  }

  /** The session's newest letter (its own or a subagent's) as a list, empty when it has none, or undefined when it is neither listed nor ended. */
  letters(sessionId: string): Letter[] | undefined {
    if (!this.listed.has(sessionId) && !this.ended.get(sessionId)) return undefined;
    const l = this.newestLetter.get(sessionId);
    return l ? [l] : [];
  }

  /** The folder of the house a session or shell in `cwd` belongs to, given the projects added now. */
  houseOf(cwd: string): string {
    return houseOf(cwd, this.projects);
  }

  /**
   * One house per added project in the order added, even with no session, then one per other
   * house folder of the listed sessions in list order (a session in a worktree or subfolder
   * of an added project stands in that project's house, carrying its own `cwd`), then one per
   * other house folder where a shell runs, with `cards` (open cards of listed leads) and `sinces` (by card id, when its ask was first heard): while a card or an ask is open, the subagent it names, or
   * else its lead, needs the user for its kind whatever the list or hooks say (see `withAsks`). Each house
   * has its phase, each character its tags, and each lead the files it shares with another
   * listed lead; its plan and next step are the ones set for it. The server adds `stats`, which this class does not hold.
   */
  snapshot(cards: Card[] = [], sinces: ReadonlyMap<string, number> = new Map()): Omit<Town, "stats"> {
    const houses = new Map<string, House>();
    const seen = new Set([...this.seen].map((cwd) => this.houseOf(cwd)));
    const house = (cwd: string): House => {
      let found = houses.get(cwd);
      if (!found) {
        const phase = this.phases.get(cwd);
        found = { project: basename(cwd) || cwd, cwd, leads: [], ...this.plans.get(cwd) };
        if (phase) found.phase = shownPhase(phase);
        if (seen.has(cwd)) found.seen = true;
        houses.set(cwd, found);
      }
      return found;
    };
    for (const cwd of this.projects) house(cwd).added = true;
    for (const e of this.ended.all((sid) => this.newestLetter.get(sid)?.at)) (house(this.houseOf(e.cwd)).ended ??= []).push(e);
    for (const [sid, cwd] of this.listed) {
      const where = this.houseOf(cwd);
      const phase = this.phases.get(where);
      const lead = this.leads.get(sid)!;
      const shown = { ...withTags(lead, phase?.tags), subagents: lead.subagents.map((a) => withStation(withTags(a, phase?.tags), phase?.stations)) };
      const own = this.leadPhases.get(sid);
      if (own) shown.phase = shownPhase(own);
      const started = lead.shortId ? this.starts.get(lead.shortId)?.started : undefined;
      if (started) shown.started = started;
      if (lead.kind === "terminal") shown.terminal = terminalOf(lead);
      const overlaps = this.overlaps(sid, cwd);
      if (overlaps.length > 0) shown.overlaps = overlaps;
      house(where).leads.push(withAsks(shown, this.openAsks(sid), cards, sinces));
    }
    for (const cwd of this.shells) house(this.houseOf(cwd));
    const town: Omit<Town, "stats"> = { houses: [...houses.values()], cards, started: this.started, claude: this.claude };
    if (this.listedAt !== undefined) town.listedAt = this.listedAt;
    return town;
  }

  /** The files lead `sid` (listed in `cwd`) touched that another listed lead touched too, relative to its project root. */
  private overlaps(sid: string, cwd: string): NonNullable<Lead["overlaps"]> {
    const found: NonNullable<Lead["overlaps"]> = [];
    for (const file of this.touched.get(sid) ?? []) {
      for (const other of this.listed.keys()) {
        if (other === sid || !this.touched.get(other)?.has(file)) continue;
        found.push({ file: relative(mainTree(cwd), file), with: other, withName: this.leads.get(other)!.name });
      }
    }
    return found;
  }

  /** Listed session `sid` in `cwd` as the ended records read it. */
  private rowOf(sid: string, cwd: string): ListedRow {
    const lead = this.leads.get(sid)!;
    return { sessionId: sid, name: lead.name, cwd, kind: lead.kind, pid: this.pids.get(sid) };
  }

  private forget(sessionId: string): void {
    this.leads.delete(sessionId);
    this.touched.delete(sessionId);
    this.startedAt.delete(sessionId);
    this.pids.delete(sessionId);
    this.leadPhases.delete(sessionId);
    this.heard.delete(sessionId);
    this.leadHeardAt.delete(sessionId);
    this.turnEnded.delete(sessionId);
    this.asks.delete(sessionId);
    this.waitingSince.delete(sessionId);
    if (!this.leftLetters.has(sessionId)) this.newestLetter.delete(sessionId);
    this.failedSeen.delete(sessionId);
    this.dropSession(sessionId, [this.agentCounts, this.lastAt, this.calls, this.handedBack, this.tasks]);
  }

  /** Removes the entries of `maps` whose key starts with this session's id. */
  private dropSession(sessionId: string, maps: Map<string, unknown>[]): void {
    for (const map of maps) {
      for (const key of map.keys()) if (key.startsWith(`${sessionId}\0`)) map.delete(key);
    }
  }

  /**
   * Sets a character's stage, activity and need. `since` (given as `at`) is kept while it stays
   * needs_you for the same need; a new need or another stage resets it. `reason` goes with a
   * "stuck" need.
   */
  private mark(c: Character, stage: Stage, activity: string | null, at: number, needs?: string, reason?: string): void {
    const sameNeed = stage === "needs_you" && c.stage === "needs_you" && needs !== undefined && c.needs === needs;
    c.stage = stage;
    c.activity = activity;
    if (stage === "needs_you") c.since = sameNeed && c.since !== undefined ? c.since : at;
    else delete c.since;
    if (needs) c.needs = needs;
    else delete c.needs;
    if (reason !== undefined && needs === "stuck") c.reason = reason;
    else delete c.reason;
  }

  /** Pairs the open asks of session `sid` with the call `event` (at `at`) opens, and ends those it shows are over. */
  private endAsks(event: HookEvent, sid: string, at: number): void {
    const ask = askOf(event, sid);
    const key = askKey(ask);
    this.keepAsks(sid, (o) => {
      if (o.agent !== ask.agent) return true;
      if (event.hook_event_name === "PreToolUse" && o.toolUseId === undefined && o.key === key && event.tool_use_id) {
        o.toolUseId = event.tool_use_id;
        return true;
      }
      return !endsAsk(o, event, key, at);
    });
  }

  /** Keeps the open asks of session `sid` that satisfy `keep`. */
  private keepAsks(sid: string, keep: (ask: OpenAsk) => boolean): void {
    const asks = this.asks.get(sid);
    if (asks) this.asks.set(sid, asks.filter(keep));
  }

  private openAsks(sid: string): OpenAsk[] {
    return this.asks.get(sid) ?? [];
  }

  /** The ids of the characters of `lead` (itself and its subagents) that are stuck. */
  private stuckIds(lead: Lead): Set<string> {
    return new Set([lead, ...lead.subagents].filter((c) => c.needs === "stuck").map((c) => c.id));
  }

  /** Journals each character of `lead` that is stuck now and was not in `before`. */
  private noteStuck(lead: Lead, before: Set<string>, at: number, eventCwd?: string): void {
    const cwd = this.listed.get(lead.id) ?? eventCwd;
    if (!this.journal || !cwd) return;
    for (const c of [lead, ...lead.subagents]) {
      if (c.needs !== "stuck" || before.has(c.id)) continue;
      this.journal.append({ kind: "stuck", at, cwd, lead: lead.id, who: c.id, name: c.name, reason: c.reason ?? "error" });
    }
  }

  /** Keeps a non-empty `message` as a letter from `writer` on `lead`, and journals it. */
  private addLetter(lead: Lead, writer: Character, message: string | undefined, at: number, eventCwd?: string): void {
    if (typeof message !== "string" || message.trim() === "") return;
    let text = message;
    if (message.length > MAX_LETTER_TEXT) {
      let cut = message.slice(0, MAX_LETTER_TEXT - 1);
      if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
      text = `${cut}…`;
    }
    const letter: Letter = { id: `letter-${this.idPrefix}-${++this.letterCount}`, from: writer.id, name: writer.name, text, at };
    this.newestLetter.set(lead.id, letter);
    writer.letter = at;
    const cwd = this.listed.get(lead.id) ?? eventCwd;
    if (cwd) this.journal?.append({ kind: "letter", at, cwd, lead: lead.id, letter });
  }

  /** The lead of session `sid`, whose hook data starts now when it has none. */
  private heardLead(sid: string): Lead {
    const known = this.leads.get(sid);
    if (!known) this.heard.set(sid, Date.now());
    return known ?? this.newLead(sid);
  }

  private newLead(sid: string): Lead {
    const lead: Lead = {
      id: sid,
      name: "",
      cwd: "",
      stage: "working",
      activity: null,
      step: null,
      tty: null,
      termProgram: null,
      subagents: [],
      kind: "terminal",
      shortId: null,
    };
    const own = this.newestLetter.get(sid);
    if (own?.from === sid) lead.letter = own.at;
    this.leads.set(sid, lead);
    return lead;
  }

  /** Marks `lead`'s working subagents done except those in `running`: once its turn has ended, no other subagent of it is working. */
  private finishSubagents(lead: Lead, running: Set<string>, when: number): void {
    this.keepAsks(lead.id, (o) => o.agent === null || running.has(o.agent));
    for (const a of lead.subagents) if (a.stage === "working" && !running.has(a.id)) this.mark(a, "done", null, when);
  }

  private agent(lead: Lead, event: HookEvent): Character {
    const id = event.agent_id ?? "";
    let agent = lead.subagents.find((a) => a.id === id);
    if (!agent) {
      const type = event.agent_type ?? "agent";
      agent = {
        id,
        name: `${type}-${this.nextNumber(`${lead.id}\0${type}`)}`,
        stage: "working",
        activity: null,
        step: null,
      };
      const known = this.tasks.get(`${lead.id}\0${id}`);
      if (known) agent.task = known.task;
      this.tasks.delete(`${lead.id}\0${id}`);
      lead.subagents.push(agent);
    }
    return agent;
  }

  /** Gives the subagent an Agent call's PostToolUse names that call's task, or keeps it for when the subagent is first heard. */
  private joinTask(event: HookEvent, sid: string): void {
    const launched = launchedTask(event);
    if (!launched) return;
    const sub = this.heardLead(sid).subagents.find((a) => a.id === launched.agentId);
    if (sub) sub.task = launched.task;
    else this.tasks.set(`${sid}\0${launched.agentId}`, { task: launched.task, at: Date.now() });
  }

  private nextNumber(key: string): number {
    const n = (this.agentCounts.get(key) ?? 0) + 1;
    this.agentCounts.set(key, n);
    return n;
  }
}
