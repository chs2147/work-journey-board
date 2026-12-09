// 메모 이미지 줄이기·바꾸기(weekly-note-spec 4-4 · improve-v29-spec 1절): 화면의 canvas로 fitImage 크기(보통 비율 = 긴 변 1600,
// 길쭉한 그림 = 짧은 변 1200·800만 화소 안)로 줄이고 WebP(품질 0.82)로 저장. 저장 크기가 4MB를 넘으면 더 줄인다.
// 라이브러리·네트워크 없음. 메모 판 표시는 <canvas>에 직접 그린다(optimize-1031-plan O2 — data: 주소 <img>는 주를 오갈수록
// 메모리가 쌓였다). 실앱 CSP `img-src 'self' data:`는 그대로(blob: 주소 안 씀).
import { fitImage, IMAGE_MAX_SOURCE_BYTES, type ImageMime } from "../../domain/note";
import { STR } from "../../shared/strings";

export const WEBP_QUALITY = 0.82;
/**
 * 줄인 뒤 저장 크기 목표(일지 한 장 한도 10MB·온라인 서버 10MB 안, hotfix 1.57.1) — 넘으면 **먼저 화질을 낮추고**
 * (WebP 0.82 → 0.7 → 0.6, JPEG 0.9 → 0.8 → 0.7) 그래도 넘을 때만 크기를 줄인다(글씨 폭을 지키려고).
 */
export const IMAGE_TARGET_BYTES = 8 * 1024 * 1024;
/** WebP가 담을 수 있는 긴 변 한계 — 넘으면 JPEG */
export const WEBP_MAX_EDGE = 16383;
const WEBP_STEPS = [WEBP_QUALITY, 0.7, 0.6];
/** [이미지로 저장…] JPG 화질 */
const JPEG_SAVE_QUALITY = 0.92;
const JPEG_STEPS = [0.9, 0.8, 0.7];

/**
 * 공간 종류(로컬·온라인). 1.57.0부터 두 공간 모두 같은 줄이기 규칙(fitImage)을 쓴다 — 표식은 별도 창 주소 호환으로 남긴다.
 * 온라인 공간의 메인 창이 정하고, 별도 창(노트·메모보드)은 열 때 주소의 img=online으로 받는다.
 */
export type ImageProfile = "local" | "online";
let profile: ImageProfile =
  typeof location !== "undefined" && new URLSearchParams(location.search).get("img") === "online"
    ? "online"
    : "local";
export const setImageProfile = (p: ImageProfile) => {
  profile = p;
};
export const imageProfile = () => profile;
/** 넣을 수 있는 원본 형식(BMP는 WebP로 바꿔 저장) */
export const ACCEPT_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/bmp"];

export class ImageInputError extends Error {}

export interface PreparedImage {
  mime: ImageMime;
  /** base64(머리말 없이) */
  data: string;
  width: number;
  height: number;
  bytes: number;
  /** 메모 판 표시용 작은 사본(원본이 THUMB_EDGE보다 클 때만) */
  thumb?: EncodedImage | null;
}

export interface EncodedImage {
  mime: "image/webp" | "image/png";
  data: string;
}

/** 표시용 사본의 긴 변(px) — 메모 판 상자 폭(최대 약 800px)에 맞춤 */
export const THUMB_EDGE = 800;

