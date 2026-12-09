import { parseWidget, type LiveWidgetConfig } from "./liveWidget";
import { parseCabiReference, type CabiReference } from "./cabi";
// 주간 메모(weekly-note-spec): 한 주에 문서 1개, 자유 배치 상자들. 순수 함수만(UI·저장소·플랫폼 import 금지).
// 상자 안 글은 편집기(ProseMirror 계열)의 문서 JSON — 허용하는 노드·서식은 스펙 4-3 표뿐이고, 밖은 버린다.
import { isOpenableUrl, LINK_TEXT_MAX, titleFromUrl } from "./links";
import { DAY_LABELS, dayIndex, weekDays, type DateStr, type WeekId } from "./week";

/** 편집기 문서 노드(ProseMirror JSON) */
export interface PMNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PMNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

export const NOTE_BG = ["yellow", "blue", "green", "pink"] as const;
export type NoteBg = (typeof NOTE_BG)[number];

/**
 * 업무 항목 연결(improve-1026v2-spec 6-4 → multi-link-spec 7-1): 상자가 가리키는 같은 일지의 entry_item id.
 * 한 상자 = 여러 항목(`refs`). 타이틀 글(업무명·날짜·항목 글)은 저장하지 않고 화면이 늘 지금 항목에서 만든다
 */
export interface BoxRef {
  item: string;
}

/** 한 상자에 연결할 수 있는 항목 수(multi-link-spec 3절) */
export const LINK_MAX = 20;

export interface TextBox {
  /** Cabi.NET live view, geometry shared with text cards; source state is never stored here. */
  widget?: LiveWidgetConfig;
  /** Cabi.NET resource cards keep stable IDs; their content is a fallback, not the source. */
  resource?: CabiReference;
  id: string;
  kind: "text";
  x: number;
  y: number;
  w: number;
  z: number;
  /** 화면에서 잰 높이(새 상자 자리·판 높이 계산용, 저장은 참고값) */
  h?: number;
  /** User frame height, independent of auto measured content. */
  frameH?: number;
  /**
   * 글 상자: 사용자가 위·아래·모서리 손잡이로 높이를 정했는가(1.55.1~). 없으면 frameH는 예전 판에서
   * 너비만 바꿀 때 함께 고정된 값이라 쓰지 않고 높이를 글에 맞춘다(improve-v27 9절).
   */
  heightSet?: boolean;
  bg: NoteBg | null;
  content: PMNode;
  /** 연결된 업무 항목(없으면 필드 없음) */
  refs?: BoxRef[];
}

/** 이미지 상자(스펙 4-4) — 그림 자체는 일지 파일 안 `note_asset`에, 문서는 그 id만 가리킨다 */
export interface ImageBox {
  id: string;
  kind: "image";
  x: number;
  y: number;
  /** 보이는 폭(높이는 그림 비율대로) */
  w: number;
  z: number;
  h?: number;
  /** User frame height, independent of auto measured content. */
  frameH?: number;
  asset: string;
  /** 한 줄 설명(선택) — 자동 집계·엑셀에 `- (이미지) 설명`으로 들어간다 */
  caption: string;
  /** 연결된 업무 항목(없으면 필드 없음) */
  refs?: BoxRef[];
}

/**
 * 링크 카드(improve-1026-spec 10-1, A 오프라인 카드): 제목·메모는 사용자가 쓰고, 앱은 그 주소에 접속하지 않는다.
 * 썸네일은 사용자가 붙인 캡처(선택, 그림은 note_asset — 이미지 상자와 같은 저장)
 */
export interface LinkBox {
  id: string;
  kind: "link";
  x: number;
  y: number;
  w: number;
  z: number;
  h?: number;
  /** User frame height, independent of auto measured content. */
  frameH?: number;
  url: string;
  title: string;
  note: string;
  asset?: string;
  /** 연결된 업무 항목(없으면 필드 없음) */
  refs?: BoxRef[];
}

export type NoteBox = TextBox | ImageBox | LinkBox;

/** 관계선 방향(note-relation-spec 1-1): from → to / 양쪽 / 화살표 없음 */
export const EDGE_DIRS = ["one", "both", "none"] as const;
export type EdgeDir = (typeof EDGE_DIRS)[number];

