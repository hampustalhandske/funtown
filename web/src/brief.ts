import { planTop, RECOMMENDED, standing } from "../../server/brief-parts.ts";
import type { Card, Closed, House, Level } from "../../server/types.ts";

/**
 * Each severity level's word, its weight (marks filled of three) and its colour: the one place the card reads them,
 * so a level never shows by colour alone.
 */
export const SEVERITY: Record<Level, { word: string; marks: number; colour: string }> = {
  low: { word: "Low", marks: 1, colour: "#5f7f5a" },
  medium: { word: "Medium", marks: 2, colour: "#a8761b" },
  high: { word: "High", marks: 3, colour: "#9c3434" },
  unstated: { word: "Not stated", marks: 0, colour: "#7c7580" },
};

/** A heavy card (high or not stated) opens its stakes, shows every consequence uncut and names its act. */
export const isHeavy = (level: Level) => level === "high" || level === "unstated";

/** The first line of a heavy card's stakes box: why it is heavy. */
export function stakesOf({ level, reason, source }: Card["severity"]): string {
  if (level === "unstated") return "The agent didn't say how serious this is. Read it as a high one.";
  return source === "agent" ? "The agent marked this high." : `High: ${reason.replace(/^Funtown's rule: /, "")}.`;
}

/**
 * The agent's own words for a heavy card's stakes box: each question at the card's level as "header · question", Bash's
 * description, or the plan's own How serious line; none when the agent wrote none.
 */
export function wordsOf(card: Card, questions: { question: string; header?: string }[]): string[] {
  if (card.kind === "question") {
    return questions.filter((_, i) => card.questions?.[i]?.level === card.severity.level).map((q) => [q.header, q.question].filter(Boolean).join(" · "));
  }
  if (card.kind === "plan") return typeof card.input.plan === "string" ? planTop(card.input.plan).filter((t) => t.label === "how serious").map((t) => t.line.trim()) : [];
  const { description } = card.input;
  return typeof description === "string" && description.trim() ? [description] : [];
}

/** A question's topic: its header without the leading level word the severity was read from. */
export const topicOf = (header: unknown) => (typeof header === "string" ? header.replace(/^(low|medium|high)(:\s*|\s+|$)/, "") : "");

/** An option's label as the card shows it: without " (Recommended)", which the "Agent's pick" ribbon says. */
export const shownLabel = (label: string) => (label.endsWith(RECOMMENDED) ? label.slice(0, -RECOMMENDED.length) : label);

/**
 * The foot of a card something else closed, from the State's `closed` entry: its words, whether the box is green (an
 * answer was given somewhere) or plain (nothing was answered), and, for a card of several questions, each one's answer
 * (undefined for one the entry has none for) to be listed under the words. A card the mark closed is plain too: it says the
 * answer is given in the terminal, where the dialog still waits. `where` is the terminal session's app, or
 * "the terminal" for an app Funtown doesn't know; absent for a lead, a run or the Queen. With `unheard` (this page sent an
 * answer and got no reply) a close in Funtown isn't put on another page. Answers show without " (Recommended)".
 */
export function closedFoot(closed: Pick<Closed, "by" | "answers">, kind: Card["kind"], questions: { question: string }[], where?: string, unheard = false): { words: string; green: boolean; answers?: (string | undefined)[] } {
  const at = where ? ` in ${where}` : "";
  if (closed.by === "terminal-only") return { words: `Left to ${where ?? "the terminal"}: its answer is given there.`, green: false };
  if (closed.by === "funtown") return { words: unheard ? "Answered in Funtown." : "Answered on another Funtown page.", green: true };
  if (closed.by === "dropped") {
    return { words: kind === "permission" ? `Closed${at}, not allowed (No, Esc, or the session ended).` : `Closed${at} without an answer (Esc, or the session ended).`, green: false };
  }
  const head = closed.by === "terminal" && where ? `Answered in ${where}` : "Answered elsewhere";
  const answers = questions.map((q) => closed.answers?.[q.question]?.split(", ").map(shownLabel).join(", "));
  const given = answers.filter((a) => a !== undefined);
  if (given.length === 0) return { words: `${head}.`, green: true };
  return questions.length === 1 ? { words: `${head}: ${given[0]}`, green: true } : { words: `${head}:`, green: true, answers };
}

/** The closed foot's added line when the user's own answer was on its way: that it was not sent, and why (what came first, or the terminal-only mark); `by` and `where` as for `closedFoot`. */
export function unsentWords(by: Closed["by"], where?: string): string {
  if (by === "terminal-only") return "Your answer here was not sent: the session is terminal-only now.";
  const first = by === "dropped" ? "the dialog closed first" : by === "terminal" && where ? "the terminal's came first" : "another came first";
  return `Your answer here was not sent: ${first}.`;
}

/** Where the project stands, from its phase file: the goal, "<phase>, step n of m" and the spec; null without a phase file. */
export function goalOf(phase: House["phase"]): { goal?: string; where: string; spec?: string } | null {
  return phase ? { goal: phase.goal, where: standing(phase), spec: phase.spec } : null;
}

/** The input fields a permission names its subject by, in the order tried. */
const SUBJECTS = ["file_path", "notebook_path", "path", "url", "pattern"];

/**
 * The ask in one line: a question's text (or how many questions), "Approve the plan", or a permission's own
 * description, else "<Tool> <path>" with the path inside the card's folder made relative to it.
 */
export function askOf(card: Card, questions: { question: string }[]): string {
  if (card.kind === "plan") return "Approve the plan";
  if (card.kind === "question") return questions.length === 1 ? questions[0].question : `${questions.length} questions`;
  const { description } = card.input;
  if (typeof description === "string" && description.trim()) return description;
  const subject = SUBJECTS.map((key) => card.input[key]).find((v): v is string => typeof v === "string");
  if (subject === undefined) return card.tool === "Bash" ? "Run a Bash command" : `Use ${card.tool}`;
  return `${card.tool} ${subject.startsWith(`${card.cwd}/`) ? subject.slice(card.cwd.length + 1) : subject}`;
}

/**
 * The lines under her word about her picks: that they are marked on the options with a purple ribbon, or for each
 * question that matched nothing (her text named no option, or two on a single choice) that it isn't marked (`picks` as the State's `word.picks`, absent for none).
 * A card of one question gets the singular lines.
 */
export function pickLines(picks: (number[] | null)[] | undefined): string[] {
  if (!picks?.length) return [];
  const one = picks.length === 1;
  const missed = picks.flatMap((p, i) => (p === null ? [i + 1] : []));
  if (missed.length === 0) return [one ? "Her pick is marked on its option with a purple ribbon." : "Her picks are marked on the options with a purple ribbon."];
  return missed.map((n) => (one ? "Her pick isn't marked: read her word." : `Her pick for question ${n} isn't marked: read her word.`));
}
