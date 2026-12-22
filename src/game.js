// 게임 본체: 맵, 플레이어, 적, 탄, 구슬, 연출, 난이도
import * as THREE from 'three';
import { mergeGeometries } from '../lib/utils/BufferGeometryUtils.js';
import { CFG } from './config.js';
import { makeCharacter, cloneStatic } from './assets.js';
import { GRADIENT, toonMat, addOutlines, setOutlinesOn } from './toon.js';
import { sfx } from './audio.js';
import { t } from './i18n.js';

const D2R = Math.PI / 180;
const HALF = CFG.map.size / 2;
const CHAR_SCALE = 2.4;              // 미니 캐릭터(0.67) → 약 1.6m
const HAND = new THREE.Vector3(-0.15, 0, 0);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------
// 렌더러와 장면
// ------------------------------------------------------------
export const G = {
  renderer: null, scene: null, camera: null, time: 0,
  run: null,              // 지금 판의 상태 (판이 끝나면 버림)
  hooks: {},              // UI 쪽 콜백
};
let dmgLayer, vignetteEl;

export function initGame(canvas, hooks) {
  G.hooks = hooks;
  const r = new THREE.WebGLRenderer({ canvas, antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  G.renderer = r;
  const s = new THREE.Scene();
  // 조명: 따뜻한 햇빛 1개 + 푸른 주변광
  s.background = new THREE.Color(0x3f7f34);
  s.fog = new THREE.Fog(0x3f7f34, 32, 60);
  s.add(new THREE.HemisphereLight(0xcfe6ff, 0x6f9a48, 0.85));
  const sun = new THREE.DirectionalLight(0xffe8b0, 1.7);
  sun.position.set(-6, 14, 8);
  s.add(sun);
  G.scene = s;
  G.camera = new THREE.PerspectiveCamera(CFG.camera.fovDeg, 1, 0.5, 120);
  dmgLayer = document.getElementById('dmg');
  vignetteEl = document.getElementById('vignette');
  buildGround();
  buildPools();
  buildLobby();
  resize();
}

// 그래픽 설정(설정 화면 [그래픽]): 외곽선, 파티클 수, 그림자, 픽셀 비율
export const Q = { level: 'high', partMax: 300, partMul: 1 };
let mapShadow = null;
export function applyGraphics(o) {
  Q.level = o.level;
  setOutlinesOn(o.outline);
  Q.partMax = Math.min(CFG.fx.maxParticles, CFG.settings.particles[o.particles] || 200);
  G.opt.shadows = o.shadows;
  if (mapShadow) mapShadow.visible = o.shadows;
  G.renderer.setPixelRatio(Math.min(window.devicePixelRatio, o.pxBase) * o.resolution / 100);
  document.getElementById('softvig').style.display = o.outline ? 'block' : 'none';
  resize();
}
// 화면·조작 옵션(설정 화면에서 바로 바뀜)
G.opt = { shake: 1, dmgNums: true, hpBars: 'hit', colorblind: 'off', reduceFlash: false, shadows: true, aimAssist: 'assist', skillAlert: true };
G.shakeOn = true;
const CB = {   // 색약 보조 색: 내 발밑 원, 적 발밑 원, 내 탄, 적 탄
  off:        { me: '40,120,255', foe: '235,60,60',  bullet: 0xffd21f, ebullet: 0xff2a2a },
  redgreen:   { me: '0,114,255',  foe: '255,150,0',  bullet: 0x8fe3ff, ebullet: 0xff8c00 },
  blueyellow: { me: '0,190,190',  foe: '230,30,120', bullet: 0xc8fff6, ebullet: 0xff2a8a },
};
export function applyOptions(o) {
  const prevCb = G.opt.colorblind;
  Object.assign(G.opt, o);
  G.shakeOn = G.opt.shake > 0;
  if (P.playerDisc && (prevCb !== G.opt.colorblind || !P.discInit)) {
    P.discInit = true;
    const c = CB[G.opt.colorblind] || CB.off, spiky = G.opt.colorblind !== 'off';
    P.playerDisc.material.map.dispose(); P.playerDisc.material.map = discTexture(c.me); P.playerDisc.material.needsUpdate = true;
    P.enemyDisc.material.map.dispose(); P.enemyDisc.material.map = discTexture(c.foe, spiky); P.enemyDisc.material.needsUpdate = true;
    P.bullet.material.color.setHex(c.bullet);
    for (const k of ['ebullet', 'hzFill', 'hzRing', 'lane']) P[k].material.color.setHex(c.ebullet);
  }
  const fk = G.opt.reduceFlash ? 0.5 : 1;
  if (P.flash) P.flash.material.opacity = fk;
  if (vignetteEl && G.opt.reduceFlash) vignetteEl.style.opacity = 0;
}
const flashK = () => (G.opt.reduceFlash ? 0.5 : 1);
export function resize() {
  const el = G.renderer.domElement.parentElement;
  const w = el.clientWidth, h = el.clientHeight;
  G.renderer.setSize(w, h, false);
  G.camera.aspect = w / h;
  G.camera.updateProjectionMatrix();
  lobby.cam.aspect = w / h; lobby.cam.updateProjectionMatrix();
  // 로비(가로 화면): 캐릭터를 왼쪽에 크게. 세로 약 3.4m가 보이게
  const ld = 1.7 / Math.tan(lobby.cam.fov * D2R / 2);
  lobby.cam.position.set(0, 0.95 + ld * 0.28, ld); lobby.cam.lookAt(0, 0.95, 0);
  lobby.cam.setViewOffset(w, h, w * 0.225, 0, w, h);   // 캐릭터를 왼쪽 55% 영역 가운데로
  // 가로 viewWidth(m)가 보이게 카메라 거리 계산. 아주 넓은 화면에서도 세로가 너무 좁아지지 않게 제한
  const tanH = Math.tan(CFG.camera.fovDeg * D2R / 2) * Math.min(w / h, 2);
  G.camDist = (CFG.camera.viewWidth / 2) / tanH;
  // 플레이어가 화면 높이 55% 지점에 오도록 화면을 위로 밀어 그림
  G.camera.setViewOffset(w, h, 0, -(CFG.camera.playerScreenY - 0.5) * h, w, h);
}

// ------------------------------------------------------------
// 바닥(잔디 무늬를 코드로 그림)
// ------------------------------------------------------------
function groundTexture() {
  // 경기장 전체(40m)를 한 장에: 밝은 잔디 + 진한 잔디 얼룩 + 흙길 + 풀잎
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'), m = N / CFG.map.size;
  x.fillStyle = '#86d84a'; x.fillRect(0, 0, N, N);
  for (let i = 0; i < 120; i++) {
    x.fillStyle = pick(['rgba(110,196,60,0.5)', 'rgba(160,230,90,0.45)', 'rgba(96,180,52,0.4)']);
    x.beginPath(); x.ellipse(Math.random() * N, Math.random() * N, rand(20, 70), rand(14, 50), Math.random() * 3, 0, 7); x.fill();
  }
  // 흙길: 구불구불한 띠 2~3개
  const paths = 2 + (Math.random() * 2 | 0);
  for (let k = 0; k < paths; k++) {
    const pts = [];
    const horiz = k % 2 === 0, off = rand(0.25, 0.75) * N;
    for (let t = -1; t <= 11; t++) { const a = t / 10 * N, b = off + Math.sin(t * 0.9 + k * 2) * N * 0.12; pts.push(horiz ? [a, b] : [b, a]); }
    for (const [w, col] of [[1.7 * m, '#c99a5b'], [1.25 * m, '#dcae6a'], [0.3 * m, '#e8c487']]) {
      x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.lineJoin = 'round';
      x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) x.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      x.stroke();
    }
  }
  // 흙 웅덩이 몇 개
  for (let i = 0; i < 6; i++) {
    const px = Math.random() * N, py = Math.random() * N, r = rand(1.2, 2.2) * m;
    x.fillStyle = '#c99a5b'; x.beginPath(); x.ellipse(px, py, r * 1.3, r, Math.random() * 3, 0, 7); x.fill();
    x.fillStyle = '#dcae6a'; x.beginPath(); x.ellipse(px, py, r, r * 0.75, Math.random() * 3, 0, 7); x.fill();
  }
  for (let i = 0; i < 1400; i++) {
    x.strokeStyle = pick(['rgba(70,150,40,0.4)', 'rgba(190,240,120,0.45)', 'rgba(100,175,50,0.35)']);
    x.lineWidth = 1.5;
    const px = Math.random() * N, py = Math.random() * N;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + rand(-3, 3), py - rand(5, 10)); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
let groundMesh = null;
function buildGround() {
  groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(CFG.map.size, CFG.map.size, 10, 10), new THREE.MeshLambertMaterial({ map: groundTexture() }));
  groundMesh.rotation.x = -Math.PI / 2;
  G.scene.add(groundMesh);
  // 맵 바깥 바닥: 먼저 그리고 깊이를 남기지 않아 경기장 바닥을 절대 가리지 않게
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(160, 160, 8, 8), new THREE.MeshLambertMaterial({ color: 0x4f9a3c, depthWrite: false }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.05; outer.renderOrder = -10;
  G.scene.add(outer);
}
function newGroundPattern() {   // 판마다 바닥 무늬도 바뀜
  if (!groundMesh) return;
  groundMesh.material.map.dispose();
  groundMesh.material.map = groundTexture(); groundMesh.material.needsUpdate = true;
}
function softShadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 31);
  g.addColorStop(0, 'rgba(20,40,20,0.42)'); g.addColorStop(0.6, 'rgba(20,40,20,0.3)'); g.addColorStop(1, 'rgba(20,40,20,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// 원형 발판 그림(테두리 색 + 반투명 그림자)
function discTexture(rgb, spiky = false) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  if (spiky) {
    // 색약 보조: 적 원은 톱니(가시) 테두리라 색이 아니어도 구분된다
    const g = x.createRadialGradient(64, 64, 10, 64, 64, 50);
    g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
    x.fillStyle = g; x.beginPath(); x.arc(64, 64, 50, 0, Math.PI * 2); x.fill();
    x.beginPath();
    for (let i = 0; i <= 32; i++) { const a = i / 32 * Math.PI * 2, r = i % 2 ? 50 : 63; x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    x.arc(64, 64, 44, Math.PI * 2, 0, true);
    x.fillStyle = `rgba(${rgb},0.95)`; x.fill('evenodd');
    return new THREE.CanvasTexture(c);
  }
  const g = x.createRadialGradient(64, 64, 10, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(0.75, 'rgba(0,0,0,0.25)');
  g.addColorStop(0.78, `rgba(${rgb},0.9)`); g.addColorStop(0.95, `rgba(${rgb},0.9)`); g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ------------------------------------------------------------
// 여러 개를 한 번에 그리는 묶음(InstancedMesh) 준비
// ------------------------------------------------------------
const P = {};   // 묶음들
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function trailTexture() {
  const c = document.createElement('canvas'); c.width = 16; c.height = 64;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,.9)');
  x.fillStyle = g; x.fillRect(0, 0, 16, 64);
  const h = x.createLinearGradient(0, 0, 16, 0);
  h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = h; x.fillRect(0, 0, 16, 64);
  return new THREE.CanvasTexture(c);
}
function pillarTexture() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,.9)');
  x.fillStyle = g; x.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

function inst(geo, mat, max, colors = false) {
  const m = new THREE.InstancedMesh(geo, mat, max);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.count = 0; m.frustumCulled = false;
  if (colors) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  G.scene.add(m);
  return m;
}
function buildPools() {
  const flat = (tex) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const disc = new THREE.PlaneGeometry(1, 1); disc.rotateX(-Math.PI / 2);
  P.enemyDisc = inst(disc, flat(discTexture('235,60,60')), 60);
  P.enemyDisc.renderOrder = 1;
  const cap = new THREE.CapsuleGeometry(0.1, 0.32, 3, 8); cap.rotateX(Math.PI / 2);
  P.bullet = inst(cap, new THREE.MeshBasicMaterial({ color: 0xffd21f }), CFG.maxPlayerBullets);
  P.water = inst(new THREE.SphereGeometry(0.5, 12, 8), new THREE.MeshPhongMaterial({ color: 0x7fdcff, transparent: true, opacity: 0.55, shininess: 90, emissive: 0x1a5070 }), CFG.maxPlayerBullets);
  const wave = new THREE.TorusGeometry(0.7, 0.09, 4, 12, Math.PI * 0.8); wave.rotateX(-Math.PI / 2); wave.rotateY(Math.PI / 2 - Math.PI * 0.4);
  P.wave = inst(wave, new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.85 }), 40);
  P.ebullet = inst(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a2a }), CFG.diff.maxEnemyBullets);
  // 위험 표시: 폭발·점프·포격이 떨어질 자리(테두리 원 + 차오르는 원), 돌진 길, 던진 폭탄
  const danger = (opacity) => new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity, depthWrite: false });
  P.hzFill = inst(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), danger(0.32), 40); P.hzFill.renderOrder = 2;
  P.hzRing = inst(new THREE.RingGeometry(0.91, 1, 32).rotateX(-Math.PI / 2), danger(0.95), 40); P.hzRing.renderOrder = 2;
  P.lane = inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), danger(0.34), 20); P.lane.renderOrder = 2;
  P.shell = inst(new THREE.SphereGeometry(0.24, 10, 8), toonMat(0x2b2f45), 40);
  P.aura = inst(new THREE.RingGeometry(0.95, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.75, depthWrite: false }), 8); P.aura.renderOrder = 2;
  P.heart = inst(heartGeo(), new THREE.MeshLambertMaterial({ color: 0xff4d6d, emissive: 0x7a1026 }), 20);
  P.orb = inst(new THREE.OctahedronGeometry(0.16), new THREE.MeshLambertMaterial({ color: 0x5fd8ff, emissive: 0x1e6f99 }), 400);
  const coin = new THREE.CylinderGeometry(0.17, 0.17, 0.05, 12); coin.rotateX(Math.PI / 2);
  P.coin = inst(coin, new THREE.MeshLambertMaterial({ color: 0xffcc1a, emissive: 0x7a5200 }), 400);
  P.part = inst(new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.MeshLambertMaterial({ color: 0xffffff }), CFG.fx.maxParticles, true);
  // 연기·먼지·불꽃 덩어리(둥근 파티클)
  P.puff = inst(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x202020 }), CFG.fx.maxParticles, true);
  // 총구 불꽃·폭발 빛(화면을 보는 판)
  const glowTex = glowTexture();
  const add = (o = {}) => new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });
  P.flash = inst(new THREE.PlaneGeometry(1, 1), add(), 40, true);
  P.flash.renderOrder = 4;
  // 탄 꼬리
  const tail = new THREE.PlaneGeometry(1, 1); tail.rotateX(-Math.PI / 2); tail.translate(0, 0, -0.5);
  P.trail = inst(tail, new THREE.MeshBasicMaterial({ map: trailTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), CFG.maxPlayerBullets + 20, true);
  P.trail.renderOrder = 3;
  // 물방울탄 반짝임
  P.waterHi = inst(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }), CFG.maxPlayerBullets);
  // 레벨업 빛 기둥
  const pg = new THREE.CylinderGeometry(0.9, 0.9, 6, 20, 1, true); pg.translate(0, 3, 0);
  P.pillar = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: pillarTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, color: 0x9ff0ff }));
  P.pillar.visible = false; P.pillar.renderOrder = 4; G.scene.add(P.pillar);
  // 바닥 충격파 고리(망치·폭발·회오리)
  P.waves = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; m.renderOrder = 2; G.scene.add(m); P.waves.push({ m, t: 0, max: 0, r: 1 });
  }
  const line = new THREE.PlaneGeometry(0.1, 1); line.rotateX(-Math.PI / 2); line.translate(0, 0, 0.5);
  P.aim = inst(line, new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.7, depthWrite: false }), 40);
  const bar = new THREE.PlaneGeometry(0.9, 0.11);
  P.barBg = inst(bar, new THREE.MeshBasicMaterial({ color: 0x222233, depthTest: false }), 60);
  P.barFg = inst(bar, new THREE.MeshBasicMaterial({ color: 0xff4d4d, depthTest: false }), 60);
  P.barBg.renderOrder = 5; P.barFg.renderOrder = 6;

  // 플레이어 발판(파랑)
  P.playerDisc = new THREE.Mesh(disc, flat(discTexture('40,120,255')));
  P.playerDisc.renderOrder = 1;
  G.scene.add(P.playerDisc);
  // 휘두르는 궤적
  P.swings = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; m.position.y = 0.6; G.scene.add(m);
    P.swings.push({ m, t: 0 });
  }
  // 레벨업 빛 고리
  P.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.08, 6, 32), new THREE.MeshBasicMaterial({ color: 0x9ff0ff, transparent: true }));
  P.ring.rotation.x = -Math.PI / 2; P.ring.visible = false; G.scene.add(P.ring);
}
function heartGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.3); s.bezierCurveTo(-0.5, 0.05, -0.3, 0.42, 0, 0.16); s.bezierCurveTo(0.3, 0.42, 0.5, 0.05, 0, -0.3);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 6 }); g.translate(0, 0, -0.06);
  return g;
}
const swingGeoCache = {};
function swingGeo(range, arc) {
  const k = range.toFixed(2) + '_' + arc;
  if (!swingGeoCache[k]) {
    const a = Math.min(arc, 359.9) * D2R;
    // RingGeometry는 XY 평면 → 바닥(XZ)으로 눕히고, +Z가 정면이 되게
    const g = new THREE.RingGeometry(range * 0.35, range, 20, 1, Math.PI / 2 - a / 2, a);
    g.rotateX(Math.PI / 2);
    swingGeoCache[k] = g;
  }
  return swingGeoCache[k];
}

