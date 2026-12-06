import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { DirectionalLight, Vector3 } from "three";
import { motion } from "./Pace.tsx";
import { boardView, kingsView, viewOf, type Bounds } from "./view.ts";

/** The colour of the ground the canvas shows beyond the scene. */
export const GROUND = "#efe6d6";

/** The squared distance under which the camera has arrived. */
const EASED = 1e-4;

/** Moves the camera, gently, to where the whole of `bounds` fits the window, or, `inRoom` (inside a house), to the king's place in front of the board, or close at the board when `pressed` too. */
export function Rig({ bounds, inRoom = false, pressed = false }: { bounds: Bounds; inRoom?: boolean; pressed?: boolean }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const goal = useMemo(() => {
    const aspect = size.width / size.height;
    const view = inRoom ? (pressed ? boardView(aspect) : kingsView(aspect)) : viewOf(bounds, aspect);
    return { position: view.camera.position, target: view.target };
  }, [inRoom, pressed, inRoom ? "" : bounds.key, size.width, size.height]);
  const look = useRef<Vector3 | null>(null);
  useFrame((_, dt) => {
    if (!look.current) {
      look.current = goal.target.clone();
      camera.position.copy(goal.position);
    }
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 3);
    camera.position.lerp(goal.position, k);
    look.current.lerp(goal.target, k);
    camera.lookAt(look.current);
    if (camera.position.distanceToSquared(goal.position) > EASED || look.current.distanceToSquared(goal.target) > EASED) motion.easing = true;
  });
  return null;
}

/** The sun: a shadow-casting light whose shadow covers `bounds`. */
export function Sun({ bounds }: { bounds: Bounds }) {
  const light = useRef<DirectionalLight>(null);
  const [cx, cz] = [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2];
  const half = Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2 + 4;
  useEffect(() => {
    const sun = light.current!;
    sun.target.position.set(cx, 0, cz);
    sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, far: 80 });
    sun.shadow.camera.updateProjectionMatrix();
  }, [cx, cz, half]);
  return <directionalLight ref={light} position={[cx + 6, 16, cz + 9]} intensity={1.8} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005} shadow-normalBias={0.03} />;
}
