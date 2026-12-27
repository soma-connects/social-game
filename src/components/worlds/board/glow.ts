// Light you can see in the air.
import * as THREE from 'three';
import { flat } from '../openWorld';

/** A beam when `rim` is 0, the skin of a bubble when it is 1. */
export const makeLight = (geometry: THREE.BufferGeometry, color: string, power: number, rim: 0 | 1) => {
  const o = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: rim ? THREE.FrontSide : THREE.DoubleSide,
    uniforms: { c: { value: flat(color) }, p: { value: power }, rim: { value: rim } },
    vertexShader: 'varying vec3 n,v;varying float y;void main(){vec4 q=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-q.xyz);y=uv.y;gl_Position=projectionMatrix*q;}',
    fragmentShader: 'varying vec3 n,v;varying float y;uniform vec3 c;uniform float p,rim;void main(){float d=abs(dot(normalize(n),v));float beam=pow(d,2.2)*pow(max(1e-4,1.-y),2.)*smoothstep(0.,.14,y);gl_FragColor=vec4(c*mix(beam,pow(max(1e-4,1.-d),2.4)+.07,rim)*p,1.);}',
  }));
  o.renderOrder = 5;
  return o;
};
export const beam = (r: number, high: number, color: string, power: number) => makeLight(new THREE.CylinderGeometry(r * 0.55, r, high, 36, 1, true).translate(0, high / 2, 0), color, power, 0);

const DISC = new THREE.CircleGeometry(1.5, 40).rotateX(-Math.PI / 2);
/** What a ship leaves on the ground below it: a soft shadow, a ring of its own colour, and rings that spread when it is their turn. */
export const footing = (color: string) => {
  const u = { own: { value: flat(color) }, thin: { value: 1 }, turn: { value: 0 }, k: { value: 0 } };
  const o = new THREE.Mesh(DISC, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: u, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying float r;void main(){r=length(position.xz)/1.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying float r;uniform vec3 own;uniform float thin,turn,k;float at(float x,float w){x=(r-x)/w;return exp(-x*x);}
      void main(){float dark=smoothstep(.60,.05,r)*.62*thin,out1=smoothstep(1.,.82,r);
        float line=min(1.,at(.60,.045)*1.1)*thin,wave=turn*out1*at(.56+k*.40,.055)*(1.-k);
        vec3 c=own*(line+at(.60,.16)*.30*thin)+vec3(1.,.90,.55)*wave;
        c/=max(1.,max(c.r,max(c.g,c.b)));
        gl_FragColor=vec4(c,clamp(dark+line*.85+wave*.5,0.,1.));}`,
  }));
  o.renderOrder = 2;
  return {
    o,
    beat: (thin: number, turn: number, k: number, ease: number) => {
      u.thin.value = thin;
      u.turn.value += (turn - u.turn.value) * ease;
      u.k.value = k;
    },
    scrap: () => {
      o.removeFromParent();
      o.material.dispose();
    },
  };
};
