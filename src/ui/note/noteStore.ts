import type { LiveWidgetConfig } from "../../domain/liveWidget";
// 주간 메모 상태(weekly-note-spec 4절): 보드에서 보고 있는 주의 메모 문서 1개, 자동 저장, 상자 단위 실행 취소, 도크.
// - 상자 안 글의 실행 취소는 편집기(상자마다)가, 상자 만들기·옮기기·크기·삭제는 여기의 메모 기록이 맡는다.
// - 영속 데이터는 저장소만 거친다(CLAUDE.md 4-3). 저장한 적 없는 주의 예전 요일 메모는 처음 저장할 때 옮겨진다.
import { create } from "zustand";
import {
  BOX_DEFAULT_W,
  GRID,
  BOX_GAP,
  clampImageWidth,
  clampLinkWidth,
  clampWidth,
  boxFrameH,
  cleanLinkText,
  makeLinkBox,
  emptyContent,
  emptyDoc,
  IMAGE_FIRST_W,
  isNoteEmpty,
  noteAssetIds,
  positionBelow,
  parseNoteDoc,
  readingOrder,
  snap,
  topZ,
  CAPTION_MAX,
  LINK_MAX,
  isLinkedTo,
  refItems,
  withRef,
  withoutRef,
  boxEdges,
  cleanEdgeLabel,
  edgesOf,
  findEdge,
  withEdges,
  withoutBoxes,
  type EdgeDir,
  type NoteEdge,
  type ImageMime,
  type NoteBg,
  type NoteBox,
  type NoteDoc,
  type PMNode,
} from "../../domain/note";
import type { WeekId } from "../../domain/week";
import { clampZoom, stepZoom } from "../../domain/noteZoom";
import { uuidv7 } from "../../data/ids";
import type { JournalRepository } from "../../data/repository";
import { NOTE_DOCK_MIN } from "../../data/settings";
import { STR } from "../../shared/strings";
import { useAppStore } from "../common/appStore";
import { baseName, dirOf, exportPathProblem } from "../../platform";
import { exportImageBytes, ImageInputError, prepareImage } from "./imageProcess";
import { clearImageCache } from "./imageCache";
import {
  focusStartCell,
  goToWeek,
  reportError,
  SAVE_DELAY_MS,
  toast,
  track,
  UNDO_LIMIT,
  useBoard,
} from "../board/boardStore";

export type NoteRepository = Pick<
  JournalRepository,
  | "getSettings"
  | "updateSettings"
  | "getWeekNote"
  | "saveWeekNote"
  | "getNoteAssetMeta"
  | "getNoteAssets"
  | "getNoteAsset"
  | "getNoteAssetView"
  | "setNoteAssetThumb"
  | "addNoteAsset"
  | "pruneNoteAssets"
  | "getItemsByIds"
>;
export interface TaskNoteOwner {
  categoryId: string;
  boardId: string;
  title: string;
  dataDir: string;
}

export interface NoteState {
  task: TaskNoteOwner | null;
  saveError: string | null;
  weekId: WeekId;
  doc: NoteDoc;
  /** 아직 저장한 적 없는 주의 예전 요일 메모를 보여 주는 중 */
  legacy: boolean;
  /** 글을 편집 중인 상자 */
  editingId: string | null;
  /** 선택된 상자(Esc로 편집을 끝낸 상태 — 방향키 이동·Delete) */
  selectedId: string | null;
  /** 사각형으로 함께 고른 상자들(improve-1102v7 K7) — 끌기·방향키·Delete가 함께 */
  multi: string[];
  /**
   * 빈 곳 클릭으로 연 "대기" 상자(improve-1026-spec 2절) — 커서 자리만 보이고 첫 글자를 칠 때 상자가 된다.
   * 문서에는 들어 있지만 메모 기록·저장에는 없다(빈 텍스트 상자는 저장하지 않는다)
   */
  pendingId: string | null;
  /** 편집기에 커서를 넣어 달라는 요청(상자 id + 회차) */
  focusRequest: { id: string; n: number } | null;
  dockHeight: number;
  /** 보드 우선 자동 높이(14절 F1) — false면 dockHeight로 고정 */
  dockAuto: boolean;
  collapsed: boolean;
  /** [크게 보기] — 메모가 보드 영역 전체를 덮는다 */
  expanded: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** 이 주의 메모 이미지(id → 그림). 문서는 id만 가리킨다 */
  assets: Record<string, NoteImage>;
  /** 그림을 넣는 중(줄이기·저장) */
  busy: boolean;
  /** 메모 보드 배율(improve-1026-spec 11절) — 앱 전체 하나 */
  zoom: number;
  /** 미니맵 펼침 */
  minimap: boolean;
  /** [화면에 맞춤] 요청 회차(판이 보이는 영역을 알아 배율을 정한다) */
  fitRequest: number;
  /** 잠깐 강조할 상자(보드 배지로 찾아온 상자) */
  pulseId: string | null;
  /** 상자로 포커스·화면 안으로(보드 배지) — 이미 선택된 상자여도 다시 가게 회차를 둔다 */
  revealRequest: { id: string; n: number } | null;
  /** [업무 항목 연결…] 고르기 목록이 열린 상자(multi-link-spec 2-3) */
  pickerId: string | null;
  // ── 관계선(note-relation-spec) ──
  /** 선택한 관계선(상자 선택과 동시에 하나만) */
  edgeId: string | null;
  /** 선 선택 전에 선택돼 있던 상자(Esc로 돌아갈 곳·Shift+L 차례) */
  edgeOrigin: string | null;
  /** 이름표 입력 칸이 열려 있음 */
  edgeLabelOpen: boolean;
  /** 상자 ⋯ 목록에서 마우스를 올린 선(판에서 강조) */
  edgeHover: string | null;
  /** 잇는 중: 끌기(연결점) 또는 키보드(L) */
  linking: {
    from: string;
    mode: "drag" | "keys";
    target: string | null;
    pointer: { x: number; y: number } | null;
  } | null;
  /** [관계선 보기] — 앱 실행 중만 */
  showEdges: boolean;
}

/** 이미지의 크기·형식만 — 그림 데이터는 들고 있지 않는다(그릴 때 noteImage.tsx가 한 장씩 읽음, optimize-1031-plan O2) */
export interface NoteImage {
  mime: ImageMime;
  width: number;
  height: number;
  bytes: number;
}

const metaOf = (img: NoteImage): NoteImage => ({
  mime: img.mime,
  width: img.width,
  height: img.height,
  bytes: img.bytes,
});

/** 메모 이미지를 그릴 컴포넌트가 쓰는 저장소 */
export const noteRepo = () => repo;

export const useNote = create<NoteState>(() => ({
  task: null,
  saveError: null,
  weekId: "",
  doc: emptyDoc(),
  legacy: false,
  editingId: null,
  selectedId: null,
  multi: [],
  pendingId: null,
  focusRequest: null,
  dockHeight: 280,
  dockAuto: true,
  collapsed: false,
  expanded: false,
  canUndo: false,
  canRedo: false,
  assets: {},
  busy: false,
  zoom: 1,
  minimap: true,
  fitRequest: 0,
  pulseId: null,
  revealRequest: null,
  pickerId: null,
  edgeId: null,
  edgeOrigin: null,
  edgeLabelOpen: false,
  edgeHover: null,
  linking: null,
  showEdges: true,
}));

