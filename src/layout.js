// 버튼 배치: 조이스틱(고정 방식일 때 자리)·스킬·정지 버튼의 자리와 크기, 조이스틱 영역.
// 저장은 오른손 기준 화면 비율(0~1). 왼손잡이면 좌우를 뒤집어 보여 준다(정지 버튼은 그대로).
import { CFG } from './config.js';

export const stickBase = (H) => Math.max(CFG.input.stickMin, H * CFG.input.stickRatio);

// 기본 자리(px, 오른손 기준)
export function defaultLayout(W, H) {
  const D = stickBase(H), B = CFG.skillBtn;
  return {
    move: { x: 12 + D * 0.75, y: H - 8 - D * 0.6 },
    aim: { x: W - 12 - D * 0.75, y: H - 8 - D * 0.6 },
    skill: { x: W - B.centerFromRight, y: H * (1 - B.centerFromBottom), s: 1 },
    pause: { x: W - 12 - CFG.settings.pauseBtn / 2, y: 8 + CFG.settings.pauseBtn / 2, s: 1 },
    split: 0.5, top: CFG.input.hudExclude,
  };
}

// 저장값 + 화면 크기 → 지금 보이는 자리(px). left = 왼손잡이
export function resolveLayout(saved, W, H, left) {
  const d = defaultLayout(W, H), L = saved || {};
  const pt = (k) => (L[k] ? { x: L[k].x * W, y: L[k].y * H, s: L[k].s ?? 1 } : { ...d[k] });
  const out = { move: pt('move'), aim: pt('aim'), skill: pt('skill'), pause: pt('pause'), split: L.split ?? d.split, top: L.top ?? d.top };
  if (left) {
    for (const k of ['move', 'aim', 'skill']) out[k].x = W - out[k].x;
  }
  return out;
}
// 보이는 자리(px) → 저장값(오른손 기준 비율)
export function toSaved(disp, W, H, left) {
  const f = (p, mirror) => ({ x: (mirror ? W - p.x : p.x) / W, y: p.y / H, s: p.s ?? 1 });
  return {
    move: f(disp.move, left), aim: f(disp.aim, left), skill: f(disp.skill, left), pause: f(disp.pause, false),
    split: disp.split, top: disp.top,
  };
}
