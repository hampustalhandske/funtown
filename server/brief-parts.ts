/**
 * The parts of a decision brief the server and the page both read: the mark of the agent's pick, the Queen's pick read
 * from her word, a plan's own top lines and where a project stands in its steps. No Node imports, so the page bundles it
 * too.
 */
import type { Card } from "./types.ts";

/** The end of the label of the option the agent recommends. */
export const RECOMMENDED = " (Recommended)";

/** How many of a plan's first lines are read for its top lines. */
const PLAN_LINES = 10;
/** A plan's top line: Goal, What changes or How serious after any Markdown marks, then a colon and what it says. */
const TOP_LINE = /^[\s#>*_-]*(goal|what changes|how serious)[*_\s]*:[*_\s]*(.*)$/i;

/** A plan's own top lines (Goal, What changes, How serious) among its first lines: each as written, its label in lower case and what it says. */
export function planTop(plan: string): { line: string; label: string; said: string }[] {
  return plan.split("\n", PLAN_LINES).flatMap((line) => {
    const top = TOP_LINE.exec(line);
    return top ? [{ line, label: top[1].toLowerCase(), said: top[2] }] : [];
  });
}

/** Where a project stands: its phase, with "step n of m" when the phase is one of its steps. */
export function standing({ phase, steps }: { phase: string; steps?: string[] }): string {
  const at = steps?.indexOf(phase) ?? -1;
  return at < 0 ? phase : `${phase}, step ${at + 1} of ${steps!.length}`;
}

/** What a plan card offers, in the order its tiles show them. */
export const PLAN_LABELS = ["Approve", "Keep planning"];

/** `text` without the spaces, quotes and backticks around it and a final full stop, in lower case, so two spellings of a label compare equal. */
const bare = (text: string) => text.replace(/^[\s"'`\u2018\u2019\u201c\u201d]+|[\s"'`\u2018\u2019\u201c\u201d.]+$/g, "").toLowerCase();
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The options of one question that `said` names, as indexes into `labels` (the option labels as the card shows them).
 * A single choice is the one label `said` equals once the marks around it are trimmed; failing that the one label it
 * holds whole, not inside a longer word and not only as part of a longer label it also holds. A multi-select question
 * takes every label held whole. Two single-choice matches or none give null: a wrong mark is worse than none.
 */
function named(labels: string[], said: string, multi: boolean): number[] | null {
  const plain = labels.map((label) => bare(label.endsWith(RECOMMENDED) ? label.slice(0, -RECOMMENDED.length) : label));
  const text = said.toLowerCase();
  const exact = plain.flatMap((label, i) => (label !== "" && label === bare(said) ? [i] : []));
  if (!multi && exact.length > 0) return exact.length === 1 ? exact : null;
  // Where each label stands whole in the text, then only those not sitting inside another label's stretch.
  const spans = plain.flatMap((label, i) =>
    label === "" ? [] : [...text.matchAll(new RegExp(`(?<!\\p{L})${escaped(label)}(?!\\p{L})`, "gu"))].map((m) => ({ i, from: m.index, to: m.index + label.length })),
  );
  const held = new Set(spans.filter((a) => !spans.some((b) => b.i !== a.i && b.from <= a.from && a.to <= b.to && b.to - b.from > a.to - a.from)).map((a) => a.i));
  if (multi) return held.size ? [...held].sort((a, b) => a - b) : null;
  return held.size === 1 ? [...held] : null;
}

/** A line that starts her Pick part: "Pick:" after any list number, quote or Markdown marks, with the marks after it. */
const PICK = /^[\s>*_-]*(?:\d+\.\s*)?[*_]*Pick[*_]*:[*_]*/gm;

/**
 * The options the Queen's word `text` picks on `card`: one entry per question in order (a plan has one), each the
 * matched option indexes or null; undefined for a permission card. Her pick is the part after the last line that starts
 * with `Pick:` (her reply ends with her own three parts, so an earlier one is quoted) up to `Why:`.
 * On a card of several questions each question's text is its own `Q<n>:` line and a question with none gets null; else
 * it is the whole part.
 */
export function picksOf(card: Pick<Card, "kind" | "input">, text: string): (number[] | null)[] | undefined {
  if (card.kind === "permission") return undefined;
  const asked = card.kind === "plan" || !Array.isArray(card.input.questions) ? undefined : (card.input.questions as { multiSelect?: boolean; options?: { label?: unknown }[] }[]);
  const questions = asked
    ? asked.map((q) => ({ multi: q.multiSelect === true, labels: (q.options ?? []).map((o) => (typeof o?.label === "string" ? o.label : "")) }))
    : [{ multi: false, labels: PLAN_LABELS }];
  const from = [...text.matchAll(PICK)].at(-1);
  if (from === undefined) return questions.map(() => null);
  const rest = text.slice(from.index + from[0].length);
  const why = rest.indexOf("Why:");
  const part = why < 0 ? rest : rest.slice(0, why);
  if (questions.length === 1) return [named(questions[0].labels, part, questions[0].multi)];
  const lines = new Map<number, string>();
  for (const line of part.split("\n")) {
    const q = /^[\s>*_-]*Q(\d+)[*_\s]*:\s*(.*)$/.exec(line);
    if (q && !lines.has(Number(q[1]))) lines.set(Number(q[1]), q[2]);
  }
  return questions.map((q, i) => (lines.has(i + 1) ? named(q.labels, lines.get(i + 1)!, q.multi) : null));
}
