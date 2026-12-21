// 구글 로그인 + 서버(Firebase Firestore) 기록 백업.
// 로그인은 선택: 안 하면 지금처럼 브라우저에만 저장. 로그인하면 기록을 saves/{내 uid} 문서 하나에 JSON으로 올린다.
// 서버 문서: { data: 기록 JSON 글자, ver: 올릴 때마다 +1, at: 올린 시각, app: 'hold-out' }
// ver는 "내가 마지막으로 맞춘 서버 기록 번호". 다른 기기가 그사이 올렸으면 ver가 달라서 충돌로 알려 준다.
import { FIREBASE, AUTH_HOSTS } from './config.js';

const LIB = '../lib/firebase/';
let fb = null;          // 불러온 firebase 함수 묶음
let auth = null, db = null;
let user = null;        // { uid, name, email }
let ready = null;       // 처음 로그인 상태 확인이 끝나면 풀리는 Promise
const listeners = new Set();

// 설정값이 있고, 등록된 주소(승인된 도메인)에서 열렸을 때만 로그인할 수 있다
export const configured = () => !!(FIREBASE && FIREBASE.apiKey);
export const hostOk = () => AUTH_HOSTS.includes(location.hostname);
export const available = () => configured() && hostOk();
export const currentUser = () => user;
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(fn => { try { fn(user); } catch (e) { console.error(e); } });

// 라이브러리를 불러오고 로그인 상태를 확인한다. 몇 번 불러도 한 번만 한다
export function init(timeoutMs = 4000) {
  if (!available()) return Promise.resolve(null);
  if (ready) return ready;
  ready = (async () => {
    const [app, a, fs] = await Promise.all([
      import(LIB + 'firebase-app.js'), import(LIB + 'firebase-auth.js'), import(LIB + 'firebase-firestore-lite.js'),
    ]);
    fb = { ...app, ...a, ...fs };
    const fapp = fb.initializeApp(FIREBASE);
    auth = fb.getAuth(fapp);
    try { fb.useDeviceLanguage(auth); } catch (_) {}
    db = fb.getFirestore(fapp);
    await new Promise(res => {
      let first = true;
      fb.onAuthStateChanged(auth, u => {
        user = u ? { uid: u.uid, name: u.displayName || (u.email || '').split('@')[0], email: u.email || '' } : null;
        if (first) { first = false; res(); } else emit();
      });
    });
    return user;
  })();
  // 인터넷이 느려도 첫 화면이 오래 멈추지 않게 시간 제한
  return Promise.race([ready, new Promise(res => setTimeout(() => res(user), timeoutMs))]).catch(e => { console.warn('cloud init', e); ready = null; return null; });
}

// 구글 로그인 창(팝업). 누른 순간 바로 불러야 브라우저가 팝업을 막지 않는다
export async function signIn() {
  if (!auth) await init(15000);
  if (!auth) throw Object.assign(new Error('not-ready'), { code: 'not-ready' });
  const provider = new fb.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const r = await fb.signInWithPopup(auth, provider);
  const u = r.user;
  user = { uid: u.uid, name: u.displayName || (u.email || '').split('@')[0], email: u.email || '' };
  emit();
  return user;
}
export async function signOutNow() {
  if (auth) await fb.signOut(auth);
  user = null;
  emit();
}

const ref = () => fb.doc(db, 'saves', user.uid);

// 서버 기록 읽기: 없으면 null, 있으면 { data(객체), ver }
export async function pull() {
  if (!user) throw new Error('no-user');
  const snap = await fb.getDoc(ref());
  if (!snap.exists()) return null;
  const v = snap.data();
  let data = null;
  try { data = JSON.parse(v.data); } catch (_) {}
  return { data, ver: v.ver | 0 };
}

// 서버에 올리기. 서버 ver가 baseVer와 같을 때만 쓴다(아니면 err.code='conflict', err.remote=서버 기록)
export async function push(saveObj, baseVer) {
  if (!user) throw new Error('no-user');
  const r = ref();
  const json = JSON.stringify(saveObj);
  return fb.runTransaction(db, async (tx) => {
    const snap = await tx.get(r);
    const cur = snap.exists() ? (snap.data().ver | 0) : 0;
    if (cur !== (baseVer | 0)) {
      let data = null;
      try { data = JSON.parse(snap.data().data); } catch (_) {}
      throw Object.assign(new Error('conflict'), { code: 'conflict', remote: { data, ver: cur } });
    }
    const ver = cur + 1;
    tx.set(r, { data: json, ver, at: fb.serverTimestamp(), app: 'hold-out' });
    return ver;
  });
}

// ---- 이 기기에서 마지막으로 서버와 맞춘 상태(기록과 따로 저장) ----
const META = 'survive_sync';
export function getMeta() {
  try { const m = JSON.parse(localStorage.getItem(META) || 'null'); if (m && typeof m === 'object') return m; } catch (_) {}
  return { uid: null, ver: 0, dirty: false };
}
export function setMeta(m) { try { localStorage.setItem(META, JSON.stringify(m)); } catch (_) {} }
