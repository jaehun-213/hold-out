// 화면 글자 바꾸기. 모든 화면 글자는 src/i18n/<언어>.js에만 있다.
// 언어 추가: src/i18n/ko.js를 복사해 번역하고 아래 LANGS에 한 줄 추가하면 끝.
import ko from './i18n/ko.js';
import en from './i18n/en.js';

export const LANGS = { ko, en };
let cur = ko, curId = 'ko';

export function detectLang() {
  const l = (navigator.language || '').toLowerCase();
  return l.startsWith('ko') ? 'ko' : 'en';
}
export function setLang(id) {
  curId = LANGS[id] ? id : 'en';
  cur = LANGS[curId];
  document.documentElement.lang = curId;
}
export const lang = () => curId;

// t('키', {이름: 값}) → 글자. 값이 함수면 vars를 넘겨 부른다. 없는 키는 한국어 → 키 그대로.
export function t(key, vars) {
  let v = cur[key];
  if (v === undefined) v = ko[key];
  if (v === undefined) return key;
  if (typeof v === 'function') return v(vars || {});
  if (vars) v = v.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return v;
}
// 함수형 값을 그대로 받기(설명 함수 등)
export const tf = (key) => (vars) => t(key, vars);

// 숫자: 1,240 처럼 자리 구분
export const num = (n) => Number(n).toLocaleString(curId === 'ko' ? 'ko-KR' : 'en-US');
// 시간: "3분 12초 버팀" / "Survived 3:12"
export const survived = (sec) => t('survived', { m: Math.floor(sec / 60), s: Math.floor(sec % 60), ss: String(Math.floor(sec % 60)).padStart(2, '0') });

// HTML의 data-i18n="키"(글자), data-i18n-aria="키"(aria-label)를 채운다
export function applyDom(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-aria]').forEach(el => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
}

// 설정값(config.js)의 이름·설명을 지금 언어로 채운다. 숫자는 config.js에만.
export function localizeConfig(CFG) {
  for (const c of CFG.characters) { c.name = t('char.' + c.id); c.passiveText = t('passive.' + c.id); }
  for (const [k, s] of Object.entries(CFG.skills)) { s.name = t('skill.' + k); s.desc = t('skillD.' + k); }
  for (const [k, w] of Object.entries(CFG.weapons)) w.name = t('wpn.' + k);
  const A = CFG.armor;
  A.tiers = [0, 1, 2].map(i => t('tier.' + i));
  for (const k of ['helmet', 'body', 'boots']) {
    A[k].name = t('armor.' + k);
    A[k].text = (v) => t('armorT.' + k, { v: k === 'helmet' ? v : Math.round(v * 100) });
  }
  for (const [k, it] of Object.entries(CFG.items)) { it.name = t('item.' + k); it.desc = t('itemD.' + k); }
  for (const s of CFG.statCards) { s.name = t('card.' + s.id); s.desc = t('cardD.' + s.id); }
  for (const [k, a] of Object.entries(CFG.abilities)) {
    a.name = t('abil.' + k); a.icon = t('abilI.' + k);
    a.desc = (l) => t('abilD.' + k, { l });
    CFG.abilityVal[k] = (l) => t('abilV.' + k, { l });
  }
  for (const [k, u] of Object.entries(CFG.upgrades)) u.name = t('up.' + k);
}
