import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, Quaternion, SphereGeometry, Vector3 } from "three";
import { glowTexture } from "./Glow.tsx";
import { CLAY, GEOMETRIES } from "./parts.tsx";
import { LOOKS, type AirPoint, type FireLook } from "./fire.ts";

/**
 * Fire, smoke, steam, thrown water and a stuck character's stop sign: parts and sprites, no shader of their own. Flames, smoke,
 * water and the sign's octagons and bars are one instanced mesh each, moved each frame, however many fires there are; each fire's halo is a sprite. The numbers of how each form looks are in
 * `fire.ts`; the red-orange of the flames is the only one in the town.
 */

/** A fire to draw: its form (not `none`), where it sits (on the roof) and which way its house turns. */
export type Blaze = { key: string; form: keyof typeof LOOKS; at: AirPoint; facing: number };

/** How many flames one fire has. */
const FLAMES = 9;
/** The flames' colours, taken in turn. */
const FLAME_COLOURS = ["#ff6a2b", "#ff9a32", "#ffc84d"];
/** The time a frozen fire is drawn at: a still picture of the last thing seen. */
const FROZEN_AT = 7.3;
const FLAME = new ConeGeometry(0.22, 0.9, 7).translate(0, 0.45, 0);
const FLAME_MATERIAL = new MeshBasicMaterial({ color: "#ffffff" });
const SMOKE = new SphereGeometry(0.5, 10, 8);
const SMOKE_MATERIAL = new MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, depthWrite: false });
/** The wind: smoke leans toward +x and a little away from the camera. */
const DOWNWIND = { x: 1, z: -0.6 };

const dummy = new Object3D();
const colour = new Color();

/** A mesh of `count` instances that is moved each frame; made new when the count changes. */
function useInstances(count: number) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.computeBoundingSphere();
  }, [count]);
  return ref;
}

/** The time the flames and smoke of a fire with `look` are drawn at: the scene's `clock`, or a fixed one when it is frozen. */
const timeOf = (look: FireLook, clock: number) => (look.frozen ? FROZEN_AT : clock);

/** How many smoke puffs `blazes` need. */
const puffsIn = (blazes: Blaze[]) => blazes.reduce((n, b) => n + LOOKS[b.form].puffs, 0);

