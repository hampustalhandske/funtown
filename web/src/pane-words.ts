/** The words the What next pane says of a house above its rows. Pure: the page's clock is passed in. */
import type { House, Lead, Parcel } from "../../server/types.ts";
import { currentSpec } from "../../server/plan.ts";
import { DAY_MS, isOldPhase } from "../../server/recommended.ts";
import { CHECK_WORDS, fogWords, glanceOf } from "./glance.ts";
import { ageWords, oldDays } from "./phase-words.ts";
import { knownCurrent, planWords } from "./plan-words.ts";
import { characters, leftToTerminal } from "./urgency.ts";

/** A piece of a line: plain words, or words that link to `url`. */
export type Part = string | { words: string; url: string };

/** How old the newest fact about a house may be, in ms, before line 1 leaves it out. */
const LAST_MS = 7 * DAY_MS;

/**
 * The lead `house` waits on or works through: the first that asks (itself or a subagent) or is stuck, else the ones
 * working, else one whose ask is left to its terminal. `does` is what to say of it after its name; undefined with none.
 * The steward never asks, and neither does a turn that has only ended.
 */
function liveWords(house: House): { name: string; does: string; more: number } | undefined {
  const all = [...characters({ houses: [house] })];
  const nameOf = (id: string) => house.leads.find((l) => l.id === id)!.name;
  const waiting = all.filter(({ c }) => c.stage === "needs_you" && c.needs !== "turn ended");
  const mine = waiting.filter(({ c, lead, terminalOnly }) => !leftToTerminal(c, terminalOnly) && !house.leads.find((l) => l.id === lead)!.steward);
  const loud = mine.find(({ c }) => c.needs !== "stuck") ?? mine[0];
  if (loud) return { name: nameOf(loud.lead), does: loud.c.needs === "stuck" ? "is stuck" : "asks you", more: 0 };
  const working = house.leads.filter((l) => l.stage === "working");
  if (working.length > 0) return { name: working[0].name, does: "is working", more: working.length - 1 };
  const left = waiting.find(({ c, terminalOnly }) => leftToTerminal(c, terminalOnly));
  return left && { name: nameOf(left.lead), does: "waits in its terminal", more: 0 };
}

/** The newest merged PR, finished turn or ended session of `house` within `LAST_MS`; on a tie, the merge. */
function newestWords(house: House, now: number): Part[] | undefined {
  const facts: { at: number; words: () => Part[] }[] = [];
  const merge = house.lastMerged;
  if (merge) facts.push({ at: merge.at, words: () => ["Merged ", { words: `#${merge.number}`, url: merge.url }, ` ${merge.title}, ${ageWords(merge.at, now)}`] });
  const finished = (l: Lead): l is Lead & { since: number } => l.stage === "needs_you" && l.needs === "turn ended" && !l.steward && l.since !== undefined;
  for (const l of house.leads.filter(finished)) facts.push({ at: l.since, words: () => [`${l.name} finished ${ageWords(l.since, now)}`] });
  for (const s of house.ended ?? []) facts.push({ at: s.endedAt, words: () => [`${s.name} ended in its terminal ${ageWords(s.endedAt, now)}`] });
  // The sort is stable and the merge goes in first, so it wins a tie.
  const newest = facts.sort((a, b) => b.at - a.at)[0];
  return newest && now - newest.at <= LAST_MS ? newest.words() : undefined;
}

/** Whether the pane says anything of where `house` stands: it has a phase, a plan or a next step. */
export const hasStanding = (house: House): boolean => Boolean(house.phase || house.plan || house.next);

/** Line 1, what last happened in `house`, or undefined with nothing to say. */
export function lastWords(house: House, now: number): Part[] | undefined {
  if (!hasStanding(house)) return undefined;
  const live = liveWords(house);
  if (!live) return newestWords(house, now);
  return [live.more > 0 ? `${live.name} and ${live.more} more are working` : `${live.name} ${live.does}`];
}

/** A piece of line 2: plain words, or a name from the phase file, which the page isolates so it can't reorder what is beside it. */
export type Named = string | { name: string };

