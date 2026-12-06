import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import type { Avatar } from "./kit/avatars.ts";
import type { HatKind } from "./kit/palette.ts";
import { Figure } from "./kit/parts.tsx";
import { Door, Floor, SIDE_WALL_HEIGHT, SeatedFigure, TeacherDesk, Wall, WALL_HEIGHT, Whiteboard } from "./kit/classroom.tsx";
import {
  AISLE_END, BOARD, BOARD_HEIGHT, BOARD_SIZE, DOOR, FACE_Z, FRONT, LEAVE_MS, OBSERVER, PRESSED, PRESS_MS, drawn, nextMoveAt, seatsAfter, type Drawn, type InPlaced, type Seats,
} from "./interior.ts";
import { paintBoard } from "./board-paint.ts";
import { FONT } from "./board-press-paint.ts";
import { coinAt, piecesOf } from "./board-pieces.ts";
import { linesOf, type Words } from "./board-words.ts";
import { FACE, type Board, type Picture } from "./trail.ts";
import { keyOf, type Pose } from "./layout.ts";
import type { Bounds } from "./view.ts";
import type { House } from "../../../server/types.ts";
import { WALK_SPEED } from "./folk.ts";
import { Bob, Body, Dizzy, Mover, Pick } from "./kit/actors.tsx";

/** The hover key of the board itself, which a click presses. */
export const BOARD_KEY = "board";

/** What the classroom shows: the house's places, the whiteboard's trail (`pressed`: close up, with its words), the words for hover plates and what a click does (`onPress` presses the board, or steps back from it). */
export type ClassroomProps = {
  house: House;
  placed: InPlaced[];
  board: Board;
  pressed: boolean;
  onPress: () => void;
  name: (p: InPlaced) => string;
  onPick: (p: InPlaced) => void;
};

/** What `Village` hands the classroom: the look the observer wears and the scene's hover, which it owns so the town and the classroom share one. */
type SceneProps = { look: Avatar; hover: string | null; onHover: (key: string | null) => void };

/** The floor's extent: symmetric about the aisle, wide and deep enough for everything in `placed`, with a margin. */
export function roomOf(placed: InPlaced[]) {
  let [half, maxZ] = [5.6, 0];
  for (const p of placed) {
    if (p.kind === "parcel") continue;
    half = Math.max(half, Math.abs(p.at.x) + 0.8);
    maxZ = Math.max(maxZ, p.at.z + 1);
  }
  return { minX: -half, maxX: half, minZ: BOARD.z - 0.05, maxZ };
}

/** The classroom's extent for the camera: the floor, the tall front wall behind the whiteboard and the low side walls. */
export function roomBounds(placed: InPlaced[]): Bounds {
  const { minX, maxX, minZ, maxZ } = roomOf(placed);
  const tops: Bounds["tops"] = [[minX, WALL_HEIGHT, minZ], [maxX, WALL_HEIGHT, minZ], [minX, SIDE_WALL_HEIGHT, maxZ], [maxX, SIDE_WALL_HEIGHT, maxZ]];
  return { minX, maxX, minZ, maxZ, tops, margin: [0.97, 0.9], key: ["room", minX, maxX, minZ, maxZ].join() };
}

/** The face is unlit: a touch darker than its paint keeps it from glaring beside the lit room. */
const FACE_TINT = "#f3f0ea";
/** How fast the king walks the press: the whole way, up the aisle and then the step right, takes `PRESS_MS`. */
const KING_SPEED = (Math.hypot(OBSERVER.x - AISLE_END.x, OBSERVER.z - AISLE_END.z) + Math.hypot(AISLE_END.x - PRESSED.x, AISLE_END.z - PRESSED.z)) / (PRESS_MS / 1000);
/** How much taller than a student a lead stands. */
const LEAD_SCALE = 1.25;
/** A leaver walks fast enough to cover the longest walk to the door in this share of `LEAVE_MS`, the rest being slack for turning and slow frames. */
const LEAVE_SHARE = 0.75;

/** A coin's invisible target for the pointer: how far across it reaches from its middle, and how high its name plate floats above it. */
const COIN_HIT = 0.26;
const COIN_PLATE = 0.4;

const plateHeight = (p: InPlaced) =>
  p.kind === "hat" ? (p.pose === "queue" ? 2.2 : 1.7) : p.kind === "lead" ? (p.pose === "queue" ? 2.7 : 2.3) : 1.8;

/** A worker on its stool: nodding when working or asking (the crown on the board is the one sign), askew with stars when stuck. */
function Pupil({ pose, colour, hat }: { pose: Pose; colour: string; hat: HatKind }) {
  if (pose === "stuck") {
    return <group rotation={[0, 0, 0.3]}><SeatedFigure colour={colour} hat={hat}><Dizzy /></SeatedFigure></group>;
  }
  return (
    <Bob speed={pose === "queue" ? 3 : 2} height={0.015}>
      <SeatedFigure colour={colour} hat={hat} />
    </Bob>
  );
}

