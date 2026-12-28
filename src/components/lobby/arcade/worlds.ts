// Space: every game has its own world. The worlds turn with the ring, so each one rises behind its game.
import * as THREE from 'three';
import type { ArtId, Game } from '../games';
import { TAU, paint, group, shine } from './things';
import { stamp } from '../../whot/art';

const { PI, sin, cos, random, abs, min } = Math;
const W = 512, H = 256;

// ---- Paint for the worlds ----
export const bands = (c, colors, wobble) => {
  for (let y = 0; y < H; y += 1) {
    const g = c.createLinearGradient(0, 0, W, 0);
    // The first and last colour match, so there is no seam round the back.
    for (let i = 0; i <= 8; i += 1) {
      const v = y / 24 + sin((i / 8) * TAU + y * 0.045) * wobble + sin((i / 4) * TAU + y * 0.09) * wobble * 0.5;
      g.addColorStop(i / 8, colors[((Math.floor(v) % colors.length) + colors.length) % colors.length]);
    }
    c.fillStyle = g;
    c.fillRect(0, y, W, 1);
  }
};
const spots = (c, n, ink, most) => {
  for (let i = 0; i < n; i += 1) {
    const x = random() * W, y = 20 + random() * (H - 40), r = 3 + random() ** 2 * most;
    for (const o of [-W, 0, W]) {
      c.fillStyle = ink;
      c.beginPath();
      c.ellipse(x + o, y, r * 1.2, r, 0, 0, TAU);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,.14)';
      c.beginPath();
      c.ellipse(x + o + r * 0.22, y + r * 0.2, r * 0.95, r * 0.78, 0, 0, TAU);
      c.fill();
    }
  }
};
const fill = (c, color) => { c.fillStyle = color; c.fillRect(0, 0, W, H); };