// ------------------------------------------------------------
// 맵: 판마다 지형지물 무작위 배치
// ------------------------------------------------------------
// 지형지물: 나무 3종, 바위 3종, 통나무, 상자, 풀숲. 크기·회전을 무작위로
const OBST_TYPES = {
  tree: { models: ['tree_default', 'tree_oak', 'tree_pineRoundA'], scale: [3.0, 4.0], r: 0.6, block: 'circle', tree: true },
  rock: { models: ['rock_largeA', 'rock_largeC', 'rock_tallA'], scale: [2.1, 2.9], r: 1.1, rScale: true, block: 'circle' },
  bush: { models: ['plant_bushDetailed'], scale: [2.8, 3.6], r: 0.95, rScale: true, block: 'circle' },
  log:  { models: ['log_large'], scale: [2.1, 2.4], hx: 1.1, hz: 0.6, block: 'box' },
  crate:{ models: ['#crate'], scale: [0.95, 1.1], hx: 0.62, hz: 0.62, block: 'box' },
};
const DECOR = ['grass', 'grass_large', 'grass', 'grass_large', 'flower_redA', 'flower_yellowA', 'flower_purpleA', 'mushroom_red', 'rock_smallA', 'rock_smallC', 'rock_smallFlatA'];
const FOREST = ['tree_pineTallA', 'tree_pineRoundC', 'tree_cone', 'tree_default', 'tree_oak', 'tree_pineRoundA'];
// 나무 상자(코드로 그림)
let crateProto = null;
function makeCrate() {
  if (!crateProto) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#c68642'; x.fillRect(0, 0, 128, 128);
    x.fillStyle = '#a9692e'; for (let i = 0; i < 4; i++) x.fillRect(0, i * 32 + 28, 128, 4);
    x.strokeStyle = '#7a4a1e'; x.lineWidth = 14; x.strokeRect(7, 7, 114, 114);
    x.lineWidth = 10; x.beginPath(); x.moveTo(10, 10); x.lineTo(118, 118); x.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.BoxGeometry(1.2, 1.2, 1.2); geo.translate(0, 0.6, 0);
    const mat = new THREE.MeshToonMaterial({ map: t, gradientMap: GRADIENT });
    crateProto = new THREE.Mesh(geo, mat);
  }
  const g = new THREE.Group(); g.add(crateProto.clone()); return g;
}
function cloneObst(name) { return name === '#crate' ? makeCrate() : cloneStatic(name); }
let mapGroup = null;

function bake(groups, obj) {
  obj.updateMatrixWorld(true);
  obj.traverse(o => {
    if (!o.isMesh || o.userData.outline) return;
    let g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    const key = o.material.uuid + '|' + Object.keys(g.attributes).sort().join(',');
    (groups[key] ||= { mat: o.material, geos: [] }).geos.push(g);
  });
}
function merged(groups) {
  const grp = new THREE.Group();
  for (const k in groups) {
    const geo = mergeGeometries(groups[k].geos);
    groups[k].geos.forEach(g => g.dispose());
    if (geo) grp.add(new THREE.Mesh(geo, groups[k].mat));
  }
  return grp;
}

function buildMap(run) {
  if (mapGroup) {
    mapGroup.traverse(o => { if (o.isMesh && o.userData.own) o.geometry.dispose(); });
    G.scene.remove(mapGroup);
  }
  mapGroup = new THREE.Group();
  const obs = [];
  const cfg = CFG.map;
  const want = [];
  for (let i = 0; i < cfg.trees; i++) want.push('tree');
  for (let i = 0; i < cfg.rocks; i++) want.push('rock');
  for (let i = 0; i < cfg.bushLogs; i++) want.push(['bush', 'log', 'crate'][i % 3]);
  for (const kind of want) {
    const T = OBST_TYPES[kind];
    for (let tries = 0; tries < 300; tries++) {
      const rot = T.block === 'box' ? (Math.random() < 0.5 ? 0 : Math.PI / 2) : Math.random() * Math.PI * 2;
      const o = { kind, block: T.block, tree: !!T.tree };
      if (T.block === 'box') {
        o.hx = rot ? T.hz : T.hx; o.hz = rot ? T.hx : T.hz; o.br = Math.hypot(T.hx, T.hz);
      } else { o.scale = rand(T.scale[0], T.scale[1]); o.r = T.rScale ? T.r * o.scale / ((T.scale[0] + T.scale[1]) / 2) : T.r; o.br = o.r; }
      const lim = HALF - cfg.edgeGap - o.br;
      o.x = rand(-lim, lim); o.z = rand(-lim, lim);
      if (Math.hypot(o.x, o.z) < cfg.startClear + o.br) continue;
      if (obs.some(b => Math.hypot(b.x - o.x, b.z - o.z) - b.br - o.br < cfg.gap)) continue;
      o.rot = rot; o.model = pick(T.models); o.scale ||= rand(T.scale[0], T.scale[1]);
      obs.push(o);
      break;
    }
  }
  // 그리기: 나무는 반투명 처리 때문에 따로, 나머지는 한 덩어리로 합침
  const groups = {}, decorGroups = {}, forestGroups = {};
  newGroundPattern();
  for (const o of obs) {
    const m = cloneObst(o.model);
    m.scale.setScalar(o.scale); m.position.set(o.x, 0, o.z); m.rotation.y = o.rot;
    if (o.tree) {
      o.mats = [];
      m.traverse(c => { if (c.isMesh) { c.material = c.material.clone(); c.material.transparent = true; o.mats.push(c.material); } });
      addOutlines(m, 0.045 / o.scale);
      o.outl = []; m.traverse(c => { if (c.userData.outline) o.outl.push(c); });
      o.obj = m; o.fade = 1;
      mapGroup.add(m);
    } else bake(groups, m);
  }
  // 지형지물 아래 넓은 그림자
  const sh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, depthWrite: false }), obs.length);
  obs.forEach((o, i) => {
    const sz = (o.block === 'box' ? Math.max(o.hx, o.hz) * 2.2 : o.br * 2.6) * (o.tree ? 1.5 : 1);
    _m.compose(_p.set(o.x + 0.25, 0.015, o.z + 0.2), _q.identity(), _s.set(sz, 1, sz)); sh.setMatrixAt(i, _m);
  });
  sh.renderOrder = 0; sh.userData.own = true;
  mapShadow = sh; sh.visible = G.opt.shadows;
  mapGroup.add(sh);
  // 맵 바깥: 울타리 뒤를 나무 숲으로 빙 둘러 "닫힌 경기장" 느낌
  for (let i = 0; i < 110; i++) {
    const side = i % 4, along = rand(-HALF - 8, HALF + 8), depth = HALF + rand(1.6, 9);
    const px = side < 2 ? along : (side === 2 ? -depth : depth), pz = side < 2 ? (side === 0 ? -depth : depth) : along;
    const m = cloneStatic(pick(FOREST));
    m.scale.setScalar(rand(3.2, 5)); m.position.set(px, 0, pz); m.rotation.y = Math.random() * 6.28;
    bake(forestGroups, m);
  }
  // 울타리
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < CFG.map.size / 2; i++) {
      const w = new THREE.Group();
      const f = cloneStatic('fence_simple'); f.scale.setScalar(2); f.position.z = 0.93;
      w.add(f);
      const along = -HALF + 1 + i * 2;
      w.rotation.y = [0, Math.PI, -Math.PI / 2, Math.PI / 2][side];
      if (side === 0) w.position.set(along, 0, -HALF);
      if (side === 1) w.position.set(along, 0, HALF);
      if (side === 2) w.position.set(-HALF, 0, along);
      if (side === 3) w.position.set(HALF, 0, along);
      bake(groups, w);
    }
  }
  // 풀·꽃 장식 (지나갈 수 있음)
  for (let i = 0; i < cfg.decor; i++) {
    const m = cloneStatic(pick(DECOR));
    m.scale.setScalar(rand(1.8, 2.8));
    m.position.set(rand(-HALF + 1, HALF - 1), 0, rand(-HALF + 1, HALF - 1)); m.rotation.y = Math.random() * 6.28;
    bake(decorGroups, m);
  }
  // 장식은 한 덩어리(한 번에 그림), 지형지물·울타리·숲은 합친 뒤 외곽선
  const mg = merged(groups), dg = merged(decorGroups), fg = merged(forestGroups);
  addOutlines(mg, 0.045); addOutlines(fg, 0.06);
  for (const g of [mg, dg, fg]) { g.traverse(o => { if (o.isMesh && !o.userData.outline) o.userData.own = true; }); mapGroup.add(g); }
  G.scene.add(mapGroup);
  run.obs = obs;
}

// 원(반지름 r)을 지형지물·울타리 밖으로 밀어낸다 → 벽을 따라 미끄러짐
function pushOut(e, r) {
  const lim = HALF - r - 0.05;
  e.x = clamp(e.x, -lim, lim); e.z = clamp(e.z, -lim, lim);
  let hit = false;
  for (const o of G.run.obs) {
    if (o.block === 'circle') {
      const dx = e.x - o.x, dz = e.z - o.z, d = Math.hypot(dx, dz), min = o.r + r;
      if (d < min) { const k = d > 1e-4 ? (min - d) / d : 0; e.x += dx * k; e.z += dz * k || 0.01; hit = true; }
    } else {
      const cx = clamp(e.x, o.x - o.hx, o.x + o.hx), cz = clamp(e.z, o.z - o.hz, o.z + o.hz);
      const dx = e.x - cx, dz = e.z - cz, d = Math.hypot(dx, dz);
      if (d < r) {
        if (d > 1e-4) { e.x += dx / d * (r - d); e.z += dz / d * (r - d); }
        else { // 상자 안: 가장 가까운 면으로
          const px = o.hx - Math.abs(e.x - o.x), pz = o.hz - Math.abs(e.z - o.z);
          if (px < pz) e.x = o.x + Math.sign(e.x - o.x || 1) * (o.hx + r); else e.z = o.z + Math.sign(e.z - o.z || 1) * (o.hz + r);
        }
        hit = true;
      }
    }
  }
  return hit;
}
function pointBlocked(x, z, pad = 0) {
  if (Math.abs(x) > HALF || Math.abs(z) > HALF) return true;
  for (const o of G.run.obs) {
    if (o.block === 'circle') { if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return true; }
    else if (Math.abs(x - o.x) < o.hx + pad && Math.abs(z - o.z) < o.hz + pad) return true;
  }
  return false;
}
// 두 점 사이에 지형지물이 있나 (근접 공격이 벽을 통과하지 않게)
function lineBlocked(ax, az, bx, bz) {
  const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (pointBlocked(ax + (bx - ax) * t, az + (bz - az) * t)) return true;
  }
  return false;
}

// ------------------------------------------------------------
// 캐릭터(플레이어·적) 공통
// ------------------------------------------------------------
function attachWeapon(c, kind) {
  let w;
  if (kind === 'sword' || kind === 'knife') {
    w = cloneStatic('weapon-sword');
    if (kind === 'knife') w.scale.setScalar(0.7);
    w.position.copy(HAND); c.arm.add(w);
  } else if (kind === 'spear') {
    w = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.9, 6), toonMat(0x9a6534)); shaft.position.y = 0.2; w.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 4), toonMat(0xdfe6ef)); tip.position.y = 0.74; w.add(tip);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 6), toonMat(0xe53935)); band.position.y = 0.62; w.add(band);
    addOutlines(w, 0.02);
    w.position.copy(HAND); c.arm.add(w);
  } else if (kind === 'hammer') {
    w = new THREE.Group();
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, 0.05), toonMat(0x7a4a24)); h.position.y = 0.15; w.add(h);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.15, 0.15), toonMat(0x8d96a6)); head.position.set(0, 0.4, 0); w.add(head);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.17, 0.17), toonMat(0xffb020)); cap.position.set(0.13, 0.4, 0); w.add(cap);
    addOutlines(w, 0.025);
    w.position.copy(HAND); c.arm.add(w);
  } else if (kind === 'axe') {
    w = new THREE.Group();
    const wood = toonMat(0x8a5a33), steel = toonMat(0xc9d2e0);
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.42, 0.045), wood); h.position.y = 0.14; w.add(h);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.035), steel); head.position.set(-0.09, 0.3, 0); w.add(head);
    addOutlines(w, 0.028);
    w.position.copy(HAND); c.arm.add(w);
  } else {
    // 총: 'holding-right' 자세에서 총구가 정면을 보게 회전값 계산
    w = cloneStatic(kind);
    w.scale.setScalar(kind === 'blaster-p' || kind === 'blaster-b' ? 0.6 : 0.7);
    const a = c.actions['holding-right'];
    a.reset().play(); c.mixer.update(0.05);
    c.root.updateMatrixWorld(true);
    const qa = new THREE.Quaternion(); c.arm.getWorldQuaternion(qa);
    const qr = new THREE.Quaternion(); c.root.getWorldQuaternion(qr);
    const rel = qr.invert().multiply(qa);           // 몸 기준 팔 회전
    const inv = rel.invert();
    w.quaternion.copy(inv).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI)); // 총구가 정면
    a.stop();
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(inv);   // 몸 정면 방향(팔 기준)
    w.position.copy(HAND).addScaledVector(fwd, 0.06);
    c.arm.add(w);
  }
  return w;
}

function playAnim(c, name, fade = 0.12, once = false, speed = 1) {
  const a = c.actions[name];
  if (!a) return;
  if (c.cur === name && !once) return;
  const prev = c.actions[c.cur];
  a.reset(); a.timeScale = speed;
  a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
  a.clampWhenFinished = once;
  a.play();
  if (prev && prev !== a) prev.crossFadeTo(a, fade, false);
  c.cur = name;
}

function setEmissive(c, r, g, b) { for (const m of c.mats) m.emissive.setRGB(r, g, b); }

