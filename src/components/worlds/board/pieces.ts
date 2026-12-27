// What moves on the board: everybody's ship with an astronaut in it, and the two dice.
import * as THREE from 'three';
import { STARTING_LIVES } from '@/lib/gameRules';
import { TAU, block, group, lettering, paint, shine, turned } from '../../lobby/arcade/things';
import type { Friend } from '../../lobby/arcade/studio';
import { makeLight } from './glow';
import { CRAFT_KINDS, craft, firePaint, NECK, SHOULDER } from './pilot';
import type { Leg } from './road';
import { heap, skin } from './shapes';

const { PI, sin, cos, min, max, floor, exp, atan2, hypot } = Math;
const soft = (x: number) => x * x * (3 - 2 * x);
const clamp = (x: number, low = 0, high = 1) => min(high, max(low, x));
/** The shortest way round from one direction to another. */
const near = (a: number) => ((((a + PI) % TAU) + TAU) % TAU) - PI;

export interface PieceLook {
  friend: Friend;
  lives: number;
  shield: boolean;
  /** Frozen out of their next turn. */
  frozen: boolean;
}

/** What an astronaut has to know to look alive. */
export interface Moment {
  t: number;
  dt: number;
  calm: boolean;
  cam: THREE.Vector3;
  /** Flying somewhere. `pushed` when it is not of their own will: then they do not turn round first. */
  flying: boolean;
  pushed: boolean;
  /** The dice are in the air for them. */
  ready: boolean;
  /** It is their turn. */
  theirs: boolean;
  won: boolean;
  /** The way the road goes here, and how much daylight there is. */
  way: number;
  sunny: number;
  tumble: number;
  /** Whoever everybody is looking at. */
  star: THREE.Vector3 | null;
}

const BUBBLE = new THREE.SphereGeometry(1.12, 36, 24), PLAIN = skin();
/** The ice round a ship that is frozen. */
const ICE = (() => {
  const { put, done } = heap(), icicle = turned([[0, -0.3], [0.17, -0.12], [0.15, 0.34], [0, 0.78]], 6);
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * TAU, x = cos(a), z = sin(a);
    put(icicle, '#bdeaff', { at: [x * 0.66, -0.02, z * 0.66], turn: [z * 0.4, 0, -x * 0.4], size: 0.75 + (i % 3) * 0.32, gloss: 1, glow: 0.42 });
  }
  return done();
})();
const HEART = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, -0.9);
  s.bezierCurveTo(-1.5, 0.2, -0.75, 1.25, 0, 0.5);
  s.bezierCurveTo(0.75, 1.25, 1.5, 0.2, 0, -0.9);
  return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 8 });
})();
/** The hearts of somebody who has lost some: one, or two of them side by side. */
const HEARTS = Array.from({ length: STARTING_LIVES - 1 }, (_, few) => {
  const { put, done } = heap();
  for (let i = 0; i <= few; i += 1) put(HEART, '#ff3150', { at: [(i - few / 2) * 0.27, 0, 0], size: 0.1, gloss: 0.8, glow: 0.85 });
  return done();
});

