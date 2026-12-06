import type { House } from "../../../server/types.ts";
import { CHECK_WORDS } from "../glance.ts";
import { ageWords, cutPhaseText, isOldPhase, oldDays } from "../phase-words.ts";

/** The pressed board's words in three columns, and the old file's band across them (null unless the file is old). */
export type Words = { left: string[]; middle: string[]; right: string[]; band: string | null };

/** What the left column says of a house with no phase file. */
export const NO_FILE = "No phase file. Funtown shows what one says; any agent or workflow can write .claude/phase.json.";
/** The most open PRs the right column names one by one. */
const MAX_PRS = 6;

/**
 * The words the pressed board shows for `house` at the page's clock `now`, which are also the board's lines in the page's
 * accessible list. Left: the project, the step ("Build, step 6 of 8", or the phase alone when it isn't among the steps), the
 * spec, the summary (else the note) and the file's age. Middle: the ticket counts. Right: the open PRs, the merged count and
 * the newest parked idea. The file's text and PR titles are cut at 200 characters. Pure.
 */
export function pressWords(house: House, now: number): Words {
  const prs = [...(house.parcels ?? [])].sort((a, b) => b.number - a.number);
  const right = [
    "PRs",
    ...prs.slice(0, MAX_PRS).map((p) => `#${p.number} ${cutPhaseText(p.title)}, ${CHECK_WORDS[p.checks]}${p.draft ? ", draft" : ""}`),
    ...(prs.length > MAX_PRS ? [`and ${prs.length - MAX_PRS} more`] : []),
    house.merged === undefined ? "merged: not read yet" : `${house.merged} merged`,
  ];
  const phase = house.phase;
  if (!phase) return { left: [house.project, NO_FILE], middle: [], right, band: null };

  const step = phase.steps?.indexOf(phase.phase) ?? -1;
  const text = phase.summary || phase.note;
  const tickets = phase.tickets;
  return {
    left: [
      house.project,
      cutPhaseText(step < 0 ? phase.phase : `${phase.phase}, step ${step + 1} of ${phase.steps!.length}`),
      ...(phase.spec ? [`Spec: ${cutPhaseText(phase.spec)}`] : []),
      ...(text ? [cutPhaseText(text)] : []),
      `Written ${ageWords(phase.at, now)}`,
    ],
    middle: tickets
      ? ["Tickets", `${tickets.done ?? 0} done`, `${tickets.open ?? 0} open`, `${tickets.blocked ?? 0} blocked`]
      : ["No ticket counts in the phase file."],
    right: [...right, ...(phase.parked ? ["Newest parked idea", cutPhaseText(phase.parked.newest)] : [])],
    band: isOldPhase(phase.at, now)
      ? `Not written since ${new Date(phase.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })} (${oldDays(phase.at, now)} days). It may no longer be true.`
      : null,
  };
}
