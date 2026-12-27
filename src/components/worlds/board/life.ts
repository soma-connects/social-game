// Everything in the worlds that moves or lets light through: lights running along the road, portals, shields, embers, snow, fireflies.
import * as THREE from 'three';
import type { WorldFile } from './world';

const { PI, sin, cos, random, sqrt } = Math;
const color = (c: string | number[] | undefined, or = '#fff') => (Array.isArray(c) ? new THREE.Color(...(c as [number, number, number])) : new THREE.Color(c ?? or));

/** What the little lights do. The numbers are what the paint below looks for. */
const DOES = { halo: 0, bulb: 1, ember: 2, firefly: 3, snow: 4, spore: 5, glint: 6 };

export const addLife = (scene: THREE.Scene, about: WorldFile, calm: boolean) => {
  const t = { value: 0 }, tall = { value: 800 }, list: number[][] = [];
  const dot = (p: number[], c: THREE.Color, size: number, does: number, phase = random() * 100, reach = 1) => list.push([...p, c.r, c.g, c.b, size, does, phase, reach]);
  const near = (p: number[], r: number, h = r) => { const a = random() * PI * 2, q = sqrt(random()) * r; return [p[0] + cos(a) * q, p[1] + (random() - 0.5) * h * 2, p[2] + sin(a) * q]; };

  // ---- Little lights, all in one go ----
  const warm = color('#ffd9a0');
  about.bulbs.forEach(([x, y, z, s]) => dot([x, y, z], warm, 0.36, DOES.bulb, s));
  const of = (kind: string) => about.extras.filter((e) => e.kind === kind);
  of('halo').forEach((e) => dot(e.at, color(e.c), 0.5 + e.r! * 3.6, DOES.halo));
  of('hover').forEach((e) => dot(e.at, color(e.c), e.r! * 5, DOES.halo));
  of('glint').forEach((e) => { for (let i = 0; i < 5; i += 1) dot(near(e.at, e.r! * 0.45), color(e.c), 0.9, DOES.glint); });
  of('embers').forEach((e) => { for (let i = 0; i < 26; i += 1) dot(near(e.at, e.r! * 0.6, 0.2), color(i % 3 ? e.c : '#ffd27a'), 0.24 + random() * 0.16, DOES.ember, undefined, e.r!); });
  of('spores').forEach((e) => { for (let i = 0; i < 7; i += 1) dot(near(e.at, e.r! * 0.9, 0.7), color(['#8fffd9', '#ff9be8', '#fff0a8'][i % 3]), 0.26, DOES.spore, undefined, e.r!); });
  of('fireflies').forEach((e) => { for (let i = 0; i < 54; i += 1) dot(near(e.at, e.r!, 1.2), color(['#c8ff8a', '#8fffe0', '#ffe58a'][i % 3]), 0.34, DOES.firefly); });
  of('snow').forEach((e) => { for (let i = 0; i < 130; i += 1) dot([e.at[0] + (random() - 0.5) * 9, e.at[1] + 2.2, e.at[2] + (random() - 0.5) * 20], color('#eaf6ff'), 0.13 + random() * 0.08, DOES.snow, undefined, 5.4); });
  const n = list.length, g = new THREE.BufferGeometry(), row = (from: number, wide: number) => new THREE.BufferAttribute(Float32Array.from(list.flatMap((l) => l.slice(from, from + wide))), wide);
  g.setAttribute('position', row(0, 3)).setAttribute('ink', row(3, 3)).setAttribute('data', row(6, 4));
  const lights = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { t, tall }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 ink;attribute vec4 data;uniform float t,tall;varying vec3 c;varying float k;
      void main(){vec3 p=position;float a=1.,z=data.x,q=data.z,w=data.w;k=data.y;
        if(k<.5)a=.86+.14*sin(t*2.1+q*6.);
        // The lights run along the road, the way the players go.
        else if(k<1.5){float r=fract(q*.0705-t*.34);a=.30+1.1*smoothstep(.62,.97,r)*smoothstep(1.,.985,r);z*=.8+.5*a;}
        else if(k<2.5){float l=fract(q*7.13+t*(.14+.12*fract(q*3.7)));p+=vec3(sin(q*40.+l*5.)*.5*l,l*2.9,cos(q*31.+l*4.)*.5*l)*w;a=smoothstep(0.,.1,l)*(1.-l)*(.7+.3*sin(t*19.+q*9.));z*=1.-l*.5;}
        else if(k<3.5){p+=vec3(sin(t*.31+q*9.),.45*sin(t*.43+q*5.),cos(t*.27+q*7.))*1.5;a=pow(max(1e-4,.5+.5*sin(t*1.5+q*13.)),3.)*1.2;}
        else if(k<4.5){float l=fract(q*3.3+t*.05*(.7+.6*fract(q*5.1)));p.y-=l*w;p.xz+=vec2(sin(t*.6+q*20.),cos(t*.5+q*17.))*.35;a=.75*smoothstep(0.,.12,l)*smoothstep(1.,.85,l);}
        else if(k<5.5){float l=fract(q*5.7+t*.07);p+=vec3(sin(t*.4+q*8.)*.4,l*1.1-.3,cos(t*.33+q*6.)*.4)*w;a=smoothstep(0.,.2,l)*smoothstep(1.,.6,l);}
        else{float l=fract(q*2.9+t*.31);a=smoothstep(0.,.12,l)*smoothstep(.38,.14,l)*1.5;z*=.7+a*.5;}
        vec4 m=viewMatrix*vec4(p,1.);float d=max(-m.z,.1);
        // A little towards the eye, or the lamp itself would hide its own glow.
        m.xyz*=1.-min(.3,(z*.22+.05)/d);gl_Position=projectionMatrix*m;gl_PointSize=clamp(z*tall/d,1.5,110.);c=ink*a*smoothstep(.6,3.,d);}`,
    fragmentShader: `varying vec3 c;varying float k;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;
      float g=k>5.5?(max(0.,1.-abs(q.x)*14.)*pow(1.-abs(q.y),2.)+max(0.,1.-abs(q.y)*14.)*pow(1.-abs(q.x),2.)+exp(-r*30.)):k>.5&&k<1.5?exp(-r*26.)*1.35+exp(-r*5.)*.32:k>3.5&&k<4.5?exp(-r*4.):exp(-r*22.)*.9+exp(-r*4.2)*.42;
      gl_FragColor=vec4(c*g*(1.-r),1.);}`,
  }));
  lights.frustumCulled = false;
  lights.renderOrder = 6;
  scene.add(lights);

  // ---- Smoke ----
  const puffs: number[][] = [];
  of('smoke').forEach((e) => { for (let i = 0; i < 14; i += 1) { const a = (i / 14) * PI * 2; puffs.push([e.at[0] + cos(a) * e.r! * 0.62, e.at[1], e.at[2] + sin(a) * e.r! * 0.62, random() * 9, 0, cos(a), sin(a)]); } });
  of('plume').forEach((e) => { for (let i = 0; i < 12; i += 1) puffs.push([e.at[0], e.at[1], e.at[2], i / 12, 1, random() - 0.5, random() - 0.5]); });
  const sg = new THREE.BufferGeometry(), part = (from: number, wide: number) => new THREE.BufferAttribute(Float32Array.from(puffs.flatMap((l) => l.slice(from, from + wide))), wide);
  sg.setAttribute('position', part(0, 3)).setAttribute('data', part(3, 4));
  const smoke = new THREE.Points(sg, new THREE.ShaderMaterial({
    uniforms: { t, tall }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 data;uniform float t,tall;varying float a,k;void main(){vec3 p=position;float l=fract(data.x+t*(data.y>.5?.055:.11)),z;k=data.y;
      if(k>.5){p+=vec3(data.z*l*1.4+l*l*1.5,l*4.2,data.w*l*1.4);z=.8+l*2.5;a=smoothstep(0.,.15,l)*(1.-l)*.62;}else{p+=vec3(data.z*l*1.1,.12+l*.35,data.w*l*1.1);z=.45+l*1.05;a=smoothstep(0.,.2,l)*(1.-l)*.7;}
      vec4 m=viewMatrix*vec4(p,1.);float d=max(-m.z,.1);gl_Position=projectionMatrix*m;gl_PointSize=min(z*tall/d,190.);a*=smoothstep(1.,4.,d);}`,
    fragmentShader: `varying float a,k;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;float lit=.5-.5*q.y-.3*q.x;vec3 c=k>.5?mix(vec3(.17,.09,.16),vec3(.62,.36,.34),lit)+vec3(.8,.22,.04)*smoothstep(.3,1.,q.y)*.35:mix(vec3(.45,.40,.72),vec3(1.,.95,.9),lit);gl_FragColor=vec4(c,a*pow(1.-r,1.5));}`,
  }));
  smoke.frustumCulled = false;
  smoke.renderOrder = 5;
  scene.add(smoke);

  // ---- Portals ----
  const disc = new THREE.CircleGeometry(1, 48);
  of('portal').forEach((e, i) => {
    const o = new THREE.Mesh(disc, new THREE.ShaderMaterial({
      uniforms: { t, a: { value: color(e.gold ? '#ffb52e' : i % 2 ? '#37c8ff' : '#a05bff') }, b: { value: color(e.gold ? '#fff3c4' : '#ff8ae8') }, k: { value: i * 2.1 } }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 q;uniform float t,k;uniform vec3 a,b;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
        void main(){float r=length(q),w=atan(q.y,q.x),s=t*.9+k,arm=w*3.+log(r+.05)*4.6+s*1.7;
          float f=pow(max(1e-4,.5+.5*sin(arm)),2.2)*.75+pow(max(1e-4,.5+.5*sin(arm*1.5-w*1.5-s*.6+1.)),4.)*.55,rim=smoothstep(.60,1.,r),eye=exp(-r*r*16.);
          vec3 c=mix(vec3(.05,.02,.16),a*.55,smoothstep(1.,.15,r))+a*f*(.35+.9*r)+b*pow(f,2.)*.75+b*eye*1.5+mix(a,vec3(1.),.35)*pow(rim,3.)*1.3;
          vec2 g=vec2(w*3.2+s*.5,log(r+.02)*3.4+s*.9),id=floor(g);float star=step(.90,h(id))*smoothstep(.22,.0,length(fract(g)-.5));
          gl_FragColor=vec4(c+star*1.1,.94*smoothstep(1.,.97,r));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    o.position.set(...e.at);
    o.rotation.y = e.turn ?? 0;
    o.scale.setScalar(e.r!);
    o.renderOrder = 4;
    scene.add(o);
  });

  // ---- Shields and glass ----
  const ball = new THREE.SphereGeometry(1, 36, 24);
  for (const kind of ['bubble', 'glass'] as const) {
    of(kind).forEach((e, i) => {
      const o = new THREE.Mesh(kind === 'glass' ? new THREE.SphereGeometry(1, 36, 14, 0, PI * 2, 0, PI / 2) : ball, new THREE.ShaderMaterial({
        uniforms: { t, k: { value: i * 3 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec3 n,p,l;void main(){l=position;n=mat3(modelMatrix)*normal;vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `varying vec3 n,p,l;uniform float t,k;
          float hex(vec2 q){q*=vec2(1.,1.1547);q.y+=mod(floor(q.x),2.)*.5;q=abs(fract(q)-.5);return smoothstep(.40,.5,max(q.x*1.5+q.y,q.y*2.));}
          void main(){vec3 N=normalize(n),E=normalize(cameraPosition-p);float f=1.-abs(dot(N,E));
            ${kind === 'glass' ? 'vec3 c=vec3(.55,.80,1.)*(pow(f,2.4)*.8+.035)+vec3(1.)*pow(max(dot(reflect(-E,N),vec3(-.4634,.797,.3893)),0.),60.)*1.2;' : `vec2 u=vec2(atan(l.z,l.x)*3.2,asin(clamp(l.y,-1.,1.))*3.6);float wave=smoothstep(.12,0.,abs(fract(l.y*.5+.5-t*.22+k*.1)-.5));
            vec3 c=vec3(.10,.72,1.)*(pow(f,2.2)*1.05+.05+hex(u)*(.10+.55*wave+.25*f));`}
            gl_FragColor=vec4(c,1.);}`,
      }));
      o.position.set(...e.at);
      o.scale.setScalar(e.r!);
      o.renderOrder = 7;
      scene.add(o);
    });
  }

  // ---- The light over the finish, and the flames under the station ----
  const pipe = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0);
  const glow = (at: number[], size: [number, number, number], c: string, body: string) => {
    const o = new THREE.Mesh(pipe, new THREE.ShaderMaterial({
      uniforms: { t, c: { value: color(c) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'uniform float t;varying vec3 n,p;varying float y;varying float w;void main(){y=position.y;w=atan(position.z,position.x);vec3 q=position;n=mat3(modelMatrix)*normal;vec4 m=modelMatrix*vec4(q,1.);p=m.xyz;gl_Position=projectionMatrix*viewMatrix*m;}',
      fragmentShader: `uniform float t;uniform vec3 c;varying vec3 n,p;varying float y,w;void main(){vec3 E=normalize(cameraPosition-p);float f=abs(dot(normalize(n),E)),k;${body}gl_FragColor=vec4(c*k,1.);}`,
    }));
    o.position.set(at[0], at[1], at[2]);
    o.scale.set(...size);
    o.renderOrder = 8;
    scene.add(o);
  };
  of('beam').forEach((e) => {
    glow(e.at, [e.r!, 26, e.r!], '#ffd98a', 'k=pow(max(1e-4,1.-y),2.)*smoothstep(.0,.10,y)*pow(f,1.6)*(.20+.07*sin(w*7.+t*.7)+.12*smoothstep(.90,1.,fract(y*5.-t*.28)));');
    glow(e.at, [e.r! * 0.45, 26, e.r! * 0.45], '#fff6dc', 'k=pow(max(1e-4,1.-y),1.5)*smoothstep(.0,.16,y)*pow(f,2.)*.22;');
  });
  of('jet').forEach((e) => glow([e.at[0], e.at[1] - 3.2, e.at[2]], [e.r!, 3.4, e.r!], '#46c8ff', 'k=pow(max(1e-4,y),2.6)*pow(f,1.8)*(.85+.15*sin(t*31.+p.x*3.));'));

  return (time: number, gl: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera) => {
    t.value = calm ? 12 : time;
    tall.value = gl.domElement.height * 0.5 * cam.projectionMatrix.elements[5];
  };
};
