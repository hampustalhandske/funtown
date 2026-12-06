import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import type { Avatar } from "./kit/avatars.ts";
import { colourFor } from "./kit/palette.ts";
import { Figure } from "./kit/parts.tsx";
import { ClayInk } from "./kit/clay.tsx";
import { boardParts } from "./kit/classroom.tsx";
import {
  AISLE_END, BOARD, BOARD_HEIGHT, BOARD_SIZE, DOOR, FACE_Z, OBSERVER, PRESSED, PRESS_MS, ROOM, drawn, nextMoveAt, seatsAfter, wallOf, type Drawn, type InPlaced, type Seats,
} from "./interior.ts";
import { SEAT, SIDE_WALL_HEIGHT, WALL_HEIGHT, deskSpots, roomParts } from "./room.ts";
import { Parts } from "./parts.tsx";
import { roomActOf } from "./acts.ts";
import { Animal, FolkLayer } from "./Folk.tsx";
import { HullInk } from "./People.tsx";
import { hash } from "./houses.ts";
import { hitOf } from "./rig.ts";
import { paintBoard } from "./board-paint.ts";
import { FONT } from "./board-press-paint.ts";
import { coinAt, piecesOf } from "./board-pieces.ts";
import { linesOf, type Words } from "./board-words.ts";
import { FACE, type Board, type Picture } from "./trail.ts";
import { keyOf } from "./layout.ts";
import type { Bounds } from "./view.ts";
import type { House } from "../../../server/types.ts";
import { costumeOf } from "./folk.ts";
import { roomWalksAfter } from "./room-walks.ts";
import { gaitOf, nextChange, type Walks } from "./walk.ts";
import { Walker } from "./Walker.tsx";
import { Bob, Mover, Pick } from "./kit/actors.tsx";
import { StopSigns, type Sign } from "./Fire.tsx";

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

/** The room's extent, which its sun's shadow covers: the floor, the tall front wall behind the whiteboard and the low side walls. */
export const ROOM_BOUNDS: Bounds = (() => {
  const { minX, maxX, minZ, maxZ } = ROOM;
  const tops: Bounds["tops"] = [[minX, WALL_HEIGHT, minZ], [maxX, WALL_HEIGHT, minZ], [minX, SIDE_WALL_HEIGHT, maxZ], [maxX, SIDE_WALL_HEIGHT, maxZ]];
  return { minX, maxX, minZ, maxZ, tops, margin: [0.97, 0.9], key: "room" };
})();

/** The face is unlit: a touch darker than its paint keeps it from glaring beside the lit room. */
const FACE_TINT = "#f3f0ea";
/** How fast the king walks the press: the whole way, up the aisle and then the step right, takes `PRESS_MS`. */
const KING_SPEED = (Math.hypot(OBSERVER.x - AISLE_END.x, OBSERVER.z - AISLE_END.z) + Math.hypot(AISLE_END.x - PRESSED.x, AISLE_END.z - PRESSED.z)) / (PRESS_MS / 1000);
/** Every lead in the room is a cat in the captain's cap. */
const LEAD = costumeOf(undefined, true);
/** How far an asking worker turns from its work toward the king. */
const ASK_TURN = 0.5;

/** A coin's invisible target for the pointer: how far across it reaches from its middle, and how high its name plate floats above it. */
const COIN_HIT = 0.26;
const COIN_PLATE = 0.4;

/** How high a lead's or worker's head is: its body's top, raised by its stool when it sits. */
const topOf = (p: Extract<InPlaced, { kind: "lead" | "hat" }>) =>
  hitOf(p.kind === "lead" ? LEAD.animal : p.animal).height + (p.kind === "hat" && !p.standing ? SEAT : 0);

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
  return (
    <Mover to={to} speed={KING_SPEED} facing={Math.PI}>
      <Bob speed={1.2}><ClayInk value={HullInk}><Figure colour={look.coat} hat={look.hat} skin={look.skin} /></ClayInk></Bob>
    </Mover>
  );
}

/**
 * The seats of `house`'s room (`seatsAfter`), kept from one state to the next while the same house is shown, and worked
 * out afresh when another is (everyone at once in their places). It renders again when the next waiting move comes due.
 */
