// 설정 화면(왼쪽 탭 / 오른쪽 항목), 확인 창, 버튼 배치 편집 화면
import { CFG, VERSION, MAKER } from './config.js';
import * as Settings from './settings.js';
import * as Save from './save.js';
import { t, LANGS, num, detectLang } from './i18n.js';
import { sfx } from './audio.js';
import { toLocal, isRotated } from './input.js';
import { resolveLayout, toSaved, stickBase } from './layout.js';

const $ = (id) => document.getElementById(id);
const TABS = ['control', 'graphics', 'sound', 'screen', 'game', 'lang', 'data', 'info'];
let C = null;            // main.js가 넘겨준 것: st, getSave, setSave, saveSettings, mode, note, onLang, onClose, canVibrate, graphicsLevel
let open = false, inGame = false, tab = 'control';
const isPC = () => !matchMedia('(pointer: coarse)').matches;
const uiK = () => C.st.uiScale / 100;

export const settingsOpen = () => open;
export function initSettingsUI(ctx) {
  C = ctx;
  $('setClose').onclick = () => { sfx('click'); closeSettings(); };
  dragScroll($('setPane'));
}
export function openSettings(fromGame) {
  inGame = fromGame;
  if (inGame && tab === 'data') tab = 'control';
  open = true;
  $('settings').classList.add('on');
  renderTabs(); renderPane();
  $('setPane').scrollTop = 0;
}
export function refreshSettings() { if (open) renderPane(); }
export function closeSettings() {
  if ($('layoutEd').classList.contains('on')) return;
  open = false;
  $('settings').classList.remove('on');
  C.onClose();
}

// ---------------- 확인 창 ----------------
// text 안의 줄바꿈은 그대로. word를 주면 그 글자를 입력해야 "확인"이 눌린다
export function confirmDlg(text, { word = '', okText = t('ok'), cancelText = t('cancel'), danger = false } = {}) {
  return new Promise((resolve) => {
    const d = $('dlg'), inp = $('dlgInput');
    $('dlgText').textContent = text;
    $('dlgText').style.whiteSpace = 'pre-line';
    inp.style.display = word ? 'block' : 'none'; inp.value = ''; inp.placeholder = word;
    $('dlgBtns').innerHTML = `<button data-r="0">${cancelText}</button><button data-r="1" class="${danger ? 'acc' : 'acc'}" ${word ? 'disabled' : ''}>${okText}</button>`;
    const ok = $('dlgBtns').querySelector('[data-r="1"]');
    if (danger) ok.style.background = 'linear-gradient(#ff8a8a,#e53935)';
    inp.oninput = () => { ok.disabled = inp.value.trim() !== word; };
    $('dlgBtns').querySelectorAll('button').forEach(b => b.onclick = () => { sfx('click'); d.classList.remove('on'); resolve(b.dataset.r === '1'); });
    d.classList.add('on');
    if (word) setTimeout(() => inp.focus(), 50);
  });
}