/** Line 2, where the plan of `house` stands: the plan line, else its phase with the summary or note; `old` as the file is. */
export function planLineWords(house: House, now: number): { words: Named[]; old: boolean } | undefined {
  const { plan, phase } = house;
  if (plan) {
    const line = planWords(plan, now);
    // A line with a state names a spec, at the end of its text.
    const spec = line.state ? plan.specs[knownCurrent(plan)!].name : undefined;
    const rest = `${line.state ? ` · ${line.state}` : ""}${line.tail}`;
    const words = spec === undefined ? [` ${line.text}${rest}`] : [` ${line.text.slice(0, -spec.length)}`, { name: spec }, rest];
    return { words: [{ name: line.name }, ...words], old: isOldPhase(plan.at, now) };
  }
  if (!phase) return undefined;
  const old = isOldPhase(phase.at, now);
  const about = phase.summary || phase.note;
  return { words: [`${phase.phase}${about ? ` · ${about}` : ""}${old ? ` · old: ${oldDays(phase.at, now)} days` : ""}`], old };
}

/** What the pane says of a phase file older than the merge of the PR `number`, merged `when`; `says` is the state it still gives the spec, if that is said. */
export const behindWords = (number: number, when: string, says?: string): string =>
  `#${number} merged ${when}, and the phase file hasn't caught up${says === undefined ? "" : `: it still says ${says}`}. It moves when a session starts here or main is pulled.`;

/** What the Recommended section says of a plan with no next step: the sentence, its open PRs to press and how many are left out. */
export type NoStep = { words: string; prs: { number: number; words: string }[]; more: number };

/** The most open PRs the section lists. */
const MAX_PRS = 3;

const sentence = (words: string, open: Parcel[] = []): NoStep => ({
  words,
  prs: open.slice(0, MAX_PRS).map((p) => ({ number: p.number, words: `#${p.number} ${p.title}${p.draft ? ", draft" : ""}, ${CHECK_WORDS[p.checks]}` })),
  more: Math.max(0, open.length - MAX_PRS),
});

/** Why `house`, with a plan and no next step, has none: the first sentence that holds. Undefined with no plan or with a next step. */
export function noStepWords(house: House, now: number): NoStep | undefined {
  const { plan, next, lastMerged, parcels } = house;
  if (!plan || next) return undefined;
  const at = currentSpec(plan);
  const spec = at === undefined ? undefined : plan.specs[at];
  const name = spec?.name;
  const state = spec?.state;
  const stateWords = planWords(plan, now).state;
  if (state === "building") {
    const live = liveWords(house);
    if (live) return sentence(`${name} is being built: ${live.name} ${live.does}.`);
  }
  if ((state === "building" || state === "review") && lastMerged && lastMerged.at > plan.at && parcels?.length === 0) {
    return sentence(behindWords(lastMerged.number, ageWords(lastMerged.at, now), stateWords));
  }
  if (isOldPhase(plan.at, now)) return sentence(`The phase file is ${oldDays(plan.at, now)} days old and names no next step.`);
  if (state === "review") {
    const { red, waiting, fog } = glanceOf(house, now);
    // The ones that need the user first; the rest stay as GitHub lists them, the newest first.
    const rank = (p: Parcel) => (red.includes(p) ? 0 : waiting.includes(p) ? 1 : 2);
    const open = [...(parcels ?? [])].sort((a, b) => rank(a) - rank(b));
    if (waiting.length > 0) return sentence(`${name}: its PR waits for you.`, open);
    if (open.length > 0) return sentence(`${name}: its PR is open.`, open);
    const says = `The phase file says ${name}'s PR is open`;
    return sentence(!fog && parcels ? `${says}, but GitHub lists no open PR of yours here.` : `${says}. ${fogWords(house)}.`);
  }
  if (state === "building") return sentence(`The phase file says ${name} is being built, but no lead works here.`);
  if (!spec) return sentence("The plan is done, and the phase file names no next step.");
  return sentence(`The phase file names no next step for "${name}" (${stateWords ?? "state unknown"}).`);
}