const set = useNote.setState;
const get = useNote.getState;

let repo: NoteRepository | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let noteSaveQueue: Promise<void> = Promise.resolve();
let unsubscribe: (() => void) | null = null;
let focusSeq = 0;
/** 마지막으로 글을 고친 상자(Alt+M으로 돌아갈 자리) */
let lastEditedId: string | null = null;
/** 이 주를 불러온 그때의 문서 — 그대로면(고친 적 없음) 떠날 때 이미지 정리를 건너뛴다(optimize-1031-plan O3) */
let loadedDoc: NoteDoc | null = null;
let savedDoc: NoteDoc = emptyDoc();
/**
 * 지금 화면의 메모 문서를 읽어 온 일지(워크스페이스). 저장·이미지 정리는 **늘 이 일지에만** 한다 —
 * 1.8.0 결함: 공간을 바꾼 직후 "이전 공간의 문서"로 "새 공간의 이미지"를 정리해 그림이 지워졌다(v1.8.1).
 */
let docRepo: NoteRepository | null = null;
let noteGeneration = 0;
let cancelPointerGesture: (() => void) | null = null;
export function registerNoteGesture(cancel: () => void) {
  cancelNoteGesture();
  cancelPointerGesture = cancel;
  return () => {
    if (cancelPointerGesture === cancel) cancelPointerGesture = null;
  };
}
export function cancelNoteGesture() {
  cancelPointerGesture?.();
}
export const isNoteGestureActive = () => cancelPointerGesture !== null;
const undoStack: NoteDoc[] = [];
const redoStack: NoteDoc[] = [];

/** 선 선택·잇기 상태 비우기(주 이동·실행 취소 등) */
const EDGE_RESET = { edgeId: null, edgeOrigin: null, edgeLabelOpen: false, edgeHover: null, linking: null };

const syncUndo = () => set({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 });

/**
 * 일지를 닫기 직전(공간 전환·복원·다시 열기): 저장·정리를 끝낸 뒤 부른다. 이 일지와의 연결을 모두 끊어
 * 다음 일지에 이전 문서·예약 저장·그림이 섞이지 않게 한다(v1.8.1).
 */
export function detachNote() {
  cancelNoteGesture();
  noteGeneration++;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  unsubscribe?.();
  unsubscribe = null;
  repo = null;
  docRepo = null;
  loadedDoc = null;
  savedDoc = emptyDoc();
  lastEditedId = null;
  undoStack.length = 0;
  redoStack.length = 0;
  clearImageCache();
  set({
    task: null,
    saveError: null,
    weekId: "",
    doc: emptyDoc(),
    legacy: false,
    assets: {},
    editingId: null,
    selectedId: null,
    multi: [],
    pendingId: null,
    focusRequest: null,
    pickerId: null,
    busy: false,
    ...EDGE_RESET,
  });
  syncUndo();
}

export async function initNote(r: JournalRepository) {
  if (repo !== r) detachNote(); // 다른 일지로 바뀌었으면 이전 연결부터 끊는다
  repo = r;
  const s = await r.getSettings();
  set({
    dockHeight: s.ui.noteDockHeight,
    dockAuto: s.ui.noteDockAuto,
    collapsed: s.ui.noteDockCollapsed,
    expanded: false,
    zoom: clampZoom(s.ui.noteZoom),
    minimap: s.ui.noteMinimap,
  });
  await loadWeek(useBoard.getState().weekId);
  unsubscribe?.();
  unsubscribe = useBoard.subscribe((st, prev) => {
    if (st.weekId !== prev.weekId) void loadWeek(st.weekId);
  });
}

async function loadWeek(weekId: WeekId, finish = true) {
  cancelNoteGesture();
  noteGeneration++;
  const r = repo;
  if (!r || !weekId) return;
  if (finish) await finishNote();
  try {
    const [{ doc, legacy }, rows] = await Promise.all([r.getWeekNote(weekId), r.getNoteAssetMeta(weekId)]);
    if (repo !== r || useBoard.getState().weekId !== weekId) return; // 그 사이 다른 일지·다른 주로
    // 다른 주·다른 일지로 옮길 때만 그림 해제(같은 일지의 같은 주를 다시 읽을 때는 화면의 그림을 그대로 쓴다)
    if (get().weekId !== weekId || docRepo !== r) clearImageCache();
    docRepo = r;
    undoStack.length = 0;
    redoStack.length = 0;
    lastEditedId = null;
    loadedDoc = doc;
    savedDoc = doc;
    const assets = Object.fromEntries(rows.map(({ id, ...a }) => [id, a]));
    set({
      weekId,
      doc,
      legacy,
      assets,
      editingId: null,
      selectedId: null,
      pendingId: null,
      focusRequest: null,
      pickerId: null,
      ...EDGE_RESET,
    });
    syncUndo();
  } catch (e) {
    reportError(e);
  }
}

// ── 저장 ──────────────────────────────────────────────
function scheduleSave() {
  if (get().task) document.body.dataset.cabiDirty = "true";
  if (!docRepo) return; // 일지를 바꾸는 중(연결 끊김) — 다음 일지에 이전 문서를 쓰지 않는다
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (isNoteGestureActive()) scheduleSave();
    else void flushNote(true);
  }, SAVE_DELAY_MS);
}

/** 대기 중인 저장을 지금 끝낸다(주 이동·창 닫기·내보내기 전에). force = 타이머 없이도 저장 */
export async function flushNote(force = false, strict = false) {
  cancelNoteGesture();
  if (!saveTimer && !force) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const r = docRepo;
  const { weekId, doc } = get();
  if (!r || (!weekId && !get().task)) return;
  const generation = noteGeneration;
  const job = noteSaveQueue.then(async () => {
    if (docRepo !== r || noteGeneration !== generation) return;
    if (!get().legacy && JSON.stringify(doc) === JSON.stringify(savedDoc)) {
      if (get().task && get().doc === doc) document.body.dataset.cabiDirty = "false";
      set({ saveError: null });
      return;
    }
    await track(() => r.saveWeekNote(weekId, doc, savedDoc));
    if (docRepo === r && get().weekId === weekId) savedDoc = doc;
    if (get().weekId === weekId) set({ legacy: false, saveError: null });
    if (get().task && get().doc === doc) document.body.dataset.cabiDirty = "false";
    void useAppStore
      .getState()
      .platform?.cabi.publish({ type: "changed" })
      .catch(() => undefined);
  });
  noteSaveQueue = job.catch(() => undefined);
  try {
    await job;
  } catch (e) {
    set({ saveError: e instanceof Error ? e.message : String(e) });
    reportError(e);
    if (strict) throw e;
  }
}

/** 저장소에서 이 주 메모를 다시 읽기(가져오기·되돌리기가 메모를 바꾼 뒤). 대기 중인 저장은 부르는 쪽이 먼저 끝낸다 */
export async function reloadNote() {
  await loadWeek(useBoard.getState().weekId, false);
}