/** 상자끼리의 관계선(note-relation-spec 5-1) — 모양(경로)은 저장하지 않고 늘 지금 상자 자리에서 그린다 */
export interface NoteEdge {
  id: string;
  from: string;
  to: string;
  dir: EdgeDir;
  /** 점선 */
  dash: boolean;
  /** 이름표(0~20자) */
  label: string;
}

export interface NoteDoc {
  v: 1;
  boxes: NoteBox[];
  /** 관계선(선택 필드 — 없으면 0개) */
  edges?: NoteEdge[];
}

/** 위치 눈금(px) — 상자는 8px 단위로 맞춘다(스펙 4-1) */
export const GRID = 8;
export const BOX_MIN_W = 160;
export const BOX_MAX_W = 960;
export const BOX_DEFAULT_W = 320;
/** 새 상자를 아래에 붙일 때 간격 */
export const BOX_GAP = 16;

export const snap = (n: number) => Math.max(0, Math.round(n / GRID) * GRID);
export const clampWidth = (w: number) => Math.min(BOX_MAX_W, Math.max(BOX_MIN_W, snap(w)));

// ── 이미지(스펙 4-4) ─────────────────────────────────
export const IMAGE_MIN_W = 80;
export const IMAGE_MAX_W = 1600;
/** 처음 넣을 때 보이는 폭의 최대 */
export const IMAGE_FIRST_W = 480;
/** 저장할 때 긴 변 최대(넘으면 줄인다) */
export const IMAGE_MAX_SIDE = 1600;
/** 받는 원본 파일 최대 크기 — 고해상도 전체 페이지 캡처 PNG도 받게 50MB(hotfix 1.57.1, 예전 10MB). 저장은 줄인 크기 */
export const IMAGE_MAX_SOURCE_BYTES = 50 * 1024 * 1024;
export const CAPTION_MAX = 200;
export const IMAGE_MIMES = ["image/webp", "image/png", "image/jpeg", "image/gif"] as const;
export type ImageMime = (typeof IMAGE_MIMES)[number];

// ── 링크 카드(improve-1026-spec 10-1) ─────────────────
export const LINK_MIN_W = 200;
export const LINK_MAX_W = 640;
export const LINK_DEFAULT_W = 304;
export const clampLinkWidth = (w: number) => Math.min(LINK_MAX_W, Math.max(LINK_MIN_W, snap(w)));
const cleanLine = (s: unknown) =>
  typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, LINK_TEXT_MAX) : "";

/** 새 링크 카드(제목을 비우면 주소에서 만든다) */
export function makeLinkBox(
  id: string,
  url: string,
  at: { x: number; y: number; z: number },
  title = "",
  note = "",
): LinkBox {
  return {
    id,
    kind: "link",
    x: snap(at.x),
    y: snap(at.y),
    w: LINK_DEFAULT_W,
    z: at.z,
    url,
    title: cleanLine(title) || titleFromUrl(url),
    note: cleanLine(note),
  };
}

/** 카드 제목·메모 고치기(제목을 지우면 주소에서 다시 만든다) */
export const cleanLinkText = (
  box: LinkBox,
  title: string,
  note: string,
): Pick<LinkBox, "title" | "note"> => ({
  title: cleanLine(title) || titleFromUrl(box.url),
  note: cleanLine(note),
});

/** 이미지 폭은 비율을 지키므로 눈금에 맞추지 않는다(1px 단위) */
export const clampImageWidth = (w: number) => Math.round(Math.min(IMAGE_MAX_W, Math.max(IMAGE_MIN_W, w)));

