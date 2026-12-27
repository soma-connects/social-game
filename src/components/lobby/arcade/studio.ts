// Shared by every 3D scene: the light in the shiny things, clouds, faces on coins, and tidying up.
import * as THREE from 'three';
import { group, lettering, lit, paint, shine } from './things';

const { min, max } = Math;
const CREW_COLOR = { red: '#ff5a5a', blue: '#4dc3ff' };

/** Somebody in the room, floating round the chosen game. */
export interface Friend {
  id: string;
  name: string;
  color: string;
  face?: string;
  /** Set while the crews are being arranged: the crews stand on opposite sides. */
  team: 'red' | 'blue' | null;
  away: boolean;
}

/** What the shiny things reflect: a hidden studio of coloured lamps. */
export const bakeStudio = (gl: THREE.WebGLRenderer) => {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color('#4a4468');
  const lamp = (w: number, h: number, x: number, y: number, z: number, color: string, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  lamp(7, 3, 0, 8, 3, '#ffffff', 9);
  lamp(2.4, 8, -8, 2, 3, '#8fe9ff', 7);
  lamp(2.4, 8, 8, 2, 2, '#ff9fd0', 6);
  lamp(9, 1.2, 0, 1, 9, '#ffffff', 2.4);
  lamp(10, 2, 0, -7, 0, '#6a5cff', 2);
  lamp(3, 3, 3, 4, -8, '#ffd9a0', 6);
  const bake = new THREE.PMREMGenerator(gl);
  const target = bake.fromScene(studio, 0.03);
  bake.dispose();
  scrap(studio);
  return target;
};

/** Frees everything a scene holds on the graphics card. */
export const scrap = (scene: THREE.Object3D) =>
  scene.traverse((o) => {
    const { geometry, material } = o as THREE.Mesh;
    geometry?.dispose();
    for (const m of material ? [material].flat() : []) {
      for (const value of Object.values(m)) if (value instanceof THREE.Texture) value.dispose();
      for (const { value } of Object.values((m as THREE.ShaderMaterial).uniforms ?? {})) if (value instanceof THREE.Texture) value.dispose();
      m.dispose();
    }
    (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
  });

/**
 * Gets every shader in the scene ready, so its first picture does not stutter.
 *
 * The browser offers to say when they are done, but while something else on
 * the screen keeps moving it can sit on that answer for half a minute. So this
 * listens for a moment only, then asks for them one by one, which is always
 * answered, and lets the page breathe in between.
 */
export const warmShaders = async (gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, signal: AbortSignal) => {
  gl.compile(scene, cam);
  const context = gl.getContext(), left = new Set((gl.info.programs ?? []) as unknown as { isReady: () => boolean; program: WebGLProgram }[]);
  const until = performance.now() + 700;
  while (left.size && !signal.aborted) {
    left.forEach((p) => p.isReady() && left.delete(p));
    const [next] = left;
    if (next && performance.now() > until) {
      context.getProgramParameter(next.program, context.LINK_STATUS);
      left.delete(next);
    }
    await new Promise<void>((go) => setTimeout(go, 12));
  }
};

/** A cloud of colour. Soft noise that meets itself at the back of the sky, so there is no seam. */
export const cloud = (seed: number) => {
  const size = 64, dots = Float32Array.from({ length: size * size }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
  const soft = (x: number, y: number, wide: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const dot = (i: number, j: number) => dots[((j + size) % size) * size + (((i % wide) + wide) % wide)];
    return (dot(xi, yi) * (1 - u) + dot(xi + 1, yi) * u) * (1 - v) + (dot(xi, yi + 1) * (1 - u) + dot(xi + 1, yi + 1) * u) * v;
  };
  return paint(512, 256, (c, w, h) => {
    const img = c.createImageData(w, h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let n = 0;
        for (let o = 0, k = 4, g = 0.5; o < 4; o += 1, k *= 2, g *= 0.5) n += soft((x / w) * k, (y / h) * k * 0.8 + o * 9, k) * g;
        const ink = min(1, max(0, (n - 0.4) * 3.1)) ** 1.6 * 255, i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = ink;
        img.data[i + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
  });
};

/** A friend's coin: their face, a lit edge and their name. */
export const makeCoin = (friend: Friend, redraw: () => void) => {
  const ink = friend.team ? CREW_COLOR[friend.team] : friend.color;
  const draw = (c: CanvasRenderingContext2D, img?: HTMLImageElement) => {
    c.fillStyle = friend.color;
    c.fillRect(0, 0, 160, 160);
    if (img) {
      // Fill the square, keeping the top: that is where the face is.
      const side = min(img.naturalWidth, img.naturalHeight);
      c.drawImage(img, (img.naturalWidth - side) / 2, 0, side, side, 0, 0, 160, 160);
      return;
    }
    c.fillStyle = '#10131f';
    c.font = `800 92px ${lettering.family}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(friend.name.trim().charAt(0).toUpperCase() || '?', 80, 86);
  };
  const face = paint(160, 160, (c) => draw(c));
  if (friend.face) {
    const img = new Image();
    img.onload = () => {
      draw((face.image as HTMLCanvasElement).getContext('2d')!, img);
      face.needsUpdate = true;
      redraw();
    };
    img.src = friend.face;
  }
  const first = friend.name.trim().split(/\s+/)[0];
  const name = friend.name.length <= 11 ? friend.name : first.length <= 11 ? first : `${first.slice(0, 10)}…`;
  const label = paint(320, 72, (c) => {
    c.font = '800 42px system-ui,sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 9;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(8,10,30,.7)';
    c.strokeText(name, 160, 38, 300);
    c.fillStyle = '#fff';
    c.fillText(name, 160, 38, 300);
  });
  const edge = lit(ink, 0.9), glow = shine(ink, 1, 0);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: label, transparent: true, depthWrite: false, fog: false }));
  tag.scale.set(0.92, 0.208, 1);
  tag.position.y = -0.29;
  glow.position.z = -0.06;
  const coin = group(
    new THREE.Mesh(new THREE.CircleGeometry(0.17, 40), new THREE.MeshBasicMaterial({ map: face, fog: false, toneMapped: false, color: friend.away ? '#666' : '#fff' })),
    new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 10, 48), edge),
    glow,
    tag
  );
  const hit = new THREE.Mesh(new THREE.CircleGeometry(0.3, 12), new THREE.MeshBasicMaterial({ visible: false }));
  hit.userData.friend = friend.id;
  coin.add(hit);
  return { coin, glow, edge, hit };
};