/** Merge relationship changes without resetting edits, selections or memo undo history. */
export async function refreshNoteLinks() {
  const r = docRepo;
  const weekId = get().weekId;
  if (!r || (!weekId && !get().task)) return;
  const { doc: authoritative } = await r.getWeekNote(weekId);
  if (docRepo !== r || get().weekId !== weekId) return;
  const merge = (doc: NoteDoc): NoteDoc => ({
    ...doc,
    boxes: doc.boxes.map((b) => {
      const previous = new Set(savedDoc.boxes.find((x) => x.id === b.id)?.refs?.map((x) => x.item) ?? []);
      const live = new Set(authoritative.boxes.find((x) => x.id === b.id)?.refs?.map((x) => x.item) ?? []);
      const refs = new Set(b.refs?.map((x) => x.item) ?? []);
      for (const id of live) if (!previous.has(id)) refs.add(id);
      for (const id of previous) if (!live.has(id)) refs.delete(id);
      return refs.size ? { ...b, refs: [...refs].map((item) => ({ item })) } : withoutRef(b);
    }),
  });
  const next = merge(get().doc);
  for (let i = 0; i < undoStack.length; i++) undoStack[i] = merge(undoStack[i]!);
  for (let i = 0; i < redoStack.length; i++) redoStack[i] = merge(redoStack[i]!);
  savedDoc = authoritative;
  set({ doc: next });
}

export async function revealMemo(weekId: WeekId, boxId: string) {
  const r = repo;
  if (get().weekId !== weekId) {
    await finishNote();
    await goToWeek(weekId);
    if (repo !== r) return;
    await loadWeek(weekId, false);
  }
  if (repo === r && get().doc.boxes.some((b) => b.id === boxId)) revealBox(boxId);
}

/**
 * 이 주를 떠날 때(주 이동·앱 종료): 저장을 끝내고, 문서가 더는 가리키지 않는 이미지를 지운다.
 * 이 주의 메모 실행 취소 기록도 함께 사라지는 때라, 지운 상자를 되살릴 길이 없을 때만 정리한다(스펙 5-2).
 */
export async function finishNote() {
  cancelNoteGesture();
  await flushNote(false, !!get().task);
  const r = docRepo; // 문서를 읽어 온 그 일지에만(다른 공간의 이미지를 이 문서 기준으로 지우지 않게)
  const { weekId, doc, legacy } = get();
  if (!r || (!weekId && !get().task) || legacy || doc === loadedDoc) return;
  await r.pruneNoteAssets(weekId, noteAssetIds(doc)).catch(reportError);
  if (docRepo === r && get().doc === doc) loadedDoc = doc; // 정리를 마친 문서 — 다시 불러도 또 정리하지 않는다
}

/** 메모 기록에 넣을 문서 — 대기 상자는 기록에 남기지 않는다 */
function withoutPending(doc: NoteDoc): NoteDoc {
  const id = get().pendingId;
  return id ? { ...doc, boxes: doc.boxes.filter((b) => b.id !== id) } : doc;
}

/** 문서를 바꾼다. undoable이면 바꾸기 전 문서를 메모 기록에 쌓는다 */
function commit(next: NoteDoc, undoable: boolean) {
  if (undoable) {
    undoStack.push(withoutPending(get().doc));
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    redoStack.length = 0;
    syncUndo();
  }
  set({ doc: next });
  scheduleSave();
}

const mapBox = (id: string, f: (b: NoteBox) => NoteBox): NoteDoc => {
  const doc = get().doc;
  return { ...doc, boxes: doc.boxes.map((b) => (b.id === id ? f(b) : b)) };
};
const boxOf = (id: string) => get().doc.boxes.find((b) => b.id === id);

// ── 상자 ──────────────────────────────────────────────
/**
 * 그 자리(8px 맞춤)에 커서를 둔다 — "대기" 상자(improve-1026-spec 2절). 첫 글자를 치면 그때 상자가 생겨
 * 메모 기록에 들어가고, 아무것도 치지 않고 떠나면 흔적 없이 사라진다.
 */
export function addBox(x: number, y: number, itemId?: string): string {
  const old = get().pendingId;
  if (old) dropPending(old);
  const doc = get().doc;
  const box: NoteBox = {
    id: uuidv7(),
    kind: "text",
    x: snap(x),
    y: snap(y),
    w: BOX_DEFAULT_W,
    z: topZ(doc) + 1,
    bg: null,
    content: emptyContent(),
    ...(itemId ? { refs: [{ item: itemId }] } : {}),
  };
  // 저장도 기록도 하지 않는다 — 첫 글자(updateContent)에서 상자가 된다
  set({ doc: { ...doc, boxes: [...doc.boxes, box] }, pendingId: box.id });
  requestFocus(box.id);
  return box.id;
}

/** 대기 상자를 흔적 없이 치운다 */
function dropPending(id: string) {
  const doc = get().doc;
  set({
    doc: withoutBoxes(doc, new Set([id])),
    pendingId: null,
    editingId: get().editingId === id ? null : get().editingId,
    selectedId: get().selectedId === id ? null : get().selectedId,
  });
}

/** 가장 아래 상자 아래에 새 상자(Ctrl+Enter·[+ 텍스트 상자]) */
export function addBoxBelow(): string {
  const { x, y } = positionBelow(withoutPending(get().doc));
  return addBox(x, y);
}

// ── 업무 항목 연결(improve-1026v2-spec 4~7절) ─────────
/** 메모가 접혀 있으면 펼친다(주간 뷰의 아래 도크만 — 오늘 뷰의 왼쪽 메모는 늘 펼쳐져 있다) */
function openDock() {
  if (get().collapsed && useBoard.getState().viewMode === "week") setCollapsed(false);
}

/**
 * 항목과 연결된 글 상자(4절): 행의 [메모] = 가장 아래 상자 밑, 행을 판에 끌어 놓기 = 놓은 자리.
 * 본문은 비어 있고(타이틀 띠가 항목을 보여 줌) 글자를 쳐야 상자가 남는다(빈 상자 규칙 그대로)
 */
export function addLinkedBox(itemId: string, at?: { x: number; y: number }): string {
  openDock();
  const editing = get().editingId;
  if (editing) endEditing(editing);
  const place = at ?? positionBelow(withoutPending(get().doc));
  return addBox(place.x, place.y, itemId);
}

/**
 * 기존 상자에 항목 연결 더하기(multi-link-spec 2절) — 이미 연결된 항목이면 그대로(알림), 20개면 더하지 않음. 메모 기록 1단계.
 * before = 상자를 끌어 놓은 경우의 끌기 전 문서(상자는 원래 자리로 돌아간다)
 */
export function linkBox(id: string, itemId: string, before?: NoteDoc) {
  const b = boxOf(id);
  if (!b) return;
  const kept = before?.boxes.find((x) => x.id === id) ?? b;
  const restore = (doc: NoteDoc): NoteDoc => ({
    ...doc,
    boxes: doc.boxes.map((x) => (x.id === id ? { ...x, x: kept.x, y: kept.y } : x)),
  });
  const already = isLinkedTo(b, itemId);
  const full = !already && refItems(b).length >= LINK_MAX;
  if (already || full) {
    // 끌기로 움직인 자리만 되돌리고 기록은 남기지 않는다
    if (before) set({ doc: restore(get().doc) });
    toast(already ? STR.linked.already : STR.linked.limit(LINK_MAX));
    return;
  }
  const next = mapBox(id, (x) => withRef(x, itemId));
  if (before) {
    // 끌기 도중 바뀐 자리는 버리고(상자는 원래 자리로) 연결만 한 번에 기록
    undoStack.push(withoutPending(before));
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    redoStack.length = 0;
    syncUndo();
    set({ doc: restore(next) });
    scheduleSave();
  } else commit(next, true);
  toast(STR.linked.linked, { label: STR.toast.undo, run: () => undoNote() });
}

