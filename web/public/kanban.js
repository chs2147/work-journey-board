/* global document, localStorage */
export const sectionPeriods = {
  inherit: "상단 기간 따르기",
  today: "오늘",
  week: "이번 주",
  "2w": "최근 2주",
  "4w": "최근 4주",
  "12w": "최근 12주",
  all: "전체 기간",
  custom: "날짜 지정",
};

const keyPattern = /^[a-f0-9]{64}$/;
const dayMs = 86400000;

export function isPeriodDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function periodRange(period, today) {
  if (!period || period.name === "all") return {};
  if (period.name === "today") return { from: today, to: today };
  if (period.name === "custom") return { from: period.from, to: period.to };
  const day = new Date(today);
  const monday = day.getTime() - ((day.getUTCDay() + 6) % 7) * dayMs;
  const weeks = { week: 1, "2w": 2, "4w": 4, "12w": 12 };
  const count = weeks[period.name];
  if (!count) return {};
  return {
    from: new Date(monday - (count - 1) * 7 * dayMs).toISOString().slice(0, 10),
    to: new Date(monday + 6 * dayMs).toISOString().slice(0, 10),
  };
}

function normalize(raw) {
  const value = {};
  const period = raw?.period;
  if (period?.name !== "inherit" && Object.hasOwn(sectionPeriods, period?.name)) {
    let from = period.name === "custom" && isPeriodDate(period.from) ? period.from : null;
    let to = period.name === "custom" && isPeriodDate(period.to) ? period.to : null;
    if (from && to && from > to) [from, to] = [to, from];
    value.period = { name: period.name, from, to };
  }
  if (Array.isArray(raw?.order)) {
    const order = [...new Set(raw.order.filter((key) => typeof key === "string" && keyPattern.test(key)))];
    if (order.length) value.order = order;
  }
  return value;
}

export function openKanbanPreferences(scope) {
  const memory = new Map();
  const persistent = typeof scope === "string" && keyPattern.test(scope);
  const key = (section, field) =>
    "wj-web:kanban:v1:" + scope + ":" + encodeURIComponent(section) + ":" + field;
  function read(section, field) {
    const entry = key(section, field);
    if (memory.has(entry)) return memory.get(entry);
    if (!persistent) return undefined;
    try {
      return JSON.parse(localStorage.getItem(entry));
    } catch {
      return undefined;
    }
  }
  return {
    get(section) {
      return normalize({ period: read(section, "period"), order: read(section, "order") });
    },
    set(section, patch) {
      const value = normalize(patch);
      let saved = true;
      for (const field of ["period", "order"]) {
        if (!Object.hasOwn(patch, field)) continue;
        const entry = key(section, field);
        if (persistent) {
          try {
            if (value[field]) localStorage.setItem(entry, JSON.stringify(value[field]));
            else localStorage.removeItem(entry);
            memory.delete(entry);
            continue;
          } catch {
            // Preserve the selection for the current tab if storage is unavailable.
          }
        }
        memory.set(entry, value[field]);
        saved = false;
      }
      return saved;
    },
  };
}

export function orderCards(cards, order) {
  if (!order?.length) return cards;
  const rank = new Map(order.map((key, index) => [key, index]));
  return [...cards].sort((a, b) => (rank.get(a.key) ?? order.length) - (rank.get(b.key) ?? order.length));
}

export function reorderVisibleCards(all, visible, source, target, after) {
  const front = visible.filter((key) => key !== source);
  const destination = front.indexOf(target);
  if (source === target || destination < 0 || !visible.includes(source)) return null;
  front.splice(destination + Number(after), 0, source);
  if (front.every((key, index) => key === visible[index])) return null;
  const displayed = new Set(visible);
  let index = 0;
  return all.map((key) => (displayed.has(key) ? front[index++] : key));
}

export function enableCardReordering(
  list,
  reorder,
  row = "data-kanban-card",
  grip = "data-kanban-handle",
  moveByKey,
  crossLane,
  horizontal = false,
) {
  let drag = null;
  let dragged = false;
  const rowSelector = `[${row}]`;
  const handleSelector = `[${grip}]`;
  const keyOf = (item) => item.getAttribute(row);

  list.addEventListener("pointerdown", (event) => {
    if (drag || !event.isPrimary || event.button !== 0) return;
    dragged = false;
    const card = event.target.closest(rowSelector);
    if (!card || card.parentElement !== list) return;
    const grip = event.target.closest(handleSelector);
    const wholeCard =
      row === "data-kanban-card" && event.pointerType === "mouse" && card.querySelector(handleSelector);
    if (!grip && !wholeCard) return;
    const handle = grip || event.target;
    drag = { pointer: event.pointerId, handle, card, x: event.clientX, y: event.clientY };
    handle.setPointerCapture(event.pointerId);
  });
  list.addEventListener(
    "click",
    (event) => {
      if (!dragged || !event.detail) return;
      dragged = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  list.addEventListener("pointermove", (event) => {
    if (!drag || drag.pointer !== event.pointerId) return;
    if (!drag.card.dataset.dragging && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    dragged = true;
    drag.card.dataset.dragging = "true";
    drag.target?.removeAttribute("data-drop-edge");
    drag.destination?.removeAttribute("data-kanban-drop");
    drag.destination = null;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const destination = crossLane?.target(hit, keyOf(drag.card));
    if (destination) {
      drag.target = null;
      drag.destination = destination;
      destination.dataset.kanbanDrop = "true";
      return;
    }
    const candidate = hit?.closest(rowSelector);
    drag.target = candidate?.parentElement === list && candidate !== drag.card ? candidate : null;
    if (!drag.target) return;
    const box = candidate.getBoundingClientRect();
    drag.after = horizontal
      ? event.clientX >= box.left + box.width / 2
      : event.clientY >= box.top + box.height / 2;
    drag.target.dataset.dropEdge = drag.after ? "after" : "before";
  });
  function stop(event, apply) {
    if (!drag || drag.pointer !== event.pointerId) return;
    const { card, target, after, handle, destination } = drag;
    drag = null;
    card.removeAttribute("data-dragging");
    target?.removeAttribute("data-drop-edge");
    destination?.removeAttribute("data-kanban-drop");
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    if (apply && destination) crossLane.move(keyOf(card), destination, event.pointerType);
    else if (apply && target) reorder(keyOf(card), keyOf(target), after);
  }
  list.addEventListener("pointerup", (event) => stop(event, true));
  list.addEventListener("pointercancel", (event) => stop(event, false));
  list.addEventListener("lostpointercapture", (event) => stop(event, false));

  list.addEventListener("keydown", (event) => {
    const handle = event.target.closest(handleSelector);
    const [previous, next] = horizontal ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    if (!handle || ![previous, next].includes(event.key)) return;
    const card = handle.closest(rowSelector);
    const up = event.key === previous;
    const target = up ? card.previousElementSibling : card.nextElementSibling;
    event.preventDefault();
    if (moveByKey) moveByKey(keyOf(card), up ? "up" : "down");
    else if (target) reorder(keyOf(card), keyOf(target), !up);
  });
}
