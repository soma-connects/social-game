// The game master's own stage: he leans over his desk, and the players hover in front of it in their ships.
import * as THREE from 'three';
import { STARTING_LIVES } from '@/lib/gameRules';
import { TAU, group, halo, hoop, lettering, lit, mesh, paint, shine, shiny } from '../../lobby/arcade/things';
import { SKIN, globe } from '../../lobby/arcade/worlds';
import type { Friend } from '../../lobby/arcade/studio';
import { NECK, SHOULDER, craft, firePaint, shipOf } from '../board/pilot';
import { skin } from '../board/shapes';
import { bits, openWorld, type World, type WorldOptions } from '../openWorld';
import { NOISE } from './face';
import { makeFigure } from './figure';
import { makeOverlord } from './overlord';
import type { Figure } from './rigging';
import { fuse, type Part } from './form';
import { darkInk, makeSprings, perform, type Being, type Mood } from './moods';

const { PI, sin, cos, min, max, abs, exp, atan2, random, floor } = Math;
const clamp = (x: number, low = 0, high = 1) => min(high, max(low, x));

export interface Seat extends Friend {
  lives: number;
  /** Out of the game: they still watch, and still vote. */
  out: boolean;
  mine: boolean;
  /** His favourite, or the one he has it in for. */
  mark: 'pet' | 'marked' | null;
}

export interface HostScene {
  /** Who sits behind the desk: the showman, or his dark side. */
  being: Being;
  seats: Seat[];
  /** Whose turn it is to answer: their ship comes forward into the light. */
  onSpot: string | null;
  mood: Mood;
  /** Whoever the mood is about, when that is not the one in the light. */
  about: string | null;
  /** Changes whenever the mood should start over, even if it is the same one again. */
  since: string;
  /** 0 while there is plenty of time, 1 when it has run out. */
  hurry: number;
  /** They will not be answering: `ran` when they fled, `thrown` when he sent them flying. */
  gone: 'ran' | 'thrown' | null;
}

export interface HostWorld extends World {
  show: (scene: HostScene) => void;
  /** How much of the width is his, from the left. The rest is for the words beside him. */
  setShare: (share: number) => void;
}

/** Whether he is speaking and how loud he is at this moment. Asked once for every picture. */
export type Voice = () => { talk: number; loud: number; round: number };

const BARS = 84;
/** The ring of light behind him, which jumps with his voice. */
const makeRing = (tone: THREE.IUniform) => {
  const levels = { value: new Float32Array(BARS / 2 + 1) };
  const o = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.75, 128, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { tone, levels, power: { value: 1 } },
    vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p;uniform vec3 tone;uniform float levels[${BARS / 2 + 1}];uniform float power;
      void main(){float r=length(p),a=abs(atan(p.x,p.y))/3.14159265*${(BARS / 2).toFixed(1)};int i=int(min(floor(a),${(BARS / 2 - 1).toFixed(1)}));
        float v=levels[i],side=(fract(a)-.5)*3.14159265/${(BARS / 2).toFixed(1)}*r,end=1.86+v*.72,w=length(fwidth(p))*.7;
        float bar=smoothstep(.026+w,.026-w*.2,abs(side))*smoothstep(1.76,1.79,r)*smoothstep(end+.012,end-.012,r);
        float line=smoothstep(.022,.0,abs(r-1.68))+exp(-abs(r-1.68)*13.)*.36;
        float fade=.30+.70*smoothstep(-1.4,1.1,p.y);
        gl_FragColor=vec4((tone*(bar*(.85+v*1.1)+line)+vec3(bar*v*.5))*power*fade,1.);}`,
  }));
  o.renderOrder = 3;
  return { o, levels: levels.value, power: (o.material as THREE.ShaderMaterial).uniforms.power };
};

/** Behind the dark one stands a black sun, and its fire jumps with his voice. */
const makeEclipse = (tone: THREE.IUniform, levels: Float32Array) => {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.6), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { tone, levels: { value: levels }, power: { value: 0 }, t: { value: 0 } },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p;uniform vec3 tone;uniform float levels[${BARS / 2 + 1}];uniform float power,t;
      float rnd(vec3 q){q=fract(q*.3183099+.1);q*=17.;return fract(q.x*q.y*q.z*(q.x+q.y+q.z));}
      float soft(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(rnd(i),rnd(i+vec3(1,0,0)),f.x),mix(rnd(i+vec3(0,1,0)),rnd(i+vec3(1,1,0)),f.x),f.y),mix(mix(rnd(i+vec3(0,0,1)),rnd(i+vec3(1,0,1)),f.x),mix(rnd(i+vec3(0,1,1)),rnd(i+vec3(1,1,1)),f.x),f.y),f.z);}
      void main(){float r=length(p),out1=max(0.,r-1.72);vec2 way=p/max(r,.001);
        int i=int(min(abs(atan(p.x,p.y))/3.14159265*${(BARS / 2).toFixed(1)},${(BARS / 2 - 1).toFixed(1)}));float v=levels[i]*.6+levels[max(0,i-1)]*.4;
        float a=soft(vec3(way*2.3,r*.5-t*.22)),b=soft(vec3(way*6.5,r*.9-t*.45)),c=soft(vec3(way*17.,r*1.3-t*.8));
        float ray=a*.45+b*.35+c*.20,reach=.16+ray*ray*1.25+v*1.05;
        float fire=exp(-out1/reach*2.1)*smoothstep(.12,.75,ray+.18*exp(-out1*5.))*smoothstep(1.66,1.74,r);
        float edge=exp(-abs(r-1.735)*46.)+.45*exp(-abs(r-1.735)*11.);
        vec3 light=(tone*(tone*.7+.3)*fire*1.5+mix(tone,vec3(1.,.93,.82),.62)*edge*1.15)*power*smoothstep(3.75,2.5,r);
        float hole=smoothstep(1.76,1.71,r)*.97*min(power,1.);
        gl_FragColor=vec4(light,hole);}`,
  }));
  o.renderOrder = 3;
  return o;
};