export const SKIN: Record<ArtId, (c: CanvasRenderingContext2D) => void> = {
  // A striped giant with wide rings.
  board: (c) => bands(c, ['#ffd58a', '#f7a85c', '#ffe9bd', '#e2795a', '#ffc470', '#c95a6b'], 0.55),
  // A world of ice and deep sea, laid out like a chessboard.
  chess: (c) => {
    fill(c, '#dff6ff');
    c.fillStyle = '#12648c';
    for (let x = 0; x < 16; x += 1) for (let y = 0; y < 8; y += 1) if ((x + y) % 2) c.fillRect(x * 32, y * 32, 32, 32);
    spots(c, 26, 'rgba(6,40,70,.2)', 12);
  },
  // Half fire, half ice.
  dare: (c) => {
    fill(c, '#ff3d7f');
    c.fillStyle = '#42c8ff';
    c.beginPath();
    c.moveTo(128, 0);
    for (let y = 0; y <= H; y += 6) c.lineTo(128 + sin(y / 17) * 16 + sin(y / 6) * 5, y);
    for (let y = H; y >= 0; y -= 6) c.lineTo(384 + sin(y / 15 + 2) * 16 + sin(y / 7) * 5, y);
    c.fill();
    for (let i = 0; i < 70; i += 1) {
      const x = random() * W, ice = x > 128 && x < 384;
      c.strokeStyle = ice ? 'rgba(255,255,255,.5)' : 'rgba(255,214,102,.75)';
      c.lineWidth = 1 + random() * 3;
      c.beginPath();
      c.moveTo(x, random() * H);
      c.bezierCurveTo(x + 20, random() * H, x - 30, random() * H, x + random() * 40 - 20, random() * H);
      c.stroke();
    }
  },
  // Four lands in the four Ludo colours, with white seas between them.
  ludo: (c) => {
    fill(c, '#f3fff8');
    ['#ff3b4e', '#19c37d', '#ffc21f', '#2f7bff', '#ff3b4e', '#19c37d', '#ffc21f', '#2f7bff'].forEach((x, i) => {
      c.fillStyle = x;
      c.beginPath();
      c.roundRect((i % 4) * 128 + 9, i > 3 ? 137 : 14, 110, 105, 30);
      c.fill();
    });
    spots(c, 34, 'rgba(0,0,0,.09)', 13);
  },
  // Dark red seas, with the five Whot shapes for its lands.
  whot: (c) => {
    bands(c, ['#4a0a20', '#5d0f2a', '#430819', '#6b1430'], 0.6);
    for (let i = 0; i < 24; i += 1) {
      stamp(c, i % 5, (i % 6) * 86 + (i > 5 && i < 12 || i > 17 ? 84 : 41), 38 + Math.floor(i / 6) * 60, 22, i % 4 === 1 ? '#ffc95c' : '#f8efd9');
    }
    spots(c, 26, 'rgba(20,0,8,.22)', 11);
  },
  // A night sea with cities laid out like the squares of the word board.
  words: (c) => {
    fill(c, '#082338');
    const lands = ['#0f6b74', '#0f6b74', '#efc572', '#1f8f98', '#a2305a', '#0b4654', '#efc572'];
    for (let x = 0; x < 24; x += 1) {
      for (let y = 1; y < 11; y += 1) {
        const n = (x * 7 + y * 13 + ((x * y) % 5) * 3) % 11;
        if (n > 6) continue;
        c.fillStyle = lands[n];
        c.beginPath();
        c.roundRect(x * (W / 24) + 1.5, y * (H / 12) + 1.5, W / 24 - 3, H / 12 - 3, 3);
        c.fill();
      }
    }
  },
  // A dark machine world with glowing tracks.
  ai: (c) => {
    fill(c, '#160a3d');
    c.lineWidth = 2;
    for (let i = 0; i < 120; i += 1) {
      let x = Math.floor(random() * 51) * 10, y = Math.floor(2 + random() * 22) * 10;
      c.strokeStyle = c.fillStyle = ['#4de8ff', '#cdaeff', '#ff7ad9'][i % 3];
      c.beginPath();
      c.moveTo(x, y);
      for (let j = 0; j < 4; j += 1) { if (j % 2) y += (Math.floor(random() * 5) - 2) * 10; else x += (Math.floor(random() * 7) - 3) * 10; c.lineTo(x, y); }
      c.stroke();
      c.beginPath();
      c.arc(x, y, 3.2, 0, TAU);
      c.fill();
    }
  },
  // The city world, seen from far away at night.
  team: (c) => {
    bands(c, ['#4a1020', '#5e1730', '#35102c'], 0.4);
    for (let i = 0; i < 60; i += 1) {
      const x = random() * W, y = 30 + random() * (H - 60);
      for (let j = 0; j < 34; j += 1) {
        c.fillStyle = random() > 0.35 ? '#ffc98a' : '#7db4ff';
        c.fillRect(x + (random() + random() - 1) * 24, y + (random() + random() - 1) * 13, 1.5, 1.2);
      }
    }
  },
  // Solid gold, with craters and a halo of rings.
  cup: (c) => {
    bands(c, ['#ffcf4d', '#ffbe2e', '#ffdc7a', '#f5a623'], 0.5);
    spots(c, 44, 'rgba(150,70,0,.32)', 20);
  },
};
const GLOW: Partial<Record<ArtId, number>> = { ai: 1, team: 0.85 };
const RINGS: Partial<Record<ArtId, [string, string]>> = { board: ['255,226,176', '232,150,110'], cup: ['255,214,92', '255,247,214'] };

const VERTEX = 'varying vec3 n,v;varying vec2 u;void main(){u=uv;vec4 q=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-q.xyz);gl_Position=projectionMatrix*q;}';
const FRAGMENT = `varying vec3 n,v;varying vec2 u;uniform sampler2D map;uniform vec3 air;uniform float own;
void main(){vec3 m=texture2D(map,u).rgb;float d=max(0.,dot(n,normalize(vec3(-.62,.5,.6))));float r=pow(1.-max(0.,dot(n,v)),2.4);
gl_FragColor=vec4(m*(.05+1.1*d+own)+air*r*(.18+1.2*d),1.);
#include <colorspace_fragment>
}`;
export const globe = (map, air, own, r) => new THREE.Mesh(new THREE.SphereGeometry(r, 56, 36), new THREE.ShaderMaterial({ uniforms: { map: { value: map }, air: { value: new THREE.Color(air) }, own: { value: own } }, vertexShader: VERTEX, fragmentShader: FRAGMENT }));

