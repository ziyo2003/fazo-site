/* Fazo — deep-space scroll journey.
   Real NASA models (public domain, nasa/NASA-3D-Resources), NASA planet maps,
   glowing particle logo, warp intro, bloom + film FX. */
import * as THREE from 'three';
import { GLTFLoader } from '/assets/js/vendor/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from '/assets/js/vendor/jsm/loaders/DRACOLoader.js';
import { EffectComposer } from '/assets/js/vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '/assets/js/vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '/assets/js/vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '/assets/js/vendor/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from '/assets/js/vendor/jsm/postprocessing/ShaderPass.js';

const html = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const emit = (n, d) => dispatchEvent(new CustomEvent(n, { detail: d }));
function fail() { html.classList.add('no-webgl'); emit('fazo:fail'); }

/* ---------- shaders ---------- */
const STAR_VS = /* glsl */`
attribute float aR; uniform float uTime; uniform float uPx;
varying float vA; varying float vR;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv;
  float tw=.55+.45*sin(uTime*(.5+aR*2.3)+aR*91.);
  gl_PointSize=uPx*(.45+pow(aR,10.)*2.2);
  vA=(.85+.15*tw)*(.15+.85*pow(aR,3.)); vR=aR;
}`;
const STAR_FS = /* glsl */`
varying float vA; varying float vR;
void main(){
  float d=length(gl_PointCoord-.5); float a=smoothstep(.5,0.,d); a*=a;
  vec3 c=mix(vec3(.85,.9,1.),vec3(1.,.95,.88),fract(vR*7.));
  gl_FragColor=vec4(c,a*vA);
}`;
const WARP_VS = /* glsl */`
attribute float aR; attribute float aEnd; uniform float uWarp;
varying float vA;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  mv.z-=aEnd*uWarp*(3.+aR*9.);
  gl_Position=projectionMatrix*mv;
  vA=(1.-aEnd*.85)*uWarp*(.4+.6*aR);
}`;
const WARP_FS = /* glsl */`
varying float vA;
void main(){ gl_FragColor=vec4(vec3(.75,.85,1.)*1.6,vA); }`;
const GLOW_VS = /* glsl */`
attribute vec3 aB; attribute float aR;
uniform float uMix; uniform float uTime; uniform float uSize; uniform float uScale; uniform vec3 uMouse; uniform float uPush; uniform float uFlow;
varying float vA;
vec3 flow(vec3 p, float t){
  return vec3(sin(p.y*2.7+t*.9)+sin(p.z*3.1-t*.6), sin(p.z*2.3+t*.7)+sin(p.x*2.9+t*.8), sin(p.x*2.1-t*.5)+sin(p.y*3.3+t*.4));
}
void main(){
  float m=smoothstep(0.,1.,clamp(uMix*1.5-aR*.5,0.,1.));
  vec3 base=mix(position,aB,m);
  vec3 p=base;
  p+=normalize(vec3(sin(aR*91.7),cos(aR*47.3),sin(aR*13.1+1.)))*sin(m*3.14159)*.7;
  // breathing + slow internal currents
  p*=1.+sin(uTime*.8)*.012;
  p+=flow(base*1.3+aR*.5,uTime*.6)*.022*uFlow;
  // ~18% of particles peel off, drift away on the current and fade, then re-form
  float shed=step(.82,fract(aR*7.31));
  float ph=fract(uTime*(.05+fract(aR*13.7)*.08)+aR*5.3);
  vec3 dir=normalize(vec3(base.xy*.9+vec2(sin(aR*40.),cos(aR*33.))*.6, (fract(aR*3.7)-.5)*1.6)+1e-4);
  p+=shed*(dir*ph*1.6+flow(base+ph*2.,uTime*.4)*ph*.35)*uFlow;
  float fade=mix(1.,1.-smoothstep(.35,1.,ph),shed);
  // cursor push
  vec2 dm=p.xy-uMouse.xy; float rr=dot(dm,dm);
  float f=exp(-rr/.28)*uPush;
  p.xy+=normalize(dm+1e-4)*f*(.55+aR*.5);
  p.z+=f*(aR-.5)*1.4;
  vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
  float tw=.55+.45*sin(uTime*(1.5+aR*3.)+aR*60.);
  gl_PointSize=uSize*(.45+aR*.9)*uScale/-mv.z*(1.+f*.6)*mix(1.,.7,shed*ph);
  vA=tw*fade*(1.+f*.8)*(.75+.25*clamp(p.z*1.5+.5,0.,1.));
}`;
const GLOW_FS = /* glsl */`
uniform vec3 uColor; uniform float uOpacity; varying float vA;
void main(){
  float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.05,d);
  gl_FragColor=vec4(uColor,a*a*uOpacity*vA);
}`;
const ATM_VS = /* glsl */`
varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main(){
  vec4 mv=modelViewMatrix*vec4(position,1.);
  vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz);
  vW=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*mv;
}`;
const ATM_FS = /* glsl */`
uniform vec3 uColor; uniform vec3 uSun; uniform float uPow; uniform float uAmt;
varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main(){
  float f=pow(1.-max(dot(vN,vV),0.),uPow);
  float lit=smoothstep(-.35,.6,dot(vW,uSun))*.9+.1;
  gl_FragColor=vec4(uColor*f*lit*uAmt,1.);
}`;
const SCREEN_VS = /* glsl */`
varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const SCREEN_FS = /* glsl */`
uniform sampler2D map; uniform float uReveal; uniform float uTime; uniform float uAspect;
varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float sdRound(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec2 p=(vUv-.5)*vec2(uAspect,1.);
  float d=sdRound(p,vec2(uAspect*.5,.5),.055);
  if(d>0.) discard;
  float m=(1.-vUv.y)-(uReveal*1.15-.08);
  if(m>0.) discard;
  vec3 col=texture2D(map,vUv).rgb;
  col*=1.-smoothstep(-.04,0.,m)*.6;
  col=mix(col,vec3(.035),smoothstep(-.012,-.008,d));
  col=mix(col,vec3(.35),smoothstep(-.002,0.,d)*.6);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;
const FX = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uWarp: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: /* glsl */`
  uniform sampler2D tDiffuse; uniform float uTime; uniform float uWarp; uniform vec2 uRes; varying vec2 vUv;
  void main(){
    vec2 c=vUv-.5; float ca=uWarp*.012;
    vec3 col=vec3(texture2D(tDiffuse,vUv+c*ca).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-c*ca).b);
    col*=mix(.7,1.,smoothstep(.95,.3,length(c*vec2(1.,.85))));
    float n=fract(sin(dot(floor(vUv*uRes)+fract(uTime)*97.,vec2(12.9898,78.233)))*43758.5453);
    col+=(n-.5)*.012;
    gl_FragColor=vec4(col,1.);
  }`
};

