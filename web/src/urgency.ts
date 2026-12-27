import type { Card, Character, House, Lead, Parcel, Town } from "../../server/types.ts";
import { FIRE_UNDER_FOG, glanceOf, WAITS } from "./glance.ts";

/** The urgency tier of an entry: 1 asks, 2 stuck, 3 burning houses, 4 quiet. Tiers 1 to 3 are loud; tier 4 never chimes, toasts or notifies. */
export type Tier = 1 | 2 | 3 | 4;

/** One character waiting for the user: where it is, what it needs, since when and how urgent it is; `terminalOnly` when it waits in its own terminal (see `leftToTerminal`), `finished` when it has only finished its turn (see `isFinished`). */
export type Waiting = { kind: "character"; key: string; lead: string; id: string; project: string; cwd: string; name: string; need: string; since: number; tier: Tier; terminalOnly?: true; finished?: true };

/**
 * One PR of a house on the urgency list: a burning house's oldest failed PR (tier 3, `since` the time it failed, or
 * Infinity when unknown), a fire under fog ("failed when last read", tier 4, the same time) or a PR waiting for the
 * user (tier 4, no time). `key` is `<cwd>#<number>`.
 */
export type PrEntry = { kind: "pr"; key: string; project: string; cwd: string; number: number; title: string; need: string; since: number; tier: 3 | 4 };

/** An entry of the urgency list: a character or a PR of a house. */
export type Entry = Waiting | PrEntry;

/** Whether an entry is loud (tiers 1 to 3): it chimes, toasts, and turns its house and the list red. */
export const isLoud = ({ tier }: Pick<Entry, "tier">): boolean => tier < 4;

/** The character entries of `list`: what the castle queue and the Morning button read. Space walks every entry. */
export const characterEntries = (list: Entry[]): Waiting[] => list.filter((e): e is Waiting => e.kind === "character");

/** The needs that hold a card; every `Card["kind"]` must be listed. */
const CARD_KINDS: Record<Card["kind"], true> = { permission: true, question: true, plan: true };

/** What a needs_you character waits for, in words: "stuck: <reason>", the card kind, or "waiting". */
export const needOf = (c: Character): string => (c.needs === "stuck" ? `stuck: ${c.reason ?? "error"}` : c.needs) ?? "waiting";

/** Whether a stuck character is stuck on a rate limit, which stops every session at once. */
const rateLimited = (c: Character) => c.needs === "stuck" && c.reason === "rate limit";

/**
 * Whether `c`, whose lead is marked terminal-only or not (`terminalOnly`), waits in its own terminal and not for the user in
 * Funtown: any wait but stuck, which its terminal won't come and tell.
 */
export const leftToTerminal = (c: Character, terminalOnly: boolean): boolean => terminalOnly && c.stage === "needs_you" && c.needs !== "stuck";

/** The tier of a needs_you character: one left to its terminal, a turn ended or a rate limit is quiet (4), other stuck is 2, everything else asks (1). */
const tierOf = (c: Character, terminalOnly: boolean): Tier =>
  leftToTerminal(c, terminalOnly) || c.needs === "turn ended" || rateLimited(c) ? 4 : c.needs === "stuck" ? 2 : 1;

/** Whether `c` waits and is quiet about it (tier 4): the work view draws it grey, and red only for the rest. */
export const isQuiet = (c: Character, terminalOnly: boolean): boolean => c.stage === "needs_you" && tierOf(c, terminalOnly) === 4;

/** Whether `c` has only finished its turn, which the pages say as "finished". One left to its terminal keeps its own words. */
export const isFinished = (c: Character, terminalOnly: boolean): boolean => c.stage === "needs_you" && c.needs === "turn ended" && !leftToTerminal(c, terminalOnly);

/**
 * The place of each kind of entry inside its tier, lower first. Tier 1 puts a card before another ask; tier 4 puts
 * a fire under fog, then a rate limit, then a PR with the Queen's review ready, then another waiting PR, then an
 * ask of a terminal-only session, then a resting lead. Tiers 2 and 3 have one place each.
 */
const RANK = { card: 0, ask: 1, stuck: 0, burning: 0, fogFire: 0, rateLimit: 1, readyReview: 2, waitingPr: 3, terminalAsk: 4, resting: 5 } as const;

