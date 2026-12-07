import { useMemo } from "react";
import { Clay, TONES } from "./clay.tsx";
import { BOARD_SIZE, LEDGE } from "../interior.ts";
import { PartList, Parts, type Part, type Vec } from "../parts.tsx";

/** The whiteboard's pieces, its face's middle at `at`: a wooden frame round a white face, facing +z, and the ledge along its foot. */
export function boardParts([x, y, z]: Vec): Part[] {
  const { width, height } = BOARD_SIZE;
  const list = new PartList().at(x, y, z);
  const ledgeY = -height / 2 - LEDGE.drop;
  list.put("box", [0, 0, 0], { s: [width + 0.26, height + 0.26, 0.1], c: TONES.wood });
  list.put("box", [0, 0, 0.04], { s: [width, height, 0.04], c: TONES.white });
  list.put("box", [0, ledgeY, LEDGE.z], { s: [width + 0.1, LEDGE.thick, LEDGE.depth], c: TONES.wood });
  list.put("box", [0, ledgeY - 0.1, 0.05], { s: [width * 0.96, 0.14, 0.08], c: TONES.charcoal });
  return list.parts;
}

/**
 * The whiteboard: a wooden frame round a white face, facing +z, its middle at `at`, with a ledge along its foot deep
 * enough for a small chest and a cap. Drawn as the town's instanced parts (`Parts`). In a house's room the painted trail
 * (`Classroom`'s `BoardFace`) covers the white face, which stays as its backing. `pieces` are more parts, already placed in
 * the room's frame (the board's clay magnets, coins and chest): they are drawn with the board's, one mesh a kind.
 */
export function Whiteboard({ at = [0, 0, 0], pieces }: { at?: Vec; pieces?: Part[] }) {
  const [x, y, z] = at;
  const parts = useMemo(() => [...boardParts([x, y, z]), ...(pieces ?? [])], [x, y, z, pieces]);
  return <Parts parts={parts} />;
}

/** A table for parcels, `width` by `depth`, its top at y = 0.6, centred on the origin. */
export function Table({ width, depth }: { width: number; depth: number }) {
  return (
    <group>
      <Clay colour={TONES.wood} position={[0, 0.57, 0]}><boxGeometry args={[width, 0.06, depth]} /></Clay>
      {[-1, 1].flatMap((x) => [-1, 1].map((z) => (
        <Clay key={`${x},${z}`} colour={TONES.wood} position={[(x * (width - 0.16)) / 2, 0.27, (z * (depth - 0.16)) / 2]}><boxGeometry args={[0.08, 0.54, 0.08]} /></Clay>
      )))}
    </group>
  );
}
