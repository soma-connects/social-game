// What stands on each pad. Everything is drawn in code, so there are no models to download.
import * as THREE from 'three';
import { makeCrown } from '../../worlds/host/crown';
import { pebble, shell } from '../../worlds/host/form';
import type { ArtId } from '../games';
import { CARD_H, CARD_W, paintBack, paintCard } from '../../whot/art';
import { TILE, paintTile, paintTileBack } from '../../words/art';
import { CARDS, WILD } from '@/lib/whot/whotRules';

const { PI, sin, cos, max, abs, random, exp } = Math;
const soft = (x) => x * x * (3 - 2 * x);
export const TAU = PI * 2;

/** The typeface for words painted into the scene. Set before anything is drawn. */
export const lettering = { family: 'system-ui, sans-serif' };

// ---- Small helpers ----
export const paint = (w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};
export const mesh = (g, m, x = 0, y = 0, z = 0, shadow = true) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = shadow;
  return o;
};
export const group = (...list: THREE.Object3D[]) => {
  const g = new THREE.Group();
  if (list.length) g.add(...list);
  return g;
};
export const lay = (o, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => {
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.scale.setScalar(s);
  return o;
};
export const shiny = (color, metalness = 0, roughness = 0.25, extra = {}) =>
  new THREE.MeshPhysicalMaterial({ color, metalness, roughness, clearcoat: 1, clearcoatRoughness: 0.12, ...extra });
export const lit = (color, power = 1.6) => new THREE.MeshStandardMaterial({ color: '#000', emissive: color, emissiveIntensity: power });
export const turned = (points, sides = 48) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);
export const hoop = (r, t, m, y = 0) => {
  const o = mesh(new THREE.TorusGeometry(r, t, 8, 60), m, 0, y, 0, false);
  o.rotation.x = PI / 2;
  return o;
};
/** Joins the still parts of a thing into one piece per material, so a phone has far less to draw. */
export const melt = (root) => {
  const sets = new Map();
  root.updateMatrix();
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert();
  root.traverse((o) => { if (o.isMesh) sets.set(o.material, [...(sets.get(o.material) ?? []), o]); });
  for (const [material, list] of sets) {
    if (list.length < 2) continue;
    const out = { position: [], normal: [], uv: [] }, index = [];
    let start = 0;
    for (const o of list) {
      const g = o.geometry.clone().applyMatrix4(home.clone().multiply(o.matrixWorld)), n = g.attributes.position.count;
      for (const k of Object.keys(out)) for (const v of g.attributes[k].array) out[k].push(v);
      if (g.index) for (const v of g.index.array) index.push(v + start);
      else for (let i = 0; i < n; i += 1) index.push(i + start);
      start += n;
    }
    const whole = new THREE.BufferGeometry();
    whole.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
    whole.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
    whole.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
    whole.setIndex(index);
    const shadow = list.some((o) => o.castShadow);
    list.forEach((o) => o.removeFromParent());
    root.add(mesh(whole, material, 0, 0, 0, shadow));
  }
  return root;
};
export const ball = (r, m, x = 0, y = 0, z = 0) => mesh(new THREE.SphereGeometry(r, 32, 24), m, x, y, z);
export const block = (w, h, d, r, m, soft = 0.05) => {
  const s = new THREE.Shape(), x = w / 2 - soft, y = h / 2 - soft;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - soft * 2, bevelEnabled: true, bevelSize: soft, bevelThickness: soft, bevelSegments: 4, curveSegments: 10 });
  g.translate(0, 0, -d / 2 + soft);
  return mesh(g, m);
};
export const cutout = (points, depth, m, soft = 0.03) => {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: soft, bevelThickness: soft, bevelSegments: 3 });
  g.translate(0, 0, -depth / 2);
  return mesh(g, m);
};
export const halo = paint(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
});
export const shine = (color, size, opacity) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  s.scale.setScalar(size);
  return s;
};

export const M = {
  pearl: shiny('#e4ddcd'),
  ink: shiny('#27357c', 0.5, 0.24),
  gold: shiny('#ffc64a', 0.9, 0.26, { emissive: '#a86400', emissiveIntensity: 0.3 }),
  chrome: shiny('#dfe8ff', 1, 0.12),
  black: shiny('#080a14', 0.3, 0.1),
};

