// 시작, 화면 전환, 화면(UI) 그리기
import { CFG, SHARE_URL, PLAY_URL } from './config.js';
import * as Cloud from './cloud.js';
import * as Save from './save.js';
import * as Settings from './settings.js';
import { unlockAudio, setSound, setVolumes, setBackground, sfx } from './audio.js';
import { loadAll } from './assets.js';
import { CARD_ICONS, SKILL_ICONS, ITEM_ICONS } from './cardIcons.js';
import { G, Q, applyGraphics, applyOptions, initGame, resize, startRun, stepGame, renderGame, renderLobby, setLobbyCharacter, makeCards, applyCard, screenToAim, stressFill, aliveEnemies, spawnNear } from './game.js';
import { input, initInput, pollInput, releaseAll, setRotated, adoptPointers, setInputOptions, relayout, layoutNow } from './input.js';
import { t, setLang, detectLang, applyDom, localizeConfig, survived, num } from './i18n.js';
import { initSettingsUI, openSettings, closeSettings, settingsOpen, confirmDlg, dragScroll, refreshSettings } from './settingsUI.js';

const $ = (id) => document.getElementById(id);
let save = Save.load();
let st = Settings.load(save);     // 설정(survive_settings)
let mode = 'loading';          // loading | lobby | play | levelup | pause | dead | result | upgrade | shop
let tutT = 0;
if (!st.lang) { st.lang = detectLang(); Settings.save(st); }
setLang(st.lang);
localizeConfig(CFG);
function applyTexts() {
  applyDom();
  document.title = t('title');
  document.querySelectorAll('.title').forEach(el => el.textContent = t('title'));
}
applyTexts();
$('loadmsg').textContent = t('loading', { p: 0 });

// ---------------- 설정 적용(바뀌는 즉시) ----------------
const canVibrate = typeof navigator.vibrate === 'function';
function vib(p) { if (st.vibrate && canVibrate) try { navigator.vibrate(p); } catch (_) {} }
function graphicsLevel() { return st.quality === 'auto' ? (st.autoLevel || 'high') : st.quality; }
function applySettings() {
  const app = $('app');
  // 소리
  setSound(st.sound); setVolumes(st.vol, st.sfxVol, st.uiVol);
  // 그래픽
  if (G.renderer) applyGraphics({ level: graphicsLevel(), outline: st.outline, particles: st.particles, shadows: st.shadows, pxBase: st.pxBase, resolution: st.resolution });
  showFps = st.showFps || location.hash === '#fps' || location.hash === '#stress';
  $('fps').style.display = showFps ? 'block' : 'none';
  // 화면·조작
  applyOptions({ shake: st.shake / 100, dmgNums: st.dmgNums, hpBars: st.hpBars, colorblind: st.colorblind, reduceFlash: st.reduceFlash, aimAssist: st.aimAssist, skillAlert: st.skillAlert });
  app.style.setProperty('--ui', st.uiScale / 100);
  app.style.setProperty('--ep', st.edgePad + 'px');
  app.style.setProperty('--lock', st.cardLock + 's');
  setInputOptions({ moveMode: st.moveMode, aimMode: st.aimMode, stickSize: st.stickSize, stickOpacity: st.stickOpacity, deadzone: st.deadzone, leftHanded: st.leftHanded, layout: st.layout, pcMove: st.pcMove, pcSkill: st.pcSkill });
  placeHudButtons();
}
function saveSettings() { Settings.save(st); applySettings(); }
// 스킬·정지 버튼과 첫 판 안내를 배치대로 놓기(HUD는 UI 크기만큼 커져 있어서 나눠 준다)
function placeHudButtons() {
  const L = layoutNow(); if (!L) return;
  const k = st.uiScale / 100, sb = $('skillBtn'), pb = $('pauseBtn');
  Object.assign(sb.style, { left: L.skill.x / k + 'px', top: L.skill.y / k + 'px' }); sb.style.setProperty('--s', L.skill.s);
  Object.assign(pb.style, { left: L.pause.x / k + 'px', top: L.pause.y / k + 'px' }); pb.style.setProperty('--s', L.pause.s);
  const D = parseFloat(document.querySelector('.ghost')?.style.height) || 120;
  const tl = st.leftHanded ? L.aim : L.move, tr = st.leftHanded ? L.move : L.aim;
  Object.assign($('tutL').style, { left: tl.x / k + 'px', top: (tl.y - D * 0.6) / k + 'px' });
  Object.assign($('tutR').style, { left: tr.x / k + 'px', top: (tr.y - D * 0.6) / k + 'px' });
  $('tutL').textContent = t(st.leftHanded ? 'tutLh' : 'tutL');
  $('tutR').textContent = t(st.leftHanded ? 'tutRh' : 'tutR');
}

