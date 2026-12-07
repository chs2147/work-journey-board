/* global document, URL */
import { iconLabel } from "/assets/web-icons.js";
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
