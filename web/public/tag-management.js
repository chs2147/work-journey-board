/* global document, crypto, confirm */
import { iconLabel } from "/assets/web-icons.js";
import { normalizeTagName, tagNameProblem } from "/assets/tag-data.js";
import { toneStatus } from "/assets/status-tone.js";

function button(text, ariaLabel, className = "quiet") {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = text;
  element.className = className;
  element.setAttribute("aria-label", ariaLabel);
  return element;
}

const labels = { create: "태그 추가", rename: "태그 이름 변경", delete: "태그 삭제" };
const messages = {
  TAG_NAME_EXISTS: "같은 이름의 태그가 이미 있습니다.",
  READ_ONLY: "지금은 태그를 읽기만 할 수 있습니다.",
  SPACE_LIMIT: "저장 한도에 도달했습니다.",
  INVALID_REQUEST: "태그 이름과 선택을 확인해 주세요.",
};

export function mountTagManagement(panel, { send, reload, recover }) {
  const create = panel.querySelector("#tag-create");
  const list = panel.querySelector("#tag-management-list");
  const listStatus = panel.querySelector("#tag-management-status");
  const retry = panel.querySelector("#tag-retry");
  const trash = panel.querySelector("#tag-trash-icon");
  const dialog = panel.querySelector("dialog");
  const form = dialog.querySelector("form");
  const title = dialog.querySelector("h2");
  const name = form.querySelector("#tag-name");
  const label = form.querySelector('label[for="tag-name"]');
  const warning = form.querySelector("#tag-confirm-delete");
  const status = form.querySelector('[role="status"]');
  const submit = form.querySelector('[type="submit"]');
  const refresh = form.querySelector("#tag-reload");
  const cancel = dialog.querySelector("#tag-cancel");
  let rows = [];
  let head;
  let draft;
  let pending;
  let busy = false;
  let stale = false;
  let signature;

  function controls() {
    list.inert = busy || Boolean(pending);
    create.disabled = busy || Boolean(pending);
    name.disabled = busy || Boolean(pending);
    cancel.disabled = refresh.disabled = busy;
    submit.disabled = busy || stale;
    submit.textContent =
      pending && !busy ? "같은 요청 다시 시도" : draft?.action === "delete" ? "태그 삭제" : "저장";
    if (draft?.action === "delete" && !pending) submit.prepend(trash.content.cloneNode(true));
    refresh.hidden = !stale;
    retry.hidden = !pending || dialog.open;
    retry.disabled = busy;
  }

  function describe() {
    const deleting = draft.action === "delete";
    title.textContent = labels[draft.action];
    label.hidden = name.hidden = deleting;
    name.required = !deleting;
    warning.hidden = !deleting;
    if (deleting) {
      warning.textContent = `‘${draft.tag.name}’ 태그를 삭제하고 연결된 업무 ${draft.tag.links}개의 태그 표시를 해제합니다.`;
    }
    submit.className = deleting ? "delete-action" : "primary";
  }

  function open(action, tag) {
    if (busy || pending || dialog.open) return;
    draft = { action, tag, head };
    name.value = action === "rename" ? tag.name : "";
    status.textContent = "";
    describe();
    dialog.showModal();
    controls();
    (action === "delete" ? cancel : name).focus();
  }

  function close() {
    draft = pending = undefined;
    busy = stale = false;
    if (dialog.open) dialog.close();
    controls();
  }

  function dismiss() {
    if (busy || (pending && !confirm("저장 결과를 확인하지 못했습니다. 이 화면을 닫을까요?"))) return;
    close();
  }

  function renderList() {
    list.replaceChildren(
      ...rows.map((tag, index) => {
        const row = document.createElement("li");
        row.dataset.tagKey = tag.key;
        const title = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = tag.name;
        const count = document.createElement("small");
        count.textContent = `연결 업무 ${tag.links}개`;
        title.append(name, count);
        const actions = document.createElement("div");
        actions.className = "actions";
        const rename = button("이름 변경", tag.name + " 이름 변경");
        const remove = button("삭제", tag.name + " 삭제", "delete-action");
        remove.prepend(trash.content.cloneNode(true));
        rename.addEventListener("click", () => open("rename", tag));
        remove.addEventListener("click", () => open("delete", tag));
        actions.append(rename);
        for (const [direction, label, disabled] of [
          ["up", "위로", index === 0],
          ["down", "아래로", index === rows.length - 1],
        ]) {
          const move = button("", tag.name + " " + label);
          move.classList.add("web-order-icon");
          move.innerHTML = iconLabel(direction, "");
          move.dataset.tagDirection = direction;
          move.disabled = disabled;
          move.addEventListener("click", () =>
            execute({ action: "move", key: tag.key, direction, head, opId: crypto.randomUUID() }),
          );
          actions.append(move);
        }
        actions.append(remove);
        row.append(title, actions);
        return row;
      }),
    );
  }

  async function execute(payload) {
    if (busy || !payload) return;
    pending = payload;
    busy = true;
    controls();
    const message = dialog.open ? status : listStatus;
    message.textContent = "태그를 저장하는 중입니다.";
    try {
      await send(payload);
      if (pending !== payload) return;
      close();
      busy = true;
      controls();
      const loaded = await reload();
      if (!panel.isConnected) return;
      busy = false;
      controls();
      listStatus.textContent = loaded
        ? payload.action === "delete"
          ? "태그를 삭제했습니다."
          : "태그를 저장했습니다."
        : "저장했습니다. 새로고침으로 태그 목록을 확인해 주세요.";
      const row = payload.key && list.querySelector(`[data-tag-key="${payload.key}"]`);
      const sameDirection =
        payload.direction && row?.querySelector(`[data-tag-direction="${payload.direction}"]:not(:disabled)`);
      (sameDirection || row?.querySelector("button:not(:disabled)") || create).focus();
    } catch (error) {
      if (pending !== payload) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      const conflict = ["TAG_CONFLICT", "SPACE_CHANGED"].includes(error.message);
      if (conflict && !dialog.open) await reload();
      stale = conflict && dialog.open;
      message.textContent = conflict
        ? "다른 기기에서 태그가 바뀌었습니다. 최신 목록을 확인해 주세요."
        : (messages[error.message] ?? "결과를 확인하지 못했습니다. 같은 요청으로 다시 시도해 주세요.");
      busy = false;
      controls();
    }
  }

  create.addEventListener("click", () => open("create"));
  cancel.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  retry.addEventListener("click", () => execute(pending));
  refresh.addEventListener("click", async () => {
    const previous = draft;
    busy = true;
    controls();
    const loaded = await reload();
    if (!dialog.open || draft !== previous) return;
    busy = false;
    if (loaded) {
      const latest = rows.find(({ key }) => key === draft.tag?.key);
      if (draft.tag && !latest) {
        close();
        listStatus.textContent = "선택한 태그가 이미 삭제되었습니다.";
        return;
      }
      draft = { ...draft, tag: latest, head };
      stale = false;
      describe();
      status.textContent = "최신 태그를 불러왔습니다. 저장할 내용을 확인해 주세요.";
    } else toneStatus(status, "태그 목록을 다시 불러오지 못했습니다.");
    controls();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy || stale || !draft) return;
    if (pending) return execute(pending);
    const { action, tag, head } = draft;
    const payload = { action, head, opId: crypto.randomUUID(), ...(tag ? { key: tag.key } : {}) };
    if (action !== "delete") {
      payload.name = normalizeTagName(name.value);
      const problem = tagNameProblem(
        payload.name,
        rows.filter(({ key }) => key !== tag?.key).map(({ name }) => name),
      );
      if (problem) {
        status.textContent = problem;
        name.focus();
        return;
      }
    }
    execute(payload);
  });

  return {
    update(tags, nextHead) {
      panel.hidden = false;
      rows = [...tags].sort(
        (a, b) =>
          a.order - b.order || (a.name === b.name ? a.key.localeCompare(b.key) : a.name < b.name ? -1 : 1),
      );
      head = nextHead;
      const next = JSON.stringify(rows);
      if (next !== signature) {
        signature = next;
        renderList();
      }
      if (!rows.length && !busy && !listStatus.textContent)
        listStatus.textContent = "등록된 태그가 없습니다.";
      controls();
    },
    reset: close,
  };
}