/** The flames of every fire in `blazes`: red-orange cones flickering on the roof, still when the fire is last seen. */
function Flames({ blazes }: { blazes: Blaze[] }) {
  const count = blazes.length * FLAMES;
  const ref = useInstances(count);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < count; i++) mesh.setColorAt(i, colour.set(FLAME_COLOURS[i % 3]));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [count, ref]);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    blazes.forEach((b, h) => {
      const look = LOOKS[b.form];
      const t = timeOf(look, clock.elapsedTime);
      const [sin, cos] = [Math.sin(b.facing), Math.cos(b.facing)];
      for (let k = 0; k < FLAMES; k++) {
        const a = (k / FLAMES) * Math.PI * 2;
        const reach = k % 2 ? 1 : 0.5;
        const [across, forward] = [Math.cos(a) * 0.35 * reach, Math.sin(a) * 0.5 * reach];
        const flick = 0.75 + 0.25 * Math.sin(t * 9 + k * 1.7) + 0.12 * Math.sin(t * 23 + k);
        dummy.position.set(b.at.x + across * cos + forward * sin, b.at.y - 0.1, b.at.z - across * sin + forward * cos);
        dummy.rotation.set(0, 0, Math.sin(t * 5 + k) * 0.12);
        dummy.scale.set(look.flame * (0.8 + (k % 3) * 0.15), look.flame * flick * (1.1 + (k % 3) * 0.35), look.flame * (0.8 + (k % 3) * 0.15));
        dummy.updateMatrix();
        mesh.setMatrixAt(h * FLAMES + k, dummy.matrix);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  if (count === 0) return null;
  return <instancedMesh key={count} ref={ref} args={[FLAME, FLAME_MATERIAL, count]} frustumCulled={false} />;
}

/**
 * The smoke of every fire in `blazes`: round puffs rising from the roof, swelling and leaning downwind as they climb and
 * shrinking away at the top. The loud fire's column is dark and tall, a quiet one grey and short, a handled fire's steam white.
 */
function Smoke({ blazes }: { blazes: Blaze[] }) {
  const count = puffsIn(blazes);
  const ref = useInstances(count);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    let i = 0;
    for (const b of blazes) for (let k = 0; k < LOOKS[b.form].puffs; k++) mesh.setColorAt(i++, colour.set(LOOKS[b.form].smoke));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [blazes, count, ref]);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    let i = 0;
    for (const b of blazes) {
      const look = LOOKS[b.form];
      const loud = b.form === "burning-loud";
      const t = timeOf(look, clock.elapsedTime);
      for (let k = 0; k < look.puffs; k++) {
        const a = (t * (loud ? 0.09 : 0.18) + k / look.puffs) % 1;
        const sway = Math.sin(a * 4 + k) * 0.25 * a * look.width + a * a * look.width * 0.9;
        dummy.position.set(b.at.x + sway * DOWNWIND.x, b.at.y + 0.4 + a * look.rise, b.at.z + a * DOWNWIND.z);
        dummy.rotation.set(0, 0, 0);
        // It swells from nothing at the roof and thins away at the top of its climb.
        dummy.scale.setScalar((0.5 + a * look.width) * (loud ? 1.15 : 1) * Math.min(1, a * 6) * Math.min(1, (1 - a) * 3));
        dummy.updateMatrix();
        mesh.setMatrixAt(i++, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  if (count === 0) return null;
  return <instancedMesh key={count} ref={ref} args={[SMOKE, SMOKE_MATERIAL, count]} frustumCulled={false} />;
}

/** The fires that burn or are handled (not last seen): a warm, still halo over the roof, bigger the louder. */
function Halos({ blazes }: { blazes: Blaze[] }) {
  const map = useMemo(glowTexture, []);
  return blazes.filter((b) => LOOKS[b.form].glow > 0).map((b) => (
    <sprite key={b.key} position={[b.at.x, b.at.y + 0.4, b.at.z]} scale={LOOKS[b.form].glow}>
      <spriteMaterial map={map} color="#ff8a3a" transparent depthWrite={false} blending={AdditiveBlending} />
    </sprite>
  ));
}

/** Every fire in `blazes` on its roof: flames, smoke and halo. */
export function Fires({ blazes }: { blazes: Blaze[] }) {
  return (
    <>
      <Flames blazes={blazes} />
      <Smoke blazes={blazes} />
      <Halos blazes={blazes} />
    </>
  );
}

/** Water thrown from a bucket at `from` to a roof at `to`. */
export type Throw = { key: string; from: AirPoint; to: AirPoint };
const DROPS = 6;
const DROP = new SphereGeometry(0.09, 8, 6);
const DROP_MATERIAL = new MeshBasicMaterial({ color: "#7cc4e0" });

/** The water every thrower sends at its house's roof: drops flying in an arc from the bucket, again and again. */
export function Water({ throws }: { throws: Throw[] }) {
  const count = throws.length * DROPS;
  const ref = useInstances(count);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    throws.forEach((w, h) => {
      for (let k = 0; k < DROPS; k++) {
        const a = (clock.elapsedTime * 0.9 + k / DROPS) % 1;
        dummy.position.set(w.from.x + (w.to.x - w.from.x) * a, w.from.y + (w.to.y - w.from.y) * a + Math.sin(a * Math.PI) * 0.8, w.from.z + (w.to.z - w.from.z) * a);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        mesh.setMatrixAt(h * DROPS + k, dummy.matrix);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  if (count === 0) return null;
  return <instancedMesh key={count} ref={ref} args={[DROP, DROP_MATERIAL, count]} frustumCulled={false} />;
}

/** A stuck character's stop sign: where its post stands (the top of the head), and whether it rocks (the loud one's) or stands still. */
export type Sign = { x: number; y: number; z: number; rocks: boolean };

/** The sign's parts, standing on y = 0: a dark post, the red octagon (a disc) and the white bar across its face, in units. */
const POST = { y: 0.15, size: [0.04, 0.3, 0.04] as const, colour: "#4a4652" };
const DISC = { y: 0.55, size: [0.5, 0.5, 0.05] as const, colour: "#d0483f" };
const BAR = { y: 0.55, z: 0.03, size: [0.3, 0.08, 0.02] as const, colour: "#ffffff" };
/** How far the loud sign leans each way (radians) and how fast it rocks (radians a second). */
const ROCK = { lean: 0.14, speed: 2.4 };
/** The octagon: an eight-sided disc facing +z (the camera's side), a flat side on top. */
const OCTAGON = new CylinderGeometry(0.5, 0.5, 1, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8);

const lean = new Quaternion();
const AXIS_Z = new Vector3(0, 0, 1);
const UNIT = new Vector3(1, 1, 1);
const base = new Matrix4();
const local = new Matrix4();
/** Scratch for each frame's positions and sizes, so drawing the signs makes no garbage. */
const spot = new Vector3();
const scale = new Vector3();

/** Puts instance `i` of `mesh` at (`x`, `y`, `z`) of a sign standing on `base`, `size` big. */
function put(mesh: InstancedMesh, i: number, [x, y, z]: readonly [number, number, number], size: readonly [number, number, number]) {
  local.compose(spot.set(x, y, z), lean.identity(), scale.set(...size));
  mesh.setMatrixAt(i, local.premultiply(base));
}

/**
 * The stop sign over every stuck character in `signs`, as the menu bar draws it: a small red octagon with a white bar across it
 * on a short dark post. Two instanced meshes however many signs there are: the octagons, and the bars (each sign's post and its
 * white bar). Each faces the camera; one that `rocks` leans from side to side, the rest stand still.
 */
export function StopSigns({ signs }: { signs: Sign[] }) {
  const count = signs.length;
  const discs = useInstances(count);
  const bars = useInstances(count * 2);
  useLayoutEffect(() => {
    if (!bars.current || !discs.current) return;
    for (let i = 0; i < count; i++) {
      discs.current.setColorAt(i, colour.set(DISC.colour));
      bars.current.setColorAt(i * 2, colour.set(POST.colour));
      bars.current.setColorAt(i * 2 + 1, colour.set(BAR.colour));
    }
    for (const mesh of [discs.current, bars.current]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [count, bars, discs]);
  useFrame(({ clock }) => {
    if (!bars.current || !discs.current) return;
    signs.forEach((s, i) => {
      // Each leans about its own foot, out of step with the next by where it stands.
      const angle = s.rocks ? Math.sin(clock.elapsedTime * ROCK.speed + s.x) * ROCK.lean : 0;
      base.compose(spot.set(s.x, s.y, s.z), lean.setFromAxisAngle(AXIS_Z, angle), UNIT);
      put(bars.current!, i * 2, [0, POST.y, 0], POST.size);
      put(bars.current!, i * 2 + 1, [0, BAR.y, BAR.z], BAR.size);
      put(discs.current!, i, [0, DISC.y, 0], DISC.size);
    });
    discs.current.instanceMatrix.needsUpdate = true;
    bars.current.instanceMatrix.needsUpdate = true;
  });
  if (count === 0) return null;
  return (
    <>
      <instancedMesh key={`discs${count}`} ref={discs} args={[OCTAGON, CLAY, count]} frustumCulled={false} />
      <instancedMesh key={`bars${count}`} ref={bars} args={[GEOMETRIES.box, CLAY, count * 2]} frustumCulled={false} />
    </>
  );
}