/** Black smoke that swallows whoever is there, and burns away round whoever comes. */
const makeVeil = () => {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 6.2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ember: { value: new THREE.Color() }, k: { value: 0 }, t: { value: 0 } },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p;uniform vec3 ember;uniform float k,t;${NOISE}
      void main(){vec3 q=vec3(p*vec2(1.7,1.5)-vec2(0.,t*.75),t*.35);vec2 bend=vec2(soft3(q*1.3+3.),soft3(q*1.3+11.))-.5;q.xy+=bend*1.5;
        float n=soft3(q*1.6)*.52+soft3(q*3.7+5.)*.30+soft3(q*8.3)*.18,r=length(p*vec2(1.,.92)),a=pow(max(0.,sin(k*3.14159)),.55);
        // It closes in from all round, and opens again from the middle.
        float level=k<.5?a*1.75-r*.9-(1.-n)*.85:a*2.3+r*.55-1.25-(1.-n)*.75;level=min(level,(1.-r)*1.6);
        float thick=smoothstep(.0,.22,level)*smoothstep(1.,.62,r),burn=smoothstep(-.05,.02,level)*smoothstep(.20,.03,level)*smoothstep(1.,.75,r);
        vec3 c=vec3(.020,.010,.034)+vec3(.11,.05,.16)*pow(n,3.)+ember*ember*pow(n,5.)*.9;
        gl_FragColor=vec4(c*thick+(ember*(ember+.2)*1.5+vec3(.35,.22,.10)*burn)*burn,thick);}`,
  }));
  o.position.set(0, 1.05, 1.72);
  o.renderOrder = 6;
  o.visible = false;
  return o;
};

/** Broken worlds that circle him. */
const makeRubble = () => {
  const stone = shiny('#241b3a', 0.3, 0.5, { flatShading: true, clearcoat: 0.3 }), N = 34, o = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), stone, N), all = group(o);
  const list = Array.from({ length: N }, (_, i) => ({ a: (i / N) * TAU + random() * 0.3, r: 2.35 + random() ** 1.6 * 1.5, y: (random() - 0.5) * 2.4, s: 0.03 + random() ** 3 * 0.17, w: 0.05 + random() * 0.07 })), d = new THREE.Object3D();
  o.frustumCulled = false;
  return {
    all,
    beat: (t: number) => {
      list.forEach((x, i) => {
        // In a ring round the black sun, so that nothing ever passes in front of his face.
        const a = x.a + t * x.w;
        d.position.set(sin(a) * x.r * 1.12, 1.42 + cos(a) * x.r * 0.86, x.y * 0.4 - 1.5);
        d.rotation.set(t * x.w * 3 + i, t * x.w * 5, i);
        d.scale.set(x.s, x.s * 0.72, x.s * 0.9);
        d.updateMatrix();
        o.setMatrixAt(i, d.matrix);
      });
      o.instanceMatrix.needsUpdate = true;
    },
  };
};

/** A moon with nobody on it. */
const paintDead = (c: CanvasRenderingContext2D) => {
  c.fillStyle = '#4a3148';
  c.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 90; i += 1) {
    const x = random() * 512, y = 16 + random() * 224, r = 3 + random() ** 3 * 26, wide = 1 / Math.max(0.35, sin((y / 256) * PI));
    c.fillStyle = 'rgba(20,8,24,.42)';
    c.beginPath();
    c.ellipse(x, y, r * wide, r, 0, 0, TAU);
    c.fill();
    c.strokeStyle = 'rgba(190,140,150,.22)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(x + 1, y + 1.4, r * wide, r, 0, 0, PI);
    c.stroke();
  }
};
/** The world he broke: black rock, and fire in the cracks. */
const paintBroken = (c: CanvasRenderingContext2D) => {
  c.fillStyle = '#150e22';
  c.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 160; i += 1) {
    c.fillStyle = i % 2 ? 'rgba(60,40,84,.20)' : 'rgba(5,3,12,.35)';
    c.beginPath();
    c.ellipse(random() * 512, random() * 256, 10 + random() * 40, 4 + random() * 14, random() * 3, 0, TAU);
    c.fill();
  }
  // Every crack splits, and splits again, thinner each time.
  const cracks: { line: [number, number][]; wide: number }[] = [], split = (x: number, y: number, way: number, wide: number, long: number) => {
    const line: [number, number][] = [[x, y]];
    for (let n = 0; n < long; n += 1) {
      way += (random() - 0.5) * 1.3;
      line.push([(x += cos(way) * 9), (y += sin(way) * 7)]);
      if (wide > 0.35 && random() < 0.24) split(x, y, way + (random() < 0.5 ? 0.9 : -0.9), wide * 0.55, long * 0.6);
    }
    cracks.push({ line, wide });
  };
  for (let i = 0; i < 9; i += 1) split((i / 9) * 512 + random() * 30, 40 + random() * 176, random() * TAU, 1, 13);
  for (const { line, wide: w } of cracks) {
    for (const [ink, wide] of [['rgba(255,60,16,.20)', 8 * w], ['#f0541a', 2.6 * w], ['#ffd9a0', 1.1 * w]] as const) {
      c.strokeStyle = ink;
      c.lineWidth = wide;
      c.lineJoin = 'round';
      c.beginPath();
      line.forEach(([x, y]) => c.lineTo(x, y));
      c.stroke();
    }
  }
};

/** Light rising from the pad under whoever has to answer. From above it would lie across his face. */
const makeBeam = () => {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.5, 1.5, 48, 1, true).translate(0, 0.75, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { tone: { value: new THREE.Color('#fff1d6') }, power: { value: 0 } },
    vertexShader: 'varying float h;varying vec3 n,e;void main(){h=uv.y;vec4 w=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;e=-w.xyz;gl_Position=projectionMatrix*w;}',
    fragmentShader: 'varying float h;varying vec3 n,e;uniform vec3 tone;uniform float power;void main(){float f=abs(dot(normalize(n),normalize(e)));gl_FragColor=vec4(tone*(.25+.75*pow(1.-f,2.))*pow(1.-h,1.7)*.42*power,1.);}',
  }));
  o.renderOrder = 7;
  o.frustumCulled = false;
  return o;
};

// ---- Signs that pop up beside him, as in a comic ----
type Emote = 'heart' | 'skull' | 'flame' | 'coin' | 'ask' | 'bang' | 'cross' | 'sleep' | 'ha' | 'note';
const EMOTES: Record<Emote, (c: CanvasRenderingContext2D) => void> = {
  heart: (c) => {
    c.beginPath();
    c.moveTo(64, 112);
    c.bezierCurveTo(-24, 52, 26, -8, 64, 36);
    c.bezierCurveTo(102, -8, 152, 52, 64, 112);
    c.fillStyle = '#ff4f86';
    c.fill();
    c.stroke();
  },
  skull: (c) => {
    c.beginPath();
    c.arc(64, 54, 42, PI * 0.86, PI * 0.14);
    c.quadraticCurveTo(98, 86, 86, 90);
    c.lineTo(86, 112);
    c.lineTo(42, 112);
    c.lineTo(42, 90);
    c.quadraticCurveTo(30, 86, 25, 70);
    c.closePath();
    c.stroke();
    c.fillStyle = '#efe6d8';
    c.fill();
    c.fillStyle = '#1a0410';
    for (const x of [46, 82]) {
      c.beginPath();
      c.ellipse(x, 60, 11, 13, 0, 0, TAU);
      c.fill();
    }
    c.beginPath();
    c.moveTo(64, 74);
    c.lineTo(57, 86);
    c.lineTo(71, 86);
    c.fill();
    for (const x of [53, 64, 75]) c.fillRect(x - 2, 96, 4, 16);
    c.fillStyle = '#ff5a1e';
    for (const x of [46, 82]) {
      c.beginPath();
      c.arc(x, 61, 5, 0, TAU);
      c.fill();
    }
  },
  flame: (c) => {
    for (const [ink, size] of [['#ff4a16', 1], ['#ffb02e', 0.62], ['#fff1c4', 0.32]] as const) {
      c.save();
      c.translate(64, 114);
      c.scale(size, size);
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(-52, -4, -44, -52, -18, -70);
      c.bezierCurveTo(-18, -54, -8, -50, -4, -58);
      c.bezierCurveTo(4, -76, -6, -90, 4, -106);
      c.bezierCurveTo(14, -78, 48, -62, 40, -26);
      c.bezierCurveTo(36, -8, 20, 0, 0, 0);
      c.closePath();
      if (size === 1) c.stroke();
      c.fillStyle = ink;
      c.fill();
      c.restore();
    }
  },
  coin: (c) => {
    c.beginPath();
    c.arc(64, 64, 46, 0, TAU);
    c.fillStyle = '#ffc93c';
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(64, 64, 32, 0, TAU);
    c.lineWidth = 6;
    c.strokeStyle = '#a8620a';
    c.stroke();
    c.fillStyle = '#a8620a';
    c.fillRect(58, 46, 12, 36);
  },
  ask: (c) => word(c, '?', 108, '#ffffff'),
  bang: (c) => word(c, '!', 112, '#ffd23f'),
  ha: (c) => word(c, 'HA', 74, '#ffffff'),
  sleep: (c) => word(c, 'Z', 92, '#ffffff'),
  note: (c) => word(c, '♪', 104, '#ffffff'),
  // The mark of temper: four strokes round a corner.
  cross: (c) => {
    c.lineWidth = 15;
    c.lineCap = 'round';
    for (const [ink, wide] of [['#1a0410', 26], ['#ff3040', 14]] as const) {
      c.strokeStyle = ink;
      c.lineWidth = wide;
      for (let i = 0; i < 4; i += 1) {
        c.save();
        c.translate(64, 64);
        c.rotate((i * PI) / 2);
        c.beginPath();
        c.arc(40, -40, 30, PI * 0.56, PI * 0.94);
        c.stroke();
        c.restore();
      }
    }
  },
};
const word = (c: CanvasRenderingContext2D, text: string, px: number, ink: string) => {
  c.font = `800 ${px}px ${lettering.family}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 16;
  c.strokeText(text, 64, 70);
  c.fillStyle = ink;
  c.fillText(text, 64, 70);
};
/** What rises beside him in each mood, and how many seconds lie between two of them. */
const SHOWS: Partial<Record<Mood, [Emote, number, number]>> = {
  hello: ['note', 0.7, 3], calling: ['bang', 0.5, 1], hunting: ['cross', 1.5, 9], teasing: ['heart', 0.8, 99], judging: ['ask', 1.1, 99], delighted: ['heart', 0.34, 99], gloating: ['ha', 0.42, 9], furious: ['cross', 0.8, 9], bored: ['sleep', 1.3, 99], greedy: ['coin', 0.3, 14], plotting: ['note', 1, 5],
};
/** Hearts and tunes are not for the dark one. */
const GRIM: Partial<Record<Emote, Emote>> = { heart: 'skull', note: 'flame' };

