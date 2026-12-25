// What makes the arcade feel lived in: the torch, stage beams, dust, neon gates and passing ships.
// The city belongs to Team Battle: it rises when you turn to that game.
import * as THREE from 'three';
import type { Game } from '../games';
import { TAU, paint, group, shine, halo, lettering } from './things';

const { PI, sin, cos, min, max, random, exp, hypot, floor } = Math;
const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const mix = (a, b, k) => a + (b - a) * k;

/** A shaft of light you can see in the air. It is brightest where it starts. */
const shaft = (top, bottom, height, power) => {
  const m = new THREE.ShaderMaterial({
    ...add,
    side: THREE.DoubleSide,
    uniforms: { c: { value: new THREE.Color('#fff') }, p: { value: power } },
    vertexShader: 'varying vec3 n,v;varying float y;void main(){vec4 q=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-q.xyz);y=uv.y;gl_Position=projectionMatrix*q;}',
    fragmentShader: 'varying vec3 n,v;varying float y;uniform vec3 c;uniform float p;void main(){float e=pow(abs(dot(n,v)),2.4);float f=e*(.5+.5*y)*smoothstep(0.,.16,y)*p;gl_FragColor=vec4(c*f,1.);}',
  });
  const g = new THREE.CylinderGeometry(top, bottom, height, 48, 1, true);
  g.translate(0, -height / 2, 0);
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  return o;
};

export interface Beat {
  t: number;
  dt: number;
  now: Record<'room' | 'glow' | 'also', THREE.Color>;
  level: number;
  cam: THREE.PerspectiveCamera;
  px: number;
  py: number;
  /** Nobody has touched the screen for a while. */
  rest: boolean;
  launch: number;
}

/** What the arcade remembers about each pad in the ring. */
export interface Stand {
  g: THREE.Group;
  lift: number;
}

