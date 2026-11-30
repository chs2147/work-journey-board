/* global document, crypto, confirm */
import {
  SECTION_COLORS,
  SECTION_ICONS,
  SECTION_MAX,
  defaultColumnIcon,
  moveColumn,
  sectionNameProblem,
} from "/assets/kanban-data.js";
import { enableCardReordering } from "/assets/kanban.js";

const iconById = new Map(SECTION_ICONS.map((icon) => [icon.id, icon]));
const svg = "http://www.w3.org/2000/svg";
const colors = { violet: "보라", amber: "호박", teal: "청록", rose: "장미", gray: "회색" };

export function sectionIcon(id, title, chosen) {
  const icon = iconById.get(chosen) ?? iconById.get(defaultColumnIcon(id, title)) ?? iconById.get("pushpin");
  const view = document.createElementNS(svg, "svg");
  view.setAttribute("viewBox", "0 0 32 32");
  view.setAttribute("aria-hidden", "true");
  view.setAttribute("data-icon", icon.id);
  view.classList.add("kanban-section-icon");
  // Only the bundled Fluent Emoji paths are inserted.
  view.innerHTML = icon.body;
  return view;
}

function element(tag, text = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function option(value, label) {
  const node = element("option", label);
  node.value = value;
  return node;
}

function mountSave(dialog, { send, reload, recover, lock, saved, conflict, close }) {
  const status = dialog.querySelector('[role="status"]');
  const retry = dialog.querySelector("[data-retry]");
  const closeButton = dialog.querySelector("[data-close]");
  let pending;
  let busy = false;
  let epoch = 0;

  function draw() {
    closeButton.disabled = busy;
    retry.hidden = !pending || busy;
    lock(busy || Boolean(pending));
  }
  function reset() {
    epoch++;
    pending = undefined;
    busy = false;
    status.textContent = "";
    draw();
  }
  function dismiss() {
    if (busy) return;
    if (pending ? !confirm("저장 결과를 확인하지 못했습니다. 화면을 닫을까요?") : close?.() === false) return;
    dialog.close();
    reset();
  }
  async function execute(payload) {
    if (busy) return;
    const started = epoch;
    pending = payload;
    busy = true;
    draw();
    status.textContent = "서버에 저장하는 중입니다.";
    try {
      const result = await send(payload);
      if (started !== epoch) return;
      pending = undefined;
      const loaded = await reload();
      if (started !== epoch) return;
      busy = false;
      draw();
      saved(payload, result, loaded);
      if (dialog.open)
        status.textContent = loaded ? "저장했습니다." : "서버에 저장했습니다. 최신 내용을 확인해 주세요.";
    } catch (error) {
      if (started !== epoch) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      const stale = ["ENTRY_CONFLICT", "SPACE_CHANGED", "ENTRY_TARGET_CHANGED"].includes(error.message);
      const loaded = stale && (await reload());
      if (started !== epoch) return;
      busy = false;
      if (stale && loaded) conflict();
      status.textContent = stale
        ? loaded
          ? "다른 기기에서 변경했습니다. 갱신된 내용을 확인하고 다시 저장해 주세요."
          : "최신 내용을 불러오지 못했습니다. 연결을 확인해 주세요."
        : error.message === "KANBAN_NAME_EXISTS"
          ? "같은 섹션 이름이 있습니다."
          : error.message === "KANBAN_SECTION_LIMIT"
            ? "사용자 섹션은 최대 8개입니다."
            : error.message === "SPACE_LIMIT"
              ? "서버 저장 한도에 도달했습니다."
              : pending
                ? "저장 결과를 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다."
                : "입력한 내용을 확인해 주세요.";
      if (pending) retry.hidden = false;
    }
    draw();
    if (pending) retry.focus();
  }
  closeButton.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  retry.addEventListener("click", () => {
    if (pending) execute(pending);
  });
  return {
    save(command, head) {
      if (head !== undefined && !pending) execute({ ...command, head, opId: crypto.randomUUID() });
    },
    message(text) {
      status.textContent = text;
    },
    reset,
  };
}

export function mountKanbanSections(dialog, { current, send, reload, recover }) {
  const pick = (id) => dialog.querySelector("#kanban-section-" + id);
  const title = dialog.querySelector("h2");
  const list = pick("list");
  const editor = pick("form");
  const deletion = pick("delete");
  const note = pick("delete-note");
  const actions = pick("actions");
  const { name, color, icon } = editor.elements;
  const iconPreview = dialog.querySelector("#kanban-icon-preview");
  const buttons = Object.fromEntries(
    [...actions.querySelectorAll("button")].map((button) => [button.dataset.sectionAction, button]),
  );
  color.append(...SECTION_COLORS.map((id) => option(id, colors[id])));
  icon.append(option("", "기본 아이콘"), ...SECTION_ICONS.map(({ id, label }) => option(id, label)));
  let selection;
  let mode;
  let locked;
  let reviewedHead;
  const builtin = (id) => id === "todo" || id === "done";

  function controls() {
    const { order, sections } = current();
    const index = order.indexOf(selection);
    list.inert = Boolean(locked || mode);
    buttons.up.disabled = locked || index <= 0;
    buttons.down.disabled = locked || index < 0 || index >= order.length - 1;
    buttons.create.disabled = locked || sections.length >= SECTION_MAX;
    buttons.edit.disabled = locked || index < 0;
    buttons.delete.disabled = locked || index < 0 || builtin(selection);
    actions.hidden = Boolean(mode);
    editor.hidden = mode !== "edit" && mode !== "create";
    deletion.hidden = mode !== "delete";
    for (const control of [...editor.elements, ...deletion.elements]) control.disabled = locked;
  }
  function draw() {
    const { order, titles, icons, head } = current();
    reviewedHead = head;
    if (!order.includes(selection)) selection = order[0];
    list.replaceChildren(
      ...order.map((id) => {
        const row = element("li");
        row.dataset.kanbanSectionRow = id;
        const grip = element("button", "⠿");
        grip.type = "button";
        grip.className = "quiet kanban-handle";
        grip.dataset.kanbanSectionGrip = "";
        grip.setAttribute("aria-label", titles.get(id) + " 순서 이동");
        const choose = element("button");
        choose.type = "button";
        choose.className = "quiet kanban-section-label";
        choose.dataset.structurePick = "";
        choose.setAttribute("aria-pressed", String(id === selection));
        choose.append(sectionIcon(id, titles.get(id), icons[id]), element("span", titles.get(id)));
        choose.addEventListener("click", () => {
          selection = id;
          for (const button of list.querySelectorAll("[aria-pressed]"))
            button.setAttribute("aria-pressed", String(button === choose));
          controls();
        });
        row.append(grip, choose);
        return row;
      }),
    );
    controls();
  }
  function focusSelection(handle = false) {
    const row = [...list.children].find((candidate) => candidate.dataset.kanbanSectionRow === selection);
    (row?.querySelector(handle ? "[data-kanban-section-grip]" : "[data-structure-pick]") ?? title).focus();
  }
  function previewIcon() {
    const title = name.value || current().titles.get(selection) || "";
    iconPreview.replaceChildren(sectionIcon(mode === "create" ? "" : selection, title, icon.value));
  }
  function deleteNote() {
    const { titles, counts } = current();
    note.textContent = `${titles.get(selection)} 섹션을 삭제합니다. 이 섹션의 미완료 카드 ${counts.get(selection) ?? 0}개가 TODO로 이동합니다.`;
  }
  function begin(action) {
    const { titles, icons, sections } = current();
    mode = action;
    if (action === "delete") deleteNote();
    else {
      editor.reset();
      const section = action === "edit" && sections.find(({ id }) => id === selection);
      const fixed = action === "edit" && builtin(selection);
      name.closest("label").hidden = color.closest("label").hidden = fixed;
      name.required = !fixed;
      name.value = section?.name ?? "";
      color.value = section?.color ?? SECTION_COLORS[0];
      icon.value = action === "edit" ? (icons[selection] ?? "") : "";
      pick("form-title").textContent = action === "create" ? "새 섹션" : titles.get(selection) + " 편집";
      previewIcon();
    }
    controls();
    (action === "delete" ? deletion.querySelector("[data-back]") : name.required ? name : icon).focus();
  }
  const runner = mountSave(dialog, {
    send,
    reload,
    recover,
    lock(value) {
      locked = value;
      controls();
    },
    saved(payload, result) {
      if (payload.action === "section-create") selection = result.section;
      mode = undefined;
      draw();
      focusSelection(payload.action === "section-order");
    },
    conflict() {
      const { titles } = current();
      if (mode !== "create" && !titles.has(selection)) mode = undefined;
      if (mode === "delete") deleteNote();
      draw();
    },
  });
  function reorder(id, target, after) {
    if (locked || mode || id === target) return;
    const { order } = current();
    const next = moveColumn(order, id, order.indexOf(target) + Number(after));
    if (next.every((section, index) => section === order[index])) return;
    selection = id;
    runner.save({ action: "section-order", order: next }, reviewedHead);
  }

  enableCardReordering(list, reorder, "data-kanban-section-row", "data-kanban-section-grip");
  for (const direction of ["up", "down"]) {
    buttons[direction].addEventListener("click", () => {
      const { order } = current();
      const down = direction === "down";
      const target = order[order.indexOf(selection) + (down ? 1 : -1)];
      if (target) reorder(selection, target, down);
    });
  }
  for (const action of ["edit", "delete", "create"])
    buttons[action].addEventListener("click", () => begin(action));
  for (const back of dialog.querySelectorAll("[data-back]"))
    back.addEventListener("click", () => {
      mode = undefined;
      runner.message("");
      controls();
      focusSelection();
    });
  name.addEventListener("input", previewIcon);
  icon.addEventListener("change", previewIcon);
  editor.addEventListener("submit", (event) => {
    event.preventDefault();
    if (locked) return;
    const { sections } = current();
    const choice = icon.value || null;
    if (mode === "edit" && builtin(selection)) {
      runner.save({ action: "section-icon", section: selection, icon: choice }, reviewedHead);
      return;
    }
    const nameError = sectionNameProblem(name.value, sections, mode === "edit" ? selection : null);
    if (nameError) {
      runner.message(
        nameError === "duplicate"
          ? "같은 섹션 이름이 있습니다."
          : "섹션 이름은 1~20자로 입력해 주세요. TODO와 DONE은 기본 섹션 이름입니다.",
      );
      name.focus();
      return;
    }
    runner.save(
      {
        action: mode === "create" ? "section-create" : "section-edit",
        ...(mode === "edit" ? { section: selection } : {}),
        name: name.value.trim(),
        color: color.value,
        icon: choice,
      },
      reviewedHead,
    );
  });
  deletion.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!locked) runner.save({ action: "section-delete", section: selection }, reviewedHead);
  });
  return {
    open() {
      mode = undefined;
      runner.reset();
      draw();
      dialog.showModal();
      title.focus();
    },
    reset() {
      if (dialog.open) dialog.close();
      mode = selection = undefined;
      runner.reset();
    },
  };
}