const makeSigns = (scene: THREE.Scene) => {
  const maps = new Map<Emote, THREE.Texture>(), mapOf = (what: Emote) => {
    if (!maps.has(what))
      maps.set(what, paint(128, 128, (c) => {
        c.lineJoin = 'round';
        c.lineWidth = 9;
        c.strokeStyle = '#120a26';
        EMOTES[what](c);
      }));
    return maps.get(what)!;
  };
  const list = Array.from({ length: 9 }, () => {
    const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: mapOf('heart'), transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 }));
    o.renderOrder = 9;
    o.visible = false;
    scene.add(o);
    return { o, age: 9, from: new THREE.Vector3(), way: 1, size: 0.4 };
  });
  let next = 0;
  // The rest are painted when there is a quiet moment, not in the middle of a joke.
  return {
    ready: async (stopped: () => Promise<boolean>) => {
      for (const what of Object.keys(EMOTES) as Emote[]) {
        if (await stopped()) return;
        mapOf(what);
      }
    },
    maps,
    pop: (what: Emote, at: THREE.Vector3, way: number, size: number) => {
      const s = list[(next = (next + 1) % list.length)];
      s.o.material.map = mapOf(what);
      s.age = 0;
      s.from.copy(at);
      s.way = way;
      s.size = size;
      s.o.visible = true;
    },
    beat: (dt: number) => {
      for (const s of list) {
        if (!s.o.visible) continue;
        s.age += dt;
        const k = s.age / 1.7;
        if (k >= 1) {
          s.o.visible = false;
          continue;
        }
        const grow = min(1, s.age * 6), pop = grow * (1 + 0.35 * sin(grow * PI));
        s.o.position.set(s.from.x + s.way * (0.16 + k * 0.4) + sin(s.age * 5) * 0.04, s.from.y + k * 0.95, s.from.z);
        s.o.scale.setScalar(max(0.001, s.size * pop));
        s.o.material.rotation = sin(s.age * 6) * 0.14 - s.way * 0.1;
        s.o.material.opacity = clamp((1 - k) * 2.6);
      }
    },
  };
};

