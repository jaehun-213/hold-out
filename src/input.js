// 조작: 휴대폰은 이동·조준 조이스틱 두 개(방식·크기·영역은 설정), PC는 키보드 + 마우스
import { CFG } from './config.js';
import { resolveLayout, stickBase } from './layout.js';

export const input = {
  move: { x: 0, z: 0 }, aiming: false, aim: { x: 0, z: 0 }, aimAuto: false, tap: false, skill: false,
  enabled: false,
};
// 설정 화면에서 바뀌는 값
const opt = { moveMode: 'press', aimMode: 'press', stickSize: 100, stickOpacity: 60, deadzone: 10, leftHanded: false, layout: null, pcMove: 'wasd', pcSkill: 'space' };
let L = null;   // 지금 화면 크기에 맞춘 배치(px)
let layer, sticks, keys = {}, mouse = { down: false, nx: 0, ny: 0, active: false };
let aimFn = null;
let rot = false;   // 휴대폰 세로일 때 게임 전체를 90도 돌려 그리는 중인가
export function setRotated(r) { if (r !== rot) releaseAll(); rot = r; }
// 화면 좌표 → 게임 화면(돌리기 전) 안의 좌표
export function toLocal(e) {
  if (rot) return { x: e.clientY, y: window.innerWidth - e.clientX };
  const r = layer.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
export const isRotated = () => rot;
const appW = () => layer.parentElement.clientWidth, appH = () => layer.parentElement.clientHeight;   // #touch는 게임 중에만 보여서 #app 크기를 쓴다
const diam = () => stickBase(appH()) * opt.stickSize / 100;
const stickR = () => diam() / 2;

export function setInputOptions(o) {
  Object.assign(opt, o);
  relayout();
}
// 화면 크기나 설정이 바뀌면 조이스틱 자리·크기를 다시 계산
export function relayout() {
  if (!layer) return;
  const W = appW(), H = appH();
  L = resolveLayout(opt.layout, W, H, opt.leftHanded);
  const D = diam();
  for (const s of Object.values(sticks)) {
    const p = L[s.kind];
    Object.assign(s.ghost.style, { left: p.x - D / 2 + 'px', top: p.y - D / 2 + 'px', width: D + 'px', height: D + 'px', opacity: opt.stickOpacity / 100 * 0.6 });
    Object.assign(s.base.style, { width: D + 'px', height: D + 'px', margin: `${-D / 2}px 0 0 ${-D / 2}px` });
  }
}
export const layoutNow = () => L;

export function initInput(layerEl, screenToAim, onPause) {
  layer = layerEl; aimFn = screenToAim;
  sticks = { move: makeStick('move'), aim: makeStick('aim') };
  // 엄지 자리 안내: 흐린 원
  for (const s of Object.values(sticks)) { s.ghost = Object.assign(document.createElement('div'), { className: 'ghost' }); layer.append(s.ghost); }
  // 손가락은 화면 전체에서 추적한다: 레벨업 카드를 누른 손가락도 게임 재개 후 바로 조이스틱이 될 수 있게
  window.addEventListener('pointerdown', down, { passive: false, capture: true });   // 카드보다 먼저 손가락을 기록
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  layer.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'Escape') onPause();
    const sk = opt.pcSkill === 'q' ? 'KeyQ' : opt.pcSkill === 'space' ? 'Space' : '';
    if (e.code === sk && input.enabled) { input.skill = true; e.preventDefault(); }
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { keys = {}; mouse.down = false; releaseAll(); });
  relayout();
}

function makeStick(kind) {
  const base = document.createElement('div'); base.className = 'stick ' + kind;
  const knob = document.createElement('div'); knob.className = 'knob';
  base.appendChild(knob); layer.appendChild(base);
  return { kind, base, knob, id: null, ox: 0, oy: 0, dx: 0, dy: 0, t0: 0, moved: 0 };
}
const modeOf = (s) => (s.kind === 'move' ? opt.moveMode : opt.aimMode);