/** 긴 변이 max를 넘으면 비율대로 줄인 크기 */
export function fitWithin(
  width: number,
  height: number,
  max = IMAGE_MAX_SIDE,
): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= max) return { width, height };
  const k = max / long;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/**
 * 메모·업무노트 그림 저장 크기(improve-v29-spec 1절·5절 — 로컬·온라인 공간 같은 규칙).
 * 보통 비율(4:3 등)은 예전처럼 긴 변 1600, 가로·세로로 긴 그림(스크롤 캡처)은 **짧은 변 1200**을 지켜 글씨가 읽히게 한다.
 * 둘 중 더 크게 남는 쪽. 상한은 전체 2400만 화소·긴 변 30000(캔버스 한계 안) — 1.57.0의 800만 화소 상한은 아주 긴 캡처의
 * 폭을 620px대로 줄여 내려받은 그림을 읽을 수 없었다(hotfix 1.57.1). 용량은 저장 때 화질 단계로 맞춘다(imageProcess).
 * 예) 4000×3000 → 1600×1200 · 1920×1080 그대로 · 1200×4000 그대로 · 1200×12000 그대로 · 1440×30000 → 1200×25000
 */
export const IMAGE_LONG_EDGE = 1600;
export const IMAGE_SHORT_EDGE = 1200;
export const IMAGE_MAX_PIXELS = 30_000_000;
export const IMAGE_MAX_EDGE = 30_000;
export function fitImage(width: number, height: number): { width: number; height: number } {
  const long = Math.max(width, height),
    short = Math.min(width, height);
  const k = Math.min(
    1,
    IMAGE_MAX_EDGE / long,
    Math.sqrt(IMAGE_MAX_PIXELS / (width * height)),
    Math.max(IMAGE_LONG_EDGE / long, IMAGE_SHORT_EDGE / short),
  );
  if (k >= 1) return { width, height };
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

export const emptyDoc = (): NoteDoc => ({ v: 1, boxes: [] });

// ── 관계선(note-relation-spec) ───────────────────────
export const EDGE_LABEL_MAX = 20;
/** 한 주 메모의 관계선 상한(넘는 것은 읽을 때 버린다) */
export const EDGE_MAX = 500;

export const cleanEdgeLabel = (s: unknown) =>
  typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, EDGE_LABEL_MAX) : "";

export const edgesOf = (doc: NoteDoc): NoteEdge[] => doc.edges ?? [];

/** 같은 두 상자 사이의 선(방향 무관) */
export const findEdge = (doc: NoteDoc, a: string, b: string) =>
  edgesOf(doc).find((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));

/** 이 상자에 닿은 선 */
export const boxEdges = (doc: NoteDoc, id: string) =>
  edgesOf(doc).filter((e) => e.from === id || e.to === id);

/** 선 목록을 바꾼 문서(0개면 필드를 뺀다 — 관계선을 쓰지 않은 문서는 지금 모양 그대로) */
export function withEdges(doc: NoteDoc, edges: NoteEdge[]): NoteDoc {
  const { edges: _old, ...rest } = doc; // eslint-disable-line @typescript-eslint/no-unused-vars
  return edges.length ? { ...rest, edges } : rest;
}

/** 상자를 빼고, 그 상자에 닿은 선도 함께 뺀다 */
export function withoutBoxes(doc: NoteDoc, ids: ReadonlySet<string>): NoteDoc {
  return withEdges(
    { ...doc, boxes: doc.boxes.filter((b) => !ids.has(b.id)) },
    edgesOf(doc).filter((e) => !ids.has(e.from) && !ids.has(e.to)),
  );
}

/** 목록에 쓰는 상자 이름(4절): 글 상자 첫 줄 · 이미지 설명(없으면 `(이미지)`) · 링크 카드 제목, 30자 */
export function boxName(b: NoteBox): string {
  const raw =
    b.kind === "image"
      ? b.caption.trim() || "(이미지)"
      : b.kind === "link"
        ? b.title
        : (boxText(b)
            .split("\n")
            .find((l) => l.trim())
            ?.replace(/^\s*(- \(완료\) |- |\d+\. )/, "") ?? "");
  const t = raw.trim() || "(빈 상자)";
  return t.length > 30 ? `${t.slice(0, 30)}…` : t;
}

