import type { Next, Plan } from "./plan.ts";

/** Where a subagent works in the house's room: the five stations a phase file's `stations` map may name. */
export const STATIONS = ["bench", "test-bench", "bookshelf", "inspection", "planning"] as const;
export type Station = (typeof STATIONS)[number];
/**
 * The start of the activity a lead shows when its turn has ended with subagents still out, followed by their count
 * ("waiting on 2 agents"). The server builds the text from it and the page reads it, so the two cannot drift.
 */
export const WAITING_ON = "waiting on ";
export type Stage = "working" | "needs_you" | "done";
/** A model a start may name, as `claude --model` and `CLAUDE_CODE_SUBAGENT_MODEL` take it; no model means Claude Code's own choice ("Standard"). */
export const MODELS = ["opus", "sonnet", "haiku"] as const;
export type Model = (typeof MODELS)[number];
export type Character = {
  id: string;
  name: string;
  stage: Stage;
  activity: string | null;
  step: string | null;
  needs?: string;
  /** Date.now() (server or hook clock) when it began waiting; set while stage is needs_you. */
  since?: number;
  /** Why it is stuck, when needs is "stuck": "rate limit", "server error", "loop: Bash: npm test", ... */
  reason?: string;
  /** `at` of its newest letter; absent when it has none. */
  letter?: number;
  /** A subagent's SubagentStart agent_type; absent for leads and untyped agents. */
  role?: string;
  /** Labels from the phase file for this role or name; absent when none. */
  tags?: string[];
  /** A subagent's: the kind of its last Edit, Write, MultiEdit or NotebookEdit; absent until its first edit and for a lead. */
  edit?: "test" | "code";
  /** A subagent's: the station its phase file's `stations` map gives its name, else its agent type, else that type's last part after a `:`; absent when none matches and for a lead. */
  station?: Station;
  /**
   * A subagent's: what the Agent call that started it was sent to do, from that call's PostToolUse (whose
   * `tool_response.agentId` names it): `description` on one line (each run of spaces, control or format characters one
   * space), cut at 80 characters with an ellipsis, and `model` only when the call names one as one short word (letters,
   * digits, `_ . -`, at most 40), as written. Never the prompt. Absent until that PostToolUse and for a lead.
   */
  task?: { description: string; model?: string };
};
/** A lead's end-of-turn message or a subagent's result. */
export type Letter = {
  /** Server-made, unique across restarts. */
  id: string;
  /** The writer's character id: the lead's session id or the subagent's agent id. */
  from: string;
  /** The writer's name when it was written. */
  name: string;
  /** `last_assistant_message` as sent (Markdown); over 65,536 characters (UTF-16 units) it is cut, never inside a surrogate pair, and ends with "…". */
  text: string;
  /** The event's `funtown.at`, or the server's Date.now() when absent. */
  at: number;
};
/** One line of the journal file. */
export type JournalEntry =
  | { kind: "letter"; at: number; cwd: string; lead: string; letter: Letter }
  | { kind: "stuck"; at: number; cwd: string; lead: string; who: string; name: string; reason: string }
  | { kind: "steward"; at: number; shortId: string }
  | { kind: "review"; at: number; cwd: string; pr: number; head: string }
  | { kind: "reviewed"; at: number; pr: number; head: string; letter: string };
