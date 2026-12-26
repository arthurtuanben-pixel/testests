// Pipeline de rendu « PSX » : basse résolution, vertex snapping, textures affines,
// éclairage par sommet, brouillard, dithering 15 bits, passe CRT réglable.
import * as THREE from '../vendor/three.module.js';

THREE.ColorManagement.enabled = false; // couleurs brutes, comme à l'époque

export const NUM_LIGHTS = 6;

// Uniformes globaux partagés par tous les matériaux PSX (mêmes objets {value}).
export const G = {
  uRes: { value: new THREE.Vector2(400, 300) },
  uSnap: { value: 1.0 },
  uTime: { value: 0 },
  uAmbient: { value: new THREE.Color(0.1, 0.09, 0.12) },
  uLightPos: { value: Array.from({ length: NUM_LIGHTS }, () => new THREE.Vector3()) },
  uLightCol: { value: Array.from({ length: NUM_LIGHTS }, () => new THREE.Color(0, 0, 0)) },
  uLightRange: { value: new Array(NUM_LIGHTS).fill(1) },
  uDirDir: { value: new THREE.Vector3(0.3, 0.8, 0.4).normalize() },
  uDirCol: { value: new THREE.Color(0, 0, 0) },
  uFogColor: { value: new THREE.Color(0x05040a) },
  uFogNear: { value: 25 },
  uFogFar: { value: 70 },
};

export function setLight(i, x, y, z, color, intensity, range) {
  G.uLightPos.value[i].set(x, y, z);
  const c = G.uLightCol.value[i];
  if (color !== undefined) c.set(color).multiplyScalar(intensity ?? 1);
  if (range !== undefined) G.uLightRange.value[i] = range;
}