function show(id) {
  const withHud = id === 'levelup' || id === 'pause';
  // 'closing'(카드 선택 연출 중)인 화면은 끄지 않는다: 껐다 켜면 카드 등장 움직임이 처음부터 다시 재생돼서
  // "같은 카드가 한 번 더 뜨는" 것처럼 보였다
  for (const el of document.querySelectorAll('.scr')) el.classList.toggle('on', el.id === id || (withHud && el.id === 'hud') || el.classList.contains('closing'));
}
function setMode(m) {
  mode = m;
  const map = { lobby: 'lobby', play: 'hud', levelup: 'levelup', pause: 'pause', dead: 'hud', result: 'result', upgrade: 'upgrade', shop: 'shop' };
  show(map[m]);
  $('touch').style.display = m === 'play' ? 'block' : 'none';
  input.enabled = m === 'play';
  if (m !== 'play') releaseAll();
  else adoptPointers();   // 화면에 대고 있던 손가락은 바로 조이스틱으로
}
function note(msg, ms = 1800) {
  const n = $('note'); n.textContent = msg; n.style.display = 'block';
  clearTimeout(note.t); note.t = setTimeout(() => n.style.display = 'none', ms);
}
function persist() {
  const r = Save.save(save);
  if (r === 'conflict') adoptStored(Save.conflictData);
  else if (r === 'fail') note(t('saveFail'));
  else if (r === 'ok') cloudDirty();
}
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------------- 숫자 굴리기(0.4초) ----------------
function rollNum(el, to) {
  const from = +(el.dataset.v ?? to);
  el.dataset.v = to;
  if (from === to) { el.textContent = to; return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / 400), e = 1 - (1 - k) ** 3;
    el.textContent = Math.round(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------------- 로비 ----------------
let chosenItems = [];   // 이번 판에 쓸 소모 아이템(저장 안 함)
const itemCost = () => chosenItems.reduce((a, k) => a + CFG.items[k].price, 0);
function renderLobbyUI() {
  rollNum($('lCoins'), save.coins);
  rollNum($('lGp'), save.growthPoints);
  $('lBest').textContent = save.bestTimeSec > 0 ? t('bestRec', { t: fmt(save.bestTimeSec), k: num(save.bestKills) }) : t('noRec');
  const ch = CFG.characters.find(c => c.id === save.equippedCharacter);
  const wl = save.weaponLevels[save.equippedWeapon] || 0;
  $('wpnBtn').textContent = t('lobbyChar', { c: ch.name, l: save.characterLevels[ch.id] || 1, w: CFG.weapons[save.equippedWeapon].name + (wl ? ' +' + wl : '') });
  // 아이템 칸 2개
  for (let i = 0; i < CFG.itemSlots; i++) {
    const k = chosenItems[i], el = $('slot' + i);
    el.innerHTML = k ? `<span class="sic">${ITEM_ICONS[k]}</span><span>${CFG.items[k].name}</span><span class="coin pr">${CFG.items[k].price}</span>` : `<span class="plus">+</span><span>${t('item')}</span>`;
    el.classList.toggle('full', !!k);
    el.setAttribute('aria-label', t('slot', { n: i + 1 }));
  }
  const cost = itemCost();
  $('startBtn').innerHTML = cost ? `${t('start')} <small class="coin">-${cost}</small>` : t('start');
  $('shopBtn').classList.toggle('dot', anythingAffordable());
  $('upBtn').classList.toggle('dot', Object.entries(CFG.upgrades).some(([k, u]) => save.upgrades[k] < u.max && save.growthPoints >= u.cost(save.upgrades[k] + 1)));
  setLobbyCharacter(save);
}
$('setBtn').onclick = () => { sfx('click'); openSettings(false); };

// ---------------- 다른 탭과 기록 맞추기 ----------------
// 같은 링크를 여러 탭(카톡에서 링크를 누를 때마다 새 탭)에서 열면, 예전 탭이 메모리에 든 옛 기록으로
// 저장해 새 기록을 덮어써 "초기화"처럼 보였다. 저장마다 rev를 올리고, 더 새 기록이 있으면 그것을 따른다.
function adoptStored(s) {
  if (!s) return;
  save = s;
  if (mode !== 'loading') { rerender(); setLobbyCharacter(save); }
  note(t('saveSynced'));
}
function syncFromStorage() {
  const raw = Save.peek();
  if (raw && (raw.rev | 0) > (save.rev | 0)) adoptStored(Save.migrate(raw));
}
window.addEventListener('storage', (e) => { if (e.key === Save.KEY || e.key === null) syncFromStorage(); });
window.addEventListener('focus', syncFromStorage);
window.addEventListener('pageshow', syncFromStorage);   // 뒤로 가기 캐시에서 되살아난 페이지
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncFromStorage(); });

// ---------------- 카카오톡 안에서 열었을 때 ----------------
// 카카오톡 인앱 브라우저는 크롬과 저장 공간(localStorage)이 따로라서 기록이 서로 안 보인다.
// 로비에 안내를 띄우고, 누르면 기록 코드를 복사한 뒤 기본 브라우저(크롬)로 연다.
const IN_KAKAO = /KAKAOTALK/i.test(navigator.userAgent);
function hasProgress() {
  return save.coins > 0 || save.growthPoints > 0 || save.bestTimeSec > 0 || save.ownedCharacters.length > 1;
}
function copyText(text) {
  let ok = false;
  try { const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); ta.focus(); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (_) {}
  if (!ok && navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
  return ok;
}
function openInBrowser(target = Cloud.hostOk() ? location.href.split('#')[0] : SHARE_URL) {
  const url = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(target);
  // 게임은 아티팩트 페이지 안 틀(iframe)에서 돌아서, 바깥 페이지 이동이 막힐 수 있다 → 여러 방법을 차례로 시도
  try { window.top.location.href = url; } catch (_) {
    try { const a = document.createElement('a'); a.href = url; a.target = '_top'; document.body.appendChild(a); a.click(); a.remove(); } catch (_) {}
  }
  setTimeout(() => { try { window.location.href = url; } catch (_) {} }, 300);
  // 1.5초 뒤에도 그대로면 직접 여는 방법을 알려 준다
  setTimeout(() => { if (!document.hidden) note(t('kakaoManual'), 6000); }, 1500);
}
$('kakaoTip').onclick = async () => {
  sfx('click');
  const prog = hasProgress();
  if (!(await confirmDlg(t(prog ? 'kakaoAskSave' : 'kakaoAsk'), { okText: t('kakaoOpen') }))) return;
  if (prog) {
    const ok = copyText(Save.exportCode(save));
    note(t(ok ? 'kakaoCopied' : 'kakaoCopyFail'), 3000);
    setTimeout(openInBrowser, 900);
  } else openInBrowser();
};

// ---------------- 구글 로그인 + 서버 기록 ----------------
// 로그인은 선택. 로그인하면 저장할 때마다(1.5초 모아서) 서버에도 올린다. 다른 기기가 먼저 올렸으면 맞춘다.
const inRun = () => ['play', 'levelup', 'pause', 'dead'].includes(mode);
const summary = (d) => t('cloudSum', { c: num(d.coins | 0), t: fmt(d.bestTimeSec | 0), n: (d.ownedCharacters || []).length });
let pushTimer = 0, pushing = false, syncing = false, cloudBusy = null;
function cloudDirty() {
  const u = Cloud.currentUser(); if (!u) return;
  const m = Cloud.getMeta(); if (m.uid !== u.uid) return;   // 아직 이 계정과 맞추기 전
  if (!m.dirty) { m.dirty = true; Cloud.setMeta(m); }
  schedulePush();
}
function schedulePush(ms = 1500) { clearTimeout(pushTimer); pushTimer = setTimeout(doPush, ms); }
// 서버 기록을 이 기기 기록으로 받아들인다(rev는 이 기기 것을 이어서)
function adoptRemote(remote, uid) {
  const s = Save.migrate(remote.data);
  s.rev = save.rev | 0;
  let r = Save.save(s);
  if (r === 'conflict') { s.rev = Save.conflictData.rev | 0; r = Save.save(s); }
  save = s;
  Cloud.setMeta({ uid, ver: remote.ver, dirty: false });
  if (mode !== 'loading') { rerender(); setLobbyCharacter(save); }
  note(t('cloudLoaded'));
}
async function doPush() {
  const u = Cloud.currentUser();
  if (!u || pushing || syncing) return;
  const m = Cloud.getMeta();
  if (m.uid !== u.uid || !m.dirty) return;
  pushing = true;
  const rev = save.rev;
  try {
    const ver = await Cloud.push(save, m.ver);
    Cloud.setMeta({ uid: u.uid, ver, dirty: save.rev !== rev });
    if (save.rev !== rev) schedulePush();
  } catch (e) {
    pushing = false;
    if (e.code === 'conflict') { if (!inRun()) cloudSync(); return; }
    console.warn('push', e);   // 인터넷이 끊겼으면 dirty로 남겨 두고 나중에 다시
  }
  pushing = false;
}
// 로그인 직후·시작할 때: 서버 기록과 이 기기 기록을 맞춘다
async function cloudSync() {
  const u = Cloud.currentUser();
  if (!u || syncing) return;
  syncing = true;
  let needPush = false;
  try {
    const remote = await Cloud.pull();
    const m = Cloud.getMeta();
    const same = m.uid === u.uid;
    const has = !!(remote && remote.data && typeof remote.data === 'object');
    let useRemote;
    if (!has) useRemote = false;                                  // 서버가 비었으면 이 기기 기록을 올린다
    else if (same && remote.ver === m.ver) useRemote = false;     // 서버는 그대로 → 바뀐 게 있으면 올림
    else if (same && !m.dirty) useRemote = true;                  // 다른 기기가 올렸고 여기는 그대로 → 받기
    else if (!Save.hasProgress(save)) useRemote = true;           // 이 기기에 기록이 없음 → 받기
    else if (!Save.hasProgress(remote.data)) useRemote = false;
    else useRemote = await confirmDlg(t('cloudPick', { a: summary(remote.data), b: summary(save) }),
      { okText: t('cloudUseServer'), cancelText: t('cloudUseLocal') });   // 둘 다 바뀜 → 물어본다
    if (useRemote) adoptRemote(remote, u.uid);
    else {
      needPush = !(same && has && remote.ver === m.ver && !m.dirty);
      Cloud.setMeta({ uid: u.uid, ver: remote ? remote.ver : 0, dirty: needPush });
    }
  } catch (e) {
    console.warn('sync', e);
  }
  syncing = false;
  if (needPush) await doPush();
}
// 카톡·인스타 같은 앱 안 브라우저(구글이 로그인을 막는 곳)
const IN_APP = IN_KAKAO || /; wv\)|FBAN|FBAV|Instagram|Line\//i.test(navigator.userAgent);
// 구글 로그인 버튼. 성공하면 true
async function googleLogin() {
  if (!Cloud.configured()) { note(t('loginSoon'), 3500); return false; }
  if (!Cloud.hostOk()) {
    if (!(await confirmDlg(t('loginHere'), { okText: t('loginOpen') }))) return false;
    if (IN_KAKAO) openInBrowser(PLAY_URL); else window.open(PLAY_URL, '_blank', 'noopener');
    return false;
  }
  note(t('loginWait'), 2500);
  try {
    const u = await Cloud.signIn();
    note(t('loginOk', { n: u.name }), 2500);
    await cloudSync();
    refreshSettings();
    $('kakaoTip').style.display = 'none';
    return true;
  } catch (e) {
    const c = e.code || '';
    console.warn('login', c, e);
    $('note').style.display = 'none';
    if (c === 'auth/network-request-failed' || !navigator.onLine) note(t('loginNet'), 3500);
    else if (IN_KAKAO) { if (await confirmDlg(t('loginKakao'), { okText: t('kakaoOpen') })) openInBrowser(); }
    else if (IN_APP) note(t('kakaoManual'), 6000);
    else if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request' || c === 'auth/user-cancelled') {}
    else if (c === 'auth/popup-blocked') note(t('loginPopup'), 3500);
    else note(t('loginFail'), 3500);
    return false;
  }
}
async function googleLogout() {
  if (!(await confirmDlg(t('logoutAsk'), { okText: t('s.logoutBtn') }))) return;
  clearTimeout(pushTimer);
  if (Cloud.getMeta().dirty) { try { await doPush(); } catch (_) {} }
  try { await Cloud.signOutNow(); } catch (_) {}
  Cloud.setMeta({ uid: null, ver: 0, dirty: false });
  if (IN_KAKAO) $('kakaoTip').style.display = 'block';
  refreshSettings();
  note(t('logoutDone'));
}
// 앱을 내리거나 탭을 바꾸면 기다리지 않고 바로 올린다. 인터넷이 돌아와도
document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(pushTimer); doPush(); } });
window.addEventListener('online', () => schedulePush(500));