// ------------------------------------------------------------
// 로비 장면 (장착 캐릭터가 천천히 회전)
// ------------------------------------------------------------
const lobby = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(32, 1, 0.1, 50), char: null, key: '' };
function buildLobby() {
  const s = lobby.scene;
  s.background = new THREE.Color(0x7cc45a);
  s.fog = new THREE.Fog(0x7cc45a, 12, 30);
  s.add(new THREE.HemisphereLight(0xffffff, 0x5c7a3a, 0.9));
  const l = new THREE.DirectionalLight(0xffffff, 1.6); l.position.set(-3, 6, 5); s.add(l);
  // 무대: 잔디 원판 + 흙 테두리
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.22, 32), toonMat(0x8fce5e));
  base.position.y = -0.11; s.add(base);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.45, 0.2, 32), toonMat(0xc99a5b));
  rim.position.y = -0.17; s.add(rim);
  addOutlines(base, 0.025); addOutlines(rim, 0.025);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 32).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x79c255 }));
  ground.position.y = -0.27; s.add(ground);
}
function lobbyDecor() {
  const s = lobby.scene;
  for (let i = 0; i < 7; i++) {
    const m = cloneStatic(pick(['grass', 'flower_redA', 'flower_yellowA', 'grass_large', 'flower_purpleA']));
    const a = i / 7 * 6.28 + 0.4; m.position.set(Math.cos(a) * 1.05, 0, Math.sin(a) * 1.05); m.scale.setScalar(1.6); s.add(m);
  }
  // 무대 뒤 나무들
  const trees = [['tree_pineTallA', -3.4, -5.2, 2.6], ['tree_oak', 2.6, -6.4, 2.6], ['tree_default', -0.8, -7.4, 2.8], ['tree_pineRoundC', 4.6, -4.6, 2.3],
    ['tree_cone', -5.6, -3.8, 2.4], ['tree_fat', 0.9, -9, 3], ['tree_pineTallA', 6.5, -7.5, 2.8], ['rock_largeA', 2.1, -2.4, 0.9], ['plant_bushDetailed', -2.2, -2.2, 1.5], ['plant_bushLarge', 3.4, -3, 1.4]];
  for (const [n, x, z, sc] of trees) {
    const m = cloneStatic(n); m.position.set(x, 0, z); m.scale.setScalar(sc); m.rotation.y = x * 2;
    addOutlines(m, 0.04 / sc); s.add(m);
  }
}
export function setLobbyCharacter(save, charId = save.equippedCharacter) {
  const wid = save.equippedWeapon;
  const key = JSON.stringify([charId, wid, save.armor, save.weaponLevels[wid] || 0, save.equippedSkin[charId] || false]);
  if (lobby.key === key) return;
  lobby.key = key;
  if (!lobby.decor) { lobby.decor = true; lobbyDecor(); }
  const rotY = lobby.char ? lobby.char.root.rotation.y : 0;
  if (lobby.char) lobby.scene.remove(lobby.char.root);
  const c = buildPlayerChar(save, charId, wid);
  c.root.rotation.y = rotY;
  playAnim(c, CFG.weapons[wid].type === 'ranged' ? 'holding-right' : 'idle');
  lobby.scene.add(c.root);
  lobby.char = c;
}
export function renderLobby(dt) {
  if (!lobby.char) return;
  lobby.char.root.rotation.y += dt * 0.5;
  lobby.char.mixer.update(dt);
  G.renderer.render(lobby.scene, lobby.cam);
}
function weaponModel(id) { return { sword: 'sword', axe: 'axe', pistol: 'blaster-k', mg: 'blaster-p', shotgun: 'blaster-l', flame: 'blaster-b', spear: 'spear', hammer: 'hammer' }[id]; }
// 무기 +5: 금빛
function goldWeapon(w) {
  w.traverse(o => { if (o.isMesh && !o.userData.outline) { o.material = o.material.clone(); o.material.emissive = new THREE.Color(0xffb300); o.material.emissiveIntensity = 0.45; } });
}
// 장비 모양: 투구(머리), 가슴판(몸통), 장화(다리). 0 없음, 1 나무, 2 철, 3 금
function attachArmor(c, armor) {
  const bones = {}; c.root.traverse(o => { if (o.isBone || o.type === 'Bone' || o.name) bones[o.name] = o; });
  const col = (lv) => toonMat(CFG.armor.colors[lv - 1]);
  const add = (bone, mesh) => { if (!bones[bone]) return; addOutlines(mesh, 0.012); bones[bone].add(mesh); };
  if (armor.helmet) {
    const g = new THREE.Group(), m = col(armor.helmet);
    // 머리 윗부분을 덮는 둥근 투구 + 테 + 가운데 줄
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), m);
    dome.scale.set(0.245, 0.13, 0.19); dome.position.set(0, 0.27, 0); g.add(dome);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.035, 14), m); rim.scale.set(1, 1, 0.78); rim.position.set(0, 0.27, 0); g.add(rim);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.36), m); ridge.position.set(0, 0.395, 0); g.add(ridge);
    add('head', g);
  }
  if (armor.body) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.06), col(armor.body)); m.position.set(0, 0.1, 0.15);
    add('torso', m);
  }
  if (armor.boots) {
    for (const leg of ['leg-left', 'leg-right']) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.17), col(armor.boots)); m.position.set(0, -0.14, 0.015);
      add(leg, m);
    }
  }
}
function buildPlayerChar(save, chId, wid) {
  const ch = CFG.characters.find(c => c.id === chId) || CFG.characters[0];
  const skin = !!(save.equippedSkin && save.equippedSkin[ch.id]);
  const c = makeCharacter(ch.model, skin);
  c.root.scale.setScalar(CHAR_SCALE);
  const w = attachWeapon(c, weaponModel(wid));
  if ((save.weaponLevels[wid] || 0) >= CFG.weaponUp.max) goldWeapon(w);
  attachArmor(c, save.armor);
  return c;
}

// ------------------------------------------------------------
// 판 시작
// ------------------------------------------------------------
export function startRun(save, items = []) {
  const up = save.upgrades, U = CFG.upgrades;
  const wid = save.equippedWeapon;
  const ch = CFG.characters.find(c => c.id === save.equippedCharacter) || CFG.characters[0];
  const pas = ch.passive || {};
  const clv = save.characterLevels[ch.id] || 1, wlv = save.weaponLevels[wid] || 0;
  const AR = CFG.armor, armV = (k) => save.armor[k] ? AR[k].vals[save.armor[k] - 1] : 0;
  const it = new Set(items), S = CFG.skills[ch.skill], CL = CFG.charLevel;
  const run = {
    t: 0, kills: 0, level: 1, xp: 0, coins: 0, over: false, deadT: -1,
    weaponId: wid, w: CFG.weapons[wid], wlv,
    abil: {}, cards: {},
    charId: ch.id, skill: ch.skill, S, clv,
    skillCd: 0, skillMax: S.cd * (1 - CL.cdPer * (clv - 1)), skillPow: 1 + CL.powerPer * (clv - 1), skillReady: 0,
    maxHp: Math.round((CFG.player.hp + up.hp * U.hp.per + armV('helmet')) * (1 + (pas.hp || 0))),
    atkMul: 1 + up.atk * U.atk.per,
    wMul: 1 + wlv * CFG.weaponUp.dmgPer,
    spdMul: (1 + up.speed * U.speed.per) * (1 + (pas.speed || 0)) * (1 + armV('boots')),
    intervalMul: wlv >= CFG.weaponUp.intervalAt ? 1 - CFG.weaponUp.intervalCut : 1,
    magnet: CFG.player.pickupRange + (it.has('magnet') ? CFG.items.magnet.range : 0),
    xpMul: 1 + (pas.xp || 0), rangeMul: 1 + (pas.range || 0), abilMul: 1 + (pas.abil || 0),
    coinMul: (1 + (pas.coin || 0)) * (it.has('charm') ? 1 + CFG.items.charm.coin : 1),
    dmgTaken: 1 - armV('body'),
    items: [...it], feather: it.has('feather'), featherUsed: false,
    pendingLv: it.has('rush') ? CFG.items.rush.startLv - 1 : 0, statOnly: it.has('rush') ? CFG.items.rush.startLv - 1 : 0,
    spawnT: 1, hordeT: CFG.diff.hordeFrom, lastHorde: '', met: {}, spawnQ: [],
    shake: 0, shakeAmp: 1, vign: 0, shieldT: 0,
  };
  run.hp = run.maxHp;
  for (const k in CFG.abilities) run.abil[k] = 0;
  G.run = run; G.hitstop = 0;
  buildMap(run);
  // 기존 적·탄·구슬·스킬 정리
  for (const e of enemies) { e.alive = false; e.c.root.visible = false; if (e.fan) e.fan.visible = false; }
  bullets.length = 0; ebullets.length = 0; hazards.length = 0; pickups.length = 0; parts.length = 0; flashes.length = 0; dmgNums.forEach(d => { d.t = 0; d.el.style.display = 'none'; });
  clearSkills();
  // 플레이어
  if (player.c) G.scene.remove(player.c.root);
  const c = buildPlayerChar(save, ch.id, wid);
  G.scene.add(c.root);
  Object.assign(player, { c, x: 0, z: 0, face: 0, inv: 0, atkT: 0.2, aimDir: { x: 0, z: -1 }, moving: false, oneShot: 0, vx: 0, vz: 0,
    squashT: 0, dustT: 0, lungeT: 0, flashT: 0, rollT: 0, rollDir: null, lastMove: null, flaming: false });
  c.cur = '';
  playAnim(c, 'idle');
  G.camPos = new THREE.Vector3(0, 0, 0);
  updateCamera(1, true);
}

// ------------------------------------------------------------
// 플레이어
// ------------------------------------------------------------
const player = {};
export function getPlayer() { return player; }

function updatePlayer(dt, input) {
  const run = G.run, c = player.c, F = CFG.fx;
  const spd = CFG.player.speed * run.spdMul;
  // 이동: 손을 떼면 바로 멈춤(관성 없음)
  const mx = input.move.x, mz = input.move.z;
  const ml = Math.hypot(mx, mz);
  const wasMoving = player.moving, ox = player.x, oz = player.z;
  player.moving = ml > 0.05 || player.rollT > 0;
  if (player.rollT > 0) {   // 구르기
    const S = CFG.skills.roll, v = S.dist / S.time;
    player.rollT -= dt;
    player.x += player.rollDir.x * v * dt; player.z += player.rollDir.z * v * dt;
    pushOut(player, CFG.player.radius);
    player.dustT -= dt;
    if (player.dustT <= 0) { player.dustT = 0.05; dust(player.x, player.z, 1); }
  } else if (ml > 0.05) {
    player.lastMove = { x: mx / ml, z: mz / ml };   // 구르기 방향용
    const k = Math.min(1, ml);
    player.x += mx / ml * spd * k * dt; player.z += mz / ml * spd * k * dt;
    pushOut(player, CFG.player.radius);
    // 걸을 때 발밑 먼지
    player.dustT -= dt;
    if (player.dustT <= 0) { player.dustT = F.dustEvery; dust(player.x, player.z, 2 + (Math.random() < 0.5 ? 1 : 0)); }
  }
  player.vx = (player.x - ox) / dt; player.vz = (player.z - oz) / dt;   // 적이 갈 곳을 예측할 때 씀
  if (wasMoving !== player.moving) player.squashT = F.squashTime;
  // 조준
  let aiming = input.aiming;
  let ax = input.aim.x, az = input.aim.z;
  // 자동 조준: 조준 쪽을 누르고 있으면 방향과 상관없이 가장 가까운 적
  if (aiming && G.opt.aimAssist === 'auto') input.aimAuto = true;
  // 조준 보조: 민 방향 15도 안의 가장 가까운 적에게 맞춤
  else if (aiming && !input.aimAuto && G.opt.aimAssist === 'assist' && (ax || az)) {
    const S = CFG.settings, la = Math.hypot(ax, az), cosMax = Math.cos(S.aimAssistDeg * D2R);
    let best = null, bd = S.aimAssistRange;
    for (const e of enemies) {
      if (!e.alive || e.dying) continue;
      const dx = e.x - player.x, dz = e.z - player.z, d = Math.hypot(dx, dz);
      if (d < bd && (dx * ax + dz * az) / (d * la) >= cosMax) { bd = d; best = e; }
    }
    if (best) { ax = best.x - player.x; az = best.z - player.z; }
  }
  if (aiming && input.aimAuto) { const t = nearestEnemy(player.x, player.z, 14); if (t) { ax = t.x - player.x; az = t.z - player.z; } else if (!(ax || az)) { ax = player.aimDir.x; az = player.aimDir.z; } }
  if (!aiming && CFG.input.autoAimNearest) { const t = nearestEnemy(player.x, player.z, 10); if (t) { aiming = true; ax = t.x - player.x; az = t.z - player.z; } }
  if (aiming && (ax || az)) { const l = Math.hypot(ax, az); player.aimDir = { x: ax / l, z: az / l }; }
  player.aimingNow = aiming;
  // 바라보는 방향
  let target = player.face;
  if (player.rollT > 0) target = Math.atan2(player.rollDir.x, player.rollDir.z);
  else if (aiming) target = Math.atan2(player.aimDir.x, player.aimDir.z);
  else if (ml > 0.05) target = Math.atan2(mx, mz);
  let d = target - player.face; d = Math.atan2(Math.sin(d), Math.cos(d));
  player.face += d * Math.min(1, dt * 18);
  // 스킬
  if (run.skillCd > 0) { run.skillCd -= dt; if (run.skillCd <= 0) { run.skillCd = 0; run.skillReady = G.opt.skillAlert ? CFG.skillBtn.readyFlash : 0; if (G.opt.skillAlert) sfx('ready'); } }
  if (run.skillReady > 0) run.skillReady -= dt;
  if (input.skill && run.skillCd <= 0) useSkill(aiming, ml > 0.05 ? { x: mx / ml, z: mz / ml } : null);
  // 공격
  player.atkT -= dt;
  player.flaming = !!run.w.flame && aiming && player.rollT <= 0;
  if (player.rollT > 0) { /* 구르는 중엔 공격 안 함 */ }
  else if (input.tap) {   // 톡: 가까운 적에게 1회
    const t = nearestEnemy(player.x, player.z, 14);
    if (t) { const dx = t.x - player.x, dz = t.z - player.z, l = Math.hypot(dx, dz); player.aimDir = { x: dx / l, z: dz / l }; player.face = Math.atan2(dx, dz); }
    if (player.atkT <= 0.05) attack();
  } else if (aiming && player.atkT <= 0) attack();
  if (player.flaming) flameFx(dt);
  // 동작
  player.oneShot -= dt;
  if (player.oneShot <= 0) {
    if (player.moving) playAnim(c, 'sprint', 0.1, false, Math.max(0.8, spd / 4.5));
    else playAnim(c, run.w.type === 'ranged' && aiming ? 'holding-right' : 'idle');
  }
  // 무적 깜빡임(구르기·부활 무적 중엔 깜빡이지 않음)
  if (player.inv > 0) { player.inv -= dt; c.root.visible = player.rollT > 0 || player.inv <= 0 || Math.floor(player.inv * 20) % 2 === 0; }
  else c.root.visible = true;
  // 맞았을 때 흰 깜빡임
  if (player.flashT > 0) { player.flashT -= dt; { const v = player.flashT > 0 ? flashK() : 0; setEmissive(c, v, v, v); } }
  // 찌그러짐(1.0 → 1.08 → 1.0), 공격 쏠림, 구르기 회전
  let sq = 0;
  if (player.squashT > 0) { player.squashT -= dt; sq = Math.sin(Math.PI * (1 - Math.max(0, player.squashT) / F.squashTime)) * F.squash; }
  c.root.scale.set(CHAR_SCALE * (1 - sq * 0.5), CHAR_SCALE * (1 + sq), CHAR_SCALE * (1 - sq * 0.5));
  let lx = 0, lz = 0;
  if (player.lungeT > 0) { player.lungeT -= dt; const k = Math.sin(Math.PI * Math.max(0, player.lungeT) / 0.1) * F.lunge; lx = player.aimDir.x * k; lz = player.aimDir.z * k; }
  let ly = 0, pitch = 0;
  if (player.rollT > 0) { const p = 1 - player.rollT / CFG.skills.roll.time; pitch = p * Math.PI * 2; ly = Math.sin(Math.PI * p) * 0.45; }
  c.root.position.set(player.x + lx, ly, player.z + lz);
  c.root.rotation.set(pitch, player.face, 0, 'YXZ');
  c.mixer.update(dt);
  P.playerDisc.position.set(player.x, 0.02, player.z);
}
function dust(x, z, n) {
  for (let i = 0; i < n; i++) spawnFx({ x: x + rand(-0.25, 0.25), y: 0.12, z: z + rand(-0.25, 0.25), vx: rand(-0.5, 0.5), vy: rand(0.4, 0.9), vz: rand(-0.5, 0.5), life: 0.45, color: 0xe6d6ad, scale: rand(0.6, 0.9), puff: true, grow: 0.8 });
}

function weaponDmg() { const r = G.run; return r.w.dmg * r.atkMul * r.wMul; }
function attack() {
  const run = G.run, w = run.w;
  player.atkT = w.interval * run.intervalMul;
  const dir = player.aimDir;
  if (w.flame) { flameTick(dir); return; }
  player.lungeT = 0.1;
  if (w.type === 'ranged') {
    fireRanged(dir);
    if (!player.moving) { playAnim(player.c, 'holding-right-shoot', 0.05, true, 1); player.oneShot = 0.12; }
    // 총구 불꽃 0.05초
    muzzle(player.x + dir.x * 0.85, 0.95, player.z + dir.z * 0.85, w.pellets ? 1.3 : 0.9);
    sfx(w.pellets ? 'shotgun' : 'shot');
  } else {
    meleeSwing(dir);
    sfx(w.stun ? 'hammer' : w.shape === 'line' ? 'thrust' : 'swing');
    const spd = Math.max(1, 0.42 / Math.max(0.15, player.atkT * 0.9));
    playAnim(player.c, 'attack-melee-right', 0.05, true, spd); player.oneShot = 0.42 / spd;
  }
}
function muzzle(x, y, z, s = 1) { if (flashes.length < 40) flashes.push({ x, y, z, t: CFG.fx.muzzle, max: CFG.fx.muzzle, s, color: 0xffd45a }); }