/** What each one does while you look at it: (seconds, how loud the room is, seconds since last time, how far through a tap: 0 to 1). */
export const move: Partial<Record<ArtId, (t: number, level: number, dt: number, tap: number) => void>> = {};

const microphone = (color) => {
  const net = paint(256, 128, (c, w, h) => {
    c.fillStyle = '#cfd6ea';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#5b647f';
    c.lineWidth = 3;
    for (let i = -8; i < 34; i += 1) {
      c.beginPath();
      c.moveTo(i * 10, 0); c.lineTo(i * 10 + h, h);
      c.moveTo(i * 10, h); c.lineTo(i * 10 + h, 0);
      c.stroke();
    }
  });
  return melt(group(
    mesh(turned([[0, -0.95], [0.13, -0.95], [0.15, -0.9], [0.23, 0.3], [0.27, 0.42], [0.27, 0.5], [0, 0.5]]), shiny(color, 0.35, 0.2)),
    hoop(0.275, 0.035, M.gold, 0.5),
    ball(0.37, new THREE.MeshPhysicalMaterial({ map: net, metalness: 0.75, roughness: 0.3 }), 0, 0.78),
    hoop(0.375, 0.022, M.chrome, 0.78),
    mesh(new THREE.CapsuleGeometry(0.035, 0.1, 4, 8), lit('#ffffff'), 0, 0.12, 0.215)
  ));
};

