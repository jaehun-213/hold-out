// 설정: 브라우저 저장 공간 키 "survive_settings"에 {version:1, ...}로 저장. 없는 항목은 기본값.
// 게임 기록(survive_save)과 따로 둔다.
const KEY = 'survive_settings';
const VERSION = 1;

// 탭별 기본값. "이 탭 기본값으로"는 이 묶음만 되돌린다.
export const TAB_DEFAULTS = {
  control: {
    moveMode: 'press', aimMode: 'press', stickSize: 100, stickOpacity: 60, deadzone: 10,
    aimAssist: 'assist', leftHanded: false, vibrate: true, pcMove: 'wasd', pcSkill: 'space',
    layout: null,       // 버튼 배치(편집 화면에서 저장). null = 기본 자리
  },
  graphics: {
    quality: 'auto', autoLevel: '', pxBase: 2, fpsCap: 60, outline: true, particles: 'normal',
    shadows: true, shake: 100, resolution: 100, showFps: false,
  },
  sound: { sound: true, vol: 80, sfxVol: 100, uiVol: 70, muteBg: true },
  screen: { uiScale: 100, dmgNums: true, hpBars: 'hit', colorblind: 'off', reduceFlash: false, edgePad: 0 },
  game: { cardLock: 0.4, autoPause: true, skillAlert: true, buyConfirm: true },
  lang: { lang: '' },   // '' = 처음 실행 때 기기 언어로 정함
};

// 품질 단계가 정하는 아래 항목들
export const QUALITY_PRESETS = {
  low:  { outline: false, particles: 'few',    shadows: false, resolution: 75,  pxBase: 1 },
  mid:  { outline: true,  particles: 'normal', shadows: true,  resolution: 100, pxBase: 1.5 },
  high: { outline: true,  particles: 'many',   shadows: true,  resolution: 100, pxBase: 2 },
};
export const PRESET_KEYS = ['outline', 'particles', 'shadows', 'resolution'];

export function defaults() {
  const d = { version: VERSION };
  for (const g of Object.values(TAB_DEFAULTS)) Object.assign(d, structuredClone(g));
  return d;
}

function migrate(raw, old) {
  const d = defaults();
  // 처음 실행: 예전 로비 버튼 값(소리·그래픽·흔들림)을 가져온다
  if (!raw && old) {
    if (old.soundOn === false) d.sound = false;
    if (old.screenShake === false) d.shake = 0;
    if (old.graphicsQuality === 'low' || old.graphicsQuality === 'high') Object.assign(d, { quality: old.graphicsQuality }, QUALITY_PRESETS[old.graphicsQuality]);
  }
  if (raw && typeof raw === 'object') for (const k of Object.keys(d)) if (raw[k] !== undefined && typeof raw[k] === typeof d[k] || (k === 'layout' && raw[k])) d[k] = raw[k];
  d.version = VERSION;
  return d;
}

export function load(oldSave) {
  try {
    const s = localStorage.getItem(KEY);
    return migrate(s ? JSON.parse(s) : null, oldSave);
  } catch (e) { return migrate(null, oldSave); }
}
export function save(st) {
  try { localStorage.setItem(KEY, JSON.stringify(st)); return true; } catch (e) { return false; }
}
export function resetTab(st, tab) { Object.assign(st, structuredClone(TAB_DEFAULTS[tab])); }
export function resetAll(st) { const lang = st.lang; Object.assign(st, defaults()); st.lang = lang; }
