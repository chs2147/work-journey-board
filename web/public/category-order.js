/* global document, crypto */
import { iconLabel } from "/assets/web-icons.js";
import { enableCardReordering } from "/assets/kanban.js";
import { toneStatus } from "/assets/status-tone.js";

export function orderedCategories(rows) {
  return [...rows].sort(
    (a, b) => a.value.sort_order - b.value.sort_order || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
}

export function categoryMove(rows, source, target, after, head) {
  const index = rows.findIndex(({ key }) => key === source);
  const others = rows.filter(({ key }) => key !== source);
  const targetIndex = others.findIndex(({ key }) => key === target);
  if (index < 0 || targetIndex < 0) return null;
  const destination = targetIndex + Number(after);
  if (destination === index) return null;
  return { opId: crypto.randomUUID(), key: source, before: others[destination]?.key ?? null, head };
}

export function mountCategoryOrder(panel, { send, reload, recover }) {
  const list = panel.querySelector("#category-order-list");
  const status = panel.querySelector("#category-order-status");
  const retry = panel.querySelector("#category-order-retry");
  let rows = [];
  let head;
  let signature;
  let pending;
  let busy = false;

  function controls() {
    list.inert = busy || Boolean(pending);
    retry.hidden = !pending || busy;
  }

  function button(text, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quiet";
    button.textContent = text;
    button.setAttribute("aria-label", label);
    return button;
  }

  function renderRows() {
    list.replaceChildren(
      ...rows.map(({ key, value }, index) => {
        const row = document.createElement("li");
        row.dataset.categoryOrderRow = key;
        row.dataset.workColor = value.color;
        row.className = "work-stripe";
        const title = document.createElement("strong");
        title.textContent = value.name;
        const grip = button("⠿", value.name + " 순서 이동");
        grip.classList.add("kanban-handle");
        grip.dataset.categoryOrderGrip = "";
        grip.setAttribute("aria-description", "위·아래 화살표 또는 드래그로 업무 순서를 바꿉니다.");
        const actions = document.createElement("div");
        actions.className = "actions";
        for (const [offset, label] of [
          [-1, "위로"],
          [1, "아래로"],
        ]) {
          const move = button("", value.name + " " + label);
          move.classList.add("web-order-icon");
          move.innerHTML = iconLabel(offset < 0 ? "up" : "down", "");
          const target = rows[index + offset];
          move.disabled = !target;
          move.addEventListener("click", () => reorder(key, target.key, offset > 0));
          actions.append(move);
        }
        row.append(grip, title, actions);
        return row;
      }),
    );
  }

  async function execute(payload) {
    if (busy || !payload) return;
    busy = true;
    pending = payload;
    controls();
    status.textContent = "업무 순서를 저장하는 중입니다.";
    try {
      await send(payload);
      pending = undefined;
      const loaded = await reload();
      status.textContent = loaded
        ? "업무 순서를 저장했습니다."
        : "저장했습니다. 새로고침으로 순서를 확인해 주세요.";
    } catch (error) {
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      if (error.status === 409 && ["CATEGORY_ORDER_CONFLICT", "SPACE_CHANGED"].includes(error.message)) {
        const loaded = await reload();
        status.textContent = loaded
          ? "다른 기기에서 업무가 바뀌었습니다. 최신 순서를 확인하고 다시 옮겨 주세요."
          : "최신 업무 순서를 불러오지 못했습니다. 새로고침해 주세요.";
      } else if (error.status < 500) {
        status.textContent =
          error.message === "SPACE_LIMIT" ? "저장 한도에 도달했습니다." : "업무 순서를 저장할 수 없습니다.";
      } else {
        toneStatus(status, "저장 결과를 확인할 수 없습니다. 같은 요청을 다시 시도해 주세요.");
      }
    } finally {
      busy = false;
      controls();
      if (panel.isConnected) {
        const row = list.querySelector(`[data-category-order-row="${payload.key}"]`);
        (pending
          ? retry
          : (row?.querySelector("[data-category-order-grip]") ?? panel.querySelector("h2"))
        )?.focus();
      }
    }
  }

  function reorder(source, target, after) {
    if (busy || pending) return;
    execute(categoryMove(rows, source, target, after, head));
  }

  enableCardReordering(list, reorder, "data-category-order-row", "data-category-order-grip");
  retry.addEventListener("click", () => execute(pending));
  return {
    update(nextRows, nextHead) {
      panel.hidden = false;
      head = nextHead;
      rows = orderedCategories(nextRows);
      const next = JSON.stringify(rows);
      if (next !== signature) {
        signature = next;
        renderRows();
        if (!busy && !pending) status.textContent = rows.length ? "" : "등록된 업무가 없습니다.";
      }
      controls();
    },
  };
}