export const addLife = (scene: THREE.Scene, stands: Stand[], games: Game[], RING: number, calm: boolean) => {
  // ---- The torch: it goes where your finger goes, and looks around by itself when you rest ----
  const SPREAD = 0.19, torch = new THREE.SpotLight('#ffe7b8', 150, 18, SPREAD, 0.8, 1.7), halo1 = shine('#ffe9bd', 2.3, 0.16);
  const ray1 = shaft(0.05, 1, 1, 0.5), down = new THREE.Vector3(0, -1, 0), way = new THREE.Vector3();
  ray1.material.uniforms.c.value.set('#ffdf9e');
  torch.target.position.set(0, 2, RING);
  scene.add(torch, torch.target, halo1, ray1);
  const ray = new THREE.Raycaster(), at = new THREE.Vector2(), wall = new THREE.Plane(new THREE.Vector3(0, 0, -1), RING + 0.35), hit = new THREE.Vector3();

  // ---- Beams: one from above on the chosen game, four that sweep the back like a show ----
  const main = shaft(0.16, 1.28, 7.2, 0.62);
  main.position.set(0, 7.6, RING);
  // Only the far side of the beam, so the light stands behind the game and never washes it out.
  main.material.side = THREE.BackSide;
  const sweeps = [-9, -4.2, 4.2, 9].map((x, i) => {
    const b = shaft(0.08, 1.5, 17, 0.42);
    b.position.set(x, -0.5, -9);
    b.userData.i = i;
    scene.add(b);
    return b;
  });
  scene.add(main);

  // ---- Dust: you only see it where the light touches it ----
  const DUST = 190, dp = new Float32Array(DUST * 3), dc = new Float32Array(DUST * 3);
  const motes = Array.from({ length: DUST }, () => ({ a: random() * TAU, r: 0.15 + random() ** 0.7 * 2.3, y: random() * 4.4, s: 0.05 + random() * 0.14, w: random() * 9 }));
  const dust = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3)).setAttribute('color', new THREE.BufferAttribute(dc, 3)),
    new THREE.PointsMaterial({ size: 0.062, map: halo, vertexColors: true, fog: false, ...add })
  );
  dust.frustumCulled = false;
  scene.add(dust);

  // ---- Running lights: round the chosen pad and round the edge of the deck ----
  const runner = (n, r, y, size, z) => {
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 10, 8), new THREE.MeshBasicMaterial({ fog: false, toneMapped: false }), n), o = new THREE.Object3D();
    for (let i = 0; i < n; i += 1) {
      o.position.set(sin((i / n) * TAU) * r, y, cos((i / n) * TAU) * r + z);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, new THREE.Color('#fff'));
    }
    scene.add(m);
    return m;
  };
  const padLights = runner(36, 1.225, 0, 0.026, RING), deckLights = runner(84, RING + 2.55, 0.05, 0.05, 0);
  const tint = new THREE.Color();
  const chase = (m, color, t, speed, tail) => {
    for (let i = 0; i < m.count; i += 1) {
      const d = (((i / m.count) * tail - t * speed) % 1 + 1) % 1;
      m.setColorAt(i, tint.copy(color).multiplyScalar(0.16 + 1.25 * d ** 4));
    }
    m.instanceColor.needsUpdate = true;
  };

  // ---- Neon gates: every waiting game keeps its own sign lit ----
  const gate = new THREE.CurvePath<THREE.Vector3>();
  gate.add(new THREE.LineCurve3(new THREE.Vector3(-1.4, 0, 0), new THREE.Vector3(-1.4, 1.5, 0)));
  gate.add(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => new THREE.Vector3(-cos((i / 12) * PI) * 1.4, 1.5 + sin((i / 12) * PI) * 1.4, 0))));
  gate.add(new THREE.LineCurve3(new THREE.Vector3(1.4, 1.5, 0), new THREE.Vector3(1.4, 0, 0)));
  const tube = new THREE.TubeGeometry(gate, 90, 0.034, 8), wide = new THREE.TubeGeometry(gate, 60, 0.13, 8);
  const gates = games.map((game, i) => {
    const line = new THREE.MeshBasicMaterial({ color: new THREE.Color(game.glow).lerp(new THREE.Color('#fff'), 0.25), transparent: true, fog: false });
    const haze = new THREE.MeshBasicMaterial({ color: game.glow, opacity: 0.16, fog: false, ...add });
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({
      fog: false,
      ...add,
      map: paint(640, 128, (c) => {
        c.font = `800 54px ${lettering.family}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.shadowColor = game.glow;
        c.fillStyle = '#fff';
        for (const b of [20, 0]) { c.shadowBlur = b; c.fillText(game.name, 320, 66, 610); }
      }),
    }));
    sign.position.y = 3.28;
    sign.scale.set(3.2, 0.64, 1);
    const g = group(new THREE.Mesh(tube, line), new THREE.Mesh(wide, haze), sign);
    stands[i].g.add(g);
    return { g, line, haze, sign, seed: random() * 20 };
  });

  // ---- The city beyond the deck ----
  const windows = paint(128, 256, (c, w, h) => {
    c.fillStyle = '#10142e';
    c.fillRect(0, 0, w, h);
    for (let y = 6; y < h - 4; y += 12) {
      for (let x = 6; x < w - 6; x += 12) {
        const r = random();
        c.fillStyle = r > 0.8 ? '#fff' : r > 0.55 ? '#9aa3d8' : '#1d2450';
        c.fillRect(x, y, 7, 6);
      }
    }
  });
  const wallPaint = new THREE.MeshBasicMaterial({ map: windows, fog: false });
  const BLOCKS = 74, city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallPaint, BLOCKS), drums = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.56, 1, 20), wallPaint, 22);
  const o = new THREE.Object3D(), tips = [], town = new THREE.Group();
  scene.add(town);
  for (const m of [city, drums]) {
    const thin = m === city ? 1 : 1.5;
    for (let i = 0; i < m.count; i += 1) {
      const a = PI + ((i + random()) / m.count - 0.5) * 2.7, far = random(), r = 13.5 + far * 9, w = (0.7 + random() * 1.1) * thin, high = 5.6 + random() ** 2.2 * 5 + far * 1.4;
      o.position.set(sin(a) * r, high / 2 - 6.4, cos(a) * r);
      o.rotation.y = a;
      o.scale.set(w, high, w);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      // Far towers sink into the haze.
      m.setColorAt(i, tint.setScalar(mix(1, 0.42, far)));
      if (high > 7.6) tips.push(o.position.x, high - 6.3, o.position.z);
    }
    m.frustumCulled = false;
    town.add(m);
  }
  const lamps = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(tips), 3)), new THREE.PointsMaterial({ size: 0.85, map: halo, fog: false, ...add }));
  town.add(lamps);
  const team = games.findIndex((g) => g.id === 'team'), cup = games.findIndex((g) => g.id === 'cup');

  // ---- Ships crossing the sky, and a falling star now and then ----
  const trail = paint(256, 16, (c) => {
    const g = c.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,.95)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 8);
    c.lineTo(256, 2);
    c.lineTo(256, 14);
    c.fill();
  });
  const flyer = (long, thick, color) => {
    const tail = new THREE.Mesh(new THREE.PlaneGeometry(long, thick), new THREE.MeshBasicMaterial({ map: trail, color, fog: false, ...add })), nose = shine('#fff', thick * 5, 0.95);
    tail.position.x = -long / 2;
    const f = group(tail, nose);
    scene.add(f);
    return f;
  };
  const routes: [number, number, number, number, string][] = [[0.9, 5.2, -13, 3.2, '#8fe9ff'], [-0.7, 7.4, -17, 4, '#ffb0d8'], [0.55, 9.6, -20, 4.4, '#ffe0a0']];
  const ships = routes.map(([v, y, z, long, color], i) => ({ f: flyer(long, 0.13, color), v, y, z, x: -16 + i * 13 }));
  const star: { f: THREE.Group; left: number; t: number; x?: number; y?: number } = { f: flyer(6, 0.1, '#ffffff'), left: 2.5, t: 9 };

  let pulse = 0;
  return {
    /** A flash of light, when a game arrives or is tapped. */
    flash() { pulse = 1; },

    beat({ t, dt, now, level, cam, px, py, rest, launch }: Beat) {
      pulse *= exp(-dt * 2.4);
      const ease = 1 - exp(-dt * (rest ? 1.6 : 9));

      // Where the torch should point: at your finger, or on a slow look round the game.
      if (rest || calm) hit.set(calm ? 0 : sin(t * 0.8) * 0.85, 1.85 + (calm ? 0 : sin(t * 1.27) * 0.55), RING + 0.35);
      else {
        ray.setFromCamera(at.set(px, -py), cam);
        if (!ray.ray.intersectPlane(wall, hit)) hit.set(0, 1.9, RING);
      }
      hit.x = min(6, max(-6, hit.x));
      hit.y = min(5, max(0.1, hit.y));
      torch.target.position.lerp(hit, ease);
      const beam = torch.target.position;
      // It hangs above, on the side away from your finger, so the shaft always crosses the game.
      torch.position.set(2.5 - beam.x * 0.9, 6.1, RING + 3);
      torch.intensity = (74 + pulse * 60) * (1 - launch * 0.6);
      way.subVectors(beam, torch.position);
      const long = way.length() + 0.5, open = Math.tan(SPREAD) * long * 0.92;
      ray1.position.copy(torch.position);
      ray1.quaternion.setFromUnitVectors(down, way.normalize());
      ray1.scale.set(open, long, open);
      ray1.material.uniforms.p.value = (0.24 + pulse * 0.14) * (1 - launch);
      halo1.position.set(beam.x, beam.y, RING - 0.95);
      halo1.material.opacity = 0.2 + pulse * 0.25;

      main.material.uniforms.c.value.copy(now.glow).lerp(tint.set('#fff'), 0.35);
      main.material.uniforms.p.value = (0.4 + level * 0.16 + pulse * 0.5) * (1 - launch * 0.7);
      // The city climbs up for Team Battle. The show lights are for that game and for the Tournament.
      const up = stands[team].lift, show = max(up, stands[cup].lift);
      town.visible = up > 0.01;
      town.position.y = -11 * (1 - up);
      sweeps.forEach((b, i) => {
        b.material.uniforms.c.value.copy(i % 2 ? now.also : now.glow);
        b.material.uniforms.p.value = show * (0.2 + level * 0.14 + pulse * 0.25);
        b.visible = show > 0.02;
        // They stand on the deck and point at the sky.
        b.rotation.set(PI + 0.12, 0, (calm ? (i - 1.5) * 0.22 : sin(t * (0.32 + i * 0.05) + i * 1.9) * 0.42));
      });

      motes.forEach((m, i) => {
        if (!calm) { m.y += m.s * dt; m.a += dt * 0.07; if (m.y > 4.4) m.y = 0.1; }
        const x = cos(m.a) * m.r + sin(t * 0.5 + m.w) * 0.07, z = sin(m.a) * m.r, k = i * 3;
        dp[k] = x;
        dp[k + 1] = m.y;
        dp[k + 2] = RING + z;
        const inBeam = max(0, 1 - hypot(x, z) / 1.35), inTorch = max(0, 1 - hypot(x - beam.x, m.y - beam.y) / 0.95);
        const b = (0.1 + inBeam * 0.75 + inTorch * 1.5) * (0.6 + 0.4 * sin(t * 2.2 + m.w));
        dc[k] = b * mix(now.glow.r, 1, 0.55);
        dc[k + 1] = b * mix(now.glow.g, 1, 0.5);
        dc[k + 2] = b * mix(now.glow.b, 0.9, 0.4);
      });
      dust.geometry.attributes.position.needsUpdate = dust.geometry.attributes.color.needsUpdate = true;

      chase(padLights, now.glow, calm ? 0.2 : t, 0.55, 3);
      chase(deckLights, now.also, calm ? 0.2 : t, 0.3, 5);
      gates.forEach(({ g, line, haze, sign, seed }, i) => {
        const seen = 1 - stands[i].lift, flick = !calm && (t * 0.6 + seed) % 7 < 0.1 ? 0.4 : 1;
        g.visible = seen > 0.02;
        line.opacity = seen * flick;
        haze.opacity = seen * 0.17 * flick;
        // On a phone the signs would be cut off at the sides.
        sign.visible = cam.aspect > 0.8;
        sign.material.opacity = seen * seen * 0.95 * flick;
      });

      wallPaint.color.copy(now.room).lerp(now.glow, 0.45).multiplyScalar(1.15);
      lamps.material.color.copy(now.also);
      lamps.material.opacity = calm ? 0.7 : 0.45 + 0.5 * (floor(t * 1.3) % 2);

      if (calm) { ships.forEach((s) => (s.f.visible = false)); star.f.visible = false; return; }
      ships.forEach((s) => {
        s.x += s.v * dt;
        if (s.x > 22 || s.x < -22) s.x = -22 * Math.sign(s.v);
        s.f.position.set(s.x, s.y + sin(t * 0.4 + s.z) * 0.3, s.z);
        s.f.rotation.y = s.v < 0 ? PI : 0;
      });
      star.left -= dt;
      star.t += dt;
      if (star.left < 0) { star.left = 5 + random() * 5; star.t = 0; star.x = -12 + random() * 14; star.y = 13 + random() * 5; }
      star.f.visible = star.t < 0.9;
      star.f.position.set((star.x ?? 0) + star.t * 15, (star.y ?? 0) - star.t * 7, -24);
      star.f.rotation.z = -0.44;
      (star.f.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>).material.opacity = max(0, 1 - star.t / 0.9);
    },
  };
};
