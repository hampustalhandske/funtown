import type { Character } from "../../../server/types.ts";
import type { InPlaced } from "./interior.ts";
import type { Placed, Pose } from "./layout.ts";

/** What the town's and the room's placed things have in common: a key, and a classroom figure's pose. Pure; it imports no value of the two layouts, so both can use it. */

/** A key that names the same thing across state frames; a subagent keeps its key when it leaves its house for the line or sits at a desk. */
export const keyOf = (p: Placed | InPlaced): string =>
  p.kind === "building" ? `building:${p.cwd}` : p.kind === "parcel" ? `parcel:${p.cwd}#${p.number}` : p.kind === "signpost" ? `signpost:${p.cwd}` : p.kind === "observer" ? "observer" : p.kind === "you" ? "you" : p.kind === "queen" && p.id === null ? "queen" : `character:${p.id}`;

/**
 * A classroom figure's pose: needing you queues at the desk, stuck sits down, done stands idle, working
 * works at its building. A resting one (its turn ended) stands idle at its house, not in the queue.
 */
export const poseOf = (c: Character): Pose =>
  c.stage === "done" || c.needs === "turn ended" ? "idle" : c.stage === "working" ? "work" : c.needs === "stuck" ? "stuck" : "queue";
