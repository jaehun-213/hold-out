// ============================================================
// 설정값: 게임의 모든 숫자는 여기서만 바꾼다.
// (기획서 16번의 처음 값을 그대로 옮김. 숫자만 고치고 저장하면 된다.)
// ============================================================
export const VERSION = 'v9.0';
// 이 게임의 공유 링크. 카카오톡 안에서 '크롬으로 열기'를 누르면 이 주소를 기본 브라우저로 연다
export const SHARE_URL = 'https://claude.ai/artifact/3yFMAhrGpVZvLAPwqSb5Fa';
// 깃허브 Pages 게임 주소. 구글 로그인은 이 주소에서만 된다(Firebase '승인된 도메인'에 등록한 곳)
export const PLAY_URL = 'https://jaehun-213.github.io/hold-out/';
// 구글 로그인이 되는 주소(호스트). Firebase 콘솔 > Authentication > 설정 > 승인된 도메인과 같게
export const AUTH_HOSTS = ['jaehun-213.github.io', 'localhost', '127.0.0.1'];
// Firebase 웹 앱 설정(콘솔 > 프로젝트 설정 > 내 앱에서 복사). 공개돼도 되는 값. null이면 로그인 버튼이 '준비 중'
export const FIREBASE = {
  apiKey: 'AIzaSyApOf7s8YyKBibp7N-u9tDHIzISMQDeyKg',
  authDomain: 'hold-out-aee1c.firebaseapp.com',
  projectId: 'hold-out-aee1c',
  storageBucket: 'hold-out-aee1c.firebasestorage.app',
  messagingSenderId: '814959835438',
  appId: '1:814959835438:web:b24b9fa0f4a928810a62bf',
};
// 만든 사람(정보 탭). 인스타 주소는 재훈 님께 받으면 채운다
export const MAKER = { name: '@daeri.dev', instagram: 'daeri.dev' };

