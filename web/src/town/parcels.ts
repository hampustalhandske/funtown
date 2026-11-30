import { NOTE, QUEEN_TEAL } from "./colours.ts";
import { groundHeight } from "./island.ts";
import type { Placed } from "./layout.ts";
import type { PartList, Vec } from "./parts.tsx";

/**
 * A parcel as the island draws it: a kraft-paper box tied both ways in its project's colour with a knot on top, and, while the
 * Queen's review of it is ready, her cream note sealed in teal lying on the lid. Drawn as parts on the pile and on a house's
 * doorstep; a lead carrying one has the same pieces in its arms (`propParts`).
 */

/** The box's size: across, high and deep. The pile's `rise` is its height. */
export const PARCEL = { w: 0.56, h: 0.4, d: 0.46 } as const;
const KRAFT = "#c9a27a";
/** How far a tie stands proud of the box's face, and how wide it is. */
const TIE = { out: 0.03, width: 0.1 } as const;

/** One piece of a parcel: a box, a disc or a ball as wide, high and deep as `size`, its middle `at` (the origin is the middle of the box's foot). */
export type Piece = { kind: "box" | "cyl" | "sph"; at: Vec; turn?: Vec; size: Vec; colour: string };

/** A parcel tied in `colour`, as pieces: the paper, the two ties and the knot. */
export function boxPieces(colour: string): Piece[] {
  const { w, h, d } = PARCEL;
  return [
    { kind: "box", at: [0, h / 2, 0], size: [w, h, d], colour: KRAFT },
    { kind: "box", at: [0, h / 2, 0], size: [w + TIE.out * 2, h + TIE.out * 2, TIE.width], colour },
    { kind: "box", at: [0, h / 2, 0], size: [TIE.width, h + TIE.out * 2, d + TIE.out * 2], colour },
    { kind: "sph", at: [0, h + 0.02, 0], size: [0.15, 0.15, 0.15], colour },
  ];
}
/** The Queen's note on a parcel's lid, as pieces: the note and her teal seal. */
export const notePieces = (): Piece[] => [
  { kind: "box", at: [0.06, PARCEL.h + 0.02, 0.06], turn: [0, 0.4, 0], size: [0.28, 0.025, 0.22], colour: NOTE },
  { kind: "cyl", at: [0.1, PARCEL.h + 0.04, 0.09], size: [0.12, 0.025, 0.12], colour: QUEEN_TEAL },
];

/** How far off square a parcel lies, from its number: a few degrees either way, so a pile looks piled by hand. */
export const tiltOf = (number: number) => ((number % 5) - 2) * 0.12;

/** Adds `p` to `list`: on the ground at its spot, lifted by its place on the pile, turned `tiltOf` off the way it faces. */
export function parcelParts(list: PartList, p: Extract<Placed, { kind: "parcel" }>) {
  list.at(p.at.x, groundHeight(p.at.x, p.at.z) + p.lift, p.at.z, p.facing + tiltOf(p.number));
  for (const { kind, at, turn, size, colour } of [...boxPieces(p.colour), ...(p.note ? notePieces() : [])]) list.put(kind, at, { r: turn, s: size, c: colour });
}
