import { useMemo, type MutableRefObject } from "react";
import { Canvas } from "@react-three/fiber";
import { Pace } from "./Pace.tsx";
import { BOARD_KEY } from "./BoardFace.tsx";
import { Classroom, ROOM_BOUNDS, type ClassroomProps } from "./Classroom.tsx";
import { useHover } from "./kit/actors.tsx";
import { avatarFor } from "./kit/avatars.ts";
import type { Drawn } from "./folk.ts";
import type { Placed } from "./layout.ts";
import { keyOf } from "./placed.ts";
import type { Walks } from "./walk.ts";
import type { Door } from "./mark.ts";
import { GROUND, Rig, Sun } from "./stage.tsx";
import { TownScene } from "./TownScene.tsx";
import { boundsOf, FOV } from "./view.ts";

type Props = {
  /** The id of the king's chosen preset (`Town.avatar`); absent or unknown shows the default. */
  avatar?: string;
  placed: Placed[];
  /** `placed` with the characters just gone still walking off, and the walks going: see `TownScene`. */
  drawn: Drawn[];
  walks: Walks;
  /** The words a thing's hover plate shows. */
  name: (p: Placed) => string;
  onPick: (p: Placed) => void;
  /** When set, the canvas shows this house's classroom in place of the town. */
  inside?: ClassroomProps;
  /** Filled while the town shows with a function that gives every house's door on the screen, in pixels from its middle, as the camera is now. */
  doors?: MutableRefObject<(() => Door[]) | null>;
  /** The page has lost the server: the town draws nothing until it is back. */
  lost?: boolean;
};

/** The canvas and its camera, with the town on its island or, when `inside` is set, a house's classroom in its own light on its own floor. */
export function Village({ avatar, placed, drawn, walks, name, onPick, inside, doors, lost = false }: Props) {
  const look = avatarFor(avatar);
  const bounds = useMemo(() => (inside ? ROOM_BOUNDS : boundsOf(placed)), [inside, placed]);
  const [hover, setHover] = useHover(inside ? [...inside.placed.filter((p) => p.kind !== "observer").map(keyOf), BOARD_KEY] : placed.map(keyOf));
  return (
    <Canvas frameloop="never" shadows="percentage" camera={{ fov: FOV, position: [0, 30, 30] }} onPointerMissed={() => setHover(null)}>
      {inside ? (
        <>
          <color attach="background" args={[GROUND]} />
          <hemisphereLight args={["#fff8ec", "#b9a98f", 1.6]} />
          <Sun bounds={bounds} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.26, 0]} receiveShadow>
            <planeGeometry args={[400, 400]} />
            <meshLambertMaterial color={GROUND} />
          </mesh>
          <Classroom key={inside.house.cwd} {...inside} look={look} hover={hover} onHover={setHover} />
        </>
      ) : (
        <TownScene placed={placed} drawn={drawn} walks={walks} name={name} onPick={onPick} hover={hover} onHover={setHover} doors={doors} />
      )}
      <Rig bounds={bounds} inRoom={!!inside} pressed={inside?.pressed} />
      <Pace lost={lost} />
    </Canvas>
  );
}