/** 연결 해제(multi-link-spec 4절) — itemId 하나만, 없으면 모두. 띠 줄만 사라지고 상자·본문·자리는 그대로 */
export function unlinkBox(id: string, itemId?: string) {
  const b = boxOf(id);
  const n = b ? refItems(b).length : 0;
  if (!b || !n || (itemId && !isLinkedTo(b, itemId))) return;
  commit(
    mapBox(id, (x) => withoutRef(x, itemId)),
    true,
  );
  toast(itemId || n === 1 ? STR.linked.unlinked : STR.linked.unlinkedAll(n), {
    label: STR.toast.undo,
    run: () => undoNote(),
  });
}

/** [업무 항목 연결…] 목록의 체크: 연결돼 있으면 해제, 아니면 더하기(알림 없이) */
export function toggleLink(id: string, itemId: string) {
  const b = boxOf(id);
  if (!b) return;
  if (isLinkedTo(b, itemId)) {
    commit(
      mapBox(id, (x) => withoutRef(x, itemId)),
      true,
    );
  } else if (refItems(b).length >= LINK_MAX) toast(STR.linked.limit(LINK_MAX));
  else
    commit(
      mapBox(id, (x) => withRef(x, itemId)),
      true,
    );
}

/** [업무 항목 연결…] 고르기 목록을 열 상자(한 번에 하나) */
export function openLinkPicker(id: string | null) {
  set({ pickerId: id });
}

/** 보드 배지 → 그 메모 상자로(6-2): 메모를 펼치고 상자를 선택(선택되면 포커스·화면 안으로) */
export function revealBox(id: string) {
  openDock();
  if (get().expanded) set({ expanded: false });
  const editing = get().editingId;
  if (editing && editing !== id) endEditing(editing);
  set({ selectedId: id, editingId: null, pulseId: id, revealRequest: { id, n: ++focusSeq } });
  setTimeout(() => {
    if (get().pulseId === id) set({ pulseId: null });
  }, 1200);
}

export function requestFocus(id: string) {
  set({ editingId: id, selectedId: null, focusRequest: { id, n: ++focusSeq } });
}

/** 편집기 글이 바뀜(상자 안 실행 취소는 편집기가 맡아 메모 기록에 넣지 않는다) */
export function updateContent(id: string, content: PMNode) {
  lastEditedId = id;
  const next = mapBox(id, (b) => (b.kind === "text" ? { ...b, content } : b));
  if (id === get().pendingId) {
    const box = next.boxes.find((b) => b.id === id)!;
    if (isNoteEmpty({ v: 1, boxes: [box] })) return set({ doc: next });
    // 첫 글자 — 이제 상자다. 메모 기록에는 "상자가 없던 문서"를 남겨 되돌리면 상자째 사라진다
    undoStack.push(withoutPending(get().doc));
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    redoStack.length = 0;
    set({ pendingId: null });
    syncUndo();
  }
  commit(next, false);
}

/** 이미지 설명(한 줄, 200자). 글처럼 메모 기록에는 넣지 않는다 */
export function setCaption(id: string, caption: string) {
  commit(
    mapBox(id, (b) =>
      b.kind === "image" ? { ...b, caption: caption.replace(/\s+/g, " ").slice(0, CAPTION_MAX) } : b,
    ),
    false,
  );
}

// ── 이미지(스펙 4-4) ──────────────────────────────────
/**
 * 붙여넣기 자리: 편집 중인 빈 텍스트 상자가 있으면 그 자리(빈 곳 클릭 → Ctrl+V), 편집·선택 중인 상자가 있으면 그 아래,
 * 없으면 가장 아래 상자 아래.
 */
export function pastePlace(): { x: number; y: number } {
  const { editingId, selectedId, doc } = get();
  const cur = boxOf(editingId ?? selectedId ?? "");
  if (cur && cur.kind === "text" && editingId === cur.id && isNoteEmpty({ v: 1, boxes: [cur] }))
    return { x: cur.x, y: cur.y };
  if (cur) return { x: cur.x, y: snap(cur.y + (cur.h ?? 48) + BOX_GAP) };
  return positionBelow(doc);
}

/** 파일 드롭은 이미지와 Markdown만 받는다. Markdown은 한 드롭당 실행 취소 한 단계. */
export async function addDroppedFiles(files: File[], at: { x: number; y: number }) {
  const r = docRepo;
  const weekId = get().weekId;
  const generation = noteGeneration;
  const current = () =>
    !!r &&
    repo === r &&
    docRepo === r &&
    get().weekId === weekId &&
    (get().task !== null || useBoard.getState().weekId === weekId) &&
    noteGeneration === generation;
  if (!current()) return;
  const markdown = files.filter((f) => /\.(md|markdown)$/i.test(f.name));
  // 이미지 처리도 원래 대상 주/공간일 때만 시작한다.
  const images = files.filter((f) => !markdown.includes(f) && f.type.startsWith("image/"));
  for (const file of files.filter((f) => !markdown.includes(f) && !images.includes(f)))
    toast(STR.markdownDrop.failed(file.name, STR.markdownDrop.unsupported));
  if (markdown.length) {
    const { markdownToNote, MARKDOWN_MAX_BYTES, MARKDOWN_MAX_FILES } =
      await import("../../domain/markdownNote");
    if (!current()) return;
    if (markdown.length > MARKDOWN_MAX_FILES) {
      toast(STR.markdownDrop.limit);
      return;
    }
    const documents: PMNode[] = [];
    let excluded = false;
    for (const file of markdown) {
      try {
        if (file.size > MARKDOWN_MAX_BYTES) throw new Error(STR.markdownDrop.tooLarge);
        const bytes = await file.arrayBuffer();
        if (!current()) return;
        let raw: string;
        try {
          raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        } catch {
          throw new Error(STR.markdownDrop.encoding);
        }
        if (raw.includes("\0")) throw new Error(STR.markdownDrop.encoding);
        const result = markdownToNote(raw);
        if (!result.text.trim()) throw new Error(STR.markdownDrop.empty);
        documents.push(result.content);
        excluded ||= result.excluded;
      } catch (e) {
        if (!current()) return;
        toast(STR.markdownDrop.failed(file.name, e instanceof Error ? e.message : String(e)));
      }
    }
    if (!current()) return;
    if (documents.length) {
      const editing = get().editingId;
      if (editing) endEditing(editing);
      const doc = withoutPending(get().doc);
      const boxes: NoteBox[] = documents.map((content, i) => ({
        id: uuidv7(),
        kind: "text",
        x: snap(at.x + i * 24),
        y: snap(at.y + i * 24),
        w: BOX_DEFAULT_W,
        z: topZ(doc) + 1 + i,
        bg: null,
        content,
      }));
      commit({ ...doc, boxes: [...doc.boxes, ...boxes] }, true);
      set({ selectedId: boxes[0]!.id, editingId: null, pendingId: null });
      // 편집기의 정규화/그 뒤의 다른 상자 변경과 무관하게 이번에 만든 상자만 취소한다.
      const importedIds = new Set(boxes.map((b) => b.id));
      toast(STR.markdownDrop.done(boxes.length, excluded), {
        label: STR.toast.undo,
        run: () => {
          if (!current() || !get().doc.boxes.some((b) => importedIds.has(b.id))) return;
          commit(withoutBoxes(get().doc, importedIds), true);
          set({ selectedId: null, editingId: null, multi: [], ...EDGE_RESET });
        },
      });
    }
  }
  if (images.length && current()) await addImages(images, at);
}

