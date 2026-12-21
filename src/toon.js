// 카툰 렌더링: 3단계 명암(MeshToonMaterial) + 외곽선(뒤집은 메쉬) + 채도 올리기
import * as THREE from 'three';

// 3단계 명암 그라데이션
const grad = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255]), 3, 1);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.generateMipmaps = false; grad.needsUpdate = true;
export const GRADIENT = grad;

export const SAT = 1.28;          // 채도 배율(지시서: 20~30% 올림)
export const OUTLINE_COLOR = 0x1b1f3b;

// 채도 올리기(sRGB 기준). 회색에 가까운 색은 덜 올려 돌·나무줄기가 주황으로 뜨지 않게 한다.
// nature=true면 청록 잎을 밝은 초록 쪽으로 당긴다.
export function saturate(color, k = SAT, nature = false) {
  const h = {}; color.getHSL(h, THREE.SRGBColorSpace);
  const kk = 1 + (k - 1) * Math.min(1, h.s / 0.4);
  let hue = h.h;
  if (nature && hue > 0.36 && hue < 0.55) hue = hue + (0.31 - hue) * 0.55;
  color.setHSL(hue, Math.min(1, h.s * kk), Math.min(0.92, h.l * 1.03), THREE.SRGBColorSpace);
  return color;
}

// 텍스처(색상표 그림)의 채도를 올린 복사본
const texCache = new Map();
function saturateTexture(tex) {
  if (!tex || !tex.image) return tex;
  if (texCache.has(tex.image)) return texCache.get(tex.image);
  const img = tex.image, c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, col = new THREE.Color();
  for (let i = 0; i < p.length; i += 4) {
    col.setRGB(p[i] / 255, p[i + 1] / 255, p[i + 2] / 255, THREE.SRGBColorSpace); saturate(col);
    col.getRGB(col, THREE.SRGBColorSpace);
    p[i] = col.r * 255; p[i + 1] = col.g * 255; p[i + 2] = col.b * 255;
  }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT;
  t.magFilter = tex.magFilter; t.minFilter = tex.minFilter;
  texCache.set(tex.image, t);
  return t;
}

// 보통 재질 → 카툰 재질
const matCache = new Map();
export function toonOf(m, nature = false) {
  if (matCache.has(m)) return matCache.get(m);
  const t = new THREE.MeshToonMaterial({
    color: saturate(m.color ? m.color.clone() : new THREE.Color(1, 1, 1), SAT, nature),
    map: saturateTexture(m.map), gradientMap: GRADIENT,
    transparent: m.transparent, opacity: m.opacity, side: m.side, alphaTest: m.alphaTest,
  });
  t.name = m.name;
  matCache.set(m, t);
  return t;
}
export function toonify(root, nature = false) {
  root.traverse(o => { if (o.isMesh && !o.userData.outline) o.material = toonOf(o.material, nature); });
}
export function toonMat(hex) { return new THREE.MeshToonMaterial({ color: saturate(new THREE.Color(hex)), gradientMap: GRADIENT }); }

// ---------- 외곽선 ----------
// 각진 모델은 면마다 법선이 갈라져 외곽선에 틈이 생기므로, 같은 위치 점들의 법선을 평균 낸 'oNormal'을 따로 만든다
function ensureSmoothNormals(geo) {
  if (geo.attributes.oNormal) return;
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  if (!nor) geo.computeVertexNormals();
  const n = geo.attributes.normal, map = new Map(), out = new Float32Array(pos.count * 3);
  const key = (i) => `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i); let a = map.get(k);
    if (!a) { a = [0, 0, 0]; map.set(k, a); }
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i);
  }
  for (let i = 0; i < pos.count; i++) {
    const a = map.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1;
    out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l;
  }
  geo.setAttribute('oNormal', new THREE.BufferAttribute(out, 3));
}

export const OUTLINE_MATS = [];     // 그래픽 "낮음"에서 한꺼번에 끄려고 모아 둠
const outlineCache = new Map();
export function outlineMat(thickness) {
  const k = thickness.toFixed(4);
  if (outlineCache.has(k)) return outlineCache.get(k);
  const m = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.oThick = { value: thickness };
    sh.vertexShader = 'attribute vec3 oNormal;\nuniform float oThick;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = vec3( position ) + oNormal * oThick;');
  };
  m.customProgramCacheKey = () => 'outline' + k;
  outlineCache.set(k, m); OUTLINE_MATS.push(m);
  return m;
}

// root 안의 모든 메쉬에 외곽선을 붙인다. thickness는 모델 단위
export function addOutlines(root, thickness) {
  const list = [];
  root.traverse(o => { if (o.isMesh && !o.userData.outline && !o.userData.noOutline) list.push(o); });
  for (const o of list) {
    ensureSmoothNormals(o.geometry);
    let ol;
    if (o.isSkinnedMesh) { ol = new THREE.SkinnedMesh(o.geometry, outlineMat(thickness)); ol.bind(o.skeleton, o.bindMatrix); }
    else ol = new THREE.Mesh(o.geometry, outlineMat(thickness));
    ol.userData.outline = true; ol.frustumCulled = false; ol.renderOrder = -1;
    o.add(ol);
  }
}
export function setOutlinesOn(on) { for (const m of OUTLINE_MATS) m.visible = on; }
