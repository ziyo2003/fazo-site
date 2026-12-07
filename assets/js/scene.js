// Fazo WebGL scene in a misty, icy look: frosted ice chunks (the intro one
// holds the Fazo mark made of particles, the feature ones carry app screens),
// drifting clouds, and a pedestal where store logos are built from particles
// and morph when the carousel changes. Scroll drives the camera through one
// keyframe per <section data-ch>; DOM tags are pinned to 3D anchors.
import * as THREE from 'three';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const html = document.documentElement;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const emit = (n, d) => dispatchEvent(new CustomEvent(n, { detail: d }));
function fail() { html.classList.add('no-webgl'); emit('fazo:fail'); }

/* ---------- small CPU noise (geometry only) ---------- */
function hash3(i, j, k) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (a, b, d) => hash3(xi + a, yi + b, zi + d);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v),
           L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}
function fbm3(x, y, z, o = 4) { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; } return s; }

/* rough, faceted ice chunk */
function iceGeometry(seed, detail = 2, rough = 0.34) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const r = 1 + rough * fbm3(v.x * 1.3 + seed, v.y * 1.3, v.z * 1.3 - seed) + 0.09 * fbm3(v.x * 4.2, v.y * 4.2 + seed, v.z * 4.2);
    p.setXYZ(i, v.x * r, v.y * r, v.z * r);
  }
  g.computeVertexNormals(); // non-indexed → flat facets
  return g;
}

/* frost normal + roughness maps from noise */
function frostMaps() {
  const S = 256, n = document.createElement('canvas'), r = document.createElement('canvas');
  n.width = n.height = r.width = r.height = S;
  const nx = n.getContext('2d'), rx = r.getContext('2d');
  const ni = nx.createImageData(S, S), ri = rx.createImageData(S, S), h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const a = x / S * Math.PI * 2, b = y / S * Math.PI * 2; // tileable via torus mapping
    h[y * S + x] = fbm3(Math.cos(a) * 3, Math.sin(a) * 3 + Math.cos(b) * 3, Math.sin(b) * 3, 5);
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, l = h[y * S + (x + S - 1) % S], rr = h[y * S + (x + 1) % S], u = h[((y + S - 1) % S) * S + x], d = h[((y + 1) % S) * S + x];
    const dx = (l - rr) * 3.2, dy = (u - d) * 3.2, inv = 1 / Math.hypot(dx, dy, 1);
    ni.data[i * 4] = (dx * inv * 0.5 + 0.5) * 255; ni.data[i * 4 + 1] = (dy * inv * 0.5 + 0.5) * 255; ni.data[i * 4 + 2] = (inv * 0.5 + 0.5) * 255; ni.data[i * 4 + 3] = 255;
    const f = Math.min(1, Math.max(0, 0.45 + h[i] * 0.9)) * 255;
    ri.data[i * 4] = ri.data[i * 4 + 1] = ri.data[i * 4 + 2] = f; ri.data[i * 4 + 3] = 255;
  }
  nx.putImageData(ni, 0, 0); rx.putImageData(ri, 0, 0);
  const N = new THREE.CanvasTexture(n), R = new THREE.CanvasTexture(r);
  for (const t of [N, R]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); }
  return { N, R };
}

