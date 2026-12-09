// 메모 상자 ⋯ 메뉴 + 우클릭 메뉴(improve-v30-spec 3절) — 글·링크·그림 상자 공통.
// ⋯로 열면 상자 오른쪽 위, 우클릭이면 누른 자리. 메뉴 밖 누르기·Esc로 닫는다.
import { useEffect, useState, type CSSProperties, type MouseEvent, type RefObject } from "react";
import { selectBox } from "./noteStore";

export function useBoxMenu(wrapRef: RefObject<HTMLDivElement | null>, boxId: string) {
  const [open, setOpen] = useState(false);
  /** 우클릭으로 연 자리(상자 안 좌표, 배율 전) — ⋯로 열면 null */
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open, wrapRef]);
  return {
    open,
    setOpen,
    /** ⋯ 단추 */
    toggle() {
      setAt(null);
      setOpen((o) => !o);
    },
    /** 우클릭 = 같은 메뉴를 누른 자리에 */
    onContextMenu(e: MouseEvent<HTMLDivElement>) {
      e.preventDefault();
      e.stopPropagation();
      selectBox(boxId);
      const el = wrapRef.current;
      const r = el?.getBoundingClientRect();
      const k = r && el!.offsetWidth ? r.width / el!.offsetWidth : 1;
      setAt(r ? { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k } : null);
      setOpen(true);
    },
    /** 메뉴 상자 자리 */
    style: (at ? { left: at.x, top: at.y, right: "auto" } : undefined) as CSSProperties | undefined,
  };
}