export function mountKanbanCardAdd(dialog, { current, categoriesFor, send, reload, recover, saved }) {
  const form = dialog.querySelector("form");
  const sectionLabel = dialog.querySelector("#kanban-add-section");
  const { date, category, text } = form.elements;
  let section;
  function populate(preferred) {
    const categories = categoriesFor(date.value);
    category.replaceChildren(
      option("", "업무 선택"),
      ...categories.map(({ value }) => option(value.id, value.name)),
    );
    category.value = categories.some(({ value }) => value.id === preferred)
      ? preferred
      : categories.length === 1
        ? categories[0].value.id
        : "";
  }
  const runner = mountSave(dialog, {
    send,
    reload,
    recover,
    lock(value) {
      for (const field of form.elements) if (!field.matches("[data-retry]")) field.disabled = value;
    },
    saved(payload, result, loaded) {
      dialog.close();
      form.reset();
      saved(payload, result, loaded);
    },
    conflict() {
      populate(category.value);
      if (!current().titles.has(section))
        sectionLabel.textContent = "이 섹션이 삭제되었습니다. 창을 닫고 다시 선택해 주세요.";
    },
    close: () => !text.value.trim() || confirm("입력한 내용을 닫을까요?"),
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { titles, head } = current();
    if (!titles.has(section)) return;
    runner.save(
      { action: "card-create", section, date: date.value, category: category.value, text: text.value.trim() },
      head,
    );
  });
  date.addEventListener("change", () => populate(category.value));
  return {
    open(key, day, preferred) {
      section = key;
      form.reset();
      runner.reset();
      date.value = day;
      sectionLabel.textContent = current().titles.get(key) ?? "";
      populate(preferred);
      dialog.showModal();
      (category.value ? text : category).focus();
    },
    reset() {
      if (dialog.open) dialog.close();
      form.reset();
      runner.reset();
    },
  };
}
