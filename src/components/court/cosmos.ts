import * as THREE from 'three';
import { BEINGS, Being, BeingName, fetchBeings } from './beings';

/**
 * Where the great games are played: a stone platform in orbit over the Earth, under the Milky Way,
 * with the great beings rising beyond the horizon. The line between day and night on the Earth
 * moves with the score, so the game looks as if it decides something.
 */

/** Where each being stands, counted in heads from the middle, and how much bigger it is than the rest. */
const PLACES: Record<BeingName, { x: number; up: number; size: number; back: number }> = {
  elder: { x: 0, up: 1.22, size: 1.12, back: 26 },
  sun: { x: -1.86, up: 0.95, size: 0.98, back: 18 },
  moon: { x: 1.86, up: 0.95, size: 0.98, back: 18 },
  night: { x: -3.45, up: 1.02, size: 0.94, back: 10 },
  horn: { x: 3.45, up: 1.02, size: 0.94, back: 10 },
};
const EARTH_AT = 74;
/** The middle of the Africa that faces the players, in degrees. */
const FACING = { lon: 14, lat: -8 };

const GLSL_OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

export class Cosmos {
  readonly root = new THREE.Group();
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private earth = new THREE.Group();
  private globe: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private air: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private beings: Being[] = [];
  private owned: { dispose: () => void }[] = [];
  private frame: { camera: THREE.PerspectiveCamera; w: number; h: number; horizon: number; top: number; left: number; right: number } | null = null;
  private day = 0;
  private dayGoal = 0;
  private stirred = 0;
  private stirUntil = 0;
  private gone = false;

