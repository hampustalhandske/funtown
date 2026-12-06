import { useMemo, type ReactNode } from "react";
import { Clay, TONES } from "./clay.tsx";
import { Figure } from "./parts.tsx";
import type { HatKind } from "./palette.ts";
import { BOARD_SIZE, LEDGE } from "../interior.ts";
import { PartList, Parts, type Part, type Vec } from "../parts.tsx";

/** How tall the front wall behind the whiteboard is, and the side walls, which stay low so the room can be seen into. */
export const WALL_HEIGHT = 4.6;
export const SIDE_WALL_HEIGHT = 1.6;

/** A floor slab `width` by `depth`, its top at y = 0, centred on the origin. */
export function Floor({ width, depth }: { width: number; depth: number }) {
  return (
    <group>
      <Clay colour={TONES.soil} castShadow={false} position={[0, -0.15, 0]}><boxGeometry args={[width, 0.2, depth]} /></Clay>
      <Clay colour={TONES.paper} castShadow={false} position={[0, -0.025, 0]}><boxGeometry args={[width, 0.05, depth]} /></Clay>
    </group>
  );
}

/** A wall `length` long (along x) and `height` tall, 0.3 thick, its bottom at y = 0, centred on the origin. */
export function Wall({ length, height }: { length: number; height: number }) {
  return <Clay colour={TONES.stone} castShadow={false} position={[0, height / 2, 0]}><boxGeometry args={[length, height, 0.3]} /></Clay>;
}

/** A door in the wall at +x: a wooden slab with a round knob on the side facing the room (-x), 0.9 wide, standing on the floor. */
export function Door() {
  return (
    <group rotation-y={-Math.PI / 2}>
      <Clay colour={TONES.wood} position={[0, 0.6, 0]}><boxGeometry args={[0.9, 1.2, 0.06]} /></Clay>
      <Clay colour={TONES.gold} position={[0.3, 0.6, 0.06]}><sphereGeometry args={[0.05, 12, 8]} /></Clay>
    </group>
  );
}

/** The whiteboard's pieces, its face's middle at `at`. */
function boardParts([x, y, z]: Vec): Part[] {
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

/** The teacher's desk, `width` wide with its top at y = 0.6: a desk with a paper on it, the front facing +z. */
export function TeacherDesk({ width }: { width: number }) {
  return (
    <group>
      <Clay colour={TONES.wood} position={[0, 0.57, 0]}><boxGeometry args={[width, 0.06, 0.65]} /></Clay>
      {[-1, 1].map((side) => (
        <Clay key={side} colour={TONES.wood} position={[(side * (width - 0.16)) / 2, 0.27, 0]}><boxGeometry args={[0.08, 0.54, 0.55]} /></Clay>
      ))}
      <Clay colour={TONES.paper} position={[0.3, 0.64, 0]} rotation-y={0.2}><boxGeometry args={[0.32, 0.06, 0.24]} /></Clay>
    </group>
  );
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

/** A student's seat at the origin and its desk in front of it (+z): a chair with a back behind the seat, a small desk with its top at y = 0.6. */
export function StudentDesk() {
  return (
    <group>
      <Clay colour={TONES.silver} position={[0, 0.32, 0]}><boxGeometry args={[0.55, 0.06, 0.55]} /></Clay>
      <Clay colour={TONES.silver} position={[0, 0.62, -0.3]}><boxGeometry args={[0.55, 0.45, 0.05]} /></Clay>
      {[-1, 1].flatMap((x) => [-1, 1].map((z) => (
        <Clay key={`${x},${z}`} colour={TONES.charcoal} position={[x * 0.22, 0.15, z * 0.22]}><boxGeometry args={[0.05, 0.3, 0.05]} /></Clay>
      )))}
      <Clay colour={TONES.wood} position={[0, 0.57, 0.55]}><boxGeometry args={[0.9, 0.06, 0.42]} /></Clay>
      {[-1, 1].map((x) => (
        <Clay key={x} colour={TONES.wood} position={[x * 0.4, 0.27, 0.55]}><boxGeometry args={[0.06, 0.54, 0.34]} /></Clay>
      ))}
    </group>
  );
}

/** A character sitting on `StudentDesk`'s chair, facing +z: the same figure, raised, with thighs along the seat; `children` sit with it. */
export function SeatedFigure({ colour, hat, children }: { colour: string; hat: HatKind; children?: ReactNode }) {
  return (
    <group position={[0, 0.22, 0]}>
      <Figure colour={colour} hat={hat} />
      {[-0.12, 0.12].map((x) => (
        <Clay key={x} colour={colour} position={[x, 0.2, 0.2]} rotation={[Math.PI / 2, 0, 0]}><capsuleGeometry args={[0.09, 0.28, 6, 12]} /></Clay>
      ))}
      {children}
    </group>
  );
}
