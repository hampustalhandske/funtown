import type { House, Parcel } from "../../../server/types.ts";
import { oneLine } from "../../../server/one-line.ts";
import { CHECK_WORDS } from "../glance.ts";
import { isOldPhase } from "../../../server/recommended.ts";
import { ageWords, givenCounts, oldDays, type TicketState } from "../phase-words.ts";

/**
 * One line of the pressed board's words, by what it is: the painter styles a row by its `kind`, and the accessible list reads
 * its `text`, so both read the same rows. A PR row also carries its parts, so the painter can cut the title alone.
 */
export type Row =
  | { kind: "project" | "step" | "spec" | "summary" | "age" | "no-file" | "heading" | "no-counts" | "more" | "merged" | "parked-heading" | "parked"; text: string }
  | { kind: "count"; text: string; state: TicketState; n: number }
  | { kind: "pr"; text: string; number: number; title: string; tail: string; checks: Parcel["checks"] };

/**
 * The pressed board's words: each stop's name with its state ("Build, now"), the old file's band across the words (null
 * unless the file is old), and three columns of rows.
 */
export type Words = { stops: string[]; band: string | null; left: Row[]; middle: Row[]; right: Row[] };

/** What the left column says of a house with no phase, plan or next step. */
export const NO_FILE = "No phase file. Funtown shows what one says; any agent or workflow can write .claude/phase.json.";
/** The most characters of a PR's title a row shows. */
const MAX_TITLE = 200;
/** The most open PRs the right column names one by one. */
const MAX_PRS = 6;

/** `house`'s open PRs, newest number first. */
export const openPrs = (house: House): Parcel[] => [...(house.parcels ?? [])].sort((a, b) => b.number - a.number);

/** The board's lines in the page's accessible list, in the order the pressed board shows them: the stops, the band, then each column. */
export const linesOf = ({ stops, band, left, middle, right }: Words): string[] => [
  ...stops,
  ...(band === null ? [] : [band]),
  ...[...left, ...middle, ...right].map((row) => row.text),
];

/** An open PR's row: its number, its title on one line, cut at 200 characters, then its checks and "draft" when it is one. */
function prRow(p: Parcel): Row {
  const [title, tail] = [oneLine(p.title, MAX_TITLE), `, ${CHECK_WORDS[p.checks]}${p.draft ? ", draft" : ""}`];
  return { kind: "pr", text: `#${p.number} ${title}${tail}`, number: p.number, title, tail, checks: p.checks };
}

/**
 * The words the pressed board shows for `house` at the page's clock `now`, with `stops` the trail's stops, which are also the
 * board's lines in the page's accessible list. Left: the project, the step ("Build, step 6 of 8", or the phase alone when it
 * isn't among the steps), the spec, the summary (else the note) and the file's age. Middle: the ticket counts the file gives.
 * Right: the open PRs, the merged count and the newest parked idea. PR titles are cut at 200 characters;
 * the file's texts come from the server cut already. Pure.
 */
export function pressWords(house: House, now: number, stops: { label: string; state: string }[]): Words {
  const prs = openPrs(house);
  const right: Row[] = [
    { kind: "heading", text: "PRs" },
    ...prs.slice(0, MAX_PRS).map(prRow),
    ...(prs.length > MAX_PRS ? [{ kind: "more" as const, text: `and ${prs.length - MAX_PRS} more` }] : []),
    { kind: "merged", text: house.merged === undefined ? "merged: not read yet" : `${house.merged} merged` },
  ];
  const phase = house.phase;
  if (!phase) {
    const nothing: Row[] = house.plan || house.next ? [] : [{ kind: "no-file", text: NO_FILE }];
    return { stops: [], band: null, left: [{ kind: "project", text: house.project }, ...nothing], middle: [], right };
  }

  const step = phase.steps?.indexOf(phase.phase) ?? -1;
  const text = phase.summary || phase.note;
  const tickets = phase.tickets;
  return {
    stops: stops.map((s) => `${s.label}, ${s.state}`),
    band: isOldPhase(phase.at, now)
      ? `Not written since ${new Date(phase.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })} (${oldDays(phase.at, now)} days). It may no longer be true.`
      : null,
    left: [
      { kind: "project", text: house.project },
      { kind: "step", text: step < 0 ? phase.phase : `${phase.phase}, step ${step + 1} of ${phase.steps!.length}` },
      ...(phase.spec ? [{ kind: "spec" as const, text: `Spec: ${phase.spec}` }] : []),
      ...(text ? [{ kind: "summary" as const, text }] : []),
      { kind: "age", text: `Written ${ageWords(phase.at, now)}` },
    ],
    middle: tickets
      ? [{ kind: "heading", text: "Tickets" }, ...givenCounts(tickets).map(({ state, n }): Row => ({ kind: "count", text: `${n} ${state}`, state, n }))]
      : [{ kind: "no-counts", text: "No ticket counts in the phase file." }],
    right: [...right, ...(phase.parked ? [{ kind: "parked-heading" as const, text: "Newest parked idea" }, { kind: "parked" as const, text: phase.parked.newest }] : [])],
  };
}