export const CFG = {
  // ---- 맵 (5절) ----
  map: {
    size: 40,              // 가로세로 40m
    trees: 12, rocks: 10, bushLogs: 8,   // 지나갈 수 없는 지형지물 수
    decor: 70,             // 지나갈 수 있는 풀·꽃 장식 수
    startClear: 5,         // 시작 지점 반경 5m 비움
    gap: 3,                // 지형지물끼리 최소 간격(m)
    edgeGap: 1.6,          // 울타리와 지형지물 사이 최소 간격(m)
  },

  // ---- 카메라 (5절) ----
  camera: {
    pitchDeg: 50,          // 내려다보는 각도
    fovDeg: 50,            // 세로 화각
    viewWidth: 22,         // 가로 화면에서 플레이어 주변 가로 약 22m가 보이게(세로 약 12m)
    playerScreenY: 0.55,   // 플레이어를 화면 높이 55% 지점(가운데보다 살짝 아래)에
    followLag: 0.15,       // 따라가는 지연(초)
    occludeOpacity: 0.4,   // 플레이어를 가린 나무 투명도
  },

  // ---- 조작 (6절) ----
  input: {
    stickRatio: 0.3,       // 조이스틱 지름 = 화면 높이의 30%
    stickMin: 110,         // 최소 110px
    hudExclude: 0.15,      // 위쪽 15%(HUD 줄)는 조작 영역에서 뺌
    tapTime: 0.2,          // 이 시간 이하로 톡 누르면 가까운 적에게 1회 공격
    autoAimNearest: false, // true면 조준 안 할 때 가까운 적 자동 공격(1단계 테스트 후 결정)
  },

  // ---- 플레이어 기본 능력치 (13절) ----
  player: {
    hp: 100, speed: 4, invuln: 0.5, radius: 0.4,
    pickupRange: 2,        // 구슬·코인 빨려 들어오는 거리
  },

  // ---- 캐릭터: 패시브 1개 + 스킬 1개 (작업 지시 2-2) ----
  // passive: xp(구슬 경험치), range(원거리 사거리), speed(이동속도), hp(최대 체력), abil(특수능력 효과), coin(코인) 배율
  characters: [
    { id: 'adventurer', model: 'character-male-f',   price: 0,    passive: { xp: 0.10 },   skill: 'roll' },
    { id: 'hunter', model: 'character-female-c', price: 200,  passive: { range: 0.15 }, skill: 'trap' },
    { id: 'ranger', model: 'character-soldier',  price: 500,  passive: { speed: 0.08 },       skill: 'whirl' },
    { id: 'knight',   model: 'character-knight',   price: 1000, passive: { hp: 0.20 },     skill: 'shield' },
    { id: 'mage', model: 'character-female-b', price: 2000, passive: { abil: 0.20 }, skill: 'meteor' },
    { id: 'mechanic', model: 'character-worker',   price: 3500, passive: { coin: 0.15 },          skill: 'turret' },
  ],
  // 스킬. cd = 재사용 대기(초). 피해는 플레이어 공격력 배율을 따라감
  skills: {
    roll:   {     cd: 6,  dist: 4, time: 0.25 },
    trap:   {         cd: 8,  dmg: 30, root: 2, max: 3, life: 20, radius: 0.9 },
    whirl:  { cd: 10, radius: 4, push: 3, slow: 0.5, slowTime: 1.5, dmg: 10 },
    shield: {       cd: 12, time: 3, reduce: 0.7, arc: 120 },
    meteor: {       cd: 9,  dist: 6, delay: 1, radius: 3, dmg: 80, burnTime: 3, burnDps: 8 },
    turret: {       cd: 15, life: 8, rate: 0.3, dmg: 8, range: 10, max: 1 },
  },
  skillBtn: { size: 72, centerFromRight: 140, centerFromBottom: 0.45, readyFlash: 0.3 },
  // 캐릭터 레벨 1~5: 레벨마다 스킬 재사용 -8%, 스킬 피해·지속 +12%. 5레벨은 색 변형 스킨
  charLevel: { max: 5, costs: [300, 700, 1500, 3000], cdPer: 0.08, powerPer: 0.12 },

  // ---- 무기 (8절) ----
  weapons: {
    sword:   {       type: 'melee',  price: 0,    dmg: 20, interval: 0.5,  arc: 90,  range: 2 },
    pistol:  {     type: 'ranged', price: 0,    dmg: 12, interval: 0.4,  speed: 16, maxDist: 12, spread: 0 },
    axe:     {     type: 'melee',  price: 300,  dmg: 35, interval: 0.9,  arc: 120, range: 2.5, knockback: 1 },
    mg:      {   type: 'ranged', price: 600,  dmg: 6,  interval: 0.12, speed: 18, maxDist: 10, spread: 5 },
    // 산탄총: 9 x 5발, 40도로 퍼짐. 가까이서 더 아픔(closeMul → farMul)
    shotgun: {   type: 'ranged', price: 1200, dmg: 9,  interval: 0.8,  speed: 17, maxDist: 7, spread: 40, pellets: 5, closeMul: 1.35, farMul: 0.6 },
    // 창: 앞으로 길이 3.5m, 폭 0.8m 직선 찌르기, 모두 관통
    spear:   {       type: 'melee',  price: 1500, dmg: 28, interval: 0.7,  shape: 'line', range: 3.5, width: 0.8 },
    // 화염방사기: 누르고 있는 동안 계속. 초당 40(0.2초마다 8), 4.5m 35도 부채꼴, 2초 화상(초당 5)
    flame:   { type: 'ranged', price: 2500, dmg: 8, interval: 0.2, flame: true, maxDist: 4.5, arc: 35, burnTime: 2, burnDps: 5, noAbil: ['homing', 'water'] },
    // 망치: 360도 2.2m, 맞은 적 0.5초 기절
    hammer:  {     type: 'melee',  price: 3000, dmg: 50, interval: 1.2,  arc: 360, range: 2.2, stun: 0.5 },
  },
  weaponOrder: ['sword', 'pistol', 'axe', 'mg', 'shotgun', 'spear', 'flame', 'hammer'],
  maxPellets: 20,          // 산탄총 한 번에 최대 탄 수(특수능력 포함)
  maxFlameStreams: 6,      // 화염방사기 불줄기 최대 수
  // 무기 강화 +1~+5: 단계마다 피해 +8%, +3부터 공격 간격 -5%, +5는 금빛
  weaponUp: { max: 5, costs: [200, 400, 800, 1500, 2500], dmgPer: 0.08, intervalAt: 3, intervalCut: 0.05 },
  // 장비: 0 없음, 1 나무, 2 철, 3 금 (순서대로만 살 수 있음)
  armor: {
    costs: [400, 1500, 4000], colors: [0x9a6534, 0xa3acb8, 0xffc93a],
    helmet: { vals: [10, 25, 45] },
    body:   { vals: [0.05, 0.10, 0.16] },
    boots:  { vals: [0.03, 0.06, 0.10] },
  },
  // 소모 아이템: 로비 칸 2개에 넣어 이번 판만 사용 (종류별 1개)
  items: {
    feather: { price: 600 },
    charm:   { price: 300, coin: 0.5 },
    rush:    { price: 400, startLv: 3 },
    magnet:  {   price: 200, range: 2 },
  },
  itemSlots: 2,
  swingShow: 0.15,         // 근접 휘두름 궤적 보이는 시간

  // ---- 레벨업 (9절) ----
  level: {
    need: (n) => 4 + 3 * n,  // 레벨 n → n+1 필요 구슬
    abilityEvery: 5,         // 5레벨마다 특수능력 카드
  },
  statCards: [
    { id: 'body' },
    { id: 'sharp' },
    { id: 'quick' },
    { id: 'light' },
    { id: 'aid' },
    { id: 'magnet' },
  ],

  // ---- 특수능력 (10절), 최대 3단계 ----
  abilities: {
    fire:   { for: 'both' },
    homing: { for: 'ranged' },
    twin:   { for: 'ranged' },
    back:   { for: 'ranged' },
    fan:    { for: 'ranged' },
    water:  { for: 'ranged' },
    wave:   { for: 'melee' },
    spin:   { for: 'melee' },
    vamp:   { for: 'melee' },
  },
  // 카드에 "지금 → 바뀔 값"으로 보이는 짧은 값 (l = 단계)
  abilityVal: {},       // 화면 글자라 i18n에서 채움
  abilityMax: 3,
  burn: { time: 3, dpsPerLevel: 5 },
  maxBulletsPerShot: 12,
  maxPlayerBullets: 80,
  water: { startSize: 0.3, endSize: 1.2, sizePerLevel: 0.3 },
  twinGap: 0.3,

  // ---- 적 (11절) ----
  // spdCap: 시간이 지나 빨라져도 이 속도(m/초)를 넘지 않음 (플레이어 기본 4)
  // cap: 동시에 나와 있을 수 있는 최대 수, capPerMin: 등장한 뒤 1분마다 cap 증가
  //      → 후반에 총잡이·덩치만 화면을 가득 채워 새 적이 못 나오던 문제를 막음
  enemies: {
    blade:   { model: 'character-zombie', hp: 30,  speed: 2,   spdCap: 3.8, reach: 1,   windup: 0.4, dmg: 10, cooldown: 1,   scale: 1,   coins: 1, orbs: 1, weapon: 'sword',
      lungeFrom: 210, lunge: 1.6 },            // 3분 30초부터: 앞으로 뛰어들며 베기(m)
    gunner:  { model: 'character-robot',  hp: 25,  speed: 1.8, spdCap: 3, keepMin: 6, keepMax: 9, windup: 0.5, dmg: 8, cooldown: 2.5, bulletSpeed: 7, scale: 1, coins: 1, orbs: 1, weapon: 'gun',
      cap: 6, capPerMin: 0.4, leadFrom: 300, lead: 0.5, burstFrom: 390, burst: 3, burstGap: 0.17 },   // 5분부터 갈 곳을 예측해 쏘고, 6분 30초부터 3연발
    rusher:  { model: 'character-alien',  hp: 15,  speed: 3.5, spdCap: 5.2, reach: 1,   windup: 0.3, dmg: 6,  cooldown: 1,   scale: 0.9, coins: 1, orbs: 1, weapon: 'knife' },
    brute:   { model: 'character-male-g', hp: 150, speed: 1.3, spdCap: 2.4, reach: 1.5, windup: 0.6, dmg: 25, cooldown: 1.8, scale: 1.4, coins: 5, orbs: 3, weapon: 'axe',
      cap: 3, capPerMin: 0.5, jumpFrom: 270, jumpMin: 3.5, jumpMax: 9, jumpTime: 0.95, jumpR: 2.1, jumpCd: 5 },   // 4분 30초부터 점프해 내려찍기
    // 폭탄병: 달려와 붙으면 심지에 불이 붙고 터짐. 쓰러뜨려도 터지며, 폭발은 다른 적도 다침(유인해서 한꺼번에!)
    bomber:  { model: 'character-alien', tint: 0xff8a30, gear: 'bomb', hp: 18, speed: 3.2, spdCap: 4.8, fuseAt: 1.5, windup: 0.7, dmg: 18, cooldown: 1, danger: 1.6, scale: 1, coins: 1, orbs: 1,
      blastR: 2.3, deathFuse: 0.45, foeDmg: 70, cap: 6, capPerMin: 1 },
    // 돌진병: 바닥에 붉은 길을 보여 준 뒤 일직선 돌진. 나무·바위·울타리에 박으면 기절
    charger: { model: 'character-male-g', tint: 0xf04a40, gear: 'horns', hp: 70, speed: 2.2, spdCap: 3, windup: 0.8, dmg: 18, cooldown: 2.6, danger: 1.2, scale: 1.15, coins: 2, orbs: 2,
      dashFrom: 8, dashLen: 9, dashSpeed: 13, crashStun: 1.6, crashDmgMul: 2, cap: 3, capPerMin: 0.6 },
    // 포격병: 멀리서 폭탄 3개를 지금 자리와 갈 자리에 던짐. 바닥 원 안에 서 있지 말 것
    mortar:  { model: 'character-robot', tint: 0x8a5cff, gear: 'tube', hp: 35, speed: 1.8, spdCap: 2.6, keepMin: 8, keepMax: 11, windup: 0.5, dmg: 15, cooldown: 4, scale: 1.05, coins: 2, orbs: 2,
      shells: 3, shellR: 1.5, shellDelay: 1.15, cap: 2, capPerMin: 0.5 },
    // 분열병: 쓰러지면 꼬마 3마리로 갈라짐
    splitter:{ model: 'character-zombie', tint: 0xff6ac0, hp: 55, speed: 2.1, spdCap: 3.4, reach: 1.1, windup: 0.45, dmg: 12, cooldown: 1.1, scale: 1.25, coins: 2, orbs: 1, weapon: 'sword',
      split: 3, cap: 5, capPerMin: 1 },
    mini:    { model: 'character-zombie', tint: 0xff8ad0, hp: 8, speed: 3.4, spdCap: 4.8, reach: 0.7, windup: 0.3, dmg: 5, cooldown: 1, scale: 0.62, coins: 0, orbs: 1, weapon: 'knife' },
    // 북치기: 주변 적을 빠르게 만듦. 먼저 잡으면 하트가 떨어짐
    drummer: { model: 'character-alien', tint: 0x3aa0ff, gear: 'drum', hp: 60, speed: 2, spdCap: 2.8, keepMin: 7, keepMax: 10, dmg: 0, cooldown: 1, scale: 1.05, coins: 3, orbs: 2,
      auraR: 6, auraSpeed: 1.35, heart: true, cap: 1, capPerMin: 0.3 },
  },
  enemyRadius: 0.4,         // 크기 1배일 때 충돌 반지름
  hpBarShow: 2,             // 맞았을 때 체력 막대 보이는 시간
  // 등장 시각(초)과 비율
  spawnTable: [
    { t: 0,   w: { blade: 1 } },
    { t: 45,  w: { blade: 70, gunner: 30 } },
    { t: 90,  w: { blade: 50, gunner: 25, rusher: 25 } },
    { t: 150, w: { blade: 40, gunner: 25, rusher: 25, brute: 10 } },
    { t: 180, w: { blade: 36, gunner: 20, rusher: 22, brute: 8, bomber: 14 } },
    { t: 240, w: { blade: 30, gunner: 16, rusher: 20, brute: 8, bomber: 14, charger: 12 } },
    { t: 300, w: { blade: 26, gunner: 14, rusher: 18, brute: 7, bomber: 13, charger: 11, mortar: 11 } },
    { t: 345, w: { blade: 20, gunner: 12, rusher: 16, brute: 7, bomber: 13, charger: 11, mortar: 9, splitter: 12 } },
    { t: 390, w: { blade: 18, gunner: 12, rusher: 16, brute: 7, bomber: 13, charger: 11, mortar: 8, splitter: 11, drummer: 4 } },
  ],
  // 30초마다 오는 무리. from: 이 시각(초)부터 나올 수 있음, w: 섞이는 적, n: 마릿수 배율, around: 사방에서 포위
  hordes: [
    { id: 'horde',  from: 0,   n: 1 },                                   // 그때 나오는 적 그대로
    { id: 'hBomb',  from: 210, n: 0.7, w: { bomber: 1 } },
    { id: 'hRing',  from: 240, n: 1.3, w: { blade: 1, rusher: 1 }, around: true },
    { id: 'hCharge',from: 300, n: 0.5, w: { charger: 1 } },
    { id: 'hMini',  from: 330, n: 1.8, w: { mini: 1 } },
  ],
  heart: { heal: 0.15 },     // 하트: 최대 체력의 15% 회복

  // ---- 난이도 (12절) ----
  diff: {
    // v9.0: 후반에 체력·공격력만 불어나 지루하던 것을 바꿈.
    //   4분까지는 예전과 같고, 그 뒤 체력·피해는 천천히 늘고 대신 속도·공격 시전·새 적으로 어려워짐
    startInterval: 1.5, step: 30, intervalMul: 0.9,
    hpMul: 1.16, dmgMul: 1.08, mulUntil: 8,   // 30초 단계가 8번(4분)까지만 곱하기로 늘어남
    hpLate: 1.08, dmgLate: 1.04,              // 그 뒤 30초마다 체력 x1.08, 피해 x1.04 (예전엔 5분부터 x1.56, x1.26)
    rageFrom: 420, rageHp: 1.18, rageDmg: 1.08,   // 7분부터는 30초마다 추가로 곱해짐(끝없이 버티지는 못하게)
    packFrom: 540, packEvery: 120, packMax: 3,    // 9분부터 한 번에 2마리씩, 11분부터 3마리
    lateFrom: 360, lateExtra: 1,              // 6분부터 적이 나오는 간격이 더 빨리 줄어듦
    speedPer: 0.03, speedLate: 0.05, speedMax: 2,   // 이동속도: 단계마다 +3%, 4분 뒤 +5% (적마다 spdCap까지)
    tempoFrom: 210, tempoTo: 510, tempoMin: 0.6, windupMin: 0.26,   // 3분 30초→8분 30초에 공격 예고·쉬는 시간이 60%까지 짧아짐(예고는 최소 0.26초)
    bulletFast: 1.5,                          // 같은 동안 적 탄 속도는 1.5배까지
    minInterval: 0.25, maxEnemies: 40, maxEnemyBullets: 60,
    spawnMin: 16, spawnMax: 20,   // 가로 화면 지시서: 화면 밖에서 나타나게 16~20m
    hordeFrom: 180, hordeEvery: 30, hordeMin: 5, hordeMax: 8,
    hordeGrowPerMin: 1, hordeCap: 14,   // 3분 뒤 1분마다 무리 +1마리(최대 14)
  },

  // ---- 영구 강화 (13절) ----
  upgrades: {
    hp:    {     per: 10,   max: 20, cost: (n) => 50 * n, unit: '' },
    atk:   {   per: 0.05, max: 20, cost: (n) => 50 * n, unit: '%' },
    speed: { per: 0.03, max: 10, cost: (n) => 80 * n, unit: '%' },
  },

  // ---- 보상 (14절) ----
  reward: {
    coinPerSec: 1 / 10,     // 버틴 초 / 10
    coinDoubleAfter: 180,   // 3분 뒤 처치 코인 2배
    growthPerSec: 1, growthPerKill: 2, growthPerLevel: 10,
  },

  // ---- 설정 화면 (작업 지시: 설정 화면) ----
  settings: {
    particles: { few: 120, normal: 200, many: 300 },   // 효과(파티클) 양 → 동시에 보이는 최대 수
    autoLow: 40, autoMid: 52,      // 자동 품질: 첫 판 5초 평균 fps가 40 미만 낮음, 52 미만 중간, 아니면 높음
    autoTime: 5,
    aimAssistDeg: 15, aimAssistRange: 14,   // 조준 보조: 민 방향 15도 안, 14m 안의 적
    aimDeadExtra: 0.05,            // 조준 조이스틱 데드존 = 설정값 + 0.05
    buyConfirmAt: 600,             // 이 코인 이상 쓸 때 "정말 살까요?"
    vibHit: 40, vibLevel: [30, 40, 30],    // 진동 길이(ms)
    pauseBtn: 44,                  // 정지 버튼 크기(px)
    layoutMin: 70, layoutMax: 150, // 버튼 크기 범위(%)
    zoneTopMin: 0.15, zoneTopMax: 0.6, zoneSplitMin: 0.25, zoneSplitMax: 0.75,
    uiScale: [80, 130], edgePad: [0, 40], stickSize: [70, 150], stickOpacity: [20, 100], deadzone: [0, 30],
  },

  // ---- 연출 (18절) ----
  fx: {
    hitFlash: 0.1, dmgNumTime: 0.6, deathTime: 0.3, debris: 6,
    shakeTime: 0.15, shakeAmount: 0.25, vignetteTime: 0.2, ringTime: 0.5,
    deathToResult: 1,
    maxParticles: 300,       // 파티클 최대(낮음 그래픽·느릴 때 절반)
    squash: 0.08, squashTime: 0.12,     // 움직이기 시작·멈출 때 찌그러짐
    dustEvery: 0.3,          // 걸을 때 먼지 간격(초)
    lunge: 0.05,             // 공격할 때 앞으로 쏠림(m)
    playerFlash: 0.08, playerKnock: 0.2, // 맞았을 때 흰 깜빡임, 밀려남(m)
    muzzle: 0.05,            // 총구 불꽃(초)
    sparks: [4, 6],          // 맞을 때 불꽃 수
    pillar: 0.5,             // 레벨업 빛 기둥(초)
    hitstop: 0.04,           // 덩치 처치·스킬 적중 시 멈칫(초)
    shakeBig: 0.2,           // 큰 폭발 흔들림(초)
    critChance: 0.1, critMul: 1.5,
    slowFps: 40,             // 이보다 느리면 파티클 절반
  },
  sound: { maxSame: 8 },
  tutorialTime: 3,
  cardGrace: 0.5,         // 카드를 고르고 게임이 다시 움직인 뒤 무적 시간(초)
  cardLock: 0.4,          // 레벨업 카드가 뜬 직후 눌러도 반응하지 않는 시간(초)
};