const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) { fail(); }

function start() {
  const small = Math.min(innerWidth, innerHeight) < 700;
  const DPR = Math.min(devicePixelRatio || 1, small ? 1.3 : 1.75);
  renderer.setPixelRatio(DPR);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#000000');
  const pmrem = new THREE.PMREMGenerator(renderer);

  const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 400);
  const SUN = new THREE.Vector3(6, 3.5, 4).normalize();
  const sun = new THREE.DirectionalLight(0xfff6ee, 4.2); sun.position.copy(SUN).multiplyScalar(10); scene.add(sun, sun.target);
  // soft self-shadowing on the craft and phones; the shadow box follows the active chapter
  renderer.shadowMap.enabled = !small; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.castShadow = true; sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 40 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  // environment for reflections: black space, a blinding sun, faint blue earthshine from below, a dim grey haze
  {
    const env = new THREE.Scene(); env.background = new THREE.Color(0x000000);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(4, 24, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.96, 0.9).multiplyScalar(40) }));
    ball.position.copy(SUN).multiplyScalar(40); env.add(ball);
    const shine = new THREE.Mesh(new THREE.SphereGeometry(45, 48, 24, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.09, 0.18), side: THREE.BackSide }));
    const haze = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.012, 0.016), side: THREE.BackSide }));
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.36, 0.4), side: THREE.DoubleSide }));
    panel.position.set(-20, 14, 18); panel.lookAt(0, 0, 0); env.add(shine, haze, panel);
    scene.environment = pmrem.fromScene(env, 0.02).texture;
  }
  const rim = new THREE.DirectionalLight(0x9fb0d0, 0.35); rim.position.set(-6, 2, -6); scene.add(rim);
  scene.add(new THREE.HemisphereLight(0x8090b0, 0x000000, 0.12));

  const manager = new THREE.LoadingManager();
  manager.onProgress = (_u, l, t) => emit('fazo:progress', l / t);
  const texLoader = new THREE.TextureLoader(manager);
  const draco = new DRACOLoader(manager); draco.setDecoderPath('/assets/js/vendor/jsm/libs/draco/gltf/'); draco.setDecoderConfig({ type: 'wasm' });
  const gltf = new GLTFLoader(manager); gltf.setDRACOLoader(draco);
  const tex = (src, srgb = true) => { const t = texLoader.load(src); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };

  const uTime = { value: 0 };
  const uScale = { value: 1 };

  /* ---------- helpers ---------- */
  function model(url, size, rot = [0, 0, 0], env = 1) {
    const holder = new THREE.Group(), pivot = new THREE.Group();
    pivot.rotation.set(...rot); holder.add(pivot);
    gltf.load(url, g => {
      const o = g.scene, b = new THREE.Box3().setFromObject(o);
      const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      const k = size / Math.max(s.x, s.y, s.z);
      o.scale.setScalar(k); o.position.copy(c).multiplyScalar(-k);
      o.traverse(m => {
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        (Array.isArray(m.material) ? m.material : [m.material]).forEach(mt => {
          mt.envMapIntensity = env; if (mt.map) mt.map.anisotropy = 8;
          if (!mt.color || mt.userData.tuned) return; mt.userData.tuned = true;
          const c = mt.color.getHSL({});
          if (!mt.map && c.s > 0.3 && c.h > 0.05 && c.h < 0.17 && c.l > 0.2) {          // gold MLI foil
            mt.metalness = 1; mt.roughness = 0.28; mt.color.setHSL(0.115, 0.7, 0.52);
          } else if (!mt.map && c.l < 0.25 && c.h > 0.5 && c.h < 0.78 && c.s > 0.15) { // solar cells
            mt.metalness = 0.6; mt.roughness = 0.2;
          } else if (!mt.map && c.s < 0.12 && c.l > 0.4 && c.l < 0.85) {             // silver / aluminium
            mt.metalness = 0.85; mt.roughness = 0.38;
          } else {                                                                      // paint, white blankets
            mt.metalness = Math.min(mt.metalness ?? 0, 0.2); mt.roughness = Math.max(mt.roughness ?? 0.6, 0.55);
            if (c.l > 0.85) mt.color.multiplyScalar(0.82);
          }
        });
      });
      pivot.add(o);
    }, undefined, e => console.warn('model', url, e));
    return holder;
  }
  function planet(map, r, tint, atm, amt = 1.4) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(r, 128, 96), new THREE.MeshStandardMaterial({ map, color: tint, roughness: 0.95, metalness: 0, envMapIntensity: 0.05 }));
    const shell = new THREE.Mesh(new THREE.SphereGeometry(r * 1.035, 96, 64), new THREE.ShaderMaterial({
      vertexShader: ATM_VS, fragmentShader: ATM_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      uniforms: { uColor: { value: new THREE.Color(atm) }, uSun: { value: SUN }, uPow: { value: 3.2 }, uAmt: { value: amt } }
    }));
    g.add(body, shell); g.userData.body = body; g.userData.shell = shell;
    return g;
  }
  function glowMat(size, color, opacity = 1) {
    return new THREE.ShaderMaterial({
      vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime, uScale, uFlow: { value: still ? 0 : 1 }, uMouse: { value: new THREE.Vector3(99, 99, 0) }, uPush: { value: 0 }, uMix: { value: 0 }, uSize: { value: size }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } }
    });
  }
  function glowPoints(A, B, size, color, opacity) {
    const n = A.length / 3, g = new THREE.BufferGeometry(), r = new Float32Array(n);
    for (let i = 0; i < n; i++) r[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(A, 3));
    g.setAttribute('aB', new THREE.BufferAttribute(B || A.slice(), 3));
    g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
    const p = new THREE.Points(g, glowMat(size, color, opacity)); p.frustumCulled = false;
    return p;
  }
  function iconPoints(draw, n, size = 2.6, thick = 0.5) {
    const S = 220, c = document.createElement('canvas'), b = document.createElement('canvas');
    c.width = c.height = b.width = b.height = S;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.strokeStyle = '#fff'; x.lineJoin = x.lineCap = 'round';
    x.save(); x.scale(S / 24, S / 24); draw(x); x.restore();
    const y = b.getContext('2d'); y.filter = 'blur(9px)'; y.drawImage(c, 0, 0);
    const A = x.getImageData(0, 0, S, S).data, Bl = y.getImageData(0, 0, S, S).data, fill = [];
    for (let i = 0; i < S * S; i++) if (A[i * 4 + 3] > 140) fill.push(i);
    const out = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const i = fill[(Math.random() * fill.length) | 0], px = i % S + Math.random(), py = Math.floor(i / S) + Math.random();
      const t = Math.min(1, Bl[i * 4 + 3] / 255 * 1.4);
      const z = (Math.random() < 0.5 ? -1 : 1) * thick * Math.sqrt(t) * Math.random();
      out.set([(px / S - 0.5) * size, -(py / S - 0.5) * size, z], k * 3);
    }
    return out;
  }

  /* ---------- sky: stars, warp streaks, nebula ---------- */
  const sky = new THREE.Group(); scene.add(sky);
  const starMat = new THREE.ShaderMaterial({ vertexShader: STAR_VS, fragmentShader: STAR_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime, uPx: { value: DPR * 2.6 } } });
  {
    const n = small ? 2600 : 5200, a = new Float32Array(n * 3), r = new Float32Array(n), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(120 + Math.random() * 150);
      a.set([v.x, v.y, v.z], i * 3); r[i] = Math.random();
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
    const p = new THREE.Points(g, starMat); p.frustumCulled = false; sky.add(p);
  }
  const warpMat = new THREE.ShaderMaterial({ vertexShader: WARP_VS, fragmentShader: WARP_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uWarp: { value: 0 } } });
  const warpLines = (() => {
    const n = small ? 500 : 1000, a = new Float32Array(n * 6), r = new Float32Array(n * 2), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2, rad = 2 + Math.pow(Math.random(), 0.6) * 22, z = -6 - Math.random() * 70, k = Math.random();
      const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
      a.set([x, y, z, x, y, z], i * 6); r[i * 2] = r[i * 2 + 1] = k; e[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1)); g.setAttribute('aEnd', new THREE.BufferAttribute(e, 1));
    const l = new THREE.LineSegments(g, warpMat); l.frustumCulled = false; return l;
  })();
  scene.add(warpLines);
  // the Sun: a hot core with a soft halo, far along the light direction
  const sunTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.06, 'rgba(255,250,240,1)'); g.addColorStop(0.12, 'rgba(255,236,210,.35)');
    g.addColorStop(0.35, 'rgba(255,220,190,.06)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  sunSprite.position.copy(SUN).multiplyScalar(110); sunSprite.scale.setScalar(60); sky.add(sunSprite);

  /* ---------- textures & models ---------- */
  const SFX = small ? '-2k' : '';
  const T = { jup: tex('/assets/img/planets/jupiter.jpg'), mars: tex(`/assets/img/planets/mars${SFX}.jpg`), earth: tex(`/assets/img/planets/earth${SFX}.jpg`), clouds: tex(`/assets/img/planets/earth-clouds${small ? '-1k' : ''}.jpg`, false) };
  const SHOTS = ['/assets/img/screen-chat.jpg', '/assets/img/screen-feed.jpg', '/assets/img/screen-study.jpg', '/assets/img/screen-profile.jpg'].map(s => tex(s));
  const MODELS = [
    ['/assets/models/tdrs.glb', 3.6, [0.25, -0.5, 0.1]],
    ['/assets/models/hubble.glb', 3.4, [0.2, 0.4, 1.05]],
    ['/assets/models/webb.glb', 3.5, [0.35, -0.6, 0.12]],
    ['/assets/models/voyager.glb', 3.4, [0.3, -0.5, 0.5]]
  ];

  /* ---------- intro: Earth with clouds and a Saturn-like ring ---------- */
  const anchors = [];
  const intro = new THREE.Group();
  const fz = planet(T.earth, 1.35, 0xffffff, '#5fa2ff', 1.25);
  fz.userData.body.material.roughness = 0.75;
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.35 * 1.012, 128, 96),
    new THREE.MeshStandardMaterial({ color: 0xffffff, alphaMap: T.clouds, transparent: true, opacity: 0.95, roughness: 1, metalness: 0, depthWrite: false, envMapIntensity: 0 }));
  fz.add(clouds);
  const RING = new THREE.Euler(-1.15, 0, -0.55);
  const ring = new THREE.Group(); ring.rotation.copy(RING);
  {
    // banded ring texture (radial), lit by the sun, casting no glow
    const c = document.createElement('canvas'); c.width = 512; c.height = 4; const x = c.getContext('2d');
    for (let i = 0; i < 512; i++) {
      const r = i / 511, band = 0.55 + 0.45 * Math.sin(r * 61) * Math.sin(r * 17 + 1) + (Math.random() - 0.5) * 0.25;
      const gap = (r > 0.62 && r < 0.66) ? 0.08 : 1, edge = Math.min(1, r * 12, (1 - r) * 8);
      const a = Math.max(0, Math.min(1, band)) * gap * edge * 0.85, v = 200 + band * 40;
      x.fillStyle = `rgba(${v | 0},${(v * 0.93) | 0},${(v * 0.82) | 0},${a.toFixed(3)})`; x.fillRect(i, 0, 1, 4);
    }
    const rt = new THREE.CanvasTexture(c); rt.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.RingGeometry(1.75, 2.95, 256, 1), pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getY(i)); uv.setXY(i, (r - 1.75) / 1.2, 0.5); }
    const rm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: rt, emissiveMap: rt, emissive: 0xffffff, emissiveIntensity: 0.12, transparent: true, side: THREE.DoubleSide, roughness: 1, metalness: 0, depthWrite: false, envMapIntensity: 0 }));
    ring.add(rm);
  }
  intro.add(fz, ring);

  /* ---------- Earth hover: turn to Uzbekistan, part the clouds, draw a city constellation ---------- */
  const R_E = 1.35;
  const latLon = (lat, lon, r) => {
    const phi = (lon + 180) / 360 * Math.PI * 2, th = (90 - lat) / 180 * Math.PI;
    return new THREE.Vector3(-r * Math.cos(phi) * Math.sin(th), r * Math.cos(th), r * Math.sin(phi) * Math.sin(th));
  };
  // name, lat, lon, label offset in px (fanned out so the constellation is readable)
  const CITIES = [['BUXORO', 39.77, 64.42, -150, 40], ['SAMARQAND', 39.65, 66.96, -110, -60], ['TOSHKENT', 41.31, 69.24, -40, -130], ['NAMANGAN', 41.0, 71.67, 70, -110], ['ANDIJON', 40.78, 72.34, 150, -30], ["FARG'ONA", 40.39, 71.78, 120, 70], ["QO'QON", 40.53, 70.94, 10, 110]];
  const PATH = [0, 1, 2, 3, 4, 5, 6, 1];
  const cityPts = CITIES.map(c => latLon(c[1], c[2], R_E * 1.004));
  const UZ = latLon(40.6, 68.5, 1), uzAng = Math.atan2(UZ.x, UZ.z);
  const geo = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  geo.setAttribute('id', 'geo'); geo.setAttribute('aria-hidden', 'true');
  geo.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:3;pointer-events:none;overflow:visible;opacity:0';
  const geoLine = document.createElementNS(geo.namespaceURI, 'polyline');
  geoLine.setAttribute('style', 'fill:none;stroke:rgba(255,255,255,.85);stroke-width:1');
  geo.appendChild(geoLine);
  const geoMarks = CITIES.map(c => {
    const g = document.createElementNS(geo.namespaceURI, 'g');
    g.innerHTML = '<path d="M-5 0H5M0 -5V5" stroke="#fff" stroke-width="1.2"/><text x="9" y="-9" fill="#fff" font-family="IBM Plex Mono,monospace" font-size="12" font-weight="600" letter-spacing=".06em">' + c[0] + '</text>';
    const lead = document.createElementNS(geo.namespaceURI, 'line'), dot = document.createElementNS(geo.namespaceURI, 'circle');
    lead.setAttribute('style', 'stroke:rgba(255,255,255,.4);stroke-width:1;stroke-dasharray:2 3'); dot.setAttribute('r', '2.2'); dot.setAttribute('fill', '#fff');
    geo.appendChild(lead); geo.appendChild(dot); geo.appendChild(g); return { g, lead, dot };
  });
  document.body.appendChild(geo);
  let introBase = 1, hover = 0, hoverT = 0, spin = 0, bodyRX = 0, touchHold = 0;
  const geoV = new THREE.Vector3(), camDir = new THREE.Vector3();
  scene.add(intro);
  anchors[0] = { group: intro, planet: fz };

  /* ---------- features: NASA craft + holographic app screen ---------- */
  const SW = 1.18, SH = SW * 1347 / 620;
  const screenGeo = new THREE.PlaneGeometry(SW, SH);
  const rrect = (w, h, r) => {
    const sh = new THREE.Shape(), x = -w / 2, y = -h / 2;
    sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r);
    sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r);
    sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
    return sh;
  };
  // iPhone 15 Pro-like body in natural titanium
  const PW = SW + 0.08, PH = SH + 0.08, PD = 0.09, PR = 0.2, BEV = 0.018;
  const titanium = new THREE.MeshPhysicalMaterial({ color: 0xb9b6ae, metalness: 1, roughness: 0.3, envMapIntensity: 1.4 });
  const frontGlass = new THREE.MeshPhysicalMaterial({ color: 0x020203, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.2 });
  const backGlass = new THREE.MeshPhysicalMaterial({ color: 0xa9a69e, metalness: 0.2, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 1 });
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x050608, metalness: 0.2, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.4 });
  const blackMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const phoneGeo = {
    body: new THREE.ExtrudeGeometry(rrect(PW - BEV * 2, PH - BEV * 2, PR - BEV), { depth: PD - BEV * 2, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 6, curveSegments: 32 }),
    front: new THREE.ShapeGeometry(rrect(PW - 0.035, PH - 0.035, PR - 0.02), 32),
    back: new THREE.ShapeGeometry(rrect(PW - 0.04, PH - 0.04, PR - 0.02), 32),
    island: new THREE.ShapeGeometry(rrect(SW * 0.3, SH * 0.036, SH * 0.018), 16),
    bump: new THREE.ExtrudeGeometry(rrect(PW * 0.44, PW * 0.44, 0.1), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3, curveSegments: 16 }),
    lens: new THREE.CylinderGeometry(0.075, 0.08, 0.035, 40),
    ringL: new THREE.TorusGeometry(0.08, 0.01, 10, 40),
    btn: new THREE.BoxGeometry(0.014, 0.2, 0.03)
  };
  phoneGeo.body.translate(0, 0, -(PD - BEV * 2) / 2);
  function iphone(screen) {
    const ph = new THREE.Group();
    const body = new THREE.Mesh(phoneGeo.body, titanium);
    const front = new THREE.Mesh(phoneGeo.front, frontGlass); front.position.z = PD / 2 + 0.0008;
    const back = new THREE.Mesh(phoneGeo.back, backGlass); back.position.z = -PD / 2 - 0.0008; back.rotation.y = Math.PI;
    screen.position.z = PD / 2 + 0.002;
    const island = new THREE.Mesh(phoneGeo.island, blackMat); island.position.set(0, SH / 2 - SH * 0.032, PD / 2 + 0.003);
    const bump = new THREE.Mesh(phoneGeo.bump, backGlass); bump.rotation.y = Math.PI;
    const bx = PW / 2 - PW * 0.27, by = PH / 2 - PW * 0.27; bump.position.set(bx, by, -PD / 2);
    ph.add(body, front, back, screen, island, bump);
    [[-0.09, 0.09], [0.09, 0.0], [-0.09, -0.09]].forEach(([dx, dy], j) => {
      const l = new THREE.Mesh(phoneGeo.lens, lensMat); l.rotation.x = Math.PI / 2;
      l.position.set(bx + (j === 1 ? 0.07 : -0.05), by + dy * 1.15, -PD / 2 - 0.035);
      const ring = new THREE.Mesh(phoneGeo.ringL, titanium); ring.position.copy(l.position); ring.position.z -= 0.018;
      ph.add(l, ring);
    });
    [[PW / 2, 0.45, 0.32], [-PW / 2, 0.62, 0.12], [-PW / 2, 0.4, 0.2], [-PW / 2, 0.15, 0.2]].forEach(([x, y, h]) => {
      const b = new THREE.Mesh(phoneGeo.btn, titanium); b.scale.y = h / 0.2; b.position.set(x + Math.sign(x) * 0.004, y * PH / 2, 0); ph.add(b);
    });
    ph.traverse(o => { if (o.isMesh && o !== screen && o !== island) { o.castShadow = true; o.receiveShadow = true; } });
    return ph;
  }
  const features = MODELS.map(([url, size, rot], i) => {
    const g = new THREE.Group();
    const u = { map: { value: SHOTS[i] }, uReveal: { value: still ? 1 : 0 }, uTime, uAspect: { value: SW / SH } };
    const screen = new THREE.Mesh(screenGeo, new THREE.ShaderMaterial({ vertexShader: SCREEN_VS, fragmentShader: SCREEN_FS, uniforms: u, transparent: true }));
    const sGroup = new THREE.Group(); sGroup.add(iphone(screen));
    const craft = model(url, size, rot, i === 2 ? 0.6 : 1);
    g.add(sGroup, craft);
    g.userData = { phase: i * 1.7, u, rev: still ? 1 : 0, screen: sGroup, craft };
    scene.add(g);
    anchors[i + 1] = { group: g, screen: sGroup, model: craft };
    return g;
  });

  /* ---------- background bodies ---------- */
  const jupiter = planet(T.jup, 5, 0xffffff, '#d8c4a0', 0.5);
  jupiter.position.set(34, -8, -42); jupiter.rotation.z = 0.05; scene.add(jupiter);

  /* ---------- finale: Mars horizon, rocket, glowing store logo ---------- */
  const finale = new THREE.Group();
  const mars = planet(T.mars, 14, 0xffffff, '#e0a080', 0.6); mars.position.set(0, -17.2, -9); mars.rotation.set(0.3, 0, 0.1);
  const rocket = model('/assets/models/saturn-v.glb', 3.1, [0, 0, 0], 0.8);
  const PLAY = 'M3.6 1.8c-.3.3-.4.7-.4 1.3v17.8c0 .5.1.9.4 1.2l10-10.1zm13.4 13.6-3.4-3.4L17 8.6l4 2.3c1.1.6 1.1 1.7 0 2.3zM17 15.4 13.6 12 3.6 22.1c.4.4 1 .4 1.7 0zM17 8.6 5.3 1.9c-.7-.4-1.3-.4-1.7 0l10 10.1z';
  const APPLE = 'M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.5 1.3-.1 1.7-.8 3.3-.8 1.5 0 1.9.8 3.3.8 1.4 0 2.3-1.2 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.6-1-2.5-4Zm-2.5-7.6c.7-.9 1.2-2 1-3.2-1 .1-2.2.7-3 1.5-.6.7-1.2 1.9-1 3.1 1.1.1 2.3-.6 3-1.4Z';
  const NP = small ? 12000 : 26000;
  const SHAPES = [
    iconPoints(x => x.fill(new Path2D(PLAY)), NP),
    iconPoints(x => { x.translate(0.4, 0); x.fill(new Path2D(APPLE)); }, NP),
    iconPoints(x => { x.font = '700 21px "Unbounded", "Helvetica Neue", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('@', 12, 12.5); }, NP),
    iconPoints(x => { x.lineWidth = 2.4; x.beginPath(); x.roundRect(2.5, 5, 19, 14, 2.2); x.stroke(); x.beginPath(); x.moveTo(3.6, 6.4); x.lineTo(12, 13); x.lineTo(20.4, 6.4); x.stroke(); }, NP)
  ];
  const store = glowPoints(SHAPES[0].slice(), SHAPES[0].slice(), 0.017, '#f2f4f8', 0.9);
  store.position.y = 0.9;
  finale.add(mars, rocket, store);
  scene.add(finale);
  anchors[5] = { group: finale };
  let storeTo = 0, storeMix = 1;
  addEventListener('fazo:store', e => {
    const i = e.detail | 0; if (i === storeTo) return;
    const ga = store.geometry.attributes;
    ga.position.array.set(SHAPES[storeTo]); ga.position.needsUpdate = true;
    ga.aB.array.set(SHAPES[i]); ga.aB.needsUpdate = true;
    storeTo = i; storeMix = still ? 1 : 0;
  });
  if (window.fazoStore) dispatchEvent(new CustomEvent('fazo:store', { detail: window.fazoStore }));

  /* ---------- post FX ---------- */
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(DPR); composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight).multiplyScalar(small ? 0.5 : 1), 0.4, 0.4, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const fx = new ShaderPass(FX); composer.addPass(fx);
  fx.uniforms.uRes.value.set(innerWidth * DPR, innerHeight * DPR);

  /* ---------- layout ---------- */
  let K = [], STEP = 12, END = -61, mobile = false;
  function layout() {
    const mob = mobile = camera.aspect < 0.85;
    STEP = mob ? 14 : 12; END = -STEP * 5 - 1;
    intro.position.set(mob ? 0 : 1.8, mob ? 1.55 : 0.25, 0);
    introBase = mob ? 0.78 : 1; intro.scale.setScalar(introBase);
    K = [{ p: new THREE.Vector3(mob ? 0 : 0.2, mob ? 0.1 : 0, mob ? 11 : 8.6), t: new THREE.Vector3(mob ? 0 : 0.5, mob ? 0.55 : 0, 0) }];
    features.forEach((g, i) => {
      const k = i + 1, s = mob ? 1 : (k % 2 ? 1 : -1), z = -STEP * k, d = g.userData;
      d.base = new THREE.Vector3(mob ? 0 : s * 1.5, mob ? 1.15 : 0, z);
      d.ry = mob ? 0 : -s * 0.12;
      d.screen.position.set(mob ? -0.45 : -s * 0.55, mob ? -0.15 : 0, 0.7);
      d.screen.rotation.y = mob ? 0.12 : s * 0.16;
      d.craft.position.set(mob ? 0.75 : s * 1.55, mob ? 1.0 : 0.35, mob ? -1.6 : -1.1);
      g.position.copy(d.base);
      g.scale.setScalar(mob ? 0.78 : 1);
      K.push({ p: new THREE.Vector3(mob ? 0 : s * 0.2, mob ? 0.5 : 0.1, z + (mob ? 10.6 : 8)), t: new THREE.Vector3(mob ? 0 : s * 0.55, mob ? 0.55 : 0, z) });
    });
    finale.position.set(0, mob ? 0.6 : 0.2, END);
    finale.scale.setScalar(mob ? 0.62 : 1);
    rocket.position.set(mob ? -2.4 : -5.6, mob ? -0.9 : -1.0, -3.6);
    K.push({ p: new THREE.Vector3(0, mob ? 2.3 : 1.1, END + (mob ? 13 : 9)), t: new THREE.Vector3(0, mob ? 2.0 : 0.35, END) });
    uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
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
  // no dead zones: the camera always moves while the page scrolls
  const ease = x => { x = THREE.MathUtils.clamp(x, 0, 1); const s3 = x * x * (3 - 2 * x); return mobile ? THREE.MathUtils.lerp(x, s3, 0.5) : s3; };
  const goalP = new THREE.Vector3(), goalT = new THREE.Vector3();
  function goal(p) {
    const i = Math.min(Math.floor(p), K.length - 2), f = ease(p - i);
    goalP.lerpVectors(K[i].p, K[i + 1].p, f); goalT.lerpVectors(K[i].t, K[i + 1].t, f);
    const over = Math.max(0, p - (K.length - 1)) * (mobile ? 1.2 : 0.8);
    goalP.y -= over; goalT.y -= over;
  }
  goal(progress());
  // before entering, the camera waits far back; entering = warp in
  const WARP_D = still ? 0 : 70;
  const camP = goalP.clone(), camT = goalT.clone();
  camP.z += WARP_D; camT.z += WARP_D;
  camera.position.copy(camP); camera.lookAt(camT);
  let entered = still;
  addEventListener('fazo:enter', () => { entered = true; });
  if (html.classList.contains('ready')) entered = true;

  /* ---------- tags pinned to 3D anchors ---------- */
  const svg = document.getElementById('tag-lines');
  const tags = Array.from(document.querySelectorAll('.tag')).map(el => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    svg.appendChild(line);
    const d = el.dataset;
    return { el, line, k: +d.k, on: d.on || 'group', a: new THREE.Vector3(+d.ax, +d.ay, +d.az), dx: +d.dx, dy: +d.dy };
  });
  const tmp = new THREE.Vector3();
  function placeTags(p, show) {
    const W = innerWidth, H = innerHeight;
    for (const t of tags) {
      let o = show ? 1 - THREE.MathUtils.clamp(Math.abs(p - t.k) * 2.6 - 0.15, 0, 1) : 0;
      if (o <= 0.01) { if (t.vis !== false) { t.el.style.opacity = 0; t.line.setAttribute('points', ''); t.vis = false; } continue; }
      t.vis = true;
      const s = t.k > 0 && !mobile && t.k % 2 === 0 ? -1 : 1;
      tmp.set(t.a.x * s, t.a.y, t.a.z); anchors[t.k][t.on].localToWorld(tmp); tmp.project(camera);
      const ax = (tmp.x * 0.5 + 0.5) * W, ay = (-tmp.y * 0.5 + 0.5) * H;
      const k = mobile ? 0.55 : 1, dx = t.dx * k * s, dy = t.dy * k;
      const w = t.el.offsetWidth, h = t.el.offsetHeight;
      const cx = ax + dx, cy = ay + dy;
      const left = Math.min(Math.max(dx < 0 ? cx - w : cx, 8), W - w - 8);
      t.el.style.transform = `translate(${left.toFixed(1)}px,${(cy - h).toFixed(1)}px)`;
      t.el.style.opacity = o.toFixed(3);
      const near = dx < 0 ? left + w : left, far = dx < 0 ? left : left + w;
      t.line.setAttribute('points', `${far.toFixed(1)},${cy.toFixed(1)} ${near.toFixed(1)},${cy.toFixed(1)} ${ax.toFixed(1)},${ay.toFixed(1)}`);
      t.line.style.opacity = o.toFixed(3);
    }
  }

  /* ---------- input / resize ---------- */
  const mouse = new THREE.Vector2(), mouseS = new THREE.Vector2();
  const fine = matchMedia('(pointer: fine)').matches;
  const ndc = new THREE.Vector2(9, 9), ray = new THREE.Raycaster(), plane = new THREE.Plane(), hit = new THREE.Vector3();
  let poke = 0;
  if (!still) {
    addEventListener('pointermove', e => {
      if (fine) mouse.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1);
      ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); poke = 1;
    }, { passive: true });
    addEventListener('pointerdown', e => { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); poke = 1.6; if (e.pointerType !== 'mouse') touchHold = 3.5; }, { passive: true });
  }
  // iOS/Android fire resize when the URL bar collapses mid-scroll; reallocating the
  // render targets then stalls the page. Ignore pure height jitter on touch screens.
  let lastW = innerWidth, lastH = innerHeight;
  addEventListener('resize', () => {
    if (!fine && innerWidth === lastW && Math.abs(innerHeight - lastH) < 180) return;
    lastW = innerWidth; lastH = innerHeight;
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setSize(innerWidth, innerHeight); bloom.resolution.set(innerWidth, innerHeight);
    fx.uniforms.uRes.value.set(innerWidth * DPR, innerHeight * DPR);
    layout();
  });

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  let t = 0, warp = 0, lastZ = camP.z, lastCh = -1;
  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!still) t += dt;
    uTime.value = t;
    const p = progress();
    goal(p);
    if (entered) {
      const k = still ? 1 : 1 - Math.exp(-dt * 2.2);
      camP.lerp(goalP, k); camT.lerp(goalT, k);
    }
    // warp streaks follow camera speed
    const speed = Math.abs(camP.z - lastZ) / Math.max(dt, 1e-3); lastZ = camP.z;
    const wt = THREE.MathUtils.clamp((speed - 2) / 40, 0, 1);
    warp += (wt - warp) * (1 - Math.exp(-dt * 6));
    warpMat.uniforms.uWarp.value = warp; fx.uniforms.uWarp.value = warp;
    warpLines.visible = warp > 0.01;

    mouseS.lerp(mouse, 1 - Math.exp(-dt * 2.5));
    camera.position.set(camP.x + mouseS.x * 0.3, camP.y - mouseS.y * 0.18, camP.z);
    camera.lookAt(camT);
    camera.updateMatrixWorld();
    sky.position.copy(camera.position);
    {
      const act = Math.max(0, Math.min(features.length + 1, Math.round(p)));
      const tg = act === 0 ? intro : act <= features.length ? features[act - 1] : finale;
      tg.getWorldPosition(sun.target.position);
      sun.position.copy(sun.target.position).addScaledVector(SUN, 15);
    }
    warpLines.position.copy(camera.position); warpLines.quaternion.copy(camera.quaternion);

    if (entered) {
      const ch = Math.round(p);
      if (ch !== lastCh) { if (lastCh >= 0) emit('fazo:chapter', ch); lastCh = ch; }
    }

    // only draw what is near the current chapter
    intro.visible = p < 1.7;
    features.forEach((g, i) => { g.visible = Math.abs(p - (i + 1)) < 0.98; });
    finale.visible = p > 4.1;

    // Earth hover
    if (intro.visible && entered && p < 0.7) {
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(fz.userData.body, false).length > 0;
      hoverT = hit && (fine || touchHold > 0) ? 1 : 0;
    } else hoverT = 0;
    touchHold = Math.max(0, touchHold - dt);
    if (hoverT && hover < 0.05 && window.fazoAudio) fazoAudio.blip(true);
    hover += (hoverT - hover) * (1 - Math.exp(-dt * (hoverT ? 3 : 2)));
    if ((hoverT === 1) !== (document.body.style.cursor === 'pointer')) document.body.style.cursor = hoverT ? 'pointer' : '';
    const body = fz.userData.body;
    spin += dt * 0.03 * (1 - hover);
    // face Uzbekistan toward the camera (camera sits a little left of the planet)
    camera.getWorldPosition(camDir); fz.worldToLocal(camDir);
    const faceAng = Math.atan2(camDir.x, camDir.z) - uzAng;
    let d = faceAng - spin; d = Math.atan2(Math.sin(d), Math.cos(d));
    body.rotation.y = spin + d * THREE.MathUtils.smoothstep(hover, 0, 1);
    bodyRX = THREE.MathUtils.lerp(0, 0.55, THREE.MathUtils.smoothstep(hover, 0, 1));
    body.rotation.x = bodyRX;
    clouds.material.opacity = 0.95 - 0.8 * hover;
    fz.userData.shell.material.uniforms.uAmt.value = 1.25 + 1.2 * hover;
    intro.scale.setScalar(introBase * (1 + 0.28 * THREE.MathUtils.smoothstep(hover, 0, 1)));
    // constellation overlay
    if (hover > 0.02) {
      const W = innerWidth, H = innerHeight, pts = [];
      body.updateMatrixWorld();
      const k = (mobile ? 0.55 : 1) * (0.6 + 0.4 * hover);
      cityPts.forEach((cp, i) => {
        geoV.copy(cp); body.localToWorld(geoV);
        geoV.project(camera);
        const x = (geoV.x * 0.5 + 0.5) * W, y = (-geoV.y * 0.5 + 0.5) * H;
        const nx = x + CITIES[i][3] * k, ny = y + CITIES[i][4] * k, m = geoMarks[i];
        pts[i] = [nx, ny];
        m.g.setAttribute('transform', `translate(${nx.toFixed(1)},${ny.toFixed(1)})`);
        m.dot.setAttribute('cx', x.toFixed(1)); m.dot.setAttribute('cy', y.toFixed(1));
        m.lead.setAttribute('x1', x.toFixed(1)); m.lead.setAttribute('y1', y.toFixed(1)); m.lead.setAttribute('x2', nx.toFixed(1)); m.lead.setAttribute('y2', ny.toFixed(1));
      });
      geoLine.setAttribute('points', PATH.map(i => pts[i].map(v => v.toFixed(1)).join(',')).join(' '));
      geo.style.opacity = THREE.MathUtils.smoothstep(hover, 0.45, 1).toFixed(3);
    } else if (geo.style.opacity !== '0') geo.style.opacity = '0';
    
    intro.rotation.y = Math.sin(t * 0.2) * 0.12 + mouseS.x * 0.15;
    intro.rotation.x = mouseS.y * 0.06;
    clouds.rotation.y = t * 0.012; clouds.rotation.x = bodyRX;

    features.forEach((g, i) => {
      const d = g.userData, b = d.base;
      const target = still ? 1 : 1 - THREE.MathUtils.smoothstep(Math.abs(p - (i + 1)), 0.35, 0.95);
      d.rev += (target - d.rev) * (1 - Math.exp(-dt * (target > d.rev ? 2.2 : 4)));
      d.u.uReveal.value = entered ? d.rev : 0;
      g.position.y = b.y + Math.sin(t * 0.6 + d.phase) * 0.06;
      g.rotation.y = d.ry + Math.sin(t * 0.3 + d.phase) * 0.05 + mouseS.x * 0.12;
      g.rotation.x = Math.sin(t * 0.25 + d.phase) * 0.03 + mouseS.y * 0.05;
      d.craft.rotation.y = t * 0.12 + d.phase;
      d.craft.rotation.z = Math.sin(t * 0.2 + d.phase) * 0.12;
    });

    jupiter.userData.body.rotation.y = t * 0.03;
    mars.userData.body.rotation.y = t * 0.02;
    storeMix = Math.min(1, storeMix + dt / 1.6);
    store.material.uniforms.uMix.value = storeMix;
    if (finale.visible) {
      store.updateMatrixWorld();
      plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(hit).negate(), store.getWorldPosition(new THREE.Vector3()));
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(plane, hit)) store.material.uniforms.uMouse.value.lerp(store.worldToLocal(hit), 1 - Math.exp(-dt * 10));
    }
    poke *= Math.exp(-dt * 0.9);
    const up = store.material.uniforms.uPush;
    up.value += (Math.min(poke, 1.2) - up.value) * (1 - Math.exp(-dt * 5));
    store.rotation.y = Math.sin(t * 0.4) * 0.3 + mouseS.x * 0.2;
    rocket.rotation.y = t * 0.1;

    fx.uniforms.uTime.value = t;
    composer.render();
    placeTags(p, entered && html.classList.contains('ready'));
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
