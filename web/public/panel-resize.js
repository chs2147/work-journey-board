/* global document, localStorage, matchMedia, ResizeObserver */

export function mountPanelResize(
  panel,
  { key, label, property, scope, direction, minimum, initial, maximum, media, share = 0.56 },
) {
  const handle = document.createElement("div");
  handle.className = "panel-resizer";
  handle.dataset.edge = direction > 0 ? "right" : "left";
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-orientation", "vertical");
  handle.setAttribute("aria-label", label);
  handle.setAttribute("aria-controls", panel.id);
  handle.tabIndex = 0;
  handle.title = label;
  panel.append(handle);

  const storageKey = "wj-web-panel-" + key;
  const enabled = matchMedia(media);
  let preferred = initial;
  let drag;
  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (saved >= minimum) preferred = saved;
  } catch {
    /* device storage is optional */
  }

  function limit() {
    return Math.max(minimum, Math.min(maximum, Math.floor(scope.clientWidth * share)));
  }
  function render() {
    const actual = Math.min(limit(), Math.max(minimum, Math.round(preferred)));
    scope.style.setProperty(property, actual + "px");
    handle.hidden = !enabled.matches;
    handle.setAttribute("aria-valuemin", minimum);
    handle.setAttribute("aria-valuemax", limit());
    handle.setAttribute("aria-valuenow", actual);
  }
  function save() {
    try {
      localStorage.setItem(storageKey, String(preferred));
    } catch {
      /* device storage is optional */
    }
  }
  handle.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    handle.focus();
    drag = {
      pointer: event.pointerId,
      x: event.clientX,
      width: Number(handle.getAttribute("aria-valuenow")),
    };
    handle.setPointerCapture(event.pointerId);
    handle.dataset.dragging = "";
  });
  handle.addEventListener("pointermove", (event) => {
    if (drag?.pointer !== event.pointerId) return;
    preferred = Math.min(limit(), Math.max(minimum, drag.width + direction * (event.clientX - drag.x)));
    render();
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    handle.addEventListener(type, (event) => {
      if (drag?.pointer !== event.pointerId) return;
      drag = undefined;
      delete handle.dataset.dragging;
      save();
    });
  handle.addEventListener("keydown", (event) => {
    const width = Number(handle.getAttribute("aria-valuenow"));
    const next = {
      ArrowLeft: width - direction * 10,
      ArrowRight: width + direction * 10,
      Home: minimum,
      End: limit(),
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    preferred = Math.min(limit(), Math.max(minimum, next));
    render();
    save();
  });
  handle.addEventListener("dblclick", () => {
    preferred = initial;
    render();
    save();
  });
  enabled.addEventListener("change", render);
  const observer = new ResizeObserver(render);
  observer.observe(scope);
  render();
  return () => {
    enabled.removeEventListener("change", render);
    observer.disconnect();
    handle.remove();
    scope.style.removeProperty(property);
  };
}