  constructor(private calm: boolean, wake: () => void) {
    const load = new THREE.TextureLoader();
    const picture = (name: string, colour: boolean) => {
      const map = this.own(load.load(`/space/${name}`, wake));
      if (colour) map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.RepeatWrapping;
      map.anisotropy = 4;
      return map;
    };

    this.sky = new THREE.Mesh(
      this.own(new THREE.SphereGeometry(300, 48, 32)),
      this.own(
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          uniforms: { map: { value: picture('milkyway.webp', true) }, turn: { value: new THREE.Matrix3() }, ahead: { value: new THREE.Vector3(0, 0, -1) } },
          vertexShader: `varying vec3 D;void main(){D=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          // The picture is a band of the sky, 90 degrees tall; beyond it the night goes dark blue. The eye here is
          // narrow, so the sky is drawn as if seen through a wider one: the whole river of stars, not a patch of it.
          fragmentShader: `varying vec3 D;uniform sampler2D map;uniform mat3 turn;uniform vec3 ahead;void main(){vec3 e=normalize(D);float a=acos(clamp(dot(e,ahead),-1.,1.));vec3 off=normalize(e-ahead*dot(e,ahead)+1e-5);float b=min(a*2.5,3.);e=ahead*cos(b)+off*sin(b);vec3 d=turn*e;float lon=atan(d.x,d.z)/6.28318+.5,lat=asin(clamp(d.y,-1.,1.))/1.5708+.5;
            vec3 c=textureLod(map,vec2(lon,clamp(lat,.004,.996)),0.).rgb;float inside=smoothstep(0.,.16,lat)*smoothstep(1.,.84,lat);
            gl_FragColor=vec4(mix(vec3(.0024,.0032,.010),mix(c,dot(c,vec3(.33))*vec3(.66,.76,1.2),.3)*pow(max(max(c.r,c.g),c.b),.6)*.5,inside),1.);
            #include <colorspace_fragment>
          }`,
        })
      )
    );
    this.sky.renderOrder = -10;

    const n = 900;
    const at = new Float32Array(n * 3);
    const kind = new Float32Array(n * 2);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i += 1) {
      v.randomDirection().multiplyScalar(280).toArray(at, i * 3);
      kind[i * 2] = Math.random() ** 5 * 2.6 + 0.9;
      kind[i * 2 + 1] = Math.random();
    }
    const dots = this.own(new THREE.BufferGeometry());
    dots.setAttribute('position', new THREE.BufferAttribute(at, 3));
    dots.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
    this.stars = new THREE.Points(
      dots,
      this.own(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { time: { value: 0 }, dot: { value: 1 } },
          vertexShader: `attribute vec2 kind;uniform float time,dot;varying vec4 C;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=kind.x*dot*1.7;C=vec4(mix(vec3(.65,.78,1.),vec3(1.,.86,.66),step(.6,kind.y)),(.4+.35*sin(time*(.6+kind.y)+kind.y*60.)));}`,
          fragmentShader: `varying vec4 C;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(C.rgb,C.a*smoothstep(1.,.1,d));}`,
        })
      )
    );
    this.stars.renderOrder = -9;

    const ball = this.own(new THREE.SphereGeometry(1, 96, 64));
    const shared = { sun: { value: new THREE.Vector3(0, 0, 1) } };
    const passes = `varying vec3 N,V;varying vec2 U;void main(){U=uv;N=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);V=cameraPosition-w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
    this.globe = new THREE.Mesh(
      ball,
      this.own(
        new THREE.ShaderMaterial({
          uniforms: { ...shared, map: { value: picture('earth.webp', true) }, two: { value: picture('earth-sky.webp', false) }, drift: { value: 0 } },
          vertexShader: passes,
          // Clouds are the top half of the second picture and the lights of the cities the bottom half.
          fragmentShader: `varying vec3 N,V;varying vec2 U;uniform vec3 sun;uniform sampler2D map,two;uniform float drift;
            float cloudAt(vec2 u){return texture2D(two,vec2(u.x+drift,.5+clamp(u.y,.004,.996)*.5)).r;}
            void main(){vec3 n=normalize(N),v=normalize(V);float s=dot(n,sun),day=smoothstep(-.1,.2,s),e=1.-max(dot(n,v),0.);
              vec3 land=texture2D(map,U).rgb;float cloud=cloudAt(U),shade=cloudAt(U+vec2(.004,.003)),lamp=texture2D(two,vec2(U.x,clamp(U.y,.004,.996)*.5)).r;
              float sea=smoothstep(.02,.12,land.b-land.r);
              vec3 lit=mix(land*1.05*(1.-shade*.45),vec3(.82,.87,.95),cloud*.92)*(max(s,0.)*.62+.01);
              lit+=vec3(1.,.86,.62)*pow(max(dot(reflect(-sun,n),v),0.),26.)*sea*(1.-cloud)*.3;
              lit*=mix(vec3(1.),vec3(1.25,.72,.42),smoothstep(.34,.0,s));
              vec3 dark=land*vec3(.012,.02,.05)+vec3(.006,.009,.02)*cloud+vec3(1.,.62,.27)*(lamp*lamp*1.9+lamp*.5)*(1.-cloud*.75);
              vec3 c=mix(dark,lit,day);
              c+=vec3(.12,.34,.95)*pow(e,3.6)*(.10+day*.5);
              gl_FragColor=vec4(c,1.);${GLSL_OUT}}`,
        })
      )
    );
    this.air = new THREE.Mesh(
      ball,
      this.own(
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { ...shared },
          vertexShader: passes,
          fragmentShader: `varying vec3 N,V;varying vec2 U;uniform vec3 sun;void main(){vec3 n=normalize(N),v=normalize(V);float g=clamp(-dot(n,v)/.29,0.,1.),day=smoothstep(-.35,.35,dot(n,sun));
            vec3 c=mix(vec3(.12,.3,.95),vec3(.45,.72,1.),g)*pow(g,3.8)*(.10+day*.3);c+=vec3(1.,.55,.25)*pow(g,5.)*smoothstep(.3,.0,abs(dot(n,sun)))*.3;gl_FragColor=vec4(c,1.);${GLSL_OUT}}`,
        })
      )
    );
    this.air.scale.setScalar(1.045);
    this.air.renderOrder = -7;
    this.globe.renderOrder = -8;
    this.earth.add(this.globe, this.air);
    this.root.add(this.sky, this.stars, this.earth);

    fetchBeings()
      .then((sculpt) => {
        if (this.gone) return;
        this.beings = BEINGS.map((name) => new Being(name, sculpt));
        this.beings.forEach((b) => this.root.add(b.root));
        this.arrange();
        wake();
      })
      // The game is whole without them.
      .catch((error) => console.warn('The great beings could not come:', error));
  }

  private own<T extends { dispose: () => void }>(thing: T): T {
    this.owned.push(thing);
    return thing;
  }

  /**
   * Puts the Earth and the beings where they look right from where the player sits, whatever the
   * shape of the screen. `horizon` is how far down the Earth begins, in pixels.
   */
  place(camera: THREE.PerspectiveCamera, frame: { w: number; h: number; horizon: number; top: number; left: number; right: number }): void {
    this.frame = { camera: camera.clone(), ...frame };
    this.arrange();
  }

  private arrange(): void {
    if (!this.frame) return;
    const { camera, w, h, horizon, top, left, right } = this.frame;
    camera.updateMatrixWorld();
    const [side, up, back] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    camera.matrixWorld.extractBasis(side, up, back);
    const middle = (left + right) / 2;
    /** World units in a pixel, so far away. */
    const unit = (far: number) => (2 * Math.tan((camera.fov * Math.PI) / 360) * far) / h / camera.zoom;
    const at = (x: number, y: number, far: number) => {
      const p = new THREE.Vector3((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
      return p.multiplyScalar(far / -p.dot(back)).add(camera.position);
    };

    const r = Math.max((right - left) * 0.8, h * 0.62);
    this.earth.position.copy(at(middle, horizon + r, EARTH_AT));
    this.earth.scale.setScalar(r * unit(EARTH_AT));
    this.earth.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, back));
    this.globe.rotation.set((FACING.lat * Math.PI) / 180, -Math.PI / 2 - (FACING.lon * Math.PI) / 180, 0, 'XYZ');

    const room = Math.max(60, horizon - top);
    const wide = right - left;
    const head = Math.min(room / 3.25, wide / 5.6);
    // On a wide screen they spread out, so their crowns do not touch.
    const spread = THREE.MathUtils.clamp(wide / (head * 8.6), 1, 1.75);
    for (const being of this.beings) {
      const { x, up: rise, size, back: behind } = PLACES[being.name];
      const px = x * head * spread;
      const drop = r - Math.sqrt(Math.max(0, r * r - px * px));
      const far = EARTH_AT + behind;
      const s = head * size * unit(far);
      being.root.scale.setScalar(s);
      being.root.position.copy(at(middle + px, horizon + drop - rise * head, far));
      being.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, back));
      being.root.rotateY(-x * 0.09);
    }
    // The bright heart of the galaxy hangs behind them and runs off to both sides.
    const forward = back.clone().negate().applyAxisAngle(side, 0.2);
    const lie = new THREE.Vector3().crossVectors(up, forward).normalize().applyAxisAngle(forward, 0.42);
    const pole = new THREE.Vector3().crossVectors(forward, lie).normalize();
    (this.sky.material.uniforms.turn.value as THREE.Matrix3).set(-lie.x, -lie.y, -lie.z, pole.x, pole.y, pole.z, forward.x, forward.y, forward.z);
    (this.sky.material.uniforms.ahead.value as THREE.Vector3).copy(back).negate();
    this.light();
  }

  private light(): void {
    if (!this.frame) return;
    const [side, up, back] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.frame.camera.matrixWorld.extractBasis(side, up, back);
    const a = THREE.MathUtils.degToRad(112 - this.day * 46);
    this.sunWay.copy(back).multiplyScalar(Math.cos(a)).addScaledVector(side.multiplyScalar(0.72).addScaledVector(up, 0.69).normalize(), Math.sin(a));
    (this.globe.material.uniforms.sun.value as THREE.Vector3).copy(this.sunWay);
  }
  private sunWay = new THREE.Vector3();

  /** Which way the world is going: 1 is full day, -1 the longest night. */
  lean(day: number, now = false): void {
    this.dayGoal = THREE.MathUtils.clamp(day, -1, 1);
    if (now) this.day = this.dayGoal;
    this.light();
  }

  /** Something happened: their eyes burn brighter for a while. */
  stir(ms: number): void {
    this.stirUntil = Math.max(this.stirUntil, performance.now() + ms);
  }

  /** `turn` is how far the player has walked round the board. The beings follow part of the way. */
  tick(now: number, dt: number, camera: THREE.Camera, at: THREE.Vector3, turn: number, dot: number): void {
    this.root.rotation.y = turn * 0.72;
    this.sky.position.copy(this.root.worldToLocal(camera.position.clone()));
    this.stars.position.copy(this.sky.position);
    this.stars.material.uniforms.time.value = this.calm ? 0 : now / 1000;
    this.stars.material.uniforms.dot.value = dot;
    this.globe.material.uniforms.drift.value = this.calm ? 0 : now * 6e-7;
    const k = this.calm ? 1 : 1 - Math.exp(-dt * 0.9);
    if (Math.abs(this.dayGoal - this.day) > 0.001) {
      this.day += (this.dayGoal - this.day) * k;
      this.light();
    }
    this.stirred += ((now < this.stirUntil ? 1 : 0) - this.stirred) * (this.calm ? 1 : 1 - Math.exp(-dt * 3.5));
    this.root.updateMatrixWorld();
    for (const being of this.beings) being.tick(now, dt, at, this.stirred, this.calm);
  }

  get settled(): boolean {
    return Math.abs(this.dayGoal - this.day) < 0.002 && performance.now() > this.stirUntil + 1500;
  }

  dispose(): void {
    this.gone = true;
    this.beings.forEach((b) => b.dispose());
    this.owned.forEach((o) => o.dispose());
  }
}
