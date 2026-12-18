import { isInside } from "./projects.ts";
import type { EndedSession, Lead } from "./types.ts";

/** How long an ended terminal session is kept after the list first lacked it. */
const KEEP_MS = 12 * 60 * 60 * 1000;

/** A session as a good list showed it: its id, shown name, cwd, kind and pid when it had one. */
export type ListedRow = { sessionId: string; name: string; cwd: string; kind: Lead["kind"]; pid?: number };

/**
 * The terminal sessions that left the list, kept in memory for 12 hours, until they are listed again or until no added
 * project holds their folder. Each record is what the last list that held it showed, and when the list first lacked it.
 */
export class EndedSessions {
  private records = new Map<string, Omit<EndedSession, "letter">>();

  /**
   * Notes a good list, `rows`, after the last one: each of `left` (in the last list, not in this one) becomes ended when
   * it was a terminal session in one of `projects`, not marked terminal-only (`isMarked`), with its pid in none of `rows`
   * and its name and cwd on none of `rows` that are background and `fresh` (first listed in this list or the one before:
   * a `/bg` move, whose row is listed up to a list before the old one goes). A session in `rows` is no longer ended.
   */
  listed(rows: ListedRow[], left: ListedRow[], fresh: (sessionId: string) => boolean, projects: readonly string[], isMarked: (sessionId: string) => boolean): void {
    for (const row of rows) this.records.delete(row.sessionId);
    const moved = (l: ListedRow) => rows.some((r) => r.kind === "background" && fresh(r.sessionId) && r.name === l.name && r.cwd === l.cwd);
    for (const l of left) {
      if (l.kind !== "terminal" || !projects.some((p) => isInside(l.cwd, p)) || isMarked(l.sessionId)) continue;
      if ((l.pid !== undefined && rows.some((r) => r.pid === l.pid)) || moved(l)) continue;
      this.records.set(l.sessionId, { sessionId: l.sessionId, name: l.name, cwd: l.cwd, endedAt: Date.now() });
    }
  }

  /** Forgets the records over 12 hours old. */
  expire(): void {
    for (const [id, r] of this.records) if (Date.now() - r.endedAt > KEEP_MS) this.records.delete(id);
  }

  /** Forgets the records whose folder none of `projects` holds. */
  keepIn(projects: readonly string[]): void {
    for (const [id, r] of this.records) if (!projects.some((p) => isInside(r.cwd, p))) this.records.delete(id);
  }

  /** The record of the ended session `sessionId`, without its letter, or undefined when it isn't ended now. */
  get(sessionId: string): Omit<EndedSession, "letter"> | undefined {
    return this.records.get(sessionId);
  }

  /** Every record, newest first, each with `letterOf` its session's newest letter's time when it has one. */
  all(letterOf: (sessionId: string) => number | undefined): EndedSession[] {
    return [...this.records.values()]
      .sort((a, b) => b.endedAt - a.endedAt)
      .map((r) => {
        const letter = letterOf(r.sessionId);
        return letter === undefined ? { ...r } : { ...r, letter };
      });
  }
}
