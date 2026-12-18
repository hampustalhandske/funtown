import type { Lead } from "../../server/types.ts";

/** How long after its 201 a session may take to be listed before the note says it didn't appear. */
const APPEAR_MS = 30_000;
/** How long a ready note stands. */
const READY_MS = 30_000;

/** What the words about a start add while keys are kept for it. */
export const KEPT_WORDS = " What you type goes to it.";

/** One start from this page, from the click until nothing is left to say about it. The page keeps them in the order of the clicks. */
export type Start = {
  /** The page's own number for it, which its note carries too. */
  key: number;
  /** A new lead, a run, or an ended terminal session continued here as a lead (Continue here). */
  kind: "lead" | "run" | "continue";
  /** For a continue: the session's full id, whose panels (the ended one, then the lead's) never count as moving on, and its name as the notes say it. */
  session?: string;
  name?: string;
  /** Whether the keyboard made the start, so that the user may already be typing to the lead. */
  byKey: boolean;
  /** What the user has typed for the new lead since the click, key by key as a terminal gives it. Taken away by `endKeeping` and `stopKeeping` once nothing more is kept, and never given back. */
  kept?: string[];
  /** The house's name, as the notes say it. */
  project: string;
  /** The pane it was started from (What next, or a continue's ended panel), as an id of `Page.open`; absent for New session. */
  pane?: string;
  /** The ids of every pane open at the click, its own included. */
  openAtClick: string[];
  /** The server's answer, set by the page: the 201's short id and when it came (the page's clock), or why it failed. */
  reply?: { id: string; at: number } | { reason: string };
  /** Set by `startsStep` once the session didn't open by itself: ready since `at`, or never listed in time. It never opens by itself after that. */
  noted?: { kind: "ready"; at: number } | { kind: "missing" };
  /** Set by `closeNote`: the user closed its starting note. */
  hushed?: true;
};

/** A panel to open: the lead's character id, whether its terminal is shown and takes the keyboard, and the keys `typed` for it while it started, if they were kept. */
export type Opening = { lead: string; terminal: boolean; typed?: string[] };

/** One note in the corner; `opens` is what a ready note's Open button opens. */
export type Note = { key: number; kind: "starting" | "ready" | "failed" | "missing"; words: string; opens?: Opening };

/** What the page shows now. A pane's `id` names one opening of it, so the same pane closed and opened again has a new id. */
export type Page = {
  /** Every open pane: a character's panel (with that `character`'s id), a PR's pane, What next, Settings, Morning, the key sheet, the "I had to switch" box. */
  open: { id: string; character?: string }[];
  /** Set while the keyboard is in a text box or a terminal, with the id of the pane that holds it, if one does. */
  typing: { pane?: string } | null;
};

/** The part of a `Town` a start is looked up in. */
type Listing = { houses: { leads: Pick<Lead, "id" | "shortId">[] }[] };

/** Whether the pane with this `id` is `start`'s own: the one it was started from, or, for a continue, any panel of its session. */
const ownPane = (start: Start, open: Page["open"], id: string | undefined): boolean =>
  id !== undefined && (id === start.pane || (start.session !== undefined && open.some((pane) => pane.id === id && pane.character === start.session)));

/** Whether the user has turned to something else since `start`'s click: a pane opened since that isn't its own, or typing anywhere but in its own pane. */
const movedOn = (start: Start, { open, typing }: Page): boolean =>
  open.some((pane) => !start.openAtClick.includes(pane.id) && !ownPane(start, open, pane.id)) || (typing !== null && !ownPane(start, open, typing.pane));

/** How the notes name what `start` starts: "a lead", "a run", or the continued session by its name. */
const words = (start: Start) => ({
  starting: start.kind === "continue" ? `Continuing ${start.name} in ${start.project}...` : `Starting a ${start.kind} in ${start.project}...`,
  ready: start.kind === "continue" ? `${start.name} in ${start.project} is ready` : `The new ${start.kind} in ${start.project} is ready`,
  missing: start.kind === "continue" ? `${start.name} in ${start.project} didn't appear.` : `The new ${start.kind} in ${start.project} didn't appear.`,
  // The server's text for a failed `claude` says first what the note has said.
  failed: (reason: string) =>
    start.kind === "continue"
      ? `Couldn't continue ${start.name} in ${start.project}: ${reason.replace(/^Couldn't continue the session: /, "")}`
      : `Couldn't start a ${start.kind} in ${start.project}: ${reason.replace(/^Couldn't start a (session|run): /, "")}`,
});

