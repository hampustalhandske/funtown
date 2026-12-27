import { useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from "react";
import { useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import { actOf, atTable } from "./acts.ts";
import { Animal, FolkLayer } from "./Folk.tsx";
import type { Drawn } from "./folk.ts";
import { Pick } from "./kit/actors.tsx";
import { avatarFor } from "./kit/avatars.ts";
import { castleHill } from "./castle.ts";
import { CASTLE_TURN, HILL } from "./hill.ts";
import { SEAT_TOP, QUEEN_SEAT, YOUR_THRONE } from "./court.ts";
import { courtFurniture } from "./furniture.ts";
import { Queen, You } from "./People.tsx";
import { Glows, useLight } from "./Glow.tsx";
import { World } from "./World.tsx";
import { houseParts, signpostParts } from "./houseParts.ts";
import { chimneyOf, doorOf, hash, HOUSE_TARGET, planOf } from "./houses.ts";
import { groundHeight } from "./island.ts";
import type { Placed, Spot } from "./layout.ts";
import { keyOf } from "./placed.ts";
import { SIGNPOST_FACING, SIGNPOST_TARGET } from "./signpost.ts";
import { HandFlag } from "./Flag.tsx";
import { houseFlagParts, tableSlipParts } from "./flag.ts";
import { PartList, Parts } from "./parts.tsx";
import { Boats, MarkRing, Puffs } from "./VillageFx.tsx";
import { Fires, StopSigns, Water, type Blaze, type Sign, type Throw } from "./Fire.tsx";
import { hitOf } from "./rig.ts";
import { bucketOf, roofOf, splashOf } from "./fire.ts";
import { doorPaths, treeParts, treesFor, village } from "./village.ts";
import { PARCEL, parcelParts, tiltOf } from "./parcels.ts";
import { carrying, drawnFlag, gaitOf, type Walks } from "./walk.ts";
import { Walker } from "./Walker.tsx";
import type { Door } from "./mark.ts";

/** The village's boats and the parts of it that stay put, built once: the quay, the square and the lanes, the castle's stonework and the forecourt's furniture. */
const HARBOUR = village();
const STONEWORK = [...castleHill().parts, ...courtFurniture().parts, ...HARBOUR.parts.parts];
/** Where a house's name plate floats: beside its roof, to the right on the screen, never above it. */
const PLATE_BESIDE: [number, number, number] = [2.9, 1.7, 0];
/** Where a person sitting on a throne at (x, z) has their hips: on the dais, at the top of the cushion. */
const seated = ({ x, z }: Spot): [number, number, number] => [x, HILL.top + SEAT_TOP, z];
/** Where something at (x, z) stands: the ground's height there. */
const on = ({ x, z }: Spot): [number, number, number] => [x, groundHeight(x, z), z];

/** How high above the ground a house's door is read on the screen. */
const DOOR_HEIGHT = 0.3;

/** Gives `where` a function that reads each house's door on the screen with the camera as it is when called, or null while the town is not shown. */
function Doors({ placed, where }: { placed: Placed[]; where: MutableRefObject<(() => Door[]) | null> }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const latest = useRef(placed);
  latest.current = placed;
  useEffect(() => {
    where.current = () => {
      camera.updateMatrixWorld();
      return latest.current.flatMap((p) => {
        if (p.kind !== "building") return [];
        const { x, z } = doorOf(p);
        const v = new Vector3(x, groundHeight(x, z) + DOOR_HEIGHT, z).project(camera);
        return [{ cwd: p.cwd, x: (v.x * size.width) / 2, y: (-v.y * size.height) / 2 }];
      });
    };
    return () => {
      where.current = null;
    };
  }, [camera, size, where]);
  return null;
}

/** How high above its spot a thing's name plate floats. */
const plateHeight = (p: Placed) =>
  p.kind === "building" ? 2.3 : p.kind === "parcel" ? 0.9 : p.kind === "signpost" ? 1.5 : p.kind === "queen" || p.kind === "you" ? 2.7 : p.pose === "wait" ? 2.4 : 2.1;

type Props = {
  placed: Placed[];
  /** `placed` with the characters that just left still walking off (`useDeparted`), and the walks going (`useWalks`), both worked out by the page, which the hidden list reads too. */
  drawn: Drawn[];
  walks: Walks;
  /** The words a thing's hover plate shows. */
  name: (p: Placed) => string;
  onPick: (p: Placed) => void;
  /** The scene's hover, which the canvas owns so the town and the classroom share one. */
  hover: string | null;
  onHover: (key: string | null) => void;
  /** Filled with a function that gives every house's door on the screen, in pixels from its middle, as the camera is now. */
  doors?: MutableRefObject<(() => Door[]) | null>;
};

/**
 * The town: the island with the castle on its hill, the harbour village, the forecourt's table and thrones with you and the Queen
 * on them, a toy-harbour house per building with its chimney puffing while it is busy, and everyone placed by `layout`.
 * A marked house wears a white ring and shows its name plate, as a hovered thing does.
 */
export function TownScene({ placed, drawn: shown, walks, name, onPick, hover, onHover, doors }: Props) {
  const light = useLight();
  const pick = (p: Placed, children: ReactNode, disabled = false) => (
    <Pick
      id={keyOf(p)}
      height={plateHeight(p)}
      offset={p.kind === "building" ? PLATE_BESIDE : undefined}
      plate={keyOf(p) === hover || (p.kind === "building" && p.marked) ? name(p) : null}
      disabled={disabled}
      onPick={() => onPick(p)}
      onHover={onHover}>
      {children}
    </Pick>
  );

  // The houses' parts and the trees stay as they are until a house comes, goes, turns or changes colour; busy and marked change often and are drawn apart.
  const buildings = placed.filter((p): p is Extract<Placed, { kind: "building" }> => p.kind === "building");
  const shape = buildings.map((b) => `${b.cwd}|${b.colour}|${b.at.x}|${b.at.z}|${b.facing}|${b.variant}`).join("\n");
  const parts = useMemo(() => {
    const list = new PartList();
    const doorsOf = buildings.map(doorOf);
    for (const b of buildings) houseParts(list, b);
    doorPaths(list, doorsOf, HARBOUR.lane);
    treeParts(list, treesFor(buildings.map((b) => b.at), doorsOf));
    return [...STONEWORK, ...list.parts];
    // `shape` is everything the parts are made from.
  }, [shape]);

  // The still things that come and go with the State: each flagged house's flag, the head's slip on the table and each signpost.
  // The head's slip lies on the table only once it has got there; on its way it still carries it.
  const head = placed.find((p): p is Extract<Placed, { kind: "lead" | "hat" }> => (p.kind === "lead" || p.kind === "hat") && atTable(p, gaitOf(walks, keyOf(p), Date.now())));
  const note = placed.find((p): p is Extract<Placed, { kind: "queen" }> => p.kind === "queen")?.note ?? null;
  const flagged = buildings.filter((b) => b.flag);
  const posts = placed.filter((p): p is Extract<Placed, { kind: "signpost" }> => p.kind === "signpost");
  const stillKey = [
    ...flagged.map((b) => `${b.at.x}|${b.at.z}|${b.facing}|${b.variant}`), head ? `${head.colour}|${note === head.id}` : "",
    ...posts.map((p) => `${p.at.x}|${p.at.z}|${p.away}|${p.colour}`),
  ].join("\n");
  const stillParts = useMemo(() => {
    const list = new PartList();
    for (const b of flagged) houseFlagParts(list, b);
    if (head) tableSlipParts(list, head.colour, note === head.id);
    for (const p of posts) signpostParts(list, p);
    return list.parts;
    // `stillKey` is everything the parts are made from.
  }, [stillKey]);

  // The parcels that lie on the pile or a doorstep are parts, drawn again when one comes, goes, moves or gains her note; the one a
  // lead is still carrying is in its arms, not here.
  const held = carrying(walks, Date.now());
  const laid = placed.filter((p): p is Extract<Placed, { kind: "parcel" }> => p.kind === "parcel" && !held.has(keyOf(p)));
  const laidKey = laid.map((p) => `${p.at.x}|${p.at.z}|${p.lift}|${p.facing}|${p.colour}|${p.note}|${p.number}`).join("\n");
  const parcelPieces = useMemo(() => {
    const list = new PartList();
    for (const p of laid) parcelParts(list, p);
    return list.parts;
    // `laidKey` is everything the parts are made from.
  }, [laidKey]);
  /** The parcel in the arms of the folk `key`, if it carries one. */
  const heldBy = (key: string) => {
    const parcel = [...held].find(([, folk]) => folk === key)?.[0];
    return placed.find((p): p is Extract<Placed, { kind: "parcel" }> => p.kind === "parcel" && keyOf(p) === parcel);
  };

  // Fire on each burning house's roof, the water its lead throws at it, and the stop sign over each stuck character's head (the loud one's rocks).
  const blazes: Blaze[] = buildings.flatMap((b) => (b.fire === "none" ? [] : [{ key: b.cwd, form: b.fire, at: roofOf(b), facing: b.facing }]));
  const throws: Throw[] = placed.flatMap((p) => {
    const house = p.kind === "lead" && p.pose === "bucket" ? buildings.find((b) => b.cwd === p.cwd) : undefined;
    return p.kind === "lead" && house ? [{ key: keyOf(p), from: bucketOf(p), to: splashOf(house) }] : [];
  });
  const signs: Sign[] = placed.flatMap((p) =>
    (p.kind === "lead" || p.kind === "hat") && p.sign ? [{ x: p.at.x, y: groundHeight(p.at.x, p.at.z) + hitOf(p.animal).height, z: p.at.z, rocks: p.sign === "rocks" }] : []);

  const thing = (p: Drawn) => {
    switch (p.kind) {
      case "building": {
        // The house itself is instanced parts, which take no clicks; an unseen box round it takes them.
        const { eaves, roofHeight } = planOf(p.variant);
        return (
          <group position={on(p.at)}>
            {pick(
              p,
              <mesh visible={false} position={[0, (eaves + roofHeight) / 2 - 0.3, 0]} rotation-y={p.facing}>
                <boxGeometry args={[HOUSE_TARGET.width, eaves + roofHeight + 0.6, HOUSE_TARGET.depth]} />
              </mesh>,
            )}
          </group>
        );
      }
      case "parcel": {
        // The box is instanced parts, which take no clicks; an unseen box over it takes them. One in a lead's arms is not here.
        if (held.has(keyOf(p))) return null;
        return (
          <group position={[p.at.x, groundHeight(p.at.x, p.at.z) + p.lift, p.at.z]} rotation-y={p.facing + tiltOf(p.number)}>
            {pick(
              p,
              <mesh visible={false} position={[0, PARCEL.h / 2 + 0.05, 0]}>
                <boxGeometry args={[PARCEL.w + 0.08, PARCEL.h + 0.3, PARCEL.d + 0.08]} />
              </mesh>,
            )}
          </group>
        );
      }
      case "signpost": {
        // The post is instanced parts, which take no clicks; an unseen box round it and its arrow takes them, ending before the house's.
        const { back, out, depth, height } = SIGNPOST_TARGET;
        return (
          <group position={on(p.at)} rotation-y={SIGNPOST_FACING}>
            {pick(
              p,
              <mesh visible={false} position={[(p.away * (out - back)) / 2, height / 2, 0]}>
                <boxGeometry args={[back + out, height, depth]} />
              </mesh>,
            )}
          </group>
        );
      }
      case "you":
        return <group position={seated(p.at)} rotation-y={CASTLE_TURN + YOUR_THRONE.yaw}><You look={avatarFor(p.avatar)} /></group>;
      case "queen":
        return (
          <group position={seated(p.at)} rotation-y={CASTLE_TURN + QUEEN_SEAT.yaw}>
            {p.id === null ? <Queen state={p.state} /> : pick(p, <Queen state={p.state} flag={p.flag} />)}
          </group>
        );
      case "lead":
      case "hat": {
        // A leaver walks its lane in the time it is drawn, out of the pointer's reach. One in the line holds its flag and slip;
        // a climber holds them still, and one going home furls its flag.
        const leaving = p.leftAt !== undefined;
        const gait = gaitOf(walks, keyOf(p), Date.now());
        // One inside its house is not drawn, has nothing to point at and does not move the frame pace, unless it is on its way out or in.
        if (p.pose === "inside" && gait === undefined) return null;
        const mode = drawnFlag(p, gait);
        const flag = mode === null ? undefined : <HandFlag mode={mode} />;
        return (
          <Walker at={p.at} facing={p.facing} walk={walks.get(keyOf(p))}>
            {pick(p, <Animal costume={p} colour={p.colour} act={actOf(p, gait)} seed={hash(p.id)} note={gait === "carry" ? heldBy(keyOf(p))?.note === true : note === p.id} laid={atTable(p, gait)} held={flag} faded={p.ended === true} />, leaving)}
          </Walker>
        );
      }
    }
  };

  return (
    <>
      <World light={light} />
      <Parts parts={parts} />
      <Parts parts={stillParts} />
      <Parts parts={parcelPieces} />
      <Glows parts={parts} lamps={light.lamps} />
      <Boats boats={HARBOUR.boats} />
      <Puffs mouths={buildings.filter((b) => b.busy).map(chimneyOf)} />
      <Fires blazes={blazes} />
      <Water throws={throws} />
      <StopSigns signs={signs} />
      {buildings.filter((b) => b.marked).map((b) => <MarkRing key={b.cwd} at={b.at} />)}
      {doors && <Doors placed={placed} where={doors} />}
      <FolkLayer>{shown.map((p) => <group key={keyOf(p)}>{thing(p)}</group>)}</FolkLayer>
    </>
  );
}