// 첫 화면: 구글로 로그인 / 게스트로 플레이 (로그인돼 있으면 "OO 님으로 계속")
function showTitle() {
  const u = Cloud.currentUser();
  $('loadbar').parentElement.style.display = 'none';
  $('loadmsg').style.display = 'none';
  $('titleBtns').style.display = 'flex';
  $('contBtn').style.display = u ? 'block' : 'none';
  $('gBtn').style.display = u ? 'none' : 'flex';
  if (u) $('contBtn').textContent = t('contAs', { n: u.name });
  $('titleNote').textContent = t(u ? 'titleUserNote' : 'titleGuestNote');
}
function waitTitle() {
  return new Promise(res => {
    const go = (fn) => async () => {
      if (cloudBusy) return;
      sfx('click');
      cloudBusy = fn();
      const done = await cloudBusy;
      cloudBusy = null;
      if (done) res();
    };
    $('guestBtn').onclick = go(async () => { tryLandscape(); return true; });
    $('contBtn').onclick = go(async () => { tryLandscape(); cloudSync(); return true; });
    // 로그인 창을 띄우는 동안에는 전체 화면을 켜지 않는다(팝업과 부딪힘). 로그인 뒤 "계속" 버튼을 누를 때 켜진다
    $('gBtn').onclick = go(async () => { if (await googleLogin()) showTitle(); return false; });
  });
}

$('wpnBtn').onclick = () => { sfx('click'); shopTab = 'char'; renderShop(); setMode('shop'); };
// 아이템 칸 → 고르기 창
function openItemPick() {
  sfx('click');
  $('itemList').innerHTML = Object.entries(CFG.items).map(([k, it]) => {
    const on = chosenItems.includes(k);
    const full = !on && chosenItems.length >= CFG.itemSlots;
    const lack = !on && save.coins < itemCost() + it.price;
    return `<div class="irow ${on ? 'on' : ''}"><span class="sic">${ITEM_ICONS[k]}</span><div class="grow"><div class="nm">${it.name} <span class="coin pr">${it.price}</span></div><div class="ds">${it.desc}</div></div>
      <button data-k="${k}" class="${on ? 'sec' : full || lack ? 'off' : 'acc'}">${on ? t('itemOut') : full ? t('itemFull') : lack ? t('lack', { n: itemCost() + it.price - save.coins }) : t('itemIn')}</button></div>`;
  }).join('');
  $('itemList').querySelectorAll('button').forEach(b => b.onclick = () => {
    const k = b.dataset.k;
    if (chosenItems.includes(k)) chosenItems = chosenItems.filter(x => x !== k);
    else if (chosenItems.length < CFG.itemSlots && save.coins >= itemCost() + CFG.items[k].price) chosenItems.push(k);
    else { sfx('deny'); return; }
    sfx('click'); openItemPick(); renderLobbyUI();
  });
  $('itemPick').classList.add('on');
}
$('slot0').onclick = $('slot1').onclick = openItemPick;
$('itemClose').onclick = () => { sfx('click'); $('itemPick').classList.remove('on'); };
// 휴대폰(손가락 화면)이고 전체 화면이 허락된 곳인지. 아티팩트 안(iframe)처럼 막힌 곳이면 false
function canFullscreen() {
  return matchMedia('(pointer: coarse)').matches && !!document.fullscreenEnabled && !!document.documentElement.requestFullscreen;
}
function tryLandscape() {
  try {
    if (!canFullscreen() || document.fullscreenElement) return;
    const el = document.documentElement;
    const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : null;
    if (p && p.then) p.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
  } catch (_) {}
}
$('startBtn').onclick = async () => {
  const cost = itemCost();
  if (st.buyConfirm && cost >= CFG.settings.buyConfirmAt) {
    const ok = await confirmDlg(t('buyAsk') + '\n' + t('buyAskD', { n: num(cost), what: chosenItems.map(k => CFG.items[k].name).join(', ') }));
    if (!ok) return;
  }
  sfx('start'); tryLandscape(); beginRun();
};
$('upBtn').onclick = () => { sfx('click'); renderUpgrades(); setMode('upgrade'); };
$('shopBtn').onclick = () => { sfx('click'); renderShop(); setMode('shop'); };
document.querySelectorAll('.back').forEach(b => b.onclick = () => { sfx('click'); $('charDetail').classList.remove('on'); renderLobbyUI(); setMode('lobby'); });