/** 저장된 선 정리: 없는 상자·자기 자신·같은 쌍의 두 번째는 버리고, 모르는 값은 기본값으로 */
function parseEdges(raw: unknown, boxIds: ReadonlySet<string>): NoteEdge[] {
  if (!Array.isArray(raw)) return [];
  const out: NoteEdge[] = [];
  const pairs = new Set<string>();
  for (const e of raw) {
    if (out.length >= EDGE_MAX) break;
    if (!isObj(e) || typeof e.id !== "string" || !e.id || e.id.length > 64) continue;
    const { from, to } = e;
    if (typeof from !== "string" || typeof to !== "string" || from === to) continue;
    if (!boxIds.has(from) || !boxIds.has(to)) continue;
    const pair = from < to ? `${from}|${to}` : `${to}|${from}`;
    if (pairs.has(pair)) continue;
    pairs.add(pair);
    out.push({
      id: e.id,
      from,
      to,
      dir: EDGE_DIRS.includes(e.dir as EdgeDir) ? (e.dir as EdgeDir) : "one",
      dash: e.dash === true,
      label: cleanEdgeLabel(e.label),
    });
  }
  return out;
}
export const emptyContent = (): PMNode => ({ type: "doc", content: [{ type: "paragraph" }] });

// ── 허용 스키마(스펙 4-3) ─────────────────────────────
const BLOCKS = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "horizontalRule",
  "hardBreak",
  "text",
]);
const MARKS = new Set([
  "bold",
  "italic",
  "underline",
  "strike",
  "fontSize",
  "textColor",
  "highlight",
  "link",
]);
export const FONT_SIZES = ["s", "m", "l", "xl"] as const;
export const TEXT_COLORS = ["gray", "orange", "blue", "green", "red"] as const;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

const INLINE = new Set(["text", "hardBreak"]);
const inlineOf = (n: PMNode): PMNode[] => (INLINE.has(n.type) ? [n] : (n.content ?? []).flatMap(inlineOf));

/** 벗겨 낸 뒤 자리가 안 맞는 노드 정리: 글 자리에는 글만, 블록 자리에 남은 글은 문단으로 감싼다 */
function fit(nodes: PMNode[], inline: boolean): PMNode[] {
  if (inline) return nodes.flatMap(inlineOf);
  const out: PMNode[] = [];
  let run: PMNode[] = [];
  const flush = () => {
    if (run.length) out.push({ type: "paragraph", content: run });
    run = [];
  };
  for (const n of nodes) {
    if (INLINE.has(n.type)) run.push(n);
    else {
      flush();
      out.push(n);
    }
  }
  flush();
  return out;
}

