import { Clay, INK, TONES } from "./clay.tsx";
import { Hat } from "./hats.tsx";
import type { HatKind } from "./palette.ts";

/** A character facing +z: a body in `colour`, a head in `skin` (default `TONES.skin`) with ink eyes and the given `hat`, if any. */
export function Figure({ colour, hat, skin = TONES.skin }: { colour: string; hat?: HatKind; skin?: string }) {
  return (
    <group>
      <Clay colour={colour} position={[0, 0.4, 0]}><capsuleGeometry args={[0.25, 0.3, 8, 16]} /></Clay>
      <Clay colour={skin} position={[0, 0.98, 0]}><sphereGeometry args={[0.28, 24, 16]} /></Clay>
      {[-0.1, 0.1].map((x) => (
        <mesh key={x} position={[x, 1.0, 0.26]}>
          <sphereGeometry args={[0.035, 8, 8]} />
          <meshBasicMaterial color={INK} />
        </mesh>
      ))}
      {hat && <group position={[0, 1.16, 0]}><Hat kind={hat} colour={colour} /></group>}
    </group>
  );
}

/** A parcel (a pull request): a paper box tied with string both ways and a knot on top. */
export function Parcel() {
  return (
    <group>
      <Clay colour={TONES.paper} position={[0, 0.2, 0]}><boxGeometry args={[0.5, 0.4, 0.4]} /></Clay>
      <Clay colour={TONES.string} position={[0, 0.2, 0]}><boxGeometry args={[0.52, 0.42, 0.04]} /></Clay>
      <Clay colour={TONES.string} position={[0, 0.2, 0]}><boxGeometry args={[0.04, 0.42, 0.42]} /></Clay>
      <Clay colour={TONES.string} position={[0, 0.43, 0]}><sphereGeometry args={[0.05, 12, 8]} /></Clay>
    </group>
  );
}