/** 그림 파일들을 이미지 상자로(겹치지 않게 24px씩 비켜). 실패한 파일은 토스트로 알린다 */
export async function addImages(files: Blob[], at: { x: number; y: number }) {
  const r = docRepo;
  const images = files.filter((f) => f.type.startsWith("image/"));
  if (!r || !images.length) return;
  const weekId = get().weekId;
  // 편집 중이던 빈 텍스트 상자는 그 자리를 이미지에 내주고 사라진다
  const editing = get().editingId;
  if (editing) endEditing(editing);
  set({ busy: true });
  let n = 0;
  try {
    for (const f of images) {
      try {
        const img = await prepareImage(f);
        const asset = await r.addNoteAsset(weekId, img, img.thumb);
        if (docRepo !== r || get().weekId !== weekId) return;
        const doc = get().doc;
        const box: NoteBox = {
          id: uuidv7(),
          kind: "image",
          x: snap(at.x + n * 24),
          y: snap(at.y + n * 24),
          w: clampImageWidth(Math.min(IMAGE_FIRST_W, img.width)),
          z: topZ(doc) + 1,
          asset,
          caption: "",
        };
        loadedDoc = null; // 그림을 넣었으면 되돌려도 떠날 때 정리한다
        set({ assets: { ...get().assets, [asset]: metaOf(img) } });
        commit({ ...doc, boxes: [...doc.boxes, box] }, true);
        set({ selectedId: box.id, editingId: null });
        n++;
      } catch (e) {
        if (e instanceof ImageInputError) toast(e.message);
        else reportError(e);
      }
    }
  } finally {
    set({ busy: false });
  }
}

// ── 링크 카드(improve-1026-spec 10-1) ─────────────────
/** 링크 카드 넣기(붙여넣기·끌어다 놓기·[링크 넣기]) — 앱은 그 주소에 접속하지 않는다. 넣은 카드를 선택 */
export function addLinkBox(url: string, at: { x: number; y: number }, title = "", note = ""): string {
  const editing = get().editingId;
  if (editing) endEditing(editing); // 빈 곳의 커서 자리(대기 상자)는 카드에 자리를 내준다
  const doc = get().doc;
  const box = makeLinkBox(uuidv7(), url, { ...at, z: topZ(doc) + 1 }, title, note);
  commit({ ...doc, boxes: [...doc.boxes, box] }, true);
  set({ selectedId: box.id, editingId: null });
  return box.id;
}

/** 카드 제목·메모 고치기(한 번의 메모 기록) */
export function updateLinkText(id: string, title: string, note: string) {
  const b = boxOf(id);
  if (!b || b.kind !== "link") return;
  const next = cleanLinkText(b, title, note);
  if (next.title === b.title && next.note === b.note) return;
  commit(
    mapBox(id, (x) => (x.kind === "link" ? { ...x, ...next } : x)),
    true,
  );
}

/** 카드 썸네일 = 사용자가 고른 그림(이미지 상자와 같은 줄이기·저장) */
export async function setLinkThumb(id: string, file: Blob) {
  const r = docRepo;
  if (!r) return;
  const weekId = get().weekId;
  set({ busy: true });
  try {
    const img = await prepareImage(file);
    const asset = await r.addNoteAsset(weekId, img, img.thumb);
    if (docRepo !== r || get().weekId !== weekId) return;
    loadedDoc = null; // 그림을 넣었으면 되돌려도 떠날 때 정리한다
    set({ assets: { ...get().assets, [asset]: metaOf(img) } });
    commit(
      mapBox(id, (x) => (x.kind === "link" ? { ...x, asset } : x)),
      true,
    );
  } catch (e) {
    if (e instanceof ImageInputError) toast(e.message);
    else reportError(e);
  } finally {
    set({ busy: false });
  }
}

export function clearLinkThumb(id: string) {
  commit(
    mapBox(id, (x) => {
      if (x.kind !== "link") return x;
      const { asset: _gone, ...rest } = x; // eslint-disable-line @typescript-eslint/no-unused-vars
      return rest;
    }),
    true,
  );
}

/** 포인터 제스처가 읽기 시작한 문서인지 확인하는 세대. 주/일지 교체마다 달라진다. */
export const noteGestureGeneration = () => noteGeneration;

export function setEditing(id: string | null) {
  set(id ? { editingId: id, selectedId: null, multi: [], ...EDGE_RESET } : { editingId: null });
}

/** 편집 끝 — 빈 상자는 저절로 없앤다(빈 상자가 쌓이지 않게, 스펙 4-2) */
export function endEditing(id: string, select = false) {
  if (id === get().pendingId) return dropPending(id);
  const box = boxOf(id);
  if (box && isNoteEmpty({ v: 1, boxes: [box] })) {
    const doc = get().doc;
    // 방금 만든 빈 상자는 기록 없이 지운다(만들기 기록도 함께 되돌림)
    const prev = undoStack.at(-1);
    if (prev && !prev.boxes.some((b) => b.id === id)) {
      undoStack.pop();
      syncUndo();
    }
    commit(withoutBoxes(doc, new Set([id])), false);
    set({ editingId: null, selectedId: null });
    return;
  }
  set({
    editingId: get().editingId === id ? null : get().editingId,
    selectedId: select ? id : get().selectedId,
  });
}

export function selectBox(id: string | null) {
  set({
    selectedId: id,
    editingId: id ? null : get().editingId,
    edgeId: null,
    edgeLabelOpen: false,
    multi: [],
  });
}