// ---------------- 탭 ----------------
function renderTabs() {
  const tabs = TABS.filter(k => !(inGame && k === 'data'));
  $('setTabs').innerHTML = tabs.map(k => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${t('tab.' + k)}</button>`).join('');
  $('setTabs').querySelectorAll('button').forEach(b => b.onclick = () => { sfx('click'); tab = b.dataset.t; renderTabs(); renderPane(); $('setPane').scrollTop = 0; });
}

// 항목 4종: 스위치(sw) / 선택 버튼(choice) / 값이 보이는 슬라이더(slider) / 버튼(btn)
const sw = (key, o = {}) => ({ type: 'sw', key, ...o });
const choice = (key, opts, o = {}) => ({ type: 'choice', key, opts, ...o });
const slider = (key, min, max, step, unit, o = {}) => ({ type: 'slider', key, min, max, step, unit, ...o });
const btn = (key, btnLabel, fn, o = {}) => ({ type: 'btn', key, btnLabel, fn, ...o });
const O = (vals, prefix = 'o.') => vals.map(v => [v, t(prefix + v)]);

function items() {
  const st = C.st, S = CFG.settings;
  switch (tab) {
    case 'control': return [
      choice('moveMode', O(['fixed', 'press', 'follow']), { desc: 1 }),
      choice('aimMode', O(['fixed', 'press', 'follow']), { desc: 1 }),
      slider('stickSize', ...S.stickSize, 10, '%'),
      slider('stickOpacity', ...S.stickOpacity, 10, '%', { desc: 1 }),
      slider('deadzone', ...S.deadzone, 5, '%', { desc: 1 }),
      choice('aimAssist', O(['direct', 'assist', 'auto']), { desc: 1 }),
      sw('leftHanded', { desc: 1 }),
      sw('vibrate', C.canVibrate ? { desc: 1 } : { off: t('s.vibrate.na') }),
      btn('layout', t('s.layoutBtn'), openLayoutEditor, { desc: 1 }),
      ...(isPC() ? [
        choice('pcMove', O(['wasd', 'arrows'])),
        choice('pcSkill', O(['space', 'q', 'rmb'])),
        { type: 'text', key: 'pcPause', value: t('s.pcPause.v') },
      ] : []),
    ];
    case 'graphics': {
      const auto = st.quality === 'auto' && st.autoLevel ? t('o.autoIs', { q: t('o.' + st.autoLevel) }) : t('o.auto2');
      return [
        choice('quality', [['auto', auto], ['low', t('o.low')], ['mid', t('o.mid')], ['high', t('o.high')]], { desc: 1, extra: st.quality === 'custom' ? t('o.custom') : '' }),
        choice('fpsCap', [[30, '30'], [60, '60']], { desc: 1 }),
        sw('outline'),
        choice('particles', O(['few', 'normal', 'many'])),
        sw('shadows'),
        slider('shake', 0, 100, 10, '%'),
        choice('resolution', [[75, '75%'], [100, '100%']], { desc: 1 }),
        sw('showFps', { desc: 1 }),
      ];
    }
    case 'sound': return [
      sw('sound'),
      slider('vol', 0, 100, 10, '', { sample: 'coin' }),
      slider('sfxVol', 0, 100, 10, '', { sample: 'shot' }),
      slider('uiVol', 0, 100, 10, '', { sample: 'click' }),
      sw('muteBg'),
    ];
    case 'screen': return [
      slider('uiScale', ...S.uiScale, 10, '%', { desc: 1, onRelease: true }),
      sw('dmgNums'),
      choice('hpBars', O(['hit', 'always', 'none'])),
      choice('colorblind', [['off', t('o.cbOff')], ['redgreen', t('o.redgreen')], ['blueyellow', t('o.blueyellow')]], { desc: 1 }),
      sw('reduceFlash', { desc: 1 }),
      slider('edgePad', ...S.edgePad, 5, 'px', { desc: 1, onRelease: true }),
    ];
    case 'game': return [
      choice('cardLock', [0, 0.2, 0.4, 0.6].map(v => [v, t('sec', { n: v })]), { desc: 1 }),
      sw('autoPause'),
      btn('tutorial', t('s.tutorialBtn'), () => { const s = C.getSave(); s.tutorialDone = false; C.setSave(s); C.note(t('s.tutorialDone')); }),
      sw('skillAlert', { desc: 1 }),
      sw('buyConfirm', { desc: 1 }),
    ];
    case 'lang': return [choice('lang', Object.keys(LANGS).map(k => [k, LANGS[k]['lang.name']]))];
    case 'data': return [
      accountRow(),
      btn('export', t('s.exportBtn'), doExport, { desc: 1 }),
      { type: 'html', html: `<div class="srow" id="expRow" style="display:none"><textarea class="codebox" id="expCode" readonly></textarea><button id="copyBtn" class="sec">${t('copy')}</button></div>` },
      btn('import', t('s.importBtn'), doImport, { desc: 1 }),
      { type: 'html', html: `<div class="srow"><textarea class="codebox" id="impCode" ${matchMedia('(pointer: coarse)').matches ? 'inputmode="none"' : ''} placeholder="${t('s.importPh')}"></textarea><button id="pasteBtn" class="sec">${t('paste')}</button></div>` },
      btn('resetSet', t('s.resetSetBtn'), doResetSettings),
      btn('wipe', t('s.wipeBtn'), doWipe, { desc: 1, red: true }),
    ];
    case 'info': return [
      { type: 'text', key: 'title', label: t('info.title'), value: t('title') },
      { type: 'text', key: 'version', label: t('info.version'), value: VERSION },
      { type: 'text', key: 'maker', label: t('info.maker'), value: MAKER.name || t('info.makerNone') },
      btn('insta', t('info.insta'), () => window.open('https://www.instagram.com/' + MAKER.instagram.replace(/^@/, '') + '/', '_blank', 'noopener'),
        { label: t('info.pitch'), label2: MAKER.instagram ? '@' + MAKER.instagram.replace(/^@/, '') : t('info.instaSoon'), disabled: !MAKER.instagram }),
      { type: 'html', html: `<div class="srow"><div class="lb"><b>${t('info.assets')}</b><div class="credits">${t('info.credits')}</div></div></div>` },
    ];
  }
  return [];
}

// 구글 계정 줄: 로그인했으면 이름과 로그아웃, 아니면 로그인 버튼
function accountRow() {
  const a = C.account(), u = a.user;
  if (u) return btn('account', t('s.logoutBtn'), C.logout, { label2: t('s.account.in', { n: u.name, e: u.email }) });
  return btn('account', t('s.loginBtn'), C.login, { label2: t('s.account.out') });
}
function rowHtml(it) {
  const st = C.st;
  if (it.type === 'html') return it.html;
  const label = it.label || t('s.' + it.key);
  let desc = it.off || (it.desc ? t('s.' + it.key + '.d') : '');
  if (it.extra) desc = `<b style="display:inline;color:#c25200;font-size:12px">${it.extra}</b>` + (desc ? ' · ' + desc : '');
  if (it.label2) desc = it.label2;
  let ctl = '';
  if (it.type === 'sw') ctl = `<button class="sw ${st[it.key] ? 'on' : ''}" data-k="${it.key}" role="switch" aria-checked="${!!st[it.key]}" aria-label="${label}"><i></i></button>`;
  if (it.type === 'choice') ctl = `<div class="seg" data-k="${it.key}">${it.opts.map(([v, l]) => `<button data-v="${v}" class="${String(st[it.key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (it.type === 'slider') ctl = `<div class="sl" data-k="${it.key}" data-min="${it.min}" data-max="${it.max}" data-step="${it.step}" role="slider" aria-label="${label}"><i><b></b></i><u></u></div><span class="slv" data-v="${it.key}"></span>`;
  if (it.type === 'btn') ctl = `<span class="btnc"><button data-b="${it.key}" class="${it.red ? '' : 'sec'}" ${it.disabled ? 'disabled' : ''} ${it.red ? 'style="background:linear-gradient(#ff8a8a,#e53935);color:#fff;text-shadow:var(--ol)"' : ''}>${it.btnLabel}</button></span>`;
  if (it.type === 'text') ctl = `<b style="font-family:var(--fd);font-weight:400">${it.value}</b>`;
  return `<div class="srow ${it.off ? 'dis' : ''} ${it.red ? 'red' : ''}"><div class="lb"><b>${label}</b>${desc ? `<small>${desc}</small>` : ''}</div><div class="ct">${ctl}</div></div>`;
}

function renderPane() {
  const pane = $('setPane'), keep = pane.scrollTop;
  const list = items();
  const resettable = !['data', 'info'].includes(tab);
  pane.innerHTML = list.map(rowHtml).join('') + (resettable ? `<div style="display:flex;justify-content:center;padding-top:4px"><button id="tabReset">${t('setDefaults')}</button></div>` : '');
  pane.scrollTop = keep;
  // 스위치
  pane.querySelectorAll('.sw').forEach(b => b.onclick = () => { if (pane.dragged) return; sfx('click'); set(b.dataset.k, !C.st[b.dataset.k]); });
  // 선택 버튼
  pane.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.onclick = () => {
    if (pane.dragged) return;
    sfx('click');
    const k = g.dataset.k, raw = b.dataset.v, cur = C.st[k];
    const v = typeof cur === 'number' ? +raw : raw;
    if (k === 'quality') return setQuality(v);
    set(k, v);
    if (k === 'lang') { C.onLang(); renderTabs(); renderPane(); }
  }));
  // 슬라이더
  const map = Object.fromEntries(list.filter(i => i.type === 'slider').map(i => [i.key, i]));
  pane.querySelectorAll('.sl').forEach(el => sliderCtl(el, map[el.dataset.k]));
  // 버튼
  const fns = Object.fromEntries(list.filter(i => i.type === 'btn').map(i => [i.key, i.fn]));
  pane.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { if (pane.dragged) return; sfx('click'); fns[b.dataset.b](); });
  if ($('pasteBtn')) $('pasteBtn').onclick = () => { if (pane.dragged) return; sfx('click'); doPaste(); };
  const rs = $('tabReset');
  if (rs) rs.onclick = () => {
    if (pane.dragged) return;
    sfx('click');
    Settings.resetTab(C.st, tab);
    if (tab === 'lang') { C.st.lang = detectLang(); C.onLang(); renderTabs(); }
    C.saveSettings(); renderPane();
  };
}

function set(k, v) {
  const st = C.st;
  st[k] = v;
  // 품질 아래 항목을 손대면 "사용자 지정"
  if (Settings.PRESET_KEYS.includes(k) && st.quality !== 'custom') {
    st.pxBase = Settings.QUALITY_PRESETS[C.graphicsLevel()]?.pxBase ?? st.pxBase;
    st.quality = 'custom';
  }
  C.saveSettings();
  renderPane();
}
function setQuality(v) {
  const st = C.st;
  st.quality = v;
  if (v === 'auto') { st.autoLevel = ''; Object.assign(st, Settings.QUALITY_PRESETS.high); }   // 다음 판 처음 5초로 다시 정함
  else Object.assign(st, Settings.QUALITY_PRESETS[v]);
  C.saveSettings(); renderPane();
}

// 슬라이더: 손가락으로 끌기(화면이 돌아가 있어도 맞게), 놓으면 소리 견본
function sliderCtl(el, it) {
  const track = el.querySelector('i'), fill = track.querySelector('b'), thumb = el.querySelector('u');
  const valEl = el.parentElement.querySelector('.slv');
  let v = C.st[it.key];
  const show = () => {
    const k = (v - it.min) / (it.max - it.min);
    fill.style.width = k * 100 + '%';
    thumb.style.left = `calc(12px + (100% - 24px) * ${k})`;
    valEl.textContent = v + it.unit;
    el.setAttribute('aria-valuenow', v);
  };
  show();
  const fromEvent = (e) => {
    const r = track.getBoundingClientRect();
    const k = isRotated() ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    const raw = it.min + Math.max(0, Math.min(1, k)) * (it.max - it.min);
    return Math.round(raw / it.step) * it.step;
  };
  let id = null;
  el.addEventListener('pointerdown', (e) => { e.stopPropagation(); id = e.pointerId; try { el.setPointerCapture(id); } catch (_) {} update(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) update(e); });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (it.onRelease) { C.st[it.key] = v; C.saveSettings(); }
    if (it.sample) sfx(it.sample);
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  function update(e) {
    const nv = fromEvent(e);
    if (nv === v) return;
    v = nv; show();
    if (!it.onRelease) { C.st[it.key] = v; C.saveSettings(); }
  }
  // 키보드(PC): 좌우 화살표
  el.tabIndex = 0;
  el.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? it.step : e.key === 'ArrowLeft' ? -it.step : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    v = Math.max(it.min, Math.min(it.max, v + d)); show(); C.st[it.key] = v; C.saveSettings();
  });
}

// 오른쪽 목록 손가락 스크롤(화면 회전·UI 크기와 상관없이 같은 방향으로)
export function dragScroll(pane) {
  let id = null, y0 = 0, s0 = 0;
  pane.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('.sl,textarea,input')) return;
    id = e.pointerId; y0 = toLocal(e).y; s0 = pane.scrollTop; pane.dragged = false;
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dy = toLocal(e).y - y0;
    if (Math.abs(dy) > 8) pane.dragged = true;
    if (pane.dragged) pane.scrollTop = s0 - dy / uiK();
  });
  const end = (e) => { if (e.pointerId !== id) return; id = null; setTimeout(() => { pane.dragged = false; }, 0); };
  // 끌어서 스크롤한 손가락은 버튼을 누른 것으로 치지 않는다
  pane.addEventListener('click', (e) => { if (pane.dragged) { e.stopPropagation(); e.preventDefault(); } }, true);
  window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
}

// ---------------- [데이터] ----------------
function doExport() {
  const code = Save.exportCode(C.getSave());
  $('expRow').style.display = 'flex';
  $('expCode').value = code;
  $('copyBtn').onclick = async () => {
    sfx('click');
    let ok = false;
    try { await navigator.clipboard.writeText(code); ok = true; } catch (_) {}
    if (!ok) { try { const ta = $('expCode'); ta.focus(); ta.select(); ok = document.execCommand('copy'); } catch (_) {} }
    C.note(ok ? t('copied') : code.slice(0, 24) + '…');
  };
}
// 붙여넣기 버튼: 휴대폰은 화면을 90도 돌려 그려서 키보드만 세로로 뜬다 → 코드 칸은 키보드 없이 붙여넣기로
async function doPaste() {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch (_) {}
  if (!text) { C.note(t('pasteFail'), 3500); return; }
  $('impCode').value = text.trim();
  doImport();
}
async function doImport() {
  const s = Save.importCode($('impCode').value);
  if (!s) { sfx('deny'); C.note(t('importBad')); return; }
  const fmt = (x) => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
  const ok = await confirmDlg(t('importAsk', { c: num(s.coins), g: num(s.growthPoints), n: s.ownedCharacters.length, w: s.ownedWeapons.length, t: fmt(s.bestTimeSec) }));
  if (!ok) return;
  s.rev = C.getSave().rev | 0; C.setSave(s); C.note(t('importDone')); $('impCode').value = '';
}
async function doResetSettings() {
  if (!(await confirmDlg(t('resetSetAsk')))) return;
  Settings.resetAll(C.st); C.saveSettings(); C.note(t('resetSetDone')); renderPane();
}
async function doWipe() {
  if (!(await confirmDlg(t('wipeAsk1'), { danger: true, okText: t('s.wipeBtn') }))) return;
  const w = t('wipeWord');
  if (!(await confirmDlg(t('wipeAsk2', { w }), { word: w, danger: true, okText: t('s.wipeBtn') }))) return;
  C.setSave(Save.wipe(C.getSave().rev)); C.note(t('wipeDone'));
}

// ---------------- 버튼 배치 편집 ----------------
// 게임 화면 위에 조이스틱(고정 방식일 때)·스킬·정지 버튼을 반투명으로 보여 주고 끌어서 옮긴다.
// 화면 밖, 위쪽 HUD, 다른 버튼과 겹치면 빨간 테두리 후 원래 자리로. 이 화면에만 [저장]이 있다.
let ed = null;
function hudRects(W, H) {
  // HUD 자리를 재기 위해 잠깐 보이지 않게 켠다
  const hud = $('hud'), wasOn = hud.classList.contains('on');
  if (!wasOn) { hud.style.visibility = 'hidden'; hud.classList.add('on'); }
  const app = $('app').getBoundingClientRect();
  const out = ['.hpbox', '.mid', '#kills'].map(sel => {
    const r = hud.querySelector(sel).getBoundingClientRect();
    if (isRotated()) return { x0: r.top, x1: r.bottom, y0: window.innerWidth - r.right, y1: window.innerWidth - r.left };
    return { x0: r.left - app.left, x1: r.right - app.left, y0: r.top - app.top, y1: r.bottom - app.top };
  });
  if (!wasOn) { hud.classList.remove('on'); hud.style.visibility = ''; }
  return out;
}
function openLayoutEditor() {
  const st = C.st, root = $('layoutEd'), W = root.parentElement.clientWidth, H = root.parentElement.clientHeight;
  const left = st.leftHanded;
  ed = { W, H, left, disp: resolveLayout(st.layout, W, H, left), stick: st.stickSize, sel: null, hud: hudRects(W, H) };
  root.classList.add('on'); $('settings').classList.add('editing'); $('app').classList.add('editing');
  drawEditor();
}
function elSize(k) {
  const k2 = uiK();
  if (k === 'skill') return 72 * ed.disp.skill.s * k2;
  if (k === 'pause') return CFG.settings.pauseBtn * ed.disp.pause.s * k2;
  return stickBase(ed.H) * ed.stick / 100;
}
const editKeys = () => [...(C.st.moveMode === 'fixed' ? ['move'] : []), ...(C.st.aimMode === 'fixed' ? ['aim'] : []), 'skill', 'pause'];
// 이 자리가 괜찮은가: 화면 안, HUD와 안 겹침, 다른 버튼과 안 겹침(원으로 계산, 6px 여유)
function validAt(k) {
  const p = ed.disp[k], r = elSize(k) / 2 * (k === 'pause' ? 1.15 : 1), { W, H } = ed;
  if (p.x - r < 0 || p.x + r > W || p.y - r < 0 || p.y + r > H) return false;
  for (const h of ed.hud) {
    const cx = Math.max(h.x0, Math.min(p.x, h.x1)), cy = Math.max(h.y0, Math.min(p.y, h.y1));
    if (Math.hypot(p.x - cx, p.y - cy) < r - 2) return false;
  }
  for (const o of editKeys()) {
    if (o === k) continue;
    const q = ed.disp[o], r2 = elSize(o) / 2 * (o === 'pause' ? 1.15 : 1);
    if (Math.hypot(p.x - q.x, p.y - q.y) < r + r2 - 6) return false;
  }
  return true;
}
function drawEditor() {
  const root = $('layoutEd'), { W, H, disp, left } = ed;
  const showZones = C.st.moveMode !== 'fixed' || C.st.aimMode !== 'fixed';
  const splitX = left ? W * (1 - disp.split) : W * disp.split, topY = H * disp.top;
  const mz = left ? { x: splitX, w: W - splitX } : { x: 0, w: splitX }, az = left ? { x: 0, w: splitX } : { x: splitX, w: W - splitX };
  let html = `<div class="lhd"><button id="leCancel">${t('cancel')}</button><button id="leReset">${t('lay.reset')}</button><button id="leSave" class="acc">${t('lay.save')}</button></div>
    <div class="lhint" style="top:${(showZones ? topY : 52) + 10}px">${t('lay.hint')}${showZones ? ' · ' + t('lay.zoneHint') : ''}</div>`;
  html += ed.hud.map(h => `<div class="lhud" style="left:${h.x0}px;top:${h.y0}px;width:${h.x1 - h.x0}px;height:${h.y1 - h.y0}px">${t('lay.hud')}</div>`).join('');
  if (showZones) {
    html += `<div class="lz" style="left:${mz.x}px;top:${topY}px;width:${mz.w}px;height:${H - topY}px">${t('lay.zoneMove')}</div>`;
    html += `<div class="lz aim" style="left:${az.x}px;top:${topY}px;width:${az.w}px;height:${H - topY}px;justify-content:flex-end">${t('lay.zoneAim')}</div>`;
    html += `<div class="lline v" data-line="split" style="left:${splitX}px;top:${topY}px;height:${H - topY}px"></div>`;
    html += `<div class="lline h" data-line="top" style="top:${topY}px;left:0;width:${W}px"></div>`;
  }
  const names = { move: 'lay.move', aim: 'lay.aim', skill: 'lay.skill', pause: 'lay.pause' };
  for (const k of editKeys()) {
    const p = disp[k], d = elSize(k);
    html += `<div class="le ${k === 'pause' ? 'sq' : ''} ${ed.sel === k ? 'sel' : ''}" data-k="${k}" style="left:${p.x}px;top:${p.y}px;width:${d}px;height:${d}px">${t(names[k])}</div>`;
  }
  const sel = ed.sel, isStick = sel === 'move' || sel === 'aim';
  const sv = sel ? (isStick ? ed.stick : Math.round(disp[sel].s * 100)) : 100;
  html += `<div class="lsize ${sel ? 'on' : ''}"><span>${isStick ? t('lay.stickSize') : t('lay.size')}</span><div class="sl" id="leSl"><i><b></b></i><u></u></div><span class="slv" id="leSv">${sv}%</span></div>`;
  root.innerHTML = html;
  $('leCancel').onclick = () => { sfx('click'); closeEditor(); };
  $('leReset').onclick = () => { sfx('click'); ed.disp = resolveLayout(null, W, H, left); ed.stick = 100; ed.sel = null; drawEditor(); };
  $('leSave').onclick = () => {
    sfx('buy');
    C.st.layout = toSaved(ed.disp, W, H, left); C.st.stickSize = ed.stick;
    C.saveSettings(); closeEditor(); renderPane();
  };
  root.querySelectorAll('.le').forEach(el => dragEl(el));
  root.querySelectorAll('.lline').forEach(el => dragLine(el));
  if (sel) sizeSlider(sel);
}
function closeEditor() { $('settings').classList.remove('editing'); $('app').classList.remove('editing'); $('layoutEd').classList.remove('on'); $('layoutEd').innerHTML = ''; ed = null; }
function dragEl(el) {
  const k = el.dataset.k;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const p0 = toLocal(e), start = { ...ed.disp[k] };
    let moved = false;
    const mv = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      const p = toLocal(ev);
      if (Math.hypot(p.x - p0.x, p.y - p0.y) > 6) moved = true;
      ed.disp[k].x = start.x + p.x - p0.x; ed.disp[k].y = start.y + p.y - p0.y;
      el.style.left = ed.disp[k].x + 'px'; el.style.top = ed.disp[k].y + 'px';
      el.classList.toggle('bad', !validAt(k));
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (!validAt(k)) { Object.assign(ed.disp[k], start); sfx('deny'); C.note(t('lay.bad')); }
      if (!moved) ed.sel = ed.sel === k ? null : k;   // 누르기만 하면 크기 조절 열기
      else ed.sel = k;
      drawEditor();
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
}
function dragLine(el) {
  const which = el.dataset.line, S = CFG.settings;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const mv = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      const p = toLocal(ev);
      if (which === 'split') {
        const f = p.x / ed.W, sp = ed.left ? 1 - f : f;
        ed.disp.split = Math.max(S.zoneSplitMin, Math.min(S.zoneSplitMax, sp));
      } else ed.disp.top = Math.max(S.zoneTopMin, Math.min(S.zoneTopMax, p.y / ed.H));
      drawEditorKeepLine(which, ev);
    };
    const up = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      drawEditor();
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
}
// 선을 끄는 동안에는 영역 사각형과 선 위치만 고친다(손가락이 잡은 요소를 지우지 않게)
function drawEditorKeepLine() {
  const root = $('layoutEd'), { W, H, disp, left } = ed;
  const splitX = left ? W * (1 - disp.split) : W * disp.split, topY = H * disp.top;
  const [zm, za] = root.querySelectorAll('.lz');
  const mz = left ? { x: splitX, w: W - splitX } : { x: 0, w: splitX }, az = left ? { x: 0, w: splitX } : { x: splitX, w: W - splitX };
  Object.assign(zm.style, { left: mz.x + 'px', width: mz.w + 'px', top: topY + 'px', height: H - topY + 'px' });
  Object.assign(za.style, { left: az.x + 'px', width: az.w + 'px', top: topY + 'px', height: H - topY + 'px' });
  const v = root.querySelector('.lline.v'), h = root.querySelector('.lline.h');
  Object.assign(v.style, { left: splitX + 'px', top: topY + 'px', height: H - topY + 'px' });
  h.style.top = topY + 'px';
}
function sizeSlider(k) {
  const S = CFG.settings, isStick = k === 'move' || k === 'aim';
  const it = { key: '_size', min: isStick ? S.stickSize[0] : S.layoutMin, max: isStick ? S.stickSize[1] : S.layoutMax, step: 10, unit: '%' };
  const el = $('leSl'), track = el.querySelector('i'), fill = track.querySelector('b'), thumb = el.querySelector('u');
  const get = () => (isStick ? ed.stick : Math.round(ed.disp[k].s * 100));
  const setV = (v) => { if (isStick) ed.stick = v; else ed.disp[k].s = v / 100; };
  const show = () => {
    const v = get(), f = (v - it.min) / (it.max - it.min);
    fill.style.width = f * 100 + '%'; thumb.style.left = `calc(12px + (100% - 24px) * ${f})`; $('leSv').textContent = v + '%';
    const node = $('layoutEd').querySelectorAll('.le');
    node.forEach(n => { const kk = n.dataset.k, d = elSize(kk); n.style.width = n.style.height = d + 'px'; n.classList.toggle('bad', !validAt(kk)); });
  };
  show();
  let id = null, before = get();
  const upd = (e) => {
    const r = track.getBoundingClientRect();
    const f = isRotated() ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    setV(Math.round((it.min + Math.max(0, Math.min(1, f)) * (it.max - it.min)) / it.step) * it.step); show();
  };
  el.addEventListener('pointerdown', (e) => { e.stopPropagation(); id = e.pointerId; before = get(); try { el.setPointerCapture(id); } catch (_) {} upd(e); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) upd(e); });
  const end = (e) => {
    if (e.pointerId !== id) return; id = null;
    const keys = isStick ? editKeys() : [k];
    if (keys.some(kk => !validAt(kk))) { setV(before); sfx('deny'); C.note(t('lay.bad')); }
    drawEditor();
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