// ---------------- 판 ----------------
let runItems = [];
function beginRun() {
  // 소모 아이템은 시작할 때 코인을 내고 이번 판에만 씀
  const cost = itemCost();
  if (cost > save.coins) { chosenItems = []; note(t('itemsDropped')); renderLobbyUI(); }
  runItems = chosenItems.slice();
  if (runItems.length) { save.coins -= itemCost(); persist(); }
  chosenItems = [];
  startRun(save, runItems);
  setMode('play');
  tutT = save.tutorialDone ? 0 : CFG.tutorialTime;
  placeHudButtons();
  $('tutL').style.display = $('tutR').style.display = tutT > 0 ? 'block' : 'none';
  if (!save.tutorialDone) { save.tutorialDone = true; persist(); }
  if (location.hash === '#stress') stressFill();
  const r = G.run;
  $('skillBtn').querySelector('.ic').innerHTML = SKILL_ICONS[r.skill];
  $('skillBtn').setAttribute('aria-label', t('skillAria', { s: r.S.name }));
  $('itemIcons').innerHTML = runItems.map(k => `<b title="${CFG.items[k].name}" data-k="${k}">${ITEM_ICONS[k]}</b>`).join('');
  lastSkillKey = '';
  hud();
}
let lastHudKey = '', lastSkillKey = '';
function hud() {
  const r = G.run; if (!r) return;
  $('hpFill').style.width = (r.hp / r.maxHp * 100) + '%';
  $('hpTxt').textContent = `${Math.ceil(r.hp)} / ${r.maxHp}`;
  $('kills').textContent = t('kills', { n: r.kills });
  // 레벨업 카드를 고르는 동안에도 '레벨 N!'과 같은 숫자를 보여 준다
  $('lvl').textContent = t('lv', { n: r.level + (r.pendingLv > 0 ? 1 : 0) });
  const need = CFG.level.need(r.level + r.pendingLv);
  $('xpFill').style.width = (r.pendingLv ? 100 : Math.min(1, r.xp / need) * 100) + '%';
  const key = JSON.stringify(r.abil);
  if (key !== lastHudKey) { lastHudKey = key; $('abilIcons').innerHTML = abilIcons(r.abil); }
  const fe = $('itemIcons').querySelector('[data-k="feather"]'); if (fe) fe.classList.toggle('used', r.featherUsed);
}
// 스킬 버튼: 재사용 대기 중엔 회색 + 시계 방향으로 채워짐 + 남은 초
function skillHud() {
  const r = G.run, b = $('skillBtn');
  const p = r.skillCd > 0 ? 1 - r.skillCd / r.skillMax : 1;
  const k = (r.skillCd > 0 ? Math.ceil(r.skillCd) : 0) + '|' + Math.round(p * 60) + '|' + (r.skillReady > 0);
  if (k === lastSkillKey) return;
  lastSkillKey = k;
  b.style.setProperty('--p', p);
  b.classList.toggle('cool', r.skillCd > 0);
  b.classList.toggle('ready', r.skillReady > 0);
  $('skillSec').textContent = r.skillCd > 0 ? Math.ceil(r.skillCd) : '';
}
$('skillBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (mode === 'play') input.skill = true; });
function abilIcons(abil) {
  return Object.entries(abil).filter(([, l]) => l > 0).map(([k, l]) => `<b title="${CFG.abilities[k].name}">${CFG.abilities[k].icon}<sub>${l}</sub></b>`).join('');
}
let toastT = 0;
function toast(msg) { $('toast').textContent = msg; $('toast').style.display = 'block'; toastT = 1.6; }

function cardSize() {
  // 카드 너비 = 화면 너비의 22%(150~220px), 높이 = 너비 x 1.35, 높이는 화면의 55% 이하
  const app = $('app'), W = app.clientWidth, H = app.clientHeight;
  let w = Math.min(220, Math.max(150, W * 0.22)), h = w * 1.35;
  if (h > H * 0.55) { h = H * 0.55; w = h / 1.35; }
  app.style.setProperty('--cw', w + 'px'); app.style.setProperty('--ch', h + 'px'); app.style.setProperty('--cg', W * 0.03 + 'px');
}
function cardHtml(c, i) {
  const ab = c.kind === 'ability';
  let foot = '';
  if (ab) foot = '<span class="dots">' + [1, 2, 3].map(n => `<i class="${n < c.level ? 'on' : n === c.level ? 'now' : ''}"></i>`).join('') + '</span>';
  const tag = ab ? (c.isNew ? '<span class="tag new">NEW</span>' : '') : (c.count ? `<span class="tag cnt">x${c.count}</span>` : '');
  return `<button class="card ${ab ? 'gold' : 'stat'}" data-i="${i}" style="--d:${i * 0.08}s">
      ${ab ? `<span class="band">${t('abilBand')}</span>` : ''}${tag}
      <span class="ic">${CARD_ICONS[c.id] || ''}</span>
      <span class="nm">${c.name}</span><span class="ds">${c.desc}</span>${foot}
    </button>`;
}
function openLevelUp() {
  const cards = makeCards();
  clearTimeout(openLevelUp.closeT); $('levelup').classList.remove('closing');
  const isAbility = cards.some(c => c.kind === 'ability');
  cardSize();
  $('levelup').classList.toggle('goldlv', isAbility);
  $('luTitle').textContent = t(isAbility ? 'lvUpAbil' : 'lvUp', { n: G.run.level + 1 });
  vib(CFG.settings.vibLevel);
  $('cards').innerHTML = cards.map(cardHtml).join('');
  // 싸우던 손가락이 실수로 고르지 않게 0.4초 동안은 눌러도 반응 없음 (테두리가 채워지며 표시)
  const openedAt = performance.now();
  let picked = false;
  const lockMs = st.cardLock * 1000;
  $('cards').classList.toggle('lock', lockMs > 0);
  setTimeout(() => $('cards').classList.remove('lock'), lockMs);
  // 누르는 순간 고른다 → 게임 즉시 재개. 누른 손가락을 그대로 끌면 조이스틱이 된다
  [...$('cards').children].forEach(b => b.onpointerdown = (e) => {
    if (picked || performance.now() - openedAt < lockMs) return;
    picked = true;
    applyCard(cards[+b.dataset.i]);
    hud();
    if (G.run.pendingLv > 0) { openLevelUp(); return; }
    // 고른 카드는 커지며 빛나고 나머지는 흐려지며 사라짐(0.3초). 재개된 게임 위에서 재생, 터치는 통과
    const lu = $('levelup');
    for (const o of $('cards').children) o.classList.add(o === b ? 'pick' : 'fade');
    lu.classList.add('closing');   // setMode 전에 붙여서 화면이 꺼졌다 켜지지 않게
    setMode('play');
    openLevelUp.closeT = setTimeout(() => lu.classList.remove('on', 'closing'), 300);
  });
  setMode('levelup');
  hud();
  // 카드마다 "슉"
  for (let i = 0; i < 3; i++) setTimeout(() => sfx('whoosh'), i * 80);
}

function pauseGame() {
  if (mode === 'play') { setMode('pause'); }
  else if (mode === 'pause') { setMode('play'); }
}
$('pauseBtn').onclick = () => { sfx('click'); pauseGame(); };
$('resumeBtn').onclick = () => { sfx('click'); setMode('play'); };
$('quitBtn').onclick = () => { sfx('click'); finishRun(); };
$('pSetBtn').onclick = () => { sfx('click'); openSettings(true); };
// 다른 앱으로 나가면: 자동 일시정지, 소리 끄기(설정)
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'play' && st.autoPause) setMode('pause');
  setBackground(document.hidden && st.muteBg);
});
window.addEventListener('blur', () => { if (mode === 'play' && st.autoPause) setMode('pause'); });

