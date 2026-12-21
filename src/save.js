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
    rev: 0,                           // 저장할 때마다 +1. 다른 탭이 더 새 기록을 썼는지 비교용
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
// 저장 공간을 읽지 못했으면(막힘·깨짐) true. 이때는 쓰지 않는다: 기본값으로 진짜 기록을 덮어쓰지 않게
let readFailed = false;
const BAK = KEY + '_bak';     // 마지막으로 잘 쓴 기록 사본(본 기록이 깨졌을 때 대신 읽음)

function parse(s) {
  if (!s) return null;
  try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : undefined; } catch (e) { return undefined; }
}

// 저장 공간의 기록을 그대로 읽는다. 없으면 null, 읽기 실패면 undefined
export function peek() {
  let main, bak;
  try { main = localStorage.getItem(KEY); bak = localStorage.getItem(BAK); } catch (e) { return undefined; }
  const a = parse(main), b = parse(bak);
  if (a) return (b && (b.rev | 0) > (a.rev | 0)) ? b : a;
  if (b) return b;                  // 본 기록이 깨졌으면 사본
  if (main && a === undefined) return undefined;   // 깨졌는데 사본도 없음 → 지우지 말고 둔다
  return null;
}

export function load() {
  const raw = peek();
  if (raw === undefined) { readFailed = true; saveOk = false; return defaults(); }
  readFailed = false;
  return migrate(raw);
}

// 결과: 'ok' 저장함 / 'fail' 못 함 / 'conflict' 다른 탭이 더 새 기록을 써 둠(그 기록은 conflictData)
export let conflictData = null;
export function save(data) {
  if (readFailed) {
    // 처음에 못 읽었으면, 지금은 읽히는지 다시 본다. 여전히 안 되면 쓰지 않는다
    const raw = peek();
    if (raw === undefined) { saveOk = false; return 'fail'; }
    readFailed = false;
    if (raw && (raw.rev | 0) >= (data.rev | 0) && hasProgress(raw)) { conflictData = migrate(raw); return 'conflict'; }
  }
  const cur = peek();
  if (cur && (cur.rev | 0) > (data.rev | 0)) { conflictData = migrate(cur); return 'conflict'; }
  data.rev = (data.rev | 0) + 1;
  try {
    const json = JSON.stringify(data);
    localStorage.setItem(KEY, json);
    try { localStorage.setItem(BAK, json); } catch (e) {}
    saveOk = true;
  } catch (e) {
    data.rev--;
    saveOk = false;
  }
  return saveOk ? 'ok' : 'fail';
}

export function hasProgress(d) {
  return !!d && ((d.coins | 0) > 0 || (d.growthPoints | 0) > 0 || (d.bestTimeSec | 0) > 0 || (d.ownedCharacters || []).length > 1);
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
// 전부 지우기: 새 기록을 더 높은 rev로 써서 다른 탭도 지운 기록을 따르게 한다
export function wipe(prevRev = 0) {
  const d = defaults();
  d.rev = prevRev | 0;
  try { localStorage.removeItem(BAK); } catch (e) {}
  return d;
}
