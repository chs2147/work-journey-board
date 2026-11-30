/* global document, crypto */

export function mountBoardDrag(board, { sourceFor, send, reload, status, retry, recover, focus }) {
  let drag;
  let pending;
  let busy = false;
  let swallowClick = false;
  let epoch = 0;

  function unmark() {
    drag?.target?.cell.removeAttribute("data-board-drop");
    drag?.target?.row?.removeAttribute("data-drop-edge");
    if (drag) drag.target = undefined;
  }

  function clear() {
    if (!drag) return;
    const { grip, pointer } = drag;
    unmark();
    drag = undefined;
    delete board.dataset.boardDragging;
    if (grip.hasPointerCapture(pointer)) grip.releasePointerCapture(pointer);
  }

  async function save(operation) {
    if (busy) return;
    pending = operation;
    busy = true;
    const started = epoch;
    retry.hidden = true;
    status.textContent = "기록을 옮기는 중입니다.";
    try {
      await send(operation.payload);
      if (pending !== operation) return;
      pending = undefined;
    } catch (error) {
      if (pending !== operation) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      const stale = ["ENTRY_CONFLICT", "SPACE_CHANGED", "ENTRY_TARGET_CHANGED"].includes(error.message);
      if (stale) await reload();
      if (started !== epoch) return;
      busy = false;
      status.textContent = stale
        ? "다른 기기에서 기록이 바뀌었습니다. 최신 보드에서 다시 옮겨 주세요."
        : error.message === "ENTRY_POSITION_UNAVAILABLE"
          ? "이 위치에는 기록을 옮길 수 없습니다."
          : pending
            ? "저장을 확인하지 못했습니다. 같은 이동을 다시 시도할 수 있습니다."
            : "기록을 옮길 수 없습니다.";
      retry.hidden = !pending;
      if (pending) retry.focus();
      return;
    }
    const loaded = await reload();
    if (started !== epoch) return;
    busy = false;
    status.textContent = loaded
      ? "기록을 옮겼습니다."
      : "서버에 저장했습니다. 새로고침으로 이동을 확인해 주세요.";
    if (loaded) focus(operation.key);
  }

  board.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary) return;
    swallowClick = false;
    const grip = event.target.closest("[data-board-grip]");
    if (!grip || drag || pending || busy || event.button !== 0) return;
    const key = grip.closest("[data-board-row]").dataset.boardRow;
    const source = sourceFor(key);
    if (!source) return;
    drag = { key, source, grip, pointer: event.pointerId, x: event.clientX, y: event.clientY };
    grip.setPointerCapture(event.pointerId);
  });

  board.addEventListener("pointermove", (event) => {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (!swallowClick && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7) return;
    swallowClick = true;
    board.dataset.boardDragging = "true";
    unmark();
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const cell = hit?.closest("[data-board-category]");
    if (!cell || !board.contains(cell)) return;
    const row = hit.closest("[data-board-row]");
    if (row?.dataset.boardRow === drag.key) return;
    const bounds = row?.getBoundingClientRect();
    const after = bounds ? event.clientY >= bounds.top + bounds.height / 2 : false;
    drag.target = { cell, row, after };
    cell.dataset.boardDrop = "true";
    if (row) row.dataset.dropEdge = after ? "after" : "before";
  });

  board.addEventListener("pointerup", (event) => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const { source, key, target } = drag;
    clear();
    if (!target || !board.contains(target.cell)) return;
    const { cell, row, after } = target;
    save({
      key,
      payload: {
        opId: crypto.randomUUID(),
        action: "place",
        edit: source.edit,
        head: source.head,
        target: {
          date: cell.dataset.boardDate,
          category: cell.dataset.boardCategory,
          anchor: row?.dataset.boardRow ?? null,
          after,
        },
      },
    });
  });
  for (const type of ["pointercancel", "lostpointercapture"]) {
    board.addEventListener(type, ({ pointerId }) => {
      if (drag?.pointer === pointerId) clear();
    });
  }
  board.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drag) clear();
  });
  board.addEventListener(
    "click",
    (event) => {
      if (swallowClick && event.detail && event.target.closest("[data-board-grip]")) {
        event.preventDefault();
        event.stopPropagation();
        swallowClick = false;
      }
    },
    true,
  );
  retry.addEventListener("click", () => {
    if (pending) save(pending);
  });

  return {
    cancelDrag: clear,
    reset() {
      epoch++;
      clear();
      pending = undefined;
      busy = false;
      retry.hidden = true;
    },
  };
}