/** Their name, over their head. */
const nameTag = (name: string, mine: boolean) => {
  const first = name.trim().split(/\s+/)[0], short = name.length <= 11 ? name : first.length <= 11 ? first : `${first.slice(0, 10)}…`;
  const map = paint(400, 92, (c) => {
    c.font = `800 ${mine ? 60 : 54}px system-ui,sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 13;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(12,8,38,.82)';
    c.strokeText(short, 200, 48, 380);
    c.fillStyle = mine ? '#ffdc7a' : '#fff';
    c.fillText(short, 200, 48, 380);
  });
  const o = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  o.scale.set(2.3, 0.529, 1);
  o.position.y = 1.72;
  o.renderOrder = 8;
  return o;
};

/** Which ship somebody flies. It comes from who they are, so it is the same on every screen. */
const shipOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % CRAFT_KINDS;

export const makePiece = (look: PieceLook, me: boolean) => {
  const { friend } = look, { body, fire } = craft(shipOf(friend.id)), suit = skin(friend.color), flame = firePaint(), odd = (friend.id.charCodeAt(friend.id.length - 1) || 0) % 7;
  const ship = group(new THREE.Mesh(body, suit), new THREE.Mesh(fire, flame)), tag = nameTag(friend.name, me);
  ship.children[1].renderOrder = 6;
  ship.children[1].frustumCulled = false;
  ship.rotation.order = 'YXZ';
  // Only shown once one is gone, which is when it starts to matter.
  const hearts = new THREE.Mesh(HEARTS[0], PLAIN), bubble = makeLight(BUBBLE, '#6fe9ff', 0.95, 1), ice = new THREE.Mesh(ICE, PLAIN);
  hearts.position.y = 1.4;
  bubble.position.y = 0.42;
  const all = group(ship, tag, hearts, bubble, ice);
  let lives = -1, frozen = false, asleep = false;
  const wear = (next: PieceLook) => {
    bubble.visible = next.shield;
    ice.visible = frozen = next.frozen;
    // Whoever has gone away nods off until they are back.
    asleep = next.friend.away;
    if (next.lives === lives) return;
    lives = next.lives;
    hearts.visible = !!HEARTS[lives - 1];
    if (hearts.visible) hearts.geometry = HEARTS[lives - 1];
  };
  wear(look);

  // ---- What they do with themselves ----
  const { head, arm, blink, cold, sunny } = suit.uniforms, { push, t: fireTime } = flame.uniforms;
  const was = new THREE.Vector3(), speed = new THREE.Vector3(), v = new THREE.Vector3(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  let yaw = 0, bank = 0, climb = 0, wave = 0, lookX = 0, lookY = 0, theirsFor = 0, first = true;
  const beat = (s: Moment) => {
    const ease = (rate: number) => 1 - exp(-s.dt * rate), { x, y, z } = all.position, toCam = atan2(s.cam.x - x, s.cam.z - z);
    if (first) (first = false), was.copy(all.position), (yaw = toCam + (odd % 2 ? 0.5 : -0.5));
    speed.lerp(v.subVectors(all.position, was).divideScalar(max(s.dt, 0.004)), ease(9));
    was.copy(all.position);
    theirsFor = s.theirs ? theirsFor + s.dt : 0;
    const pace = hypot(speed.x, speed.z), wants = s.flying && !s.pushed && pace > 0.5 ? atan2(speed.x, speed.z) : s.flying || s.ready ? s.way : toCam + (odd % 2 ? 0.5 : -0.5);
    const swing = near(wants - yaw) * (s.pushed ? 0 : ease(s.flying ? 11 : 4.5));
    yaw += swing;
    bank += (clamp((-swing / max(s.dt, 0.004)) * 0.16, -0.55, 0.55) - bank) * ease(7);
    climb += ((s.flying && !s.pushed ? clamp(-Math.atan2(speed.y, pace + 1.2) * 0.8, -0.7, 0.7) + 0.07 : 0) - climb) * ease(9);
    ship.rotation.set(climb + s.tumble, yaw, bank + s.tumble * 0.35);
    // They are flat: from the side there would be nothing to see.
    hearts.rotation.y = toCam;

    // They wave when it is their turn, and now and then for no reason.
    const often = s.theirs ? 7 : 17, idle = !s.flying && !s.ready && !frozen && !asleep && !s.calm;
    const hello = s.won ? 1 : idle && (s.theirs ? theirsFor < 2.6 || theirsFor % often > often - 2 : (s.t + odd * 2.3) % often < 1.9) ? 1 : 0;
    wave += (hello - wave) * ease(8);
    q.setFromEuler(turn.set(-0.95 * (1 - wave), 0, (2.72 + 0.36 * sin(s.t * 10 + odd)) * wave));
    arm.value.compose(SHOULDER, q, one);

    // Mostly they look at you, and in between at whoever has the turn.
    const away = s.star && !s.theirs && sin(s.t * 0.42 + odd) > 0.35, face = s.flying || s.ready || asleep ? 0 : near((away ? atan2(s.star!.x - x, s.star!.z - z) : toCam) - yaw);
    lookX += (clamp(face + (s.calm || frozen ? 0 : 0.14 * sin(s.t * 0.9 + odd * 2)), -1.15, 1.15) - lookX) * ease(5);
    lookY += ((asleep && !s.flying ? 0.42 : s.ready ? -0.42 : s.flying ? 0.05 : clamp((y - s.cam.y) * 0.035, -0.34, 0.2)) - lookY) * ease(5);
    q.setFromEuler(turn.set(lookY, lookX, idle ? 0.07 * sin(s.t * 1.3 + odd) : 0));
    head.value.compose(NECK, q, one);
    const shut = (s.t + odd * 0.77) % 3.7;
    blink.value += ((asleep ? 0.1 : frozen ? 0.18 : s.pushed ? 1.5 : wave > 0.5 ? 0.55 : shut < 0.14 && !s.calm ? 0.08 : 1) - blink.value) * ease(26);
    cold.value += ((frozen ? 1 : 0) - cold.value) * ease(5);
    sunny.value += (s.sunny - sunny.value) * ease(6);
    push.value += ((frozen ? 0 : s.flying && !s.pushed ? 1 : s.ready ? 0.6 + 0.2 * sin(s.t * 21) : 0.16) - push.value) * ease(8);
    fireTime.value = s.t;
  };
  return {
    all, ship, tag, bubble, ice, wear, beat,
    scrap: () => {
      // The shapes are shared with every other player: only what is their own may go.
      [suit, flame, tag.material, tag.material.map!, bubble.material as THREE.Material].forEach((x) => x.dispose());
    },
  };
};
export type Piece = ReturnType<typeof makePiece>;

// ---- How a piece travels ----
export interface Pose {
  at: THREE.Vector3;
  /** Height above the road, size, and how far it has tumbled. */
  lift: number;
  size: number;
  tumble: number;
}

/** Where a space is. */
export type Spot = (id: number, out: THREE.Vector3) => THREE.Vector3;
const [A, B, C, D] = Array.from({ length: 4 }, () => new THREE.Vector3());
/** A place `s` spaces along a path. It goes round the bends, not from corner to corner. */
const along = (spot: Spot, path: number[], s: number, out: THREE.Vector3) => {
  if (path.length < 2) return spot(path[0], out);
  const last = path.length - 1, i = clamp(floor(s), 0, last - 1), f = clamp(s - i), at = (n: number, to: THREE.Vector3) => spot(path[clamp(n, 0, last)], to);
  at(i - 1, A), at(i, B), at(i + 1, C), at(i + 2, D);
  const mix = (a: number, b: number, c: number, d: number) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  return out.set(mix(A.x, B.x, C.x, D.x), mix(A.y, B.y, C.y, D.y), mix(A.z, B.z, C.z, D.z));
};
/** How many spaces of a walk are done when `k` of its time is. It gathers speed, and it slows down. */
export const runAt = (k: number, steps: number) => steps * (k + (soft(clamp(k)) - k) * 0.72);

/** Where a piece is when `k` of this part of its journey is done. `gate` is the middle of the wormhole beside the first space, if it has one. */
export const poseAt = (spot: Spot, { how, path }: Leg, k: number, out: Pose, gate?: THREE.Vector3 | null) => {
  const steps = path.length - 1;
  Object.assign(out, { lift: 0, size: 1, tumble: 0 });
  if (how === 'walk') {
    // A dip at every space, so that they can be counted.
    const s = runAt(k, steps);
    along(spot, path, s, out.at);
    out.lift = min(1, k * 5, (1 - k) * 5) * (0.3 + 0.2 * Math.abs(sin(s * PI)));
  } else if (how === 'warp') {
    // In at one gate, out of the other. Nobody sees what is in between.
    const gone = clamp(k / 0.36), back = clamp((k - 0.62) / 0.38);
    along(spot, path, back > 0 ? steps : 0, out.at);
    out.size = back > 0 ? soft(back) * (1 + sin(back * PI) * 0.3) : 1 - soft(gate ? clamp(gone * 2 - 1) : gone) * 0.999;
    out.lift = back > 0 ? (1 - back) * 1.4 : gate ? sin(gone * PI) * 0.7 : gone * 0.9;
    if (gate && back <= 0) out.at.lerp(gate, soft(gone));
    out.tumble = (back > 0 ? 1 - back : gone * gone) * TAU * 1.5;
  } else if (how === 'knocked') {
    const s = clamp((k - 0.3) / 0.7), out1 = 1 - (1 - s) ** 2.4;
    along(spot, path, out1 * steps, out.at);
    out.lift = sin(s * PI) * 1.5;
    out.tumble = -out1 * TAU * 2;
  } else if (how === 'home') {
    along(spot, path, soft(clamp((k - 0.15) / 0.85)), out.at);
    out.lift = sin(clamp((k - 0.15) / 0.85) * PI) * 9;
    out.tumble = -soft(k) * TAU * 3;
  } else {
    along(spot, path, soft(k) * steps, out.at);
    out.lift = sin(k * PI) * (how === 'boost' ? 0.9 : 0.35);
  }
  return out;
};

// ---- The dice ----
const PIPS: Record<number, number[][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
/** Which number is on which side, as the turn that takes the top to it. */
const SIDES: [number, number, number][] = [[6, 0, 0], [1, PI, 0], [2, PI / 2, 0], [5, -PI / 2, 0], [3, 0, PI / 2], [4, 0, -PI / 2]];
const FACE = Object.fromEntries(SIDES.map(([n, rx, rz]) => [n, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(0, 0, 1))]));

export const makeDice = () => {
  const { put, done } = heap(), pip = new THREE.CylinderGeometry(0.066, 0.066, 0.02, 20), at = new THREE.Vector3(), side = new THREE.Euler();
  put(block(0.62, 0.62, 0.62, 0.09, undefined, 0.075).geometry, '#fff4df', { gloss: 0.8, glow: 0.1 });
  SIDES.forEach(([n, rx, rz]) => PIPS[n].forEach(([a, b]) => put(pip, '#161b33', { at: at.set(a * 0.162, 0.308, b * 0.162).applyEuler(side.set(rx, 0, rz)).toArray(), turn: [rx, 0, rz], gloss: 0.6 })));
  const shape = done(), coat = skin('#ffffff', true);
  const dice = [0, 1].map(() => new THREE.Mesh(shape, coat)).map((o, i) => ({ all: group(o, shine('#ffd98a', 2.1, 0.32)), o, spin: new THREE.Vector3(7 + i * 2.3, 9 - i * 3.1, 5 + i), from: new THREE.Quaternion(), to: new THREE.Quaternion() }));
  dice.forEach(({ all }) => all.children[1].position.set(0, 0, -0.5));
  const hand = group(...dice.map((d) => d.all));
  hand.visible = false;
  /** Seconds since they were thrown, and since the answer came. Below zero means not yet. */
  let thrown = -1, known = -1;
  const twist = new THREE.Quaternion(), axis = new THREE.Vector3(), tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.32, 0.3, 0.06));
  return {
    hand,
    throwThem: () => {
      if (thrown >= 0) return;
      thrown = 0;
      known = -1;
    },
    /** They come down on these two numbers, about a second from now. */
    land: (faces: [number, number]) => {
      if (thrown < 0) thrown = 0.25;
      known = 0;
      dice.forEach((d, i) => {
        d.from.copy(d.o.quaternion);
        d.to.copy(tilt).multiply(FACE[faces[i]]);
      });
    },
    away: () => void (thrown = known = -1),
    beat: (dt: number, cam: THREE.PerspectiveCamera, wide: number) => {
      hand.visible = thrown >= 0;
      if (!hand.visible) return;
      thrown += dt;
      if (known >= 0) known += dt;
      hand.position.copy(cam.position);
      hand.quaternion.copy(cam.quaternion);
      const land = clamp(known / 0.95), gone = clamp((known - 1.45) / 0.3), rise = soft(clamp(thrown / 0.45));
      dice.forEach((d, i) => {
        const side = i ? 1 : -1, hop = known < 0 ? Math.abs(sin(thrown * 5.2 + i * 0.9)) * 0.5 : Math.abs(cos(land * PI * 1.5)) * (1 - land) ** 1.5 * 0.9;
        d.all.position.set(side * (0.56 + (1 - land) * 0.22) * wide, -2.6 * (1 - rise) + hop - 0.05 + gone * 0.5, -6.2 - gone * 3);
        d.all.scale.setScalar(max(0.001, (1 - gone) * 1.25 * wide));
        if (known < 0 || land < 0.62) d.o.quaternion.premultiply(twist.setFromAxisAngle(axis.copy(d.spin).normalize(), d.spin.length() * dt * (known < 0 ? 1 : 1 - land)));
        if (known < 0) return;
        if (land < 0.5) d.from.copy(d.o.quaternion);
        else d.o.quaternion.slerpQuaternions(d.from, d.to, soft(clamp((land - 0.5) / 0.4)));
      });
    },
  };
};

/** The number of steps that are left, over the head of whoever is walking. */
export const makeCounter = () => {
  let shown = '';
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const map = new THREE.CanvasTexture(c), o = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false }));
  map.colorSpace = THREE.SRGBColorSpace;
  o.renderOrder = 9;
  o.visible = false;
  const pen = c.getContext('2d')!;
  // The first time a figure is written costs a phone a moment, and nobody waits for one now.
  for (const px of [74, 88]) {
    pen.font = `800 ${px}px ${lettering.family}`;
    pen.fillText('0123456789', 0, 80);
  }
  return {
    o,
    say: (text: string) => {
      o.visible = !!text;
      if (!text || text === shown) return;
      shown = text;
      const x = pen;
      x.clearRect(0, 0, 160, 160);
      x.beginPath();
      x.arc(80, 80, 68, 0, TAU);
      x.fillStyle = '#ffd66b';
      x.fill();
      x.lineWidth = 9;
      x.strokeStyle = '#fff';
      x.stroke();
      x.fillStyle = '#231405';
      x.font = `800 ${text.length > 1 ? 74 : 88}px ${lettering.family}`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(text, 80, 85);
      map.needsUpdate = true;
    },
  };
};

/** Where `n` pieces stand when they share a space, so that everybody can be seen. */
export const fan = (i: number, n: number, roomy: boolean, way: { x: number; z: number }): [number, number] => {
  if (n < 2) return [0, 0];
  const r = roomy ? 1.55 : n < 3 ? 0.62 : 0.84, a = Math.atan2(way.x, -way.z) + (i / n) * TAU + (n > 2 ? 0.4 : 0);
  return [cos(a) * r, sin(a) * r];
};
/** How big they are when there are `n` of them on one space. */
export const fit = (n: number, roomy: boolean) => (n < 2 ? 1 : roomy ? (n < 4 ? 0.95 : n < 6 ? 0.82 : 0.68) : n < 3 ? 0.8 : n < 5 ? 0.66 : 0.56);
