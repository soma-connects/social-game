// The game master's face: a dark glass visor with eyes and a mouth of light on it.
import * as THREE from 'three';

/** What his eyes turn into for a moment. */
export const SIGNS = { none: 0, heart: 1, coin: 2, star: 3, aim: 4, think: 5, cross: 6 } as const;
export type Sign = keyof typeof SIGNS;

export const faceUniforms = () => ({
  /** For each eye: how open, how far the upper lid is down, how it slants (above 0 is angry), and how far the cheek pushes up. */
  eyeL: { value: new THREE.Vector4(1, 0, 0, 0) },
  eyeR: { value: new THREE.Vector4(1, 0, 0, 0) },
  /** Where he looks, and how big his eyes are. */
  gaze: { value: new THREE.Vector3(0, 0, 1) },
  /** How wide the mouth is, how open, how much it smiles, and how crooked it is. */
  mouth: { value: new THREE.Vector4(0.2, 0, 0.3, 0) },
  /** Bared teeth, and a blush. */
  extra: { value: new THREE.Vector2(0, 0) },
  /** Which sign, how much of it is there, and how far it has turned. */
  sign: { value: new THREE.Vector3(0, 0, 0) },
  ink: { value: new THREE.Color('#4de8ff') },
  time: { value: 0 },
  /** How loud he is this very moment. */
  loud: { value: 0 },
  /** 0 for lamps behind glass, 1 for fire in the dark. */
  dark: { value: 0 },
});
export type FaceUniforms = ReturnType<typeof faceUniforms>;