/** What the morning view shows from the journal. */
export type Morning = {
  since: number;
  /** One per house with entries at or after `since`, newest entry first. */
  projects: {
    /** basename of the house's cwd */
    project: string;
    /** The house's folder: the added project's, or the entry's own when no added project holds it. */
    cwd: string;
    /** Per lead, its newest letter of its own (from === lead) in the window; newest first. */
    done: (Letter & { lead: string })[];
    /** Newest first. */
    stuck: { at: number; lead: string; who: string; name: string; reason: string }[];
  }[];
};
export type Lead = Character & {
  /** The session's own folder as `claude agents --json` gives it: the house's folder, a run's worktree or a subfolder. */
  cwd: string;
  tty: string | null;
  termProgram: string | null;
  /**
   * Where a terminal lead's session waits: `app` the terminal's display name, `tab` whether it should have a
   * tab Jump can go to (Apple Terminal with a hook tty of the form `ttysN`; Jump asks the session's process for the tab
   * at the click, so it may still only bring the app forward); null for an app Funtown doesn't know. Set on the
   * State's leads only; absent on a background lead.
   */
  terminal?: { app: string; tab: boolean } | null;
  subagents: Character[];
  kind: "terminal" | "background";
  /** The id `claude attach` takes; null for a terminal session. */
  shortId: string | null;
  /** Files this run and another listed run both touched; absent when none. */
  overlaps?: { file: string; with: string; withName: string }[];
  /** True on a terminal lead the user marked terminal-only; absent otherwise and on every background lead. */
  terminalOnly?: true;
  /** True on the listed session the steward module tracks as the steward; absent on every other lead. */
  steward?: true;
  /**
   * The lead's own phase file, in the house phase's shape: the nearest `.claude/phase.json` from its `cwd` up to its repo top
   * (the house folder when no folder holds `.git`). Present only while fresh: a linked worktree's file always, any other file
   * only when written after the session started.
   */
  phase?: NonNullable<House["phase"]>;
  /** True while the newest of the session's events (its own or a subagent's) that carries a `permission_mode` says "plan"; absent otherwise and after a restart until such an event. */
  plan?: true;
  /**
   * What the start that gave this session said: the recipe's label and the models chosen (absent = Standard). Only on a session
   * started through `POST /runs` with a `recipe`; kept in memory, so it is gone once the session leaves the list and after a restart.
   */
  started?: { recipe: string; model?: Model; agentsModel?: Model };
};
/** An open pull request of a house's project. */
export type Parcel = {
  number: number;
  title: string;
  url: string;
  draft: boolean;
  /** The state of its checks as gh reads them: red (any failed), else running (any running), else green (all settled); none when it has no checks. */
  checks: "red" | "running" | "green" | "none";
  /** When its earliest failed check finished, in ms; only on a red parcel, and only when a failed check carries a time. */
  redAt?: number;
  /** The steward's review of the current head commit; absent for a draft or with reviews off. "idle": not asked for. */
  review?: {
    state: "idle" | "queued" | "reviewing" | "ready";
    /** The steward's session id once it is listed. */
    steward?: string;
    /** The review letter's id, when ready. */
    letter?: string;
  };
};
/** A merged PR as a house shows it: its title on one line of at most 200 characters, `at` when it merged (ms). */
export type LastMerged = { number: number; title: string; url: string; at: number };
export type House = {
  project: string;
  /** The added project's folder, or the folder itself when no added project holds it (the steward's). */
  cwd: string;
  leads: Lead[];
  /** From .claude/phase.json; absent when there is none or it is unreadable. */
  phase?: {
    phase: string;
    note?: string;
    steps?: string[];
    goal?: string;
    spec?: string;
    /** One plain line on where the project stands. */
    summary?: string;
    /** Ticket counts, each a whole number of 0 or more; only the counts the file gave. */
    tickets?: { open?: number; blocked?: number; done?: number };
    /** The newest parked idea. */
    parked?: { newest: string };
    /** When the shown file was last written (ms). */
    at: number;
  };
  /** The plan the house folder's own phase file names; absent when it names none. */
  plan?: Plan;
  /** The next step that same file names; absent when it names none. */
  next?: Next;
  /**
   * There while the next step's label matches a recipe of the recipes file, also when its file is old. `started` is when that
   * same step was last started from the page (ms), while it still counts as started (`startedAt`); `starting` while a start of
   * the recommended row waits for `claude`.
   */
  recommended?: { started?: number; starting?: true };
  /** Open PRs, newest number first; absent until the first gh list succeeds. `[]` for a folder with no GitHub repo. */
  parcels?: Parcel[];
  /** When its PR list last worked, or gh said there is no GitHub repo here (server clock, ms); absent until the first, and always absent on the steward's house, which is never polled. */
  parcelsAt?: number;
  /** PRs merged in this house's repo, each counted once by link, from its last good read (a failed read keeps it); 0 when it has no GitHub repo; absent until the first read, and always absent on the steward's house. */
  merged?: number;
  /** The merged PR with the latest merge time in that read; absent with no merged PR, before the first read, when gh gave no number or title for it, and on the steward's house. */
  lastMerged?: LastMerged;
  /** True when the user added this folder in the app (it stays with no sessions). */
  added?: boolean;
  /** True once a session has been listed here since the server started. */
  seen?: boolean;
  /** Its terminal sessions that left the list less than 12 h ago (see `EndedSessions`), newest first; absent when none. */
  ended?: EndedSession[];
};
/** A terminal session that left the list: its name as shown, its own folder, when the list first lacked it (server clock, ms) and its newest letter's `at`. */
export type EndedSession = { sessionId: string; name: string; cwd: string; endedAt: number; letter?: number };
/** How much a decision can cost if it goes wrong; `unstated` is shown as "not stated". */
export type Level = "low" | "medium" | "high" | "unstated";
/** A card's severity: where the level came from (`rule` Funtown's permission rule, `agent` a header word or a plan's "How serious" line, `kind` a plan's default) and why, in one line. */
export type Severity = { level: Level; reason: string; source: "rule" | "agent" | "kind" };
/** What one question of a question card carries: the agent's level for it and the index of its recommended option, or null. */
export type QuestionRating = { level: Level; pick: number | null };
/** The modes a plan's approval can put the session back in; `bypassPermissions` is never restored. */
export const RESTORABLE = ["default", "auto", "acceptEdits", "dontAsk"] as const;
export type Restorable = (typeof RESTORABLE)[number];
/** The tools whose call is an ask, by the card kind it makes. */
export const ASKS = new Map<string, "question" | "plan">([["AskUserQuestion", "question"], ["ExitPlanMode", "plan"]]);
/** The card kind of a PermissionRequest of `tool`: an ask's, else a permission. */
export const askKindOf = (tool: string | undefined): Card["kind"] => ASKS.get(tool ?? "") ?? "permission";