// ---------------- 결과 ----------------
function finishRun() {
  const r = G.run;
  const sec = Math.floor(r.t);
  const base = r.coins + Math.floor(sec * CFG.reward.coinPerSec);   // 한 판 상한 없음(12-10 재훈 님 결정)
  const coins = Math.round(base * r.coinMul);
  const gp = sec * CFG.reward.growthPerSec + r.kills * CFG.reward.growthPerKill + r.level * CFG.reward.growthPerLevel;
  syncFromStorage();   // 그사이 다른 탭이 저장했으면 그 기록 위에 보상을 더한다
  const isNew = sec > save.bestTimeSec;
  save.coins += coins; save.growthPoints += gp;
  if (isNew) save.bestTimeSec = sec;
  save.bestKills = Math.max(save.bestKills, r.kills);
  save.bestLevel = Math.max(save.bestLevel, r.level);
  persist();   // 바로 저장
  $('rTime').textContent = survived(sec);
  $('rLv').textContent = t('level', { n: r.level });
  $('rKills').textContent = t('kills', { n: r.kills });
  $('rCoins').innerHTML = `${t('plusCoins')} <span id="rCoinN">0</span>` + (r.coinMul > 1.001 ? ` <small>(+${Math.round((r.coinMul - 1) * 100)}%)</small>` : '');
  $('rGp').innerHTML = `${t('plusGp')} <span id="rGpN">0</span>`;
  $('rCoinN').dataset.v = 0; $('rGpN').dataset.v = 0;
  setTimeout(() => { rollNum($('rCoinN'), coins); rollNum($('rGpN'), gp); }, 200);
  $('rAbil').innerHTML = abilIcons(r.abil).replaceAll('<b', '<b style="display:inline-grid;place-items:center;width:28px;height:28px;border-radius:6px;background:#ffd23f;position:relative;font-size:13px"');
  $('rNext').textContent = nextGoalText();
  const nw = $('rNew'); nw.style.display = isNew ? 'block' : 'none'; nw.classList.remove('recpop'); void nw.offsetWidth; if (isNew) nw.classList.add('recpop');   // 'pop'은 전체 화면 팝업 클래스라 쓰면 안 됨(화면을 덮어 터치가 막혔음)
  setMode('result');
}
// 다음 목표: 아직 없는 캐릭터·무기 중 가장 싼 것
function nextGoalText() {
  const cand = [
    ...CFG.characters.filter(c => !save.ownedCharacters.includes(c.id)).map(c => ({ name: c.name, price: c.price })),
    ...CFG.weaponOrder.filter(id => !save.ownedWeapons.includes(id)).map(id => ({ name: CFG.weapons[id].name, price: CFG.weapons[id].price })),
  ].sort((a, b) => a.price - b.price);
  let g = cand[0];
  if (!g) {
    const ups = shopUpgrades().sort((a, b) => a.price - b.price);
    if (!ups[0]) return t('goalAll');
    g = ups[0];
  }
  const left = g.price - save.coins;
  return left <= 0 ? t('goalNow', { g: g.name }) : t('goalLeft', { g: g.name, n: num(left) });
}
$('againBtn').onclick = () => { sfx('start'); beginRun(); };
$('lobbyBtn').onclick = () => { sfx('click'); renderLobbyUI(); setMode('lobby'); };

// ---------------- 강화(성장 포인트) ----------------
function renderUpgrades() {
  rollNum($('uGp'), save.growthPoints);
  $('upRows').innerHTML = Object.entries(CFG.upgrades).map(([k, u]) => {
    const lv = save.upgrades[k], max = lv >= u.max, cost = u.cost(lv + 1);
    const eff = u.unit === '%' ? `+${Math.round(u.per * 100 * lv)}%` : `+${u.per * lv}`;
    const per = t('upPer', { v: u.unit === '%' ? `+${Math.round(u.per * 100)}%` : `+${u.per}` });
    const can = !max && save.growthPoints >= cost;
    return `<div class="uprow"><div class="grow"><div class="nm">${u.name} <span style="font-size:14px">${lv}/${u.max}</span></div>
      <div class="ds">${t('upNow', { e: eff, p: per })}</div></div>
      <button data-k="${k}" class="${can ? 'acc' : 'off'}" ${max ? 'disabled' : ''}>${max ? t('max') : can ? `${t('upBtn')} <span class="gp" style="margin-left:4px">${cost}</span>` : `<span class="gp">${t('lack', { n: cost - save.growthPoints })}</span>`}</button></div>`;
  }).join('');
  $('upRows').querySelectorAll('button').forEach(b => b.onclick = () => {
    const k = b.dataset.k, u = CFG.upgrades[k], lv = save.upgrades[k], cost = u.cost(lv + 1);
    if (lv >= u.max) return;
    if (save.growthPoints < cost) { sfx('deny'); note(t('gpLack', { n: cost - save.growthPoints })); return; }
    save.growthPoints -= cost; save.upgrades[k]++; persist(); sfx('buy'); renderUpgrades();
  });
}

