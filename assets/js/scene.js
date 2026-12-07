// Fazo WebGL scene. A shader-lit ice planet with a particle ring (the Fazo
// mark), four app screens that dissolve into view, layered star/dust fields,
// bloom. The camera follows page scroll through one keyframe per
// <section data-ch>.
import * as THREE from 'three';
import { EffectComposer } from './vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/jsm/postprocessing/OutputPass.js';

const html = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const emit = (n, d) => dispatchEvent(new CustomEvent(n, { detail: d }));
function fail() { html.classList.add('no-webgl'); emit('fazo:fail'); }

const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) { fail(); }

/* ---------- GLSL ---------- */
const NOISE = /* glsl */`
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.); const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.; vec4 s1=floor(b1)*2.+1.; vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.); m=m*m;
  return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*snoise(p);p*=2.02;a*=.5;}return s;}
`;

const PLANET_VS = /* glsl */`
varying vec3 vN; varying vec3 vP; varying vec3 vO;
void main(){ vO=position; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vP=mv.xyz; gl_Position=projectionMatrix*mv; }`;
const PLANET_FS = /* glsl */`
uniform vec3 uLight; uniform float uTime; uniform float uFade;
varying vec3 vN; varying vec3 vP; varying vec3 vO;
${NOISE}
void main(){
  vec3 n=normalize(vN), v=normalize(-vP), q=normalize(vO);
  float warp=fbm(q*1.6+vec3(0.,uTime*.012,0.));
  float bands=sin(q.y*11.+warp*4.)*.5+.5;
  float detail=fbm(q*5.5+warp)*.5+.5;
  vec3 deep=vec3(.02,.028,.055), mid=vec3(.33,.40,.56), ice=vec3(.80,.85,.95), snow=vec3(1.);
  vec3 col=mix(deep,mid,smoothstep(.15,.6,bands*.55+detail*.55));
  col=mix(col,ice,smoothstep(.55,.85,detail+bands*.15));
  col=mix(col,snow,smoothstep(.82,.98,detail+bands*.1));
  float ndl=dot(n,uLight);
  float lit=smoothstep(-.08,.55,ndl);
  col*= .015+1.05*lit;
  float fr=pow(1.-max(dot(n,v),0.),2.6);
  col+=vec3(.45,.60,1.)*fr*(.12+1.4*smoothstep(-.35,.5,ndl));
  vec3 h=normalize(uLight+v); col+=pow(max(dot(n,h),0.),80.)*.35*lit;
  gl_FragColor=vec4(col*uFade,1.);
  #include <colorspace_fragment>
}`;
const ATMO_FS = /* glsl */`
uniform vec3 uLight; uniform float uFade; varying vec3 vN; varying vec3 vP; varying vec3 vO;
void main(){
  vec3 n=-normalize(vN), v=normalize(-vP);
  float rim=pow(clamp(1.-abs(dot(n,v))*1.05,0.,1.),5.);
  float side=smoothstep(-.5,.6,dot(n,uLight));
  gl_FragColor=vec4(vec3(.42,.58,1.)*rim*(.25+1.6*side)*uFade,1.);
  #include <colorspace_fragment>
}`;

const PTS_VS = /* glsl */`
attribute float aSize; attribute float aB; attribute float aSeed;
uniform float uPix; uniform float uTime; uniform float uFar; uniform float uFade;
varying float vA;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mv;
  float d=-mv.z;
  gl_PointSize=aSize*uPix*(24./max(d,.5));
  float tw=.75+.25*sin(uTime*(.6+aSeed*1.7)+aSeed*40.);
  vA=uFade*aB*tw*smoothstep(uFar,uFar*.4,d)*smoothstep(.3,1.2,d);
}`;
const PTS_FS = /* glsl */`
uniform vec3 uColor; varying float vA;
void main(){
  float d=length(gl_PointCoord-.5);
  float a=smoothstep(.5,0.,d); a*=a;
  gl_FragColor=vec4(uColor*a*vA,1.);
  #include <colorspace_fragment>
}`;