/** `start` with nothing kept for it any more. */
const unkept = (start: Start): Start => (start.kept ? { ...start, kept: undefined } : start);

/**
 * The starts with the kept keys thrown away where the keeping has ended. Only the latest start keeps keys, and only a lead's
 * made by the keyboard, until it fails or is noted, or the user turns to something else or types in any typing place.
 */
export function endKeeping(starts: Start[], page: Page): Start[] {
  const last = starts.at(-1);
  const keeps = last?.byKey && last.kind !== "run" && !last.noted && !(last.reply && "reason" in last.reply) && page.typing === null && !movedOn(last, page);
  return starts.map((s) => (keeps && s === last ? s : unkept(s)));
}

/** The starts after Esc: nothing is kept any more, and each still opens by itself. */
export const stopKeeping = (starts: Start[]): Start[] => starts.map(unkept);

/**
 * What the page does about its starts at `now`, from the listed sessions and what is open: the panel it `opens`, the
 * What next pane it `closes` (an id of `page.open`), the `notes` that stand, and the starts to give the next step.
 * It reads no clock and keeps nothing, so the answer depends only on the arguments; the page runs it at every change
 * of them and does what it says once.
 */
export function startsStep(before: Start[], town: Listing | null, page: Page, now: number): { starts: Start[]; opens?: Opening; closes?: string; notes: Note[] } {
  const starts = endKeeping(before, page);
  const leads = town?.houses.flatMap((house) => house.leads) ?? [];
  const isOpen = (pane: string | undefined) => page.open.some(({ id }) => id === pane);
  const created = (s: Start) => (s.reply && "id" in s.reply ? s.reply : undefined);
  const openingOf = (s: Start): Opening | undefined => {
    const lead = leads.find((l) => l.shortId === created(s)?.id);
    return lead && { lead: lead.id, terminal: s.kind !== "run" };
  };
  // What was typed for the latest start must not go on in an earlier one's terminal, so then no other opens.
  const typedFor = starts.find((s) => s.kept?.length);
  // Of the sessions first known now only one can open: the one started last.
  const opening = starts.findLast((s) => !s.noted && openingOf(s) && !movedOn(s, page) && (!typedFor || s === typedFor));
  const left: Start[] = [];
  const notes: Note[] = [];
  for (const start of starts) {
    if (start === opening) continue;
    const { key, reply } = start;
    if (reply && "reason" in reply) {
      // With its pane open, or from New session, the place it was started from shows the reason.
      if (start.pane === undefined || isOpen(start.pane)) continue;
      left.push(start);
      notes.push({ key, kind: "failed", words: words(start).failed(reply.reason) });
      continue;
    }
    const opens = openingOf(start);
    const noted = start.noted ?? (opens ? { kind: "ready" as const, at: now } : reply && now - reply.at >= APPEAR_MS ? { kind: "missing" as const } : undefined);
    if (noted?.kind === "ready") {
      if (!opens || now - noted.at >= READY_MS || page.open.some((pane) => pane.character === opens.lead)) continue;
      notes.push({ key, kind: "ready", words: words(start).ready, opens });
    } else if (noted) {
      notes.push({ key, kind: "missing", words: words(start).missing });
    } else if (!start.hushed && ((reply && start.kind !== "continue") || (start.pane !== undefined && !page.open.some(({ id }) => ownPane(start, page.open, id))))) {
      // Until the 201, the open pane or the New session button says that it starts; a continue's panel stays up until its lead is listed and says it all along.
      notes.push({ key, kind: "starting", words: `${words(start).starting}${start.kept ? KEPT_WORDS : ""}` });
    }
    left.push(noted ? { ...unkept(start), noted } : start);
  }
  return { starts: left, opens: opening && { ...openingOf(opening)!, ...(opening.kept && { typed: opening.kept }) }, closes: starts.find((s) => s.kind !== "continue" && created(s) && isOpen(s.pane))?.pane, notes };
}

/** The starts after the user closed the note of start `key`: one still on its way goes on without its starting note, any other is forgotten. */
export const closeNote = (starts: Start[], key: number): Start[] =>
  starts.flatMap((s) => {
    if (s.key !== key) return [s];
    return s.noted || (s.reply && "reason" in s.reply) ? [] : [{ ...s, hushed: true as const }];
  });
