// 이미지 상자(weekly-note-spec 4-4): 그림은 일지 파일 안(note_asset), 표시는 data: 주소.
// 그림을 끌면 이동, 선택된 그림을 한 번 더 누르면 크게 보기, 오른쪽 아래 손잡이 = 크기(비율 유지), 아래 한 줄 설명.
import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { ImageBox } from "../../domain/note";
import { STR } from "../../shared/strings";
import { onSelectedBoxKey, startBoxDrag, useBoxFrame } from "./boxShared";
import { FullImageCanvas, NoteImageCanvas } from "./noteImage";
import { useImageZoom } from "./useImageZoom";
import {
  noteRepo,
  bringToFront,
  deleteBox,
  duplicateBox,
  saveImage,
  selectBox,
  sendToBack,
  setCaption,
  useNote,
} from "./noteStore";
import { LinkStrip } from "./LinkStrip";
import { LinkMenuItems } from "./LinkPicker";
import { EdgeKnobs, EdgeMenuItems } from "./EdgeBoxParts";
import { useEdgeCount } from "./edgeHooks";
import styles from "./Note.module.css";

export function ImageBoxView({
  box,
  selected,
  onPreview,
}: {
  box: ImageBox;
  selected: boolean;
  onPreview(): void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLInputElement>(null);
  const img = useNote((s) => s.assets[box.asset]);
  const zoom = useNote((s) => s.zoom);
  const [menuOpen, setMenuOpen] = useState(false);
  /** 우클릭으로 연 메뉴의 자리(상자 안 좌표, 배율 전) — ⋯로 열면 null(오른쪽 위) */
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  // 메뉴 밖을 누르거나 Esc면 닫기(우클릭 메뉴는 ⋯ 단추를 다시 누를 일이 없으므로)
  useEffect(() => {
    if (!menuOpen) return;
    const away = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [menuOpen]);
  /**
   * 우클릭 = 앱 메뉴(hotfix 1.57.1). 판의 그림은 표시용 작은 사본(긴 변 800)이라 브라우저 기본 메뉴의 "이미지 다운로드"는
   * 저해상도 사본을 저장했다 — 대신 같은 메뉴를 그 자리에 띄워 [이미지로 저장…](원본)을 쓰게 한다.
   */
  const openContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    selectBox(box.id);
    const r = wrapRef.current?.getBoundingClientRect();
    const k = r && wrapRef.current!.offsetWidth ? r.width / wrapRef.current!.offsetWidth : 1;
    setMenuAt(r ? { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k } : null);
    setMenuOpen(true);
  };
  const pulse = useNote((s) => s.pulseId === box.id);
  const edges = useEdgeCount(box.id);
  useBoxFrame(wrapRef, box.id, selected);

  const editCaption = () => {
    setMenuOpen(false);
    captionRef.current?.focus();
  };
  const run = (f: () => unknown) => () => {
    setMenuOpen(false);
    void f();
  };

  return (
    <div
      ref={wrapRef}
      className={[
        styles.box,
        styles.imageBox,
        selected ? styles.selected : "",
        box.refs ? styles.hasStrip : "",
        pulse ? styles.pulse : "",
      ].join(" ")}
      style={{ left: box.x, top: box.y, width: box.w, zIndex: menuOpen ? 100000 : box.z + 1 }}
      tabIndex={-1}
      role="group"
      aria-label={edges ? `${STR.note.imageAria} · ${STR.note.edgeCount(edges)}` : STR.note.imageAria}
      data-testid="note-image"
      data-box-id={box.id}
      onPointerDown={(e) => {
        e.stopPropagation(); // 판의 새 상자 만들기로 가지 않게
        if (e.target === e.currentTarget) selectBox(box.id);
      }}
      onKeyDown={(e) => onSelectedBoxKey(e, box.id, editCaption)}
      onContextMenu={(e) => {
        // 설명 칸은 글 편집 메뉴(복사·붙여넣기) 그대로
        if ((e.target as HTMLElement).closest("input")) return;
        openContextMenu(e);
      }}
    >
      <button
        type="button"
        className={styles.grip}
        aria-label={STR.note.grip}
        title={STR.note.grip}
        tabIndex={-1}
        onPointerDown={(e) => startBoxDrag(e, box, "move")}
      />
      <button
        type="button"
        className={styles.menuButton}
        aria-label={STR.note.menu}
        title={STR.note.menu}
        aria-expanded={menuOpen}
        tabIndex={-1}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => {
          setMenuAt(null);
          setMenuOpen((o) => !o);
        }}
      >
        ⋯
      </button>
      {menuOpen && (
        <div
          className={styles.menu}
          role="menu"
          data-testid="note-image-menu"
          style={menuAt ? { left: menuAt.x, top: menuAt.y, right: "auto" } : undefined}
          onPointerDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          <button type="button" role="menuitem" onClick={run(onPreview)}>
            {STR.note.preview}
          </button>
          <button type="button" role="menuitem" onClick={editCaption}>
            {STR.note.editCaption}
          </button>
          <button type="button" role="menuitem" onClick={run(() => saveImage(box.id))}>
            {STR.note.saveImage}
          </button>
          <button type="button" role="menuitem" onClick={run(() => duplicateBox(box.id))}>
            {STR.note.duplicate}
          </button>
          <button type="button" role="menuitem" onClick={run(() => bringToFront(box.id))}>
            {STR.note.front}
          </button>
          <button type="button" role="menuitem" onClick={run(() => sendToBack(box.id))}>
            {STR.note.back}
          </button>
          <LinkMenuItems box={box} close={() => setMenuOpen(false)} />
          <EdgeMenuItems boxId={box.id} close={() => setMenuOpen(false)} />
          <button
            type="button"
            role="menuitem"
            className={styles.danger}
            onClick={run(() => deleteBox(box.id))}
          >
            {STR.note.delete}
          </button>
        </div>
      )}
      {!!box.refs?.length && <LinkStrip boxId={box.id} refs={box.refs} />}
      {img ? (
        <NoteImageCanvas
          className={styles.image}
          repo={noteRepo()}
          assetId={box.asset}
          label={STR.note.imageAlt(box.caption)}
          width={img.width}
          height={img.height}
          shownWidth={box.w * zoom}
          data-mime={img.mime}
          onPointerDown={(e) => {
            const wasSelected = selected;
            selectBox(box.id);
            startBoxDrag(e, box, "move", () => wasSelected && onPreview());
          }}
        />
      ) : (
        <div className={styles.imageMissing}>{STR.note.imageMissing}</div>
      )}
      <input
        ref={captionRef}
        className={`${styles.caption} ${box.caption ? styles.captionFilled : ""}`}
        value={box.caption}
        placeholder={STR.note.captionPlaceholder}
        aria-label={STR.note.caption}
        maxLength={200}
        onPointerDown={(e) => e.stopPropagation()}
        onChange={(e) => setCaption(box.id, e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            selectBox(box.id);
            wrapRef.current?.focus();
          }
        }}
      />
      <button
        type="button"
        className={styles.resizeCorner}
        aria-label={STR.note.imageResize}
        title={STR.note.imageResize}
        tabIndex={-1}
        onPointerDown={(e) => startBoxDrag(e, box, "resize")}
      />
      <EdgeKnobs boxId={box.id} />
    </div>
  );
}

