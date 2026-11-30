import type { House } from "../../../server/types.ts";
import { groundHeight, lotOf } from "./island.ts";
import type { Spot } from "./layout.ts";

/**
 * The toy-harbour house, as numbers: which of five looks a folder gets, which way each lot faces, and where the house's door and
 * chimney are. Pure; the drawing is in `houseParts.ts`. A house's frame has its front wall on
 * +z, turned by the lot's `facing`; places in it are `[across, up, forward]`.
 */

/** The one feature that sets a house apart, picked by its folder. */
export const VARIANTS = ["porch", "dormer", "lean-to", "storey", "balcony"] as const;
export type Variant = (typeof VARIANTS)[number];

/** A 32-bit FNV-1a hash of `text`: the same on every load. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193);
  return h >>> 0;
}

/** The feature of the house in folder `cwd`: the same folder always gets the same one, wherever its lot is. */
export const variantOf = (cwd: string): Variant => VARIANTS[hash(cwd) % VARIANTS.length];

const WALLS = ["#f1e6d2", "#efe2c8", "#e2cfa8", "#f3e6d6", "#e9dcc3", "#ddc7a4", "#f3ead8", "#e8dccb"];
const ROOFS = ["#c46a4e", "#5f7088", "#b59a5a", "#b8553f", "#6f7f96", "#a8614a", "#7d8a6a"];
/** The plaster and the tiles of the house in folder `cwd`. */
export const paintOf = (cwd: string) => ({ wall: WALLS[(hash(cwd) >>> 5) % WALLS.length], roof: ROOFS[(hash(cwd) >>> 11) % ROOFS.length] });

/** The two shores the houses look toward: the cove's middle, and the west lobe's inner shore. */
const HARBOURS: [number, number][] = [[4.6, 11], [-14, 6]];
/** What each of the first twelve lots looks at, with its own small turn: [x, z, turn]. */
const AIMS: [number, number, number][] = [
  [5, 10, 0.1], [5, 10, -0.1], [5, 8, 0.05], [6, 12, 0], [8, 10, 0.1], [8, 13, -0.1],
  [5, 8, -0.05], [6, 8, 0.1], [-14, 6, 0.2], [-14, 6, -0.1], [-12, 6, 0.15], [12, 6, 0],
];

/** The yaw that turns the house on lot `i` to face its harbour, with a little jitter so the rows are never a grid. */
export function facingOf(i: number): number {
  const lot = lotOf(i);
  if (i < AIMS.length) {
    const [x, z, turn] = AIMS[i];
    return Math.atan2(x - lot.x, z - lot.z) + turn;
  }
  const [x, z] = [...HARBOURS].sort((a, b) => Math.hypot(a[0] - lot.x, a[1] - lot.z) - Math.hypot(b[0] - lot.x, b[1] - lot.z))[0];
  return Math.atan2(x - lot.x, z - lot.z) + (((i * 37) % 11) - 5) * 0.03;
}

/** The ground floor's size, the same for every house. */
const WIDTH = 2.2;
const DEPTH = 1.9;

/**
 * The size of a house, which its variant changes: the ground floor (`width`, `depth`, `lower` high), the upper floor's height
 * (`upperHeight`, there when `upper`) and how far it juts out in front (`jetty`), the roof's plan (`roofWidth`, `roofDepth`,
 * its middle `roofForward` of the house's), the height it starts at (`eaves`) and how high it rises (`roofHeight`).
 */
export function planOf(variant: Variant) {
  const upper = variant === "storey" || variant === "balcony";
  const jetty = variant === "storey" ? 0.2 : 0;
  const [lower, upperHeight] = [1.05, 0.95];
  const roofWidth = upper ? WIDTH + 0.2 : WIDTH;
  return {
    upper, jetty, width: WIDTH, depth: DEPTH, lower, upperHeight, roofWidth, roofDepth: DEPTH + jetty, roofForward: jetty / 2,
    eaves: upper ? 0.25 + lower + 0.1 + upperHeight : 0.25 + lower, roofHeight: Math.min(1.35, roofWidth * 0.6),
  };
}

/** The door's place in the house's frame: left of the front's middle, `forward` out past its step. */
export const DOOR = { across: -WIDTH * 0.24, forward: DEPTH / 2 + 0.36 };

/** Where the chimney leaves the roof, in the frame of a house of `variant`: across, up, forward. */
export function chimneyFoot(variant: Variant): [number, number, number] {
  const p = planOf(variant);
  return [p.roofWidth * 0.27, p.eaves + p.roofHeight * 0.45, p.roofForward - p.roofDepth * 0.2];
}

/** Where `local` ([across, up, forward] in the frame of a house at `at`, turned `facing`) is in the world, up from the ground there. */
export function houseToWorld({ at, facing }: { at: Spot; facing: number }, [across, up, forward]: [number, number, number]): { x: number; y: number; z: number } {
  const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
  const [x, z] = [at.x + across * cos + forward * sin, at.z - across * sin + forward * cos];
  return { x, y: groundHeight(at.x, at.z) + up, z };
}

/** Where the world point `p` is in the frame of a house at `at`, turned `facing`: [across, forward] (see `houseToWorld`). */
export function worldToHouse({ at, facing }: { at: Spot; facing: number }, p: Spot): [across: number, forward: number] {
  const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
  const [dx, dz] = [p.x - at.x, p.z - at.z];
  return [dx * cos - dz * sin, dx * sin + dz * cos];
}

/**
 * The ground a house of `variant` covers in its own frame, roof overhang and feature included but not its doorstep: from
 * `across[0]` to `across[1]` and from `forward[0]` to `forward[1]`. Nobody stands in it.
 */
export function footprintOf(variant: Variant): { across: [number, number]; forward: [number, number] } {
  const p = planOf(variant);
  const [side, reach] = [p.roofWidth / 2 + 0.35, (p.roofDepth + 0.66) / 2];
  return {
    across: [-side, variant === "lean-to" ? p.width / 2 + 1.33 : side],
    forward: [p.roofForward - reach, p.roofForward + reach + (variant === "balcony" ? 0.2 : 0)],
  };
}

/** Where a house's front door is, a step out from the front wall, on the ground. */
export function doorOf(b: { at: Spot; facing: number }): Spot {
  const { x, z } = houseToWorld(b, [DOOR.across, 0, DOOR.forward]);
  return { x, z };
}
/** Where the chimney's mouth is, which its smoke leaves from. */
export function chimneyOf(b: { at: Spot; facing: number; variant: Variant }) {
  const [across, up, forward] = chimneyFoot(b.variant);
  return houseToWorld(b, [across, up + 1.4, forward]);
}

/**
 * Whether anyone of `house` works, so its chimney puffs: a lead or a subagent of it with the stage working. The steward's
 * own work happens at the castle, so it never makes the folder it was started in busy.
 */
export function isBusy(house: House, steward?: string): boolean {
  return house.leads.some((lead) => lead.id !== steward && [lead, ...lead.subagents].some((c) => c.stage === "working"));
}