export function useSeats(house: House | undefined): Seats {
  const kept = useRef<{ cwd?: string; seats: Seats }>({ seats: new Map() });
  const [tick, redraw] = useState(0);
  // `tick` is the clock reaching a waiting move.
  const seats = useMemo(
    () => (house ? seatsAfter(kept.current.cwd === house.cwd ? kept.current.seats : new Map(), house, Date.now()) : new Map()),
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

/**
 * `placed` as the room draws it now, and the walks going (`roomWalksAfter`): a lead or worker that has left stays drawn, where it
 * stood, until its walk to the door is over. The room draws again when a walk ends (`nextChange`), which drops a leaver and sits
 * an arrival down.
 */
function useWalkers(placed: InPlaced[]): { shown: Drawn[]; walks: Walks } {
  const last = useRef<{ shown: Drawn[]; walks: Walks }>({ shown: [], walks: new Map() });
  const now = Date.now();
  const shown = drawn(last.current.shown, placed, now, (key) => gaitOf(last.current.walks, key, now) !== undefined);
  const walks = roomWalksAfter(last.current.walks, last.current.shown, shown, now);
  last.current = { shown, walks };
  const [, redraw] = useState(0);
  const change = nextChange(walks, now);
  useEffect(() => {
    if (change === Infinity) return;
    const timer = setTimeout(() => redraw((n) => n + 1), Math.max(0, change - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [change]);
  return { shown, walks };
}

/** `value`, held as the same object while it stays the same by value (its JSON), so what is built from it is built only when it truly changes. */
function useByValue<T>(value: T): T {
  const kept = useRef(value);
  if (JSON.stringify(kept.current) !== JSON.stringify(value)) kept.current = value;
  return kept.current;
}

/**
 * A house's room, on its fixed floor (`ROOM`): leads at the front left, workers at their stations along the walls (`useSeats`), the
 * whiteboard behind with its clay pieces (the cap, the crown, a coin for each open PR, the chest) and the observer at the back.
 * The room, its furniture and the board are the town's instanced parts (`Parts`, one mesh a kind) and its leads and workers
 * the town's animal folk (`FolkLayer`), so it draws as many calls however many are in it: leads standing, workers seated on
 * their stools behind their work, facing it and the room, doing their animal's work with their arms, or standing past a full
 * station's end.
 * Whoever is there when the room first shows sits or stands at their place; a lead or subagent that comes later walks in from
 * the door, and one that goes walks to the door holding its letter, out of reach of the pointer, and is dropped when it gets
 * there. A worker that changes station walks there. All walk the town's way (`Walker`) along `roomRoute`, and set `motion.walking`.
 */
export function Classroom({ house, placed, board: given, pressed, onPress, name, onPick, look, hover, onHover }: ClassroomProps & SceneProps) {
  const { words: givenWords, ...givenPicture } = given;
  const picture = useByValue(givenPicture);
  const words = useByValue(givenWords);
  const desks = useByValue(deskSpots(placed));
  const colour = colourFor(house.project);
  const room = useMemo(() => [...boardParts([BOARD.x, BOARD_HEIGHT, BOARD.z]), ...roomParts(colour, desks)], [colour, desks]);
  const parts = useMemo(() => [...room, ...Object.values(piecesOf(picture, pressed)).flat()], [room, picture, pressed]);
  // Each open PR's place in the room, which its coin on the board is picked and hovered as.
  const parcels = new Map(placed.flatMap((p) => (p.kind === "parcel" ? [[p.number, p] as const] : [])));

  const now = Date.now();
  const { shown, walks } = useWalkers(placed);

  const pick = (p: Extract<Drawn, { kind: "lead" | "hat" }>, children: ReactNode) => (
    <Pick id={keyOf(p)} height={topOf(p) + 0.25} plate={keyOf(p) === hover ? name(p) : null} disabled={p.leftAt !== undefined} onPick={() => onPick(p)} onHover={onHover}>{children}</Pick>
  );
  const thing = (p: Drawn) => {
    switch (p.kind) {
      case "observer":
        return <King look={look} pressed={pressed} />;
      case "parcel":
        return null; // an open PR is a coin on the board, drawn and picked below
      case "lead":
      case "hat": {
        const lead = p.kind === "lead";
        const costume = lead ? LEAD : p;
        const leaving = p.leftAt !== undefined;
        const walking = gaitOf(walks, keyOf(p), now) !== undefined;
        const seat = !lead && !p.standing && !leaving ? SEAT : undefined;
        // A lead faces the room; a worker faces the room too, from the wall side of its station, its work in front of it, and
        // turns a little toward the king while it asks.
        const work = lead ? 0 : (-wallOf(p.station) * Math.PI) / 2;
        const facing = lead ? 0 : p.pose === "queue" ? work - Math.sign(work) * ASK_TURN : work;
        return (
          <Walker at={leaving ? DOOR : p.at} facing={facing} walk={walks.get(keyOf(p))} flat>
            {pick(p, <Animal costume={costume} colour={p.colour} act={leaving ? "rest" : walking ? "walk" : roomActOf({ pose: p.pose, animal: costume.animal, lead })} seed={hash(p.id)} seat={seat} />)}
          </Walker>
        );
      }
    }
  };

  // A stuck lead or worker holds its stop sign still above its head, on its stool or standing, once it has got there; the room's loud sign is the crown.
  const signs: Sign[] = shown.flatMap((p) => ((p.kind === "lead" || p.kind === "hat") && p.pose === "stuck" && p.leftAt === undefined && gaitOf(walks, keyOf(p), now) === undefined ? [{ x: p.at.x, y: topOf(p), z: p.at.z, rocks: false }] : []));

  return (
    <>
      <Parts parts={parts} />
      <StopSigns signs={signs} />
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
      <FolkLayer>{shown.map((p) => <group key={keyOf(p)}>{thing(p)}</group>)}</FolkLayer>
    </>
  );
}