// 원거리: 쌍발·부채꼴·앞뒤 발사 조합, 한 번에 최대 12발 (산탄총은 20발)
function fireRanged(dir) {
  const run = G.run, w = run.w, A = run.abil;
  let fanN = A.fan ? 3 + 2 * (A.fan - 1) : 1;
  const fanAng = A.fan ? 30 + 15 * (A.fan - 1) : 0;
  let twinN = A.twin ? A.twin + 1 : 1;
  const dirs = [0];
  if (A.back >= 1) dirs.push(180);
  if (A.back >= 2) dirs.push(90, -90);
  if (A.back >= 3) dirs.push(45, -45, 135, -135);
  const pel = w.pellets || 1;
  const budget = Math.max(1, Math.floor((w.pellets ? CFG.maxPellets : CFG.maxBulletsPerShot) / dirs.length / pel));
  while (fanN * twinN > budget) { if (fanN > 1 && fanN >= twinN) fanN--; else if (twinN > 1) twinN--; else fanN--; }
  const base = Math.atan2(dir.x, dir.z) + (w.spread && !w.pellets ? rand(-w.spread, w.spread) * D2R : 0);
  const dmg = weaponDmg();
  const maxDist = w.maxDist * run.rangeMul;
  for (const dd of dirs) {
    for (let i = 0; i < fanN; i++) {
      const fa = base + dd * D2R + (fanN > 1 ? (-fanAng / 2 + i * fanAng / (fanN - 1)) * D2R : 0);
      for (let k = 0; k < pel; k++) {
        const a = fa + (pel > 1 ? (-w.spread / 2 + w.spread * (k + rand(0.2, 0.8)) / pel) * D2R : 0);
        const fx = Math.sin(a), fz = Math.cos(a);
        for (let j = 0; j < twinN; j++) {
          const off = (j - (twinN - 1) / 2) * CFG.twinGap;
          spawnBullet({
            x: player.x + fx * 0.5 + fz * off, z: player.z + fz * 0.5 - fx * off,
            vx: fx * w.speed * (pel > 1 ? rand(0.9, 1.1) : 1), vz: fz * w.speed * (pel > 1 ? rand(0.9, 1.1) : 1), maxDist: maxDist * (pel > 1 ? rand(0.85, 1) : 1), dmg,
            kind: A.water ? 'water' : 'bullet', pierce: A.water ? A.water : 0,
            homing: A.homing ? (180 + 90 * (A.homing - 1)) * run.abilMul * D2R : 0,
            fire: A.fire, size: A.water ? CFG.water.startSize : 0.15,
            maxSize: CFG.water.endSize + CFG.water.sizePerLevel * (A.water - 1),
            falloff: !!w.pellets, small: pel > 1,
          });
        }
      }
    }
  }
}

// 화염방사기: 불줄기 방향들(쌍발=나란히, 부채꼴=퍼짐, 앞뒤=뒤·옆)
function flameDirs(dir) {
  const A = G.run.abil, out = [];
  const base = Math.atan2(dir.x, dir.z);
  const fanN = A.fan ? 3 + 2 * (A.fan - 1) : 1, fanAng = A.fan ? 30 + 15 * (A.fan - 1) : 0;
  const twinN = A.twin ? A.twin + 1 : 1;
  const dirs = [0];
  if (A.back >= 1) dirs.push(180);
  if (A.back >= 2) dirs.push(90, -90);
  if (A.back >= 3) dirs.push(45, -45, 135, -135);
  for (const dd of dirs) for (let i = 0; i < fanN; i++) for (let j = 0; j < twinN; j++) {
    if (out.length >= CFG.maxFlameStreams) return out;
    const a = base + dd * D2R + (fanN > 1 ? (-fanAng / 2 + i * fanAng / (fanN - 1)) * D2R : 0);
    out.push({ a, off: (j - (twinN - 1) / 2) * 0.45 });
  }
  return out;
}
function flameTick(dir) {
  const run = G.run, w = run.w, A = run.abil;
  const range = w.maxDist * run.rangeMul, half = w.arc / 2 * D2R;
  const dmg = weaponDmg(), hit = new Set();
  for (const s of flameDirs(dir)) {
    const ox = player.x + Math.cos(s.a) * s.off, oz = player.z - Math.sin(s.a) * s.off;
    for (const e of enemies) {
      if (!e.alive || e.dying || hit.has(e)) continue;
      const dx = e.x - ox, dz = e.z - oz, d = Math.hypot(dx, dz);
      if (d - e.r > range) continue;
      let da = Math.atan2(dx, dz) - s.a; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > half && d > e.r + 0.4) continue;
      if (lineBlocked(ox, oz, e.x, e.z)) continue;
      hit.add(e);
      damageEnemy(e, dmg, false, { quietSfx: true });
      if (e.alive && !e.dying) burnFor(e, w.burnTime, w.burnDps + (A.fire ? CFG.burn.dpsPerLevel * A.fire * run.abilMul : 0));
    }
  }
  if (hit.size) sfx('hit');
}
function flameFx(dt) {
  const run = G.run, w = run.w;
  player.flameFxT = (player.flameFxT || 0) - dt;
  if (player.flameFxT > 0) return;
  player.flameFxT = 0.035;
  const range = w.maxDist * run.rangeMul, sp = range / 0.42;
  for (const s of flameDirs(player.aimDir)) {
    const a = s.a + rand(-w.arc / 2, w.arc / 2) * D2R * 0.7;
    const ox = player.x + Math.cos(s.a) * s.off + Math.sin(s.a) * 0.7, oz = player.z - Math.sin(s.a) * s.off + Math.cos(s.a) * 0.7;
    spawnFx({ x: ox, y: 0.9, z: oz, vx: Math.sin(a) * sp, vy: rand(0.2, 0.9), vz: Math.cos(a) * sp, life: 0.42, color: Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, scale: 0.7, puff: true, grow: 2.2, drag: 1.5 });
  }
  if ((player.flameSnd = (player.flameSnd || 0) - 0.035) <= 0) { player.flameSnd = 0.18; sfx('flame'); }
}

function meleeSwing(dir) {
  const run = G.run, w = run.w, A = run.abil;
  const dmg = weaponDmg();
  const face = Math.atan2(dir.x, dir.z);
  const line = w.shape === 'line' && !A.spin;
  const range = line ? w.range : (w.shape === 'line' ? w.range * 0.7 : w.range) + (A.spin ? 0.5 * (A.spin - 1) * run.abilMul : 0);
  const arc = A.spin ? 360 : (w.arc || 0);
  let hitAny = false;
  for (const e of enemies) {
    if (!e.alive || e.dying) continue;
    const dx = e.x - player.x, dz = e.z - player.z, d = Math.hypot(dx, dz);
    if (line) {
      // 창: 앞으로 뻗은 직선(길이 range, 폭 width). 지나가는 적 모두
      const along = dx * dir.x + dz * dir.z, side = Math.abs(dx * dir.z - dz * dir.x);
      if (along < -0.3 || along > range + e.r || side > w.width / 2 + e.r) continue;
    } else {
      if (d - e.r > range) continue;
      if (arc < 360) {
        let da = Math.atan2(dx, dz) - face; da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(da) > arc / 2 * D2R && d > e.r + 0.3) continue;
      }
    }
    if (lineBlocked(player.x, player.z, e.x, e.z)) continue;
    hitAny = true;
    damageEnemy(e, dmg, false);
    if (A.fire) burn(e, A.fire);
    if (w.stun && e.alive && !e.dying) { e.stunT = w.stun; e.state = 'chase'; if (e.fan) e.fan.visible = false; setEmissive(e.c, 0, 0, 0); }
    if (w.knockback && e.alive && !e.dying && e.type !== 'brute') {
      e.x += dx / (d || 1) * w.knockback; e.z += dz / (d || 1) * w.knockback; pushOut(e, e.r);
    } else if (w.knockback && e.alive) { e.x += dx / (d || 1) * w.knockback * 0.4; e.z += dz / (d || 1) * w.knockback * 0.4; pushOut(e, e.r); }
  }
  // 궤적 0.15초
  const s = P.swings.find(s => s.t <= 0) || P.swings[0];
  s.m.geometry = line ? spearGeo(range, w.width) : swingGeo(range, arc);
  s.m.position.set(player.x, 0.5, player.z); s.m.rotation.set(0, face, 0);
  s.m.material.color.set(A.fire ? 0xffb347 : 0xffffff);
  s.t = CFG.swingShow; s.m.visible = true;
  if (w.stun) { shockwave(player.x, player.z, range, 0.25, 0xfff2c0); shake(0.1, 0.6); for (let i = 0; i < 8; i++) dust(player.x + Math.sin(i) * range * 0.8, player.z + Math.cos(i) * range * 0.8, 1); }
  // 검기
  if (A.wave) {
    const wd = dmg * (0.6 + 0.2 * (A.wave - 1)) * run.abilMul;
    spawnBullet({ x: player.x + dir.x * 0.6, z: player.z + dir.z * 0.6, vx: dir.x * 13, vz: dir.z * 13,
      maxDist: 6 + 2 * (A.wave - 1), dmg: wd, kind: 'wave', pierce: 999, fire: A.fire, size: 0.7 });
  }
  return hitAny;
}
const spearGeoCache = {};
function spearGeo(len, width) {
  const k = len.toFixed(2);
  if (!spearGeoCache[k]) {
    const sh = new THREE.Shape();
    sh.moveTo(-width * 0.3, 0.3); sh.lineTo(width * 0.3, 0.3); sh.lineTo(width * 0.12, len); sh.lineTo(0, len + 0.35); sh.lineTo(-width * 0.12, len); sh.closePath();
    const g = new THREE.ShapeGeometry(sh); g.rotateX(Math.PI / 2);
    spearGeoCache[k] = g;
  }
  return spearGeoCache[k];
}

function shake(t, amp = 1) { const r = G.run; if (!G.shakeOn || !r) return; if (t >= r.shake) { r.shake = t; r.shakeAmp = amp; } }
function shockwave(x, z, r, t, color) {
  const w = P.waves.find(w => w.t <= 0) || P.waves[0];
  w.t = w.max = t; w.r = r; w.m.position.set(x, 0.06, z); w.m.material.color.set(color); w.m.visible = true;
}

function hurtPlayer(dmg, sx, sz) {
  const run = G.run, F = CFG.fx;
  if (player.inv > 0 || run.grace > 0 || run.over || player.rollT > 0) return;
  dmg *= run.dmgTaken;
  if (run.shieldT > 0) dmg *= 1 - CFG.skills.shield.reduce;
  run.hp -= dmg;
  player.inv = CFG.player.invuln;
  player.flashT = F.playerFlash;
  // 맞은 반대쪽으로 0.2m
  if (sx !== undefined) {
    const dx = player.x - sx, dz = player.z - sz, l = Math.hypot(dx, dz) || 1;
    player.x += dx / l * F.playerKnock; player.z += dz / l * F.playerKnock; pushOut(player, CFG.player.radius);
  }
  shake(F.shakeTime, 1); run.vign = F.vignetteTime;
  sfx('hurt'); G.hooks.vib?.(CFG.settings.vibHit);
  spawnDmgNum(player.x, 1.6, player.z, Math.round(dmg), '#ff6b6b');
  if (run.hp <= 0 && run.feather && !run.featherUsed) {
    // 부활 깃털: 체력 50%로 일어나고 주변 적을 밀침, 2초 무적
    run.featherUsed = true; run.hp = Math.round(run.maxHp * 0.5);
    player.inv = 2;
    for (const e of enemies) {
      if (!e.alive || e.dying) continue;
      const dx = e.x - player.x, dz = e.z - player.z, d = Math.hypot(dx, dz) || 1;
      if (d < 6) { e.x += dx / d * 4; e.z += dz / d * 4; pushOut(e, e.r); e.stunT = 0.6; e.state = 'chase'; if (e.fan) e.fan.visible = false; }
    }
    for (const b of ebullets) b.life = 0;
    hazards.length = 0;
    shockwave(player.x, player.z, 6, 0.4, 0xfff3a0); pillar(true); sfx('revive');
    G.hooks.toast(t('revived'));
    G.hooks.hud();
    return;
  }
  if (run.hp <= 0) {
    run.hp = 0; run.over = true; run.deadT = F.deathToResult;
    playAnim(player.c, 'die', 0.05, true); player.oneShot = 99;
    player.inv = 0; player.c.root.visible = true; setEmissive(player.c, 0, 0, 0);
    sfx('death');
  }
  G.hooks.hud();
}