const SCREEN_VS = /* glsl */`
varying vec2 vUv; varying vec3 vP;
void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vP=mv.xyz; gl_Position=projectionMatrix*mv; }`;
const SCREEN_FS = /* glsl */`
uniform sampler2D map; uniform float uReveal; uniform float uTime; uniform float uAspect;
varying vec2 vUv; varying vec3 vP;
${NOISE}
float sdRound(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec2 p=(vUv-.5)*vec2(uAspect,1.);
  float d=sdRound(p,vec2(uAspect*.5,.5),.06);
  if(d>0.) discard;
  float n=snoise(vec3(vUv*vec2(uAspect,1.)*7.,uTime*.12))*.5+.5;
  float sweep=(1.-vUv.y)*.55+n*.45;
  float th=uReveal*1.3-.15;
  float m=sweep-th;
  if(m>0.) discard;
  vec3 tex=texture2D(map,vUv).rgb;
  float scan=1.-.035*sin(vUv.y*900.);
  vec3 col=tex*scan*.86;
  float front=smoothstep(-.07,0.,m);
  col=mix(col,vec3(.75,.85,1.)*2.2,front);
  float rim=smoothstep(-.006,0.,d);
  col+=vec3(.55,.70,1.)*rim*.9;
  float fade=smoothstep(26.,12.,length(vP));
  gl_FragColor=vec4(col*fade,1.);
  #include <colorspace_fragment>
}`;
const GLOW_FS = /* glsl */`
uniform float uK; varying vec2 vUv; varying vec3 vP;
void main(){
  float d=length((vUv-.5)*vec2(1.,.62));
  float a=smoothstep(.5,0.,d); a=a*a*uK;
  gl_FragColor=vec4(vec3(.30,.42,1.)*a*smoothstep(26.,12.,length(vP)),1.);
  #include <colorspace_fragment>
}`;

