// Trivia's world: a quiz show in front of a sun, with one enormous buzzer. A wrong answer brings an eclipse.
import * as THREE from 'three';
import { M, TAU, ball, group, hoop, lay, lettering, lit, melt, mesh, paint, shiny, turned } from '../../lobby/arcade/things';
import { makeCoin, scrap, type Friend } from '../../lobby/arcade/studio';
import { bands, globe } from '../../lobby/arcade/worlds';
import { bits, openWorld, type World, type WorldOptions } from '../openWorld';

const { PI, sin, cos, min, max, ceil, exp, abs } = Math;

export type Beat = 'asking' | 'answering' | 'checking' | 'correct' | 'wrong';

export interface QuizScene {
  beat: Beat;
  /** Time left, 1 to 0. The bulbs round the buzzer go out with it. */
  share: number;
  /** How much of an answer has been heard, in letters. Every new word sends out a ring. */
  said: number;
  /** The front row: everybody but the one answering. */
  friends: Friend[];
}

export interface QuizShow extends World {
  show: (scene: QuizScene) => void;
}

const BULBS = 24, DOME = 1.06;
const DOME_INK: Record<Beat, string> = { asking: '#d0001a', answering: '#e87400', checking: '#e87400', correct: '#00a848', wrong: '#4a1a2c' };