export const dataUrl = (mime: string, data: string) => `data:${mime};base64,${data}`;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => reject(r.error ?? new Error("read failed"));
    r.readAsDataURL(blob);
  });
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function drawn(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ImageInputError(STR.note.imageBroken);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

/**
 * WebP로 — 이 브라우저가 WebP로 못 쓰면(일부 WebKit) PNG, 긴 변이 WebP 한계를 넘거나 PNG가 목표보다 크면 JPEG.
 * step = 화질 단계(0 = 기본).
 */
async function encode(canvas: HTMLCanvasElement, step = 0): Promise<Blob> {
  const jpeg = async () => {
    const b = await toBlob(canvas, "image/jpeg", JPEG_STEPS[Math.min(step, JPEG_STEPS.length - 1)]);
    if (!b) throw new ImageInputError(STR.note.imageBroken);
    return b;
  };
  if (Math.max(canvas.width, canvas.height) > WEBP_MAX_EDGE) return jpeg();
  const webp = await toBlob(canvas, "image/webp", WEBP_STEPS[Math.min(step, WEBP_STEPS.length - 1)]);
  if (webp && webp.type === "image/webp") return webp;
  const png = await toBlob(canvas, "image/png");
  if (png && png.size <= IMAGE_TARGET_BYTES) return png;
  return jpeg();
}

/** 붙여넣기·파일·끌어다 놓기로 받은 그림을 저장할 모양으로 */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  if (!ACCEPT_TYPES.includes(file.type)) throw new ImageInputError(STR.note.imageType);
  if (file.size > IMAGE_MAX_SOURCE_BYTES) throw new ImageInputError(STR.note.imageTooBig);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImageInputError(STR.note.imageBroken);
  }
  try {
    let size = fitImage(bitmap.width, bitmap.height);
    let resized = size.width !== bitmap.width;
    // 줄일 필요가 없는 GIF는 그대로(움직이는 그림 유지)
    if (!resized && file.type === "image/gif" && file.size <= IMAGE_TARGET_BYTES)
      return { mime: "image/gif", data: await blobToBase64(file), ...size, bytes: file.size };
    let canvas = drawn(bitmap, size.width, size.height);
    let out = await encode(canvas);
    // 글씨가 빽빽한 큰 그림: 먼저 화질 단계를 낮추고(크기 유지), 그래도 크면 비율대로 줄인다(최대 4번)
    for (let step = 1; step < WEBP_STEPS.length && out.size > IMAGE_TARGET_BYTES; step++)
      out = await encode(canvas, step);
    for (let i = 0; i < 4 && out.size > IMAGE_TARGET_BYTES; i++) {
      const k = Math.sqrt(IMAGE_TARGET_BYTES / out.size) * 0.95;
      size = {
        width: Math.max(1, Math.round(size.width * k)),
        height: Math.max(1, Math.round(size.height * k)),
      };
      resized = true;
      canvas = drawn(bitmap, size.width, size.height);
      out = await encode(canvas, WEBP_STEPS.length - 1);
    }
    // 줄이지 않았고 원본이 더 작으면 원본 그대로(PNG·JPEG·WebP)
    const keep =
      !resized && file.type !== "image/bmp" && file.size <= out.size && file.size <= IMAGE_TARGET_BYTES;
    const blob = keep ? file : out;
    return {
      mime: blob.type as ImageMime,
      data: await blobToBase64(blob),
      ...size,
      bytes: blob.size,
      thumb: file.type === "image/gif" ? null : await makeThumb(bitmap),
    };
  } finally {
    bitmap.close();
  }
}

/** [이미지로 저장…]: 고른 확장자(.png/.jpg — improve-v30, 스냅샷 등은 .webp도)로 바꾼 바이트 */
export async function exportImageBytes(
  mime: string,
  data: string,
  as: "png" | "jpeg" | "webp",
): Promise<Uint8Array> {
  const want = `image/${as}`;
  if (mime === want) return base64Bytes(data);
  const bitmap = await createImageBitmap(new Blob([base64Bytes(data)], { type: mime }));
  try {
    const canvas = drawn(bitmap, bitmap.width, bitmap.height);
    if (as === "jpeg") {
      // JPEG는 투명을 못 담는다 — 흰 바탕 위에 다시 그린다
      const ctx = canvas.getContext("2d")!;
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    const blob = await toBlob(
      canvas,
      want,
      as === "webp" ? WEBP_QUALITY : as === "jpeg" ? JPEG_SAVE_QUALITY : undefined,
    );
    if (!blob || blob.type !== want) throw new ImageInputError(STR.note.imageSaveType);
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

export const base64Bytes = (data: string) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));

/** 표시용 작은 사본 — 긴 변이 THUMB_EDGE 이하면 만들지 않는다(원본을 그대로 그림) */
export async function makeThumb(source: ImageBitmap): Promise<EncodedImage | null> {
  const long = Math.max(source.width, source.height);
  if (long <= THUMB_EDGE) return null;
  const k = THUMB_EDGE / long;
  const blob = await encode(drawn(source, Math.round(source.width * k), Math.round(source.height * k)));
  return { mime: blob.type === "image/webp" ? "image/webp" : "image/png", data: await blobToBase64(blob) };
}

/** base64 그림 → ImageBitmap(그린 뒤 close()로 바로 해제할 수 있다) */
export function decodeImage(mime: string, data: string): Promise<ImageBitmap> {
  return createImageBitmap(new Blob([base64Bytes(data)], { type: mime }));
}