function start() {
  const small = Math.min(innerWidth, innerHeight) < 700;
  const DPR = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75);
  renderer.setPixelRatio(DPR);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05060a');
  const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 200);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.5, 0.8);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const manager = new THREE.LoadingManager();
  manager.onProgress = (_u, l, t) => emit('fazo:progress', l / t);
  const loader = new THREE.TextureLoader(manager);

  const LIGHT = new THREE.Vector3(0.75, 0.45, 0.5).normalize();
  const lightView = new THREE.Vector3();
  const shared = { uLight: { value: lightView }, uTime: { value: 0 }, uPix: { value: DPR } };

  /* ---------- points helper ---------- */
  function points(n, gen, color, far, additive = true) {
    const pos = new Float32Array(n * 3), size = new Float32Array(n), b = new Float32Array(n), seed = new Float32Array(n);
    const o = { x: 0, y: 0, z: 0, s: 1, b: 1 };
    for (let i = 0; i < n; i++) {
      gen(o, i);
      pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
      size[i] = o.s; b[i] = o.b; seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aB', new THREE.BufferAttribute(b, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: PTS_VS, fragmentShader: PTS_FS, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uPix: shared.uPix, uTime: shared.uTime, uFade: { value: 1 }, uFar: { value: far }, uColor: { value: new THREE.Color(color) } }
    });
    return new THREE.Points(g, m);
  }

  /* ---------- Fazo mark: planet + particle ring ---------- */
  const BANDS = [[1.5, 1.62, 0.35], [1.68, 2.05, 1], [2.1, 2.16, 0.45], [2.24, 2.62, 0.75], [2.7, 2.78, 0.3]];
  function makeMark() {
    const g = new THREE.Group();
    const sphere = new THREE.SphereGeometry(1, 128, 96);
    const mu = { uLight: shared.uLight, uTime: shared.uTime, uFade: { value: 1 } };
    const planet = new THREE.Mesh(sphere, new THREE.ShaderMaterial({ vertexShader: PLANET_VS, fragmentShader: PLANET_FS, uniforms: mu }));
    const atmo = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
      vertexShader: PLANET_VS, fragmentShader: ATMO_FS, uniforms: mu,
      side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    atmo.scale.setScalar(1.16);
    const tilt = new THREE.Group(); tilt.rotation.set(1.2, 0, -0.55);
    const ring = points(small ? 9000 : 22000, o => {
      let bnd; const r = Math.random() * 2.85;
      let acc = 0; for (const B of BANDS) { acc += (B[1] - B[0]) * B[2]; }
      let pick = Math.random() * acc; bnd = BANDS[0];
      for (const B of BANDS) { pick -= (B[1] - B[0]) * B[2]; if (pick <= 0) { bnd = B; break; } }
      const rad = bnd[0] + Math.random() * (bnd[1] - bnd[0]), a = Math.random() * Math.PI * 2;
      o.x = Math.cos(a) * rad; o.y = Math.sin(a) * rad; o.z = (Math.random() - 0.5) * 0.025 * (1 + r * 0);
      o.s = 0.25 + Math.random() * 0.5; o.b = (0.35 + Math.random() * 0.65) * (0.5 + bnd[2] * 0.5);
    }, '#dfe7ff', 40);
    const edgePts = []; for (let i = 0; i <= 512; i++) { const a = i / 512 * Math.PI * 2; edgePts.push(new THREE.Vector3(Math.cos(a) * 2.05, Math.sin(a) * 2.05, 0)); }
    const edge = new THREE.Line(new THREE.BufferGeometry().setFromPoints(edgePts), new THREE.LineBasicMaterial({ color: 0xe8eeff, transparent: true, opacity: 0.55 }));
    tilt.add(ring, edge);
    g.add(planet, atmo, tilt);
    g.userData = { ring, planet, edge, mu };
    return g;
  }
  const mark = makeMark(); scene.add(mark);
  const markEnd = makeMark(); scene.add(markEnd);

  /* ---------- app screens ---------- */
  const SHOTS = ['/assets/img/screen-chat.jpg', '/assets/img/screen-feed.jpg', '/assets/img/screen-study.jpg', '/assets/img/screen-profile.jpg'];
  const SW = 1.45, SH = SW * 1347 / 620;
  const screenGeo = new THREE.PlaneGeometry(SW, SH);
  const glowGeo = new THREE.PlaneGeometry(SW * 2.2, SH * 1.45);
  const bracketGeo = (() => {
    const w = SW / 2 + 0.12, h = SH / 2 + 0.12, L = 0.22, v = [];
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.push(sx * w, sy * h, 0, sx * (w - L), sy * h, 0, sx * w, sy * h, 0, sx * w, sy * (h - L), 0);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g;
  })();
  const screens = SHOTS.map((src, i) => {
    const tex = loader.load(src);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const g = new THREE.Group();
    const u = { map: { value: tex }, uReveal: { value: still ? 1 : 0 }, uTime: shared.uTime, uAspect: { value: SW / SH } };
    const screen = new THREE.Mesh(screenGeo, new THREE.ShaderMaterial({ vertexShader: SCREEN_VS, fragmentShader: SCREEN_FS, uniforms: u }));
    const gu = { uK: { value: 0 } };
    const glow = new THREE.Mesh(glowGeo, new THREE.ShaderMaterial({ vertexShader: SCREEN_VS, fragmentShader: GLOW_FS, uniforms: gu, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.z = -0.25;
    const br = new THREE.LineSegments(bracketGeo, new THREE.LineBasicMaterial({ color: 0xc9d8ff, transparent: true, opacity: 0 }));
    g.add(glow, screen, br);
    g.userData = { phase: i * 1.7, u, gu, br, rev: still ? 1 : 0 };
    scene.add(g);
    return g;
  });

  /* ---------- star & dust fields ---------- */
  const R = (a, b) => a + Math.random() * (b - a);
  const stars = points(small ? 2500 : 5000, o => { o.x = R(-45, 45); o.y = R(-28, 28); o.z = R(-100, -15); o.s = R(0.6, 2.2); o.b = Math.pow(Math.random(), 2.2) * 0.9 + 0.08; }, '#cdd9ff', 140);
  const dust = points(small ? 500 : 1100, o => { o.x = R(-7, 7); o.y = R(-4.5, 4.5); o.z = R(-55, 10); o.s = R(0.08, 0.3); o.b = R(0.15, 0.6); }, '#e8eeff', 16);
  const sparks = points(small ? 60 : 140, o => { o.x = R(-9, 9); o.y = R(-6, 6); o.z = R(-55, 8); o.s = R(0.5, 1.1); o.b = R(0.4, 1); }, '#ffffff', 22);
  scene.add(stars, dust, sparks);

  /* ---------- layout: keyframes per section ---------- */
  let K = [], STEP = 9, END = -46, mobile = false;
  function layout() {
    const mob = mobile = camera.aspect < 0.85;
    STEP = mob ? 14 : 9; END = -STEP * 5 - 1;
    mark.position.set(mob ? 0 : 1.6, mob ? 2.1 : 0.15, 0);
    mark.scale.setScalar(mob ? 0.95 : 1.25);
    K = [{ p: new THREE.Vector3(mob ? 0 : 0.3, mob ? -0.3 : 0, mob ? 12 : 9), t: new THREE.Vector3(mob ? 0 : 0.3, mob ? 0.2 : 0, 0) }];
    screens.forEach((g, i) => {
      const k = i + 1, s = k % 2 ? 1 : -1, z = -STEP * k;
      g.userData.base = new THREE.Vector3(mob ? 0 : s * 1.45, mob ? 1.05 : 0, z);
      g.userData.ry = mob ? 0 : -s * 0.22;
      g.position.copy(g.userData.base);
      K.push({ p: new THREE.Vector3(mob ? 0 : s * 0.3, mob ? 0.5 : 0.1, z + (mob ? 9.6 : 7.2)), t: new THREE.Vector3(mob ? 0 : s * 0.7, mob ? 0.5 : 0, z) });
    });
    markEnd.position.set(0, mob ? 2.4 : 1.8, END);
    markEnd.scale.setScalar(mob ? 0.85 : 0.95);
    K.push({ p: new THREE.Vector3(0, mob ? 0.4 : 0.3, END + (mob ? 13 : 10)), t: new THREE.Vector3(0, mob ? 0.5 : 0.4, END) });
  }
  layout();

  const sections = Array.from(document.querySelectorAll('[data-ch]'));
  function progress() {
    const mid = scrollY + innerHeight * 0.5;
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i], top = s.offsetTop, h = s.offsetHeight;
      if (mid < top + h || i === sections.length - 1) return THREE.MathUtils.clamp(i + (mid - top) / h - 0.5, 0, K.length);
    }
    return 0;
  }
  const ease = x => { x = THREE.MathUtils.clamp((x - 0.12) / 0.76, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const goalP = new THREE.Vector3(), goalT = new THREE.Vector3();
  function goal(p) {
    const i = Math.min(Math.floor(p), K.length - 2), f = ease(p - i);
    goalP.lerpVectors(K[i].p, K[i + 1].p, f); goalT.lerpVectors(K[i].t, K[i + 1].t, f);
    // past the last keyframe (footer on phones): let the scene drift up and away
    const over = Math.max(0, p - (K.length - 1)) * (mobile ? 9 : 0);
    goalP.y -= over; goalT.y -= over;
  }
  goal(progress());
  const camP = goalP.clone(), camT = goalT.clone();
  camera.position.copy(camP); camera.lookAt(camT);

  /* ---------- input / resize ---------- */
  const mouse = new THREE.Vector2(), mouseS = new THREE.Vector2();
  if (matchMedia('(pointer: fine)').matches && !still) {
    addEventListener('pointermove', e => mouse.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1), { passive: true });
  }
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight);
    layout();
  });

  /* ---------- loop ---------- */
  const coords = document.getElementById('coords');
  const clock = new THREE.Clock();
  let frame = 0, t = 0;
  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!still) t += dt;
    shared.uTime.value = t;
    const p = progress();
    goal(p);
    const k = still ? 1 : 1 - Math.exp(-dt * 3.2);
    camP.lerp(goalP, k); camT.lerp(goalT, k);
    mouseS.lerp(mouse, 1 - Math.exp(-dt * 2.5));
    camera.position.set(camP.x + mouseS.x * 0.3, camP.y - mouseS.y * 0.18, camP.z);
    camera.lookAt(camT);
    camera.updateMatrixWorld();
    lightView.copy(LIGHT).transformDirection(camera.matrixWorldInverse);

    const fades = [1 - THREE.MathUtils.smoothstep(p, 0.45, 1.0), THREE.MathUtils.smoothstep(p, 4.3, 4.85)];
    [mark, markEnd].forEach((m, mi) => {
      const f = fades[mi]; m.visible = f > 0.001;
      m.userData.mu.uFade.value = f; m.userData.ring.material.uniforms.uFade.value = f; m.userData.edge.material.opacity = 0.55 * f;
      m.userData.planet.rotation.y = t * 0.04;
      m.userData.ring.rotation.z = t * 0.025;
      m.rotation.y = mouseS.x * 0.12; m.rotation.x = mouseS.y * 0.06;
    });
    screens.forEach((g, i) => {
      const d = g.userData, b = d.base;
      const target = still ? 1 : 1 - THREE.MathUtils.smoothstep(Math.abs(p - (i + 1)), 0.35, 0.95);
      d.rev += (target - d.rev) * (1 - Math.exp(-dt * (target > d.rev ? 2.2 : 4)));
      d.u.uReveal.value = d.rev;
      g.visible = d.rev > 0.004;
      d.gu.uK.value = d.rev * 0.22;
      d.br.material.opacity = d.rev * 0.7;
      g.position.y = b.y + Math.sin(t * 0.7 + d.phase) * 0.06;
      g.rotation.y = d.ry + Math.sin(t * 0.35 + d.phase) * 0.06 + mouseS.x * 0.12;
      g.rotation.x = Math.sin(t * 0.3 + d.phase) * 0.03 + mouseS.y * 0.05;
    });
    if (!still) {
      const a = dust.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) { let y = a.getY(i) + dt * 0.06; if (y > 4.5) y = -4.5; a.setY(i, y); }
      a.needsUpdate = true;
      stars.rotation.z = t * 0.003;
    }
    composer.render();
    if (coords && ++frame % 6 === 0) {
      const c = camera.position;
      coords.textContent = `X ${c.x.toFixed(2)} Y ${c.y.toFixed(2)} Z ${c.z.toFixed(2)}`;
    }
  }

  let ready = false;
  manager.onLoad = () => {
    if (ready) return; ready = true;
    renderer.compile(scene, camera);
    tick();
    renderer.setAnimationLoop(tick);
    emit('fazo:ready');
  };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); renderer.setAnimationLoop(null); fail(); });
}

if (renderer) start();