// ── 여러 상자 함께(improve-1102v7 K7) ──────────────────
export function setMulti(ids: string[]) {
  const cur = get().multi;
  if (ids.length > 1 && ids.length === cur.length && ids.every((x, i) => x === cur[i])) return;
  set({
    multi: ids.length > 1 ? ids : [],
    selectedId: ids.length === 1 ? ids[0] : null,
    editingId: null,
    edgeId: null,
    edgeLabelOpen: false,
  });
}
export function clearMulti() {
  if (get().multi.length) set({ multi: [] });
}
/** Shift+누르기: 함께 고르기에 더하기/빼기(이미 하나 골라 둔 상자가 있으면 그것부터) */
export function toggleMulti(id: string) {
  const { multi, selectedId } = get();
  const base = multi.length ? multi : selectedId && selectedId !== id ? [selectedId] : [];
  setMulti(base.includes(id) ? base.filter((x) => x !== id) : [...base, id]);
}
const mapMany = (ids: string[], f: (b: NoteBox) => NoteBox): NoteDoc => {
  const doc = get().doc;
  const set_ = new Set(ids);
  return { ...doc, boxes: doc.boxes.map((b) => (set_.has(b.id) ? f(b) : b)) };
};
/** 함께 끄는 동안 — 시작 자리에서 dx·dy만큼 */
export function moveBoxesLive(origins: { id: string; x: number; y: number }[], dx: number, dy: number) {
  if (!origins.length) return;
  // 하나의 변화량을 제한/스냅해 경계에서도 객체 사이 간격을 보존한다.
  dx = Math.max(-Math.min(...origins.map((o) => o.x)), Math.round(dx / GRID) * GRID);
  dy = Math.max(-Math.min(...origins.map((o) => o.y)), Math.round(dy / GRID) * GRID);
  const at = new Map(origins.map((o) => [o.id, o]));
  set({
    doc: mapMany(
      origins.map((o) => o.id),
      (b) => {
        const o = at.get(b.id)!;
        return { ...b, x: o.x + dx, y: o.y + dy };
      },
    ),
  });
}
/** 방향키로 함께 조금씩(되돌리기 한 번) */
export function nudgeBoxes(ids: string[], dx: number, dy: number) {
  if (!ids.length) return;
  commit(
    mapMany(ids, (b) => ({ ...b, x: Math.max(0, snap(b.x + dx)), y: Math.max(0, snap(b.y + dy)) })),
    true,
  );
}
/** 함께 지우기 — 관계선도 함께, 되돌리기 한 번 */
export function deleteBoxes(ids: string[]) {
  const doc = get().doc;
  const set_ = new Set(ids.filter((id) => doc.boxes.some((b) => b.id === id)));
  if (!set_.size) return;
  commit(withoutBoxes(doc, set_), true);
  set({ editingId: null, selectedId: null, multi: [], ...EDGE_RESET });
  toast(STR.note.deletedMany(set_.size), { label: STR.toast.undo, run: () => undoNote() });
}

/** 끌기·크기 조절 같은 연속 동작: 시작할 때 문서를 기억해 두고, 끝날 때 바뀌었으면 한 번만 기록 */
export function beginGesture(): NoteDoc {
  return get().doc;
}
export function endGesture(before: NoteDoc) {
  if (before === get().doc) return;
  undoStack.push(withoutPending(before));
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  redoStack.length = 0;
  syncUndo();
  scheduleSave();
}

/** 끌기를 없던 일로(Esc·연결 모드에서 아무 데도 안 놓음) — 기록을 남기지 않는다 */
export function cancelGesture(before: NoteDoc) {
  if (before !== get().doc) set({ doc: before });
}

export function moveBoxLive(id: string, x: number, y: number) {
  set({ doc: mapBox(id, (b) => ({ ...b, x: snap(x), y: snap(y) })) });
}
/**
 * [이미지로 저장…]: 내보내기와 같은 저장 대화상자·규칙(.png·.webp만, 일지 파일·backups 거부 — CLAUDE.md 4-3).
 * 저장한 형식(WebP)과 다른 확장자를 고르면 그 형식으로 바꿔 쓴다.
 */
export async function saveImage(id: string) {
  const box = boxOf(id);
  const j = noteExportContext();
  const platform = useAppStore.getState().platform;
  if (!box || box.kind !== "image" || !j || !platform) return;
  if (!get().assets[box.asset]) return toast(STR.note.imageMissing);
  try {
    const img = await j.repo.getNoteAsset(box.asset);
    if (!img) return toast(STR.note.imageMissing);
    const settings = await j.repo.getSettings();
    let dir = settings.ui.lastExportDir;
    if (!dir || !(await platform.stat(dir)).isDir) {
      dir = platform.join(j.dataDir, "exports");
      await platform.ensureDir(dir);
    }
    const images = readingOrder(get().doc.boxes).filter((b) => b.kind === "image");
    // 저장은 PNG·JPG로(improve-v30 — WebP는 다른 프로그램에서 못 여는 경우가 많다). JPEG로 저장된 그림만 기본 .jpg
    const ext = img.mime === "image/jpeg" ? "jpg" : "png";
    const name = STR.note.imageFileName(get().weekId, images.findIndex((b) => b.id === id) + 1, ext);
    const path = await platform.pickSaveFile(STR.note.saveImageTitle, platform.join(dir, name), "photo");
    if (!path) return;
    const problem = exportPathProblem(path, j.dataDir, "photo");
    if (problem) return toast(problem);
    const bytes = await exportImageBytes(img.mime, img.data, /\.jpe?g$/i.test(path) ? "jpeg" : "png");
    await platform.writeExport(path, bytes);
    await j.repo.updateSettings({ ui: { lastExportDir: dirOf(path) } });
    toast(STR.note.imageSaved(baseName(path)));
  } catch (e) {
    if (e instanceof ImageInputError) toast(e.message);
    else reportError(e);
  }
}

export function resizeBoxLive(id: string, w: number) {
  set({
    doc: mapBox(id, (b) => ({
      ...b,
      w: b.kind === "image" ? clampImageWidth(w) : b.kind === "link" ? clampLinkWidth(w) : clampWidth(w),
    })),
  });
}

/** 방향키 이동(8px, Shift 32px) */
export function nudgeBox(id: string, dx: number, dy: number) {
  const b = boxOf(id);
  if (!b) return;
  commit(
    mapBox(id, (x) => ({ ...x, x: snap(b.x + dx), y: snap(b.y + dy) })),
    true,
  );
}

/** 화면에서 잰 높이 — 8px 넘게 달라졌을 때만 문서에 반영(저장은 하되 기록에는 넣지 않음) */
export function measureBox(id: string, h: number) {
  const b = boxOf(id);
  // 사용자 높이가 없는(글 상자의 예전 고정값 포함) 상자만 — 관계선이 상자 끝에 붙게 2px 넘게 달라지면 반영
  if (!b || boxFrameH(b) || Math.abs((b.h ?? 0) - h) < 2) return;
  set({ doc: mapBox(id, (x) => ({ ...x, h: Math.round(h) })) });
}

export function deleteBox(id: string) {
  const doc = get().doc;
  if (!doc.boxes.some((b) => b.id === id)) return;
  // 그 상자의 관계선도 함께 — 되돌리기 한 번에 둘 다(note-relation-spec 5-2)
  const lines = boxEdges(doc, id).length;
  commit(withoutBoxes(doc, new Set([id])), true);
  set({ editingId: null, selectedId: null, ...EDGE_RESET });
  toast(lines ? STR.note.deletedWithEdges(lines) : STR.note.deleted, {
    label: STR.toast.undo,
    run: () => undoNote(),
  });
}

export function duplicateBox(id: string) {
  const b = boxOf(id);
  if (!b) return;
  const doc = get().doc;
  const copy: NoteBox = { ...b, id: uuidv7(), x: snap(b.x + 24), y: snap(b.y + 24), z: topZ(doc) + 1 };
  commit({ ...doc, boxes: [...doc.boxes, copy] }, true);
  set({ selectedId: copy.id, editingId: null });
}

export function bringToFront(id: string) {
  const top = topZ(get().doc);
  commit(
    mapBox(id, (b) => ({ ...b, z: top + 1 })),
    true,
  );
}

export function sendToBack(id: string) {
  const bottom = get().doc.boxes.reduce((m, b) => Math.min(m, b.z), 0);
  commit(
    mapBox(id, (b) => ({ ...b, z: bottom - 1 })),
    true,
  );
}