export const openQuiz = (host: HTMLElement, options: WorldOptions & { onTap: () => void }, signal: AbortSignal): Promise<QuizShow | null> => {
  let now: QuizScene | null = null, apply: (next: QuizScene) => void = () => {};
  const sun = { value: new THREE.Vector3(0, 0, -1) }, big = { value: 0.12 }, dark = { value: 0 }, win = { value: 0 }, turn = { value: 0 };
  return openWorld(
    host,
    options,
    signal,
    {
      stars: 700,
      declare: 'uniform vec3 sun;uniform float big,dark,win,turn;',
      sky: { sun, big, dark, win, turn },
      body: `vec3 U=normalize(cross(vec3(1.,0.,0.),sun)),S=cross(sun,U);
        vec2 p=vec2(dot(v,S),dot(v,U));float r=dot(v,sun)<0.?2.:length(p),g=atan(p.y,p.x);
        vec3 m=mist(.002),n=haze(.003);
        c=mix(vec3(.50,.07,.34),vec3(.12,.02,.22),smoothstep(big,big+.20,r));
        c=mix(c,vec3(.025,.010,.085),smoothstep(big+.12,big+.60,r));
        c+=vec3(.42,.08,.62)*m*.42*smoothstep(big,big+.22,r)+vec3(.08,.30,.60)*n*.22*smoothstep(big+.1,big+.4,r);
        float ray=smoothstep(-.22,.22,sin(g*10.+turn)),off=max(0.,r-big);
        c+=mix(vec3(1.,.36,.20),vec3(.30,1.,.45),win)*ray*.34*exp(-off*3.4)*(1.-dark*.9);
        c+=mix(vec3(1.,.55,.20),vec3(.55,1.,.45),win*.6)*(exp(-off*15.)*.62+exp(-off*46.)*.5)*(1.-dark*.25);
        vec2 q=p/big;
        float grain=texture2D(a,q*.22+vec2(t*.005,0.)).r*.6+texture2D(b,q*.55-vec2(t*.008,0.)).r*.5,limb=sqrt(max(0.,1.-r*r/(big*big)));
        vec3 star=mix(vec3(1.,.27,.10),vec3(1.,.74,.20),limb*.9+grain*.25-.08);star=mix(star,vec3(1.,.96,.74),smoothstep(.15,.95,grain)*limb*.85);star=mix(star,vec3(.93,.25,.06),smoothstep(.16,.0,grain)*.30*(1.-limb*.5));
        c=mix(c,star,smoothstep(big*1.012,big*.985,r));
        vec2 k=p-vec2((1.-dark)*2.5,(1.-dark)*.8)*big;
        c=mix(c,vec3(.030,.010,.055),smoothstep(big*1.0,big*.97,length(k))*smoothstep(.0,.05,dark));
        c*=1.-dark*.35;`,
    },
    async ({ scene, cam, calm, stopped }) => {
      const still = calm ? 0 : 1;
      const key = new THREE.DirectionalLight('#fff2e2', 2.2), back = new THREE.PointLight('#ff9a4a', 70, 0, 1.7), front = new THREE.PointLight('#ff5ab0', 20, 0, 1.6);
      key.position.set(-2.4, 6, 5);
      back.position.set(0, 2.4, -4.2);
      front.position.set(3, 1, 4);
      scene.add(key, back, front);

      // ---- The stage: a round floor floating in space ----
      const plum = shiny('#3a0f4e', 0.35, 0.22), deep = shiny('#1c0728', 0.3, 0.3), strip = lit('#ff4fa0', 1.5);
      const top = paint(512, 512, (c) => {
        const g = c.createRadialGradient(256, 256, 20, 256, 256, 256);
        g.addColorStop(0, '#7a1f86');
        g.addColorStop(0.7, '#43125c');
        g.addColorStop(1, '#2a0a3e');
        c.fillStyle = g;
        c.fillRect(0, 0, 512, 512);
        // The sun's rays carry on across the floor.
        c.translate(256, 256);
        for (let i = 0; i < 20; i += 2) {
          c.beginPath();
          c.moveTo(0, 0);
          c.arc(0, 0, 256, (i / 20) * TAU, ((i + 1) / 20) * TAU);
          c.fillStyle = 'rgba(255,120,170,.20)';
          c.fill();
        }
      });
      const boards = mesh(new THREE.CircleGeometry(2.62, 72), new THREE.MeshPhysicalMaterial({ map: top, metalness: 0.2, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1, emissive: '#ffffff', emissiveMap: top, emissiveIntensity: 0.22 }), 0, -0.5, 0);
      boards.rotation.x = -PI / 2;
      const stage = melt(group(
        mesh(turned([[2.62, -0.5], [2.74, -0.54], [2.74, -0.78], [2.3, -0.9], [1.5, -1.5], [0.6, -2], [0, -2.1]], 64), plum),
        hoop(2.75, 0.035, strip, -0.66),
        hoop(1.92, 0.03, strip, -1.24)
      ));

      // ---- The buzzer ----
      const base = melt(group(
        mesh(turned([[0, -0.5], [1.74, -0.5], [1.78, -0.42], [1.7, -0.1], [1.6, 0.04], [1.2, 0.06], [1.14, 0], [0, 0]], 72), deep),
        hoop(1.7, 0.055, M.gold, -0.1),
        hoop(1.14, 0.06, M.gold, 0.05),
        hoop(1.76, 0.06, M.gold, -0.45)
      ));
      const skin = shiny(DOME_INK.asking, 0, 0.16, { emissive: DOME_INK.asking, emissiveIntensity: 0.42 });
      const dome = mesh(turned([[DOME, -0.4], [DOME, 0.06], ...Array.from({ length: 15 }, (_, i) => [DOME * cos((i / 14) * (PI / 2)), 0.06 + 0.66 * sin((i / 14) * (PI / 2))])], 72), skin);
      const sign = paint(256, 256, (c) => {
        c.fillStyle = '#ffffff';
        c.font = `800 236px ${lettering.family}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('?', 128, 140);
      });
      // The question mark lies on the dome's curve, facing whoever is about to hit it.
      const mark = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 20, PI / 2 - 0.4, 0.8, 0.34, 0.8), new THREE.MeshBasicMaterial({ map: sign, transparent: true, toneMapped: false, depthWrite: false }));
      mark.scale.set(DOME * 1.004, 0.664, DOME * 1.004);
      mark.position.y = 0.062;
      const press = group(dome, mark);
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.076, 14, 10), new THREE.MeshBasicMaterial({ toneMapped: false }), BULBS), at = new THREE.Object3D(), ink = new THREE.Color();
      for (let i = 0; i < BULBS; i += 1) {
        // The first bulb stands at the front, and they go out clockwise.
        const a = (i / BULBS) * TAU;
        lay(at, sin(a) * -1.4, 0.075, cos(a) * 1.4);
        at.updateMatrix();
        bulbs.setMatrixAt(i, at.matrix);
        bulbs.setColorAt(i, ink.set('#ffffff'));
      }
      const buzzer = group(base, press, bulbs);
      scene.add(boards, stage, buzzer);
      const waves = Array.from({ length: 4 }, () => {
        const o = new THREE.Mesh(new THREE.TorusGeometry(1, 0.022, 8, 80), new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        o.rotation.x = PI / 2;
        scene.add(o);
        return { o, age: 9 };
      });
      if (await stopped()) return null;

      // ---- Two worlds for company ----
      const near = globe(paint(512, 256, (c) => bands(c, ['#0fb7a8', '#0a6f9e', '#3fe0c0', '#0b4f86', '#17c2b0'], 0.5)), '#7dffe9', 0.24, 0.72);
      const far = globe(paint(512, 256, (c) => bands(c, ['#ff7ab8', '#a13bd1', '#ff9fd0', '#7a2bb8', '#ff6aa8'], 0.4)), '#ffc4ea', 0.24, 0.42);
      scene.add(near, far);
      const paper = bits(scene, 190, 0.15, false), sparks = bits(scene, 120, 0.24);
      const crowd = group();
      scene.add(crowd);

      // ---- What is going on ----
      let made = '', coins: THREE.Object3D[] = [], hit = 0, next = 0, wave = 0, party = 0, down = 0, share = 1, hop = 0;
      const ring = (ink: string) => {
        const w = waves[(wave = (wave + 1) % waves.length)];
        w.age = 0;
        (w.o.material as THREE.MeshBasicMaterial).color.set(ink);
      };
      apply = (to) => {
        const was = now;
        now = to;
        const names = to.friends.map((f) => [f.id, f.name, f.color, f.face, f.away].join()).join('|');
        if (names !== made) {
          made = names;
          scrap(crowd);
          crowd.clear();
          coins = to.friends.map((f, i) => {
            const { coin } = makeCoin(f, () => {}), n = to.friends.length, a = (i - (n - 1) / 2) * min(0.42, 1.7 / max(1, n - 1));
            coin.userData.at = [sin(a) * 2.42, cos(a) * 2.1 + 0.32, i];
            coin.scale.setScalar(1.24);
            coin.children[3].position.z = 0.1;
            crowd.add(coin);
            return coin;
          });
        }
        if (!was) return;
        if (was.beat === 'asking' && to.beat === 'answering') {
          hit = 1;
          ring('#ffffff');
          sparks.fire(new THREE.Vector3(0, 0.5, 0.4), ['#ffffff', '#ffd27a', '#ff6a3c'], 5.5, { up: 1.6, fall: 3.4 });
        }
        if (to.said > was.said) ring('#ffd27a');
        if (to.beat === 'correct' && was.beat !== 'correct') {
          party = 2.9;
          hop = 1;
          sparks.fire(new THREE.Vector3(0, 0.6, 0.4), ['#ffffff', '#7dffb0', '#ffe27a'], 6.5, { up: 2.4, fall: 3 });
        }
      };

      const place = new THREE.Vector3(), focus = new THREE.Vector3(0, -0.02, 0.1), eye = new THREE.Vector3(), tone = new THREE.Color();
      /** The direction of a place on the screen, given in pixels. */
      const toward = (x: number, y: number, view: { width: number; height: number }) => place.set((x / view.width) * 2 - 1, 1 - (y / view.height) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
      return {
        tap: (find) => {
          if (now?.beat === 'asking' && find([buzzer])) options.onTap();
        },
        beat: (t, dt, view) => {
          if (!now) return;
          const { beat } = now, k = (speed: number) => 1 - exp(-dt * speed), lost = beat === 'wrong';
          dark.value += ((lost ? 1 : 0) - dark.value) * k(1.9);
          win.value += ((beat === 'correct' ? 1 : 0) - win.value) * k(5);
          turn.value += dt * still * (beat === 'correct' ? 3.4 : beat === 'checking' ? 2.2 : lost ? 0.1 : 0.42);
          share += (now.share - share) * k(6);

          // ---- The buzzer ----
          const wide = view.width / view.height;
          down += ((beat === 'asking' ? 0 : 1) - down) * k(beat === 'asking' ? 6 : 26);
          hit = max(0, hit - dt * 3.4);
          press.position.y = -0.34 * down - 0.06 * hit * sin(hit * 14);
          const ready = beat === 'asking' ? 0.5 + 0.5 * sin(t * 3.4) * still : 0;
          skin.color.lerp(tone.set(DOME_INK[beat]), k(9));
          skin.emissive.copy(skin.color);
          skin.emissiveIntensity = lost ? 0.05 : beat === 'asking' ? 0.22 + ready * 0.3 : 0.4 + 0.15 * sin(t * 6) * still;
          (mark.material as THREE.MeshBasicMaterial).opacity = lost ? 0.25 : 1;
          const on = ceil(share * BULBS - 0.2), hurry = share < 0.34 && (beat === 'asking' || beat === 'answering');
          for (let i = 0; i < BULBS; i += 1) {
            let lamp = i < on ? 1 : 0.09;
            if (hurry && i < on) lamp = still ? 0.5 + 0.5 * sin(t * 13) : 1;
            if (beat === 'checking') lamp = max(0.1, cos((i / BULBS) * TAU * 3 - t * 9)) ** 2;
            if (beat === 'correct') lamp = 0.4 + 0.6 * (sin(t * 12 + i * PI) > 0 ? 1 : 0);
            if (lost) lamp = 0.04;
            bulbs.setColorAt(i, ink.set(beat === 'correct' ? '#a8ffc6' : hurry ? '#ff7a6a' : '#ffe9b0').multiplyScalar(0.1 + lamp * 1.2));
          }
          bulbs.instanceColor!.needsUpdate = true;

          // ---- Rings: one for every word, and a slow pulse while the show waits for one ----
          next -= dt;
          if (next < 0 && still && (beat === 'answering' || beat === 'asking')) {
            next = beat === 'answering' ? 1.1 : 1.85;
            ring(beat === 'answering' ? '#ffb84a' : '#ff5a6a');
          }
          for (const w of waves) {
            w.age += dt * 1.15;
            const u = min(1, w.age), size = 1.2 + u * 1.5;
            w.o.scale.set(size, size, 1);
            w.o.position.y = 0.1 - u * 0.42;
            w.o.visible = u < 1;
            (w.o.material as THREE.MeshBasicMaterial).opacity = (1 - u) ** 1.6 * 0.95;
          }

          // ---- The front row ----
          hop = max(0, hop - dt * 0.36);
          coins.forEach((coin) => {
            const [x, z, i] = coin.userData.at as number[], jump = hop > 0 ? abs(sin(t * 6 + i * 1.3)) * 0.34 * still * min(1, hop * 3) : 0;
            coin.position.set(x, 0 + jump + sin(t * 1.6 + i * 2) * 0.025 * still - dark.value * 0.05, z);
            coin.rotation.z = lost ? 0.14 * (i % 2 ? 1 : -1) * dark.value : sin(t * 1.2 + i) * 0.05 * still;
          });

          // ---- Lights, worlds and confetti ----
          const glow = 1 - dark.value * 0.8;
          key.intensity = 2.2 * (1 - dark.value * 0.72);
          back.intensity = 70 * glow;
          front.intensity = 20 * glow;
          for (const o of [near, far]) o.material.uniforms.own.value = 0.24 * glow;
          near.rotation.y = t * 0.06 * still;
          far.rotation.y = -t * 0.09 * still;
          if (party > 0) {
            const before = party;
            party -= dt;
            if (ceil(before / 1.2) !== ceil(party / 1.2) || before === 2.9) paper.fire(new THREE.Vector3(0, 0.9, 0.6), ['#ff6ab8', '#ffd23f', '#5ce1ff', '#7dff9b', '#ffffff'], 4.6, { up: 3, fall: 1.9, life: 2.1 });
          }
          paper.beat(dt);
          sparks.beat(dt);

          // ---- Where to look from ----
          eye.set(sin(t * 0.23) * 0.05 * still, 0.6, 1);
          view.frame(focus, eye, 4, 4.9);
          const clear = max(80, view.floor - view.top), mid = view.top + clear / 2, size = min(clear * 0.56, view.width * 0.47);
          sun.value.copy(toward(view.width / 2, mid - clear * 0.1, view));
          big.value = sin((size * cam.fov * PI) / 180 / view.height);
          near.position.copy(toward(view.width * (wide > 1 ? 0.17 : 0.1), view.top + clear * (wide > 1 ? 0.25 : 0.1), view)).multiplyScalar(17).add(cam.position);
          far.position.copy(toward(view.width * (wide > 1 ? 0.84 : 0.9), view.top + clear * (wide > 1 ? 0.12 : 0.2), view)).multiplyScalar(17).add(cam.position);
        },
      };
    }
  ).then((world) => (world ? { ...world, show: (to: QuizScene) => apply(to) } : null));
};