/** Steam from both ears. */
const makeSteam = (scene: THREE.Scene) => {
  const puffs = Array.from({ length: 16 }, (_, i) => {
    const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: '#eceaff', transparent: true, depthWrite: false, opacity: 0 }));
    o.renderOrder = 6;
    scene.add(o);
    return { o, age: 9, side: i % 2 ? 1 : -1, from: new THREE.Vector3(), up: 0 };
  });
  let due = 0, next = 0;
  return (dt: number, power: number, head: THREE.Object3D) => {
    due -= dt;
    if (power > 0.2 && due < 0) {
      due = 0.055 / power;
      const p = puffs[(next = (next + 1) % puffs.length)];
      p.age = 0;
      p.up = random();
      p.from.set(p.side * 1.36, 0.08, 0).applyMatrix4(head.matrixWorld);
    }
    for (const { o, age, side, from, up } of puffs.map((p) => ((p.age += dt), p))) {
      const k = age / 0.85;
      o.visible = k < 1;
      if (k >= 1) continue;
      o.position.set(from.x + side * (k * 0.85), from.y + k * (0.25 + up * 0.4), from.z);
      o.scale.setScalar(0.16 + k * 0.62);
      o.material.opacity = 0.62 * (1 - k) ** 1.4;
    }
  };
};

// ---- The players ----
const makeTag = (seat: Seat, crowded: boolean) => {
  const c = document.createElement('canvas');
  c.width = 360;
  c.height = 204;
  const map = new THREE.CanvasTexture(c), o = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
  map.colorSpace = THREE.SRGBColorSpace;
  o.scale.set(1.2, 0.68, 1);
  o.renderOrder = 8;
  const heart = (x: CanvasRenderingContext2D, cx: number, cy: number, r: number) => {
    x.beginPath();
    x.moveTo(cx, cy + r);
    x.bezierCurveTo(cx - r * 1.9, cy - r * 0.2, cx - r * 0.8, cy - r * 1.4, cx, cy - r * 0.45);
    x.bezierCurveTo(cx + r * 0.8, cy - r * 1.4, cx + r * 1.9, cy - r * 0.2, cx, cy + r);
  };
  const draw = (s: Seat, crowded: boolean) => {
    const x = c.getContext('2d')!, first = s.name.trim().split(/\s+/)[0], most = crowded ? 7 : 10, short = s.name.length <= most ? s.name : first.length <= most ? first : `${first.slice(0, most - 1)}…`;
    x.clearRect(0, 0, 360, 204);
    x.lineJoin = 'round';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `800 ${s.mine ? 58 : 54}px system-ui,sans-serif`;
    x.lineWidth = 14;
    x.strokeStyle = 'rgba(10,6,30,.86)';
    x.strokeText(short, 180, 44, 340);
    x.fillStyle = s.mine ? '#ffdc7a' : '#ffffff';
    x.fillText(short, 180, 44, 340);
    if (s.out) {
      x.font = '800 40px system-ui,sans-serif';
      x.strokeText('Out', 180, 106);
      x.fillStyle = '#ffb3ab';
      x.fillText('Out', 180, 106);
    } else
      for (let i = 0; i < STARTING_LIVES; i += 1) {
        heart(x, 180 + (i - (STARTING_LIVES - 1) / 2) * 52, 106, 19);
        x.lineWidth = 10;
        x.stroke();
        x.fillStyle = i < s.lives ? '#ff4766' : '#6d6788';
        x.fill();
      }
    if (s.mark) {
      // Whom he likes, and whom he is after.
      const text = s.mark === 'pet' ? 'His pet' : 'Marked';
      x.font = '800 33px system-ui,sans-serif';
      const wide = x.measureText(text).width + 34;
      x.beginPath();
      x.roundRect(180 - wide / 2, 140, wide, 48, 24);
      x.lineWidth = 8;
      x.stroke();
      x.fillStyle = s.mark === 'pet' ? '#ffc6ea' : '#ff8f7d';
      x.fill();
      x.fillStyle = '#17102a';
      x.fillText(text, 180, 165);
    }
    map.needsUpdate = true;
  };
  draw(seat, crowded);
  return { o, draw };
};

const makeShip = (seat: Seat, crowded: boolean) => {
  const { body, fire } = craft(shipOf(seat.id)), suit = skin(seat.color), flame = firePaint(), odd = (seat.id.charCodeAt(seat.id.length - 1) || 0) % 7;
  const ship = group(new THREE.Mesh(body, suit), new THREE.Mesh(fire, flame)), tag = makeTag(seat, crowded), all = group(ship, tag.o);
  ship.children[1].renderOrder = 6;
  ship.children[1].frustumCulled = false;
  ship.rotation.order = 'YXZ';
  const q = new THREE.Quaternion(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), one = new THREE.Vector3(1, 1, 1), was = new THREE.Vector3();
  let told = JSON.stringify([seat, crowded]), fear = 0, lookUp = 0, wave = 0, bank = 0, first = true;
  return {
    all, ship, tag: tag.o, odd,
    wear: (next: Seat, crowded: boolean) => {
      const now = JSON.stringify([next, crowded]);
      if (now === told) return;
      told = now;
      tag.draw(next, crowded);
    },
    /** `scared` from 0 to 1, `up` how much they look up at him, `hello` to wave. */
    beat: (t: number, dt: number, s: { scared: number; up: number; hello: number; tumble: number; away: boolean; rush: number }) => {
      const k = (rate: number) => 1 - exp(-dt * rate), { head, arm, blink, cold, sunny } = suit.uniforms, { push, t: fireTime } = flame.uniforms;
      if (first) (first = false), was.copy(all.position);
      const vx = (all.position.x - was.x) / max(dt, 0.004);
      was.copy(all.position);
      fear += (s.scared - fear) * k(7);
      lookUp += (s.up - lookUp) * k(5);
      wave += (s.hello - wave) * k(8);
      bank += (clamp(-vx * 0.22, -0.7, 0.7) - bank) * k(7);
      ship.position.set(fear * sin(t * 47 + odd) * 0.02, fear * sin(t * 39) * 0.014 + sin(t * 1.9 + odd * 2) * 0.05, 0);
      // Seen from the front, but half turned towards the desk when he has their attention.
      ship.rotation.set(-0.08 - lookUp * 0.1 + s.tumble, 0.42 * (odd % 2 ? 1 : -1) * (1 - lookUp * 0.3) + s.tumble * 0.6, bank + s.tumble * 0.8);
      q.setFromEuler(turn.set(-0.95 * (1 - wave) - fear * 1.2, 0, (2.72 + 0.36 * sin(t * 10 + odd)) * wave + fear * 0.5));
      arm.value.compose(SHOULDER, q, one);
      q.setFromEuler(turn.set(-0.12 - lookUp * 0.42 + (s.away ? 0.6 : 0), 0.18 * sin(t * 0.9 + odd * 2) + fear * 0.16 * sin(t * 21), 0.05 * sin(t * 1.3 + odd)));
      head.value.compose(NECK, q, one);
      const shut = (t + odd * 0.77) % 3.7;
      blink.value += ((s.away ? 0.1 : fear > 0.4 ? 1.35 : wave > 0.5 ? 0.55 : shut < 0.14 ? 0.08 : 1) - blink.value) * k(26);
      sunny.value = 0.85;
      cold.value = 0;
      push.value += ((s.rush > 0 ? 1 : 0.18 + 0.05 * sin(t * 17 + odd)) - push.value) * k(8);
      fireTime.value = t;
    },
    scrap: () => [suit, flame, tag.o.material, tag.o.material.map!].forEach((x) => x.dispose()),
  };
};
type Ship = ReturnType<typeof makeShip>;