export const MAKE: Record<ArtId, () => THREE.Group> = {
  chess() {
    const foot = (r) => [[0, 0], [r, 0], [r, 0.06], [r * 0.94, 0.1], [r * 0.8, 0.13], [r * 0.74, 0.18]];
    const king = (m, t) => group(
      mesh(turned([...foot(0.35), [0.2, 0.36], [0.14, 0.8], [0.24, 0.85], [0.24, 0.88], [0.14, 0.91], [0.16, 1], [0.2, 1.1], [0.1, 1.15], [0, 1.16]]), m),
      hoop(0.342, 0.026, t, 0.08), hoop(0.24, 0.024, t, 0.865),
      lay(block(0.1, 0.34, 0.1, 0.012, t, 0.022), 0, 1.31, 0), lay(block(0.27, 0.1, 0.1, 0.012, t, 0.022), 0, 1.35, 0)
    );
    const queen = (m, t) => group(
      mesh(turned([...foot(0.34), [0.18, 0.34], [0.12, 0.72], [0.22, 0.77], [0.22, 0.8], [0.12, 0.83], [0.17, 0.98], [0.25, 1.1], [0.19, 1.1], [0, 1.04]]), m),
      hoop(0.332, 0.026, t, 0.08), hoop(0.22, 0.022, t, 0.785),
      ...Array.from({ length: 8 }, (_, i) => ball(0.045, t, cos((i / 8) * TAU) * 0.225, 1.14, sin((i / 8) * TAU) * 0.225))
    );
    const pawn = (m, t) => group(mesh(turned([...foot(0.27), [0.12, 0.26], [0.095, 0.4], [0.17, 0.43], [0.17, 0.46], [0.08, 0.48], [0, 0.48]]), m), ball(0.145, m, 0, 0.58), hoop(0.262, 0.024, t, 0.08));
    const knight = (m, t) => {
      const s = new THREE.Shape();
      s.moveTo(-0.2, 0.18); s.lineTo(0.19, 0.18); s.quadraticCurveTo(0.2, 0.36, 0.08, 0.47); s.lineTo(0.13, 0.49); s.lineTo(0.29, 0.45);
      s.quadraticCurveTo(0.35, 0.5, 0.31, 0.58); s.lineTo(0.13, 0.75); s.lineTo(0.09, 0.88); s.lineTo(0.01, 0.79);
      s.quadraticCurveTo(-0.27, 0.72, -0.25, 0.42); s.quadraticCurveTo(-0.24, 0.28, -0.2, 0.18);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelSegments: 5, curveSegments: 14 });
      g.translate(0, 0, -0.065);
      return group(mesh(turned([...foot(0.31), [0.22, 0.22], [0, 0.22]]), m), mesh(g, m), hoop(0.302, 0.026, t, 0.08), ball(0.03, t, 0.12, 0.63, 0.11), ball(0.03, t, 0.12, 0.63, -0.11));
    };
    const cyan = shiny('#22d3ee', 0.15, 0.18, { emissive: '#12b8d8', emissiveIntensity: 0.6 });
    const k = lay(melt(king(M.pearl, M.gold)), 0.02, 0, 0, 0, 0.1, 0, 1.22), n = lay(melt(knight(M.ink, cyan)), -0.66, 0, 0.3, 0, -0.4, 0, 1.15);
    const q = lay(melt(queen(M.ink, cyan)), 0.64, 0, -0.2, 0, 0, 0, 1.08), p = lay(melt(pawn(M.pearl, M.gold)), 0.5, 0, 0.6, 0, 0, 0, 0.95);
    // The knight leaps, the king bows, the pawn hops.
    move.chess = (t, level, dt, tap) => {
      n.position.y = sin(tap * PI) * 1.05;
      n.rotation.set(0, -0.4 + soft(tap) * TAU, -sin(tap * TAU) * 0.25);
      k.rotation.z = -sin(tap * PI) * 0.13;
      q.rotation.y = soft(tap) * TAU;
      p.position.y = abs(sin(tap * TAU)) * 0.24;
    };
    return group(k, n, q, p);
  },

  board() {
    const skin = paint(512, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      ['#7c5cff', '#b06bff', '#ff8fc4', '#6d53f0', '#3b2bb8'].forEach((x, i) => g.addColorStop(i / 4, x));
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i += 1) {
        c.fillStyle = `rgba(255,255,255,${random() * 0.13})`;
        c.beginPath();
        c.ellipse(random() * w, random() * h, 30 + random() * 90, 3 + random() * 7, 0, 0, TAU);
        c.fill();
      }
    });
    const planet = ball(0.6, new THREE.MeshPhysicalMaterial({ map: skin, roughness: 0.55, clearcoat: 0.6 }), 0, 0.88);
    const road = new THREE.Group();
    const tints = ['#ffd166', '#5be7ff', '#ff5d8f', '#ffffff'].map((x) => shiny(x, 0, 0.3, { emissive: x, emissiveIntensity: 0.25 }));
    for (let i = 0; i < 33; i += 1) {
      const t = i / 32, a = t * TAU * 1.55 - 0.6, r = 0.98 - t * 0.26;
      const tile = block(0.25, 0.25, 0.09, 0.05, tints[i % 4], 0.02);
      tile.position.set(sin(a) * r, 0.14 + t * 1.42, cos(a) * r);
      tile.rotation.set(-PI / 2, 0, a);
      road.add(tile);
    }
    const flame = shine('#ffb347', 0.6, 0.95);
    flame.position.y = -0.36;
    const red = shiny('#ff3d6e');
    const fin = (a) => {
      const f = cutout([[0.1, -0.3], [0.27, -0.42], [0.1, 0]], 0.03, red, 0.012);
      f.rotation.y = a;
      return f;
    };
    const rocket = group(
      mesh(turned([[0, -0.3], [0.13, -0.3], [0.19, 0], [0.15, 0.28], [0.06, 0.46], [0, 0.5]]), M.pearl),
      mesh(turned([[0.152, 0.27], [0.062, 0.465], [0, 0.51]]), red),
      hoop(0.19, 0.018, M.gold), ball(0.075, lit('#5be7ff', 1.2), 0, 0.13, 0.13), fin(0), fin(TAU / 3), fin(TAU / 1.5), flame
    );
    melt(road);
    const ship = group(lay(melt(rocket), 0.5, 1.72, 0.32, 0, 0, -0.55, 0.92));
    move.board = (t, level, dt, tap) => {
      planet.rotation.y = t * 0.25;
      ship.position.y = sin(t * 1.6) * 0.05 + sin(tap * PI) * 0.25;
      ship.rotation.y = -soft(tap) * TAU;
      road.rotation.y = soft(tap) * TAU * 0.5;
      flame.scale.setScalar(0.5 + sin(t * 23) * 0.06 + sin(tap * PI) * 0.7);
    };
    return group(planet, road, ship);
  },

  ludo() {
    const four = ['#ff3b4e', '#19c37d', '#ffd23f', '#2f7bff'];
    const face = paint(720, 720, (c, w) => {
      const u = w / 15;
      const sq = (x, y, f) => { c.fillStyle = f; c.fillRect(x * u, y * u, u, u); c.strokeRect(x * u, y * u, u, u); };
      c.strokeStyle = '#33406b';
      c.lineWidth = 2;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, w, w);
      for (let i = 0; i < 15; i += 1) {
        for (let j = 0; j < 3; j += 1) {
          const mid = j === 1 && i > 0 && i < 14;
          sq(6 + j, i, mid && i < 6 ? four[1] : mid && i > 8 ? four[3] : '#fff');
          sq(i, 6 + j, mid && i < 6 ? four[0] : mid && i > 8 ? four[2] : '#fff');
        }
      }
      [[0, 0, 0], [9, 0, 1], [9, 9, 2], [0, 9, 3]].forEach(([x, y, k]) => {
        c.fillStyle = four[k];
        c.fillRect(x * u, y * u, 6 * u, 6 * u);
        c.fillStyle = '#fff';
        c.beginPath();
        c.roundRect((x + 1) * u, (y + 1) * u, 4 * u, 4 * u, u * 0.6);
        c.fill();
      });
      [[6, 6, 6, 9, 0], [6, 6, 9, 6, 1], [9, 6, 9, 9, 2], [6, 9, 9, 9, 3]].forEach(([a, b, d, e, k]) => {
        c.fillStyle = four[k];
        c.beginPath();
        c.moveTo(a * u, b * u);
        c.lineTo(d * u, e * u);
        c.lineTo(7.5 * u, 7.5 * u);
        c.fill();
      });
    });
    const top = mesh(new THREE.PlaneGeometry(1.72, 1.72), new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.35, clearcoat: 1 }), 0, 0.074);
    top.rotation.x = -PI / 2;
    top.castShadow = false;
    const base = block(1.92, 1.92, 0.14, 0.12, M.gold, 0.03);
    base.rotation.x = PI / 2;
    const token = (k) => {
      const m = shiny(four[k], 0.1, 0.15);
      return melt(group(mesh(turned([[0, 0], [0.17, 0], [0.17, 0.05], [0.1, 0.12], [0.07, 0.28], [0, 0.3]]), m), ball(0.115, m, 0, 0.36)));
    };
    const tokens = [[-0.5, -0.5], [0.5, -0.5], [0.52, 0.5], [-0.5, 0.52]].map(([x, z], k) => lay(token(k), x, 0.08, z, 0, 0, 0, 1.15));
    const board = group(base, top, ...tokens);
    const die = group(block(0.62, 0.62, 0.62, 0.08, M.pearl, 0.07));
    const pip = new THREE.CylinderGeometry(0.058, 0.058, 0.02, 20), dark = shiny('#161b33');
    const spots = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
    [[6, 0, 0], [1, PI, 0], [2, PI / 2, 0], [5, -PI / 2, 0], [3, 0, PI / 2], [4, 0, -PI / 2]].forEach(([n, rx, rz]) => {
      const side = new THREE.Group();
      spots[n].forEach(([a, b]) => side.add(mesh(pip, dark, a * 0.155, 0.307, b * 0.155, false)));
      side.rotation.set(rx, 0, rz);
      die.add(side);
    });
    melt(die);
    lay(die, 0, 1.12, 0, 0.5, 0.6, 0.4);
    move.ludo = (t, level, dt, tap) => {
      die.position.y = 1.12 + sin(t * 1.5) * 0.09 + sin(tap * PI) * 0.95;
      die.rotation.set(t * 0.55 + soft(tap) * TAU * 2, t * 0.8, 0.4 + soft(tap) * TAU);
      tokens.forEach((o, i) => (o.position.y = 0.08 + abs(sin(tap * TAU + i * 0.8)) * sin(tap * PI) * 0.28));
    };
    return group(lay(board, 0, 0.3, 0, 0.34, PI / 5, 0), die);
  },

  whot() {
    const [w, h] = [0.74, 1.11];
    // One rounded card, cut once and painted on both sides.
    const edge = block(w, h, 0.034, 0.07, shiny('#f8efd9', 0, 0.4), 0.008).geometry;
    const front = new THREE.PlaneGeometry(w - 0.05, h - 0.05);
    const paper = (draw: (c: CanvasRenderingContext2D) => void) => new THREE.MeshPhysicalMaterial({ map: paint(CARD_W, CARD_H, draw), roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 });
    const back = paper(paintBack), rim = [shiny('#f8efd9', 0, 0.4), shiny('#ffc64a', 0.75, 0.3)];
    const card = (id: number) => {
      const face = mesh(front, paper((c) => paintCard(c, id)), 0, 0, 0.0185, false), rear = mesh(front, back, 0, 0, -0.0185, false);
      rear.rotation.y = PI;
      return group(mesh(edge, rim[CARDS[id].shape === WILD ? 1 : 0]), face, rear);
    };
    const pick = (shape: number, n: number) => CARDS.findIndex((c) => c.shape === shape && c.n === n);
    // Five in a fan, held from below, and the wild one flying over them.
    const fan = [pick(0, 1), pick(1, 7), pick(4, 8), pick(2, 5), pick(3, 14)].map((id, i) => {
      const hold = group(lay(card(id), 0, 1.02, 0));
      return group(lay(hold, 0, 0, (i - 2) * -0.045));
    });
    const wild = card(CARDS.findIndex((c) => c.shape === WILD));
    const pack = melt(group(...Array.from({ length: 7 }, (_, i) => lay(mesh(edge, i % 2 ? M.ink : rim[0]), 0, 0.02 + i * 0.036, 0, PI / 2, 0, (i % 3) * 0.05 - 0.05))));
    move.whot = (t, level, dt, tap) => {
      const open = 0.27 + sin(t * 0.9) * 0.012 + sin(tap * PI) * 0.12;
      fan.forEach((o, i) => {
        o.children[0].rotation.z = (2 - i) * open;
        o.children[0].position.y = 0.2 + sin(t * 1.3 + i * 0.7) * 0.012;
      });
      wild.position.set(0.5, 1.72 + sin(t * 1.5) * 0.06 + sin(tap * PI) * 0.34, 0.42);
      wild.rotation.set(-0.12, sin(t * 0.8) * 0.35 - 0.2 + soft(tap) * TAU, -0.2 + sin(t * 1.1) * 0.05);
    };
    move.whot(0, 0, 0, 0);
    wild.scale.setScalar(0.78);
    return group(pack, ...fan, wild);
  },

  words() {
    const size = 0.41, body = block(size, size, 0.17, 0.05, shiny('#efc572', 0.35, 0.3), 0.022).geometry, gold = shiny('#d9a748', 0.45, 0.3);
    const front = new THREE.PlaneGeometry(size - 0.05, size - 0.05), faces = new Map<string, THREE.Material>();
    const tile = (letter: string) => {
      for (const x of [letter, 'back']) {
        if (!faces.has(x)) faces.set(x, new THREE.MeshPhysicalMaterial({ map: paint(TILE, TILE, (c) => (x === 'back' ? paintTileBack(c) : paintTile(c, x))), roughness: 0.38, clearcoat: 0.6, metalness: 0.1 }));
      }
      const rear = mesh(front, faces.get('back'), 0, 0, -0.0865, false);
      rear.rotation.y = PI;
      return group(mesh(body, gold), mesh(front, faces.get(letter), 0, 0, 0.0865, false), rear);
    };
    // VOICE going down, WORD going across, sharing the O.
    const gap = size + 0.03, at: [string, number, number][] = [...'voice'].map((x, i): [string, number, number] => [x, 1, i]);
    [...'word'].forEach((x, i) => i !== 1 && at.push([x, i, 1]));
    const tiles = at.map(([x, col, row]) => ({ o: tile(x), x: (col - 1.4) * gap, y: 2.06 - row * gap, wait: (col + row) * 0.09 }));
    move.words = (t, level, dt, tap) => {
      tiles.forEach(({ o, x, y, wait }, i) => {
        const k = max(0, Math.min(1, tap * 1.6 - wait));
        o.position.set(x, y + sin(t * 1.4 + i * 0.8) * 0.022, sin(k * PI) * 0.35);
        o.rotation.set(0, soft(k) * TAU, 0);
      });
    };
    move.words(0, 0, 0, 0);
    return lay(group(...tiles.map(({ o }) => o)), 0.06, 0, 0, -0.06, -0.22, 0);
  },

  ai() {
    const head = mesh(shell(pebble(0.67, 0.54, 0.5, 3.5, 0.04), 72, 48), M.pearl), visor = block(1.02, 0.66, 0.16, 0.2, M.black, 0.05);
    visor.position.set(0, 0.02, 0.45);
    const blue = lit('#4de8ff', 2.2), rim = lit('#ff5dc8', 1.1), day = [new THREE.Color('#4de8ff'), new THREE.Color('#ff5dc8')], night = new THREE.Color('#ff3a12');
    const eye = (x) => mesh(new THREE.CapsuleGeometry(0.07, 0.1, 6, 16), blue, x, 0.12, 0.545, false);
    const left = eye(-0.24), right = eye(0.24);
    const mouth = Array.from({ length: 7 }, (_, i) => mesh(new THREE.BoxGeometry(0.045, 0.05, 0.02), blue, (i - 3) * 0.072, -0.14, 0.545, false));
    const ear = (x) => {
      const e = group(mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.14, 40), M.gold), mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.18, 40), rim));
      e.rotation.z = PI / 2;
      e.position.x = x;
      return e;
    };
    // Dressed as he is at his desk: the crown, a red coat with gold on the shoulders, and a bow tie.
    const crown = makeCrown(M.gold, shiny('#ff2f55', 0.1, 0.1, { emissive: '#d00026', emissiveIntensity: 0.4 }), shiny('#1273ff', 0.1, 0.1, { emissive: '#0038d0', emissiveIntensity: 0.5 }));
    crown.position.set(0.1, 0.5, 0);
    crown.rotation.z = -0.16;
    crown.scale.setScalar(0.86);
    const coat = mesh(new THREE.SphereGeometry(1, 48, 22, 0, TAU, 0, PI * 0.6), shiny('#850f35', 0, 0.42), 0, -0.98, -0.02), shirt = mesh(new THREE.SphereGeometry(1.012, 20, 18, PI * 1.5 - 0.3, 0.6, 0.2, PI * 0.42), M.pearl, 0, -0.98, -0.02, false), satin = shiny('#1d1440', 0.1, 0.3);
    coat.scale.set(0.76, 0.5, 0.44);
    shirt.scale.copy(coat.scale);
    // The front of a ball is at the side of its map.
    shirt.rotation.y = PI;
    const stud = (x, y) => ball(0.036, M.gold, x, y, 0.36);
    const pad = (x) => lay(mesh(turned([[0.27, -0.03], [0.26, 0.05], [0.2, 0.12], [0.1, 0.16], [0, 0.17]], 32), M.gold), x, -0.8, 0, 0, 0, -x * 0.42);
    const wing = (x) => { const o = ball(0.12, satin, x, -0.62, 0.36); o.scale.set(1.15, 0.8, 0.6); return o; };
    const cape = mesh(new THREE.CylinderGeometry(1.16, 0.7, 1.12, 48, 1, true, PI * 0.56, PI * 0.88), Object.assign(shiny('#2b1b66', 0, 0.45), { side: THREE.DoubleSide }), 0, -0.34, 0.12);
    const glow = shine('#ff4a1c', 3.4, 0);
    glow.position.z = -0.7;
    const still = melt(group(
      head, visor, ear(-0.7), ear(0.7),
      crown, coat, shirt, stud(-0.27, -0.84), stud(0.27, -0.84), stud(-0.3, -1), stud(0.3, -1), cape, pad(-0.62), pad(0.62), wing(-0.12), wing(0.12), ball(0.055, M.gold, 0, -0.62, 0.42),
      mesh(turned([[0.24, -0.72], [0.2, -0.5]]), M.ink)
    ));
    const all = group(still, left, right, ...mouth, glow);
    lay(all, 0, 1.12, 0, 0, 0, 0, 0.98);
    let evil = 0;
    move.ai = (t, level, dt, tap) => {
      // Now and then, and whenever he is tapped, his dark side looks out.
      evil += ((tap || t % 9 > 7.2 ? 1 : 0) - evil) * (1 - Math.exp(-dt * 9));
      const wide = 1 + sin(tap * PI) * 0.4;
      left.scale.set(wide * (1 + evil * 0.25), t % 3.7 < 0.13 && !tap ? 0.1 : wide * (1 - evil * 0.45), 1);
      right.scale.copy(left.scale);
      left.rotation.z = -evil * 0.95;
      right.rotation.z = evil * 0.95;
      blue.emissive.copy(day[0]).lerp(night, evil);
      rim.emissive.copy(day[1]).lerp(night, evil);
      glow.material.opacity = evil * (0.6 + 0.08 * sin(t * 23));
      all.rotation.x = sin(tap * TAU * 2) * (1 - tap) * 0.3;
      mouth.forEach((m, i) => (m.scale.y = 1 + level * 4.4 * abs(sin(t * 9 + i * 1.7))));
      all.rotation.z = sin(t * 0.9) * 0.05;
      all.position.y = 1.14 + sin(t * 1.3) * 0.04 + sin(tap * PI) * 0.2;
    };
    return group(all);
  },

  dare() {
    const tints = ['#ff3d7f', '#ffd166', '#7c5cff', '#36d6ff'];
    const face = paint(1024, 1024, (c) => {
      c.translate(512, 512);
      for (let i = 0; i < 8; i += 1) {
        c.save();
        c.rotate((i / 8) * TAU);
        c.fillStyle = tints[i % 4];
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, 512, -PI / 8, PI / 8);
        c.fill();
        c.strokeStyle = '#fff';
        c.lineWidth = 9;
        c.stroke();
        c.fillStyle = i % 2 ? '#1c0f33' : '#fff';
        c.font = `800 88px ${lettering.family}`;
        c.textAlign = 'right';
        c.textBaseline = 'middle';
        c.fillText(i % 2 ? 'DARE' : 'TRUTH', 468, 4, 330);
        c.restore();
      }
    });
    const disc = mesh(new THREE.CircleGeometry(0.88, 72), new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.3, clearcoat: 1 }), 0, 0, 0.075, false);
    const back = mesh(new THREE.CylinderGeometry(0.94, 0.94, 0.13, 72), M.ink), cap = mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.1, 40), M.gold, 0, 0, 0.12);
    back.rotation.x = cap.rotation.x = PI / 2;
    const wheel = group(back, disc, cap), rim = mesh(new THREE.TorusGeometry(0.95, 0.075, 16, 90), M.gold);
    const warm = lit('#fff1b8', 2.4), dim = lit('#ff8fc4', 0.5);
    // Two sets of bulbs that swap colours.
    const bulbs = [0, 1].map((odd) => melt(group(...Array.from({ length: 10 }, (_, i) => ball(0.042, odd ? warm : dim, cos(((i * 2 + odd) / 20) * TAU) * 0.95, sin(((i * 2 + odd) / 20) * TAU) * 0.95, 0.085)))).children[0]);
    const arrow = cutout([[-0.13, 0.17], [0.13, 0.17], [0, -0.16]], 0.07, M.pearl, 0.025);
    arrow.position.set(0, 1.02, 0.15);
    const leg = (x, r) => {
      const o = mesh(new THREE.CapsuleGeometry(0.06, 0.75, 6, 14), M.gold, x, -0.86, -0.12);
      o.rotation.z = r;
      return o;
    };
    let speed = 0.4, wait = 0, was = 0;
    move.dare = (t, level, dt, tap) => {
      if (tap && !was) { speed = 15; wait = 7; }
      was = tap;
      wait -= dt;
      if (wait < 0) { speed = 7; wait = 6; }
      speed = max(0.35, speed * exp(-dt * 0.75));
      wheel.rotation.z -= speed * dt;
      const beat = Math.floor(t * 2.6);
      bulbs.forEach((b, i) => (b.material = (i + beat) % 2 ? warm : dim));
    };
    return group(lay(group(wheel, ...bulbs, melt(group(rim, arrow, leg(-0.38, -0.42), leg(0.38, 0.42)))), 0, 1.22, 0, -0.06, 0, 0));
  },

  team() {
    const strike = lay(cutout([[0.1, 0.62], [-0.32, -0.06], [-0.03, -0.06], [-0.12, -0.62], [0.34, 0.12], [0.04, 0.12]], 0.13, shiny('#ffd23f', 0.5, 0.2, { emissive: '#ffb300', emissiveIntensity: 0.55 }), 0.04), 0, 0.8, 0.46, 0, 0, 0, 0.82);
    const red = lay(microphone('#ff2f4f'), -0.36, 0.98, 0, 0.1, 0, 0.5, 0.98), blue = lay(microphone('#2f7bff'), 0.36, 0.98, -0.12, 0.1, 0, -0.5, 0.98);
    const zap = shine('#ffd23f', 1.9, 0.35);
    zap.position.set(0, 0.86, 0.1);
    move.team = (t, level, dt, tap) => {
      // They pull apart and clash, twice.
      const pull = abs(sin(tap * TAU)) * 0.42 * (1 - tap * 0.4);
      red.rotation.z = 0.5 + sin(t * 2.1) * 0.05 + pull;
      blue.rotation.z = -0.5 - sin(t * 2.1) * 0.05 - pull;
      strike.scale.setScalar(0.82 + level * 0.1 + sin(tap * PI) * 0.35);
      strike.rotation.z = sin(tap * TAU * 3) * (1 - tap) * 0.25;
      zap.material.opacity = 0.2 + level * 0.5 + sin(tap * PI) * 0.5;
    };
    return group(red, blue, zap, strike);
  },

  cup() {
    const handle = (s) => {
      const curve = new THREE.CatmullRomCurve3([[0.5, 1.5], [0.86, 1.52], [0.92, 1.2], [0.7, 0.94], [0.36, 0.84]].map(([x, y]) => new THREE.Vector3(x * s, y, 0)));
      return mesh(new THREE.TubeGeometry(curve, 40, 0.05, 12), M.gold);
    };
    const star = cutout(
      Array.from({ length: 10 }, (_, i) => {
        const r = i % 2 ? 0.115 : 0.27, a = PI / 2 + (i / 10) * TAU;
        return [cos(a) * r, sin(a) * r];
      }),
      0.05, shiny('#fff6da', 0.2, 0.15, { emissive: '#ffdf80', emissiveIntensity: 0.5 }), 0.02
    );
    star.position.set(0, 1.3, 0.53);
    const cup = group(
      mesh(turned([[0, 0.72], [0.1, 0.72], [0.3, 0.84], [0.46, 1.06], [0.53, 1.36], [0.56, 1.66], [0.6, 1.7], [0.54, 1.72], [0.5, 1.66], [0.44, 1.2], [0, 1]], 72), M.gold),
      mesh(turned([[0, 0.3], [0.3, 0.3], [0.3, 0.34], [0.12, 0.42], [0.08, 0.54], [0.14, 0.6], [0.08, 0.66], [0.11, 0.74], [0, 0.74]], 56), M.gold),
      handle(1), handle(-1), star,
      mesh(turned([[0, 0], [0.44, 0], [0.44, 0.08], [0.38, 0.1], [0.36, 0.27], [0.33, 0.3], [0, 0.3]], 56), M.ink), hoop(0.445, 0.022, M.gold, 0.05)
    );
    melt(cup);
    move.cup = (t, level, dt, tap) => {
      cup.rotation.y = soft(tap) * TAU * 2;
      cup.position.y = sin(tap * PI) * 0.4;
    };
    return group(cup);
  },
};