export const addWorlds = (scene: THREE.Scene, games: Game[], calm: boolean) => {
  const orbit = new THREE.Group(), rock = paint(W, H, (c) => { fill(c, '#a9acc4'); spots(c, 70, 'rgba(30,30,70,.3)', 16); });
  scene.add(orbit);
  const worlds = games.map((game, i) => {
    const ball = globe(paint(W, H, SKIN[game.id]), game.glow, GLOW[game.id] ?? 0, 4.3), glow = shine(game.glow, 15, 0.34), all = group(glow, ball);
    ball.rotation.z = 0.3;
    if (RINGS[game.id]) {
      const [a, b] = RINGS[game.id];
      const disc = new THREE.Mesh(new THREE.RingGeometry(5.3, 8.6, 110), new THREE.MeshBasicMaterial({
        transparent: true,
        side: 2,
        depthWrite: false,
        fog: false,
        map: paint(512, 512, (c) => {
          for (let r = 158; r < 256; r += 1) {
            c.strokeStyle = `rgba(${r % 17 < 9 ? a : b},${r > 214 && r < 222 ? 0.05 : 0.35 + 0.4 * abs(sin(r / 5))})`;
            c.lineWidth = 1.6;
            c.beginPath();
            c.arc(256, 256, r, 0, TAU);
            c.stroke();
          }
        }),
      }));
      disc.rotation.set(1.28, 0.24, 0);
      all.add(disc);
    }
    const moons = Array.from({ length: 1 + (i % 2) }, (_, j) => {
      const m = globe(rock, game.also, 0, 0.62 - j * 0.24);
      all.add(m);
      return { m, r: 6.9 + j * 1.7, s: 0.16 + j * 0.09, a: i + j * 2.6 };
    });
    // Straight behind its own game, a little to one side.
    const face = (i / games.length) * TAU;
    orbit.add(all);
    return { all, ball, moons, face, stay: game.id === 'dare' || game.id === 'ludo' };
  });

  // Rocks drifting round the deck, near and far.
  const ROCKS = 90, stone = new THREE.IcosahedronGeometry(1, 1), p = stone.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    // The same corner is stored several times: bend each copy by the same amount.
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + sin(x * 9.1 + y * 5.3 + z * 7.7) * 0.2;
    p.setXYZ(i, x * k, y * k * 0.8, z * k);
  }
  stone.computeVertexNormals();
  const rocks = new THREE.InstancedMesh(stone, new THREE.MeshStandardMaterial({ color: '#8d8fb4', roughness: 0.95, flatShading: true, fog: false }), ROCKS), o = new THREE.Object3D();
  const drift = Array.from({ length: ROCKS }, () => ({ a: random() * TAU, r: 11.5 + random() * 10, y: -4.5 + random() ** 1.4 * 8, s: 0.07 + random() ** 4 * 0.75, v: 0.006 + random() * 0.012, w: random() * 9 }));
  rocks.frustumCulled = false;
  scene.add(rocks);

  return {
    beat({ t, turn, now, aspect }: { t: number; turn: number; now: Record<'room' | 'glow', THREE.Color>; aspect: number }) {
      const time = calm ? 0 : t, small = aspect < 0.8, size = small ? 0.66 : 1;
      orbit.rotation.y = turn;
      worlds.forEach(({ all, ball, moons, face, stay }) => {
        all.visible = cos(face + turn) > -0.35;
        if (!all.visible) return;
        // On a phone: smaller, higher and to the right, clear of the room name.
        const a = face + PI - (small ? 0.08 : 0.07);
        all.position.set(sin(a) * 27, small ? 6.5 : 6.6, cos(a) * 27);
        all.scale.setScalar(size);
        // Two worlds rock gently, so the edge between their colours stays in view.
        ball.rotation.y = face + (stay ? sin(time * 0.12) * 0.55 : time * 0.045);
        moons.forEach(({ m, r, s, a }) => m.position.set(cos(time * s + a) * r, sin(time * s + a) * r * 0.24, sin(time * s + a) * r));
      });
      rocks.material.color.copy(now.room).lerp(now.glow, 0.35).lerp(new THREE.Color('#fff'), 0.12);
      drift.forEach((d, i) => {
        const a = d.a + time * d.v;
        o.position.set(sin(a) * d.r, d.y + sin(time * 0.3 + d.w) * 0.15, cos(a) * d.r);
        // Keep the path between you and the game clear.
        o.scale.setScalar(d.s * min(1, Math.max(0, 1 - (cos(a) - 0.25) * 4)));
        o.rotation.set(time * 0.12 + d.w, d.w * 2 + time * 0.08, 0);
        o.updateMatrix();
        rocks.setMatrixAt(i, o.matrix);
      });
      rocks.instanceMatrix.needsUpdate = true;
    },
  };
};
