import type { Card, Town } from "../server/types.ts";
import { askOf, SEVERITY } from "../web/src/brief.ts";
import type { Entry, Waiting } from "../web/src/urgency.ts";

/** What one alert says: a title, an optional subtitle and a body. */
export type AlertWords = { title: string; subtitle?: string; body: string };

/** The part of Electron's `Notification` the app uses. */
export interface SystemAlert {
  on(event: "click", listener: () => void): unknown;
  on(event: "failed", listener: (event: unknown, error: string) => void): unknown;
  show(): void;
  close(): void;
}

/**
 * Gives the function that posts one silent system alert for an entry `key`, made with `Alert` (Electron's
 * `Notification`). An entry has one alert: a new one closes its earlier one first. A click calls `open(key)`; the
 * first `failed` of the run is logged.
 */
export function alertPoster(Alert: new (options: AlertWords & { silent: true }) => SystemAlert, open: (key: string) => void): (key: string, words: AlertWords) => void {
  // Each entry's alert on screen, held so it isn't collected and so a new one can close it.
  const shown = new Map<string, SystemAlert>();
  let failedLogged = false;
  return (key, words) => {
    shown.get(key)?.close();
    const alert = new Alert({ ...words, silent: true });
    alert.on("click", () => open(key));
    alert.on("failed", (_event, error) => {
      if (failedLogged) return;
      failedLogged = true;
      process.stderr.write(`funtown app: an alert failed: ${error}\n`);
    });
    shown.set(key, alert);
    alert.show();
  };
}

/** The card a character `entry` is asking with: the oldest whose lead is the entry's lead and whose asker (its agent, else its lead) is the entry's character. */
const cardOf = (entry: Waiting, town: Town): Card | undefined =>
  town.cards.find((card) => card.lead === entry.lead && (card.agent ?? card.lead) === entry.id);

/** A card's kind with a capital: "Permission", "Question", "Plan". */
const kindOf = (card: Card) => card.kind[0].toUpperCase() + card.kind.slice(1);

/**
 * What the alert for `entry` says, from `town`. An ask with a card: "<project>: <name> asks" over "<Kind>, <severity
 * word>" over the brief's ask in one line. An ask without one: the same title over its need. Stuck: "<project>:
 * <name> is stuck" over its reason. A burning house: "<project> is burning" over "#<n> checks failed" over the PR's title.
 */
export function alertWords(entry: Entry, town: Town): AlertWords {
  if (entry.kind === "pr") return { title: `${entry.project} is burning`, subtitle: `#${entry.number} checks failed`, body: entry.title };
  if (entry.tier === 2) return { title: `${entry.project}: ${entry.name} is stuck`, body: entry.need.replace(/^stuck: /, "") };
  const title = `${entry.project}: ${entry.name} asks`;
  const card = cardOf(entry, town);
  if (!card) return { title, body: entry.need };
  const questions = Array.isArray(card.input.questions) ? (card.input.questions as { question: string }[]) : [];
  const body = askOf(card, questions).replace(/\s+/g, " ").trim();
  return { title, subtitle: `${kindOf(card)}, ${SEVERITY[card.severity.level].word.toLowerCase()}`, body };
}