// ---------------- 상점: 캐릭터 / 무기 / 장비 / 아이템 ----------------
let shopTab = 'char';
const AXE_SVG = '<svg viewBox="0 0 64 64"><rect x="29" y="10" width="6" height="48" rx="2" fill="#8a5a33" stroke="#1d2b53" stroke-width="2"/><path d="M33 12h14c4 0 7 4 7 9s-3 9-7 9H33z" fill="#c9d2e0" stroke="#1d2b53" stroke-width="2.5"/></svg>';
const SPEAR_SVG = '<svg viewBox="0 0 64 64"><path d="M12 54L46 20" stroke="#1d2b53" stroke-width="7" stroke-linecap="round"/><path d="M12 54L46 20" stroke="#9a6534" stroke-width="3.5" stroke-linecap="round"/><path d="M44 14l10-4-4 10-8 4z" fill="#dfe6ef" stroke="#1d2b53" stroke-width="2.5" stroke-linejoin="round"/><path d="M40 26l-4-4" stroke="#e53935" stroke-width="4"/></svg>';
const HAMMER_SVG = '<svg viewBox="0 0 64 64"><rect x="29" y="22" width="6" height="36" rx="2" fill="#7a4a24" stroke="#1d2b53" stroke-width="2"/><rect x="14" y="8" width="36" height="18" rx="3" fill="#8d96a6" stroke="#1d2b53" stroke-width="2.5"/><rect x="44" y="7" width="7" height="20" rx="2" fill="#ffb020" stroke="#1d2b53" stroke-width="2"/></svg>';
const WPN_IMG = { sword: '<img src="assets/ui/weapon-sword.png" alt="" class="px">', pistol: '<img src="assets/ui/blaster-k.png" alt="">', axe: AXE_SVG, mg: '<img src="assets/ui/blaster-p.png" alt="">',
  shotgun: '<img src="assets/ui/blaster-l.png" alt="">', spear: SPEAR_SVG, flame: '<img src="assets/ui/blaster-b.png" alt="">', hammer: HAMMER_SVG };
