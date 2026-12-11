import type { Card, Character, House, Lead, Parcel, Town } from "../../server/types.ts";
import type { Placed, Spot } from "../../web/src/town/layout.ts";
import { along, routeLength, type Step } from "../../web/src/town/walk.ts";

/**
 * The town tests' shared State fixtures: each makes the plainest thing of its kind, with `over` laid on top. A test that needs
 * a fresher clock or a PR list read says so in `over`.
 */

/** A working character `id`, named after its id. */
export const char = (id: string, over: Partial<Character> = {}): Character => ({ id, name: id, stage: "working", activity: null, step: null, ...over });
/** A working terminal lead `id` in /work/app with `subagents`. */
export const lead = (id: string, over: Partial<Lead> = {}, subagents: Character[] = []): Lead => ({
  ...char(id), cwd: "/work/app", tty: null, termProgram: null, kind: "terminal", shortId: null, subagents, ...over,
});
/** The steward's lead `st1`, a background session marked `steward`. */
export const steward = (over: Partial<Lead> = {}, subagents: Character[] = []): Lead =>
  lead("st1", { name: "steward", kind: "background", shortId: "st1short", steward: true, ...over }, subagents);
/** The house of `project` in /work/<project>. */
export const house = (project: string, leads: Lead[], over: Partial<House> = {}): House => ({ project, cwd: `/work/${project}`, leads, ...over });
/** An open PR `number` whose checks passed. */
export const parcel = (number: number, over: Partial<Parcel> = {}): Parcel => ({ number, title: `PR ${number}`, url: `https://example.test/${number}`, draft: false, checks: "green", ...over });
/** The board tests' clock (noon UTC, 5 Dec 2026), a minute and a day. */
export const BOARD_NOW = Date.UTC(2026, 11, 5, 12);
export const MIN = 60_000;
export const DAY = 24 * 60 * MIN;
/** The house of alpha, with no leads. */
export const alpha = (over: Partial<House> = {}): House => house("alpha", [], over);
/** Alpha with a phase file at "Build" among `steps`, written 3 minutes before BOARD_NOW, with `phase` and `over` laid on top. */
export const phased = (steps: string[], phase: Partial<NonNullable<House["phase"]>> = {}, over: Partial<House> = {}): House =>
  alpha({ phase: { phase: "Build", steps, at: BOARD_NOW - 3 * MIN, ...phase }, ...over });
/** A Town of `houses` with no cards and no Claude problems. */
export const town = (houses: House[], over: Partial<Town> = {}): Town => ({ houses, cards: [], started: 1, claude: { version: "2.1.345", problems: [] }, stats: { prs: {}, usage: {} }, ...over });
/** A question card from lead `leadId`. */
export const card = (leadId: string, over: Partial<Card> = {}): Card => ({
  id: `c-${leadId}`, lead: leadId, agent: null, kind: "question", tool: "AskUserQuestion", input: {}, cwd: "/work/alpha", at: 1,
  severity: { level: "low", reason: "", source: "kind" }, ...over,
});
/** A character asking for the user: `need` since `since`. */
export const needs = (need: string, since: number, over: Partial<Character> = {}): Partial<Character> => ({ stage: "needs_you", needs: need, since, ...over });

/** The placed things of `kind` in `all`. */
export const of = <K extends Placed["kind"]>(all: Placed[], kind: K) => all.filter((p): p is Extract<Placed, { kind: K }> => p.kind === kind);
/** The town's folk: its leads and subagents. */
export type Folk = Extract<Placed, { kind: "lead" | "hat" }>;
export const folkOf = (all: Placed[]): Folk[] => all.filter((p): p is Folk => p.kind === "lead" || p.kind === "hat");
/** How far apart two spots on the ground are. */
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Every point of `route` in strides of a tenth, and its end, as a walk along it draws them. */
export function samples(route: Spot[]): Step[] {
  const out: Step[] = [];
  for (let d = 0; d <= routeLength(route); d += 0.1) out.push(along(route, d));
  out.push(along(route, routeLength(route)));
  return out;
}
