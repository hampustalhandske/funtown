import { createContext, useContext, type ComponentType, type ReactNode } from "react";
import { DataTexture, MeshToonMaterial, NearestFilter, RedFormat } from "three";
import type { ThreeElements } from "@react-three/fiber";
import { Outlines } from "@react-three/drei";
import { GOLD } from "../colours.ts";

/** The outline colour every part shares. */
export const INK = "#2b2230";

/** Fixed clay colours the parts use for materials that don't carry a project colour. */
export const TONES = {
  soil: "#b08b62",
  wood: "#a0714f",
  stone: "#c9c2b6",
  skin: "#f1c9a5",
  paper: "#e8d3a9",
  string: "#e6e1d6",
  gold: GOLD,
  silver: "#cfd6de",
  white: "#f7f4ee",
  charcoal: "#4a4652",
  ribbon: "#c94f4f",
};

// Three light steps: the toon material bands its shading into these, which gives the matte clay look.
const steps = new DataTexture(new Uint8Array([110, 190, 255]), 3, 1, RedFormat);
steps.minFilter = steps.magFilter = NearestFilter;
steps.needsUpdate = true;

// One material per colour, shared by every part that uses it.
const materials = new Map<string, MeshToonMaterial>();
const clay = (colour: string) => {
  let material = materials.get(colour);
  if (!material) materials.set(colour, (material = new MeshToonMaterial({ color: colour, gradientMap: steps })));
  return material;
};

type ClayProps = ThreeElements["mesh"] & { colour: string; children: ReactNode };

/** The kit page's outline: 2.5 px wide at any distance. */
const PixelInk = () => <Outlines thickness={2.5} color={INK} />;
/** The outline each `Clay` inside draws as a child of its mesh; the town's people and the room's king give the town's own. */
export const ClayInk = createContext<ComponentType>(PixelInk);

/** One clay mesh with an ink outline (`ClayInk`); `children` is its geometry. */
export function Clay({ colour, children, ...mesh }: ClayProps) {
  const Ink = useContext(ClayInk);
  return (
    <mesh castShadow receiveShadow material={clay(colour)} {...mesh}>
      {children}
      <Ink />
    </mesh>
  );
}