export function setBoxBg(id: string, bg: NoteBg | null) {
  commit(
    mapBox(id, (b) => (b.kind === "text" ? { ...b, bg } : b)),
    true,
  );
}

// ── 메모 기록(실행 취소) ──────────────────────────────
export function undoNote() {
  const pending = get().pendingId;
  if (pending) dropPending(pending);
  const prev = undoStack.pop();
  if (!prev) return;
  redoStack.push(get().doc);
  set({ doc: prev, editingId: null, selectedId: null, ...EDGE_RESET });
  syncUndo();
  scheduleSave();
}

export function redoNote() {
  const pending = get().pendingId;
  if (pending) dropPending(pending);
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(get().doc);
  set({ doc: next, editingId: null, selectedId: null, ...EDGE_RESET });
  syncUndo();
  scheduleSave();
}

// ── 키보드 흐름·도크 ──────────────────────────────────
/** 메모로 가기(Alt+M·마지막 업무 칸 ↓): 마지막으로 고친 상자 끝, 없으면 읽는 순서 마지막 상자, 그것도 없으면 새 상자 */
export function focusNote() {
  // 오늘 뷰의 왼쪽 메모는 늘 펼쳐져 있다 — 아래 도크의 접힘 상태는 건드리지 않는다
  openDock();
  const texts = get().doc.boxes.filter((b) => b.kind === "text");
  const target = (lastEditedId && texts.find((b) => b.id === lastEditedId)) || readingOrder(texts).at(-1);
  if (target) requestFocus(target.id);
  else addBoxBelow();
}

/** 메모에서 보드로(Alt+M·Esc 두 번) */
export function leaveNote() {
  const { editingId } = get();
  if (editingId) endEditing(editingId);
  set({ selectedId: null, expanded: false, ...EDGE_RESET });
  focusStartCell();
}

/** 경계선으로 정한 높이 — 자동 높이를 끄고 고정 */
export function setDockHeight(h: number) {
  const height = Math.max(NOTE_DOCK_MIN, Math.round(h));
  set({ dockHeight: height, dockAuto: false });
  void repo?.updateSettings({ ui: { noteDockHeight: height, noteDockAuto: false } }).catch(() => undefined);
}

/** 보드 우선 자동 높이로 되돌리기(도크 머리·경계선 두 번 누르기) */
export function setDockAuto() {
  set({ dockAuto: true });
  void repo?.updateSettings({ ui: { noteDockAuto: true } }).catch(() => undefined);
}

/** 보드 칸에서 붙인 그림을 메모로(14절 F3 — 안내 토스트의 [메모에 붙이기]) */
export function pasteImagesFromBoard(files: Blob[]) {
  if (get().collapsed) setCollapsed(false);
  void addImages(files, positionBelow(get().doc));
}

export function setCollapsed(collapsed: boolean) {
  set({ collapsed, expanded: collapsed ? false : get().expanded });
  void repo?.updateSettings({ ui: { noteDockCollapsed: collapsed } }).catch(() => undefined);
}

// ── 줌·미니맵(improve-1026-spec 11절) ─────────────────
let zoomAnchor: { x: number; y: number } | null = null;
let zoomSaveTimer: ReturnType<typeof setTimeout> | null = null;

/** 배율 바꾸기. at = 보이는 영역 안에서 그대로 둘 점(커서) — 없으면 가운데 */
export function setZoom(z: number, at?: { x: number; y: number }) {
  const zoom = clampZoom(z);
  if (zoom === get().zoom) return;
  zoomAnchor = at ?? null;
  set({ zoom });
  // 휠은 잇달아 오므로 멈춘 뒤 한 번만 저장
  if (zoomSaveTimer) clearTimeout(zoomSaveTimer);
  zoomSaveTimer = setTimeout(() => {
    void repo?.updateSettings({ ui: { noteZoom: get().zoom } }).catch(() => undefined);
  }, 400);
}

/** 판이 배율을 그린 직후 한 번 꺼내 쓴다 */
export function takeZoomAnchor() {
  const a = zoomAnchor;
  zoomAnchor = null;
  return a;
}

export const zoomStep = (dir: 1 | -1) => setZoom(stepZoom(get().zoom, dir));

export function requestFit() {
  set({ fitRequest: get().fitRequest + 1 });
}

export function setMinimap(minimap: boolean) {
  set({ minimap });
  void repo?.updateSettings({ ui: { noteMinimap: minimap } }).catch(() => undefined);
}

export function setExpanded(expanded: boolean) {
  set({ expanded, collapsed: expanded ? false : get().collapsed });
}

// ── 관계선(note-relation-spec) ─────────────────────────
const edgeOf = (id: string) => edgesOf(get().doc).find((e) => e.id === id);
/** 이을 수 있는 상자(대기 상자 빼고) */
const linkable = (id: string | null) => !!id && id !== get().pendingId && !!boxOf(id);

/** 선 선택(상자 선택은 풀고, 돌아갈 상자를 기억) */
export function selectEdge(id: string | null, origin?: string | null) {
  const editing = get().editingId;
  if (editing) endEditing(editing);
  if (!id) return set({ edgeId: null, edgeLabelOpen: false });
  const e = edgeOf(id);
  if (!e) return;
  set({
    edgeId: id,
    edgeOrigin: origin ?? get().selectedId ?? e.from,
    selectedId: null,
    editingId: null,
    edgeLabelOpen: false,
    linking: null,
  });
}

/** 두 상자 잇기(2-1·2-2): 같은 쌍이 있으면 그 선을 선택하고 알린다. 새 선 = →·실선·이름표 없음, 바로 선택 */
export function connect(from: string, to: string) {
  set({ linking: null });
  if (from === to || !linkable(from) || !linkable(to)) return;
  const doc = get().doc;
  const same = findEdge(doc, from, to);
  if (same) {
    selectEdge(same.id, from);
    toast(STR.note.edgeExists);
    return;
  }
  const e: NoteEdge = { id: uuidv7(), from, to, dir: "one", dash: false, label: "" };
  commit(withEdges(doc, [...edgesOf(doc), e]), true);
  selectEdge(e.id, from);
}

export function updateEdge(id: string, patch: Partial<Pick<NoteEdge, "dir" | "dash" | "label">>) {
  const e = edgeOf(id);
  if (!e) return;
  const next: NoteEdge = {
    ...e,
    ...patch,
    ...(patch.label !== undefined ? { label: cleanEdgeLabel(patch.label) } : {}),
  };
  if (next.dir === e.dir && next.dash === e.dash && next.label === e.label) return;
  const doc = get().doc;
  commit(
    withEdges(
      doc,
      edgesOf(doc).map((x) => (x.id === id ? next : x)),
    ),
    true,
  );
}

export const setEdgeDir = (id: string, dir: EdgeDir) => updateEdge(id, { dir });

/** 방향 바꾸기(출발·도착 맞바꿈) */
export function reverseEdge(id: string) {
  const e = edgeOf(id);
  if (!e) return;
  const doc = get().doc;
  commit(
    withEdges(
      doc,
      edgesOf(doc).map((x) => (x.id === id ? { ...x, from: e.to, to: e.from } : x)),
    ),
    true,
  );
}

