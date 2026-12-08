/* global document, innerWidth, localStorage, matchMedia, addEventListener */
const rail = document.querySelector(".journal-nav");
const layout = rail?.closest(".journal");
if (layout && !layout.classList.contains("workbench")) {
  const wide = matchMedia("(min-width: 1160px) and (pointer: fine)");
  const handle = document.createElement("div");
  handle.className = "web-rail-resize";
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-label", "왼쪽 메뉴 너비 조절");
  handle.setAttribute("aria-orientation", "vertical");
  handle.setAttribute("aria-valuemin", "196");
  handle.tabIndex = 0;
  rail.append(handle);
  const key = "wjb-web-rail-width";
  const minimum = 196;
  const maximum = () => Math.max(minimum, Math.min(320, innerWidth - 880));
  let width = 224;
  try {
    width = Number(localStorage.getItem(key)) || width;
  } catch {
    /* storage is optional */
  }

  function render() {
    const next = Math.min(maximum(), Math.max(minimum, width));
    layout.style.setProperty("--web-rail-width-wide", next + "px");
    handle.hidden = !wide.matches;
    handle.setAttribute("aria-valuemax", maximum());
    handle.setAttribute("aria-valuenow", next);
    handle.setAttribute("aria-valuetext", next + " 픽셀");
  }

  function change(value) {
    width = Math.min(maximum(), Math.max(minimum, Math.round(value)));
    try {
      localStorage.setItem(key, String(width));
    } catch {
      /* storage is optional */
    }
    render();
  }

  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    handle.focus();
  });
  handle.addEventListener("pointermove", (event) => {
    if (handle.hasPointerCapture(event.pointerId)) change(event.clientX - rail.getBoundingClientRect().left);
  });
  handle.addEventListener("keydown", (event) => {
    const value = Number(handle.getAttribute("aria-valuenow"));
    const next = { ArrowLeft: value - 8, ArrowRight: value + 8, Home: minimum, End: maximum() }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    change(next);
  });
  wide.addEventListener("change", render);
  addEventListener("resize", render);
  render();
}