// ------------------------------------------------------------
// 스킬 (캐릭터마다 1개)
// ------------------------------------------------------------
const traps = [], meteors = [], turrets = [];
let shieldMesh = null;
function clearSkills() {
  for (const a of [traps, meteors, turrets]) { for (const o of a) { if (o.obj) G.scene.remove(o.obj); if (o.mark) G.scene.remove(o.mark); } a.length = 0; }
  if (shieldMesh) shieldMesh.visible = false;
}
function skillDir(aiming) {
  if (aiming) return { ...player.aimDir };
  const t = nearestEnemy(player.x, player.z, 14);
  if (t) { const dx = t.x - player.x, dz = t.z - player.z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l }; }
  return { x: Math.sin(player.face), z: Math.cos(player.face) };
}
function skillDmg(base) { const r = G.run; return base * r.atkMul * r.skillPow; }
function useSkill(aiming, move) {
  const run = G.run, S = run.S, pow = run.skillPow;
  // 구르기는 적 쪽이 아니라 움직이는 방향으로(멈춰 있으면 마지막으로 움직인 방향)
  const dir = run.skill === 'roll'
    ? (move || player.lastMove || { x: Math.sin(player.face), z: Math.cos(player.face) })
    : skillDir(aiming);
  run.skillCd = run.skillMax;
  switch (run.skill) {
    case 'roll': {
      player.rollT = S.time; player.rollDir = dir; player.inv = Math.max(player.inv, S.time); player.oneShot = S.time;
      sfx('roll'); break;
    }
    case 'trap': {
      if (traps.length >= S.max) { const o = traps.shift(); G.scene.remove(o.obj); }
      const obj = trapMesh(); obj.position.set(player.x, 0.02, player.z); G.scene.add(obj);
      traps.push({ x: player.x, z: player.z, life: S.life * pow, obj, snapT: 0 });
      sfx('trap'); break;
    }
    case 'whirl': {
      let n = 0;
      for (const e of enemies) {
        if (!e.alive || e.dying) continue;
        const dx = e.x - player.x, dz = e.z - player.z, d = Math.hypot(dx, dz) || 0.01;
        if (d - e.r > S.radius) continue;
        const push = e.type === 'brute' ? S.push * 0.5 : S.push;
        e.x += dx / d * push; e.z += dz / d * push; pushOut(e, e.r);
        e.slowT = S.slowTime * pow; e.state = 'chase'; if (e.fan) e.fan.visible = false; setEmissive(e.c, 0, 0, 0);
        damageEnemy(e, skillDmg(S.dmg), false, { noCrit: true }); n++;
      }
      shockwave(player.x, player.z, S.radius, 0.35, 0xf3dc9a);
      for (let i = 0; i < 26; i++) {
        const a = i / 26 * Math.PI * 2, r = rand(0.6, 1.4);
        spawnFx({ x: player.x + Math.sin(a) * r, y: rand(0.2, 1.4), z: player.z + Math.cos(a) * r, vx: Math.sin(a + 1.2) * 7, vy: rand(0.5, 2), vz: Math.cos(a + 1.2) * 7, life: 0.5, color: Math.random() < 0.5 ? 0xe9cf8a : 0xd4b06a, scale: 0.7, puff: true, grow: 1, drag: 2.5 });
      }
      if (n) hitstop();
      sfx('whirl'); break;
    }
    case 'shield': {
      run.shieldT = S.time * pow;
      if (!shieldMesh) {
        const g = new THREE.SphereGeometry(1.25, 24, 12, Math.PI / 2 - S.arc / 2 * D2R, S.arc * D2R, 0.15 * Math.PI, 0.55 * Math.PI);
        shieldMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
        G.scene.add(shieldMesh);
      }
      shieldMesh.visible = true;
      sfx('shield'); break;
    }
    case 'meteor': {
      const tx = clamp(player.x + dir.x * S.dist, -HALF + 1, HALF - 1), tz = clamp(player.z + dir.z * S.dist, -HALF + 1, HALF - 1);
      const mark = meteorMark(S.radius); mark.position.set(tx, 0.05, tz); G.scene.add(mark);
      const obj = meteorRock(); obj.position.set(tx + 3, 14, tz - 3); G.scene.add(obj);
      meteors.push({ x: tx, z: tz, t: S.delay, obj, mark });
      sfx('meteor'); break;
    }
    case 'turret': {
      while (turrets.length >= S.max) { const o = turrets.shift(); G.scene.remove(o.obj); }
      const sx = player.x + dir.z * 1.1, sz = player.z - dir.x * 1.1;
      const p = { x: sx, z: sz }; pushOut(p, 0.4);
      const obj = turretMesh(); obj.position.set(p.x, 0, p.z); G.scene.add(obj);
      turrets.push({ x: p.x, z: p.z, life: S.life * pow, fireT: 0.2, obj, head: obj.userData.head, born: 0 });
      dust(p.x, p.z, 4);
      sfx('turret'); break;
    }
  }
  G.hooks.hud();
}
function hitstop() { G.hitstop = Math.max(G.hitstop || 0, CFG.fx.hitstop); }
function updateSkills(dt) {
  const run = G.run, S = run.S, pow = run.skillPow;
  // 방패
  if (run.shieldT > 0) {
    run.shieldT -= dt;
    shieldMesh.position.set(player.x, 0, player.z); shieldMesh.rotation.y = player.face;
    shieldMesh.material.opacity = 0.32 + Math.sin(G.time * 18) * 0.08 * (run.shieldT < 0.6 ? 2 : 1);
    if (run.shieldT <= 0) shieldMesh.visible = false;
  }
  // 덫
  for (let i = traps.length - 1; i >= 0; i--) {
    const t = traps[i];
    if (t.snapT > 0) { t.snapT -= dt; t.obj.scale.setScalar(1 + Math.sin((0.35 - t.snapT) * 30) * 0.12); if (t.snapT <= 0) { G.scene.remove(t.obj); traps.splice(i, 1); } continue; }
    t.life -= dt;
    if (t.life <= 0) { G.scene.remove(t.obj); traps.splice(i, 1); continue; }
    for (const e of enemies) {
      if (!e.alive || e.dying) continue;
      if (Math.hypot(e.x - t.x, e.z - t.z) < CFG.skills.trap.radius + e.r * 0.5) {
        e.rootT = CFG.skills.trap.root * pow; e.state = 'chase'; if (e.fan) e.fan.visible = false; setEmissive(e.c, 0, 0, 0);
        damageEnemy(e, skillDmg(CFG.skills.trap.dmg), false, { noCrit: true });
        t.snapT = 0.35; t.obj.userData.teeth.forEach(m => m.children[0].rotation.x = 0.7);
        hitstop(); sfx('snap');
        for (let k = 0; k < 6; k++) spawnPart(t.x, 0.3, t.z, 0xc0c6d0, 0.6);
        break;
      }
    }
  }
  // 운석
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i], M = CFG.skills.meteor;
    m.t -= dt;
    const k = 1 - Math.max(0, m.t) / M.delay;
    m.obj.position.set(m.x + 3 * (1 - k), 14 * (1 - k * k) + 0.5 * k * k, m.z - 3 * (1 - k));
    m.obj.rotation.x += dt * 6; m.obj.rotation.z += dt * 4;
    m.mark.material.opacity = 0.35 + 0.25 * Math.sin(G.time * 20);
    m.mark.scale.setScalar(0.6 + 0.4 * k);
    if (Math.random() < 0.6) spawnFx({ x: m.obj.position.x, y: m.obj.position.y + 0.3, z: m.obj.position.z, vx: rand(-0.3, 0.3), vy: 1, vz: rand(-0.3, 0.3), life: 0.4, color: Math.random() < 0.5 ? 0xff7a1a : 0xffd23f, scale: 1, puff: true, grow: 1.2 });
    if (m.t <= 0) {
      G.scene.remove(m.obj); G.scene.remove(m.mark); meteors.splice(i, 1);
      let n = 0;
      for (const e of enemies) {
        if (!e.alive || e.dying) continue;
        if (Math.hypot(e.x - m.x, e.z - m.z) - e.r > M.radius) continue;
        damageEnemy(e, skillDmg(M.dmg), false, { noCrit: true }); n++;
        if (e.alive && !e.dying) burnFor(e, M.burnTime * pow, M.burnDps * pow);
      }
      explosion(m.x, m.z, M.radius);
      if (n) hitstop();
    }
  }
  // 포탑
  for (let i = turrets.length - 1; i >= 0; i--) {
    const t = turrets[i], T = CFG.skills.turret;
    t.life -= dt; t.born += dt;
    t.obj.scale.setScalar(Math.min(1, t.born / 0.15) * (t.life < 0.3 ? Math.max(0.01, t.life / 0.3) : 1));
    if (t.life <= 0) { G.scene.remove(t.obj); turrets.splice(i, 1); dust(t.x, t.z, 4); continue; }
    const e = nearestEnemy(t.x, t.z, T.range);
    if (e) {
      const want = Math.atan2(e.x - t.x, e.z - t.z);
      t.head.rotation.y = turnTo(t.head.rotation.y, want, dt * 14);
      t.fireT -= dt;
      if (t.fireT <= 0) {
        t.fireT += T.rate;
        const fx = Math.sin(want), fz = Math.cos(want);
        spawnBullet({ x: t.x + fx * 0.5, z: t.z + fz * 0.5, vx: fx * 18, vz: fz * 18, maxDist: T.range + 1, dmg: skillDmg(T.dmg), kind: 'bullet', pierce: 0, turret: true, size: 0.15 });
        muzzle(t.x + fx * 0.6, 0.85, t.z + fz * 0.6, 0.6);
        sfx('tshot');
      }
    } else t.fireT = Math.min(t.fireT, 0.1);
  }
}
function explosion(x, z, r, amp = 1.6) {
  shockwave(x, z, r, 0.35, 0xffb347);
  if (flashes.length < 40) flashes.push({ x, y: 0.8, z, t: 0.18, max: 0.18, s: r * 2.2, color: 0xffa040 });
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2, sp = rand(2, 6);
    spawnFx({ x: x + Math.sin(a) * 0.5, y: 0.4, z: z + Math.cos(a) * 0.5, vx: Math.sin(a) * sp, vy: rand(1.5, 4), vz: Math.cos(a) * sp, life: 0.55, color: pick([0xff7a1a, 0xffc23a, 0x8a7a70]), scale: rand(1, 1.6), puff: true, grow: 1.3, drag: 2.5 });
  }
  for (let i = 0; i < 10; i++) spawnPart(x, 0.5, z, pick([0x6b4a2e, 0xff7a1a]), 1.2);
  shake(CFG.fx.shakeBig, amp);
  sfx('boom');
}
// 스킬 모양들 (간단한 도형 + 외곽선)
function trapMesh() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 6, 18).rotateX(Math.PI / 2), toonMat(0x6b7280)); base.position.y = 0.05; g.add(base);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12), toonMat(0xc08a3e)); plate.position.y = 0.04; g.add(plate);
  const teeth = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 4), toonMat(0xd8dde6));
    const p = new THREE.Group(); p.position.set(Math.sin(a) * 0.45, 0.06, Math.cos(a) * 0.45); p.rotation.y = a;
    t.position.y = 0.1; p.add(t); p.rotation.x = 0; t.rotation.x = 0; p.children[0].rotation.x = -0.6;
    g.add(p); teeth.push(p);
  }
  addOutlines(g, 0.025);
  g.userData.teeth = teeth;
  return g;
}
function meteorMark(r) {   // 내 스킬은 파란 원(빨간 원은 적의 위험 표시)
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2fa8ff, transparent: true, opacity: 0.25, depthWrite: false }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.93, r, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2fa8ff, transparent: true, opacity: 0.9, depthWrite: false }));
  g.add(disc, ring); g.renderOrder = 2;
  g.material = disc.material;   // 깜빡임용
  return g;
}
function meteorRock() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 0), toonMat(0x7a4a2a)); g.add(m);
  const glow = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 1), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(glow);
  addOutlines(m, 0.06);
  return g;
}
function turretMesh() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.3, 10), toonMat(0x5b6576)); base.position.y = 0.15; g.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.35, 8), toonMat(0x3c4454)); pole.position.y = 0.45; g.add(pole);
  const head = new THREE.Group(); head.position.y = 0.72; g.add(head);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 0.5), toonMat(0xffb020)); head.add(body);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 8).rotateX(Math.PI / 2), toonMat(0x2f3542)); barrel.position.set(0, 0.02, 0.4); head.add(barrel);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.02), new THREE.MeshBasicMaterial({ color: 0x5fd8ff })); eye.position.set(0, 0.06, 0.255); head.add(eye);
  addOutlines(g, 0.03);
  g.userData.head = head;
  return g;
}

// ------------------------------------------------------------
// 적
// ------------------------------------------------------------
const enemies = [];
let enemyId = 0;
export function aliveEnemies() { let n = 0; for (const e of enemies) if (e.alive) n++; return n; }
function countType(type) { let n = 0; for (const e of enemies) if (e.alive && !e.dying && e.type === type) n++; return n; }

function nearestEnemy(x, z, maxD) {
  let best = null, bd = maxD;
  for (const e of enemies) {
    if (!e.alive || e.dying) continue;
    const d = Math.hypot(e.x - x, e.z - z);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function fanMesh(outer) {
  const g = new THREE.RingGeometry(0.2, outer, 16, 1, Math.PI / 2 - 0.9, 1.8);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
  m.position.y = 0.03; m.visible = false;
  return m;
}

// 새 적의 장식(폭탄, 뿔, 포신, 북): 코드로 만든 도형을 뼈대에 붙임
function attachGear(c, kind) {
  const bones = {}; c.root.traverse(o => { if (o.name) bones[o.name] = o; });
  const g = new THREE.Group(), add = (geo, col, x, y, z) => { const m = new THREE.Mesh(geo, toonMat(col)); m.position.set(x, y, z); g.add(m); return m; };
  let bone = 'torso';
  if (kind === 'bomb') {          // 머리 위에 인 큰 폭탄 + 심지
    bone = 'head';
    add(new THREE.SphereGeometry(0.2, 14, 10), 0x2b2f45, 0, 0.5, 0);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 8), 0x8d96a6, 0, 0.7, 0);
    add(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 5), 0xe8c487, 0, 0.77, 0);
    add(new THREE.IcosahedronGeometry(0.045, 0), 0xffb020, 0, 0.84, 0);
  } else if (kind === 'horns') {  // 뿔 투구
    bone = 'head';
    const dome = add(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0x6b7280, 0, 0.26, 0); dome.scale.set(0.25, 0.14, 0.2);
    for (const s of [-1, 1]) { const h = add(new THREE.ConeGeometry(0.065, 0.3, 7), 0xfff1c9, s * 0.25, 0.4, 0.1); h.rotation.set(0.6, 0, -s * 0.6); }
  } else if (kind === 'tube') {   // 등에 멘 포신
    const b = add(new THREE.CylinderGeometry(0.11, 0.09, 0.5, 10), 0x4a3b7a, 0.06, 0.28, -0.2); b.rotation.x = -0.35;
    const r = add(new THREE.CylinderGeometry(0.135, 0.135, 0.07, 10), 0xffb020, 0.06, 0.5, -0.28); r.rotation.x = -0.35;
  } else if (kind === 'drum') {   // 배에 멘 북
    const d = add(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 14), 0xe53935, 0, 0.04, 0.28); d.rotation.x = 0.5;
    const t = add(new THREE.CylinderGeometry(0.205, 0.205, 0.03, 14), 0xfff1c9, 0, 0.135, 0.33); t.rotation.x = 0.5;
  }
  addOutlines(g, 0.02);
  (bones[bone] || c.root).add(g);
}

function spawnEnemy(type, x, z, mul) {
  const run = G.run;
  if (!run.met[type]) { run.met[type] = true; if (CFG.enemies[type].tint && type !== 'mini') { G.hooks.toast(t('foe.' + type)); run.toastHold = run.t + 1.6; } }
  const cfg = CFG.enemies[type];
  let e = enemies.find(e => !e.alive && e.type === type);
  if (!e) {
    const c = makeCharacter(cfg.model, false, cfg.tint);
    c.root.scale.setScalar(CHAR_SCALE * cfg.scale);
    if (cfg.weapon) attachWeapon(c, cfg.weapon === 'gun' ? 'blaster-i' : cfg.weapon);
    if (cfg.gear) attachGear(c, cfg.gear);
    G.scene.add(c.root);
    e = { type, cfg, c, r: CFG.enemyRadius * cfg.scale };
    if (cfg.reach) { e.fan = fanMesh(cfg.reach + e.r + CFG.player.radius); e.fan.scale.setScalar(1 / (CHAR_SCALE * cfg.scale)); c.root.add(e.fan); }
    enemies.push(e);
  }
  Object.assign(e, {
    id: ++enemyId, alive: true, dying: 0, x, z, y: 0, spdMul: Math.min(mul.speed || 1, cfg.spdCap / cfg.speed), tempo: mul.tempo || 1, fast: mul.fast || 1, buffT: 0, burst: 0, jumpCd: rand(1, 3), dashD: 0, hp: cfg.hp * mul.hp, maxHp: cfg.hp * mul.hp, dmg: cfg.dmg * mul.dmg,
    state: 'chase', st: 0, atkCd: rand(0.3, 1), flash: 0, barT: 0, burnT: 0, burnDps: 0, burnTick: 0, partT: 0,
    lockDir: null, strafe: Math.random() < 0.5 ? 1 : -1, animSkip: 0, rootT: 0, stunT: 0, slowT: 0, face: Math.atan2(-x + player.x, -z + player.z),
  });
  e.c.root.visible = true; e.c.root.scale.setScalar(CHAR_SCALE * cfg.scale);
  e.c.cur = ''; for (const a of Object.values(e.c.actions)) a.stop();
  playAnim(e.c, moveAnim(e)); e.lungeD = 0; e.crashed = 0;
  setEmissive(e.c, 0, 0, 0);
  if (e.fan) e.fan.visible = false;
  e.c.root.position.set(x, 0, z);
}

// opts: noCrit(치명타 없음), quietSfx(소리 생략)
function damageEnemy(e, dmg, isBurn, opts = {}) {
  if (!e.alive || e.dying) return;
  const F = CFG.fx;
  if (e.crashed > 0) dmg *= e.cfg.crashDmgMul;   // 벽에 박아 기절한 돌진병은 더 아픔
  const crit = !isBurn && !opts.noCrit && Math.random() < F.critChance;
  if (crit) dmg *= F.critMul;
  e.hp -= dmg;
  e.barT = CFG.hpBarShow;
  spawnDmgNum(e.x, 1.5 * e.cfg.scale + 0.2, e.z, Math.max(1, Math.round(dmg)), isBurn ? '#ff9a2e' : crit ? '#ffe14a' : '#ffffff', crit);
  if (!isBurn) {
    e.flash = F.hitFlash;
    if (!opts.quietSfx) sfx(crit ? 'crit' : 'hit');
    // 맞을 때 불꽃 4~6개
    const n = F.sparks[0] + ((Math.random() * (F.sparks[1] - F.sparks[0] + 1)) | 0);
    for (let i = 0; i < n; i++) spawnFx({ x: e.x, y: 0.8 * e.cfg.scale, z: e.z, vx: rand(-4, 4), vy: rand(1, 4), vz: rand(-4, 4), life: 0.22, color: crit ? 0xffe14a : pick([0xffffff, 0xfff1a8]), scale: 0.45, grav: 10 });
  }
  if (e.hp <= 0) killEnemy(e);
}
function burn(e, lvl) { burnFor(e, CFG.burn.time, CFG.burn.dpsPerLevel * lvl * G.run.abilMul); }
function burnFor(e, time, dps) { const on = e.burnT > 0; e.burnT = Math.max(e.burnT, time); e.burnDps = on ? Math.max(e.burnDps, dps) : dps; if (e.burnTick <= 0) e.burnTick = 1; }

function killEnemy(e, self = false) {   // self: 폭탄병이 스스로 터짐 → 처치·보상 없음
  const run = G.run;
  e.dying = CFG.fx.deathTime + 0.25;
  e.state = 'dead';
  if (e.fan) e.fan.visible = false;
  playAnim(e.c, 'die', 0.05, true, 1);
  setEmissive(e.c, 0, 0, 0);
  if (self) return;
  run.kills++;
  for (let i = 0; i < CFG.fx.debris; i++) spawnPart(e.x, 0.6, e.z, i % 2 ? ENEMY_COL[e.type] : 0xffffff, 1);
  // 연기 퐁
  const sc = e.cfg.scale;
  for (let i = 0; i < 7; i++) spawnFx({ x: e.x + rand(-0.3, 0.3) * sc, y: rand(0.3, 1) * sc, z: e.z + rand(-0.3, 0.3) * sc, vx: rand(-1.2, 1.2), vy: rand(0.6, 1.6), vz: rand(-1.2, 1.2), life: rand(0.4, 0.6), color: pick([0xffffff, 0xe8ecf2, 0xcfd6e0]), scale: rand(1.1, 1.6) * sc, puff: true, grow: 1.4, drag: 3 });
  // 구슬·코인이 튀어 나옴 (3분 뒤 코인 2배)
  for (let i = 0; i < e.cfg.orbs; i++) spawnPickup('orb', e.x, e.z, true);
  const coins = e.cfg.coins * (run.t >= CFG.reward.coinDoubleAfter ? 2 : 1);
  for (let i = 0; i < coins; i++) spawnPickup('coin', e.x, e.z, true);
  if (e.type === 'brute') { hitstop(); shake(0.12, 0.7); }
  if (e.cfg.blastR) addBlast(e, e.cfg.deathFuse);
  if (e.cfg.split) for (let i = 0; i < e.cfg.split; i++) { const a = i / e.cfg.split * Math.PI * 2 + e.face; run.spawnQ.push({ type: 'mini', x: e.x + Math.sin(a) * 0.7, z: e.z + Math.cos(a) * 0.7 }); }
  if (e.cfg.heart) spawnPickup('heart', e.x, e.z, true);
  if (run.abil.vamp) { run.hp = Math.min(run.maxHp, run.hp + 2 * run.abil.vamp * run.abilMul); }
  G.hooks.hud();
}

