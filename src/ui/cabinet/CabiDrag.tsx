import { captureNoteScope } from "../note/noteStore";
import { CABI_DRAG_PREFIX } from "./cabiDragFormat";
import { useState, useRef, type DragEvent } from "react";
import { IconGrip, IconGripCopy } from "../common/icons";
import { reportError } from "../board/boardStore";
import { flushNote, useNote } from "../note/noteStore";
import { cabiCall, registerCabiDrag } from "./cabiService";
import type { CabiReference } from "../../domain/cabi";
import { CABI } from "../../shared/cabiStrings";
import styles from "./Cabi.module.css";
export function CabiDragGrip({
  reference,
  boxId,
  onStart,
  onEnd,
  className,
}: {
  reference?: CabiReference;
  boxId?: string;
  /** 같은 창 안에서 끌기 시작·끝을 알아야 할 때(Cabinet 업무 묶음에 노트 놓기 — improve-v26-spec 2절) */
  onStart?: () => void;
  onEnd?: () => void;
  /** 단추 모양 바꾸기(Cabi.NET 줄 끝 묶음 — improve-v26-spec 5절) */
  className?: string;
}) {
  const [ready, setReady] = useState(false);
  const activeToken = useRef<string | null>(null);
  const start = (e: DragEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const token = crypto.randomUUID();
    activeToken.current = token;
    onStart?.();
    e.dataTransfer.effectAllowed = onStart ? "copyMove" : "copy"; // 업무노트 = 다른 곳에 놓기(copy)·순서(move)
    e.dataTransfer.setData("text/plain", CABI_DRAG_PREFIX + token);
    const register = async () => {
      const current = captureNoteScope();
      if (reference) {
        await cabiCall("dragResource", token, reference);
        return;
      }
      const s = useNote.getState();
      const ids =
        s.multi.length > 1 && boxId && s.multi.includes(boxId)
          ? s.multi
          : boxId
            ? [boxId]
            : s.selectedId
              ? [s.selectedId]
              : [];
      await flushNote(true, true);
      if (!current()) throw new Error(CABI.disconnected);
      await registerCabiDrag(
        token,
        s.task ? { kind: "task", categoryId: s.task.categoryId } : { kind: "week", weekId: s.weekId },
        s.doc,
        ids,
      );
    };
    void register().catch(reportError);
  };
  return (
    <button
      type="button"
      draggable
      onPointerDown={(e) => {
        e.stopPropagation();
        setReady(true);
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onDragStart={start}
      onDragEnd={() => {
        setReady(false);
        onEnd?.();
        void cabiCall("dragEnd", activeToken.current).catch(() => undefined);
      }}
      className={className ?? `${styles.icon} ${styles.copyGrip}`}
      data-testid={reference ? "cabi-drag-grip" : "cabi-copy-grip"}
      title={reference ? CABI.dragResource : CABI.dragCopy}
      aria-label={reference ? CABI.dragResource : CABI.dragCopy}
      aria-pressed={ready}
    >
      {reference ? <IconGrip /> : <IconGripCopy />}
    </button>
  );
}
export function BoardCopyHandles() {
  const { doc, selectedId, multi } = useNote();
  return (
    <>
      {doc.boxes
        .filter((b) => b.id === selectedId || multi.includes(b.id))
        .map((b) => (
          <span
            key={b.id}
            style={{ position: "absolute", left: b.x + b.w - 37, top: Math.max(0, b.y - 38), zIndex: 10000 }}
          >
            <CabiDragGrip boxId={b.id} />
          </span>
        ))}
    </>
  );
}
