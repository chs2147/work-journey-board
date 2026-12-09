/* global document, localStorage */

export function enableBoardColumnWidths(table, scope, labels) {
  const storageKey = "wj-web-week-columns:" + scope;
  let saved = [];
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(value)) saved = value;
  } catch {
    /* device settings are optional */
  }

  const header = [...table.tHead.rows[0].cells];
  const columns = document.createElement("colgroup");
  table.prepend(columns);

  for (const [index, cell] of header.entries()) {
    const min = index === 0 ? 120 : 80;
    const max = index === 0 ? 400 : 900;
    const clamp = (width) => Math.max(min, Math.min(max, Math.round(width)));
    const column = document.createElement("col");
    columns.append(column);
    const handle = document.createElement("div");
    handle.className = "panel-resizer week-col-resizer";
    handle.dataset.edge = "right";
    handle.tabIndex = 0;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "vertical");
    handle.setAttribute("aria-label", labels[index] + " 열 너비 조절");
    handle.setAttribute("aria-valuemin", String(min));
    handle.setAttribute("aria-valuemax", String(max));
    handle.title = labels[index] + " 열 너비 조절";
    cell.append(handle);
    let drag;

    function update(width) {
      const chosen = width === null ? null : clamp(width);
      saved[index] = chosen;
      column.style.width = chosen === null ? "" : chosen + "px";
      // Keep a minimum usable width for columns that still use automatic sizing.
      const minimum = header.reduce((sum, _, i) => sum + (saved[i] ?? (i === 0 ? 120 : 80)), 0);
      table.style.minWidth = Math.max(820, minimum) + "px";
      handle.setAttribute("aria-valuenow", String(chosen ?? Math.round(cell.getBoundingClientRect().width)));
      handle.setAttribute("aria-valuetext", chosen === null ? "자동" : chosen + " 픽셀");
    }
    function persist() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(saved));
      } catch {
        /* optional */
      }
    }

    handle.onpointerdown = (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      handle.focus();
      handle.setPointerCapture(event.pointerId);
      drag = { pointer: event.pointerId, start: event.clientX, width: cell.getBoundingClientRect().width };
      handle.dataset.dragging = "";
    };
    handle.onpointermove = (event) => {
      if (drag?.pointer === event.pointerId) update(drag.width + event.clientX - drag.start);
    };
    handle.onlostpointercapture = () => {
      drag = undefined;
      delete handle.dataset.dragging;
      persist();
    };
    handle.ondblclick = () => {
      update(null);
      persist();
    };
    handle.onkeydown = (event) => {
      const width = cell.getBoundingClientRect().width;
      const next = { ArrowLeft: width - 10, ArrowRight: width + 10, Home: min, End: max, Escape: null }[
        event.key
      ];
      if (next === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      update(next);
      persist();
    };
    handle.onfocus = () => {
      if (saved[index] === null)
        handle.setAttribute("aria-valuenow", String(Math.round(cell.getBoundingClientRect().width)));
    };
  }
  // Compute the fixed widths after all controls exist; any invalid stored value becomes automatic.
  saved = header.map((_, i) =>
    Number.isFinite(saved[i])
      ? Math.max(i === 0 ? 120 : 80, Math.min(i === 0 ? 400 : 900, Math.round(saved[i])))
      : null,
  );
  [...columns.children].forEach((column, i) => {
    if (saved[i] !== null) column.style.width = saved[i] + "px";
    const handle = header[i].lastElementChild;
    handle.setAttribute("aria-valuenow", String(saved[i] ?? (i === 0 ? 120 : 80)));
    handle.setAttribute("aria-valuetext", saved[i] === null ? "자동" : saved[i] + " 픽셀");
  });
  table.style.minWidth =
    Math.max(
      820,
      saved.reduce((sum, width, i) => sum + (width ?? (i === 0 ? 120 : 80)), 0),
    ) + "px";
}
