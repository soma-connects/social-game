// His hands. They float beside him and do half of the talking.
import * as THREE from 'three';
import { group, mesh } from '../../lobby/arcade/things';
import { ball, fuse, lathe, pebble, pill, ring, shell, type Part } from './form';
import type { Hand } from './moods';

const { PI, abs } = Math, CLAW = '#d9c7ae';

export interface Glove {
  shell: string;
  joint: string;
  seam: string;
  /** Long nails at the fingertips. */
  claw?: boolean;
}

export const makeHand = (skin: THREE.Material, glow: THREE.Material, gold: THREE.Material, { shell: WHITE, joint: GREY, seam, claw = false }: Glove) => {
  const palm = shell(pebble(0.285, 0.29, 0.15, 2.9, 0.12), 28, 20);
  const wrist = group(
    mesh(fuse([
      { g: palm, at: [0, 0.02, 0], c: WHITE },
      // The back of the glove has three seams, like a cartoon's.
      ...[-0.12, 0, 0.12].map((x): Part => ({ g: pill(0.018, 0.17, 6), at: [x, 0.05, -0.143], c: seam })),
      { g: lathe([[0.17, -0.42], [0.255, -0.4], [0.275, -0.3], [0.235, -0.24], [0.2, -0.22]], 28), c: WHITE },
      { g: lathe([[0, -0.41], [0.17, -0.42]], 28), c: GREY },
      ...[-0.18, 0, 0.18].map((x): Part => ({ g: ball(0.082, 12), at: [x, 0.265 - abs(x) * 0.12, 0], c: GREY })),
      { g: ball(0.09, 12), at: [-0.255, -0.05, 0.03], c: GREY },
    ]), skin),
    mesh(ring(0.262, 0.034, 32), gold, 0, -0.3, 0),
    mesh(ring(0.15, 0.03, 28), glow, 0, -0.43, 0, false)
  );
  wrist.children[1].rotation.x = wrist.children[2].rotation.x = PI / 2;
  const finger = (x: number, y: number, thick: number, long: number) => {
    const nail: Part[] = claw ? [{ g: new THREE.ConeGeometry(thick * 0.8, long * 1.25, 10).translate(0, long * 0.5, 0), at: [0, long * 1.02, 0], turn: [0.34, 0, 0], c: CLAW }] : [];
    const tip = mesh(fuse([{ g: pill(thick * 0.95, long * 0.8), at: [0, long * 0.55, 0], c: WHITE }, { g: ball(thick * 0.86, 12), c: GREY }, ...nail]), skin, 0, long + thick * 0.75, 0);
    const root = group(mesh(fuse([{ g: pill(thick, long * 0.8), at: [0, long * 0.55, 0], c: WHITE }]), skin), tip);
    root.position.set(x, y, 0);
    wrist.add(root);
    return { root, tip };
  };
  const thumb = finger(-0.265, -0.05, 0.088, 0.15), fingers = [thumb, finger(-0.18, 0.245, 0.084, 0.225), finger(0, 0.268, 0.088, 0.24), finger(0.18, 0.245, 0.082, 0.205)];
  wrist.rotation.order = 'YXZ';
  /** How far each finger is bent, from 0 to 1, the thumb first. */
  const bend = ({ f0, f1, f2, f3, wide }: Hand) => {
    [f0, f1, f2, f3].forEach((k, i) => {
      const { root, tip } = fingers[i];
      if (!i) {
        // The thumb comes in across the palm.
        root.rotation.set(0.2 + k * 0.75, 0, 0.95 - k * 1.05 + wide * 0.25);
        tip.rotation.set(k * 0.85, 0, -k * 0.25);
        return;
      }
      root.rotation.set(k * 1.62, 0, (2 - i) * (0.1 + wide * 0.24) * (1 - k));
      tip.rotation.x = k * 1.75;
    });
  };
  return { all: wrist, bend };
};
