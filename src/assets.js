// 3D 모델 불러오기와 진행률 표시
import * as THREE from 'three';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import { clone as skClone } from '../lib/utils/SkeletonUtils.js';
import { CFG } from './config.js';
import { toonify, addOutlines } from './toon.js';

export const MODELS = {};   // 이름 → gltf

const NATURE = ['tree_default', 'tree_oak', 'tree_fat', 'tree_pineRoundA', 'tree_detailed',
  'rock_largeA', 'rock_largeB', 'rock_largeC', 'rock_tallA', 'plant_bushDetailed', 'plant_bushLarge',
  'log_large', 'grass', 'grass_large', 'flower_redA', 'flower_yellowA', 'flower_purpleA', 'mushroom_red', 'fence_simple',
  'tree_pineTallA', 'tree_pineRoundC', 'tree_cone', 'rock_smallA', 'rock_smallC', 'rock_smallFlatA'];

export function assetList() {
  const list = [];
  const chars = new Set([...CFG.characters.map(c => c.model), ...Object.values(CFG.enemies).map(e => e.model)]);
  for (const c of chars) list.push([c, `assets/chars/${c}.json`]);
  list.push(['weapon-sword', 'assets/chars/weapon-sword.json']);
  for (const g of ['blaster-k', 'blaster-p', 'blaster-i', 'blaster-l', 'blaster-b']) list.push([g, `assets/guns/${g}.json`]);
  for (const n of NATURE) list.push([n, `assets/nature/${n}.json`]);
  return list;
}

export function loadAll(onProgress) {
  const list = assetList();
  const loader = new GLTFLoader();
  let done = 0;
  // 모델은 GLB를 base64 글자로 바꿔 .json에 담아 두었다(아티팩트가 .glb 파일을 내보내지 않아서).
  return Promise.all(list.map(async ([name, url]) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + ' 불러오기 실패');
    const { glb } = await res.json();
    const bin = atob(glb), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const g = await loader.parseAsync(buf.buffer, url.slice(0, url.lastIndexOf('/') + 1));
    toonify(g.scene, url.includes('/nature/'));
    // 외곽선(모델 단위 두께): 캐릭터는 2.4배로 커져 약 0.03m, 총은 약 1.6배
    if (name.startsWith('character-') || name === 'weapon-sword') addOutlines(g.scene, 0.028);
    else if (name.startsWith('blaster-')) addOutlines(g.scene, 0.04);
    MODELS[name] = g;
    done++; onProgress(done / list.length);
  }));
}

// 캐릭터 복제: 뼈대까지 복사하고, 재질은 깜빡임용으로 따로 만든다.
// tint: 같은 모델로 만든 다른 적을 색으로 구분(예: 분홍 분열병)
export function makeCharacter(modelName, skin = false, tint = 0) {
  const g = MODELS[modelName];
  const root = skClone(g.scene);
  const mats = [];
  root.traverse(o => {
    if (o.isMesh && !o.userData.outline) {
      o.material = o.material.clone();
      if (skin && o.material.map) o.material.map = skinTexture(o.material.map);
      if (tint && o.material.map) o.material.map = tintTexture(o.material.map, tint);
      o.material.emissive = new THREE.Color(0, 0, 0);
      mats.push(o.material);
      o.frustumCulled = false;
    }
  });
  const mixer = new THREE.AnimationMixer(root);
  const clips = {};
  for (const c of g.animations) clips[c.name] = c;
  const actions = {};
  for (const n of ['idle', 'sprint', 'walk', 'holding-right', 'holding-right-shoot', 'attack-melee-right', 'die']) {
    if (clips[n]) actions[n] = mixer.clipAction(clips[n]);
  }
  let arm = null;
  root.traverse(o => { if (o.name === 'arm-right') arm = o; });
  return { root, mixer, actions, mats, arm };
}

export function cloneStatic(name) {
  return MODELS[name].scene.clone(true);
}

// 5레벨 스킨: 색상표 그림의 색을 돌려(색상 회전) 다른 옷 색으로. 피부색(주황 계열)은 그대로 둔다
const skinCache = new Map();
function skinTexture(tex) {
  if (skinCache.has(tex)) return skinCache.get(tex);
  const img = tex.image, c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, col = new THREE.Color(), h = {};
  for (let i = 0; i < p.length; i += 4) {
    col.setRGB(p[i] / 255, p[i + 1] / 255, p[i + 2] / 255, THREE.SRGBColorSpace);
    col.getHSL(h, THREE.SRGBColorSpace);
    const skinTone = h.h > 0.02 && h.h < 0.11 && h.s < 0.75 && h.l > 0.35;
    if (h.s > 0.15 && !skinTone) col.setHSL((h.h + 0.13) % 1, Math.min(1, h.s * 1.1), h.l, THREE.SRGBColorSpace);
    col.getRGB(col, THREE.SRGBColorSpace);
    p[i] = col.r * 255; p[i + 1] = col.g * 255; p[i + 2] = col.b * 255;
  }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.magFilter = tex.magFilter; t.minFilter = tex.minFilter;
  skinCache.set(tex, t);
  return t;
}

// 색 입히기: 원래 밝기는 살리고 색을 tint 쪽으로 65% 당긴다
const tintCache = new Map();
function tintTexture(tex, tint) {
  const key = tex.uuid + tint;
  if (tintCache.has(key)) return tintCache.get(key);
  const img = tex.image, c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, rgb = [tint >> 16 & 255, tint >> 8 & 255, tint & 255];
  for (let i = 0; i < p.length; i += 4) {
    const l = 0.35 + 0.75 * (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 255;
    for (let k = 0; k < 3; k++) p[i + k] = p[i + k] * 0.35 + Math.min(255, rgb[k] * l) * 0.65;
  }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.magFilter = tex.magFilter; t.minFilter = tex.minFilter;
  tintCache.set(key, t);
  return t;
}