const ENEMY_COL = { blade: 0x5fbf6a, gunner: 0xa9a9c9, rusher: 0x9a5cff, brute: 0x8b6b9a, bomber: 0xff8a3c, charger: 0xff6a5c, mortar: 0x9a7bff, splitter: 0xff7ac6, mini: 0xff9ad5, drummer: 0x4aa8ff };

// ------------------------------------------------------------
// 위험 지대: 바닥에 원이 보이고 t초 뒤 터짐 (폭탄병·포격병·덩치 점프)
// ------------------------------------------------------------
const hazards = [];
function addHazard(h) { if (hazards.length < 40) { h.max = h.t; hazards.push(h); } }
function addBlast(e, fuse) { addHazard({ kind: 'blast', x: e.x, z: e.z, r: e.cfg.blastR, t: fuse, dmg: e.dmg, foeDmg: e.cfg.foeDmg * e.maxHp / e.cfg.hp }); }
function updateHazards(dt) {
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i];
    h.t -= dt;
    if (h.kind === 'slam') {   // 덩치가 뛰는 도중 쓰러지거나 묶이면 내려찍기도 취소
      if (!h.landed) { if (h.src.slam !== h || h.src.state !== 'jump' || !h.src.alive) hazards.splice(i, 1); continue; }
    } else if (h.t > 0) continue;
    hazards.splice(i, 1);
    if (Math.hypot(player.x - h.x, player.z - h.z) < h.r + CFG.player.radius * 0.5) hurtPlayer(h.dmg, h.x, h.z);
    if (h.foeDmg) for (const e of enemies) {   // 폭탄병 폭발은 적도 다침 → 연쇄 폭발
      if (e.alive && !e.dying && Math.hypot(e.x - h.x, e.z - h.z) - e.r < h.r) damageEnemy(e, h.foeDmg, false, { noCrit: true, quietSfx: true });
    }
    if (h.kind === 'slam') { shockwave(h.x, h.z, h.r, 0.3, 0xfff2c0); for (let k = 0; k < 8; k++) dust(h.x + Math.sin(k) * h.r * 0.7, h.z + Math.cos(k) * h.r * 0.7, 1); shake(0.15, 1); sfx('hammer'); }
    else explosion(h.x, h.z, h.r, h.kind === 'shell' ? 0.5 : 0.8);
    if (hazards.length < i) i = hazards.length;   // 부활 깃털이 모두 지웠을 때
  }
}
// t초 뒤 플레이어가 있을 곳
function predict(sec) { return { x: clamp(player.x + player.vx * sec, -HALF + 1, HALF - 1), z: clamp(player.z + player.vz * sec, -HALF + 1, HALF - 1) }; }

function moveAnim(e) { return e.cfg.speed >= 3 ? 'sprint' : 'walk'; }
function startWindup(e, time, ux, uz, snd) {
  e.state = 'windup'; e.st = time; e.lockDir = { x: ux, z: uz }; e.face = Math.atan2(ux, uz);
  if (e.cfg.reach) playAnim(e.c, 'attack-melee-right', 0.05, true, 0.3 / time); else playAnim(e.c, 'idle', 0.1);
  sfx(snd);
}
function updateEnemies(dt) {
  const run = G.run;
  const px = player.x, pz = player.z, pr = CFG.player.radius;
  for (const e of enemies) {
    if (!e.alive) continue;
    const c = e.c;
    if (e.dying) {
      e.dying -= dt;
      if (e.dying < CFG.fx.deathTime * 0.6) c.root.scale.setScalar(Math.max(0.01, CHAR_SCALE * e.cfg.scale * (e.dying / (CFG.fx.deathTime * 0.6))));
      c.mixer.update(dt);
      if (e.dying <= 0) { e.alive = false; c.root.visible = false; }
      continue;
    }
    if (run.over) { continue; }
    const cfg = e.cfg;
    const dx = px - e.x, dz = pz - e.z, dist = Math.hypot(dx, dz) || 0.001;
    const ux = dx / dist, uz = dz / dist;
    const edge = dist - e.r - pr;
    const buffed = e.buffT > 0;
    e.atkCd -= dt; e.jumpCd -= dt;
    let mvx = 0, mvz = 0, spd = cfg.speed * e.spdMul;
    if (buffed) { e.buffT -= dt; spd *= CFG.enemies.drummer.auraSpeed; if (Math.random() < dt * 3) spawnPart(e.x, 1.6 * cfg.scale, e.z, 0x4aa8ff, 0.45, true); }
    if (e.slowT > 0) { e.slowT -= dt; spd *= 1 - CFG.skills.whirl.slow; }
    const held = e.rootT > 0 || e.stunT > 0;   // 덫에 묶임 / 기절
    if (e.rootT > 0) e.rootT -= dt;
    if (e.stunT > 0) { e.stunT -= dt; if (Math.random() < dt * 6) spawnPart(e.x + rand(-0.3, 0.3), 1.7 * cfg.scale, e.z + rand(-0.3, 0.3), 0xffe14a, 0.45, true); }
    if (e.crashed > 0) e.crashed -= dt;
    if (e.state !== 'jump') e.y = 0;
    const windup = cfg.windup ? Math.max(Math.min(cfg.windup, CFG.diff.windupMin), cfg.windup * e.tempo) : 0;
    const keeps = !!cfg.keepMax;   // 거리를 두는 적(총잡이·포격병·북치기)
    if (held && e.state !== 'jump') { if (c.cur !== 'idle') playAnim(c, 'idle', 0.1); e.atkCd = Math.max(e.atkCd, 0.3); }
    else if (e.state === 'chase') {
      if (keeps) {
        if (dist > cfg.keepMax) { mvx = ux; mvz = uz; }
        else if (dist < cfg.keepMin) { mvx = -ux; mvz = -uz; }
        else { mvx = -uz * e.strafe * 0.5; mvz = ux * e.strafe * 0.5; }
        if (e.type === 'drummer') {
          if (e.atkCd <= 0) {   // 둥! 주변 적을 빠르게
            e.atkCd = cfg.cooldown;
            for (const o of enemies) if (o !== e && o.alive && !o.dying && Math.hypot(o.x - e.x, o.z - e.z) < cfg.auraR) o.buffT = cfg.cooldown + 0.3;
            if (dist < 14) sfx('drum');
          }
        } else if (e.atkCd <= 0 && dist < cfg.keepMax + 3) {
          let ax = ux, az = uz;
          if (cfg.leadFrom && run.t >= cfg.leadFrom) {   // 갈 곳을 예측해 조준
            const p = predict((dist / (cfg.bulletSpeed * e.fast) + windup) * cfg.lead), l = Math.hypot(p.x - e.x, p.z - e.z) || 1;
            ax = (p.x - e.x) / l; az = (p.z - e.z) / l;
          }
          e.state = 'windup'; e.st = windup; e.lockDir = { x: ax, z: az }; e.face = Math.atan2(ax, az);
          playAnim(c, 'holding-right', 0.1);
        }
      } else {
        mvx = ux; mvz = uz;
        if (cfg.dashLen) {
          if (dist < cfg.dashFrom && e.atkCd <= 0 && !lineBlocked(e.x, e.z, px, pz)) startWindup(e, windup, ux, uz, 'warn2');
        } else if (cfg.fuseAt) {
          if (edge <= cfg.fuseAt) { startWindup(e, windup, ux, uz, 'fuse'); }
        } else if (cfg.jumpFrom && run.t >= cfg.jumpFrom && e.jumpCd <= 0 && dist > cfg.jumpMin && dist < cfg.jumpMax) {
          // 덩치 점프: 지금 갈 방향으로 살짝 앞을 노려 내려찍음
          const p = predict(0.35), to = { x: p.x, z: p.z };
          e.state = 'jump'; e.st = 0; e.jumpCd = cfg.jumpCd * e.tempo; e.from = { x: e.x, z: e.z }; e.to = to; e.face = Math.atan2(to.x - e.x, to.z - e.z);
          playAnim(c, 'attack-melee-right', 0.05, true, 0.45 / cfg.jumpTime); sfx('jump'); dust(e.x, e.z, 5);
          e.slam = { kind: 'slam', src: e, x: to.x, z: to.z, r: cfg.jumpR, t: cfg.jumpTime, dmg: e.dmg };
          addHazard(e.slam);
        } else {
          const lunge = cfg.lungeFrom && run.t >= cfg.lungeFrom ? cfg.lunge : 0;
          if (edge <= cfg.reach + lunge * 0.8 && e.atkCd <= 0) {
            e.lungeD = lunge;
            startWindup(e, windup, ux, uz, 'warn');
            if (e.fan) { const full = cfg.reach + e.r + pr; e.fan.scale.setScalar((full + lunge) / full / (CHAR_SCALE * cfg.scale)); e.fan.visible = true; }
          }
        }
      }
      if (e.state === 'chase' && (mvx || mvz)) {
        // 앞에 지형지물이 있으면 옆으로 돌아감
        const st = steer(e, mvx, mvz);
        e.x += st.x * spd * dt; e.z += st.z * spd * dt;
        e.face = turnTo(e.face, Math.atan2(keeps ? ux : st.x, keeps ? uz : st.z), dt * 10);
      }
      if (c.cur !== 'walk' && c.cur !== 'sprint' && e.state === 'chase' && (e.oneT = (e.oneT || 0) - dt) <= 0) playAnim(c, moveAnim(e));
    } else if (e.state === 'windup') {
      e.st -= dt;
      const blink = Math.floor(e.st * 16) % 2 === 0;
      setEmissive(c, blink ? 0.9 : 0.3, 0, 0);
      if (e.st <= 0) {
        setEmissive(c, 0, 0, 0);
        if (e.fan) e.fan.visible = false;
        e.state = 'chase'; e.atkCd = cfg.cooldown * e.tempo; e.oneT = 0.35;
        if (e.type === 'gunner') {
          fireEnemy(e);
          playAnim(c, 'holding-right-shoot', 0.05, true);
          if (run.t >= cfg.burstFrom) { e.state = 'burst'; e.burst = cfg.burst - 1; e.st = cfg.burstGap; }
        } else if (cfg.shells) {
          // 포격: 지금 자리 → 갈 자리 → 그 옆
          for (let k = 0; k < cfg.shells; k++) {
            const p = predict(k * 0.55), off = k === 2 ? rand(-2, 2) : 0;
            addHazard({ kind: 'shell', x: clamp(p.x + off, -HALF + 1, HALF - 1), z: clamp(p.z - off, -HALF + 1, HALF - 1), r: cfg.shellR, t: cfg.shellDelay + k * 0.22, dmg: e.dmg, sx: e.x, sz: e.z });
          }
          playAnim(c, 'holding-right-shoot', 0.05, true); sfx('mortar');
        } else if (cfg.dashLen) {
          e.state = 'dash'; e.dashD = cfg.dashLen; e.hitP = false;
          playAnim(c, 'sprint', 0.05, false, 2.2); sfx('dash');
        } else if (cfg.fuseAt) {
          killEnemy(e, true); addBlast(e, 0.01); continue;   // 스스로 터짐(처치로 치지 않음)
        } else {
          // 베기: 예고한 방향 앞쪽, 범위 안이면 맞음 (뛰어들며 베기는 그만큼 멀리)
          let da = Math.atan2(dx, dz) - Math.atan2(e.lockDir.x, e.lockDir.z); da = Math.atan2(Math.sin(da), Math.cos(da));
          if (edge <= cfg.reach + e.lungeD + 0.15 && Math.abs(da) < 1.0 && !lineBlocked(e.x, e.z, px, pz)) hurtPlayer(e.dmg, e.x, e.z);
          if (e.lungeD) { const l = Math.max(0, Math.min(e.lungeD, edge)); e.x += e.lockDir.x * l; e.z += e.lockDir.z * l; pushOut(e, e.r); dust(e.x, e.z, 2); }
        }
      }
    } else if (e.state === 'burst') {      // 총잡이 3연발
      e.st -= dt;
      if (e.st <= 0) { fireEnemy(e); playAnim(c, 'holding-right-shoot', 0.05, true); e.st = cfg.burstGap; if (--e.burst <= 0) { e.state = 'chase'; e.oneT = 0.35; } }
    } else if (e.state === 'dash') {       // 돌진: 예고한 길로 똑바로. 부딪치면 기절
      const v = Math.min(e.dashD, cfg.dashSpeed * dt);
      e.x += e.lockDir.x * v; e.z += e.lockDir.z * v; e.dashD -= v;
      if (Math.random() < dt * 25) dust(e.x, e.z, 1);
      if (!e.hitP && Math.hypot(px - e.x, pz - e.z) < e.r + pr + 0.25) { e.hitP = true; hurtPlayer(e.dmg, e.x, e.z); }
      const lim = HALF - e.r - 0.1, fence = Math.abs(e.x) > lim || Math.abs(e.z) > lim;
      if (pushOut(e, e.r) || fence) {
        e.state = 'chase'; e.stunT = e.crashed = cfg.crashStun; e.atkCd = cfg.cooldown * e.tempo;
        shake(0.12, 0.8); sfx('hammer'); dust(e.x, e.z, 6); shockwave(e.x, e.z, 1.2, 0.2, 0xffe14a);
      } else if (e.dashD <= 0) { e.state = 'chase'; e.atkCd = cfg.cooldown * e.tempo; playAnim(c, moveAnim(e)); }
    } else if (e.state === 'jump') {
      e.st += dt;
      const k = Math.min(1, e.st / cfg.jumpTime);
      e.x = e.from.x + (e.to.x - e.from.x) * k; e.z = e.from.z + (e.to.z - e.from.z) * k; e.y = Math.sin(Math.PI * k) * 3.2;
      if (k >= 1) { e.slam.landed = true; e.y = 0; e.state = 'chase'; e.atkCd = cfg.cooldown * e.tempo; e.oneT = 0.2; pushOut(e, e.r); }
    }
    // 효과: 맞은 깜빡임, 화상
    if (e.flash > 0) { e.flash -= dt; if (e.state !== 'windup') { const v = e.flash > 0 ? 0.9 * flashK() : 0; setEmissive(c, v, v, v); } }
    if (e.burnT > 0) {
      e.burnT -= dt; e.burnTick -= dt; e.partT -= dt;
      if (e.partT <= 0) { e.partT = 0.12; spawnPart(e.x + rand(-0.2, 0.2), rand(0.5, 1.2), e.z + rand(-0.2, 0.2), Math.random() < 0.5 ? 0xff8a1f : 0xffd23f, 0.5, true); }
      if (e.burnTick <= 0) { e.burnTick += 1; damageEnemy(e, e.burnDps, true); if (!e.alive || e.dying) continue; }
    }
    if (e.barT > 0) e.barT -= dt;
  }
  // 적끼리 겹치지 않게 살짝 밀기
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i]; if (!a.alive || a.dying || a.state === 'jump') continue;
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j]; if (!b.alive || b.dying || b.state === 'jump') continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = a.r + b.r;
      if (d < min && d > 1e-4) {
        const k = (min - d) / d * 0.5;
        a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k;
      }
    }
  }
  // 위치 반영, 멀리 있는 적은 동작을 덜 자주 갱신
  for (const e of enemies) {
    if (!e.alive || e.dying) continue;
    // 플레이어와 겹치지 않게
    const dx = e.x - player.x, dz = e.z - player.z, d = Math.hypot(dx, dz), min = e.r + CFG.player.radius;
    if (e.state !== 'jump') {
      if (d < min && d > 1e-4) { e.x += dx / d * (min - d); e.z += dz / d * (min - d); }
      pushOut(e, e.r);
    }
    e.c.root.position.set(e.x, e.y, e.z);
    e.c.root.rotation.y = e.face;
    const far = d > 13;
    e.animAcc = (e.animAcc || 0) + dt;
    if (!far || (e.animSkip = (e.animSkip + 1) % 3) === 0) { e.c.mixer.update(e.animAcc); e.animAcc = 0; }
  }
}
function turnTo(a, b, k) { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * Math.min(1, k); }

function steer(e, dx, dz) {
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  let sx = dx, sz = dz;
  for (const o of G.run.obs) {
    const rr = (o.br) + e.r + 0.15;
    const ox = o.x - e.x, oz = o.z - e.z;
    const proj = ox * dx + oz * dz;
    if (proj < 0 || proj > rr + 1.8) continue;
    const perp = ox * dz - oz * dx;       // 옆으로 얼마나 떨어졌나
    if (Math.abs(perp) > rr) continue;
    const side = perp > 0 ? -1 : 1;       // 장애물 반대쪽으로
    const w = 1.4 * (1 - Math.abs(perp) / rr);
    sx += dz * side * w; sz += -dx * side * w;
  }
  const sl = Math.hypot(sx, sz) || 1;
  return { x: sx / sl, z: sz / sl };
}