const charImg = (c) => `<img src="assets/ui/${c.model}.png" alt="">`;
const price = (n, lack) => lack > 0 ? `<span class="coin">${t('lack', { n: lack })}</span>` : `<span class="coin">${n}</span>`;
// 상점에서 코인으로 할 수 있는 강화 목록(다음 목표·빨간 점용)
function shopUpgrades() {
  const out = [];
  for (const c of CFG.characters) if (save.ownedCharacters.includes(c.id)) { const lv = save.characterLevels[c.id] || 1; if (lv < CFG.charLevel.max) out.push({ name: `${c.name} Lv${lv + 1}`, price: CFG.charLevel.costs[lv - 1] }); }
  for (const id of save.ownedWeapons) { const lv = save.weaponLevels[id] || 0; if (lv < CFG.weaponUp.max) out.push({ name: `${CFG.weapons[id].name} +${lv + 1}`, price: CFG.weaponUp.costs[lv] }); }
  for (const k of ['helmet', 'body', 'boots']) { const lv = save.armor[k]; if (lv < 3) out.push({ name: t('tierName', { t: CFG.armor.tiers[lv], a: CFG.armor[k].name }), price: CFG.armor.costs[lv] }); }
  return out;
}
function anythingAffordable() {
  const c = save.coins;
  return CFG.characters.some(x => !save.ownedCharacters.includes(x.id) && x.price <= c)
    || CFG.weaponOrder.some(id => !save.ownedWeapons.includes(id) && CFG.weapons[id].price <= c)
    || shopUpgrades().some(u => u.price <= c);
}
async function pay(cost, what) {
  if (save.coins < cost) { sfx('deny'); note(t('coinLack', { n: cost - save.coins })); return false; }
  // 큰돈은 한 번 더 묻기(설정 [게임])
  if (st.buyConfirm && cost >= CFG.settings.buyConfirmAt && !(await confirmDlg(t('buyAsk') + '\n' + t('buyAskD', { n: num(cost), what })))) return false;
  save.coins -= cost; sfx('buy'); return true;
}
function bar(label, v) { return `<div class="sbar"><span>${label}</span><i><b style="width:${Math.round(Math.max(0.06, Math.min(1, v)) * 100)}%"></b></i></div>`; }
function weaponStats(id) {
  const w = CFG.weapons[id];
  const dps = w.flame ? w.dmg / w.interval : (w.dmg * (w.pellets || 1)) / w.interval;
  const range = w.type === 'melee' ? w.range : w.maxDist;
  return { dmg: dps / 70, spd: (1.3 - w.interval) / 1.2, range: range / 12 };
}
function renderShop() {
  rollNum($('sCoins'), save.coins);
  for (const t of ['char', 'wpn', 'armor', 'item']) $('tab_' + t).classList.toggle('on', shopTab === t);
  const grid = $('shopGrid');
  grid.className = 'grid g-' + shopTab;
  let html = '';
  if (shopTab === 'char') {
    html = CFG.characters.map(c => {
      const own = save.ownedCharacters.includes(c.id), eq = save.equippedCharacter === c.id, lv = save.characterLevels[c.id] || 1;
      const S = CFG.skills[c.skill];
      let btn;
      if (!own) btn = `<button data-a="buy" data-id="${c.id}" class="${save.coins >= c.price ? 'acc' : 'off'}">${price(c.price, c.price - save.coins)}</button>`;
      else if (lv < CFG.charLevel.max) { const cost = CFG.charLevel.costs[lv - 1]; btn = `<button data-a="lv" data-id="${c.id}" class="${save.coins >= cost ? 'sec' : 'off'}">${save.coins >= cost ? t('lvUpBtn') + ' ' : ''}${price(cost, cost - save.coins)}</button>`; }
      else btn = `<button class="off" disabled>${t('maxLv')}</button>`;
      return `<div class="item ch ${eq ? 'eq' : ''}" data-id="${c.id}">
        <div class="top">${charImg(c)}<div class="grow"><div class="nm">${c.name} ${own ? `<span class="lv">Lv${lv}</span>` : ''}</div>
        <div class="ln">${c.passiveText}</div><div class="ln sk"><span class="sic">${SKILL_ICONS[c.skill]}</span>${S.name} · ${t('sec', { n: Math.round(S.cd) })}</div></div></div>
        <div class="row">${own ? `<button data-a="eq" data-id="${c.id}" class="${eq ? 'off' : 'acc'}" ${eq ? 'disabled' : ''}>${eq ? t('selected') : t('select')}</button>` : ''}${btn}</div></div>`;
    }).join('');
  } else if (shopTab === 'wpn') {
    html = CFG.weaponOrder.map(id => {
      const w = CFG.weapons[id], own = save.ownedWeapons.includes(id), eq = save.equippedWeapon === id, lv = save.weaponLevels[id] || 0, ws = weaponStats(id);
      let btns;
      if (!own) btns = `<button data-a="buy" data-id="${id}" class="${save.coins >= w.price ? 'acc' : 'off'}">${save.coins >= w.price ? t('buy') + ' ' : ''}${price(w.price, w.price - save.coins)}</button>`;
      else {
        const cost = CFG.weaponUp.costs[lv];
        btns = `<button data-a="eq" data-id="${id}" class="${eq ? 'off' : 'acc'}" ${eq ? 'disabled' : ''}>${eq ? t('equipped') : t('equip')}</button>`
          + (lv < CFG.weaponUp.max ? `<button data-a="up" data-id="${id}" class="${save.coins >= cost ? 'sec' : 'off'}">${save.coins >= cost ? t('upShort') + ' ' : ''}${price(cost, cost - save.coins)}</button>` : `<button class="off" disabled>${t('max5')}</button>`);
      }
      return `<div class="item wp ${eq ? 'eq' : ''} ${lv >= 5 ? 'goldw' : ''}">
        <div class="top">${WPN_IMG[id]}<div class="grow"><div class="nm">${w.name}${lv ? ` <span class="lv">+${lv}</span>` : ''}</div><div class="ln tp">${t(w.type === 'melee' ? 'melee' : 'ranged')}</div></div></div>
        ${bar(t('barDmg'), ws.dmg)}${bar(t('barSpd'), ws.spd)}${bar(t('barRange'), ws.range)}
        <div class="row">${btns}</div></div>`;
    }).join('');
  } else if (shopTab === 'armor') {
    const A = CFG.armor;
    html = ['helmet', 'body', 'boots'].map(k => {
      const lv = save.armor[k];
      const tiers = A.tiers.map((tn, i) => {
        const has = lv > i, next = lv === i, cost = A.costs[i];
        const col = '#' + A.colors[i].toString(16).padStart(6, '0');
        return `<div class="tier ${has ? 'has' : ''}"><span class="aic" style="color:${col}">${ITEM_ICONS[k]}</span><div class="grow"><div class="nm">${t('tierCard', { t: tn, a: A[k].name })}</div><div class="ln">${A[k].text(A[k].vals[i])}</div></div>
          ${has ? `<span class="own">${t('owned')}</span>` : next ? `<button data-a="armor" data-id="${k}" class="${save.coins >= cost ? 'acc' : 'off'}">${price(cost, cost - save.coins)}</button>` : `<span class="lock">${price(cost, 0)}</span>`}</div>`;
      }).join('');
      return `<div class="arow"><div class="ah">${A[k].name}<small>${lv ? A[k].text(A[k].vals[lv - 1]) : t('none')}</small></div>${tiers}</div>`;
    }).join('');
  } else {
    html = Object.entries(CFG.items).map(([k, it]) => `<div class="irow"><span class="sic">${ITEM_ICONS[k]}</span><div class="grow"><div class="nm">${it.name} <span class="coin pr">${it.price}</span></div><div class="ds">${it.desc}</div></div></div>`).join('')
      + `<div class="hint">${t('itemShopHint')}</div>`;
  }
  grid.innerHTML = html;
  grid.querySelectorAll('button[data-a]').forEach(b => b.onclick = async (e) => {
    e.stopPropagation();
    const id = b.dataset.id, a = b.dataset.a;
    if (shopTab === 'char') {
      const c = CFG.characters.find(x => x.id === id);
      if (a === 'buy') { if (!(await pay(c.price, c.name))) return; save.ownedCharacters.push(id); save.equippedCharacter = id; }
      if (a === 'eq') { save.equippedCharacter = id; sfx('click'); }
      if (a === 'lv') { const lv = save.characterLevels[id] || 1; if (!(await pay(CFG.charLevel.costs[lv - 1], `${c.name} Lv${lv + 1}`))) return; levelUpChar(id); }
    } else if (shopTab === 'wpn') {
      const w = CFG.weapons[id];
      if (a === 'buy') { if (!(await pay(w.price, w.name))) return; save.ownedWeapons.push(id); save.equippedWeapon = id; }
      if (a === 'eq') { save.equippedWeapon = id; sfx('click'); }
      if (a === 'up') { const lv = save.weaponLevels[id] || 0; if (!(await pay(CFG.weaponUp.costs[lv], `${w.name} +${lv + 1}`))) return; save.weaponLevels[id] = lv + 1; if (lv + 1 === CFG.weaponUp.max) note(t('gold5', { w: w.name })); }
    } else if (a === 'armor') {
      const lv = save.armor[id]; if (lv >= 3 || !(await pay(CFG.armor.costs[lv], t('tierName', { t: CFG.armor.tiers[lv], a: CFG.armor[id].name })))) return; save.armor[id] = lv + 1;
    }
    persist(); renderShop(); setLobbyCharacter(save);
  });
  // 캐릭터 카드를 누르면 자세히
  if (shopTab === 'char') grid.querySelectorAll('.item.ch').forEach(el => el.onclick = () => openCharDetail(el.dataset.id));
}
function levelUpChar(id) {
  const lv = (save.characterLevels[id] || 1) + 1;
  save.characterLevels[id] = lv;
  if (lv >= CFG.charLevel.max && !save.ownedSkins.includes(id)) { save.ownedSkins.push(id); save.equippedSkin[id] = true; note(t('skinGot')); }
}
function openCharDetail(id) {
  sfx('click');
  const c = CFG.characters.find(x => x.id === id), S = CFG.skills[c.skill], CL = CFG.charLevel;
  const own = save.ownedCharacters.includes(id), lv = save.characterLevels[id] || 1;
  const cd = (l) => (S.cd * (1 - CL.cdPer * (l - 1))).toFixed(1), pw = (l) => Math.round(CL.powerPer * (l - 1) * 100);
  const lvRows = [1, 2, 3, 4, 5].map(l => `<span class="${own && l <= lv ? 'on' : ''}">Lv${l}<small>${t('sec', { n: cd(l) })}${l > 1 ? ` · +${pw(l)}%` : ''}${l === 5 ? ' · ' + t('skin') : ''}</small></span>`).join('');
  $('cdBody').innerHTML = `<div class="cdl">${charImg(c)}<div class="nm">${c.name}</div>${own ? `<div class="lv">Lv${lv}</div>` : `<div class="coin">${c.price}</div>`}</div>
    <div class="cdr"><div class="sk"><span class="sicb">${SKILL_ICONS[c.skill]}</span><div><b>${S.name}</b> <small>${t('cdReuse', { n: cd(own ? lv : 1) })}</small><div>${S.desc}</div></div></div>
    <div class="ps"><b>${t('passive')}</b> ${c.passiveText}</div>
    <div class="lvs">${lvRows}</div>
    <div class="ds">${t('lvRule')}</div>
    ${save.ownedSkins.includes(id) ? `<button id="skinBtn" class="sec">${t('skinBtn', { v: t(save.equippedSkin[id] ? 'on' : 'off') })}</button>` : ''}</div>`;
  const sb = $('skinBtn'); if (sb) sb.onclick = () => { save.equippedSkin[id] = !save.equippedSkin[id]; persist(); sfx('click'); openCharDetail(id); setLobbyCharacter(save); };
  $('charDetail').classList.add('on');
}
$('cdClose').onclick = () => { sfx('click'); $('charDetail').classList.remove('on'); };
for (const t of ['char', 'wpn', 'armor', 'item']) $('tab_' + t).onclick = () => { shopTab = t; sfx('click'); renderShop(); };

// 첫 터치 뒤에 소리 켜기(휴대폰 정책)
window.addEventListener('pointerdown', unlockAudio, { capture: true });
window.addEventListener('keydown', unlockAudio, { capture: true });