/** 허용 밖 노드·서식은 버리고(글은 살림) 남은 문서. 문서가 아니면 null */
export function sanitizeContent(raw: unknown): PMNode | null {
  if (!isObj(raw) || raw.type !== "doc") return null;
  const walk = (n: unknown): PMNode[] => {
    if (!isObj(n) || typeof n.type !== "string") return [];
    const kids = Array.isArray(n.content) ? n.content.flatMap(walk) : undefined;
    if (!BLOCKS.has(n.type)) return kids ?? []; // 모르는 노드는 벗기고 안의 내용만
    const out: PMNode = { type: n.type };
    if (n.type === "text") {
      if (typeof n.text !== "string" || n.text === "") return [];
      out.text = n.text;
      const marks = Array.isArray(n.marks)
        ? n.marks.filter(
            (m): m is { type: string; attrs?: Record<string, unknown> } =>
              isObj(m) && MARKS.has(String(m.type)),
          )
        : [];
      // 링크는 http/https 주소만, 속성은 주소 하나만 남긴다(improve-1026-spec 9-2)
      const kept = marks.flatMap((m) => {
        if (m.type !== "link") return [m.attrs ? { type: m.type, attrs: m.attrs } : { type: m.type }];
        const href = isObj(m.attrs) && typeof m.attrs.href === "string" ? m.attrs.href : "";
        return isOpenableUrl(href) ? [{ type: "link", attrs: { href } }] : [];
      });
      if (kept.length) out.marks = kept;
      return [out];
    }
    if (n.type === "heading")
      out.attrs = { level: n.attrs && (n.attrs as { level?: unknown }).level === 1 ? 1 : 2 };
    if (n.type === "taskItem") out.attrs = { checked: Boolean(isObj(n.attrs) && n.attrs.checked) };
    if (n.type === "orderedList" && isObj(n.attrs) && typeof n.attrs.start === "number")
      out.attrs = { start: n.attrs.start };
    if (kids?.length) out.content = fit(kids, n.type === "paragraph" || n.type === "heading");
    return [out];
  };
  const content = fit((Array.isArray(raw.content) ? raw.content : []).flatMap(walk), false);
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

/**
 * 연결 정리(multi-link-spec 7-1): `refs` 배열 — 예전 문서의 `ref`(한 칸)도 받는다. `item`이 비지 않은 64자 이하 문자열만,
 * 같은 항목은 한 번, 20개까지
 */
function parseRefs(raw: Record<string, unknown>): { refs: BoxRef[] } | Record<string, never> {
  const list = Array.isArray(raw.refs) ? raw.refs : raw.ref !== undefined ? [raw.ref] : [];
  const seen = new Set<string>();
  const refs: BoxRef[] = [];
  for (const r of list) {
    if (refs.length >= LINK_MAX) break;
    if (!isObj(r) || typeof r.item !== "string" || !r.item || r.item.length > 64 || seen.has(r.item))
      continue;
    seen.add(r.item);
    refs.push({ item: r.item });
  }
  return refs.length ? { refs } : {};
}

/** 상자가 연결된 항목 id들 */
export const refItems = (b: NoteBox): string[] => (b.refs ?? []).map((r) => r.item);
export const isLinkedTo = (b: NoteBox, itemId: string) => !!b.refs?.some((r) => r.item === itemId);

/** 연결 더하기(이미 있거나 20개면 그대로) */
export function withRef<T extends NoteBox>(b: T, itemId: string): T {
  if (isLinkedTo(b, itemId) || (b.refs?.length ?? 0) >= LINK_MAX) return b;
  return { ...b, refs: [...(b.refs ?? []), { item: itemId }] };
}

/** 연결 빼기(itemId 없으면 모두) — 0개면 필드를 뺀다 */
export function withoutRef<T extends NoteBox>(b: T, itemId?: string): T {
  const kept = itemId ? (b.refs ?? []).filter((r) => r.item !== itemId) : [];
  const { refs: _old, ...rest } = b; // eslint-disable-line @typescript-eslint/no-unused-vars
  return (kept.length ? { ...rest, refs: kept } : rest) as T;
}

/** 저장된 JSON → 메모 문서(잘못된 상자는 버린다). 읽을 수 없으면 빈 문서 */

export function parseNoteDoc(json: string | null | undefined): NoteDoc {
  if (!json) return emptyDoc();
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return emptyDoc();
  }
  if (!isObj(raw) || !Array.isArray(raw.boxes)) return emptyDoc();
  const boxes: NoteBox[] = [];
  for (const b of raw.boxes) {
    if (!isObj(b) || typeof b.id !== "string") continue;
    const ref = parseRefs(b);
    if (b.kind === "image") {
      if (typeof b.asset !== "string" || !b.asset) continue;
      boxes.push({
        id: b.id,
        kind: "image",
        x: snap(num(b.x, 0)),
        y: snap(num(b.y, 0)),
        w: clampImageWidth(num(b.w, IMAGE_FIRST_W)),
        z: num(b.z, 0),
        ...(typeof b.h === "number" ? { h: b.h } : {}),
        ...(typeof b.frameH === "number" && Number.isFinite(b.frameH)
          ? { frameH: Math.max(80, Math.min(1200, Math.round(b.frameH))) }
          : {}),
        asset: b.asset,
        caption: typeof b.caption === "string" ? b.caption.replace(/\s+/g, " ").slice(0, CAPTION_MAX) : "",
        ...ref,
      });
      continue;
    }
    if (b.kind === "link") {
      if (typeof b.url !== "string" || !isOpenableUrl(b.url)) continue;
      boxes.push({
        id: b.id,
        kind: "link",
        x: snap(num(b.x, 0)),
        y: snap(num(b.y, 0)),
        w: clampLinkWidth(num(b.w, LINK_DEFAULT_W)),
        z: num(b.z, 0),
        ...(typeof b.h === "number" ? { h: b.h } : {}),
        ...(typeof b.frameH === "number" && Number.isFinite(b.frameH)
          ? { frameH: Math.max(80, Math.min(1200, Math.round(b.frameH))) }
          : {}),
        url: b.url,
        title: cleanLine(b.title) || titleFromUrl(b.url),
        note: cleanLine(b.note),
        ...(typeof b.asset === "string" && b.asset ? { asset: b.asset } : {}),
        ...ref,
      });
      continue;
    }
    if (b.kind !== "text") continue;
    const content = sanitizeContent(b.content);
    if (!content) continue;
    boxes.push({
      id: b.id,
      kind: "text",
      x: snap(num(b.x, 0)),
      y: snap(num(b.y, 0)),
      w: clampWidth(num(b.w, BOX_DEFAULT_W)),
      z: num(b.z, 0),
      ...(typeof b.h === "number" ? { h: b.h } : {}),
      ...(typeof b.frameH === "number" && Number.isFinite(b.frameH)
        ? { frameH: Math.max(80, Math.min(1200, Math.round(b.frameH))) }
        : {}),
      ...(b.heightSet === true && typeof b.frameH === "number" ? { heightSet: true } : {}),
      bg: NOTE_BG.includes(b.bg as NoteBg) ? (b.bg as NoteBg) : null,
      content,
      ...(parseWidget(b.widget) ? { widget: parseWidget(b.widget) } : {}),
      ...(parseCabiReference(b.resource) ? { resource: parseCabiReference(b.resource) } : {}),
      ...ref,
    });
  }
  // 글이 없는 텍스트 상자는 남기지 않는다(improve-1026-spec 2-2) — 어떤 길로 편집을 떠나도 빈 상자가 쌓이지 않게
  const kept = boxes.filter((b) => b.kind !== "text" || !!b.widget || boxText(b) !== "");
  return withEdges({ v: 1, boxes: kept }, parseEdges(raw.edges, new Set(kept.map((b) => b.id))));
}

