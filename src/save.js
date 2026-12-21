// 저장: 브라우저 안 저장 공간(localStorage)의 키 하나에 JSON으로.
export const KEY = 'survive_save';
const VERSION = 2;

export function defaults() {
  return {
    version: VERSION, coins: 0, growthPoints: 0,
    upgrades: { hp: 0, atk: 0, speed: 0 },
    ownedCharacters: ['adventurer'], ownedWeapons: ['sword', 'pistol'],
    equippedCharacter: 'adventurer', equippedWeapon: 'pistol',
    bestTimeSec: 0, bestKills: 0, bestLevel: 0, soundOn: true, tutorialDone: false,
    // version 2에서 추가
    characterLevels: {},              // 캐릭터 → 1~5
    weaponLevels: {},                 // 무기 → 0~5 (+강화)
    armor: { helmet: 0, body: 0, boots: 0 },   // 0 없음, 1 나무, 2 철, 3 금
    ownedSkins: [], equippedSkin: {}, // 5레벨 색 변형 스킨
    graphicsQuality: 'auto',          // auto(첫 판에 자동 결정) / high / low
    screenShake: true,
  };
}

// 다른 버전 데이터가 와도 아는 값은 살려서 새 형식으로 옮긴다.
export function migrate(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  for (const k of Object.keys(d)) {
    if (raw[k] === undefined) continue;
    if (k === 'upgrades' || k === 'armor') Object.assign(d[k], raw[k]);
    else d[k] = raw[k];
  }
  d.version = VERSION;
  if (!d.ownedCharacters.includes('adventurer')) d.ownedCharacters.push('adventurer');
  for (const w of ['sword', 'pistol']) if (!d.ownedWeapons.includes(w)) d.ownedWeapons.push(w);
  return d;
}

export let saveOk = true;

export function load() {
  try {
    const s = localStorage.getItem(KEY);
    return migrate(s ? JSON.parse(s) : null);
  } catch (e) {
    saveOk = false;
    return defaults();
  }
}

// 실패해도 게임은 계속. 실패 여부만 돌려준다.
export function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    saveOk = true;
  } catch (e) {
    saveOk = false;
  }
  return saveOk;
}

// 내보내기 코드: "SV1-" + base64(JSON). 압축 없음
export function exportCode(data) {
  const json = JSON.stringify(data);
  return 'SV1-' + btoa(String.fromCharCode(...new TextEncoder().encode(json)));
}
// 가져오기: 형식이 틀리면 null. 다른 버전 기록도 새 형식으로 옮긴다
export function importCode(code) {
  try {
    const m = String(code).trim().match(/^SV(\d+)-([A-Za-z0-9+/=\s]+)$/);
    if (!m) return null;
    const bin = atob(m[2].replace(/\s+/g, ''));
    const raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    if (!raw || typeof raw !== 'object' || typeof raw.coins !== 'number' || !Array.isArray(raw.ownedCharacters)) return null;
    return migrate(raw);
  } catch (e) { return null; }
}
export function wipe() {
  try { localStorage.removeItem(KEY); } catch (e) {}
  return defaults();
}
