import type { EndedSession, House, Town } from "../../server/types.ts";
import { ageWords } from "./phase-words.ts";

/** An ended session with the house that holds it. */
export type EndedIn = { session: EndedSession; house: House };

/**
 * The ended session a selection of `{ lead, id }` stands for, with its house: the character the selection names is no lead
 * of any house in `town` and is one a house's `ended` holds. A session the same State lists as a lead (it was continued, or
 * resumed in a terminal) is a lead's panel, so none here; so is a subagent's selection, or no selection.
 */
export function endedPane(town: Town | null, selection: { lead: string; id: string } | null): EndedIn | undefined {
  if (!town || !selection || selection.lead !== selection.id) return undefined;
  if (town.houses.some((h) => h.leads.some((l) => l.id === selection.id))) return undefined;
  for (const house of town.houses) {
    const session = house.ended?.find((e) => e.sessionId === selection.id);
    if (session) return { session, house };
  }
  return undefined;
}

/** How long ago `session` ended, in the phase badge's words: "ended in its terminal 3 min ago". `now` is the page's clock. */
export const endedWords = (session: EndedSession, now: number): string => `ended in its terminal ${ageWords(session.endedAt, now)}`;

/** A session's folder `cwd` for a person in the house at `houseCwd`: "the house's folder", the path inside it, or the whole path when it is elsewhere. */
export function folderWords(cwd: string, houseCwd: string): string {
  if (cwd === houseCwd) return "the house's folder";
  return cwd.startsWith(`${houseCwd}/`) ? cwd.slice(houseCwd.length + 1) : cwd;
}