/* ---------- shaders ---------- */
const PART_VS = /* glsl */`
attribute vec3 aB; attribute float aR;
uniform float uMix; uniform float uTime; uniform float uSize; uniform float uScale; uniform float uFogNear; uniform float uFogFar;
varying float vFog; varying float vR;
void main(){
  float m=smoothstep(0.,1.,clamp(uMix*1.5-aR*.5,0.,1.));
  vec3 p=mix(position,aB,m);
  float burst=sin(m*3.14159);
  p+=normalize(vec3(sin(aR*91.7),cos(aR*47.3),sin(aR*13.1+1.)))*burst*.55;
  p+=vec3(sin(uTime*.7+aR*30.),cos(uTime*.6+aR*20.),sin(uTime*.5+aR*10.))*.008;
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
  gl_PointSize=uSize*(.75+aR*.6)*uScale/-mv.z;
  vFog=smoothstep(uFogNear,uFogFar,-mv.z); vR=aR;
}`;
const PART_FS = /* glsl */`
uniform vec3 uColor; uniform vec3 uLightV; uniform vec3 uFogColor;
varying float vFog; varying float vR;
void main(){
  vec2 c=gl_PointCoord*2.-1.; c.y=-c.y; float r2=dot(c,c); if(r2>1.) discard;
  vec3 n=vec3(c,sqrt(1.-r2));
  float d=max(dot(n,uLightV),0.);
  vec3 col=uColor*(.38+.72*d)*(.9+.2*vR);
  col+=pow(max(dot(reflect(-uLightV,n),vec3(0.,0.,1.)),0.),24.)*.22;
  col=mix(col,uFogColor,vFog);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;
const SCREEN_VS = /* glsl */`
varying vec2 vUv; varying float vD;
void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vD=-mv.z; gl_Position=projectionMatrix*mv; }`;
const SCREEN_FS = /* glsl */`
uniform sampler2D map; uniform float uReveal; uniform float uTime; uniform float uAspect; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
varying vec2 vUv; varying float vD;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float sdRound(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec2 p=(vUv-.5)*vec2(uAspect,1.);
  float d=sdRound(p,vec2(uAspect*.5,.5),.06);
  if(d>0.) discard;
  float n=n2(vUv*vec2(uAspect,1.)*9.+uTime*.2)*.6+n2(vUv*30.)*.4;
  float sweep=(1.-vUv.y)*.55+n*.45;
  float m=sweep-(uReveal*1.3-.15);
  if(m>0.) discard;
  vec3 col=texture2D(map,vUv).rgb;
  float front=smoothstep(-.08,0.,m);
  col=mix(col,vec3(.93,.96,1.),front);
  col=mix(col,vec3(1.),smoothstep(-.006,0.,d)*.8);
  col=mix(col,uFogColor,smoothstep(uFogNear,uFogFar,vD));
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) { fail(); }