/** His desk: a curved bar of black glass with gold on it, and light along the front. */
const makeDesk = (glow: THREE.Material, gold: THREE.Material) => {
  const top = shiny('#17102e', 0.35, 0.12), side = shiny('#231544', 0.4, 0.26);
  const arc = 2.3, R = 3.5, turn = (points: [number, number][]) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 96, 0, arc).rotateY(-arc / 2);
  const slats = Array.from({ length: 41 }, (_, i): Part => { const a = (i / 40 - 0.5) * (arc - 0.08); return { g: new THREE.CapsuleGeometry(0.022, 0.34, 3, 6), at: [sin(a) * (R + 0.012), -0.44, cos(a) * (R + 0.012)] }; });
  const desk = group(
    mesh(turn([[R + 0.12, -0.06], [R + 0.1, -0.02], [R + 0.06, 0], [R - 0.95, 0]]), top),
    mesh(turn([[R - 0.9, -1.15], [R - 0.5, -1.05], [R - 0.12, -0.86], [R, -0.72], [R, -0.17], [R + 0.1, -0.13], [R + 0.12, -0.06]]), side),
    mesh(fuse([{ g: new THREE.TorusGeometry(R + 0.105, 0.035, 8, 96, arc).rotateX(PI / 2).rotateY(PI / 2 + arc / 2 - PI) }, { g: new THREE.TorusGeometry(R + 0.01, 0.02, 8, 96, arc).rotateX(PI / 2).rotateY(PI / 2 + arc / 2 - PI), at: [0, -0.7, 0] }]), gold),
    mesh(fuse(slats), glow, 0, 0, 0, false)
  );
  desk.position.set(0, -0.62, -R + 1.62);
  return desk;
};