const VERT = /* glsl */ `
#define NUM_LIGHTS ${NUM_LIGHTS}
uniform vec2 uRes;
uniform float uSnap;
uniform float uTime;
uniform vec3 uAmbient;
uniform vec3 uLightPos[NUM_LIGHTS];
uniform vec3 uLightCol[NUM_LIGHTS];
uniform float uLightRange[NUM_LIGHTS];
uniform vec3 uDirDir;
uniform vec3 uDirCol;
uniform float uFogNear;
uniform float uFogFar;
uniform float uLit;
uniform float uSway;
attribute float glow;
varying vec3 vLight;
varying vec3 vCol;
varying vec3 vUvw;
varying float vFog;
varying vec3 vObj;
varying vec3 vWorld;
varying float vGlow;
void main() {
  vec3 p = position;
  #ifdef USE_INSTANCING
    mat4 mm = modelMatrix * instanceMatrix;
  #else
    mat4 mm = modelMatrix;
  #endif
  vec4 wp = mm * vec4(p, 1.0);
  if (uSway > 0.0) {
    float k = max(p.y, 0.0) * uSway;
    wp.x += sin(uTime * 1.7 + wp.z * 1.3 + wp.x) * k;
    wp.z += cos(uTime * 1.3 + wp.x * 1.1) * k * 0.6;
  }
  vec3 n = normalize(mat3(mm) * normal);
  vec3 L = uAmbient;
  for (int i = 0; i < NUM_LIGHTS; i++) {
    vec3 d = uLightPos[i] - wp.xyz;
    float dist = length(d);
    float att = max(0.0, 1.0 - dist / uLightRange[i]);
    att *= att;
    float ndl = max(dot(n, d / max(dist, 0.0001)), 0.0);
    L += uLightCol[i] * att * (0.25 + 0.75 * ndl);
  }
  L += uDirCol * max(dot(n, uDirDir), 0.0);
  vGlow = glow;
  vLight = mix(vec3(1.0), L, uLit * (1.0 - clamp(glow, 0.0, 1.0)));
  #ifdef USE_COLOR
    vCol = color.rgb;
  #else
    vCol = vec3(1.0);
  #endif
  vec4 mv = viewMatrix * wp;
  vec4 clip = projectionMatrix * mv;
  // vertex snapping sur la grille basse résolution
  if (uSnap > 0.0) {
    vec2 grid = uRes * 0.5 / uSnap;
    clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
  }
  vUvw = vec3(uv * clip.w, clip.w);
  vFog = clamp((length(mv.xyz) - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  vObj = position;
  vWorld = wp.xyz;
  gl_Position = clip;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec3 uColor;
uniform vec3 uEmissive;
uniform vec3 uFogColor;
uniform float uFogAmt;
uniform float uOpacity;
uniform float uDissolve;
uniform vec3 uDissolveColor;
uniform float uFlash;
uniform vec3 uFlashColor;
uniform float uHolo;
uniform float uTime;
uniform float uAlphaTest;
uniform vec2 uUvScroll;
varying vec3 vLight;
varying vec3 vCol;
varying vec3 vUvw;
varying float vFog;
varying vec3 vObj;
varying vec3 vWorld;
varying float vGlow;
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float bayer4(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  float i = q.x + q.y * 4.0;
  float v = 0.0;
  if (i < 0.5) v = 0.0; else if (i < 1.5) v = 8.0; else if (i < 2.5) v = 2.0; else if (i < 3.5) v = 10.0;
  else if (i < 4.5) v = 12.0; else if (i < 5.5) v = 4.0; else if (i < 6.5) v = 14.0; else if (i < 7.5) v = 6.0;
  else if (i < 8.5) v = 3.0; else if (i < 9.5) v = 11.0; else if (i < 10.5) v = 1.0; else if (i < 11.5) v = 9.0;
  else if (i < 12.5) v = 15.0; else if (i < 13.5) v = 7.0; else if (i < 14.5) v = 13.0; else v = 5.0;
  return (v + 0.5) / 16.0;
}
void main() {
  vec2 uv = vUvw.xy / vUvw.z + uUvScroll * uTime; // interpolation affine (sans correction de perspective)
  vec4 tex = texture2D(map, uv);
  if (tex.a < uAlphaTest) discard;
  vec3 col = tex.rgb * vCol * uColor;
  col = col * vLight + uEmissive;
  float alpha = uOpacity * tex.a;
  if (uDissolve > 0.0) {
    float n = hash3(floor(vObj * 14.0 + 0.5));
    if (n < uDissolve) discard;
    if (n < uDissolve + 0.12) col = mix(col, uDissolveColor, 0.85) + uDissolveColor * 0.4;
  }
  if (uHolo > 0.0) {
    float line = step(0.5, fract(vWorld.y * 9.0 - uTime * 1.6));
    float flick = 0.75 + 0.25 * sin(uTime * 23.0 + vWorld.y * 3.0);
    col += uHolo * vec3(0.15, 0.5, 0.6) * (0.4 + 0.6 * line) * flick;
    alpha *= mix(1.0, 0.35 + 0.45 * line, uHolo);
  }
  col = mix(col, uFlashColor, uFlash);
  col = mix(col, uFogColor, vFog * uFogAmt);
  #ifdef SCREEN_DOOR
    if (alpha < bayer4(gl_FragCoord.xy)) discard;
    gl_FragColor = vec4(col, 1.0);
  #else
    gl_FragColor = vec4(col, alpha);
  #endif
}
`;

let _defaultMap = null;
export function setDefaultMap(tex) { _defaultMap = tex; }
function whiteTex() {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/**
 * Matériau PSX. Options :
 *  map, color, emissive, vertexColors(true), lit(true), fog(1), opacity(1),
 *  blend: 'opaque' | 'door' (transparence tramée) | 'add' | 'alpha',
 *  holo(0..1), sway(0..), side, alphaTest, depthWrite, uvScroll:[u,v]
 */
export function psxMaterial(o = {}) {
  const blend = o.blend || 'opaque';
  const uniforms = {
    ...G,
    map: { value: o.map || _defaultMap || (_defaultMap = whiteTex()) },
    uColor: { value: new THREE.Color(o.color ?? 0xffffff) },
    uEmissive: { value: new THREE.Color(o.emissive ?? 0x000000) },
    uFogAmt: { value: o.fog ?? 1 },
    uLit: { value: o.lit === false ? 0 : 1 },
    uOpacity: { value: o.opacity ?? 1 },
    uDissolve: { value: 0 },
    uDissolveColor: { value: new THREE.Color(o.dissolveColor ?? 0xff8a2a) },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(o.flashColor ?? 0xffffff) },
    uHolo: { value: o.holo ?? 0 },
    uSway: { value: o.sway ?? 0 },
    uAlphaTest: { value: o.alphaTest ?? 0 },
    uUvScroll: { value: new THREE.Vector2(...(o.uvScroll || [0, 0])) },
  };
  const m = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    vertexColors: o.vertexColors !== false,
    side: o.side ?? THREE.FrontSide,
    transparent: blend === 'add' || blend === 'alpha',
    depthWrite: o.depthWrite ?? !(blend === 'add' || blend === 'alpha'),
    depthTest: o.depthTest ?? true,
    blending: blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  if (blend === 'door') m.defines = { SCREEN_DOOR: 1 };
  m.userData.psx = true;
  return m;
}

