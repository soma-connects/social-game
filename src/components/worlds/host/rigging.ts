// The strings that move the game master, whichever body he is wearing.
import * as THREE from 'three';
import { SIGNS, type FaceUniforms } from './face';
import type { makeHand } from './glove';
import type { Rig } from './moods';

const { sin, min } = Math;

/** How high his neck is, and the middle of his head above that. Both bodies share them, so every pose fits either. */
export const NECK_Y = 0.6, SKULL_Y = 0.86;

export interface Body {
  all: THREE.Group;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  skull: THREE.Object3D;
  /** His crown, which jumps when he does. */
  hat: THREE.Object3D;
  hatAt: { y: number; tilt: number };
  /** Left and right. */
  hands: ReturnType<typeof makeHand>[];
  brows: THREE.Object3D[];
  /** How far forward a brow stands at this place on his face. */
  browAt: (x: number, y: number) => number;
  face: FaceUniforms;
  /** Everything on him that shines in the colour of his mood. */
  glow: THREE.MeshBasicMaterial;
  /** Whatever else on him moves with his voice. */
  speak: (voice: number, t: number) => void;
}

export const rigUp = (b: Body) => {
  const { torso, head, skull, hat, hands, brows, face, glow } = b;
  const way = new THREE.Vector3(), aim = new THREE.Quaternion(), basis = new THREE.Matrix4(), X = new THREE.Vector3(), Z = new THREE.Vector3();
  /** Puts him into a pose. `point` is what his finger is after, measured from where he stands. */
  const pose = (r: Rig, point: THREE.Vector3 | null, voice: number, t: number) => {
    torso.position.set(r.bx, r.by, r.bz);
    torso.rotation.set(r.lean, r.byaw, r.broll);
    head.position.set(r.bx + sin(r.byaw) * 0.1 + r.hx, NECK_Y + r.by + r.hy, r.bz + sin(r.lean) * NECK_Y + r.hz);
    head.rotation.set(r.pitch, r.yaw, r.roll);
    skull.scale.set(1 - r.squash * 0.5, 1 + r.squash, 1 - r.squash * 0.5);
    hat.position.y = b.hatAt.y + r.hop;
    hat.rotation.set(-r.hop * 0.3, 0, b.hatAt.tilt + r.hop * 0.5);
    brows.forEach((o, i) => {
      const side = i ? 1 : -1, up = i ? r.browR : r.browL, slant = i ? r.slantR : r.slantL, x = side * 0.335 + r.gx * 0.07, y = 0.29 + up * 0.17;
      o.position.set(x, y, b.browAt(x, y));
      o.rotation.set(-0.3 - up * 0.32, side * 0.26, side * slant);
    });
    [r.L, r.R].forEach((h, i) => {
      const o = hands[i], side = i ? 1 : -1;
      o.all.position.set(h.x * side, h.y, h.z);
      o.all.rotation.set(h.rx, h.ry * side, h.rz * side);
      if (h.aim > 0.001 && point) {
        // The finger goes along +y of the hand, and its back is turned up.
        way.copy(point).sub(o.all.position).normalize();
        Z.set(0, -1, 0).addScaledVector(way, way.y).normalize();
        X.crossVectors(way, Z).normalize();
        aim.setFromRotationMatrix(basis.makeBasis(X, way, Z));
        o.all.quaternion.slerp(aim, min(1, h.aim));
      }
      o.bend(h);
    });

    // ---- The face ----
    const { eyeL, eyeR, gaze, mouth, extra, sign, ink, time, loud } = face;
    eyeL.value.set(r.openL, r.lidL, r.slL, r.lowL);
    eyeR.value.set(r.openR, r.lidR, r.slR, r.lowR);
    gaze.value.set(r.gx, r.gy, r.eye);
    mouth.value.set(r.mw, r.mo, r.ms, r.mk);
    extra.value.set(r.teeth, r.blush);
    sign.value.set(SIGNS[r.sign], r.signed, r.turn);
    ink.value.setRGB(r.red, r.green, r.blue);
    glow.color.copy(ink.value).multiplyScalar(0.75 + 0.5 * r.glow + 0.5 * voice);
    time.value = t;
    loud.value = voice;
    b.speak(voice, t);
  };
  return { ...b, pose };
};
export type Figure = ReturnType<typeof rigUp>;
