import type { Lead } from "../../server/types.ts";

/** How long after its 201 a session may take to be listed before the note says it didn't appear. */
const APPEAR_MS = 30_000;
/** How long a ready note stands. */
const READY_MS = 30_000;

/** One start from this page, from the click until nothing is left to say about it. The page keeps them in the order of the clicks. */
export type Start = {
  /** The page's own number for it, which its note carries too. */
  key: number;
  kind: "lead" | "run";
  /** Whether the keyboard made the start, so that the user may already be typing to the lead. */
  byKey: boolean;
  /** The house's name, as the notes say it. */
  project: string;
  /** The What next pane it was started from, as an id of `Page.open`; absent for New session. */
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

/** A panel to open: the lead's character id, and whether its terminal is shown and takes the keyboard. */
export type Opening = { lead: string; terminal: boolean };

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

/** Whether the user has turned to something else since `start`'s click: a pane opened since, or typing anywhere but in the pane it was started from. */
const movedOn = (start: Start, { open, typing }: Page): boolean =>
  open.some((pane) => !start.openAtClick.includes(pane.id)) || (typing !== null && (typing.pane === undefined || typing.pane !== start.pane));

/** Whether the page keys rest now, so that words meant for the new lead act on nothing: a lead started by the keyboard is on its way, not failed or noted, and the user hasn't moved on, so its terminal will take the keyboard. */
export const keysRest = (starts: Start[], page: Page): boolean =>
  starts.some((s) => s.byKey && s.kind === "lead" && !s.noted && !(s.reply && "reason" in s.reply) && !movedOn(s, page));

/**
 * What the page does about its starts at `now`, from the listed sessions and what is open: the panel it `opens`, the
 * What next pane it `closes` (an id of `page.open`), the `notes` that stand, and the starts to give the next step.
 * It reads no clock and keeps nothing, so the answer depends only on the arguments; the page runs it at every change
 * of them and does what it says once.
 */
export function startsStep(starts: Start[], town: Listing | null, page: Page, now: number): { starts: Start[]; opens?: Opening; closes?: string; notes: Note[] } {
  const leads = town?.houses.flatMap((house) => house.leads) ?? [];
  const isOpen = (pane: string | undefined) => page.open.some(({ id }) => id === pane);
  const created = (s: Start) => (s.reply && "id" in s.reply ? s.reply : undefined);
  const openingOf = (s: Start): Opening | undefined => {
    const lead = leads.find((l) => l.shortId === created(s)?.id);
    return lead && { lead: lead.id, terminal: s.kind === "lead" };
  };
  // Of the sessions first known now only one can open: the one started last.
  const opening = starts.findLast((s) => !s.noted && openingOf(s) && !movedOn(s, page));
  const kept: Start[] = [];
  const notes: Note[] = [];
  for (const start of starts) {
    if (start === opening) continue;
    const { key, kind, project, reply } = start;
    if (reply && "reason" in reply) {
      // With its pane open, or from New session, the place it was started from shows the reason.
      if (start.pane === undefined || isOpen(start.pane)) continue;
      kept.push(start);
      // The server's text for a failed `claude --bg` says first what the note has said.
      const reason = reply.reason.replace(/^Couldn't start a (session|run): /, "");
      notes.push({ key, kind: "failed", words: `Couldn't start a ${kind} in ${project}: ${reason}` });
      continue;
    }
    const opens = openingOf(start);
    const noted = start.noted ?? (opens ? { kind: "ready" as const, at: now } : reply && now - reply.at >= APPEAR_MS ? { kind: "missing" as const } : undefined);
    if (noted?.kind === "ready") {
      if (!opens || now - noted.at >= READY_MS || page.open.some((pane) => pane.character === opens.lead)) continue;
      notes.push({ key, kind: "ready", words: `The new ${kind} in ${project} is ready`, opens });
    } else if (noted) {
      notes.push({ key, kind: "missing", words: `The new ${kind} in ${project} didn't appear.` });
    } else if (!start.hushed && (reply || (start.pane !== undefined && !isOpen(start.pane)))) {
      // Until the 201, the open pane or the New session button says that it starts.
      notes.push({ key, kind: "starting", words: `Starting a ${kind} in ${project}...` });
    }
    kept.push(noted ? { ...start, noted } : start);
  }
  return { starts: kept, opens: opening && openingOf(opening), closes: starts.find((s) => created(s) && isOpen(s.pane))?.pane, notes };
}

/** The starts after the user closed the note of start `key`: one still on its way goes on without its starting note, any other is forgotten. */
export const closeNote = (starts: Start[], key: number): Start[] =>
  starts.flatMap((s) => {
    if (s.key !== key) return [s];
    return s.noted || (s.reply && "reason" in s.reply) ? [] : [{ ...s, hushed: true as const }];
  });