function start() {
  const small = Math.min(innerWidth, innerHeight) < 700;
  const DPR = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75);
  renderer.setPixelRatio(DPR);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;

  const FOG = new THREE.Color('#959baa');
  const FOG_NEAR = 9, FOG_FAR = 34;
  const scene = new THREE.Scene();
  scene.background = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#aeb3bf'); g.addColorStop(0.55, '#959baa'); g.addColorStop(1, '#757b89');
    x.fillStyle = g; x.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  scene.fog = new THREE.Fog(FOG, FOG_NEAR, FOG_FAR);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 120);
  scene.add(new THREE.HemisphereLight(0xeef1f7, 0x6d7380, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-4, 7, 5); scene.add(key);
  const LIGHT = key.position.clone().normalize(), lightV = new THREE.Vector3();

  const manager = new THREE.LoadingManager();
  manager.onProgress = (_u, l, t) => emit('fazo:progress', l / t);
  const loader = new THREE.TextureLoader(manager);

  const frost = frostMaps();
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f7fc, metalness: 0, roughness: 0.2, roughnessMap: frost.R,
    transmission: 1, thickness: 1.2, ior: 1.31,
    attenuationColor: new THREE.Color('#d3dbea'), attenuationDistance: 4.5,
    normalMap: frost.N, normalScale: new THREE.Vector2(0.55, 0.55),
    clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 1.1, specularIntensity: 1
  });

  /* ---------- particle objects ---------- */
  const uScale = { value: 1 };
  const shared = { uTime: { value: 0 }, uScale, uLightV: { value: lightV }, uFogColor: { value: FOG }, uFogNear: { value: FOG_NEAR }, uFogFar: { value: FOG_FAR } };
  function particleMat(size, color) {
    return new THREE.ShaderMaterial({
      vertexShader: PART_VS, fragmentShader: PART_FS,
      uniforms: { ...shared, uMix: { value: 0 }, uSize: { value: size }, uColor: { value: new THREE.Color(color) } }
    });
  }
  function particles(A, B, size, color) {
    const n = A.length / 3, g = new THREE.BufferGeometry(), r = new Float32Array(n);
    for (let i = 0; i < n; i++) r[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(A, 3));
    g.setAttribute('aB', new THREE.BufferAttribute(B || A.slice(), 3));
    g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
    const pts = new THREE.Points(g, particleMat(size, color));
    pts.frustumCulled = false;
    return pts;
  }

  // Fazo mark: planet + tilted ring, as a point cloud
  function fazoMarkPoints(n) {
    const a = new Float32Array(n * 3), e = new THREE.Euler(1.15, 0, -0.55), v = new THREE.Vector3();
    const nPlanet = Math.floor(n * 0.55);
    for (let i = 0; i < n; i++) {
      if (i < nPlanet) {
        v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(0.62 * (0.93 + Math.random() * 0.07));
      } else {
        const t = Math.random() * Math.PI * 2, R = 1.0 + (Math.random() - 0.5) * 0.18, tube = (Math.random() - 0.5) * 0.06;
        v.set(Math.cos(t) * R, Math.sin(t) * R, tube).applyEuler(e);
      }
      a.set([v.x, v.y, v.z], i * 3);
    }
    return a;
  }

  // 2D icon → puffy point cloud
  function iconPoints(draw, n, size = 2.7, thick = 0.42) {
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
      const z = (Math.random() < 0.5 ? -1 : 1) * thick * Math.sqrt(t) * (0.55 + 0.45 * Math.random());
      out.set([(px / S - 0.5) * size, -(py / S - 0.5) * size, z], k * 3);
    }
    return out;
  }
  const PLAY = 'M3.6 1.8c-.3.3-.4.7-.4 1.3v17.8c0 .5.1.9.4 1.2l10-10.1zm13.4 13.6-3.4-3.4L17 8.6l4 2.3c1.1.6 1.1 1.7 0 2.3zM17 15.4 13.6 12 3.6 22.1c.4.4 1 .4 1.7 0zM17 8.6 5.3 1.9c-.7-.4-1.3-.4-1.7 0l10 10.1z';
  const APPLE = 'M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.5 1.3-.1 1.7-.8 3.3-.8 1.5 0 1.9.8 3.3.8 1.4 0 2.3-1.2 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.6-1-2.5-4Zm-2.5-7.6c.7-.9 1.2-2 1-3.2-1 .1-2.2.7-3 1.5-.6.7-1.2 1.9-1 3.1 1.1.1 2.3-.6 3-1.4Z';
  const NP = small ? 9000 : 16000;
  const SHAPES = [
    iconPoints(x => x.fill(new Path2D(PLAY)), NP),
    iconPoints(x => { x.translate(0.4, 0); x.fill(new Path2D(APPLE)); }, NP),
    iconPoints(x => { x.lineWidth = 2.6; x.beginPath(); x.roundRect(2.5, 5, 19, 14, 2.2); x.stroke(); x.beginPath(); x.moveTo(3.6, 6.4); x.lineTo(12, 13); x.lineTo(20.4, 6.4); x.stroke(); }, NP)
  ];

  /* ---------- clouds ---------- */
  const cloudTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    for (let i = 0; i < 26; i++) {
      const cx = 128 + (Math.random() - 0.5) * 120, cy = 128 + (Math.random() - 0.5) * 70, r = 30 + Math.random() * 60;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const clouds = [];
  for (let i = 0; i < (small ? 22 : 40); i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, opacity: 0.25 + Math.random() * 0.35, fog: false }));
    const side = Math.random() < 0.5 ? -1 : 1;
    s.position.set(side * (5 + Math.random() * 9), -3 + Math.random() * 5.5, 4 - Math.random() * 80);
    const k = 5 + Math.random() * 9; s.scale.set(k * 1.6, k, 1);
    s.userData.v = (Math.random() - 0.5) * 0.12;
    scene.add(s); clouds.push(s);
  }
  // fine snow specks
  const specks = (() => {
    const n = small ? 600 : 1400, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([(Math.random() - 0.5) * 18, (Math.random() - 0.5) * 10, 6 - Math.random() * 80], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.025, transparent: true, opacity: 0.7, depthWrite: false }));
  })();
  scene.add(specks);

  /* ---------- intro: ice chunk holding the Fazo mark ---------- */
  const anchors = [];
  const intro = new THREE.Group();
  const introMat = iceMat.clone(); introMat.roughness = 0.07; introMat.roughnessMap = null; introMat.thickness = 0.9; introMat.normalScale = new THREE.Vector2(0.35, 0.35);
  const introIce = new THREE.Mesh(iceGeometry(3.1, 2, 0.28), introMat); introIce.scale.set(1.45, 1.7, 1.25);
  const markPts = fazoMarkPoints(small ? 7000 : 12000);
  const mark = particles(markPts, null, 0.034, '#ffffff');
  mark.scale.setScalar(1.12);
  intro.add(mark, introIce);
  scene.add(intro); anchors[0] = intro;

  /* ---------- features: ice slab + app screen ---------- */
  const SHOTS = ['/assets/img/screen-chat.jpg', '/assets/img/screen-feed.jpg', '/assets/img/screen-study.jpg', '/assets/img/screen-profile.jpg'];
  const SW = 1.2, SH = SW * 1347 / 620;
  const screenGeo = new THREE.PlaneGeometry(SW, SH);
  const shardGeos = [0, 1, 2, 3].map(i => iceGeometry(7.3 + i, 1, 0.4));
  const features = SHOTS.map((src, i) => {
    const tex = loader.load(src);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const g = new THREE.Group();
    const slab = new THREE.Mesh(iceGeometry(11.7 + i * 2.3, 3, 0.26), iceMat);
    slab.scale.set(1.25, 1.95, 0.75);
    const u = { map: { value: tex }, uReveal: { value: still ? 1 : 0 }, uTime: shared.uTime, uAspect: { value: SW / SH }, uFogColor: shared.uFogColor, uFogNear: shared.uFogNear, uFogFar: shared.uFogFar };
    // transparent → kept out of the ice's transmission pass (no smeared copies of the screen in the ice)
    const screen = new THREE.Mesh(screenGeo, new THREE.ShaderMaterial({ vertexShader: SCREEN_VS, fragmentShader: SCREEN_FS, uniforms: u, transparent: true }));
    screen.position.z = 1.14;
    g.add(slab, screen);
    // small shards hugging the screen corners so it reads as set into the ice
    [[-0.62, -1.15, 1.2, 0.32], [0.66, 1.2, 1.16, 0.26], [0.7, -0.55, 1.24, 0.2], [-0.7, 0.75, 1.18, 0.18]].forEach(([x, y, z, s], j) => {
      const m = new THREE.Mesh(shardGeos[(i + j) % 4], iceMat);
      m.position.set(x, y, z); m.scale.set(s, s * 1.3, s * 0.8); m.rotation.set(j, i + j, j * 0.7);
      g.add(m);
    });
    g.userData = { phase: i * 1.7, u, rev: still ? 1 : 0 };
    scene.add(g); anchors[i + 1] = g;
    return g;
  });

  /* ---------- final: pedestal + morphing store logo ---------- */
  const finale = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x8f95a2, roughness: 0.7, metalness: 0, normalMap: frost.N, normalScale: new THREE.Vector2(0.25, 0.25) });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.6, 0.5, 128), stone); base.position.y = -1.6;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.8, 0.34, 128), stone); top.position.y = -1.18;
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const rim1 = new THREE.Mesh(new THREE.TorusGeometry(4.5, 0.035, 12, 256), glow); rim1.rotation.x = Math.PI / 2; rim1.position.y = -1.36;
  const rim2 = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.025, 12, 256), glow); rim2.rotation.x = Math.PI / 2; rim2.position.y = -1.01;
  finale.add(base, top, rim1, rim2);
  [0.9, 1.5, 2.15].forEach(r => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.012, 160), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = -1.005; finale.add(ring);
  });
  const store = particles(SHAPES[0].slice(), SHAPES[0].slice(), 0.034, '#dfe3ec');
  store.position.y = 0.35;
  finale.add(store);
  scene.add(finale);
  let storeTo = 0, storeMix = 1;
  addEventListener('fazo:store', e => {
    const i = e.detail | 0; if (i === storeTo) return;
    const ga = store.geometry.attributes;
    ga.position.array.set(SHAPES[storeTo]); ga.position.needsUpdate = true;
    ga.aB.array.set(SHAPES[i]); ga.aB.needsUpdate = true;
    storeTo = i; storeMix = still ? 1 : 0;
  });
  if (window.fazoStore) dispatchEvent(new CustomEvent('fazo:store', { detail: window.fazoStore }));

  /* ---------- layout ---------- */
  let K = [], STEP = 12, END = -61, mobile = false;
  function layout() {
    const mob = mobile = camera.aspect < 0.85;
    STEP = mob ? 14 : 12; END = -STEP * 5 - 1;
    intro.position.set(mob ? 0 : 1.7, mob ? 1.15 : 0.15, 0);
    intro.scale.setScalar(mob ? 0.85 : 1);
    K = [{ p: new THREE.Vector3(mob ? 0 : 0.2, mob ? 0.1 : 0, mob ? 10.5 : 8.2), t: new THREE.Vector3(mob ? 0 : 0.5, mob ? 0.5 : 0, 0) }];
    features.forEach((g, i) => {
      const k = i + 1, s = k % 2 ? 1 : -1, z = -STEP * k;
      g.userData.base = new THREE.Vector3(mob ? 0 : s * 1.55, mob ? 1.1 : 0, z);
      g.userData.ry = mob ? 0 : -s * 0.2;
      g.position.copy(g.userData.base);
      g.scale.setScalar(mob ? 0.82 : 1);
      K.push({ p: new THREE.Vector3(mob ? 0 : s * 0.2, mob ? 0.5 : 0.1, z + (mob ? 10.4 : 8)), t: new THREE.Vector3(mob ? 0 : s * 0.6, mob ? 0.5 : 0, z) });
    });
    finale.position.set(0, mob ? 0.7 : 0.3, END);
    finale.scale.setScalar(mob ? 0.72 : 1);
    K.push({ p: new THREE.Vector3(0, 0.9, END + (mob ? 12 : 8.6)), t: new THREE.Vector3(0, mob ? 0.5 : 0.2, END) });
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
  const ease = x => { x = THREE.MathUtils.clamp((x - 0.12) / 0.76, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const goalP = new THREE.Vector3(), goalT = new THREE.Vector3();
  function goal(p) {
    const i = Math.min(Math.floor(p), K.length - 2), f = ease(p - i);
    goalP.lerpVectors(K[i].p, K[i + 1].p, f); goalT.lerpVectors(K[i].t, K[i + 1].t, f);
    const over = Math.max(0, p - (K.length - 1)) * (mobile ? 1.2 : 0.8);
    goalP.y -= over; goalT.y -= over;
  }
  goal(progress());
  const camP = goalP.clone(), camT = goalT.clone();
  camera.position.copy(camP); camera.lookAt(camT);

  /* ---------- tags pinned to 3D anchors ---------- */
  const svg = document.getElementById('tag-lines');
  const tags = Array.from(document.querySelectorAll('.tag')).map(el => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    svg.appendChild(line);
    const d = el.dataset;
    return { el, line, k: +d.k, a: new THREE.Vector3(+d.ax, +d.ay, +d.az), dx: +d.dx, dy: +d.dy };
  });
  const tmp = new THREE.Vector3();
  function placeTags(p) {
    const W = innerWidth, H = innerHeight, ready = html.classList.contains('ready');
    for (const t of tags) {
      let o = 1 - THREE.MathUtils.clamp(Math.abs(p - t.k) * 2.6 - 0.15, 0, 1);
      if (!ready) o = 0;
      if (o <= 0.01) { if (t.vis !== false) { t.el.style.opacity = 0; t.line.setAttribute('points', ''); t.vis = false; } continue; }
      t.vis = true;
      tmp.copy(t.a); anchors[t.k].localToWorld(tmp); tmp.project(camera);
      const ax = (tmp.x * 0.5 + 0.5) * W, ay = (-tmp.y * 0.5 + 0.5) * H;
      const k = mobile ? 0.55 : 1, dx = t.dx * k, dy = t.dy * k;
      const w = t.el.offsetWidth, h = t.el.offsetHeight;
      const cx = ax + dx, cy = ay + dy;               // underline corner nearest the anchor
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
  if (matchMedia('(pointer: fine)').matches && !still) {
    addEventListener('pointermove', e => mouse.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1), { passive: true });
  }
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    layout();
  });

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  let t = 0;
  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!still) t += dt;
    shared.uTime.value = t;
    const p = progress();
    goal(p);
    const k = still ? 1 : 1 - Math.exp(-dt * 3.0);
    camP.lerp(goalP, k); camT.lerp(goalT, k);
    mouseS.lerp(mouse, 1 - Math.exp(-dt * 2.5));
    camera.position.set(camP.x + mouseS.x * 0.3, camP.y - mouseS.y * 0.18, camP.z);
    camera.lookAt(camT);
    camera.updateMatrixWorld();
    lightV.copy(LIGHT).transformDirection(camera.matrixWorldInverse);

    intro.rotation.y = Math.sin(t * 0.25) * 0.35 + mouseS.x * 0.25;
    intro.rotation.x = Math.sin(t * 0.2) * 0.08 + mouseS.y * 0.1;
    intro.position.y = (mobile ? 1.15 : 0.15) + Math.sin(t * 0.6) * 0.06;
    mark.rotation.y = t * 0.15;

    features.forEach((g, i) => {
      const d = g.userData, b = d.base;
      const target = still ? 1 : 1 - THREE.MathUtils.smoothstep(Math.abs(p - (i + 1)), 0.35, 0.95);
      d.rev += (target - d.rev) * (1 - Math.exp(-dt * (target > d.rev ? 2.2 : 4)));
      d.u.uReveal.value = d.rev;
      g.position.y = b.y + Math.sin(t * 0.6 + d.phase) * 0.06;
      g.rotation.y = d.ry + Math.sin(t * 0.3 + d.phase) * 0.07 + mouseS.x * 0.14;
      g.rotation.x = Math.sin(t * 0.25 + d.phase) * 0.03 + mouseS.y * 0.05;
    });

    storeMix = Math.min(1, storeMix + dt / 1.6);
    store.material.uniforms.uMix.value = storeMix;
    store.rotation.y = Math.sin(t * 0.4) * 0.35 + mouseS.x * 0.2;

    if (!still) {
      for (const c of clouds) c.position.x += c.userData.v * dt;
      specks.position.y = (t * 0.05) % 1;
    }
    renderer.render(scene, camera);
    placeTags(p);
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