const active = new Map();   // 지금 화면에 닿아 있는 손가락: id → 게임 화면 안 좌표
function down(e) {
  // 스킬·일시정지 버튼을 누른 손가락은 조이스틱으로 잡지 않는다
  const onBtn = e.target.closest && e.target.closest('#skillBtn,#pauseBtn');
  if (e.pointerType !== 'mouse' && !onBtn) active.set(e.pointerId, toLocal(e));
  if (!layer.contains(e.target)) return;      // 버튼·카드 위 터치는 그쪽이 처리
  e.preventDefault();
  if (!input.enabled) return;
  if (e.pointerType === 'mouse') {
    mouse.active = true;
    if (e.button === 0) mouse.down = true;
    if (e.button === 2 && opt.pcSkill === 'rmb') input.skill = true;   // PC: 오른쪽 클릭 = 스킬
    setMouse(e);
    return;
  }
  const { x, y } = toLocal(e);
  startStick(e.pointerId, x, y, false);
}
// 어느 조이스틱 영역인가: 위쪽(HUD) 제외, 왼쪽 split 비율이 이동(왼손잡이면 오른쪽)
function zoneOf(x, y) {
  const W = appW(), H = appH();
  if (y < H * L.top) return null;
  const moveSide = opt.leftHanded ? x > W * (1 - L.split) : x < W * L.split;
  return moveSide ? sticks.move : sticks.aim;
}
function startStick(id, x, y, adopted) {
  const s = zoneOf(x, y);       // 처음 누른 쪽 조이스틱을 끝까지 유지
  if (!s || s.id !== null) return;
  s.ghost.style.display = 'none';
  s.id = id; s.dx = s.dy = 0; s.t0 = performance.now(); s.moved = 0; s.noTap = adopted;
  if (modeOf(s) === 'fixed') { const p = L[s.kind]; s.ox = p.x; s.oy = p.y; }
  else { s.ox = x; s.oy = y; }
  s.base.style.display = 'block';
  s.base.style.left = s.ox + 'px'; s.base.style.top = s.oy + 'px';
  if (modeOf(s) === 'fixed') dragStick(s, x, y);
  else s.knob.style.transform = 'translate(-50%,-50%)';
}
// 게임이 다시 움직일 때: 이미 화면에 대고 있던 손가락을 그 자리에서 조이스틱으로 잡는다
export function adoptPointers() {
  for (const [id, p] of active) {
    if (sticks.move.id === id || sticks.aim.id === id) continue;
    startStick(id, p.x, p.y, true);
  }
}
function dragStick(s, px, py) {
  let dx = px - s.ox, dy = py - s.oy;
  const max = stickR(), l = Math.hypot(dx, dy);
  s.moved = Math.max(s.moved, l);
  if (l > max) {
    // 따라오기: 손가락이 원 밖으로 나가면 원이 손가락 쪽으로 끌려옴
    if (modeOf(s) === 'follow') {
      s.ox = px - dx / l * max; s.oy = py - dy / l * max;
      s.base.style.left = s.ox + 'px'; s.base.style.top = s.oy + 'px';
    }
    dx = dx / l * max; dy = dy / l * max;
  }
  s.dx = dx / max; s.dy = dy / max;
  s.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
}
function move(e) {
  if (e.pointerType === 'mouse') { setMouse(e); return; }
  if (active.has(e.pointerId)) active.set(e.pointerId, toLocal(e));
  for (const s of Object.values(sticks)) {
    if (s.id !== e.pointerId) continue;
    const p = toLocal(e);
    dragStick(s, p.x, p.y);
  }
}
function up(e) {
  if (e.pointerType === 'mouse') { if (e.button === 0) mouse.down = false; return; }
  active.delete(e.pointerId);
  for (const s of Object.values(sticks)) {
    if (s.id !== e.pointerId) continue;
    if (s === sticks.aim && !s.noTap && performance.now() - s.t0 < CFG.input.tapTime * 1000 && s.moved < 14) input.tap = true;
    s.id = null; s.dx = s.dy = 0; s.base.style.display = 'none'; s.ghost.style.display = '';
  }
}
function setMouse(e) {
  const p = toLocal(e);
  mouse.nx = p.x / layer.clientWidth * 2 - 1;
  mouse.ny = -(p.y / layer.clientHeight * 2 - 1);
}
export function releaseAll() {
  if (!sticks) return;
  for (const s of Object.values(sticks)) { s.id = null; s.dx = s.dy = 0; s.base.style.display = 'none'; s.ghost.style.display = ''; }
  mouse.down = false;
}

// 매 프레임 호출: 입력을 정리해 input에 담는다
export function pollInput() {
  const m = sticks.move, a = sticks.aim;
  let mx = m.dx, mz = m.dy;
  const arrows = opt.pcMove === 'arrows';
  const R = arrows ? keys.ArrowRight : keys.KeyD, Lf = arrows ? keys.ArrowLeft : keys.KeyA, D = arrows ? keys.ArrowDown : keys.KeyS, U = arrows ? keys.ArrowUp : keys.KeyW;
  const kx = (R ? 1 : 0) - (Lf ? 1 : 0), kz = (D ? 1 : 0) - (U ? 1 : 0);
  if (kx || kz) { const l = Math.hypot(kx, kz); mx = kx / l; mz = kz / l; }
  // 조이스틱 가운데 작은 범위(데드존)는 무시
  const dz = opt.deadzone / 100;
  if (Math.hypot(mx, mz) < dz) { mx = 0; mz = 0; }
  input.move.x = mx; input.move.z = mz;

  if (a.id !== null) {
    input.aiming = true;
    if (Math.hypot(a.dx, a.dy) > dz + CFG.settings.aimDeadExtra) { input.aim.x = a.dx; input.aim.z = a.dy; input.aimAuto = false; }
    else { input.aimAuto = true; input.aim.x = input.aim.z = 0; }
  } else if (mouse.active) {
    input.aiming = mouse.down;
    input.aimAuto = false;
    const d = aimFn(mouse.nx, mouse.ny);
    if (d) { input.aim.x = d.x; input.aim.z = d.z; }
  } else input.aiming = false;
}