// ── 글 추출(자동 집계·엑셀, 스펙 6절) ─────────────────
function inlineText(n: PMNode | undefined): string {
  if (!n) return "";
  if (n.type === "text") return n.text ?? "";
  if (n.type === "hardBreak") return "\n";
  return (n.content ?? []).map(inlineText).join("");
}

/** 블록들 → 줄. 목록은 `- `·`1. `·체크 `- `/`- (완료) `, 중첩은 2칸 들여쓰기, 줄바꿈은 같은 들여쓰기로 이어 쓴다 */
export function blockLines(nodes: PMNode[] | undefined, indent: string): string[] {
  const out: string[] = [];
  for (const n of nodes ?? []) {
    switch (n.type) {
      case "paragraph":
      case "heading": {
        const t = inlineText(n).trim();
        if (t) out.push(...t.split("\n").map((l) => indent + l));
        break;
      }
      case "bulletList":
      case "orderedList":
      case "taskList": {
        const start = typeof n.attrs?.start === "number" ? n.attrs.start : 1;
        (n.content ?? []).forEach((item, i) => {
          const head =
            n.type === "orderedList"
              ? `${start + i}. `
              : n.type === "taskList" && item.attrs?.checked
                ? "- (완료) "
                : "- ";
          // 항목 = 첫 문단(글) + 안에 든 목록들(한 단계 더 들여쓰기)
          const kids = item.content ?? [];
          const text = kids
            .filter((k) => k.type === "paragraph" || k.type === "heading")
            .map((k) => inlineText(k).trim())
            .filter(Boolean)
            .join("\n");
          const nested = kids.filter((k) => k.type.endsWith("List"));
          if (text) {
            const [firstLine, ...more] = text.split("\n");
            out.push(indent + head + firstLine);
            for (const l of more) out.push(indent + " ".repeat(head.length) + l);
          }
          out.push(...blockLines(nested, indent + "  "));
        });
        break;
      }
      default:
        break; // 구분선 등은 글로 쓰지 않는다
    }
  }
  return out;
}

