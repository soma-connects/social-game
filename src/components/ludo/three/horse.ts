import * as THREE from 'three';
import { unzip } from '../../court/beings';

/**
 * The horse: a whole animal with a skeleton inside, so it can really run. Its shape comes from the
 * skill-games project (tools/space-art/horse.mjs packs it). This file moves it.
 */

const { PI, sin, min, max } = Math;
const bump = (t: number, a: number, b: number) => {
  const x = min(1, max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const wave = (t: number) => ((t % 1) + 1) % 1;

/** Nose towards +x, y up, feet on y = 0. Each joint: name, parent, x, y, z. */
type Joint = [string, string | null, number, number, number];
const JOINTS: Joint[] = [
  ['body', null, 0, 0.62, 0],
  ['neck', 'body', 0.24, 0.68, 0],
  ['head', 'neck', 0.44, 0.955, 0],
  ['tail', 'body', -0.4, 0.7, 0],
  ['tail2', 'tail', -0.52, 0.57, 0],
];
for (const [n, s] of [['L', 1], ['R', -1]] as const) {
  JOINTS.push(
    [`fu${n}`, 'body', 0.22, 0.55, 0.075 * s],
    [`fl${n}`, `fu${n}`, 0.235, 0.3, 0.078 * s],
    [`ff${n}`, `fl${n}`, 0.235, 0.085, 0.078 * s],
    [`hu${n}`, 'body', -0.27, 0.57, 0.075 * s],
    [`hl${n}`, `hu${n}`, -0.345, 0.3, 0.08 * s],
    [`hf${n}`, `hl${n}`, -0.32, 0.085, 0.08 * s]
  );
}
const INDEX = new Map(JOINTS.map((j, i) => [j[0], i]));

export interface HorseShape {
  skin: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
}

export async function fetchHorse(): Promise<HorseShape> {
  const res = await fetch('/space/horse.dat');
  if (!res.ok) throw new Error('horse');
  const all = await unzip(res);
  const end = new Uint8Array(all).indexOf(10);
  const sizes: [number, number][] = JSON.parse(new TextDecoder().decode(new Uint8Array(all, 0, end)));
  let at = end + 1;
  const take = (bytes: number) => all.slice(at, (at += bytes));
  const [skin, trim] = sizes.map(([n, m]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(take(n * 6)), (v) => v / 2e4), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(take(n * 3)), 3, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(take(n * 4)), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(take(n * 4)), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(take(m * 2)), 1));
    return g;
  });
  return { skin, trim };
}

export interface Gait {
  /** 0 to 1: how hard it gallops. */
  run: number;
  /** Strides taken. */
  stride: number;
  /** 0 to 1: up on its back legs. */
  rear: number;
}

export class Horse {
  readonly root = new THREE.Group();
  readonly gait: Gait = { run: 0, stride: Math.random(), rear: 0 };
  private J: Record<string, THREE.Bone> = {};
  private seed = Math.random() * 60;

  constructor(shape: HorseShape, skin: THREE.Material, trim: THREE.Material) {
    const bones = JOINTS.map(() => new THREE.Bone());
    JOINTS.forEach(([name, parent, x, y, z], i) => {
      const p = parent ? JOINTS[INDEX.get(parent)!] : null;
      this.J[name] = bones[i];
      bones[i].position.set(x - (p ? p[2] : 0), y - (p ? p[3] : 0), z - (p ? p[4] : 0));
      if (parent) bones[INDEX.get(parent)!].add(bones[i]);
    });
    this.root.add(bones[0]);
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    for (const [g, m] of [[shape.skin, skin], [shape.trim, trim]] as const) {
      const part = new THREE.SkinnedMesh(g, m);
      part.castShadow = m === skin;
      part.receiveShadow = true;
      part.frustumCulled = false;
      this.root.add(part);
      part.bind(skeleton, new THREE.Matrix4());
    }
    this.pose(0);
  }

  /** One leg over one stride: to 0.4 it pushes back along the ground, then it folds up and swings forward. */
  private leg(side: string, front: boolean, t: number, run: number): void {
    const { J } = this;
    const p = t < 0.4 ? 1 - (t / 0.4) * 2 : -1 + bump(t, 0.4, 1) * 2;
    const fold = t < 0.4 ? 0 : sin(((t - 0.4) / 0.6) * PI) ** 1.2;
    const [u, l, f] = front ? ['fu', 'fl', 'ff'] : ['hu', 'hl', 'hf'];
    J[u + side].rotation.z = run * (p * (front ? 0.72 : 0.66) + fold * (front ? 0.35 : 0.25));
    J[l + side].rotation.z = run * (front ? -fold * 1.75 - max(0, -p) * 0.12 : fold * 1.05 - max(0, p) * 0.28);
    J[f + side].rotation.z = run * (front ? -fold * 0.9 + max(0, p) * 0.2 : -fold * 1.1 - max(0, -p) * 0.35);
  }

  /** Bends the skeleton. `time` is in seconds and moves the head and tail of a horse that stands still. */
  pose(time: number): void {
    const { J } = this;
    const { run, stride, rear } = this.gait;
    const t = time + this.seed;
    const a = stride * PI * 2;
    const calm = 1 - run;
    this.leg('L', false, wave(stride), run);
    this.leg('R', false, wave(stride - 0.13), run);
    this.leg('L', true, wave(stride - 0.42), run);
    this.leg('R', true, wave(stride - 0.56), run);
    J.body.position.y = 0.62 + run * (0.02 + 0.045 * sin(a - 0.6)) + rear * 0.1;
    J.body.position.x = -rear * 0.1;
    J.body.rotation.z = run * 0.09 * sin(a + 1.1) + rear * 0.8;
    J.neck.rotation.z = run * (-0.3 + 0.13 * sin(a + 2.6)) - rear * 0.25 + calm * sin(t * 0.9) * 0.035;
    J.head.rotation.z = run * (0.24 - 0.09 * sin(a + 2.6)) - rear * 0.35 + calm * sin(t * 0.9 + 1) * 0.05;
    J.head.rotation.y = calm * sin(t * 0.43) * 0.16;
    J.tail.rotation.z = -run * (0.75 + 0.14 * sin(a)) - rear * 0.3;
    J.tail2.rotation.z = -run * (0.35 + 0.2 * sin(a - 1));
    J.tail.rotation.y = calm * sin(t * 1.3) * 0.22;
    J.tail2.rotation.y = calm * sin(t * 1.3 - 0.7) * 0.3 + run * sin(a * 0.5) * 0.12;
    if (!rear) return;
    for (const [n, k] of [['L', 0], ['R', 0.5]] as const) {
      const w = sin(t * 9 + k * PI * 2) * 0.25 * rear;
      J[`fu${n}`].rotation.z += rear * (0.55 + w);
      J[`fl${n}`].rotation.z -= rear * (1.5 + w);
      J[`ff${n}`].rotation.z -= rear * 0.5;
      J[`hu${n}`].rotation.z -= rear * 0.78;
    }
  }
}
