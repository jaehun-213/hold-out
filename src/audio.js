// 효과음: 음원 파일 없이 Web Audio로 코드에서 만든다.
import { CFG } from './config.js';

let ctx = null, master = null, sfxBus = null, uiBus = null, enabled = true;
let vols = { vol: 0.8, sfx: 1, ui: 0.7 }, bgMuted = false;
const UI_SOUNDS = new Set(['click', 'buy', 'deny', 'start']);   // 버튼 누름 소리 = UI 소리
let bus = null;   // 지금 만드는 소리가 들어갈 통로
const playing = {}; // 소리 이름 → 지금 울리는 개수

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended' && !bgMuted) ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    uiBus = ctx.createGain(); uiBus.connect(master);
    applyVol();
  } catch (e) { ctx = null; }
}
export function setSound(on) { enabled = on; }
function applyVol() {
  if (!ctx) return;
  master.gain.value = 0.5 * vols.vol;
  sfxBus.gain.value = vols.sfx; uiBus.gain.value = vols.ui;
}
// 설정 [소리]: 0~100
export function setVolumes(vol, sfxV, uiV) { vols = { vol: vol / 100, sfx: sfxV / 100, ui: uiV / 100 }; applyVol(); }
// 다른 앱으로 나가면 소리 끄기
export function setBackground(hidden) {
  bgMuted = hidden;
  if (!ctx) return;
  if (hidden) ctx.suspend(); else ctx.resume();
}

// 짧은 음 하나: 주파수가 f0에서 f1으로 미끄러지는 소리
function tone(t0, { type = 'square', f0 = 440, f1 = f0, dur = 0.1, vol = 0.3, attack = 0.005 }) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(bus);
  o.start(t0); o.stop(t0 + dur + 0.02);
  return t0 + dur;
}
let noiseBuf = null;
function noise(t0, { dur = 0.1, vol = 0.3, f = 1200, q = 1, type = 'bandpass' }) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(fl); fl.connect(g); g.connect(bus);
  s.start(t0); s.stop(t0 + dur + 0.02);
  return t0 + dur;
}