// ------------------------------------------------------------
// 생성과 난이도
// ------------------------------------------------------------
function diffMul(t) {
  const D = CFG.diff;
  const s = Math.floor(t / D.step), early = Math.min(s, D.mulUntil), late = s - early;   // 30초 단계: 4분까지 / 그 뒤
  const n = s + (t >= D.lateFrom ? (Math.floor((t - D.lateFrom) / D.step) + 1) * D.lateExtra : 0);
  const rage = t >= D.rageFrom ? Math.floor((t - D.rageFrom) / D.step) + 1 : 0;
  const k = clamp((t - D.tempoFrom) / (D.tempoTo - D.tempoFrom), 0, 1);
  return {
    n, interval: Math.max(D.minInterval, D.startInterval * D.intervalMul ** n),
    hp: D.hpMul ** early * D.hpLate ** late * D.rageHp ** rage, dmg: D.dmgMul ** early * D.dmgLate ** late * D.rageDmg ** rage,
    pack: t < D.packFrom ? 1 : Math.min(D.packMax, 2 + Math.floor((t - D.packFrom) / D.packEvery)),
    speed: Math.min(D.speedMax, 1 + D.speedPer * early + D.speedLate * late),
    tempo: 1 - (1 - D.tempoMin) * k, fast: 1 + (D.bulletFast - 1) * k,
  };
}
// 지금 나와도 되는 적인가: 종류마다 동시에 나올 수 있는 수(cap)가 있음
const firstSeen = {};
for (const r of CFG.spawnTable) for (const k in r.w) firstSeen[k] ??= r.t;
function underCap(type, t) {
  const c = CFG.enemies[type];
  return !c.cap || countType(type) < Math.floor(c.cap + Math.max(0, t - firstSeen[type]) / 60 * (c.capPerMin || 0));
}
function pickType(t, w = null) {
  if (!w) { let row = CFG.spawnTable[0]; for (const r of CFG.spawnTable) if (t >= r.t) row = r; w = row.w; }
  const list = Object.entries(w).filter(([k]) => underCap(k, t));
  let x = Math.random() * list.reduce((a, b) => a + b[1], 0);
  for (const [k, v] of list) { x -= v; if (x <= 0) return k; }
  return 'blade';
}
function spawnPoint(angle = null, spreadA = Math.PI) {
  for (let i = 0; i < 40; i++) {
    const a = angle === null ? Math.random() * Math.PI * 2 : angle + rand(-spreadA, spreadA);
    const d = rand(CFG.diff.spawnMin, CFG.diff.spawnMax);
    const x = player.x + Math.sin(a) * d, z = player.z + Math.cos(a) * d;
    if (Math.abs(x) > HALF - 1 || Math.abs(z) > HALF - 1) continue;
    if (pointBlocked(x, z, 0.6)) continue;
    return { x, z };
  }
  return null;
}
function updateSpawner(dt) {
  const run = G.run;
  const m = diffMul(run.t);
  run.spawnT -= dt;
  if (run.spawnT <= 0) {
    run.spawnT += m.interval;
    for (let i = 0; i < m.pack && aliveEnemies() < CFG.diff.maxEnemies; i++) {
      const p = spawnPoint();
      if (p) spawnEnemy(pickType(run.t), p.x, p.z, m);
    }
  }
  // 분열병이 남긴 꼬마들
  while (run.spawnQ.length) { const q = run.spawnQ.pop(); if (aliveEnemies() < CFG.diff.maxEnemies + 8) { const p = { x: q.x, z: q.z }; pushOut(p, 0.3); spawnEnemy(q.type, p.x, p.z, m); } }
  if (run.t >= run.hordeT) {
    run.hordeT += CFG.diff.hordeEvery;
    // 무리 종류: 바로 전과 다른 것 중에서 무작위
    const H = pick(CFG.hordes.filter(h => run.t >= h.from && (h.id !== run.lastHorde || run.t < CFG.hordes[1].from)));
    run.lastHorde = H.id;
    const grow = Math.floor((run.t - CFG.diff.hordeFrom) / 60) * CFG.diff.hordeGrowPerMin;
    const n = Math.round(Math.min(CFG.diff.hordeCap, Math.round(rand(CFG.diff.hordeMin, CFG.diff.hordeMax)) + grow) * H.n);
    const a = Math.random() * Math.PI * 2;
    for (let i = 0; i < n && aliveEnemies() < CFG.diff.maxEnemies; i++) {
      const p = H.around ? spawnPoint(a + i / n * Math.PI * 2, 0.2) : spawnPoint(a, 0.35);
      if (p) spawnEnemy(H.w ? pick(Object.keys(H.w)) : pickType(run.t), p.x, p.z, m);
    }
    if (!(run.toastHold > run.t)) G.hooks.toast(t(H.id));   // 새 적 안내가 떠 있으면 그대로 둠
    sfx('horde');
  }
}

// ------------------------------------------------------------
// 탄
// ------------------------------------------------------------
const bullets = [], ebullets = [];
function spawnBullet(b) {
  if (bullets.length >= CFG.maxPlayerBullets + (b.turret ? 10 : 0)) return;
  b.dist = 0; b.hit = new Set(); b.speed = Math.hypot(b.vx, b.vz);
  bullets.push(b);
}
function fireEnemy(e) {
  if (ebullets.length >= CFG.diff.maxEnemyBullets) return;
  const s = e.cfg.bulletSpeed * e.fast;
  ebullets.push({ x: e.x + e.lockDir.x * 0.6, z: e.z + e.lockDir.z * 0.6, vx: e.lockDir.x * s, vz: e.lockDir.z * s, life: 16 / s, dmg: e.dmg });
  sfx('eshot');
}
function updateBullets(dt) {
  const run = G.run;
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    if (b.homing) {
      const t = nearestEnemy(b.x, b.z, 8);
      if (t) {
        const cur = Math.atan2(b.vx, b.vz), want = Math.atan2(t.x - b.x, t.z - b.z);
        let d = want - cur; d = Math.atan2(Math.sin(d), Math.cos(d));
        const na = cur + clamp(d, -b.homing * dt, b.homing * dt);
        b.vx = Math.sin(na) * b.speed; b.vz = Math.cos(na) * b.speed;
      }
    }
    b.x += b.vx * dt; b.z += b.vz * dt; b.dist += b.speed * dt;
    let dead = b.dist > b.maxDist;
    if (b.kind === 'water') b.size = CFG.water.startSize + (b.maxSize - CFG.water.startSize) * Math.min(1, b.dist / b.maxDist);
    const rad = b.kind === 'water' ? b.size / 2 : b.kind === 'wave' ? 0.6 : 0.12;
    if (!dead && pointBlocked(b.x, b.z, b.kind === 'wave' ? 0 : rad * 0.5)) { dead = true; spawnPart(b.x, 0.6, b.z, b.kind === 'water' ? 0x7fdcff : 0xffe066, 0.4); }
    if (!dead) {
      for (const e of enemies) {
        if (!e.alive || e.dying || b.hit.has(e.id)) continue;
        if (Math.hypot(e.x - b.x, e.z - b.z) < e.r + rad) {
          let dmg = b.dmg;
          if (b.kind === 'water') dmg *= 1 + Math.min(1, b.dist / b.maxDist);
          if (b.falloff) { const w = G.run.w, k = Math.min(1, b.dist / b.maxDist); dmg *= w.closeMul + (w.farMul - w.closeMul) * k; }
          b.hit.add(e.id);
          damageEnemy(e, dmg, false, b.turret ? { noCrit: true, quietSfx: true } : b.small ? { quietSfx: true } : {});
          if (b.fire && e.alive && !e.dying) burn(e, b.fire);
          if (b.pierce > 0) b.pierce--; else { dead = true; break; }
        }
      }
    }
    if (dead) bullets.splice(i, 1);
  }
  for (let i = ebullets.length - 1; i >= 0; i--) {
    const b = ebullets[i];
    b.x += b.vx * dt; b.z += b.vz * dt; b.life -= dt;
    let dead = b.life <= 0 || pointBlocked(b.x, b.z, 0.08);
    const pd = Math.hypot(player.x - b.x, player.z - b.z);
    // 방패: 앞쪽 120도로 오는 적 탄은 막음
    if (!dead && run.shieldT > 0 && pd < 1.4) {
      let da = Math.atan2(b.x - player.x, b.z - player.z) - player.face; da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) < CFG.skills.shield.arc / 2 * D2R) { dead = true; spawnPart(b.x, 0.7, b.z, 0x7fd8ff, 0.5); sfx('block'); }
    }
    if (!dead && !run.over && pd < CFG.player.radius + 0.16) {
      if (player.inv <= 0 && player.rollT <= 0) { hurtPlayer(b.dmg, b.x - b.vx, b.z - b.vz); dead = true; }
    }
    if (dead) ebullets.splice(i, 1);
  }
}

// ------------------------------------------------------------
// 구슬·코인
// ------------------------------------------------------------
const pickups = [];
function spawnPickup(kind, x, z, burst = false) {
  if (pickups.length >= 380) { collect({ kind }); return; }
  const a = Math.random() * Math.PI * 2, sp = burst ? rand(1.2, 2.6) : 0;
  pickups.push({ kind, x, z, y: 0.3, vy: burst ? rand(4, 5.5) : 3, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, bounce: burst ? 1 : 0, t: 0, pull: false });
}
function collect(p) {
  const run = G.run;
  if (p.kind === 'coin') { run.coins++; sfx('coin'); }
  else if (p.kind === 'heart') { const h = Math.round(run.maxHp * CFG.heart.heal); run.hp = Math.min(run.maxHp, run.hp + h); spawnDmgNum(player.x, 1.7, player.z, '+' + h, '#7dff8a'); sfx('heal'); }
  else {
    run.xp += run.xpMul; sfx('pickup');
    while (run.xp >= CFG.level.need(run.level + run.pendingLv)) { run.xp -= CFG.level.need(run.level + run.pendingLv); run.pendingLv++; }
  }
  G.hooks.hud();
}
function updatePickups(dt) {
  const run = G.run;
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.t += dt;
    if (p.vy !== 0) {
      p.y += p.vy * dt; p.vy -= 14 * dt;
      if (p.vx) { const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt; if (!pointBlocked(nx, nz, 0.1)) { p.x = nx; p.z = nz; } }
      if (p.y <= 0.3) { p.y = 0.3; if (p.bounce > 0) { p.bounce--; p.vy = 2.2; p.vx *= 0.5; p.vz *= 0.5; } else { p.vy = 0; p.vx = p.vz = 0; } }
    }
    if (run.over) continue;
    const dx = player.x - p.x, dz = player.z - p.z, d = Math.hypot(dx, dz);
    if (d < run.magnet) p.pull = true;
    if (p.pull) {
      const s = Math.min(d, (6 + p.t * 6) * dt);
      p.x += dx / (d || 1) * s; p.z += dz / (d || 1) * s;
      if (d < 0.5) { pickups.splice(i, 1); collect(p); }
    }
  }
}

// ------------------------------------------------------------
// 연출: 파편, 피해 숫자, 고리
// ------------------------------------------------------------
const parts = [], flashes = [];
const _c = new THREE.Color();
function partCap() { return Math.floor(Q.partMax * Q.partMul); }
function spawnPart(x, y, z, color, scale = 1, up = false) {
  if (parts.length >= partCap()) return;
  parts.push({ x, y, z, vx: up ? rand(-0.3, 0.3) : rand(-3, 3), vy: up ? rand(1, 2) : rand(2, 5), vz: up ? rand(-0.3, 0.3) : rand(-3, 3), life: up ? 0.45 : 0.6, max: up ? 0.45 : 0.6, color, scale, up, grav: up ? 0 : 14, bounce: !up });
}
// 일반 파티클: puff(둥근 연기·불꽃) / grow(커지는 정도) / grav(중력) / drag(감속)
function spawnFx(o) {
  if (parts.length >= partCap()) return;
  o.max = o.life; o.grav ??= 0; o.drag ??= 0; o.grow ??= 0;
  parts.push(o);
}
const dmgNums = [];
function spawnDmgNum(x, y, z, val, color, crit = false) {
  if (!G.opt.dmgNums) return;
  let d = dmgNums.find(d => d.t <= 0);
  if (!d) {
    if (dmgNums.length >= 40) return;
    const el = document.createElement('div'); el.className = 'dnum'; dmgLayer.appendChild(el);
    d = { el, t: 0 }; dmgNums.push(d);
  }
  Object.assign(d, { x: x + rand(-0.2, 0.2), y, z, t: CFG.fx.dmgNumTime });
  d.el.textContent = crit ? val + '!' : val; d.el.style.color = color; d.el.style.display = 'block';
  d.el.classList.toggle('crit', crit);
}
export function ringFx(gold) {
  P.ring.material.color.set(gold ? 0xffd23f : 0x9ff0ff);
  P.ring.visible = true; P.ring.userData.t = CFG.fx.ringTime;
  pillar(gold);
}
// 레벨업 빛 기둥 0.5초
function pillar(gold) {
  P.pillar.material.color.set(gold ? 0xffd23f : 0x9ff0ff);
  P.pillar.visible = true; P.pillar.userData.t = CFG.fx.pillar;
}

function updateFx(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= p.grav * dt;
    if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vz *= k; }
    if (p.bounce && p.y < 0.07) { p.y = 0.07; p.vy *= -0.3; p.vx *= 0.7; p.vz *= 0.7; }
    else if (p.y < 0.05) p.y = 0.05;
  }
  for (let i = flashes.length - 1; i >= 0; i--) { if ((flashes[i].t -= dt) <= 0) flashes.splice(i, 1); }
  for (const w of P.waves) {
    if (w.t <= 0) continue;
    w.t -= dt;
    const k = 1 - Math.max(0, w.t) / w.max;
    w.m.scale.setScalar(Math.max(0.05, w.r * (0.25 + 0.75 * Math.sqrt(k))));
    w.m.material.opacity = 0.9 * (1 - k);
    if (w.t <= 0) w.m.visible = false;
  }
  if (P.pillar.visible) {
    const t = (P.pillar.userData.t -= dt), k = 1 - t / CFG.fx.pillar;
    P.pillar.position.set(player.x, 0, player.z);
    P.pillar.scale.set(1 - k * 0.5, 0.4 + k * 0.8, 1 - k * 0.5);
    P.pillar.material.opacity = Math.min(1, (1 - k) * 1.6) * flashK();
    if (t <= 0) P.pillar.visible = false;
  }
  for (const s of P.swings) {
    if (s.t > 0) { s.t -= dt; s.m.material.opacity = 0.65 * Math.max(0, s.t / CFG.swingShow); s.m.position.set(player.x, 0.5, player.z); if (s.t <= 0) s.m.visible = false; }
  }
  if (P.ring.visible) {
    const t = (P.ring.userData.t -= dt);
    const k = 1 - t / CFG.fx.ringTime;
    P.ring.scale.setScalar(0.6 + k * 2.2); P.ring.position.set(player.x, 0.3 + k * 0.6, player.z);
    P.ring.material.opacity = 1 - k;
    if (t <= 0) P.ring.visible = false;
  }
}