/** Clone un matériau PSX en gardant les uniformes globaux partagés. */
export function clonePsx(mat) {
  const m = mat.clone();
  for (const k in G) m.uniforms[k] = G[k];
  m.uniforms.map.value = mat.uniforms.map.value;
  m.userData.psx = true;
  return m;
}

// ---------------------------------------------------------------------------
const POST_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const POST_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tLow;
uniform vec2 uLowRes;
uniform vec2 uOutRes;
uniform float uCrt;      // 0..1 intensité globale CRT
uniform float uDither;   // 0..1
uniform float uTime;
uniform float uFade;     // 0 = image, 1 = noir
uniform vec3 uFadeColor;
uniform float uShake;
uniform float uDesat;
uniform float uPulse;    // pulsation rouge (danger)
uniform float uFlashAmt; // flash d'écran additif (0 = aucun)
uniform vec3 uFlashColor;
varying vec2 vUv;
float bayer4(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  float i = q.x + q.y * 4.0;
  float v = 0.0;
  if (i < 0.5) v = 0.0; else if (i < 1.5) v = 8.0; else if (i < 2.5) v = 2.0; else if (i < 3.5) v = 10.0;
  else if (i < 4.5) v = 12.0; else if (i < 5.5) v = 4.0; else if (i < 6.5) v = 14.0; else if (i < 7.5) v = 6.0;
  else if (i < 8.5) v = 3.0; else if (i < 9.5) v = 11.0; else if (i < 10.5) v = 1.0; else if (i < 11.5) v = 9.0;
  else if (i < 12.5) v = 15.0; else if (i < 13.5) v = 7.0; else if (i < 14.5) v = 13.0; else v = 5.0;
  return (v + 0.5) / 16.0;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 sampleLow(vec2 uv) {
  // échantillonnage au plus proche (pixels francs)
  vec2 t = (floor(uv * uLowRes) + 0.5) / uLowRes;
  return texture2D(tLow, t).rgb;
}
void main() {
  vec2 uv = vUv;
  // courbure du tube
  vec2 c = uv * 2.0 - 1.0;
  float curv = 0.045 * uCrt;
  c *= 1.0 + curv * dot(c, c) - curv * 0.9;
  c.x += (hash(vec2(uTime, 1.0)) - 0.5) * uShake * 0.02;
  c.y += (hash(vec2(uTime, 7.0)) - 0.5) * uShake * 0.02;
  uv = c * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  // aberration chromatique légère vers les bords
  vec2 ca = c * 0.0022 * uCrt * (0.3 + dot(c, c));
  vec3 col;
  col.r = sampleLow(uv + ca).r;
  col.g = sampleLow(uv).g;
  col.b = sampleLow(uv - ca).b;
  // halo doux des zones lumineuses
  if (uCrt > 0.01) {
    vec2 px = 1.6 / uLowRes;
    vec3 g = sampleLow(uv + vec2(px.x, 0.0)) + sampleLow(uv - vec2(px.x, 0.0))
           + sampleLow(uv + vec2(0.0, px.y)) + sampleLow(uv - vec2(0.0, px.y));
    g *= 0.25;
    col += max(g - 0.45, 0.0) * 0.55 * uCrt;
  }
  // quantification 15 bits + tramage ordonné, dans l'espace basse résolution
  vec2 lp = floor(uv * uLowRes);
  float b = bayer4(lp) - 0.5;
  col = mix(col, floor(col * 31.0 + 0.5 + b * 1.6) / 31.0, uDither);
  // désaturation (défaite)
  float lum = dot(col, vec3(0.3, 0.59, 0.11));
  col = mix(col, vec3(lum), uDesat);
  // lignes de balayage alignées sur les lignes basse résolution
  float sl = 0.5 + 0.5 * cos(uv.y * uLowRes.y * 6.28318);
  col *= mix(1.0, 0.74 + 0.30 * sl, uCrt * 0.8);
  // grille de phosphores très légère
  float mask = 0.94 + 0.06 * cos(gl_FragCoord.x * 2.094);
  col *= mix(1.0, mask, uCrt);
  // vignette
  float vig = 1.0 - dot(c, c) * 0.28;
  col *= mix(1.0, vig, 0.5 + 0.5 * uCrt);
  // danger : bords rouges pulsants
  col += vec3(0.5, 0.02, 0.0) * uPulse * dot(c, c) * 0.5;
  // bruit + scintillement
  float nz = hash(lp + fract(uTime) * 91.7) - 0.5;
  col += nz * 0.035 * uCrt;
  col *= 1.0 + 0.012 * uCrt * sin(uTime * 50.0);
  col += uFlashColor * uFlashAmt;
  col = mix(col, uFadeColor, uFade);
  gl_FragColor = vec4(col, 1.0);
}
`;

export class PSXRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.info.autoReset = false; // compteurs remis à zéro une fois par image (les deux passes comptent)
    this.resH = 300;       // hauteur interne de référence (paysage 16:9)
    this.maxDpr = 2;
    this.rt = new THREE.WebGLRenderTarget(400, 300, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true,
    });
    this.postUniforms = {
      tLow: { value: this.rt.texture },
      uLowRes: { value: new THREE.Vector2(400, 300) },
      uOutRes: { value: new THREE.Vector2(800, 600) },
      uCrt: { value: 0.7 },
      uDither: { value: 1 },
      uTime: G.uTime,
      uFade: { value: 0 },
      uFadeColor: { value: new THREE.Color(0, 0, 0) },
      uShake: { value: 0 },
      uDesat: { value: 0 },
      uPulse: { value: 0 },
      uFlashAmt: { value: 0 },
      uFlashColor: { value: new THREE.Color(1, 0.85, 0.6) },
    };
    this.postScene = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const tri = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ uniforms: this.postUniforms, vertexShader: POST_VERT, fragmentShader: POST_FRAG, depthTest: false, depthWrite: false }),
    );
    tri.frustumCulled = false;
    this.postScene.add(tri);
    this.width = 1; this.height = 1; this.lowW = 400; this.lowH = 300;
  }
  get aspect() { return this.width / this.height; }
  setQuality({ resH, crt, dither, maxDpr } = {}) {
    if (resH) this.resH = resH;
    if (crt !== undefined) this.postUniforms.uCrt.value = crt;
    if (dither !== undefined) this.postUniforms.uDither.value = dither;
    if (maxDpr) this.maxDpr = maxDpr;
    this.resize(this.width, this.height);
  }
  resize(w, h) {
    this.width = Math.max(1, w); this.height = Math.max(1, h);
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    const aspect = this.width / this.height;
    const budget = this.resH * this.resH * (16 / 9);
    let lh = Math.sqrt(budget / aspect);
    if (lh * aspect < this.resH * 1.05) lh = (this.resH * 1.05) / aspect; // portrait : garde assez de pixels en largeur
    const lw = lh * aspect;
    this.lowW = Math.max(64, Math.round(lw)); this.lowH = Math.max(64, Math.round(lh));
    this.rt.setSize(this.lowW, this.lowH);
    G.uRes.value.set(this.lowW, this.lowH);
    this.postUniforms.uLowRes.value.set(this.lowW, this.lowH);
    this.postUniforms.uOutRes.value.set(this.width * dpr, this.height * dpr);
  }
  render(scene, camera) {
    const r = this.renderer;
    r.info.reset();
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);
  }
}

export { THREE };