/** 읽는 순서: 위 → 아래, 같은 줄(위치 차 16px 이하)이면 왼쪽 → 오른쪽 */
export function readingOrder(boxes: NoteBox[]): NoteBox[] {
  return [...boxes].sort((a, b) => (Math.abs(a.y - b.y) <= 16 ? a.x - b.x : a.y - b.y));
}

/** 상자 하나의 글(이미지는 설명이 있을 때만 `- (이미지) 설명`, 링크 카드는 `- (링크) 제목 — 주소`) */
export function boxText(b: NoteBox): string {
  if (b.kind === "image") return b.caption.trim() ? `- (이미지) ${b.caption.trim()}` : "";
  if (b.kind === "link") return `- (링크) ${b.title} — ${b.url}`;
  if (b.widget)
    return b.widget.type === "elapsed"
      ? "업무 경과일"
      : b.widget.type === "timeline"
        ? "업무 타임라인"
        : "중요 업무";
  return blockLines(b.content.content, "").join("\n");
}

/** 메모의 글만(상자 사이 빈 줄). 글이 없으면 "" */
export function noteToText(doc: NoteDoc): string {
  return readingOrder(doc.boxes)
    .map(boxText)
    .filter((t) => t.trim() !== "")
    .join("\n\n");
}

/** 글도 이미지도 없는 메모 */
export const isNoteEmpty = (doc: NoteDoc) =>
  !doc.boxes.some((b) => b.kind === "image") && noteToText(doc) === "";

/** 문서가 가리키는 이미지 id(복제한 상자는 같은 그림을 함께 쓴다) */
export const noteAssetIds = (doc: NoteDoc): string[] => [
  ...new Set(
    doc.boxes.flatMap((b) =>
      b.kind === "image" ? [b.asset] : b.kind === "link" && b.asset ? [b.asset] : [],
    ),
  ),
];

// ── 예전 요일 메모 → 주간 메모(스펙 5-1, 11절 #5) ─────
/** 요일 메모를 상자 1개의 글머리 목록으로: `(목) 내용`. 메모가 없으면 빈 문서 */
export function docFromDayMemos(
  weekId: WeekId,
  memos: Record<DateStr, string>,
  newId: () => string,
): NoteDoc {
  const items: PMNode[] = weekDays(weekId)
    .filter((d) => (memos[d] ?? "").trim() !== "")
    .map((d) => {
      const lines = memos[d]!.trim().split("\n");
      const inline: PMNode[] = [{ type: "text", text: `(${DAY_LABELS[dayIndex(d)]}) ${lines[0]}` }];
      for (const l of lines.slice(1))
        inline.push({ type: "hardBreak" }, ...(l ? [{ type: "text", text: l }] : []));
      return { type: "listItem", content: [{ type: "paragraph", content: inline }] };
    });
  if (!items.length) return emptyDoc();
  return {
    v: 1,
    boxes: [
      {
        id: newId(),
        kind: "text",
        x: 24,
        y: 24,
        w: 480,
        z: 1,
        bg: null,
        content: { type: "doc", content: [{ type: "bulletList", content: items }] },
      },
    ],
  };
}

// ── 가져오기 메모(i-m3-plan 3-6) ──────────────────────
/** 가져온 메모 줄 → 텍스트 상자 1개: 그날의 일은 `(목) 내용` 글머리 목록, 주 전체 글(원장 `(주간 메모)`)은 문단 */
export function importMemoBox(
  id: string,
  lines: { date: DateStr; text: string; day: boolean }[],
  at: { x: number; y: number },
  z: number,
): TextBox {
  const inline = (text: string): PMNode[] =>
    text
      .split("\n")
      .flatMap((l, i) => [...(i ? [{ type: "hardBreak" }] : []), ...(l ? [{ type: "text", text: l }] : [])]);
  const paragraphs: PMNode[] = lines
    .filter((l) => !l.day)
    .flatMap((l) =>
      l.text
        .split("\n")
        .map((t) => ({ type: "paragraph", ...(t ? { content: [{ type: "text", text: t }] } : {}) })),
    );
  const items: PMNode[] = lines
    .filter((l) => l.day)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((l) => ({
      type: "listItem",
      content: [{ type: "paragraph", content: inline(`(${DAY_LABELS[dayIndex(l.date)]}) ${l.text}`) }],
    }));
  const content = [...paragraphs, ...(items.length ? [{ type: "bulletList", content: items }] : [])];
  return {
    id,
    kind: "text",
    x: snap(at.x),
    y: snap(at.y),
    w: 480,
    z,
    bg: null,
    content: { type: "doc", content: content.length ? content : [{ type: "paragraph" }] },
  };
}