/**
 * The whiteboard's painted face: the trail on one canvas texture, on a plain unlit plane just in front of the board's white
 * backing. `picture` and `words` are each held as one object while they stay the same by value, so the face is repainted
 * only when what it shows changes: at rest the picture, pressed the words too. A pressed face's words are in the bundled
 * font: it is painted at once with its shrunk picture alone, and again with the words once the font has loaded (or failed
 * to, when they use the fallback font). A click on
 * it presses the board.
 */
function BoardFace({ picture, words, pressed, onPress, onHover }: { picture: Picture; words: Words; pressed: boolean; onPress: () => void; onHover: (key: string | null) => void }) {
  const [canvas, texture] = useMemo(() => {
    const face = document.createElement("canvas");
    [face.width, face.height] = [FACE.width, FACE.height];
    const map = new CanvasTexture(face);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    return [face, map] as const;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  const [fontReady, setFontReady] = useState(false);
  useEffect(() => {
    if (!pressed || fontReady) return;
    let waiting = true;
    // A font that fails to load still lets the words paint, in the canvas's fallback font, and says why on the console.
    document.fonts.load(`700 24px ${FONT}`, linesOf(words).join(" ")).then(
      () => waiting && setFontReady(true),
      (err: unknown) => {
        console.warn("the board's font did not load; its words use the fallback font", err);
        if (waiting) setFontReady(true);
      },
    );
    return () => {
      waiting = false;
    };
  }, [pressed, fontReady, words]);
  const shown = pressed && fontReady ? words : null;
  useLayoutEffect(() => {
    paintBoard(canvas.getContext("2d")!, picture, pressed, shown);
    texture.needsUpdate = true;
  }, [picture, pressed, shown, canvas, texture]);
  return (
    <Pick id={BOARD_KEY} height={0} plate={null} onPick={onPress} onHover={onHover}>
      <mesh position={[BOARD.x, BOARD_HEIGHT, BOARD.z + FACE_Z]}>
        <planeGeometry args={[BOARD_SIZE.width, BOARD_SIZE.height]} />
        <meshBasicMaterial map={texture} color={FACE_TINT} toneMapped={false} />
      </mesh>
    </Pick>
  );
}

/**
 * The king, you: at the back of the aisle facing the board, or at the board after the press. The walk goes by way of the
 * aisle's end (which keeps clear of the stations) and takes `PRESS_MS` whichever way it goes, in the gait every walker in the
 * town has (`Mover`).
 */
function King({ look, pressed }: { look: Avatar; pressed: boolean }) {
  const [onAisle, setOnAisle] = useState(false);
  const was = useRef(pressed);
  useLayoutEffect(() => {
    if (was.current === pressed) return;
    const from = was.current ? PRESSED : OBSERVER;
    was.current = pressed;
    setOnAisle(true);
    const timer = setTimeout(() => setOnAisle(false), (Math.hypot(from.x - AISLE_END.x, from.z - AISLE_END.z) / KING_SPEED) * 1000);
    return () => clearTimeout(timer);
  }, [pressed]);
  const to = onAisle ? AISLE_END : pressed ? PRESSED : OBSERVER;
  return <Mover to={to} speed={KING_SPEED} facing={Math.PI}><Bob speed={1.2}><Figure colour={look.coat} hat={look.hat} skin={look.skin} /></Bob></Mover>;
}

/**
 * The seats of `house`'s room (`seatsAfter`), kept from one state to the next while the same house is shown, and worked
 * out afresh when another is (everyone at once in their places). It renders again when the next waiting move comes due.
 */
export function useSeats(house: House | undefined): Seats {
  const kept = useRef<{ cwd?: string; seats: Seats }>({ seats: {} });
  const [tick, redraw] = useState(0);
  // `tick` is the clock reaching a waiting move.
  const seats = useMemo(
    () => (house ? seatsAfter(kept.current.cwd === house.cwd ? kept.current.seats : {}, house, Date.now()) : {}),
    [house, tick],
  );
  kept.current = { cwd: house?.cwd, seats };
  const due = house ? nextMoveAt(seats, house, Date.now()) : Infinity;
  useEffect(() => {
    if (due === Infinity) return;
    const timer = setTimeout(() => redraw((n) => n + 1), due - Date.now());
    return () => clearTimeout(timer);
  }, [due, tick]);
  return seats;
}

/** `value`, held as the same object while it stays the same by value (its JSON), so what is built from it is built only when it truly changes. */
function useByValue<T>(value: T): T {
  const kept = useRef(value);
  if (JSON.stringify(kept.current) !== JSON.stringify(value)) kept.current = value;
  return kept.current;
}

/**
 * A house's classroom: leads at the front, workers at their stations along the walls (`useSeats`), the whiteboard behind with its clay pieces (the cap, the crown, a coin
 * for each open PR, the chest) and the observer at the back.
 * Whoever is there when the room first shows stands at their place; a lead or subagent that comes later walks in from the door,
 * and one that goes walks to the door, out of reach of the pointer, and is dropped `LEAVE_MS` after it went. A worker that changes station walks there.
 */
export function Classroom({ placed, board: given, pressed, onPress, name, onPick, look, hover, onHover }: ClassroomProps & SceneProps) {
  const room = useMemo(() => roomOf(placed), [placed]);
  const [width, depth] = [room.maxX - room.minX, room.maxZ - room.minZ];
  const { words: givenWords, ...givenPicture } = given;
  const picture = useByValue(givenPicture);
  const words = useByValue(givenWords);
  const pieces = useMemo(() => Object.values(piecesOf(picture, pressed)).flat(), [picture, pressed]);
  // Each open PR's place in the room, which its coin on the board is picked and hovered as.
  const parcels = new Map(placed.flatMap((p) => (p.kind === "parcel" ? [[p.number, p] as const] : [])));

  const before = useRef<Drawn[]>([]);
  const shown = drawn(before.current, placed, Date.now());
  before.current = shown;
  const [tick, redraw] = useState(0);
  const firstLeft = Math.min(...shown.flatMap((p) => (p.leftAt === undefined ? [] : [p.leftAt])));
  useEffect(() => {
    if (firstLeft === Infinity) return;
    const timer = setTimeout(() => redraw((n) => n + 1), Math.max(0, firstLeft + LEAVE_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [firstLeft, tick]);
  // The farthest any lead or subagent has stood from the door in this room: a leaver's speed is set so it gets there in time.
  const reach = useRef(0);
  for (const p of placed) if (p.kind === "lead" || p.kind === "hat") reach.current = Math.max(reach.current, Math.hypot(p.at.x - DOOR.x, p.at.z - DOOR.z));
  const leaveSpeed = Math.max(WALK_SPEED, reach.current / ((LEAVE_MS / 1000) * LEAVE_SHARE));
  const mounted = useRef(false);
  const arriving = mounted.current;
  useEffect(() => {
    mounted.current = true;
  }, []);

  const pick = (p: Drawn, children: ReactNode) => (
    <Pick id={keyOf(p)} height={plateHeight(p)} plate={keyOf(p) === hover ? name(p) : null} disabled={p.leftAt !== undefined} onPick={() => onPick(p)} onHover={onHover}>{children}</Pick>
  );
  const speedOf = (p: Drawn) => (p.leftAt === undefined ? WALK_SPEED : leaveSpeed);
  const thing = (p: Drawn) => {
    switch (p.kind) {
      case "observer":
        return <King look={look} pressed={pressed} />;
      case "parcel":
        return null; // an open PR is a coin on the board, drawn and picked below
      case "lead":
        return <Mover to={p.at} from={arriving ? DOOR : undefined} speed={speedOf(p)} facing={0}>{pick(p, <group scale={LEAD_SCALE}><Body pose={p.pose} colour={p.colour} hat="cap" /></group>)}</Mover>;
      case "hat":
        // A worker faces its station, on the wall beside it.
        return (
          <Mover to={p.at} from={arriving ? DOOR : undefined} speed={speedOf(p)} facing={p.at.x < 0 ? -Math.PI / 2 : Math.PI / 2}>
            {pick(p, p.standing ? <Body pose={p.pose} colour={p.colour} hat={p.hat} /> : <Pupil pose={p.pose} colour={p.colour} hat={p.hat} />)}
          </Mover>
        );
    }
  };

  return (
    <>
      <group position={[(room.minX + room.maxX) / 2, 0, (room.minZ + room.maxZ) / 2]}><Floor width={width} depth={depth} /></group>
      <group position={[(room.minX + room.maxX) / 2, 0, room.minZ - 0.15]}><Wall length={width + 0.6} height={WALL_HEIGHT} /></group>
      {[room.minX - 0.15, room.maxX + 0.15].map((x) => (
        <group key={x} position={[x, 0, (room.minZ + room.maxZ) / 2]} rotation-y={Math.PI / 2}><Wall length={depth} height={SIDE_WALL_HEIGHT} /></group>
      ))}
      <group position={[room.maxX - 0.03, 0, DOOR.z]}><Door /></group>
      <Whiteboard at={[BOARD.x, BOARD_HEIGHT, BOARD.z]} pieces={pieces} />
      {picture.coins.map((coin) => {
        const p = parcels.get(coin.number);
        if (!p) return null;
        const [x, y, z] = coinAt(coin, pressed);
        return (
          <group key={keyOf(p)} position={[x, y, z]}>
            <Pick id={keyOf(p)} height={COIN_PLATE} plate={keyOf(p) === hover ? name(p) : null} onPick={() => onPick(p)} onHover={onHover}>
              <mesh visible={false} rotation-x={Math.PI / 2}><cylinderGeometry args={[COIN_HIT, COIN_HIT, 0.3, 12]} /></mesh>
            </Pick>
          </group>
        );
      })}
      <BoardFace picture={picture} words={words} pressed={pressed} onPress={onPress} onHover={onHover} />
      {placed.map((p) => p.kind === "lead" && p.at.z === FRONT.z && (
        <group key={`desk:${p.id}`} position={[p.at.x, 0, p.at.z - 0.9]}><TeacherDesk width={1.6} /></group>
      ))}
      {shown.map((p) => <group key={keyOf(p)}>{thing(p)}</group>)}
    </>
  );
}
