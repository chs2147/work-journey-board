/* global document, crypto, confirm */
import { toneStatus } from "/assets/status-tone.js";

const actions = {
  archive: {
    label: "업무 종료",
    description: (name) => `‘${name}’ 업무를 종료합니다. 이전 기록과 연결 자료는 계속 볼 수 있습니다.`,
    success: "업무를 종료했습니다.",
  },
  restart: {
    label: "업무 재시작",
    description: (name) => `‘${name}’ 업무를 다시 시작합니다. 이번 주부터 기록을 이어서 추가할 수 있습니다.`,
    success: "업무를 다시 시작했습니다.",
  },
  delete: {
    label: "빈 업무 삭제",
    description: (name) =>
      `‘${name}’ 업무와 연결된 태그 표시를 삭제합니다. 삭제한 업무는 복구할 수 없습니다.`,
    success: "빈 업무를 삭제했습니다.",
  },
};

const messages = {
  CATEGORY_LIFECYCLE_CONFLICT: "다른 기기에서 업무가 바뀌었습니다. 최신 상태를 확인해 주세요.",
  SPACE_CHANGED: "다른 기기에서 업무가 바뀌었습니다. 최신 상태를 확인해 주세요.",
  CATEGORY_NOT_EMPTY: "기록이나 연결 자료가 있는 업무는 삭제할 수 없습니다.",
  CATEGORY_DATE_INVALID: "기기의 날짜를 확인한 뒤 다시 시도해 주세요.",
  READ_ONLY: "지금은 업무를 읽기만 할 수 있습니다.",
  SPACE_LIMIT: "서버 저장 한도에 도달했습니다.",
};

export function mountCategoryLifecycle(panel, { send, reload, recover, today }) {
  const list = panel.querySelector("ul");
  const status = panel.querySelector("#category-lifecycle-status");
  const heading = panel.querySelector("#category-lifecycle-title");
  const dialog = panel.querySelector("dialog");
  const form = dialog.querySelector("form");
  const title = dialog.querySelector("h2");
  const description = form.querySelector("#category-lifecycle-description");
  const feedback = form.querySelector(".status");
  const submit = form.querySelector('[type="submit"]');
  const cancel = form.querySelector("#category-lifecycle-cancel");
  const trash = panel.querySelector("template");
  let rows;
  let head;
  let draft;
  let pending;
  let busy = false;
  let signature;

  function controls() {
    list.inert = busy || Boolean(pending);
    submit.disabled = cancel.disabled = busy;
    const deleting = draft?.action === "delete";
    submit.className = deleting ? "delete-action" : "primary";
    submit.textContent = pending && !busy ? "같은 요청 다시 시도" : (actions[draft?.action]?.label ?? "");
    if (deleting && !pending) submit.prepend(trash.content.cloneNode(true));
  }

  function reset() {
    draft = pending = undefined;
    busy = false;
    if (dialog.open) dialog.close();
    controls();
  }

  function dismiss() {
    if (busy || (pending && !confirm("저장 결과를 확인하지 못했습니다. 이 화면을 닫을까요?"))) return;
    reset();
  }

  function open(action, row) {
    if (busy || dialog.open) return;
    draft = { action, key: row.key, head, date: today() };
    title.textContent = actions[action].label;
    description.textContent = actions[action].description(row.name);
    feedback.textContent = "";
    dialog.showModal();
    controls();
    cancel.focus();
  }

  function renderRows() {
    list.replaceChildren(
      ...rows.map((row) => {
        const item = document.createElement("li");
        item.dataset.categoryLifecycleKey = row.key;
        item.className = "work-stripe";
        item.dataset.workColor = row.color;
        const name = document.createElement("div");
        name.className = "category-lifecycle-name";
        const label = document.createElement("strong");
        label.textContent = row.name;
        const state = document.createElement("small");
        state.textContent = row.active ? "진행 중" : "종료";
        name.append(label, state);
        const buttons = document.createElement("div");
        buttons.className = "actions";
        for (const action of [row.active ? "archive" : "restart", ...(row.empty ? ["delete"] : [])]) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = actions[action].label;
          button.className = action === "delete" ? "delete-action" : "quiet";
          button.setAttribute("aria-label", `${row.name} ${actions[action].label}`);
          if (action === "delete") button.prepend(trash.content.cloneNode(true));
          button.addEventListener("click", () => open(action, row));
          buttons.append(button);
        }
        item.append(name, buttons);
        return item;
      }),
    );
  }

  async function save(payload) {
    busy = true;
    pending = payload;
    controls();
    feedback.textContent = "업무 상태를 저장하는 중입니다.";
    try {
      await send(payload);
    } catch (error) {
      if (pending !== payload) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) {
        reset();
        if (["CATEGORY_LIFECYCLE_CONFLICT", "SPACE_CHANGED", "CATEGORY_NOT_EMPTY"].includes(error.message))
          await reload();
        toneStatus(status, messages[error.message] ?? "업무 상태를 저장할 수 없습니다.");
        heading.focus();
      } else {
        feedback.textContent = "저장 결과를 확인할 수 없습니다. 같은 요청을 다시 시도해 주세요.";
        busy = false;
        controls();
      }
      return;
    }
    if (pending !== payload) return;
    reset();
    busy = true;
    controls();
    const loaded = await reload();
    if (!panel.isConnected) return;
    busy = false;
    controls();
    status.textContent = loaded
      ? actions[payload.action].success
      : "서버에 저장했습니다. 새로고침으로 업무 상태를 확인해 주세요.";
    const row = list.querySelector(`[data-category-lifecycle-key="${payload.key}"]`);
    (row?.querySelector("button") ?? heading).focus();
  }

  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  cancel.addEventListener("click", dismiss);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (draft && !busy) save(pending ?? { ...draft, opId: crypto.randomUUID() });
  });

  return {
    update(nextRows, nextHead) {
      panel.hidden = false;
      rows = [...nextRows].sort((a, b) => a.order - b.order || a.key.localeCompare(b.key));
      head = nextHead;
      const next = JSON.stringify(rows);
      if (next !== signature) {
        signature = next;
        renderRows();
        if (!busy && !pending) status.textContent = rows.length ? "" : "등록된 업무가 없습니다.";
      }
      controls();
    },
    reset,
  };
}
