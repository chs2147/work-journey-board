// 그림 크게 보기 확대·축소·이동(improve-v29-spec 2절). 계산은 domain/imageView(순수 함수), 여기는 입력만.
// - 휠 = 이동(가로·세로), Ctrl/⌘+휠·트랙패드 두 손가락 벌리기 = 누른 자리 기준 확대·축소
// - 끌기 = 이동, 두 손가락(터치) = 확대·축소, 두 번 누르기 = 맞춤 ↔ 원본 크기
// - 키: + / - 확대·축소, 0 맞춤, 1 원본 크기, 화살표 이동
// - 그림 밖 빈 곳을 끌지 않고 누르면 닫기(예전과 같음)
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";
import {
  canPan,
  clampView,
  fitScale,
  fitView,
  panBy,
  VIEW_STEP,
  zoomAt,
  type ImageView,
} from "../../domain/imageView";

const ARROW = 60;

export function useImageZoom(bodyRef: RefObject<HTMLDivElement | null>, w: number, h: number) {
  const [size, setSize] = useState({ vw: 0, vh: 0 });
  const [view, setView] = useState<ImageView>({ scale: 1, x: 0, y: 0 });
  const [fitted, setFitted] = useState(true);
  const [dragging, setDragging] = useState(false);
  const viewRef = useRef(view);
  const sizeRef = useRef(size);
  const fittedRef = useRef(fitted);
  // 이벤트 처리기가 늘 최신 값을 보도록(그리기 뒤에 맞춘다)
  useLayoutEffect(() => {
    viewRef.current = view;
    sizeRef.current = size;
    fittedRef.current = fitted;
  });

  // 화면 칸 크기 — 창 크기가 바뀌면 맞춤 상태는 다시 맞추고, 아니면 자리만 바로잡는다
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const measure = () => {
      const vw = el.clientWidth,
        vh = el.clientHeight;
      setSize({ vw, vh });
      setView((v) =>
        fittedRef.current || !sizeRef.current.vw ? fitView(w, h, vw, vh) : clampView(v, w, h, vw, vh),
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bodyRef, w, h]);

  const apply = useCallback((next: ImageView, isFit = false) => {
    setView(next);
    setFitted(isFit);
  }, []);
  const center = () => ({ px: sizeRef.current.vw / 2, py: sizeRef.current.vh / 2 });
  const zoomTo = useCallback(
    (scale: number, px?: number, py?: number) => {
      const { vw, vh } = sizeRef.current;
      const c = { px: px ?? vw / 2, py: py ?? vh / 2 };
      const next = zoomAt(viewRef.current, scale, c.px, c.py, w, h, vw, vh);
      apply(next, Math.abs(next.scale - fitScale(w, h, vw, vh)) < 1e-6);
    },
    [w, h, apply],
  );
  const fit = useCallback(() => {
    const { vw, vh } = sizeRef.current;
    apply(fitView(w, h, vw, vh), true);
  }, [w, h, apply]);
  const actual = useCallback(() => {
    const { px, py } = center();
    // 맞춤에서 원본 크기로 갈 때는 그림 맨 위·가운데부터(긴 스크롤 캡처는 위에서부터 읽는다)
    if (fittedRef.current) zoomTo(1, px, Math.max(0, viewRef.current.y));
    else zoomTo(1, px, py);
  }, [zoomTo]);
  const zin = useCallback(() => zoomTo(viewRef.current.scale * VIEW_STEP), [zoomTo]);
  const zout = useCallback(() => zoomTo(viewRef.current.scale / VIEW_STEP), [zoomTo]);
  const pan = useCallback(
    (dx: number, dy: number) => {
      const { vw, vh } = sizeRef.current;
      setView((v) => panBy(v, dx, dy, w, h, vw, vh));
    },
    [w, h],
  );

  // 휠은 기본 동작(페이지 스크롤·브라우저 확대)을 막아야 해서 passive가 아닌 수신기로
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        zoomTo(
          viewRef.current.scale * Math.exp(-e.deltaY * unit * 0.0015),
          e.clientX - r.left,
          e.clientY - r.top,
        );
      } else if (e.shiftKey && !e.deltaX) pan(-e.deltaY * unit, 0);
      else pan(-e.deltaX * unit, -e.deltaY * unit);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [bodyRef, zoomTo, pan]);

  // 끌기·두 손가락
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; onImage: boolean; pinch: number | null; lastTap: number }>({
    moved: false,
    onImage: false,
    pinch: null,
    lastTap: 0,
  });
  const local = (e: { clientX: number; clientY: number }) => {
    const r = bodyRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onImage = (p: { x: number; y: number }) => {
    const v = viewRef.current;
    return p.x >= v.x && p.y >= v.y && p.x <= v.x + w * v.scale && p.y <= v.y + h * v.scale;
  };

  const handlers = (onClose: () => void) => ({
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (e.button !== 0) return;
      const p = local(e);
      pointers.current.set(e.pointerId, p);
      e.currentTarget.setPointerCapture(e.pointerId);
      if (pointers.current.size === 1)
        gesture.current = { ...gesture.current, moved: false, onImage: onImage(p), pinch: null };
      else {
        const [a, b] = [...pointers.current.values()];
        gesture.current.pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        gesture.current.moved = true;
      }
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const prev = pointers.current.get(e.pointerId);
      if (!prev) return;
      const p = local(e);
      pointers.current.set(e.pointerId, p);
      if (pointers.current.size >= 2 && gesture.current.pinch) {
        const [a, b] = [...pointers.current.values()];
        const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        zoomTo(viewRef.current.scale * (d / gesture.current.pinch), (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
        gesture.current.pinch = d;
        return;
      }
      const dx = p.x - prev.x,
        dy = p.y - prev.y;
      if (!gesture.current.moved && Math.hypot(dx, dy) < 3) {
        pointers.current.set(e.pointerId, prev); // 작은 떨림은 누르기로
        return;
      }
      gesture.current.moved = true;
      setDragging(true);
      pan(dx, dy);
    },
    onPointerUp(e: PointerEvent<HTMLDivElement>) {
      const had = pointers.current.delete(e.pointerId);
      if (pointers.current.size) return;
      setDragging(false);
      if (!had || gesture.current.moved) return;
      const p = local(e);
      const now = Date.now();
      if (gesture.current.onImage) {
        // 그림을 두 번 누르기 = 맞춤 ↔ 원본 크기(맞춤이 원본이면 2배)
        if (now - gesture.current.lastTap < 350) {
          gesture.current.lastTap = 0;
          if (fittedRef.current) zoomTo(viewRef.current.scale >= 1 ? viewRef.current.scale * 2 : 1, p.x, p.y);
          else fit();
        } else gesture.current.lastTap = now;
        return;
      }
      onClose(); // 그림 밖 빈 곳 누르기 = 닫기
    },
    onPointerCancel(e: PointerEvent<HTMLDivElement>) {
      pointers.current.delete(e.pointerId);
      if (!pointers.current.size) setDragging(false);
    },
  });

  /** 키 처리 — 처리했으면 true */
  const onKey = (e: KeyboardEvent): boolean => {
    if (e.altKey || e.ctrlKey || e.metaKey) return false;
    switch (e.key) {
      case "+":
      case "=":
        zin();
        return true;
      case "-":
      case "_":
        zout();
        return true;
      case "0":
        fit();
        return true;
      case "1":
        actual();
        return true;
      case "ArrowLeft":
        pan(ARROW, 0);
        return true;
      case "ArrowRight":
        pan(-ARROW, 0);
        return true;
      case "ArrowUp":
        pan(0, ARROW);
        return true;
      case "ArrowDown":
        pan(0, -ARROW);
        return true;
      default:
        return false;
    }
  };

  return {
    view,
    fitted,
    dragging,
    measured: size.vw > 0,
    pannable: size.vw > 0 && canPan(view, w, h, size.vw, size.vh),
    in: zin,
    out: zout,
    fit,
    actual,
    onKey,
    handlers,
  };
}