/** 크게 보기(improve-v29-spec 2절): 처음엔 화면에 다 들어오는 크기, 확대·축소(+/-·Ctrl+휠·두 손가락·두 번 누르기)·
 * 이동(끌기·휠·화살표), Esc·바깥 누르기로 닫기.
 * 1.24.2: 네이티브 <dialog>.showModal()로 브라우저 최상위 레이어(top layer)에 띄운다 — 부모의 z-index·쌓임 맥락과
 * 상관없이 앱 전체 위에 오고, 나머지 화면은 inert(누르기·초점·화면 읽기 차단). 뒤에 더해지는 기능의 z-index가
 * 아무리 커도 이 위로 올라오지 못한다. 키 입력은 창 밖(전역 단축키)으로 새지 않게 여기서 멈춘다. */
export function ImagePreview({ box, onClose }: { box: ImageBox; onClose(): void }) {
  const img = useNote((s) => s.assets[box.asset]);
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const ready = !!img;
  const bodyRef = useRef<HTMLDivElement>(null);
  const zoom = useImageZoom(bodyRef, img ? img.width : 1, img ? img.height : 1);
  const zoomKeyRef = useRef(zoom.onKey);
  useEffect(() => {
    zoomKeyRef.current = zoom.onKey;
  });
  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    const prev = document.activeElement as HTMLElement | null;
    if (!dlg.open) dlg.showModal();
    closeRef.current?.focus();
    const cancel = (e: Event) => {
      e.preventDefault();
      onCloseRef.current();
    };
    const key = (e: KeyboardEvent) => {
      e.stopPropagation(); // 전역 단축키(주 이동·뷰 전환 등)가 뒤 화면을 바꾸지 않게
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (zoomKeyRef.current(e)) e.preventDefault();
    };
    dlg.addEventListener("cancel", cancel);
    dlg.addEventListener("keydown", key);
    return () => {
      dlg.removeEventListener("cancel", cancel);
      dlg.removeEventListener("keydown", key);
      if (dlg.open) dlg.close();
      prev?.focus();
    };
  }, [ready]);
  if (!img) return null;
  const N = STR.note;
  return (
    <dialog
      ref={ref}
      className={styles.preview}
      aria-label={N.previewTitle}
      data-testid="note-image-preview"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={styles.previewBar}>
        <span className={styles.previewCaption}>{box.caption || N.previewTitle}</span>
        <div className={styles.previewTools} role="group">
          <button
            type="button"
            className={styles.headButton}
            title={N.previewOut}
            aria-label={N.previewOut}
            onClick={zoom.out}
            data-testid="preview-zoom-out"
          >
            −
          </button>
          <span className={styles.previewLevel} data-testid="preview-zoom-level" aria-live="polite">
            {N.previewLevel(Math.round(zoom.view.scale * 100))}
          </span>
          <button
            type="button"
            className={styles.headButton}
            title={N.previewIn}
            aria-label={N.previewIn}
            onClick={zoom.in}
            data-testid="preview-zoom-in"
          >
            +
          </button>
          <button
            type="button"
            className={styles.headButton}
            title={N.previewFit}
            aria-pressed={zoom.fitted}
            onClick={zoom.fit}
            data-testid="preview-zoom-fit"
          >
            {N.previewFitLabel}
          </button>
          <button
            type="button"
            className={styles.headButton}
            title={N.previewActual}
            onClick={zoom.actual}
            data-testid="preview-zoom-actual"
          >
            {N.previewActualLabel}
          </button>
          <button ref={closeRef} type="button" className={styles.headButton} onClick={onClose}>
            {N.close}
          </button>
        </div>
      </div>
      <div
        ref={bodyRef}
        className={`${styles.previewBody} ${zoom.pannable ? styles.previewPannable : ""} ${zoom.dragging ? styles.previewDragging : ""}`}
        data-testid="note-image-preview-body"
        {...zoom.handlers(onClose)}
      >
        <FullImageCanvas
          repo={noteRepo()}
          assetId={box.asset}
          label={N.imageAlt(box.caption)}
          width={img.width}
          height={img.height}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            transformOrigin: "0 0",
            transform: `translate(${zoom.view.x}px, ${zoom.view.y}px) scale(${zoom.view.scale})`,
            visibility: zoom.measured ? "visible" : "hidden",
          }}
        />
      </div>
    </dialog>
  );
}
