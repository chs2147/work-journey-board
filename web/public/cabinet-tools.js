/* global document, URL */
import { iconGlyph, iconLabel } from "/assets/web-icons.js";
import { enableCardReordering } from "/assets/kanban.js";
import { mountSyncSave } from "/assets/sync-save.js";

const pick = (id) => document.getElementById("cabinet-" + id);

function button(label, action) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = "quiet";
  node.textContent = label;
  if (action) node.addEventListener("click", action);
  return node;
}

export function mountCabinetTools({ current, send, reload, recover, select }) {
  const add = pick("add-link");
  const order = pick("order-links");
  const editor = pick("link-dialog");
  const sort = pick("order-dialog");
  const list = pick("order-list");
  const form = editor.querySelector("form");
  const fields = pick("link-fields");
  const choices = pick("link-work");
  const { url, title } = form.elements;
  let editing;
  let formHead;
  let orderHead;

  function populate(defaultWork) {
    const { links, categories, head } = current();
    const entry = links.find(({ key }) => key === editing);
    formHead = editing && !entry ? undefined : head;
    pick("link-title").textContent = editing ? "업무 연결" : "링크 등록";
    fields.hidden = Boolean(editing);
    url.required = !editing;
    const selected = new Set(editing ? entry?.categories.map(({ id }) => id) : [defaultWork]);
    choices.replaceChildren();
    for (const { key, value } of categories) {
      const label = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.value = key;
      check.checked = selected.has(value.id);
      label.append(check, value.name);
      choices.append(label);
    }
    if (!categories.length) choices.textContent = "등록된 업무가 없습니다.";
  }

  const edit = mountSyncSave(editor, {
    send,
    reload,
    recover,
    lock(locked) {
      for (const item of form.elements) {
        if (!item.matches("[data-retry], [data-close]")) item.disabled = locked;
      }
      form.querySelector('[type="submit"]').disabled = locked || formHead === undefined;
    },
    saved(payload, { key }, loaded) {
      editor.close();
      select(key, payload.action, loaded);
    },
    conflict: () => populate(),
  });

  function openEditor(key, work) {
    if (editor.open) return;
    editing = key;
    form.reset();
    populate(work);
    edit.reset();
    editor.showModal();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const categories = [...choices.querySelectorAll("input:checked")].map(({ value }) => value);
    if (categories.length > 500) return edit.message("한 번에 업무를 500개까지 연결할 수 있습니다.");
    if (editing) return edit.save({ action: "bindings", key: editing, categories }, formHead);
    const address = url.value.trim();
    try {
      const candidate = new URL(address);
      if (
        !/^https?:\/\/[^/]/i.test(address) ||
        candidate.username ||
        candidate.password ||
        address.split(/[/?#]/)[2]?.includes("@") ||
        /[\s\\]/u.test(address)
      )
        throw Error();
      edit.save(
        {
          action: "create",
          title: title.value.trim().replace(/\s+/gu, " ") || candidate.hostname.slice(0, 200),
          url: address,
          categories,
        },
        formHead,
      );
    } catch {
      edit.message("계정 정보가 포함되지 않은 HTTP 또는 HTTPS 주소를 입력해 주세요.");
      url.focus();
    }
  });

  function move(key, target, after) {
    const rest = [...list.children].map((row) => row.dataset.cabinetRow).filter((row) => row !== key);
    const position = rest.indexOf(target);
    if (position >= 0)
      orderSave.save({ action: "move", key, before: rest[position + Number(after)] ?? null }, orderHead);
  }

  function drawOrder(focus) {
    const { links, head } = current();
    orderHead = head;
    list.replaceChildren();
    for (const [index, entry] of links.entries()) {
      const row = document.createElement("li");
      row.dataset.cabinetRow = entry.key;
      const name = document.createElement("strong");
      name.textContent = entry.value.title || "링크";
      const grip = button("⋮⋮");
      grip.classList.add("kanban-handle");
      grip.setAttribute("data-cabinet-grip", "");
      grip.setAttribute("aria-label", name.textContent + " 순서 이동");
      grip.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown");
      const up = button("", () => move(entry.key, links[index - 1]?.key, false));
      const down = button("", () => move(entry.key, links[index + 1]?.key, true));
      up.classList.add("web-order-icon");
      down.classList.add("web-order-icon");
      up.innerHTML = iconLabel("up", "");
      down.innerHTML = iconLabel("down", "");
      up.setAttribute("aria-label", name.textContent + " 위로");
      down.setAttribute("aria-label", name.textContent + " 아래로");
      up.dataset.edge = String(index === 0);
      down.dataset.edge = String(index === links.length - 1);
      row.append(grip, name, up, down);
      list.append(row);
    }
    if (focus) {
      const grip = list.querySelector(`[data-cabinet-row="${focus}"] [data-cabinet-grip]`);
      if (grip) grip.focus();
      else sort.querySelector("[data-close]").focus();
    }
  }

  const orderSave = mountSyncSave(sort, {
    send,
    reload,
    recover,
    lock(locked) {
      for (const control of list.querySelectorAll("button")) {
        control.disabled = locked || orderHead === undefined || control.dataset.edge === "true";
      }
    },
    saved(payload, result, loaded) {
      if (loaded) drawOrder(result.key);
    },
    conflict: () => drawOrder(),
  });
  enableCardReordering(list, move, "data-cabinet-row", "data-cabinet-grip");
  add.addEventListener("click", () => openEditor(undefined, current().work));
  order.addEventListener("click", () => {
    drawOrder();
    orderSave.reset();
    sort.showModal();
  });

  return {
    update() {
      const { head, links } = current();
      add.hidden = head === undefined;
      order.hidden = head === undefined || links.length < 2;
    },
    bindingButton(key) {
      return button("업무 연결", () => openEditor(key));
    },
    reset() {
      for (const dialog of [editor, sort]) if (dialog.open) dialog.close();
      edit.reset();
      orderSave.reset();
      choices.replaceChildren();
      list.replaceChildren();
      form.reset();
    },
  };
}

export function mountCabiNoteManagement({ current, send, reload, recover, selected }) {
  const create = pick("add-note");
  const dialog = pick("note-manage");
  const form = dialog.querySelector("form");
  const fields = pick("note-create-fields");
  const message = pick("note-confirm-text");
  const submit = form.querySelector('[type="submit"]');
  const { category, title } = form.elements;
  let action;
  let noteKey;

  function populate() {
    const { categories, work, note } = current(noteKey);
    const creating = action === "create";
    const moving = action === "move";
    fields.hidden = !creating && !moving;
    title.closest("label").hidden = !creating;
    message.hidden = creating || moving;
    category.required = creating || moving;
    const name = creating
      ? "신규 업무노트"
      : moving
        ? "다른 업무로 옮기기"
        : action === "delete"
          ? "업무노트 삭제"
          : note?.value.deleteLocked
            ? "삭제 잠금 해제"
            : "삭제 잠금";
    pick("note-manage-title").textContent = name;
    submit.textContent = creating ? "만들고 편집" : name;
    submit.classList.toggle("danger-action", action === "delete");
    if (creating || moving) {
      const selected = category.value || work;
      category.replaceChildren();
      for (const { value, target } of categories) {
        if (!target || (moving && value.id === note?.value.category_id)) continue;
        const option = document.createElement("option");
        option.value = value.id;
        option.textContent = value.name;
        category.append(option);
      }
      if ([...category.options].some(({ value }) => value === selected)) category.value = selected;
    } else {
      message.textContent = !note
        ? "이미 삭제된 업무노트입니다."
        : action === "delete"
          ? `‘${note.value.title}’ 업무노트와 첨부 이미지를 삭제할까요?`
          : note.value.deleteLocked
            ? "이 업무노트를 삭제할 수 있도록 잠금을 해제합니다."
            : "이 업무노트를 삭제할 수 없도록 잠급니다.";
    }
  }

  const editor = mountSyncSave(dialog, {
    send,
    reload,
    recover,
    errors: { NOTE_DELETE_LOCKED: "삭제 잠금을 해제한 뒤 다시 시도해 주세요." },
    lock(locked) {
      const { note } = current(noteKey);
      category.disabled = locked || !["create", "move"].includes(action);
      title.disabled = locked || action !== "create";
      submit.disabled =
        locked ||
        (action === "create"
          ? !category.value
          : !note?.note ||
            (action === "move" && !category.value) ||
            (action === "delete" && (!note.remove || note.value.deleteLocked)));
    },
    saved(payload, result, loaded) {
      dialog.close();
      selected(result.key, payload.action, loaded);
    },
    conflict: populate,
  });

  function open(kind, key) {
    action = kind;
    noteKey = key;
    form.reset();
    category.replaceChildren();
    populate();
    editor.reset();
    dialog.showModal();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { categories, head, note, assets } = current(noteKey);
    if (action === "create" || action === "move") {
      const proof = categories.find(({ value }) => value.id === category.value)?.target;
      if (proof)
        editor.save(
          {
            action,
            category: proof,
            ...(action === "move" ? { note: note?.note } : { title: title.value }),
            editedAt: new Date().toISOString(),
          },
          head,
        );
    } else if (note?.note) {
      if (action === "lock") editor.save({ action, note: note.note, locked: !note.value.deleteLocked }, head);
      else if (note.remove) editor.save({ action, note: note.remove, assets }, head);
    }
  });
  create.addEventListener("click", () => open("create"));

  return {
    update() {
      const { head, categories } = current();
      create.hidden = head === undefined;
      create.disabled = !categories.some(({ target }) => target);
      create.title = create.disabled ? "업무를 먼저 추가해 주세요." : "신규 업무노트";
    },
    actions(note) {
      const row = document.createElement("div");
      row.className = "actions cabi-note-management";
      if (current().head === undefined || !note.note) return row;
      const locked = note.value.deleteLocked;
      for (const [kind, icon, name] of [
        ["move", "move", "다른 업무로 옮기기"],
        ["lock", locked ? "lock" : "unlock", locked ? "삭제 잠금 해제" : "삭제 잠금"],
        ["delete", "trash", "업무노트 삭제"],
      ]) {
        const control = button(name, () => open(kind, note.key));
        control.classList.add("web-icon-button");
        control.innerHTML = iconGlyph(icon);
        control.setAttribute("aria-label", name);
        control.title = name;
        if (kind === "delete") {
          control.classList.add("danger-action");
          control.disabled = locked || !note.remove;
        }
        if (kind === "move")
          control.disabled = !current().categories.some(
            ({ value, target }) => target && value.id !== note.value.category_id,
          );
        row.append(control);
      }
      return row;
    },
    reset() {
      if (dialog.open) dialog.close();
      editor.reset();
    },
  };
}
