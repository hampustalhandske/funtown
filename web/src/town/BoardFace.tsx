import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, SRGBColorSpace } from "three";
import { BOARD, BOARD_HEIGHT, BOARD_SIZE, FACE_Z } from "./interior.ts";
import { Pick } from "./kit/actors.tsx";
import { motion } from "./Pace.tsx";
import { inkedAt, type Ink } from "./board-draw.ts";
import { paintBoard } from "./board-paint.ts";
import { FONT } from "./board-press-paint.ts";
import { linesOf, type Words } from "./board-words.ts";
import { DRAW_MS } from "./lead-draw.ts";
import { FACE, type Picture } from "./trail.ts";

/** The hover key of the board itself, which a click presses. */
export const BOARD_KEY = "board";

/** The face is unlit: a touch darker than its paint keeps it from glaring beside the lit room. */
const FACE_TINT = "#f3f0ea";

/**
 * The whiteboard's painted face: the trail on one canvas texture, on a plain unlit plane just in front of the board's white
 * backing. `picture` and `words` are each held as one object while they stay the same by value, so the face is repainted
 * only when what it shows changes: at rest the picture, pressed the words too. While the board draws a step on (`ink`) it is
 * also repainted on every frame, with the road inked as far as the ink has come, and it tells the frame pace so (`motion`).
 * A pressed face's words are in the bundled font: it is painted at once with its shrunk picture alone, and again with the
 * words once the font has loaded (or failed to, when they use the fallback font). A click on it presses the board.
 */
export function BoardFace({ picture, ink, words, pressed, onPress, onHover }: { picture: Picture; ink: Ink | null; words: Words; pressed: boolean; onPress: () => void; onHover: (key: string | null) => void }) {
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
  /** Paints the face with the road inked as far as `ink` has come at `now`, or as the picture has it with no ink easing. */
  const paint = (now: number) => {
    paintBoard(canvas.getContext("2d")!, ink ? { ...picture, inked: inkedAt(ink.from, ink.to, ink.startedAt, now) } : picture, pressed, shown);
    texture.needsUpdate = true;
  };
  useLayoutEffect(() => paint(Date.now()), [picture, ink, pressed, shown, canvas, texture]);
  useFrame(() => {
    if (!ink) return;
    const now = Date.now();
    paint(now);
    if (now < ink.startedAt + DRAW_MS) motion.drawing = true;
  });
  return (
    <Pick id={BOARD_KEY} height={0} plate={null} onPick={onPress} onHover={onHover}>
      <mesh position={[BOARD.x, BOARD_HEIGHT, BOARD.z + FACE_Z]}>
        <planeGeometry args={[BOARD_SIZE.width, BOARD_SIZE.height]} />
        <meshBasicMaterial map={texture} color={FACE_TINT} toneMapped={false} />
      </mesh>
    </Pick>
  );
}
