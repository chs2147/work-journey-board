/* global document, window, fetch, URL, Blob, FileReader, ResizeObserver */
import { iconGlyph } from "/assets/web-icons.js";
import { mountBoardMenu } from "/assets/board-menu.js";
import {
  fitView,
  fitScale,
  clampView,
  zoomAt,
  panBy,
  VIEW_STEP,
  exportImageBytes,
} from "/assets/note-image-data.js";

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function openNoteImage({ src, caption, anchor, week, index, saveOnOpen, mime }) {
  const dialog = element("dialog", "memo-image-dialog");
  dialog.setAttribute("aria-label", "이미지 크게 보기");
  const tools = element("div", "memo-image-tools");
  const viewport = element("div", "memo-image-viewport");
  viewport.tabIndex = 0;
  viewport.setAttribute("aria-label", caption || "메모 이미지");
  const picture = element("img", "memo-image-original");
  picture.alt = caption || "메모 이미지";
  picture.draggable = false;
  const status = element("p", "memo-image-status", "이미지를 불러오는 중입니다.");
  status.setAttribute("role", "status");
  const level = element("output", "memo-image-level", "–");
  level.setAttribute("aria-label", "배율");
  const formats = element("div", "memo-image-formats web-popover");
  formats.popover = "auto";
  formats.setAttribute("role", "group");
  formats.setAttribute("aria-label", "이미지 저장 형식");
  let view;
  let fitted = true;
  let imageFormat = mime;
  let saving = false;
  const size = () => [
    picture.naturalWidth,
    picture.naturalHeight,
    viewport.clientWidth,
    viewport.clientHeight,
  ];
  const paint = (next) => {
    view = next;
    picture.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    level.textContent = Math.round(view.scale * 100) + "%";
  };
  const fit = () => {
    if (!picture.naturalWidth) return;
    fitted = true;
    paint(fitView(...size()));
  };
  const zoom = (scale, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) => {
    if (!view) return;
    const next = zoomAt(view, scale, x, y, ...size());
    fitted = Math.abs(next.scale - fitScale(...size())) < 1e-6;
    paint(next);
  };
  const pan = (dx, dy) => {
    if (view) paint(panBy(view, dx, dy, ...size()));
  };
  const actual = () => zoom(1, viewport.clientWidth / 2, fitted ? Math.max(0, view?.y ?? 0) : undefined);
  const close = () => dialog.close();
  const toggleFormats = () => {
    if (formats.matches(":popover-open")) formats.hidePopover();
    else {
      formats.showPopover();
      (imageFormat === "image/jpeg" ? formats.lastElementChild : formats.firstElementChild).focus();
    }
  };
  function tool(label, icon, run, shortcuts) {
    const button = element("button", "quiet memo-image-tool");
    button.type = "button";
    button.innerHTML = iconGlyph(icon);
    button.title = label;
    button.setAttribute("aria-label", label);
    if (shortcuts) button.setAttribute("aria-keyshortcuts", shortcuts);
    button.onclick = run;
    return button;
  }
  const zoomGroup = element("div", "memo-image-zoom");
  zoomGroup.setAttribute("role", "group");
  zoomGroup.setAttribute("aria-label", "이미지 배율");
  zoomGroup.append(
    tool("축소", "minus", () => zoom((view?.scale ?? 1) / VIEW_STEP), "-"),
    level,
    tool("확대", "plus", () => zoom((view?.scale ?? 1) * VIEW_STEP), "+"),
  );
  const download = tool("이미지로 저장", "export", toggleFormats);
  download.setAttribute("aria-haspopup", "true");
  const closeButton = tool("크게 보기 닫기", "close", close, "Escape");
  tools.append(
    zoomGroup,
    tool("화면 맞춤", "fit", fit, "0"),
    tool("원본 크기", "actual", actual, "1"),
    download,
    closeButton,
  );
  for (const [label, format, extension] of [
    ["PNG로 저장", "png", "png"],
    ["JPEG로 저장", "jpeg", "jpg"],
  ]) {
    const button = element("button", "quiet", label);
    button.type = "button";
    button.onclick = async () => {
      if (saving) return;
      saving = true;
      formats.hidePopover();
      download.focus();
      status.textContent = "이미지 파일을 만드는 중입니다.";
      try {
        const response = await fetch(src, { signal: requests.signal });
        if (!response.ok) throw new Error("IMAGE_UNAVAILABLE");
        const original = await response.blob();
        imageFormat = original.type;
        let output = original;
        const mime = "image/" + format;
        if (original.type !== mime) {
          const data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(",", 2)[1]);
            reader.onerror = reject;
            reader.readAsDataURL(original);
          });
          output = new Blob([await exportImageBytes(original.type, data, format)], { type: mime });
        }
        if (!dialog.open) return;
        const url = URL.createObjectURL(output);
        const file = element("a", "");
        file.href = url;
        file.download = `메모이미지_${week || "업무"}_${index}.${extension}`;
        file.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = "이미지를 저장했습니다.";
      } catch {
        status.textContent = "이미지를 저장하지 못했습니다.";
      } finally {
        saving = false;
      }
    };
    formats.append(button);
  }
  const menu = mountBoardMenu(dialog);
  const options = () => [
    ["이미지로 저장", toggleFormats],
    ["화면 맞춤", fit],
    ["원본 크기", actual],
    ["닫기", close],
  ];
  viewport.oncontextmenu = (event) => {
    event.preventDefault();
    menu.show(viewport, "이미지 보기 작업", options(), { x: event.clientX, y: event.clientY });
  };
  dialog.onkeydown = (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const command = {
      0: fit,
      1: actual,
      "+": () => zoom((view?.scale ?? 1) * VIEW_STEP),
      "=": () => zoom((view?.scale ?? 1) * VIEW_STEP),
      "-": () => zoom((view?.scale ?? 1) / VIEW_STEP),
      ArrowLeft: () => pan(48, 0),
      ArrowRight: () => pan(-48, 0),
      ArrowUp: () => pan(0, 48),
      ArrowDown: () => pan(0, -48),
      ContextMenu: () => menu.show(viewport, "이미지 보기 작업", options()),
      ...(event.shiftKey ? { F10: () => menu.show(viewport, "이미지 보기 작업", options()) } : {}),
    }[event.key];
    if (!command || formats.matches(":popover-open")) return;
    event.preventDefault();
    command();
  };
  const point = (event) => {
    const box = viewport.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  viewport.addEventListener(
    "wheel",
    (event) => {
      if (!view) return;
      event.preventDefault();
      const { x, y } = point(event);
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
      if (event.ctrlKey || event.metaKey) zoom(view.scale * Math.exp(-event.deltaY * unit * 0.0015), x, y);
      else if (event.shiftKey && !event.deltaX) pan(-event.deltaY * unit, 0);
      else pan(-event.deltaX * unit, -event.deltaY * unit);
    },
    { passive: false },
  );
  const fingers = new Map();
  let moved = false;
  let startedOnImage = false;
  let lastTap = 0;
  const pinch = () => {
    const [a, b] = fingers.values();
    return a && b
      ? { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      : null;
  };
  viewport.onpointerdown = (event) => {
    if (event.button !== 0) return;
    if (!fingers.size) {
      moved = false;
      startedOnImage = event.target === picture;
    } else moved = true;
    fingers.set(event.pointerId, point(event));
    viewport.setPointerCapture(event.pointerId);
  };
  viewport.onpointermove = (event) => {
    const old = fingers.get(event.pointerId);
    if (!view || !old) return;
    const next = point(event);
    const before = pinch();
    if (!moved && Math.hypot(next.x - old.x, next.y - old.y) < 4) return;
    moved = true;
    fingers.set(event.pointerId, next);
    const after = pinch();
    if (before?.distance && after) zoom((view.scale * after.distance) / before.distance, after.x, after.y);
    else pan(next.x - old.x, next.y - old.y);
  };
  viewport.onpointerup = (event) => {
    if (!fingers.delete(event.pointerId) || fingers.size || moved) return;
    if (!startedOnImage) return close();
    if (!view) return;
    const now = Date.now();
    if (lastTap && now - lastTap < 350) {
      lastTap = 0;
      const { x, y } = point(event);
      if (fitted) zoom(view.scale >= 1 ? 2 : 1, x, y);
      else fit();
    } else lastTap = now;
  };
  viewport.onlostpointercapture = viewport.onpointercancel = (event) => {
    fingers.delete(event.pointerId);
  };
  const observer = new ResizeObserver(() => {
    if (!view || fitted) fit();
    else paint(clampView(view, ...size()));
  });
  const requests = new window.AbortController();
  observer.observe(viewport);
  dialog.onclose = () => {
    requests.abort();
    observer.disconnect();
    dialog.remove();
    if (anchor.isConnected) anchor.focus();
  };
  picture.onload = () => {
    if (!dialog.open) return;
    picture.style.width = picture.naturalWidth + "px";
    picture.style.height = picture.naturalHeight + "px";
    fit();
    status.textContent = "";
  };
  picture.onerror = () => {
    if (dialog.open) status.textContent = "이미지를 불러올 수 없습니다.";
  };
  viewport.append(picture);
  dialog.append(tools, viewport, status, formats);
  document.body.append(dialog);
  dialog.showModal();
  viewport.focus();
  picture.src = src;
  if (saveOnOpen) toggleFormats();
}