// 저음(쿵)을 받쳐 묵직하게. 길이는 짧게
const thump = (t, f = 110, dur = 0.09, vol = 0.35) => tone(t, { type: 'sine', f0: f, f1: f * 0.45, dur, vol, attack: 0.002 });
const SOUNDS = {
  swing:  (t) => (noise(t, { dur: 0.09, vol: 0.4, f: 1100, q: 0.9 }), thump(t, 140, 0.06, 0.2)),           // 휙
  thrust: (t) => (noise(t, { dur: 0.07, vol: 0.4, f: 1800, q: 1.2 }), tone(t, { type: 'triangle', f0: 500, f1: 900, dur: 0.06, vol: 0.12 })),
  hammer: (t) => (thump(t, 90, 0.16, 0.55), noise(t, { dur: 0.12, vol: 0.35, f: 300, q: 0.7, type: 'lowpass' })),
  shot:   (t) => (tone(t, { type: 'square', f0: 820, f1: 260, dur: 0.045, vol: 0.11 }),                    // 탕
                  noise(t, { dur: 0.04, vol: 0.18, f: 2600, q: 0.7 }), thump(t, 150, 0.05, 0.25)),
  shotgun:(t) => (noise(t, { dur: 0.12, vol: 0.4, f: 1400, q: 0.5 }), thump(t, 95, 0.12, 0.5)),
  flame:  (t) => noise(t, { dur: 0.2, vol: 0.16, f: 700, q: 0.4, type: 'lowpass' }),
  hit:    (t) => (noise(t, { dur: 0.05, vol: 0.3, f: 500, q: 1, type: 'lowpass' }),                      // 퍽
                  thump(t, 170, 0.06, 0.3)),
  crit:   (t) => (noise(t, { dur: 0.06, vol: 0.35, f: 3000, q: 1.5 }), thump(t, 200, 0.08, 0.35), tone(t, { type: 'square', f0: 1400, f1: 1800, dur: 0.05, vol: 0.08 })),
  eshot:  (t) => tone(t, { type: 'triangle', f0: 220, f1: 110, dur: 0.09, vol: 0.25 }),                // 툭
  pickup: (t) => tone(t, { type: 'sine', f0: 1500, f1: 1900, dur: 0.06, vol: 0.12 }),                  // 띵
  coin:   (t) => (tone(t, { type: 'square', f0: 1300, dur: 0.04, vol: 0.07 }),
                  tone(t + 0.04, { type: 'square', f0: 1750, dur: 0.07, vol: 0.07 })),
  levelup:(t) => [523, 659, 784].forEach((f, i) => tone(t + i * 0.08, { type: 'triangle', f0: f, dur: 0.13, vol: 0.25 })),
  ability:(t) => [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.09, { type: 'square', f0: f, dur: i === 3 ? 0.3 : 0.11, vol: 0.14 })),
  hurt:   (t) => (tone(t, { type: 'sawtooth', f0: 170, f1: 70, dur: 0.15, vol: 0.25 }), thump(t, 80, 0.12, 0.45)),   // 윽
  death:  (t) => tone(t, { type: 'sawtooth', f0: 400, f1: 60, dur: 0.9, vol: 0.25 }),                  // 뿌우
  warn:   (t) => tone(t, { type: 'sine', f0: 700, f1: 600, dur: 0.06, vol: 0.06 }),
  // 후반 적(v9): 심지, 돌진 예고·돌진, 덩치 점프, 포격, 북, 무리, 하트
  fuse:   (t) => (noise(t, { dur: 0.35, vol: 0.16, f: 5000, q: 0.8, type: 'highpass' }), tone(t, { type: 'square', f0: 900, f1: 1500, dur: 0.3, vol: 0.05 })),
  warn2:  (t) => tone(t, { type: 'sawtooth', f0: 160, f1: 260, dur: 0.22, vol: 0.12 }),
  dash:   (t) => (noise(t, { dur: 0.3, vol: 0.28, f: 500, q: 0.7 }), thump(t, 120, 0.12, 0.35)),
  jump:   (t) => tone(t, { type: 'triangle', f0: 150, f1: 420, dur: 0.25, vol: 0.2 }),
  mortar: (t) => (thump(t, 130, 0.1, 0.4), tone(t, { type: 'sine', f0: 500, f1: 1100, dur: 0.3, vol: 0.07 })),
  drum:   (t) => (thump(t, 120, 0.12, 0.35), thump(t + 0.14, 150, 0.09, 0.25)),
  horde:  (t) => (tone(t, { type: 'sawtooth', f0: 196, dur: 0.22, vol: 0.1 }), tone(t + 0.2, { type: 'sawtooth', f0: 262, dur: 0.35, vol: 0.12 })),
  heal:   (t) => [659, 988].forEach((f, i) => tone(t + i * 0.08, { type: 'sine', f0: f, dur: 0.16, vol: 0.2 })),
  whoosh: (t) => noise(t, { dur: 0.14, vol: 0.22, f: 2600, q: 0.6, type: 'highpass' }),               // 슉
  click:  (t) => (tone(t, { type: 'sine', f0: 700, f1: 950, dur: 0.035, vol: 0.14 }), thump(t, 180, 0.04, 0.15)),
  start:  (t) => (thump(t, 120, 0.12, 0.4), [523, 784].forEach((f, i) => tone(t + i * 0.07, { type: 'square', f0: f, dur: 0.1, vol: 0.12 }))),
  buy:    (t) => (thump(t, 140, 0.08, 0.25), [784, 1175, 1568].forEach((f, i) => tone(t + i * 0.06, { type: 'triangle', f0: f, dur: 0.1, vol: 0.2 }))),
  deny:   (t) => tone(t, { type: 'square', f0: 200, f1: 150, dur: 0.14, vol: 0.12 }),
  // 스킬마다 다른 소리
  ready:  (t) => (tone(t, { type: 'sine', f0: 1320, dur: 0.07, vol: 0.14 }), tone(t + 0.06, { type: 'sine', f0: 1760, dur: 0.12, vol: 0.14 })),
  roll:   (t) => (noise(t, { dur: 0.22, vol: 0.3, f: 600, q: 0.6 }), thump(t + 0.18, 100, 0.08, 0.3)),
  trap:   (t) => (tone(t, { type: 'square', f0: 900, f1: 700, dur: 0.04, vol: 0.1 }), tone(t + 0.06, { type: 'square', f0: 1200, dur: 0.04, vol: 0.1 })),
  snap:   (t) => (noise(t, { dur: 0.06, vol: 0.45, f: 3500, q: 2 }), thump(t, 160, 0.08, 0.35)),
  whirl:  (t) => (noise(t, { dur: 0.4, vol: 0.32, f: 900, q: 1.5 }), thump(t, 90, 0.2, 0.35)),
  shield: (t) => [660, 880, 1320].forEach((f, i) => tone(t + i * 0.03, { type: 'sine', f0: f, f1: f * 1.02, dur: 0.35, vol: 0.1 })),
  block:  (t) => tone(t, { type: 'triangle', f0: 1800, f1: 1400, dur: 0.06, vol: 0.12 }),
  meteor: (t) => tone(t, { type: 'sine', f0: 1600, f1: 300, dur: 0.95, vol: 0.09 }),
  boom:   (t) => (thump(t, 70, 0.4, 0.7), noise(t, { dur: 0.45, vol: 0.5, f: 400, q: 0.5, type: 'lowpass' })),
  turret: (t) => (tone(t, { type: 'square', f0: 300, f1: 600, dur: 0.08, vol: 0.1 }), thump(t + 0.08, 130, 0.08, 0.3), tone(t + 0.12, { type: 'square', f0: 900, dur: 0.05, vol: 0.08 })),
  tshot:  (t) => (tone(t, { type: 'square', f0: 1100, f1: 500, dur: 0.035, vol: 0.06 }), thump(t, 200, 0.03, 0.12)),
  revive: (t) => [392, 523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.07, { type: 'triangle', f0: f, dur: 0.18, vol: 0.2 })),
};

// 같은 소리는 동시에 최대 8개
export function sfx(name) {
  if (!enabled || !ctx || ctx.state !== 'running' || bgMuted) return;
  bus = UI_SOUNDS.has(name) ? uiBus : sfxBus;
  const n = playing[name] || 0;
  if (n >= CFG.sound.maxSame) return;
  const t = ctx.currentTime + 0.005;
  const r = SOUNDS[name](t);
  const end = (typeof r === 'number' ? r : t + 0.4) - t;
  playing[name] = n + 1;
  setTimeout(() => { playing[name]--; }, Math.max(50, end * 1000));
}
