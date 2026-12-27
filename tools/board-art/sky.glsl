#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler3D N; uniform vec2 at, size; uniform float shot; uniform int what;
out vec4 o;
const float TAU = 6.2831853;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 hash3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
vec4 nz(vec3 p){ return texture(N,p); }
float f3(vec3 p){ vec4 a=nz(p); return a.r*.58+a.g*.29+a.a*.15; }
mat3 turn(float a){ float c=cos(a),s=sin(a); return mat3(c,s,0,-s,c,0,0,0,1); }

// How far along its arm, and how much inside an arm, a place in the galaxy is.
vec3 arms(vec2 p, vec4 w, vec4 w2){
  float r0=length(p); vec2 xy=p+(w.rg*.052+w2.rg*.020)*smoothstep(.05,.45,r0);
  float r=length(xy), ph=atan(xy.y,xy.x)-log(max(r,.03)/.1)/.31;
  return vec3(xy,ph);
}
float armOf(float ph,float r){
  float two=.5+.5*cos(2.*ph), four=.5+.5*cos(4.*ph+1.35), odd=.5+.5*cos(3.*ph+.4);
  return pow(two,3.)*1.+pow(four,5.)*.34*smoothstep(.2,.5,r)+pow(odd,8.)*.16*smoothstep(.3,.6,r);
}
float n0(vec2 p){ return nz(vec3(p*3.3,.2)).g; }
// What there is at one place: the light it gives, and how much dust is in the way.
void at_(vec3 p, out vec3 em, out float dust){
  vec4 w=nz(vec3(p.xy*.62,p.z*.8)+.13), w2=nz(vec3(p.xy*2.3,p.z*2.)+.57);
  vec3 q0=arms(p.xy,w,w2); vec2 xy=q0.xy; float ph=q0.z, r=length(xy), arm=armOf(ph,r), h=abs(p.z);
  float edge=1.-smoothstep(.74,1.24,r+w.r*.32+n0(p.xy)*.10);
  vec3 q=vec3(xy,p.z*2.4);
  float n1=f3(q*1.5+3.1), n2=f3(q*6.1+.7), n3=f3(q*23.+.2);
  float clump=clamp(.52+n1*1.15+n2*.95+n3*.62,0.,2.4);
  float old=exp(-r/.30)*exp(-h/.028)*(.30+.55*arm);
  float young=(arm*1.25+.045)*(.30+clump*clump)*exp(-r/.62)*exp(-h/.010)*smoothstep(.05,.26,r);
  float rb=length(p*vec3(1.,1.,1.35));
  float bulge=exp(-pow(rb/.012,.52)*1.05)*5.+exp(-rb*rb/.0062)*.42;
  // Dust: a dark lane on the inside of each arm, and feathers that cross it.
  float two2=.5+.5*cos(2.*(ph+.40)), lane=pow(two2,9.);
  vec3 u=vec3(xy,p.z*1.5)+vec3(n2,n1,n2)*.020;
  float a1=1.-abs(nz(u*3.3+1.7).r*1.9), a2=1.-abs(nz(u*5.9+.4).g*2.), a3=1.-abs(nz(u*11.+.9).a*2.);
  float web=pow(clamp(a1,0.,1.),5.)*.55+pow(clamp(a2,0.,1.),5.)*.6+pow(clamp(a3,0.,1.),4.)*.45;
  dust=exp(-h/.0075)*(lane*(.45+1.7*web)*2.5+web*web*(.18+2.3*arm)+.03)*exp(-r/.70)*smoothstep(.02,.12,r)*(.55+1.1*clamp(.5+n2+n3*.5,0.,1.));
  em=vec3(1.,.76,.52)*old*2.9+mix(vec3(.62,.60,.95),vec3(.30,.56,1.),smoothstep(.15,.6,r))*young*17.+vec3(1.,.83,.62)*bulge*2.;
  em*=edge; dust*=edge;
}
// Clusters of new stars, and the gas they set alight: little round lamps along the arms.
vec3 lamps(vec3 eye, vec3 d, float cell, float seed, float size, float many){
  float t=-eye.z/d.z; if(t<0.||t>4.) return vec3(0);
  vec2 hit=(eye+d*t).xy, g=floor(hit*cell); vec3 sum=vec3(0);
  for(int j=-1;j<2;j++) for(int i=-1;i<2;i++){
    vec2 id=g+vec2(i,j); vec3 k=hash3(id+seed); vec2 c=(id+.1+.8*k.xy)/cell;
    vec3 q0=arms(c,nz(vec3(c*.62,0.)+.13),nz(vec3(c*2.3,0.)+.57)); float r=length(q0.xy), a=armOf(q0.z+.06,r)*exp(-r/.9)*smoothstep(.10,.24,r)*(1.-smoothstep(.85,1.1,r));
    if(k.z>a*many) continue;
    float m=hash(id*3.1+seed), far=length(cross(vec3(c,0.)-eye,d)), s=size*(.35+m*m*1.1);
    vec3 ink=hash(id+seed*2.)<.62?vec3(1.,.13,.40):vec3(.42,.66,1.);
    sum+=ink*exp(-far*far/(s*s))*(.5+1.6*m)+vec3(1.,.86,.92)*exp(-far*far/(s*s*.10))*1.5*m;
  }
  return sum;
}
// Follows one line of sight through the thin plate the galaxy is.
vec3 look(vec3 eye, vec3 d, float jit, int steps, float slab, float far, float glow){
  float a=(-slab-eye.z)/d.z, b=(slab-eye.z)/d.z; float s=max(min(a,b),0.), e=min(max(a,b),far);
  if(abs(d.z)<1e-4){ s=0.; e=far; }
  if(e<=s) return vec3(0);
  vec3 sum=vec3(0), T=vec3(1), mid=vec3(-1); float ds=(e-s)/float(steps);
  for(int i=0;i<steps;i++){
    float t=s+(float(i)+jit)*ds; vec3 p=eye+d*t; if(dot(p.xy,p.xy)>1.7) continue;
    if(mid.x<0.&&p.z*sign(eye.z)<.002) mid=T;
    vec3 em; float du; at_(p,em,du);
    vec3 k=vec3(.62,.86,1.20)*du*95.;
    vec3 st=exp(-k*ds); sum+=T*em*ds*(.5+.5*st); T*=st;
  }
  if(glow>0.&&mid.x>=0.) sum+=mid*(lamps(eye,d,15.,3.,.0080,.20)*.10+lamps(eye,d,37.,51.,.0036,.42)*.17+lamps(eye,d,83.,97.,.0019,.80)*.30)*glow;
  return sum;
}
// The Milky Way: the same kind of galaxy with us inside it, looking along the plate through torn curtains of dust.
float curtain(vec3 p, float t){
  vec3 q=p*vec3(1.,1.,1.7)*3.1; vec4 a=nz(q+.21);
  q+=vec3(a.g,a.r,a.a)*.045;
  vec4 b=nz(q*1.9+.4), c=nz(q*5.3+.83), d=nz(q*15.7+.11);
  float n=a.r*.80+b.r*.62+b.g*.50+c.r*.46+c.g*.40*smoothstep(1.4,.3,t)+d.r*.30*smoothstep(1.1,.2,t)+d.g*.26*smoothstep(.7,.1,t)+d.a*.18*smoothstep(.4,.05,t); n-=abs(b.r+c.g*.6)*.55;
  float big=nz(p*vec3(.8,.8,1.)+.63).r;
  return exp(clamp(n*5.2+big*2.0+.45,-7.,3.6));
}
vec3 inside(vec3 d, float jit){
  vec3 eye=vec3(0.,-.56,.0022), sum=vec3(0), T=vec3(1); const int S=190; float near=.012, far=1.55, k0=log(far/near);
  for(int i=0;i<S;i++){
    float u=(float(i)+jit)/float(S), t=near*exp(k0*u), ds=t*k0/float(S); vec3 p=eye+d*t; float h=abs(p.z), r=length(p.xy);
    if(h>.34) break;
    float flare=1.+t*.25, cl=1.+1.1*nz(vec3(p.xy*2.3,p.z*3.)+.31).r+.8*nz(vec3(p.xy*7.,p.z*8.)+.7).g;
    float disc=exp(-r/.34)*(exp(-h/.0135)*cl*1.75+exp(-h/.030)*.20);
    float rb=length(p*vec3(1.,.8,1.25)); float bulge=exp(-rb*rb/.0085)*1.0+exp(-rb/.040)*1.5;
    vec3 ink=mix(vec3(1.,.86,.70),vec3(.74,.84,1.),smoothstep(.22,.62,r));
    vec3 em=ink*disc*2.1*smoothstep(.02,.26,t)+vec3(1.,.80,.54)*bulge*1.5;
    float du=(exp(-h/(.0068*flare))+.16*exp(-h/.021))*curtain(p,t)*exp(-max(r-.1,0.)/.75)*smoothstep(.03,.12,r)*smoothstep(.015,.07,t)*3.1;
    vec3 k=vec3(.60,.86,1.24)*du*5.2, st=exp(-k*ds);
    sum+=T*em*ds*(.5+.5*st); T*=st;
  }
  return sum;
}
// Clouds of glowing gas here and there along the band.
vec3 gas(float l, float b, vec3 d){
  vec3 sum=vec3(0);
  for(int i=0;i<30;i++){
    vec3 h=hash3(vec2(float(i)*3.7,11.)); vec3 h2=hash3(vec2(float(i)*5.1,29.)); vec2 c=vec2((h.x-.5)*2.9,(h.y+h2.x-1.)*.085);
    float s=.006+.020*h2.y*h2.y; vec2 q=(vec2(l,b)-c)/s; float w=nz(vec3(l,b,h.z)*2.6).g*1.3+nz(vec3(l,b,h.z)*6.).g*.8+nz(vec3(l,b,h.z)*13.).a*.4; float r=length(q)+w*.8;
    vec3 ink=h2.z<.68?vec3(1.,.17,.36):h2.z<.86?vec3(.30,.55,1.):vec3(1.,.42,.30);
    sum+=ink*(exp(-r*r*1.1)*.7+exp(-length(q)*1.1)*.35)*(.35+.65*h.z)+vec3(1.,.8,.85)*exp(-r*r*7.)*.5*h.z;
  }
  return sum;
}
// Stars that can be told apart. More of them where there is more light.
vec3 stars(vec2 px, float light, vec3 tint, float cell, float many, float power){
  vec2 g=floor(px/cell); vec3 sum=vec3(0);
  for(int j=-1;j<2;j++) for(int i=-1;i<2;i++){
    vec2 id=g+vec2(i,j); vec3 h=hash3(id+cell*17.); if(h.z>many*light) continue;
    vec2 c=(id+.15+.7*h.xy)*cell; float m=pow(hash(id*1.7+cell),7.)*6.+.35; vec2 q=px-c;
    float k=hash(id+91.3); vec3 ink=k<.55?vec3(.72,.84,1.12):k<.85?vec3(1.05,.95,.82):vec3(1.15,.68,.45);
    sum+=mix(ink,ink*tint,.35)*m*exp(-dot(q,q)*1.35)*power;
  }
  return sum;
}
void main(){
  vec2 f=at+vec2(gl_FragCoord.xy-.5); vec2 jit=vec2(hash(f+shot*7.1),hash(f.yx+shot*3.7+5.));
  vec2 px=f+(shot<.5&&what<0?vec2(.5):jit);
  float dz=hash(f*1.37+shot*11.);
  vec3 c;
  if(what==0){
    // From outside, leaning: a flat picture, 2 x 1.0 galaxy radii across.
    vec2 q=(px/size*2.-1.)*vec2(1.,1.)*tan(radians(30.));
    vec3 d=normalize(vec3(q.x,-q.y,-1.));
    float lean=radians(52.), c0=cos(lean), s0=sin(lean);
    // The galaxy lies in xy. Lean the eye over, then roll the picture.
    float roll=radians(-28.); d.xy=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*d.xy;
    mat3 M=mat3(1.,0.,0., 0.,c0,s0, 0.,-s0,c0);
    vec3 eye=M*vec3(0.,0.,2.05); d=M*d;
    c=look(eye,d,dz,150,.085,9.,1.);
    float l=dot(c,vec3(.3,.5,.2));
    c+=stars(px,clamp(l*3.,0.,1.),vec3(1.),3.2,.5,.10)*clamp(l*3.+.02,0.,1.)*2.6;
  } else {
    // From inside, all the way round: x is the angle along the band, y is the height over it.
    float l=(px.x/size.x-.5)*TAU*.5, b=-(px.y/size.y-.5)*TAU*.5*size.y/size.x;
    vec3 d=vec3(sin(l)*cos(b),cos(l)*cos(b),sin(b));
    c=inside(d,dz); float g=dot(c,vec3(.3,.5,.2)); c+=gas(l,b,d)*.105*(.35+clamp(g*6.,0.,1.));
    c+=stars(px,clamp(g*5.+.05,0.,1.),vec3(1.),2.7,.62,.045)*clamp(g*9.+.12,0.,1.);
  }
  o=vec4(c,1.);
}