export const openHost = (host: HTMLElement, options: WorldOptions & { voice: Voice; first?: Being }, signal: AbortSignal): Promise<HostWorld | null> => {
  let now: HostScene | null = null, apply: (next: HostScene) => void = () => {}, share = 0, wantShare = 1;
  const tone = { value: new THREE.Color('#4de8ff') }, milky: THREE.IUniform = { value: null }, heat = { value: 0 }, dark = { value: 0 }, dim = { value: 0 };
  const C = new THREE.Vector3(0.12, 0.17, -1).normalize(), P = new THREE.Vector3(-0.42, 0.9, 0.1).cross(C).cross(C).normalize(), S = new THREE.Vector3().crossVectors(P, C);
  return openWorld(
    host,
    options,
    signal,
    {
      stars: 900,
      declare: 'uniform sampler2D milky;uniform vec3 C,P,S,tone;uniform float heat,seen,dark,dim;',
      sky: { milky, C: { value: C }, P: { value: P }, S: { value: S }, tone, heat, seen: { value: 0 }, dark, dim },
      body: `
        c=mix(vec3(.030,.022,.085),vec3(.060,.034,.150),smoothstep(-.5,.7,v.y));
        float lace=smoothstep(.2,1.,haze(.0006).r)*smoothstep(.05,.7,mist(.0004).r+.1);
        c+=mix(vec3(.20,.04,.30),vec3(.02,.12,.30),smoothstep(-.8,.8,v.x))*lace*.85;
        float b=asin(clamp(dot(v,P),-1.,1.)),l=atan(dot(v,S),dot(v,C));
        vec2 m=vec2(.5+l/3.14159265,.5-b/.86);
        float fade=smoothstep(.0,.2,m.y)*smoothstep(1.,.8,m.y)*step(abs(l),1.57)*seen;
        if(fade>0.){vec3 k=textureLod(milky,m,0.).rgb;float y=dot(k,vec3(.3,.5,.2));k=mix(vec3(y),k,.55)*mix(vec3(.74,.62,1.25),vec3(1.,.88,.94),smoothstep(.1,.7,y));c+=k*fade*.36;}
        // Where the dark one is, the sky goes out and smoulders from below.
        float dusk=dot(c,vec3(.3,.5,.2));c=mix(c,mix(vec3(dusk),c,.45)*vec3(.62,.34,.50)+vec3(.13,.018,.028)*smoothstep(.25,-.75,v.y)+vec3(.05,.006,.03)*lace,dark);
        // The air behind him takes the colour of his mood.
        float near=1.-dot(v,normalize(vec3(0.,.12,-1.)));
        c+=pow(max(tone,0.),vec3(.6))*(exp(-near*30.)*.15+exp(-near*8.)*.045)*(1.+heat);c*=1.-dim*.8;`,
    },
    async ({ gl, scene, cam, calm, sky, stopped }) => {
      const still = calm ? 0 : 1;
      gl.shadowMap.enabled = true;
      // Half his cost is his own shadow, and at every other picture nobody can tell.
      gl.shadowMap.autoUpdate = false;
      let pictures = 0, labelled = 0;
      gl.shadowMap.type = THREE.PCFSoftShadowMap;
      const key = new THREE.DirectionalLight('#fff0de', 2.15), rimL = new THREE.PointLight('#5a7dff', 34, 0, 1.8), rimR = new THREE.PointLight('#ff4fa8', 30, 0, 1.8), screen = new THREE.PointLight('#4de8ff', 3, 5, 1.7), low = new THREE.PointLight('#8a6cff', 7, 0, 1.6);
      key.position.set(-3.2, 5.4, 6);
      key.target.position.set(0, 0.6, 0);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 3.4, bottom: -3.4, near: 2, far: 15 });
      key.shadow.bias = -0.0006;
      key.shadow.normalBias = 0.022;
      key.shadow.radius = 3;
      rimL.position.set(-3.4, 2.6, -2.2);
      rimR.position.set(3.4, 2.2, -2);
      low.position.set(0, -1.6, 4);
      scene.add(key, key.target, rimL, rimR, screen, low);

      // Whoever is called for first. The other one is built later, in the quiet.
      const bodies: Partial<Record<Being, Figure>> = {}, making = new Set<Being>();
      const build = async (being: Being) => {
        if (bodies[being] || making.has(being)) return;
        making.add(being);
        const made = await (being === 'overlord' ? makeOverlord : makeFigure)(stopped);
        if (!made) return;
        // Its paint is mixed before it comes on stage, or the first picture of him would be a long wait.
        await gl.compileAsync(made.all, cam, scene).catch(() => undefined);
        if (await stopped()) return;
        made.all.visible = false;
        scene.add(made.all);
        bodies[being] = made;
      };
      let being: Being = (now as HostScene | null)?.being ?? options.first ?? 'showman';
      await build(being);
      if (!bodies[being]) return null;
      let him = bodies[being]!;
      him.all.visible = true;
      dark.value = being === 'overlord' ? 1 : 0;
      const slats = new THREE.MeshBasicMaterial({ color: '#4de8ff', toneMapped: false });
      const gold = shiny('#ffbf45', 0.96, 0.24, { emissive: '#8a4c00', emissiveIntensity: 0.22 }), desk = makeDesk(slats, gold);
      scene.add(desk);
      if (await stopped()) return null;

      const ring = makeRing(tone), beam = makeBeam(), aura = shine('#4de8ff', 6.4, 0.22);
      ring.o.position.set(0, 1.42, -1.75);
      aura.position.set(0, 1.35, -1.9);
      const eclipse = makeEclipse(tone, ring.levels), rubble = makeRubble(), veil = makeVeil();
      eclipse.position.set(0, 1.42, -1.8);
      scene.add(aura, eclipse, ring.o, beam, rubble.all, veil);
      // Where the one who has to answer hovers.
      const spot = group(new THREE.Mesh(new THREE.CircleGeometry(0.8, 48), new THREE.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffe9c0', opacity: 0.55 })), hoop(0.5, 0.014, lit('#ffe2a8', 1.8)));
      spot.children[0].rotation.x = -PI / 2;
      scene.add(spot);

      // ---- His own world, and a small one for company ----
      const home = globe(paint(512, 256, SKIN.ai as (c: CanvasRenderingContext2D) => void), '#8a78d8', 0.13, 3.1), moon = globe(paint(512, 256, SKIN.cup as (c: CanvasRenderingContext2D) => void), '#ffd9a0', 0.1, 0.55);
      home.rotation.z = 0.35;
      const ruin = globe(paint(512, 256, paintBroken), '#ff5a2a', 0.12, 3.1);
      ruin.rotation.z = 0.35;
      const dead = globe(paint(512, 256, paintDead), '#ff6a5a', 0.04, 0.55);
      scene.add(home, moon, ruin, dead);
      const sparks = bits(scene, 120, 0.2), paper = bits(scene, 170, 0.13, false), signs = makeSigns(scene), steam = makeSteam(scene);
      await signs.ready(stopped);
      if (await stopped()) return null;
      new THREE.TextureLoader().load('/space/milkyway.webp', (map) => {
        if (signal.aborted) return map.dispose();
        map.colorSpace = THREE.NoColorSpace;
        map.generateMipmaps = false;
        map.minFilter = THREE.LinearFilter;
        map.wrapS = THREE.RepeatWrapping;
        // Handed to the graphics chip on its own, or it would hold up a picture.
        gl.initTexture(map);
        sky.milky.value = map;
        sky.seen.value = 1;
      });

      // ---- What is going on ----
      const ships = new Map<string, Ship & { seat: Seat }>(), springs = makeSprings();
      let began = 0, clock = 0, popped = 0, popAt = 0, goneFor = 0, hurry = 0, loudness = 0, talking = 0, flash = 0, change = 1, coming: Being = being, next2 = 0;
      apply = (to) => {
        const was = now;
        now = to;
        const here = new Set(to.seats.map((s) => s.id));
        ships.forEach((ship, id) => {
          if (here.has(id)) return;
          scene.remove(ship.all);
          ship.scrap();
          ships.delete(id);
        });
        to.seats.forEach((seat) => {
          const ship = ships.get(seat.id);
          if (ship) return ship.wear(seat, to.seats.length > 4), void (ship.seat = seat);
          const made = Object.assign(makeShip(seat, to.seats.length > 4), { seat });
          ships.set(seat.id, made);
          scene.add(made.all);
        });
        if (to.being !== coming) {
          coming = to.being;
          void build(coming);
        }
        if (was?.gone !== to.gone || was?.onSpot !== to.onSpot) goneFor = 0;
        if (was && was.since === to.since && was.mood === to.mood) return;
        began = clock;
        popped = 0;
        popAt = clock + 0.25;
        flash = 1;
        const at = new THREE.Vector3(0, 1.5, 1);
        if (to.mood === 'impressed' || to.mood === 'delighted') {
          paper.fire(new THREE.Vector3(0, 1.6, 1.4), ['#ff6ab8', '#ffd23f', '#5ce1ff', '#7dff9b', '#ffffff'], 4.4, { up: 3, fall: 1.9, life: 2.3 });
          sparks.fire(at, ['#ffffff', '#7dffb0', '#ffe27a'], 5, { up: 2, fall: 2.6 });
        } else if (to.mood === 'greedy') sparks.fire(new THREE.Vector3(0, 0.2, 1.4), ['#fff3bf', '#ffc93c', '#ff9d2a'], 4, { up: 2.6, fall: 3.4 });
        else if (to.mood === 'furious' || to.mood === 'hunting' || to.mood === 'farewell') sparks.fire(new THREE.Vector3(0, -0.4, 1.7), ['#ff3a2a', '#ff9d3a', '#ffffff'], 5.4, { up: 1.4, fall: 3.2 });
      };

      const wantAt = new THREE.Vector3(), target = new THREE.Vector3(), eyeAt = new THREE.Vector3(), focus = new THREE.Vector3(), from = new THREE.Vector3(), v = new THREE.Vector3(), white = new THREE.Color('#ffffff');
      const toward = (x: number, y: number, view: { width: number; height: number }) => v.set((x / view.width) * 2 - 1, 1 - (y / view.height) * 2, 0.5).unproject(cam).sub(cam.position).normalize();
      return {
        beat: (t, dt, view) => {
          if (!now) return;
          gl.shadowMap.needsUpdate = pictures++ % 2 === 0;
          clock += dt;
          goneFor += dt;
          const k = (rate: number) => 1 - exp(-dt * rate), voice = options.voice(), { mood } = now, wide = (view.width * (share || wantShare)) / max(80, view.floor - view.top);
          share = share ? share + (wantShare - share) * k(9) : wantShare;
          loudness += (voice.loud - loudness) * k(voice.loud > loudness ? 38 : 20);
          talking += (voice.talk - talking) * k(7);
          hurry += (now.hurry - hurry) * k(3);

          // ---- The players' ships ----
          // How far to the side there is still picture, where the ships are.
          const reach = abs(v.set(0, -1, 2.1).applyMatrix4(cam.matrixWorldInverse).z) * Math.tan((cam.fov * PI) / 360) * cam.aspect * share;
          const others = now.seats.filter((s) => s.id !== now!.onSpot), room = clamp((wide - 1.1) / 1.5), spread = min(0.74 + room * 0.5, (reach - 0.8) / max(1, Math.ceil(others.length / 2))), tight = clamp((0.7 - spread) * 5);
          const about = now.about ?? now.onSpot;
          now.seats.forEach((seat) => {
            const ship = ships.get(seat.id)!, mine = seat.id === now!.onSpot, i = others.indexOf(seat), rank = floor(i / 2) + 1, side = i % 2 ? 1 : -1;
            let size = mine ? 0.68 : 0.46, tumble = 0, rush = 0;
            if (mine) wantAt.set(0, -0.98, 2.3);
            else wantAt.set(side * (0.38 + rank * spread), -0.96 + rank * 0.06 + (rank % 2 ? -0.05 : 0.4) * tight, 2.15 - rank * 0.2);
            if (seat.out && !mine) (size *= 0.8), (wantAt.y += 0.04);
            if (mine && now!.gone) {
              const g = goneFor;
              rush = 1;
              if (now!.gone === 'ran') wantAt.set(3.6 * min(1, g * 1.6) ** 2, -0.86 + g * 0.35, 2.42 + min(1, g) * 0.6);
              else {
                // Sent flying, over his shoulder and out among the stars.
                const f = clamp((g - 0.55) / 1.5);
                wantAt.set(f * 3.1, -0.86 + sin(f * PI * 0.62) * 4.6, 2.42 - f * 9);
                tumble = f * TAU * 2.2;
                size *= 1 - f * 0.55;
              }
            }
            if (ship.all.userData.seen) ship.all.position.lerp(wantAt, k(mine && now!.gone ? 14 : 4.2));
            else ship.all.position.copy(wantAt);
            const s = (ship.all.userData.seen = (ship.all.userData.seen ?? size) + (size - (ship.all.userData.seen ?? size)) * k(5));
            ship.ship.scale.setScalar(s);
            // The name keeps its size on the screen, small ships or not.
            const tag = (mine ? 1.24 : 0.98) * (1 + 0.16 * (1 - room)) * (mine ? 1 : min(1, 0.72 + 1.1 / max(2, now!.seats.length)) * (1 - 0.13 * tight));
            ship.tag.scale.set(tag, tag * 0.5667, 1);
            ship.tag.position.set(0, -0.36 * s - 0.275 * tag, 0.45);
            (ship.tag.material as THREE.SpriteMaterial).opacity = mine && now!.gone ? max(0, 1 - goneFor * 1.4) : 1;
            const hot = seat.id === about;
            ship.beat(t, dt, {
              scared: hot && still ? (mood === 'hunting' || mood === 'furious' ? 1 : mood === 'calling' || mood === 'gloating' ? 0.35 : hurry * 0.6) : 0,
              up: hot ? 1 : 0.35,
              hello: still && ((hot && (mood === 'impressed' || mood === 'delighted' || mood === 'grudging')) || mood === 'hello' || (t + ship.odd * 3) % 19 < 1.6) ? 1 : 0,
              tumble, away: seat.away, rush,
            });
          });

          // ---- One goes and the other comes ----
          // The lights go out, and when they are back somebody else is sitting there.
          if (change >= 1 && coming !== being && bodies[coming]) change = 0;
          if (change < 1) {
            const before = change;
            change = min(1, change + dt / (calm ? 0.6 : 2));
            if (before < 0.5 && change >= 0.5) {
              him.all.visible = false;
              being = coming;
              him = bodies[being]!;
              him.all.visible = true;
              began = clock;
              popped = 0;
              popAt = clock + 0.4;
              flash = 1;
              if (still) sparks.fire(new THREE.Vector3(0, 0.9, 1.2), being === 'overlord' ? ['#ff5a1e', '#ffb35c', '#7a4dff', '#ffffff'] : ['#5ce1ff', '#ffd23f', '#ffffff'], 6.5, { up: 1.2, fall: 0.6 });
            }
          } else if (!bodies[being === 'overlord' ? 'showman' : 'overlord'] && (next2 += dt) > 4) void build(being === 'overlord' ? 'showman' : 'overlord');
          const out = change < 1 ? sin(change * PI) ** 0.7 : 0, evil = being === 'overlord' ? 1 : 0;
          dark.value += (evil - dark.value) * k(change < 1 ? 5 : 3);
          dim.value = out;
          gl.toneMappingExposure = 1 - out * 0.55;
          veil.visible = change < 1;
          if (veil.visible) {
            const smoke = veil.material as THREE.ShaderMaterial;
            smoke.uniforms.k.value = change;
            smoke.uniforms.t.value = t;
            if (coming === 'overlord') smoke.uniforms.ember.value.setRGB(1, 0.46, 0.12);
            else smoke.uniforms.ember.value.setRGB(0.25, 0.83, 1);
          }

          // ---- Him ----
          const pace = evil ? 0.8 : 1, want = perform(mood, { t: calm ? 3 : (clock - began) * pace, T: calm ? 1.2 : t * pace, talk: talking, loud: loudness, hurry });
          const who = about ? ships.get(about) : null;
          if (who) target.lerp(v.copy(who.all.position).setY(who.all.position.y + 0.1), k(9));
          const yaw = who ? atan2(target.x, target.z + 0.6) : 0;
          want.yaw += want.look * yaw * 0.55;
          want.gx += want.look * clamp(yaw * 0.9, -0.8, 0.8);
          want.pitch += want.look * 0.12;
          want.gy -= want.look * 0.5;
          // His mouth is the voice: how loud it is opens it, and what it sounds like rounds it.
          want.mo = want.mo * (1 - talking * 0.55) + loudness * 0.95;
          want.mw *= 1 - voice.round * 0.36 * talking + loudness * 0.06;
          if (evil) {
            [want.red, want.green, want.blue] = darkInk([want.red, want.green, want.blue]);
            // Nothing holds him up, and he looks down on everybody.
            want.by += 0.05 + sin(t * 0.9) * 0.045;
            want.pitch += 0.05;
            if (want.sign === 'heart') want.sign = 'star';
          }
          // He sinks out of the light, and the next one rises into it.
          want.by -= out * 0.55;
          want.shake += out * (change < 0.6 ? 0.8 : 0.2);
          const r = springs.follow(want, dt);
          him.pose(r, who ? target : null, loudness, t);
          him.skull.updateWorldMatrix(true, false);
          tone.value.setRGB(r.red, r.green, r.blue);
          slats.color.copy(him.glow.color).multiplyScalar(1 - out);
          steam(dt, r.steam * still, him.skull);
          flash = max(0, flash - dt * 2.2);
          heat.value = flash * 0.8 + loudness * 0.5;

          // ---- Light ----
          eyeAt.set(0, 0.05, 1.5).applyMatrix4(him.skull.matrixWorld);
          screen.position.copy(eyeAt);
          screen.color.copy(tone.value);
          screen.intensity = 2.2 + loudness * 2.4 + flash * 3;
          low.color.copy(tone.value).lerp(white, 0.2);
          aura.material.color.copy(tone.value);
          aura.material.opacity = 0.2 + loudness * 0.14 + flash * 0.16;
          for (let i = 0; i < ring.levels.length; i += 1) {
            const x = i / ring.levels.length, hum = 0.1 + 0.06 * sin(t * 1.4 + i * 0.7) * still, speech = loudness * (0.55 + 0.45 * sin(t * (9 + (i % 5) * 2.3) + i * 1.9)) * (1.15 - x * 0.75);
            ring.levels[i] += (max(hum, speech) - ring.levels[i]) * k(20);
          }
          const shine1 = (0.72 + 0.3 * r.glow + flash * 0.5) * (1 - out);
          ring.power.value = shine1 * (1 - dark.value);
          ring.o.visible = dark.value < 0.98;
          const sun = eclipse.material as THREE.ShaderMaterial;
          sun.uniforms.power.value = shine1 * 1.15 * dark.value;
          sun.uniforms.t.value = t * still;
          eclipse.visible = rubble.all.visible = dark.value > 0.02;
          if (rubble.all.visible) rubble.beat(t * still), rubble.all.scale.setScalar(max(0.001, dark.value));
          // The lamps over the desk are for the showman. The other one is lit by his own fire.
          key.intensity = (2.15 - 1.0 * dark.value) * (1 - out);
          key.color.setRGB(1, 0.94 - 0.14 * dark.value, 0.87 - 0.05 * dark.value);
          rimL.color.setRGB(0.35 + 0.18 * dark.value, 0.49 - 0.22 * dark.value, 1);
          rimR.color.setRGB(1, 0.31 + 0.02 * dark.value, 0.66 - 0.56 * dark.value);
          rimL.intensity = (34 + 24 * dark.value) * (1 - out);
          rimR.intensity = (30 + 40 * dark.value) * (1 - out);
          const lamp = beam.material as THREE.ShaderMaterial, lit1 = who && now.onSpot && !now.gone ? 1 : 0;
          lamp.uniforms.power.value += (lit1 - lamp.uniforms.power.value) * k(5);
          beam.position.set(0, -1.27, 2.3);
          spot.position.set(0, -1.27, 2.3);
          spot.visible = !!now.onSpot;
          (spot.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.opacity = 0.55 * lamp.uniforms.power.value;

          // ---- Signs, sparks and paper ----
          const show = SHOWS[mood];
          if (show && still && clock > popAt && popped < show[2]) {
            popAt = clock + show[1] * (0.8 + random() * 0.4);
            popped += 1;
            const way = popped % 2 ? 1 : -1;
            signs.pop((evil && GRIM[show[0]]) || show[0], v.set(way * 0.95, 0.5 + random() * 0.3, 0.5).applyMatrix4(him.skull.matrixWorld), way, show[0] === 'ha' ? 0.62 : 0.46);
          }
          signs.beat(dt);
          sparks.beat(dt);
          paper.beat(dt);

          // ---- Where to look from ----
          const shake = r.shake * 0.028 * still;
          // A label under the hearts of whoever is on the spot needs a little more room below, unless the words stand beside him.
          labelled += ((wantShare === 1 && now.seats.some((s) => s.id === now!.onSpot && s.mark) ? 1 : 0) - labelled) * k(4);
          focus.set(sin(t * 47) * shake, 0.4 + 0.1 * dark.value - 0.17 * labelled + sin(t * 53) * shake, 0.5);
          from.set(sin(t * 0.21) * 0.05 * still, 0.1, 1);
          view.frame(focus, from, 5.4 + 0.2 * dark.value + 0.34 * labelled, 4.3 / share, (share - 1) / 2);
          const clear = max(80, view.floor - view.top);
          // Always behind him, however far away we have to stand to fit everybody in.
          const behind = cam.position.distanceTo(focus) + 11.5;
          home.rotation.y = t * 0.03 * still;
          home.position.copy(toward(view.width * share * (0.5 - min(0.36, 0.3 + room * 0.1)), view.top + clear * 0.2, view)).multiplyScalar(behind + 6 - room * 6).add(cam.position);
          ruin.position.copy(home.position);
          ruin.rotation.y = home.rotation.y;
          ruin.visible = dark.value > 0.5;
          home.visible = !ruin.visible;
          moon.rotation.y = -t * 0.05 * still;
          moon.position.copy(toward(view.width * share * (0.5 + min(0.38, 0.34 + room * 0.1)), view.top + clear * 0.24, view)).multiplyScalar(behind - 1).add(cam.position);
          dead.position.copy(moon.position);
          dead.rotation.y = moon.rotation.y;
          dead.visible = ruin.visible;
          moon.visible = home.visible;
        },
      };
    }
  ).then((world) => {
    if (!world) return null;
    // The other maps of the comic signs are not in the scene, so nobody else would free them.
    return { ...world, show: (to: HostScene) => apply(to), setShare: (to: number) => void ((wantShare = to), (share ||= to)) };
  });
};