// ── 상자 배치 ────────────────────────────────────────
/** 가장 아래 상자 아래(왼쪽 정렬) — Ctrl+Enter·[+ 텍스트 상자] */
export function positionBelow(doc: NoteDoc): { x: number; y: number } {
  if (!doc.boxes.length) return { x: 24, y: 24 };
  const bottom = doc.boxes.reduce((m, b) => Math.max(m, b.y + (b.h ?? 48)), 0);
  const left = Math.min(...doc.boxes.map((b) => b.x));
  return { x: snap(left), y: snap(bottom + BOX_GAP) };
}

/** 상자 둘레 이만큼은 "빈 곳"이 아니라 그 상자로 본다(행 놓기, improve-1027v3-spec 3절) */
export const DROP_MARGIN = 16;
/** 행을 빈 곳에 놓을 때 새 상자 자리(미리보기 크기) */
export const DROP_SPOT = { w: 300, h: 72 };

const boxH = (b: NoteBox) => b.h ?? 48;

/** 문서 좌표 p에 있는 상자(둘레 margin 포함, 위에 그려진 상자 먼저) */
export function boxAtPoint(
  doc: NoteDoc,
  p: { x: number; y: number },
  margin = DROP_MARGIN,
  skip?: string | null,
): NoteBox | undefined {
  return [...doc.boxes]
    .filter((b) => b.id !== skip)
    .sort((a, b) => b.z - a.z)
    .find(
      (b) =>
        p.x >= b.x - margin &&
        p.x <= b.x + b.w + margin &&
        p.y >= b.y - margin &&
        p.y <= b.y + boxH(b) + margin,
    );
}

/** 새 상자 자리: 다른 상자와 겹치면 그 상자 아래(간격 BOX_GAP)로 비킨다 — 최대 상자 수만큼 */
export function freeSpot(
  doc: NoteDoc,
  at: { x: number; y: number },
  size = DROP_SPOT,
  skip?: string | null,
): { x: number; y: number } {
  const boxes = doc.boxes.filter((b) => b.id !== skip);
  const spot = { ...at };
  for (let i = 0; i <= boxes.length; i++) {
    const hit = boxes.find(
      (b) =>
        spot.x < b.x + b.w + BOX_GAP &&
        spot.x + size.w + BOX_GAP > b.x &&
        spot.y < b.y + boxH(b) + BOX_GAP &&
        spot.y + size.h + BOX_GAP > b.y,
    );
    if (!hit) break;
    spot.y = snap(hit.y + boxH(hit) + BOX_GAP);
  }
  return spot;
}

/** 항목별 연결된 상자 수(보드 배지, 6-2) */
export function linkCounts(doc: NoteDoc): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of doc.boxes) for (const id of refItems(b)) out[id] = (out[id] ?? 0) + 1;
  return out;
}

/** 항목에 연결된 상자들(읽는 순서) */
export const linkedBoxes = (doc: NoteDoc, itemId: string) =>
  readingOrder(doc.boxes.filter((b) => isLinkedTo(b, itemId)));

export const topZ = (doc: NoteDoc) => doc.boxes.reduce((m, b) => Math.max(m, b.z), 0);

/**
 * 화면·스냅샷·관계선에 쓰는 사용자 높이(improve-v27 9절). 글 상자(위젯 제외)는 사용자가 세로로 정했을 때만,
 * 나머지 상자는 frameH 그대로. 없으면 내용에 맞춘다.
 */
export function boxFrameH(b: NoteBox): number | undefined {
  if (b.kind === "text" && !b.widget) return b.heightSet ? b.frameH : undefined;
  return b.frameH;
}
