import { hatFor, type HatKind } from "./kit/palette.ts";
import { SQUARE } from "./island.ts";
import { withLeavers } from "./interior.ts";
import type { Placed, Spot } from "./layout.ts";

/** How fast the town's folk walk, in units a second. */
export const WALK_SPEED = 2.4;
/** How far down the lane a leaver walks before it is gone. */
export const LANE = 3.5;

/** One of the town's folk as drawn: one that has left carries the time it left (`leftAt`). */
export type Drawn = Placed & { leftAt?: number };

/** The five animals of the town's folk; the role sets which (ADR 0008). */
export type Animal = "cat" | "beaver" | "hare" | "hedgehog" | "owl";
/** A folk's hat: its type's hat, or the lead's captain's cap. */
export type FolkHat = HatKind | "captain";
/** What a folk wears besides its hat; only the five named roles wear any. */
export type Clothing = "scarf" | "apron" | "toolbelt" | "pack" | "white-apron";
export type Costume = { animal: Animal; hat: FolkHat; clothes: Clothing[] };

/** The clothes of the named subagent types: the implementer, the explorer and the tester. The reviewer wears none. */
const CLOTHES: Record<string, Clothing[]> = { implementer: ["toolbelt"], explorer: ["pack"], "test-writer": ["white-apron"] };

/** The animal for a subagent type: a reviewer an owl, a tester a hedgehog, an explorer or planner a hare, any other a beaver. */
function animalOf(role: string | undefined): Animal {
  if (role === undefined) return "beaver";
  if (/review/i.test(role)) return "owl";
  if (/test/i.test(role)) return "hedgehog";
  return role === "explorer" || role === "Explore" || role === "Plan" ? "hare" : "beaver";
}

/** How a character is drawn: a lead is a cat in the captain's cap with scarf and apron; a subagent of type `role` its animal in its type's hat. */
export function costumeOf(role: string | undefined, lead: boolean): Costume {
  if (lead) return { animal: "cat", hat: "captain", clothes: ["scarf", "apron"] };
  return { animal: animalOf(role), hat: hatFor(role), clothes: (role !== undefined && Object.hasOwn(CLOTHES, role) ? CLOTHES[role] : []) };
}

/** `LANE` along the way from `from` to the village square, stopping at the square. */
function downTheLane(from: Spot): Spot {
  const [dx, dz] = [SQUARE.x - from.x, SQUARE.z - from.z];
  const d = Math.hypot(dx, dz);
  const k = d === 0 ? 0 : Math.min(LANE, d) / d;
  return { x: from.x + dx * k, z: from.z + dz * k };
}

/**
 * `placed` as the town draws it now: a character that left it while it stood outside walks `LANE` down the lane toward the square
 * with pose `leave`. One that left while it was inside is dropped at once: it leaves the room, not the lane. Pure.
 */
export const departed = (before: Drawn[], placed: Placed[], now: number): Drawn[] =>
  withLeavers<Drawn>(
    before.filter((p) => (p.kind !== "lead" && p.kind !== "hat") || p.pose !== "inside"),
    placed, now, (p, leftAt) => (p.leftAt === undefined ? { ...p, pose: "leave", at: downTheLane(p.at), leftAt } : p),
  );