/** Soft lumps in space, for clouds, cracks and fire. */
export const NOISE = `
float rnd3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float soft3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(rnd3(i),rnd3(i+vec3(1,0,0)),f.x),mix(rnd3(i+vec3(0,1,0)),rnd3(i+vec3(1,1,0)),f.x),f.y),mix(mix(rnd3(i+vec3(0,0,1)),rnd3(i+vec3(1,0,1)),f.x),mix(rnd3(i+vec3(0,1,1)),rnd3(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;


const DRAW = `${NOISE}
uniform vec4 eyeL,eyeR,lipsAt;uniform vec3 gaze,glyphs,tone;uniform vec2 more;uniform float secs,loud,dark;
float smax(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return max(a,b)+h*h*k*.25;}
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
mat2 spin(float a){float s=sin(a),c=cos(a);return mat2(c,-s,s,c);}
float heart(vec2 p){p.x=abs(p.x);p.y+=.55;if(p.y+p.x>1.)return length(p-vec2(.25,.75))-.35355;float m=max(p.x+p.y,0.);return sqrt(min(dot(p-vec2(0.,1.),p-vec2(0.,1.)),dot(p-.5*m,p-.5*m)))*(p.x-p.y<0.?-1.:1.);}
float star(vec2 p){float a=atan(p.x,p.y),n=6.2831853/5.;a=mod(a+n*.5,n)-n*.5;p=length(p)*vec2(sin(abs(a)),cos(a));vec2 A=vec2(0.,1.),B=vec2(sin(n*.5),cos(n*.5))*.46;vec2 e=B-A,w=p-A;float s=e.x*w.y-e.y*w.x;return s/length(e);}
float glyph(vec2 p,float which){
  if(which<1.5)return heart(p*3.1)/3.1;
  if(which<2.5){vec2 q=p;q.x/=max(.34,abs(cos(glyphs.z)));float r=length(q);return min(abs(r-.165)-.024,box(q,vec2(.034,.085),.03));}
  if(which<3.5)return star(spin(glyphs.z*.35)*p/.225)*.225-.012;
  if(which<4.5){vec2 q=abs(spin(glyphs.z)*p);float r=length(p);return min(min(abs(r-.15)-.016,max(min(q.x,q.y)-.016,abs(max(q.x,q.y)-.165)-.05)),r-.034);}
  if(which<5.5){float d=9.;for(int i=0;i<3;i++){float a=glyphs.z*1.4+float(i)*2.0944;d=min(d,length(p-.115*vec2(cos(a),sin(a)))-.034-.016*float(i));}return d;}
  vec2 q=abs(spin(.7854)*p);return min(box(q,vec2(.17,.034),.03),box(q,vec2(.034,.17),.03));
}
float eye(vec2 p,vec4 e,float side){
  float h=.205*max(e.x,.08),w=.128*(1.+.16*max(0.,1.-e.x));
  float d=box(p,vec2(w,h),min(.118,h));
  if(dark>.5){
    // The eye of the dark one is a slit, with its outer corner turned up.
    vec2 b=spin(-side*.34)*p;float W=.200,H=.098*max(e.x,.07),R=(W*W+H*H)/(2.*H),c=R-H;
    d=max(length(b-vec2(0.,c)),length(b+vec2(0.,c)))-R;
  }
  float top=h*(1.-2.*e.y)+p.x*side*-e.z*.85;
  d=smax(d,(p.y-top)/sqrt(1.+e.z*e.z*.72),.035);
  float R=mix(.36,.17,smoothstep(.1,.55,e.w));d=smax(d,R-length(p-vec2(0.,-h+e.w*1.75*h-R)),.03);
  return d;
}
// Light on black glass: solid inside, and a glow round it.
vec3 lamp(float d,vec3 c){float in1=smoothstep(.007,-.007,d);return mix(c*c,vec3(1.),.12+.30*smoothstep(-.02,-.12,d))*in1*.95+c*c*exp(-max(d,0.)*19.)*.17*(1.-in1);}
vec3 face(vec2 p){
  vec3 o=tone*tone*(.004+.016*exp(-dot(p,p)*2.6));
  vec2 q=p-vec2(gaze.x*.13,.075+gaze.y*.075);
  float s=q.x<0.?-1.:1.;vec4 e=s<0.?eyeL:eyeR;
  vec2 a=vec2(q.x-s*(.325+gaze.x*s*.012),q.y)/gaze.z;
  float d=eye(a,e,s);
  if(glyphs.y>.001)d=mix(d,glyph(a,glyphs.x),smoothstep(0.,1.,glyphs.y));
  if(dark<.5)o+=lamp(d*gaze.z,tone);
  else{
    // White in the middle, and burning towards the edge.
    float in1=smoothstep(.006,-.006,d),deep1=smoothstep(.0,-.055,d);
    o+=(tone*(tone+.35)*1.25+vec3(1.,.90,.70)*pow(deep1,1.6)*1.3)*in1+tone*tone*(exp(-max(d,0.)*30.)*.55+exp(-max(d,0.)*9.)*.16)*(1.-in1);
    // Fire rises from them, higher when he is loud.
    float lick=a.x-s*.03+(.030*sin(a.y*21.-secs*7.+s*2.)+.018*sin(a.y*43.-secs*11.))*smoothstep(-.02,.22,a.y),tall=2.6-loud*1.1;
    o+=tone*(tone+.25)*exp(-abs(lick)*(13.+a.y*30.))*smoothstep(-.02,.09,a.y)*exp(-max(a.y,0.)*tall*2.0)*(.42+.4*loud)*step(glyphs.y,.5)*min(e.x*1.4,1.);
  }
  // ---- The lipsAt: two lips that part, with teeth and a tongue behind them ----
  float big=1.+dark*.75,w=lipsAt.x*(1.+dark*.42),x=p.x-gaze.x*.09,u=clamp(x/w,-1.,1.),arch=sqrt(max(0.,1.-u*u));
  float mid=-.262+gaze.y*.03+lipsAt.z*.115*(u*u-.42)+lipsAt.w*u*.06,up=lipsAt.y*.115*big*arch*(1.-.62*clamp(lipsAt.z,0.,1.)),low=lipsAt.y*.165*big*arch*(1.-.35*clamp(-lipsAt.z,0.,1.));
  float saw=abs(fract(x/.092+.5)-.5)*2.;if(dark>.5)mid+=(saw-.5)*(.012+.008*lipsAt.y)*arch-.085;
  float y=p.y-mid,m=max(max(y-up,-y-low),abs(x)-w);
  m=smax(max(y-up,-y-low),abs(x)-w,.03);
  float inside=smoothstep(.004,-.010,m)*smoothstep(.10,.34,lipsAt.y);
  vec3 deep=tone*.10;
  float tongue=length((vec2(x,y+low+.012))/vec2(w*.62,.062*lipsAt.y+.01))-1.;deep=mix(deep,mix(tone,vec3(1.,.30,.36),.72)*.62,smoothstep(.08,-.08,tongue));
  float row=smoothstep(.004,-.004,abs(y-up+.026)-.030),gap=smoothstep(.0035,.0075,abs(mod(x+.026,.052)-.026));deep=mix(deep,mix(tone,vec3(1.),.72)*1.05,row*mix(.55,1.,gap));
  float grit=smoothstep(.02,.1,lipsAt.y)*more.x,line=min(abs(mod(x+.031,.062)-.031),abs(y-(up-low)*.5));
  deep=mix(deep,mix(tone,vec3(1.),.66)*1.12*smoothstep(.0045,.0095,line),grit);
  if(dark>.5){
    // No teeth in rows: fangs that meet in the middle, with the fire behind them.
    float tall=.020+.115*lipsAt.y,upper=(up-y)-tall*(1.-saw),lower=(y+low)-tall*.85*saw;
    deep=mix(tone*tone*(.55+.5*loud)*(1.-.5*u*u),vec3(.012,.008,.02),smoothstep(.006,-.006,min(upper,lower)));
  }
  vec3 lips=lamp(abs(m)-.0155,tone)*(1.+dark*.35);if(dark>.5)lips+=tone*tone*exp(-max(abs(m)-.02,0.)*26.)*(.35+.5*loud);
  o=mix(o,deep,inside)+lips*(1.-inside*.8);
  // ---- A blush ----
  vec2 b=(vec2(abs(p.x-gaze.x*.08)-.60,p.y+.13))/vec2(.095,.048);
  o+=vec3(1.,.24,.44)*exp(-dot(b,b)*1.5)*more.y*.95*(1.-dark);
  if(dark>.5){
    // Cracks in the stone, and the fire is on the other side of it.
    // They are straight and sharp, and both sides of his face have the same ones.
    vec2 k=vec2(abs(p.x),p.y),near=vec2(9.),g0=floor(k*5.2),h0=k*5.2;vec2 one=vec2(0.),two=vec2(0.);
    for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 c=g0+vec2(i,j);c+=vec2(rnd3(vec3(c,2.)),rnd3(vec3(c,7.)));float r=length(c-h0);if(r<near.x){near=vec2(r,near.x);two=one;one=c;}else if(r<near.y){near.y=r;two=c;}}
    float n=abs(dot(h0-(one+two)*.5,normalize(two-one))),f=max(length(fwidth(h0)),.012);
    float where=smoothstep(.52,.70,soft3(vec3(k*2.6+7.,5.)))*smoothstep(.02,.10,d)*smoothstep(.03,.11,m);
    o+=tone*(tone+.2)*where*((1.-smoothstep(f*.35,f*1.6,n))*(.7+2.4*loud)+exp(-n*9.)*(.05+.30*loud));
    // A third eye, upright, that opens when he raises his voice.
    vec2 v=vec2(p.x,p.y-.50);float W=.034+.030*loud,L=.150,R=(L*L+W*W)/(2.*W),q3=max(length(v-vec2(R-W,0.)),length(v+vec2(R-W,0.)))-R;
    o+=(tone*(tone+.35)*1.1+vec3(1.,.9,.7)*smoothstep(0.,-.03,q3))*smoothstep(.005,-.005,q3)+tone*tone*exp(-max(q3,0.)*16.)*(.22+.5*loud);
    // And a line of fire runs down from each eye.
    float run=abs(k.x-(.375+.10*(k.y+.1)+.012*sin(k.y*30.))),fall=smoothstep(-.02,-.09,k.y-.02)*smoothstep(-.56,-.20,k.y);
    o+=tone*(tone+.25)*fall*(smoothstep(.013,.003,run-.010*fall)*.95+exp(-run*30.)*.28)*(.65+.8*loud)*step(glyphs.y,.5);
    return o;
  }
  // The screen is made of small lamps.
  vec2 g=abs(fract(p*66.)-.5);float fine=clamp(1.-max(length(dFdx(p)),length(dFdy(p)))*66.*1.3,0.,1.);
  o*=1.-.24*smoothstep(.30,.5,max(g.x,g.y))*fine;
  o*=.965+.035*sin(p.y*46.-secs*4.5);
  return o;
}`;

/** The glass itself is three's own shiny stuff, so it reflects the same lamps as everything else. */
export const visorGlass = (u: FaceUniforms, stone = false) => {
  const m = new THREE.MeshPhysicalMaterial(stone ? { vertexColors: true, metalness: 0.5, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.16, envMapIntensity: 0.6 } : { color: '#05060d', metalness: 0.1, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.26 });
  m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { eyeL: u.eyeL, eyeR: u.eyeR, gaze: u.gaze, lipsAt: u.mouth, glyphs: u.sign, tone: u.ink, more: u.extra, secs: u.time, loud: u.loud, dark: u.dark });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${DRAW}`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=face(vUv);');
    if (stone) return;
    s.fragmentShader = s.fragmentShader
      // Only the room is reflected in it. The lamps near his face would wash out what is on the glass.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=0.;reflectedLight.directSpecular*=.0;clearcoatSpecularDirect*=.0;');
  };
  return m;
};