/** The place inside its tier of a needs_you character. */
const rankOf = (c: Character, tier: Tier): number => {
  if (tier === 1) return c.needs !== undefined && c.needs in CARD_KINDS ? RANK.card : RANK.ask;
  if (tier !== 4) return RANK.stuck;
  return rateLimited(c) ? RANK.rateLimit : c.needs === "turn ended" ? RANK.resting : RANK.terminalAsk;
};

/** Every character (lead or subagent) of `town`, in the town's order, with its house, its lead's id and whether that lead is terminal-only. */
export function* characters(town: Pick<Town, "houses"> | null): Generator<{ c: Character; house: House; lead: string; terminalOnly: boolean }> {
  for (const house of town?.houses ?? [])
    for (const lead of house.leads) for (const c of [lead, ...lead.subagents]) yield { c, house, lead: lead.id, terminalOnly: lead.terminalOnly === true };
}

/**
 * Everything of `town` that needs the user, in strict tiers (ADR 0006): 1 asks, 2 stuck, 3 burning houses, 4 quiet
 * (a fire under fog, a rate limit, waiting PRs, asks of terminal-only sessions, resting leads), oldest first within a tier. The steward's lead
 * has no entry while its turn has only ended. `now` is the page's clock.
 */
export function urgencyList(town: Town | null, now: number): Entry[] {
  const list: { w: Entry; rank: number }[] = [];
  for (const { c, house, lead, terminalOnly } of characters(town)) {
    if (c.stage !== "needs_you" || (c.needs === "turn ended" && (c as Partial<Lead>).steward)) continue;
    const tier = tierOf(c, terminalOnly);
    const w: Waiting = { kind: "character", key: `${lead}/${c.id}`, lead, id: c.id, project: house.project, cwd: house.cwd, name: c.name, need: needOf(c), since: c.since ?? Infinity, tier, ...(leftToTerminal(c, terminalOnly) ? { terminalOnly: true } : {}), ...(isFinished(c, terminalOnly) ? { finished: true } : {}) };
    list.push({ w, rank: rankOf(c, tier) });
  }
  for (const house of town?.houses ?? []) {
    const glance = glanceOf(house, now);
    const entry = (p: Parcel, tier: 3 | 4, need: string, since: number): PrEntry =>
      ({ kind: "pr", key: `${house.cwd}#${p.number}`, project: house.project, cwd: house.cwd, number: p.number, title: p.title, need, since, tier });
    // A fire under fog may be out of date: it is quiet, and the first of the quiet.
    if (glance.fire === "burning") {
      const oldest = glance.red[0];
      list.push(
        glance.fog
          ? { w: entry(oldest, 4, FIRE_UNDER_FOG, oldest.redAt ?? Infinity), rank: RANK.fogFire }
          : { w: entry(oldest, 3, "burning: checks failed", oldest.redAt ?? Infinity), rank: RANK.burning },
      );
    }
    // Among the waiting PRs a ready review goes first; the rest keep house order and the house's PR order.
    for (const p of glance.waiting) list.push({ w: entry(p, 4, WAITS, Infinity), rank: p.review?.state === "ready" ? RANK.readyReview : RANK.waitingPr });
  }
  // `since` is Infinity when unknown: two unknowns tie (Infinity - Infinity is NaN) and keep the town's order.
  const older = (a: number, b: number) => (a === b ? 0 : a - b);
  return list.sort((a, b) => a.w.tier - b.w.tier || a.rank - b.rank || older(a.w.since, b.w.since)).map((x) => x.w);
}

/** What has been alerted for: each loud entry's key and the `since` it had then. */
export type Heard = Map<string, number>;

/**
 * The alert rule of the page and the app: the loud entries (tiers 1 to 3) of `list` whose key is new to `heard` or whose
 * `since` changed, and what is heard now (an entry that left is forgotten, so its return alerts). `live` is false before
 * the first town and while the server is lost: nothing alerts and `heard` stays. The first live call, with `heard`
 * null, alerts nothing and only remembers.
 */
export function alertsOf(heard: Heard | null, list: Entry[], live: boolean): { alert: Entry[]; seen: Heard | null } {
  if (!live) return { alert: [], seen: heard };
  const loud = list.filter(isLoud);
  const seen: Heard = new Map(loud.map((entry) => [entry.key, entry.since]));
  return { alert: heard ? loud.filter((entry) => heard.get(entry.key) !== entry.since) : [], seen };
}
