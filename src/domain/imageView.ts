// 그림 크게 보기 확대·축소·이동 계산(improve-v29-spec 2절). 순수 함수 — 화면 요소를 모른다.
// 보기 상태 = 그림 왼쪽 위가 놓일 자리(x, y)와 배율(scale). 화면 칸(뷰포트) 크기 vw×vh, 그림 원본 크기 w×h.

export interface ImageView {
  scale: number;
  x: number;
  y: number;
}

export const VIEW_PAD = 16;
export const VIEW_MAX_SCALE = 8;
export const VIEW_STEP = 1.25;

/** 화면에 다 들어오는 배율(원본보다 크게는 늘리지 않는다) */
export function fitScale(w: number, h: number, vw: number, vh: number): number {
  const aw = Math.max(1, vw - VIEW_PAD * 2),
    ah = Math.max(1, vh - VIEW_PAD * 2);
  return Math.min(1, aw / w, ah / h);
}

/** 가장 작게 = 맞춤 배율(그보다 작게는 의미 없음), 가장 크게 = 8배(작은 그림은 맞춤의 8배까지) */
export const minScale = (w: number, h: number, vw: number, vh: number) => fitScale(w, h, vw, vh);
export const maxScale = (w: number, h: number, vw: number, vh: number) =>
  Math.max(VIEW_MAX_SCALE, fitScale(w, h, vw, vh) * VIEW_MAX_SCALE);

/** 자리 바로잡기: 그림이 화면보다 작은 축은 가운데, 큰 축은 빈틈이 생기지 않게 */
export function clampView(v: ImageView, w: number, h: number, vw: number, vh: number): ImageView {
  const sw = w * v.scale,
    sh = h * v.scale;
  const axis = (pos: number, size: number, view: number) =>
    size <= view ? (view - size) / 2 : Math.min(0, Math.max(view - size, pos));
  return { scale: v.scale, x: axis(v.x, sw, vw), y: axis(v.y, sh, vh) };
}

/** 맞춤 보기(처음 열 때) */
export function fitView(w: number, h: number, vw: number, vh: number): ImageView {
  return clampView({ scale: fitScale(w, h, vw, vh), x: 0, y: 0 }, w, h, vw, vh);
}

/** 화면의 한 점(px, py)을 그대로 둔 채 배율 바꾸기(휠·두 손가락·두 번 누르기) */
export function zoomAt(
  v: ImageView,
  scale: number,
  px: number,
  py: number,
  w: number,
  h: number,
  vw: number,
  vh: number,
): ImageView {
  const s = Math.min(maxScale(w, h, vw, vh), Math.max(minScale(w, h, vw, vh), scale));
  const ix = (px - v.x) / v.scale,
    iy = (py - v.y) / v.scale;
  return clampView({ scale: s, x: px - ix * s, y: py - iy * s }, w, h, vw, vh);
}

/** 끌기·화살표·휠로 옮기기 */
export const panBy = (v: ImageView, dx: number, dy: number, w: number, h: number, vw: number, vh: number) =>
  clampView({ scale: v.scale, x: v.x + dx, y: v.y + dy }, w, h, vw, vh);

/** 그림이 화면보다 커서 옮길 수 있는지 */
export const canPan = (v: ImageView, w: number, h: number, vw: number, vh: number) =>
  w * v.scale > vw + 0.5 || h * v.scale > vh + 0.5;