/** A held request waiting for the user's answer. */
export type Card = {
  /** Server-made, unique per start. */
  id: string;
  /** The session_id of the lead it came from. */
  lead: string;
  /** The agent_id when a subagent asks, else null. */
  agent: string | null;
  kind: "permission" | "question" | "plan";
  tool: string;
  /** The tool_input as sent. */
  input: Record<string, unknown>;
  /** The hook payload's cwd. */
  cwd: string;
  /** On a permission card: the payload's `permission_suggestions` as sent, when it carries a list. */
  suggestions?: unknown[];
  /** On a plan card: the mode (`default`, `auto`, `acceptEdits` or `dontAsk`) the session had before plan mode, which approving sets again; absent when it is unknown or `bypassPermissions`. */
  restores?: Restorable;
  /** The hook's `funtown.at`. */
  at: number;
  /** How serious the card is; on a question card, the several-questions rule over `questions`. */
  severity: Severity;
  /** On a question card only: one entry per question of `input.questions`, in order. */
  questions?: QuestionRating[];
  /** The steward's word on this card; absent when words are off and on the steward's own cards. */
  word?: Word;
};
/**
 * The steward's word on a card: "idle" until asked, "writing" once pasted, "ready" with her letter's id, "failed" with
 * why in plain words (`reason`). A reply that came back incomplete fails with its `letter` too, shown as she wrote it. A
 * ready word on a question or plan card has `picks`: one entry per question in order (a plan has one), each the option
 * indexes her Pick part names or null when it names none; a permission card's word has none.
 */
export type Word = { state: "idle" | "queued" | "writing" | "ready" | "failed"; letter?: string; reason?: string; picks?: (number[] | null)[] };
/** One usage window as Claude Code reports it: the share of it left (0 to 100), when it resets and when Funtown read it (all ms). */
export type UsageWindow = { left: number; resetsAt: number; at: number };
/**
 * The numbers the stats panel shows. `prs.today`, `prs.total` and `prs.at` are all present or all absent: they come once
 * every polled house's merged PRs have been read, `at` being the oldest house's last good read. `prs.error` is the first
 * house whose last try failed, as "<project>: <first line of gh's error>". A window is absent until first read.
 */
export type Stats = {
  prs: { today?: number; total?: number; at?: number; error?: string };
  usage: { fiveHour?: UsageWindow; sevenDay?: UsageWindow };
};
/**
 * A shown card that closed in the last 60 s. `by` is who closed it, as the answers log has it, except that a hook
 * that ended is `dropped` at once and stays so. `answers` are the string answers of a question closed by its own
 * PostToolUse, for the card's own question texts; absent when none. `at` is the closing event's own time, as its hook
 * gave it, or with no event (an answer in Funtown, a hook that ended, a session that left or was marked) when the server
 * closed it. `terminal-only`: its session was marked, and the ask still waits in its terminal.
 */
export type Closed = { card: string; by: "funtown" | "terminal" | "elsewhere" | "dropped" | "terminal-only"; answers?: Record<string, string>; at: number };
export type Town = {
  houses: House[];
  /** The open cards of listed leads, oldest first. */
  cards: Card[];
  /** The shown cards closed in the last 60 s, oldest first; absent when none. Memory only. */
  closed?: Closed[];
  /** When this server started (Date.now()); a page that sees it change holds a stale token. */
  started: number;
  /** The installed Claude Code's version, and one line per feature that won't work with it. */
  claude: { version: string | null; problems: string[] };
  /** The id of the avatar the user chose for the king; absent when none is chosen. */
  avatar?: string;
  /** When `claude agents --json` last worked (the server's clock, ms); absent until the first, kept on a failed list. */
  listedAt?: number;
  /** The stats panel's numbers; always present. */
  stats: Stats;
};
