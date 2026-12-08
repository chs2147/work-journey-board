/* global document, crypto, confirm, addEventListener, removeEventListener */
import { toneStatus } from "/assets/status-tone.js";

const newWork = "__new__";
const chooseWork = (value, label) => {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
};

function warn(event) {
  event.preventDefault();
  event.returnValue = "";
}

export function mountQuickEntry(
  dialog,
  { send, optionsFor, nextSequence, nextOrder, defaultTags, reload, saved, recover },
) {
  const form = dialog.querySelector("form");
  const dateLabel = form.querySelector("#quick-entry-date");
  const select = form.querySelector("#quick-entry-work");
  const fields = form.querySelector(".quick-entry-new-work");
  const name = form.querySelector("#quick-entry-work-name");
  const color = form.elements.namedItem("quick-entry-color");
  const tagsHint = form.querySelector("#quick-entry-tags");
  const groups = form.querySelector("#quick-entry-groups");
  const groupTemplate = form.querySelector("#quick-entry-group-template");
  const addParent = form.querySelector("#quick-entry-add-parent");
  const status = form.querySelector('[role="status"]');
  const submit = form.querySelector('[type="submit"]');
  const refresh = form.querySelector("#quick-entry-refresh");
  const cancel = dialog.querySelector("#quick-entry-cancel");
  let options = [];
  let tags = [];
  let date;
  let payload;
  let busy = false;
  let stale = false;
  let composing = false;
  let text;
  let origin;

  const linesOf = (value) =>
    value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  const hasDraft = () =>
    [...groups.querySelectorAll("textarea")].some(({ value }) => value.trim()) || name.value.trim();

  function addGroup(first = false) {
    const group = groupTemplate.content.firstElementChild.cloneNode(true);
    const parent = group.querySelector("[data-entry-parent]");
    const children = group.querySelector(".quick-entry-children");
    const remove = group.querySelector("[data-remove-parent]");
    group.querySelector("[data-add-child]").addEventListener("click", () => {
      const row = document.createElement("div");
      row.className = "quick-entry-child";
      const label = document.createElement("label");
      const input = document.createElement("textarea");
      input.rows = 1;
      input.dataset.entryChild = "";
      input.setAttribute("aria-label", "세부 항목 " + (children.children.length + 1));
      label.append(input);
      const removeChild = document.createElement("button");
      removeChild.type = "button";
      removeChild.className = "quiet";
      removeChild.textContent = "제거";
      removeChild.setAttribute("aria-label", "세부 항목 제거");
      removeChild.addEventListener("click", () => {
        row.remove();
        group.querySelector("[data-add-child]").focus();
      });
      row.append(label, removeChild);
      children.append(row);
      input.focus();
    });
    remove.hidden = first;
    remove.addEventListener("click", () => {
      group.remove();
      addParent.focus();
    });
    groups.append(group);
    if (first) {
      parent.id = "quick-entry-text";
      text = parent;
    } else parent.focus();
  }

  function render() {
    fields.hidden = select.value !== newWork;
    name.required = !fields.hidden;
    const locked = busy || Boolean(payload);
    for (const control of [
      select,
      name,
      addParent,
      ...groups.children,
      ...fields.querySelectorAll("fieldset"),
    ])
      control.disabled = locked;
    submit.disabled = busy || stale;
    submit.textContent = payload && !busy ? "같은 요청 다시 시도" : "저장";
    refresh.hidden = !stale;
    refresh.disabled = busy;
    cancel.disabled = busy;
  }

  function populate(preferred) {
    options = optionsFor(date);
    tags = defaultTags();
    tagsHint.hidden = !tags.length;
    tagsHint.textContent = tags.length ? "적용할 태그 " + tags.map(({ value }) => value.name).join(", ") : "";
    const optionList = options.map(({ value }) => chooseWork(value.id, value.name));
    const prompt = chooseWork("", "업무 선택");
    prompt.disabled = true;
    select.replaceChildren(prompt, ...optionList, chooseWork(newWork, "새 업무 만들기"));
    select.value =
      options.some(({ value }) => value.id === preferred) || preferred === newWork
        ? preferred
        : options.length === 0
          ? newWork
          : "";
    render();
  }

  function reset() {
    if (dialog.open) dialog.close();
    origin = null;
    delete dialog.dataset.cellEntry;
    for (const name of ["--entry-left", "--entry-top"]) dialog.style.removeProperty(name);
    form.reset();
    payload = undefined;
    busy = stale = composing = false;
    removeEventListener("beforeunload", warn);
  }

  function dismiss() {
    if (busy) return;
    if (hasDraft() && !confirm("입력한 내용을 닫을까요?")) return;
    reset();
  }

  cancel.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  form.addEventListener("input", () => {
    if (hasDraft()) addEventListener("beforeunload", warn);
    else removeEventListener("beforeunload", warn);
  });
  select.addEventListener("change", render);
  addParent.addEventListener("click", () => addGroup());
  form.addEventListener("compositionstart", () => {
    composing = true;
  });
  form.addEventListener("compositionend", () => {
    composing = false;
  });
  // 칸에서 빠르게 입력할 때만 문서 편집 키를 사용한다.
  groups.addEventListener("keydown", (event) => {
    const input = event.target;
    if (!origin || composing || event.isComposing || busy || payload || !input.matches("textarea")) return;
    const group = input.closest("fieldset");
    const child = input.hasAttribute("data-entry-child");
    if (event.key === "Enter" && !event.shiftKey && input.value.trim()) {
      event.preventDefault();
      if (child) {
        group.querySelector("[data-add-child]").click();
        const current = input.closest(".quick-entry-child");
        current.after(group.querySelector(".quick-entry-child:last-child"));
      } else {
        addGroup();
        const next = groups.lastElementChild;
        group.after(next);
        next.querySelector("[data-entry-parent]").focus();
      }
    } else if (
      event.key === "Tab" &&
      !event.shiftKey &&
      !child &&
      group.previousElementSibling &&
      !group.querySelector("[data-entry-child]") &&
      group.previousElementSibling.querySelector("[data-entry-parent]").value.trim()
    ) {
      event.preventDefault();
      const previous = group.previousElementSibling;
      previous.querySelector("[data-add-child]").click();
      previous.querySelector(".quick-entry-child:last-child textarea").value = input.value;
      group.remove();
    } else if (
      event.key === "Tab" &&
      event.shiftKey &&
      child &&
      !input.closest(".quick-entry-child").nextElementSibling
    ) {
      event.preventDefault();
      addGroup();
      const next = groups.lastElementChild;
      next.querySelector("[data-entry-parent]").value = input.value;
      group.after(next);
      input.closest(".quick-entry-child").remove();
    }
  });

  refresh.addEventListener("click", async () => {
    busy = true;
    render();
    if (await reload()) {
      stale = false;
      populate(select.value);
      status.textContent = "업무 목록을 갱신했습니다. 대상과 본문을 확인해 주세요.";
    } else toneStatus(status, "업무 목록을 확인하지 못했습니다. 연결을 확인해 주세요.");
    busy = false;
    render();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || stale || composing) return;
    if (!payload) {
      const entries = [];
      for (const group of groups.children) {
        const parent = group.querySelector("[data-entry-parent]");
        const parents = linesOf(parent.value);
        const children = [...group.querySelectorAll("[data-entry-child]")].flatMap(({ value }) =>
          linesOf(value),
        );
        if (!parents.length || (parents.length > 1 && children.length)) {
          status.textContent = "세부 항목을 넣으려면 연결할 본 항목을 한 줄로 입력해 주세요.";
          parent.focus();
          return;
        }
        for (const line of parents) entries.push({ text: line, depth: 0 });
        for (const line of children) entries.push({ text: line, depth: 1 });
      }
      if (!entries.length || entries.length > 20 || entries.some(({ text }) => [...text].length > 2000)) {
        status.textContent = "1~20개 항목을 입력해 주세요. 한 줄에 최대 2000자까지 입력할 수 있습니다.";
        text.focus();
        return;
      }
      const addingWork = select.value === newWork;
      const option = options.find(({ value }) => value.id === select.value);
      const workName = name.value.trim();
      if (addingWork ? !workName : !option) return;
      payload = {
        opId: crypto.randomUUID(),
        editedAt: new Date().toISOString(),
        date,
        startSeq: addingWork ? 1 : nextSequence(date, select.value),
        entries: entries.map((entry) => ({ id: crypto.randomUUID(), ...entry })),
        ...(addingWork
          ? {
              category: {
                name: workName,
                color: color.value,
                order: nextOrder(),
                tags: tags.map(({ target }) => target),
              },
            }
          : { target: option.target }),
      };
    }
    busy = true;
    render();
    status.textContent = "저장하는 중입니다.";
    try {
      const sent = payload;
      const result = await send(sent);
      if (payload !== sent) return;
      if (!Array.isArray(result.keys) || result.keys.length !== sent.entries.length) throw new Error();
      reset();
      await saved(sent.date, result.keys);
    } catch (error) {
      if (!dialog.open) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if ([400, 403, 409].includes(error.status)) payload = undefined;
      stale = ["ENTRY_TARGET_CHANGED", "SPACE_CHANGED"].includes(error.message);
      status.textContent = stale
        ? "다른 기기에서 업무가 바뀌었습니다. 업무를 다시 불러와 주세요."
        : error.message === "READ_ONLY"
          ? "이 워크스페이스는 현재 기록을 읽기만 할 수 있습니다."
          : error.message === "SPACE_LIMIT"
            ? "저장 한도에 도달했습니다."
            : error.status === 400
              ? "업무 이름과 본문을 확인해 주세요."
              : "저장 결과를 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다.";
    } finally {
      busy = false;
      render();
    }
  });

  return {
    open(day, preferred, cellButton) {
      if (dialog.open) return;
      form.reset();
      groups.replaceChildren();
      addGroup(true);
      date = day;
      dateLabel.textContent = day;
      status.textContent = "";
      populate(preferred);
      origin = cellButton;
      if (origin) {
        const bounds = origin.closest("td, section").getBoundingClientRect();
        dialog.dataset.cellEntry = "";
        dialog.style.setProperty("--entry-top", Math.max(8, bounds.top) + "px");
        dialog.style.setProperty("--entry-left", Math.max(8, bounds.left) + "px");
      }
      dialog.showModal();
      if (select.value === newWork) name.focus();
      else if (select.value) text.focus();
      else select.focus();
    },
    reset,
  };
}
