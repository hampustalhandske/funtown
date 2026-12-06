import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import type { Group } from "three";
import { Clay, TONES } from "./clay.tsx";
import type { Spot } from "../layout.ts";
import { WALK_SPEED } from "../folk.ts";
import { motion } from "../Pace.tsx";

// Plates go in their own element beside the React root: drei's default target changes once the canvas connects.
export const plates = { current: document.getElementById("plates")! };

/** The shortest signed turn from angle `from` to `to`. */
export const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

type MoverProps = { to: Spot; from?: Spot; speed?: number; facing: number; children: ReactNode };

/**
 * Walks its children to `to` at `speed` units a second, facing the way it goes, then turns to `facing`; it appears at `from`,
 * else at its first `to`.
 */
export function Mover({ to, from, speed = WALK_SPEED, facing, children }: MoverProps) {
  const ref = useRef<Group>(null);
  const [start] = useState({ ...(from ?? to), facing });
  useFrame(({ clock }, delta) => {
    const g = ref.current!;
    const dt = Math.min(delta, 0.1);
    const [dx, dz] = [to.x - g.position.x, to.z - g.position.z];
    const d = Math.hypot(dx, dz);
    const walking = d > 0.01;
    if (walking) {
      motion.walking = true;
      const step = Math.min(d, speed * dt);
      g.position.x += (dx / d) * step;
      g.position.z += (dz / d) * step;
    }
    g.position.y = walking ? Math.abs(Math.sin(clock.elapsedTime * 12)) * 0.08 : 0;
    g.rotation.y += turn(g.rotation.y, walking ? Math.atan2(dx, dz) : facing) * Math.min(1, dt * 8);
  });
  return <group ref={ref} position={[start.x, 0, start.z]} rotation-y={start.facing}>{children}</group>;
}

/** A gentle up-and-down at its own pace, so a crowd doesn't move in step. */
export function Bob({ speed = 2, height = 0.03, children }: { speed?: number; height?: number; children: ReactNode }) {
  const ref = useRef<Group>(null);
  const [phase] = useState(() => Math.random() * Math.PI * 2);
  useFrame(({ clock }) => {
    ref.current!.position.y = (Math.sin(clock.elapsedTime * speed + phase) + 1) * height;
  });
  return <group ref={ref}>{children}</group>;
}

/** Three little stars circling over a stuck head. */
export function Dizzy() {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    ref.current!.rotation.y = clock.elapsedTime * 1.8;
  });
  return (
    <group ref={ref} position={[0, 1.3, -0.1]}>
      {[0, 2.1, 4.2].map((a) => (
        <Clay key={a} colour={TONES.gold} position={[Math.sin(a) * 0.32, Math.sin(a * 2) * 0.04, Math.cos(a) * 0.32]}>
          <octahedronGeometry args={[0.06]} />
        </Clay>
      ))}
    </group>
  );
}

type PickProps = { id: string; height: number; plate: string | null; /** Where the plate floats instead of `height` above the middle: [across, up, forward]. */ offset?: [number, number, number]; disabled?: boolean; onPick: () => void; onHover: (id: string | null) => void; children: ReactNode };

/** Makes its children hoverable and clickable as `id` (not when `disabled`); shows `plate`, when given, as a name plate `height` above them (or at `offset`) that moves with them. */
export function Pick({ id, height, plate, offset, disabled = false, onPick, onHover, children }: PickProps) {
  const stop = (e: ThreeEvent<PointerEvent | MouseEvent>) => e.stopPropagation();
  return (
    <group
      onClick={disabled ? undefined : (e) => {
        stop(e);
        onPick();
      }}
      onPointerOver={disabled ? undefined : (e) => {
        stop(e);
        onHover(id);
      }}
      onPointerOut={disabled ? undefined : () => onHover(null)}>
      {children}
      {plate !== null && (
        <Html center portal={plates} zIndexRange={[100, 1]} className="plate" position={offset ?? [0, height, 0]}>
          {plate}
        </Html>
      )}
    </group>
  );
}

/**
 * The name of the thing under the pointer, among `keys` (the keys of the things that can be hovered). A hovered thing that
 * leaves `keys` takes its hover with it, so its plate can't come back on its own; the body cursor is a pointer while one is hovered.
 */
export function useHover(keys: string[]): [string | null, (key: string | null) => void] {
  const [hover, setHover] = useState<string | null>(null);
  const hovered = hover !== null && keys.includes(hover);
  useEffect(() => {
    if (hover !== null && !hovered) setHover(null);
    document.body.style.cursor = hovered ? "pointer" : "";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hover, hovered]);
  return [hover, setHover];
}