// 매 프레임 묶음에 위치를 써 넣는다
function writeInstances(time) {
  let n;
  const camQ = G.camera.quaternion;
  // 적 발판
  n = 0;
  for (const e of enemies) {
    if (!e.alive) continue;
    const s = e.cfg.scale * (e.dying ? Math.max(0, e.dying / (CFG.fx.deathTime + 0.25)) : 1);
    _m.compose(_p.set(e.x, 0.02, e.z), _q.identity(), _s.set(s, 1, s));
    P.enemyDisc.setMatrixAt(n++, _m);
  }
  P.enemyDisc.count = n; P.enemyDisc.instanceMatrix.needsUpdate = true;
  // 플레이어 탄 3종
  let nb = 0, nw = 0, nv = 0, nt = 0;
  for (const b of bullets) {
    const yaw = Math.atan2(b.vx, b.vz);
    _q.setFromAxisAngle(UP, yaw);
    if (b.kind === 'bullet') {
      const sm = b.small ? 0.7 : 1;
      _m.compose(_p.set(b.x, 0.7, b.z), _q, _s.set(sm, sm, sm)); P.bullet.setMatrixAt(nb++, _m);
      // 꼬리: 유도탄은 푸른 빛, 불탄은 주황
      const len = Math.min(b.dist, b.homing ? 1.4 : 0.9) * sm;
      _m.compose(_p.set(b.x, 0.7, b.z), _q, _s.set(b.homing ? 0.32 : 0.16 * sm, 1, len)); P.trail.setMatrixAt(nt, _m);
      P.trail.setColorAt(nt++, _c.setHex(b.homing ? 0x6fe7ff : b.fire ? 0xff8a1f : b.turret ? 0x9fe0ff : 0xffe066));
    }
    else if (b.kind === 'water') {
      _m.compose(_p.set(b.x, 0.7, b.z), _q, _s.setScalar(b.size)); P.water.setMatrixAt(nw, _m);
      _m.compose(_p.set(b.x - b.size * 0.15, 0.7 + b.size * 0.22, b.z + b.size * 0.12), _q, _s.setScalar(b.size * 0.9)); P.waterHi.setMatrixAt(nw++, _m);
    }
    else { _m.compose(_p.set(b.x, 0.6, b.z), _q, _s.setScalar(1)); P.wave.setMatrixAt(nv++, _m); }
  }
  P.bullet.count = nb; P.water.count = nw; P.waterHi.count = nw; P.wave.count = nv; P.trail.count = nt;
  P.bullet.instanceMatrix.needsUpdate = P.water.instanceMatrix.needsUpdate = P.wave.instanceMatrix.needsUpdate = P.waterHi.instanceMatrix.needsUpdate = P.trail.instanceMatrix.needsUpdate = true;
  if (P.trail.instanceColor) P.trail.instanceColor.needsUpdate = true;
  // 총구 불꽃·폭발 빛(카메라를 봄)
  n = 0;
  for (const f of flashes) {
    const k = f.t / f.max;
    _m.compose(_p.set(f.x, f.y, f.z), camQ, _s.setScalar(f.s * (0.7 + 0.5 * (1 - k)))); P.flash.setMatrixAt(n, _m);
    P.flash.setColorAt(n, _c.setHex(f.color)); n++;
  }
  P.flash.count = n; P.flash.instanceMatrix.needsUpdate = true; if (P.flash.instanceColor) P.flash.instanceColor.needsUpdate = true;
  // 적 탄
  n = 0;
  for (const b of ebullets) { _m.compose(_p.set(b.x, 0.7, b.z), _q.identity(), _s.setScalar(1)); P.ebullet.setMatrixAt(n++, _m); }
  P.ebullet.count = n; P.ebullet.instanceMatrix.needsUpdate = true;
  // 구슬·코인
  let no = 0, nc = 0, nh = 0;
  for (const p of pickups) {
    const bob = p.vy === 0 ? Math.sin(time * 4 + p.x) * 0.08 : 0;
    _q.setFromAxisAngle(UP, time * 3 + p.z);
    _m.compose(_p.set(p.x, p.y + bob, p.z), _q, _s.setScalar(1));
    if (p.kind === 'orb') P.orb.setMatrixAt(no++, _m); else if (p.kind === 'heart') { if (nh < 20) P.heart.setMatrixAt(nh++, _m); } else P.coin.setMatrixAt(nc++, _m);
  }
  P.heart.count = nh; P.heart.instanceMatrix.needsUpdate = true;
  P.orb.count = no; P.coin.count = nc; P.orb.instanceMatrix.needsUpdate = P.coin.instanceMatrix.needsUpdate = true;
  // 파편
  n = 0; let np = 0;
  for (const p of parts) {
    const k = p.life / p.max;
    if (p.puff) {
      // 둥근 연기: 처음엔 커지다가 끝에 줄어듦
      const s = p.scale * (1 + p.grow * (1 - k)) * Math.min(1, k * 3);
      _m.compose(_p.set(p.x, p.y, p.z), _q.identity(), _s.setScalar(s));
      P.puff.setMatrixAt(np, _m); P.puff.setColorAt(np, _c.setHex(p.color)); np++;
    } else {
      const s = p.scale * Math.max(0.2, k);
      _m.compose(_p.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(p.life * 7, p.life * 5, 0)), _s.setScalar(s));
      P.part.setMatrixAt(n, _m); P.part.setColorAt(n, _c.setHex(p.color)); n++;
    }
  }
  P.part.count = n; P.part.instanceMatrix.needsUpdate = true; if (P.part.instanceColor) P.part.instanceColor.needsUpdate = true;
  P.puff.count = np; P.puff.instanceMatrix.needsUpdate = true; if (P.puff.instanceColor) P.puff.instanceColor.needsUpdate = true;
  // 위험 지대: 테두리 + 터질 때까지 차오르는 원, 날아가는 포탄
  n = 0; let ns = 0;
  for (const h of hazards) {
    const k = 1 - Math.max(0, h.t) / h.max;
    _m.compose(_p.set(h.x, 0.045, h.z), _q.identity(), _s.set(h.r, 1, h.r)); P.hzRing.setMatrixAt(n, _m);
    _m.compose(_p.set(h.x, 0.04, h.z), _q, _s.set(h.r * k, 1, h.r * k)); P.hzFill.setMatrixAt(n++, _m);
    if (h.kind === 'shell') { _m.compose(_p.set(h.sx + (h.x - h.sx) * k, 1 + Math.sin(Math.PI * k) * 5 - k * 0.8, h.sz + (h.z - h.sz) * k), _q, _s.setScalar(1)); P.shell.setMatrixAt(ns++, _m); }
  }
  P.shell.count = ns;
  // 돌진 길, 폭탄병 폭발 범위(심지가 타는 동안), 북치기 영향 범위
  let nl = 0, na = 0;
  for (const e of enemies) {
    if (!e.alive || e.dying) continue;
    if (e.cfg.dashLen && e.state === 'windup' && nl < 20) {
      _m.compose(_p.set(e.x, 0.04, e.z), _q.setFromAxisAngle(UP, Math.atan2(e.lockDir.x, e.lockDir.z)), _s.set(e.r * 2 + 0.5, 1, e.cfg.dashLen)); P.lane.setMatrixAt(nl++, _m);
    } else if (e.cfg.fuseAt && e.state === 'windup' && n < 40) {
      const k = 1 - Math.max(0, e.st) / e.cfg.windup;
      _m.compose(_p.set(e.x, 0.045, e.z), _q.identity(), _s.set(e.cfg.blastR, 1, e.cfg.blastR)); P.hzRing.setMatrixAt(n, _m);
      _m.compose(_p.set(e.x, 0.04, e.z), _q, _s.set(e.cfg.blastR * k, 1, e.cfg.blastR * k)); P.hzFill.setMatrixAt(n++, _m);
    } else if (e.type === 'drummer' && na < 8) {
      const s = e.cfg.auraR * (0.94 + 0.06 * Math.sin(time * 8)); _m.compose(_p.set(e.x, 0.04, e.z), _q.identity(), _s.set(s, 1, s)); P.aura.setMatrixAt(na++, _m);
    }
  }
  P.hzRing.count = P.hzFill.count = n; P.lane.count = nl; P.aura.count = na;
  for (const k of ['hzRing', 'hzFill', 'shell', 'lane', 'aura']) P[k].instanceMatrix.needsUpdate = true;
  // 총잡이 조준선
  n = 0;
  for (const e of enemies) {
    if (!e.alive || e.dying || e.state !== 'windup' || e.type !== 'gunner') continue;
    if (Math.floor(e.st * 14) % 2) continue;
    _q.setFromAxisAngle(UP, Math.atan2(e.lockDir.x, e.lockDir.z));
    _m.compose(_p.set(e.x, 0.05, e.z), _q, _s.set(1, 1, 10));
    P.aim.setMatrixAt(n++, _m);
  }
  P.aim.count = n; P.aim.instanceMatrix.needsUpdate = true;
  // 체력 막대 (맞았을 때만)
  n = 0;
  const right = _p.set(1, 0, 0).applyQuaternion(camQ).clone();
  for (const e of enemies) {
    if (!e.alive || e.dying || G.opt.hpBars === 'none' || (e.barT <= 0 && !(G.opt.hpBars === 'always' && e.hp < e.maxHp))) continue;
    const y = 1.55 * e.cfg.scale + 0.15 + e.y + (e.cfg.gear === 'bomb' ? 0.6 : 0), ratio = clamp(e.hp / e.maxHp, 0, 1);
    _m.compose(_p.set(e.x, y, e.z), camQ, _s.set(1, 1, 1)); P.barBg.setMatrixAt(n, _m);
    _m.compose(_p.set(e.x + right.x * (ratio - 1) * 0.45, y + right.y * (ratio - 1) * 0.45, e.z + right.z * (ratio - 1) * 0.45), camQ, _s.set(ratio, 0.8, 1)); P.barFg.setMatrixAt(n, _m);
    n++;
  }
  P.barBg.count = P.barFg.count = n; P.barBg.instanceMatrix.needsUpdate = P.barFg.instanceMatrix.needsUpdate = true;
}

const _v = new THREE.Vector3();
function updateDmgNums(dt) {
  const w = dmgLayer.clientWidth, h = dmgLayer.clientHeight;
  for (const d of dmgNums) {
    if (d.t <= 0) continue;
    d.t -= dt;
    if (d.t <= 0) { d.el.style.display = 'none'; continue; }
    const k = 1 - d.t / CFG.fx.dmgNumTime;
    _v.set(d.x, d.y + k * 0.8, d.z).project(G.camera);
    d.el.style.transform = `translate(${(_v.x * 0.5 + 0.5) * w}px, ${(-_v.y * 0.5 + 0.5) * h}px) translate(-50%,-50%) scale(${k < 0.15 ? 0.7 + k * 3 : 1.15 - k * 0.3})`;
    d.el.style.opacity = Math.min(1, d.t / CFG.fx.dmgNumTime * 2.5);
  }
}

// ------------------------------------------------------------
// 카메라: 50도 위에서, 0.15초 지연으로 따라감. 가리는 나무는 반투명
// ------------------------------------------------------------
function updateCamera(dt, snap = false) {
  const run = G.run;
  const k = snap ? 1 : 1 - Math.exp(-dt / CFG.camera.followLag);
  G.camPos.x += (player.x - G.camPos.x) * k;
  G.camPos.z += (player.z - G.camPos.z) * k;
  const pitch = CFG.camera.pitchDeg * D2R, d = G.camDist;
  let sx = 0, sz = 0;
  if (run.shake > 0 && G.shakeOn) { const a = CFG.fx.shakeAmount * run.shakeAmp * G.opt.shake; sx = rand(-1, 1) * a; sz = rand(-1, 1) * a; }
  G.camera.position.set(G.camPos.x + sx, 0.6 + Math.sin(pitch) * d, G.camPos.z + Math.cos(pitch) * d + sz);
  G.camera.lookAt(G.camPos.x + sx, 0.6, G.camPos.z + sz);
  // 나무 반투명
  for (const o of run.obs) {
    if (!o.tree) continue;
    const dz = o.z - player.z, dx = Math.abs(o.x - player.x);
    const hide = dz > -0.3 && dz < 4.4 * (o.scale / 3.5) && dx < 1.6;
    const target = hide ? CFG.camera.occludeOpacity : 1;
    if (o.fade !== target) {
      o.fade += (target - o.fade) * Math.min(1, dt * 10 || 1);
      if (Math.abs(o.fade - target) < 0.02) o.fade = target;
      for (const m of o.mats) { m.opacity = o.fade; m.depthWrite = o.fade > 0.99; }
      for (const l of o.outl) l.visible = o.fade > 0.99;
    }
  }
}

// ------------------------------------------------------------
// 한 프레임
// ------------------------------------------------------------
export function stepGame(dt, input) {
  const run = G.run;
  // 멈칫(히트스톱): 아주 잠깐 세상이 멈춤
  if (G.hitstop > 0) { G.hitstop -= dt; updateCamera(dt); return; }
  if (!run.over) {
    run.t += dt;
    updatePlayer(dt, input);
    updateSpawner(dt);
  } else {
    player.c.mixer.update(dt);
    run.deadT -= dt;
  }
  updateEnemies(dt);
  if (!run.over) { updateBullets(dt); updateHazards(dt); updatePickups(dt); updateSkills(dt); }
  updateFx(dt);
  if (run.shake > 0) run.shake -= dt;
  if (run.grace > 0) run.grace -= dt;
  if (run.vign > 0) run.vign -= dt;
  vignetteEl.style.opacity = run.vign > 0 && !G.opt.reduceFlash ? Math.min(1, run.vign / CFG.fx.vignetteTime) : 0;
  updateCamera(dt);
  G.time += dt;
  writeInstances(G.time);
  updateDmgNums(dt);
}
export function renderGame() { G.renderer.render(G.scene, G.camera); }

// 마우스 위치 → 바닥 위 방향
const _ray = new THREE.Raycaster(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6), _hit = new THREE.Vector3();
export function screenToAim(nx, ny) {
  _ray.setFromCamera({ x: nx, y: ny }, G.camera);
  if (!_ray.ray.intersectPlane(_plane, _hit)) return null;
  return { x: _hit.x - player.x, z: _hit.z - player.z };
}

// ------------------------------------------------------------
// 레벨업 카드
// ------------------------------------------------------------
// 능력치 카드 효과를 "지금 → 바뀔 값"으로
function statDesc(id) {
  const r = G.run, hp = Math.ceil(r.hp), f1 = (v) => v.toFixed(1), f2 = (v) => v.toFixed(2);
  const L = (label, a, b) => `${label}<br><b class="v">${a} → ${b}</b>`;
  switch (id) {
    case 'body': return L(t('stat.maxHp'), r.maxHp, r.maxHp + 20) + `<br>${t('stat.hp')} ${hp} → ${Math.min(r.maxHp + 20, hp + 20)}`;
    case 'sharp': return L(t('stat.atk'), Math.round(r.atkMul * 100) + '%', Math.round((r.atkMul + 0.15) * 100) + '%');
    case 'quick': { const iv = r.w.interval * r.intervalMul; return L(t('stat.interval'), f2(iv), f2(iv * 0.85) + t('unitSec')); }
    case 'light': { const sp = CFG.player.speed * r.spdMul; return L(t('stat.speed'), f1(sp), f1(sp * 1.1) + t('unitMs')); }
    case 'aid': return L(t('stat.hp'), hp, Math.min(r.maxHp, hp + 40));
    case 'magnet': return L(t('stat.magnet'), r.magnet + 'm', (r.magnet + 1) + 'm');
  }
  return '';
}
export function makeCards() {
  const run = G.run;
  const newLv = run.level + 1;
  const cards = [];
  const statPool = CFG.statCards.slice().sort(() => Math.random() - 0.5);
  if (newLv % CFG.level.abilityEvery === 0 && !run.statOnly) {
    const wt = run.w.type, no = run.w.noAbil || [];
    const cand = Object.entries(CFG.abilities)
      .filter(([k, a]) => (a.for === 'both' || a.for === wt) && run.abil[k] < CFG.abilityMax && !no.includes(k))
      .sort(() => Math.random() - 0.5).slice(0, 3);
    for (const [k, a] of cand) {
      const l = run.abil[k] + 1;
      const V = CFG.abilityVal[k];
      cards.push({ kind: 'ability', id: k, name: a.name, level: l, isNew: l === 1,
        desc: l === 1 ? a.desc(1) : `<b class="v">${V(l - 1)}</b><br>→ <b class="v">${V(l)}</b>` });
    }
  }
  while (cards.length < 3) {
    const s = statPool.shift();
    cards.push({ kind: 'stat', id: s.id, name: s.name, desc: statDesc(s.id), count: run.cards[s.id] || 0 });
  }
  return cards;
}
export function applyCard(card) {
  const run = G.run;
  run.level++; run.pendingLv--;
  if (run.statOnly > 0) run.statOnly--;
  run.grace = CFG.cardGrace;   // 재개 직후 잠깐 무적(깜빡임 없음)
  if (card.kind === 'ability') { run.abil[card.id]++; ringFx(true); sfx('ability'); }
  else {
    run.cards[card.id] = (run.cards[card.id] || 0) + 1;
    switch (card.id) {
      case 'body': run.maxHp += 20; run.hp = Math.min(run.maxHp, run.hp + 20); break;
      case 'sharp': run.atkMul += 0.15; break;
      case 'quick': run.intervalMul *= 0.85; break;
      case 'light': run.spdMul *= 1.1; break;
      case 'aid': run.hp = Math.min(run.maxHp, run.hp + 40); break;
      case 'magnet': run.magnet += 1; break;
    }
    ringFx(false); sfx('levelup');
  }
}

// 성능 측정용: 적을 한 번에 채운다 (주소 뒤에 #stress)
export function stressFill() {
  const m = diffMul(0);
  const types = Object.keys(CFG.enemies);
  for (let i = 0; aliveEnemies() < CFG.diff.maxEnemies && i < 200; i++) {
    const p = spawnPoint(); if (p) spawnEnemy(types[i % types.length], p.x, p.z, { hp: 1, dmg: 1 });
  }
}
// 시험용: 플레이어 주변에 적을 바로 세운다 (콘솔에서 __game.spawnNear(8, 4))
export function spawnNear(n = 8, r = 4, types = ['blade', 'gunner', 'rusher', 'brute']) {
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, x = player.x + Math.sin(a) * r, z = player.z + Math.cos(a) * r;
    if (!pointBlocked(x, z, 0.6)) spawnEnemy(types[i % types.length], x, z, { hp: 1, dmg: 1 });
  }
}
