import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import type { Drawn } from "./folk.ts";
import { groundHeight } from "./island.ts";
import { turn } from "./kit/actors.tsx";
import { motion } from "./Pace.tsx";
import type { Spot } from "./layout.ts";
import { nextChange, stepOf, walkEnd, walksAfter, type Walk, type Walks } from "./walk.ts";

/**
 * The walks going now, kept as the drawn things change: each render works out what `drawn` changed from the last one
 * (`walksAfter`), and the page draws again at the next change (`nextChange`: a parcel laid, a walk over), so what shows a walk (its flag, its parcel, its words) follows it.
 */
export function useWalks(drawn: Drawn[]): Walks {
  const last = useRef<{ drawn: Drawn[]; walks: Walks }>({ drawn: [], walks: new Map() });
  if (last.current.drawn !== drawn) last.current = { drawn, walks: walksAfter(last.current.walks, last.current.drawn, drawn, Date.now()) };
  const { walks } = last.current;
  const [, redraw] = useState(0);
  const change = nextChange(walks, Date.now());
  useEffect(() => {
    if (change === Infinity) return;
    const timer = setTimeout(() => redraw((n) => n + 1), Math.max(0, change - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [change]);
  return walks;
}

type WalkerProps = { at: Spot; facing: number; walk: Walk | undefined; /** On a room's flat floor (height 0), not the island's ground. */ flat?: boolean; children: ReactNode };

/**
 * Stands its children at `at`, facing `facing`, on the ground there; while `walk` goes it puts them along its route by the clock,
 * facing the way they go, and tells the frame pace someone walks (`motion.walking`). It sits wherever its walk is at the first
 * frame, so a folk drawn mid-walk is not moved.
 */
export function Walker({ at, facing, walk, flat = false, children }: WalkerProps) {
  const heightAt = (x: number, z: number) => (flat ? 0 : groundHeight(x, z));
  const ref = useRef<Group>(null);
  const latest = useRef(walk);
  latest.current = walk;
  const [start] = useState(() => (walk !== undefined && Date.now() < walkEnd(walk) ? stepOf(walk, Date.now()) : { ...at, y: heightAt(at.x, at.z), yaw: facing }));
  useFrame((_, delta) => {
    const g = ref.current!;
    const dt = Math.min(delta, 0.1);
    const now = Date.now();
    const w = latest.current;
    if (w !== undefined && now < walkEnd(w)) {
      const s = stepOf(w, now);
      motion.walking = true;
      g.position.set(s.x, heightAt(s.x, s.z), s.z);
      g.rotation.y += turn(g.rotation.y, s.yaw) * Math.min(1, dt * 8);
    } else {
      g.position.set(at.x, heightAt(at.x, at.z), at.z);
      g.rotation.y += turn(g.rotation.y, facing) * Math.min(1, dt * 8);
    }
  });
  return <group ref={ref} position={[start.x, start.y, start.z]} rotation-y={start.yaw}>{children}</group>;
}