/** 선 해제(하나 또는 여러 개) — 확인 없이, 토스트 [되돌리기] */
export function removeEdges(ids: string[]) {
  const doc = get().doc;
  const gone = new Set(ids);
  const kept = edgesOf(doc).filter((e) => !gone.has(e.id));
  const n = edgesOf(doc).length - kept.length;
  if (!n) return;
  commit(withEdges(doc, kept), true);
  const origin = get().edgeOrigin;
  const back = get().edgeId && gone.has(get().edgeId!) ? origin : null;
  set({ edgeId: null, edgeLabelOpen: false, edgeHover: null });
  if (back && boxOf(back)) set({ selectedId: back });
  toast(n === 1 ? STR.note.edgeRemoved : STR.note.edgesRemoved(n), {
    label: STR.toast.undo,
    run: () => undoNote(),
  });
}

/** 상자의 관계선 모두 해제 */
export const removeBoxEdges = (boxId: string) => removeEdges(boxEdges(get().doc, boxId).map((e) => e.id));

export function setEdgeLabelOpen(edgeLabelOpen: boolean) {
  set({ edgeLabelOpen });
}

export function setEdgeHover(edgeHover: string | null) {
  if (get().edgeHover !== edgeHover) set({ edgeHover });
}

/** 선 선택 → 원래 상자 선택으로(Esc) */
export function backToOrigin() {
  const origin = get().edgeOrigin;
  set({ edgeId: null, edgeLabelOpen: false });
  if (origin && boxOf(origin)) selectBox(origin);
}

/** Shift+L: 이 상자의 선을 차례로 선택(지금 선 다음) */
export function cycleBoxEdges(boxId: string) {
  const list = boxEdges(get().doc, boxId);
  if (!list.length) {
    toast(STR.note.edgeNone);
    return;
  }
  const cur = list.findIndex((e) => e.id === get().edgeId);
  selectEdge(list[(cur + 1) % list.length]!.id, boxId);
}

// 잇기(연결점 끌기·L)
export function startLinking(from: string, mode: "drag" | "keys") {
  if (!linkable(from)) return;
  if (!get().showEdges) set({ showEdges: true });
  set({ linking: { from, mode, target: null, pointer: null }, edgeId: null, edgeLabelOpen: false });
}

export function setLinkTarget(target: string | null, pointer?: { x: number; y: number } | null) {
  const l = get().linking;
  if (!l) return;
  const t = target && target !== l.from && linkable(target) ? target : null;
  set({ linking: { ...l, target: t, pointer: pointer === undefined ? l.pointer : pointer } });
}

/** 잇기 끝: 고른 상자가 있으면 잇고, 없으면 취소 */
export function finishLinking() {
  const l = get().linking;
  if (!l) return;
  if (l.target) connect(l.from, l.target);
  else cancelLinking();
}

export function cancelLinking() {
  const l = get().linking;
  set({ linking: null });
  // 키보드로 시작했으면 그 상자 선택으로 돌아간다(포커스가 판에 남게)
  if (l?.mode === "keys" && boxOf(l.from)) set({ selectedId: l.from });
}

export function setShowEdges(showEdges: boolean) {
  set({ showEdges, ...(showEdges ? {} : EDGE_RESET) });
}

/** Date-independent task owner, using the same canvas/store engine in its own window. */
export async function initTaskNote(r: NoteRepository, task: TaskNoteOwner) {
  detachNote();
  repo = r;
  docRepo = r;
  const generation = noteGeneration;
  const [{ doc }, rows] = await Promise.all([r.getWeekNote(""), r.getNoteAssetMeta("")]);
  if (repo !== r || generation !== noteGeneration) return;
  loadedDoc = null;
  savedDoc = doc;
  set({
    task,
    weekId: "",
    doc,
    assets: Object.fromEntries(rows.map(({ id, ...a }) => [id, a])),
    expanded: false,
    collapsed: false,
    zoom: 1,
    legacy: false,
  });
}
export function importBoardObjects(incoming: NoteDoc) {
  const doc = get().doc,
    z = topZ(doc);
  // Keep imported geometry/empty edge lists identical to their persisted representation.
  // Otherwise link refresh can make an unchanged document appear dirty after a flush.
  const next = parseNoteDoc(
    JSON.stringify({
      ...doc,
      boxes: [...doc.boxes, ...incoming.boxes.map((b, i) => ({ ...b, z: z + i + 1 }))],
      edges: [...(doc.edges ?? []), ...(incoming.edges ?? [])],
    }),
  );
  commit(next, true);
  setMulti(incoming.boxes.map((b) => b.id));
}
export async function refreshBoardAssetMeta() {
  const r = docRepo;
  if (!r) return;
  const rows = await r.getNoteAssetMeta(get().weekId);
  if (docRepo !== r) return;
  set({ assets: Object.fromEntries(rows.map(({ id, ...a }) => [id, a])) });
}
export function noteExportContext() {
  const r = noteRepo();
  const task = get().task;
  const j = useAppStore.getState().journal;
  return r && (task || j.state === "ready")
    ? { repo: r, dataDir: task?.dataDir ?? (j.state === "ready" ? j.dataDir : "") }
    : null;
}

/** Async board operations must remain bound to the document/workspace they started in. */
export function captureNoteScope() {
  const r = docRepo,
    generation = noteGeneration;
  return () => docRepo === r && r !== null && noteGeneration === generation;
}

export function setWidgetConfig(id: string, config: LiveWidgetConfig) {
  if (!get().task) return;
  commit(
    mapBox(id, (b) => (b.kind === "text" && b.widget ? { ...b, widget: config } : b)),
    true,
  );
}
export function resizeWidgetLive(id: string, height: number) {
  set({
    doc: mapBox(id, (b) =>
      b.kind === "text" && b.widget ? { ...b, h: Math.max(160, Math.min(1200, Math.round(height))) } : b,
    ),
  });
}

export function resizeFrameLive(id: string, x: number, y: number, w: number, h: number, vertical = true) {
  set({
    doc: mapBox(id, (b) => {
      // 글 상자(위젯 제외): 옆면 손잡이는 너비만(높이 고정 안 함), 위·아래·모서리로 정한 높이만 쓴다 — improve-v27 9절
      if (b.kind === "text" && !b.widget && !vertical)
        return { ...b, x: snap(x), y: snap(y), w: clampWidth(w) };
      const height = Math.max(b.kind === "text" && b.widget ? 160 : 80, Math.min(1200, Math.round(h)));
      return {
        ...b,
        x: snap(x),
        y: snap(y),
        w: b.kind === "image" ? clampImageWidth(w) : b.kind === "link" ? clampLinkWidth(w) : clampWidth(w),
        frameH: height,
        h: height,
        ...(b.kind === "text" && !b.widget ? { heightSet: true } : {}),
      };
    }),
  });
}

/** 글 상자 ⋯ [높이를 글에 맞춤] — 사용자 높이를 지운다(되돌리기 기록에 들어감) */
export function fitBoxHeight(id: string) {
  const b = boxOf(id);
  if (!b || b.kind !== "text" || b.widget || !b.heightSet) return;
  commit(
    mapBox(id, (x) => {
      const rest = { ...x } as typeof x & { heightSet?: boolean };
      delete rest.frameH;
      delete rest.heightSet;
      return rest;
    }),
    true,
  );
}