// ---------------- 반복(매 프레임) ----------------
let last = performance.now(), fpsAcc = 0, fpsN = 0, showFps = false;
function frame(now) {
  requestAnimationFrame(frame);
  // 프레임 제한 30: 화면 갱신이 너무 빠르면 이번 차례는 건너뜀
  if (st.fpsCap === 30 && now - last < 1000 / 30 - 4) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (showFps) { fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { $('fps').textContent = t('fps', { f: Math.round(fpsN / fpsAcc), n: aliveEnemies() }); fpsAcc = 0; fpsN = 0; } }
  if (mode === 'loading') return;
  if (mode === 'lobby' || mode === 'upgrade' || mode === 'shop') { renderLobby(dt); return; }
  if (settingsOpen() && mode !== 'play') { if (G.run) renderGame(); return; }
  if (mode !== 'play') input.skill = false;
  if (mode === 'play' || mode === 'dead') {
    pollInput();
    const held = G.hitstop > 0;   // 멈칫하는 순간 누른 입력은 버리지 않는다
    stepGame(dt, input);
    if (!held) { input.tap = false; input.skill = false; }
    skillHud();
    $('time').textContent = fmt(G.run.t);
    if (tutT > 0) { tutT -= dt; if (tutT <= 0) $('tutL').style.display = $('tutR').style.display = 'none'; }
    autoQuality(dt);
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.display = 'none'; }
    if (mode === 'play' && G.run.over) setMode('dead');
    if (mode === 'dead' && G.run.deadT <= 0) finishRun();
    else if (mode === 'play' && G.run.pendingLv > 0) openLevelUp();
  }
  if (G.run) renderGame();
}

// ---------------- 그래픽 자동 선택 ----------------
// 품질 "자동": 처음 하는 판의 첫 5초 평균 프레임으로 낮음/중간/높음을 정한다
const aq = { t: 0, n: 0 }, slow = { t: 0, n: 0 };
function autoQuality(dt) {
  if (mode !== 'play') return;
  // 판 중에 느려지면 파티클 절반
  slow.t += dt; slow.n++;
  if (slow.t >= 2) { const f = slow.n / slow.t; Q.partMul = f < CFG.fx.slowFps ? 0.5 : f > CFG.fx.slowFps + 8 ? 1 : Q.partMul; slow.t = slow.n = 0; }
  if (st.quality !== 'auto' || st.autoLevel) return;
  aq.t += dt; aq.n++;
  if (aq.t < CFG.settings.autoTime) return;
  const fps = aq.n / aq.t, S = CFG.settings;
  const lv = fps < S.autoLow ? 'low' : fps < S.autoMid ? 'mid' : 'high';
  st.autoLevel = lv; Object.assign(st, Settings.QUALITY_PRESETS[lv]);
  saveSettings();
  if (lv !== 'high') toast(t('autoLow', { q: t('o.' + lv) }));
}

// ---------------- 화면 맞추기(가로 전용) ----------------
// 휴대폰을 세로로 들어도 게임 전체를 90도 돌려 꽉 찬 가로로 그린다. PC는 가운데 16:9.
function fitScreen() {
  const app = $('app'), W = window.innerWidth, H = window.innerHeight;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const rot = coarse && H > W;
  let w, h, tf;
  if (rot) { w = H; h = W; tf = `translate(${W}px,0) rotate(90deg)`; }
  else if (coarse) { w = W; h = H; tf = 'none'; }
  else { w = Math.min(W, H * 16 / 9); h = Math.min(H, w * 9 / 16); w = h * 16 / 9; tf = `translate(${(W - w) / 2}px,${(H - h) / 2}px)`; }
  app.style.width = w + 'px'; app.style.height = h + 'px'; app.style.transform = tf;
  app.classList.toggle('rot', rot); app.classList.toggle('pc', !coarse);
  setRotated(rot);
  resize();
  relayout(); placeHudButtons();
}

// 언어를 바꾸면 지금 보이는 화면을 새로고침 없이 다시 그린다
function rerender() {
  renderLobbyUI();
  if (mode === 'shop') renderShop();
  if (mode === 'upgrade') renderUpgrades();
  if (G.run && mode !== 'lobby') { lastHudKey = ''; hud(); $('skillBtn').setAttribute('aria-label', t('skillAria', { s: G.run.S.name })); }
  if (mode === 'result') $('rNext').textContent = nextGoalText();
}

// ---------------- 시작 ----------------
async function boot() {
  initGame($('cv'), { hud, toast, vib });
  initInput($('touch'), screenToAim, () => { if (settingsOpen()) closeSettings(); else pauseGame(); });
  for (const el of [$('shopGrid'), $('itemPick').querySelector('.pbox'), $('charDetail').querySelector('.pbox')]) dragScroll(el);
  initSettingsUI({
    st, getSave: () => save, setSave: (s) => { save = s; persist(); }, saveSettings, mode: () => mode, note, canVibrate,
    account: () => ({ user: Cloud.currentUser() }), login: googleLogin, logout: googleLogout,
    onLang: () => { setLang(st.lang); localizeConfig(CFG); applyTexts(); placeHudButtons(); rerender(); },
    onClose: () => { if (mode === 'lobby') renderLobbyUI(); },
    graphicsLevel,
  });
  fitScreen();
  window.addEventListener('resize', fitScreen);
  window.addEventListener('orientationchange', () => { fitScreen(); setTimeout(fitScreen, 300); });
  // 브라우저 기본 동작 막기: 길게 눌러 메뉴, 두 번 탭 확대, 핀치 확대
  for (const ev of ['contextmenu', 'dblclick', 'gesturestart', 'selectstart']) document.addEventListener(ev, e => { if (!e.target.closest?.('input,textarea')) e.preventDefault(); }, { passive: false });
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  requestAnimationFrame(frame);
  const cloudReady = Cloud.init().catch(() => null);   // 로그인 상태 확인(그림 불러오기와 동시에)
  try {
    await loadAll(p => { $('loadbar').style.width = Math.round(p * 100) + '%'; $('loadmsg').textContent = t('loading', { p: Math.round(p * 100) }); });
  } catch (e) {
    $('loadmsg').textContent = t('loadFail');
    return;
  }
  if (!Save.saveOk) note(t('saveOff'));
  try { navigator.storage?.persist?.().catch(() => {}); } catch (_) {}   // 저장 공간이 모자랄 때 브라우저가 지우지 않게 요청
  applySettings();
  window.__settings = () => st;
  renderLobbyUI();
  await cloudReady;
  window.__persist = persist;
  window.__game = { G, save: () => save, mode: () => mode, input, spawnNear, Cloud };
  // 첫 화면(구글로 로그인 / 게스트로 플레이). 버튼을 누르는 터치로 전체 화면도 켠다
  showTitle();
  await waitTitle();
  if (IN_KAKAO && !Cloud.currentUser()) $('kakaoTip').style.display = 'block';
  setMode('lobby');
  // 전체 화면이 풀리면(뒤로 가기 등) 다음 터치 때 다시 켠다
  const refull = e => { if (mode !== 'loading' && !e.target.closest?.('#kakaoTip')) tryLandscape(); };
  document.addEventListener('touchend', refull, true);
  document.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') refull(e); }, true);
}
boot();
