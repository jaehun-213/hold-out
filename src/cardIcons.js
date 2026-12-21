// 레벨업 카드 아이콘 (이미지 파일 없이 SVG로 그림). 모두 40x40 기준.
const S = (body) => `<svg viewBox="0 0 40 40" width="60%" height="60%" aria-hidden="true">${body}</svg>`;
const W = 'fill="#fff"';
export const CARD_ICONS = {
  // 능력치 카드
  body:   S(`<path d="M20 34 6 20a8 8 0 0 1 14-10 8 8 0 0 1 14 10Z" ${W}/>`),
  sharp:  S(`<path d="M30 5 35 10 17 28l-5-5Z" ${W}/><path d="M9 25l6 6-3 3-6-6Z" ${W}/><path d="M8 32l-3 3" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`),
  quick:  S(`<path d="M23 3 9 23h9l-3 14 16-21h-9Z" ${W}/>`),
  light:  S(`<path d="M6 25h12l4-9 8 5c3 2 5 4 5 7v4H6Z" ${W}/><path d="M4 12h12M2 18h9" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`),
  aid:    S(`<rect x="5" y="10" width="30" height="24" rx="4" ${W}/><path d="M15 10V6h10v4" stroke="#fff" stroke-width="3" fill="none"/><path d="M20 15v14M13 22h14" stroke="#4FC3F7" stroke-width="5"/>`),
  magnet: S(`<path d="M8 6h8v14a4 4 0 0 0 8 0V6h8v14a12 12 0 0 1-24 0Z" ${W}/><path d="M8 6h8v6H8zM24 6h8v6h-8z" fill="#e53935"/>`),
  // 특수능력 카드
  fire:   S(`<path d="M20 3c2 7 11 11 11 21a11 11 0 0 1-22 0c0-6 4-8 5-12 2 4 4 5 5 5 0-5-1-9 1-14Z" fill="#ff7a1a"/><path d="M20 20c1 4 6 5 6 10a6 6 0 0 1-12 0c0-3 2-4 3-6 1 2 2 2 3 2Z" fill="#ffd23f"/>`),
  homing: S(`<circle cx="20" cy="20" r="15" fill="none" stroke="#fff" stroke-width="4"/><circle cx="20" cy="20" r="8" fill="none" stroke="#fff" stroke-width="4"/><circle cx="20" cy="20" r="3" ${W}/>`),
  twin:   S(`<rect x="9" y="8" width="8" height="24" rx="4" ${W}/><rect x="23" y="8" width="8" height="24" rx="4" ${W}/>`),
  back:   S(`<path d="M4 20h32" stroke="#fff" stroke-width="5"/><path d="M12 11 3 20l9 9M28 11l9 9-9 9" stroke="#fff" stroke-width="5" fill="none" stroke-linejoin="round"/>`),
  fan:    S(`<g stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"><path d="M20 36V8M20 36 7 13M20 36l13-23"/><path d="M15 12l5-5 5 5M3 17l3-6 7 1M37 17l-3-6-7 1"/></g>`),
  water:  S(`<path d="M20 3c6 9 12 15 12 23a12 12 0 0 1-24 0C8 18 14 12 20 3Z" fill="#7fdcff" stroke="#fff" stroke-width="3"/><path d="M14 26a6 6 0 0 0 5 6" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>`),
  wave:   S(`<path d="M6 34C30 30 36 12 30 4c10 12 2 32-24 30Z" ${W}/>`),
  spin:   S(`<path d="M33 20a13 13 0 1 1-4-9.4" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M34 3v10H24Z" ${W}/>`),
  vamp:   S(`<path d="M20 4c6 9 11 15 11 22a11 11 0 0 1-22 0c0-7 5-13 11-22Z" fill="#e91e8c" stroke="#fff" stroke-width="3"/>`),
};

