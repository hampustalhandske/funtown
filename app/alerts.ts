import type { Card, Town } from "../server/types.ts";
import { askOf, SEVERITY } from "../web/src/brief.ts";
import type { Entry, Waiting } from "../web/src/urgency.ts";

/** What the app has already alerted for: each loud entry's key and the `since` it had then. Null before the first town. */
export type Heard = Map<string, number>;

/**
 * The page's alert rule (`useAlerts`), for the main file. Takes what was heard, the town's urgency `list` and whether
 * the app has a town (`loaded`) and has lost the server (`lost`). Gives the entries to alert, and what is heard now.
 * Nothing alerts before the first town (that town is only remembered) and nothing alerts while the server is lost,
 * when what was heard stays as it was. Otherwise a loud entry (tiers 1 to 3) alerts when its key is new or its `since`
 * changed; a quiet one (tier 4) never does, and an entry that left the list is forgotten, so its return alerts.
 */
export function alertsOf(heard: Heard | null, list: Entry[], { loaded, lost }: { loaded: boolean; lost: boolean }): { alert: Entry[]; seen: Heard | null } {
  if (!loaded || lost) return { alert: [], seen: heard };
  const loud = list.filter((entry) => entry.tier < 4);
  const seen: Heard = new Map(loud.map((entry) => [entry.key, entry.since]));
  return { alert: heard ? loud.filter((entry) => heard.get(entry.key) !== entry.since) : [], seen };
}

/** What one alert says: a title, an optional subtitle and a body. */
export type AlertWords = { title: string; subtitle?: string; body: string };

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