// 스킬 아이콘 (흰색 그림, 둥근 버튼 위에 올림)
const WI = 'fill="#fff" stroke="#1d2b53" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"';
export const SKILL_ICONS = {
  roll:   `<svg viewBox="0 0 48 48"><path d="M24 8a16 16 0 1 1-15 10" fill="none" stroke="#1d2b53" stroke-width="9" stroke-linecap="round"/><path d="M24 8a16 16 0 1 1-15 10" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/><path d="M4 14l6 6 4-8z" ${WI}/></svg>`,
  trap:   `<svg viewBox="0 0 48 48"><path d="M6 30h36l-4 8H10z" ${WI}/><path d="M9 30l3-12 4 12 4-14 4 14 4-14 4 14 4-12 3 12" ${WI}/></svg>`,
  whirl:  `<svg viewBox="0 0 48 48"><path d="M8 12h32M12 20h24M16 28h16M20 36h8M22 42h4" fill="none" stroke="#1d2b53" stroke-width="7" stroke-linecap="round"/><path d="M8 12h32M12 20h24M16 28h16M20 36h8M22 42h4" fill="none" stroke="#ffe7a8" stroke-width="3.5" stroke-linecap="round"/></svg>`,
  shield: `<svg viewBox="0 0 48 48"><path d="M24 5l16 6v12c0 10-7 17-16 20C15 40 8 33 8 23V11z" ${WI}/><path d="M24 12v26M14 20h20" fill="none" stroke="#4FC3F7" stroke-width="4" stroke-linecap="round"/></svg>`,
  meteor: `<svg viewBox="0 0 48 48"><path d="M6 6l16 10M10 4l14 14M4 12l16 8" stroke="#ff8a1f" stroke-width="4" stroke-linecap="round"/><circle cx="30" cy="30" r="12" ${WI}/><circle cx="26" cy="27" r="3" fill="#c98a5a"/><circle cx="34" cy="33" r="2.5" fill="#c98a5a"/></svg>`,
  turret: `<svg viewBox="0 0 48 48"><path d="M10 42h28l-4-10H14z" ${WI}/><rect x="14" y="16" width="18" height="14" rx="3" ${WI}/><path d="M32 22h12" stroke="#1d2b53" stroke-width="7" stroke-linecap="round"/><path d="M32 22h12" stroke="#fff" stroke-width="3" stroke-linecap="round"/><rect x="17" y="20" width="10" height="3" fill="#4FC3F7"/></svg>`,
};
// 소모 아이템·장비 아이콘
export const ITEM_ICONS = {
  feather: `<svg viewBox="0 0 48 48"><path d="M38 6C22 8 12 20 12 34l-4 8M12 34c10 0 22-8 26-28" ${WI}/><path d="M14 30l14-14" stroke="#4FC3F7" stroke-width="2.5"/></svg>`,
  charm:   `<svg viewBox="0 0 48 48"><path d="M24 40l-3-3C11 29 6 24 6 17a9 9 0 0 1 18-3 9 9 0 0 1 18 3c0 7-5 12-15 20z" fill="#ff6b8a" stroke="#1d2b53" stroke-width="2.5"/><path d="M24 15l2 5h5l-4 3 2 5-5-3-5 3 2-5-4-3h5z" fill="#ffe14a"/></svg>`,
  rush:    `<svg viewBox="0 0 48 48"><path d="M26 4L10 28h12l-4 16 20-26H26z" fill="#ffd23f" stroke="#1d2b53" stroke-width="2.5" stroke-linejoin="round"/></svg>`,
  magnet:  `<svg viewBox="0 0 48 48"><path d="M10 8h9v16a5 5 0 0 0 10 0V8h9v16a14 14 0 0 1-28 0z" fill="#e53935" stroke="#1d2b53" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 8h9v7h-9zM29 8h9v7h-9z" fill="#dfe6ef" stroke="#1d2b53" stroke-width="2.5"/></svg>`,
  helmet:  `<svg viewBox="0 0 48 48"><path d="M8 30a16 16 0 0 1 32 0v6H8z" fill="currentColor" stroke="#1d2b53" stroke-width="2.5"/><path d="M24 14v22M6 36h36" stroke="#1d2b53" stroke-width="2.5"/></svg>`,
  body:    `<svg viewBox="0 0 48 48"><path d="M14 8l-8 6 4 10 4-2v18h20V22l4 2 4-10-8-6c-2 4-6 6-10 6s-8-2-10-6z" fill="currentColor" stroke="#1d2b53" stroke-width="2.5" stroke-linejoin="round"/></svg>`,
  boots:   `<svg viewBox="0 0 48 48"><path d="M14 6h12v22l14 6v8H10V28z" fill="currentColor" stroke="#1d2b53" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 36h30" stroke="#1d2b53" stroke-width="2.5"/></svg>`,
};
