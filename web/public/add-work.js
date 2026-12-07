/* global document, crypto */
import { normalizeCategoryName } from "/assets/category-data.js";
import { normalizeTagName, tagNameProblem } from "/assets/tag-data.js";
import { toneStatus } from "/assets/status-tone.js";

export function mountAddWork(dialog, { date, categories, tags, defaults, send, reload, onDone, recover }) {
  const form = dialog.querySelector("form");
  const input = dialog.querySelector("#add-work-name");
  const newTags = dialog.querySelector("#add-work-new-tags");
  const choices = dialog.querySelector(".add-work-tag-list");
  const status = dialog.querySelector("[role=status]");
  const close = dialog.querySelector("#add-work-close");
  let sourceDate;
  let pending;
  let busy = false;

  function buildChoices(selected) {
    choices.replaceChildren();
    for (const { value, target } of tags()) {
      if (!target) continue;
      const label = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.value = value.id;
      check.checked = selected.has(value.id);
      label.append(check, " " + value.name);
      choices.append(label);
    }
    if (!choices.children.length) choices.textContent = "등록된 태그가 없습니다.";
  }

  close.addEventListener("click", () => {
    if (!busy) dialog.close();
  });
  dialog.addEventListener("cancel", (event) => {
    if (busy) event.preventDefault();
  });
  form.addEventListener("input", () => {
    pending = undefined;
    status.textContent = "";
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    const existing = categories();
    const name = normalizeCategoryName(input.value);
    if (!name || existing.some(({ value }) => value.name.toLowerCase() === name.toLowerCase())) {
      toneStatus(status, name ? "이미 있는 업무 이름입니다." : "업무 이름을 입력해 주세요.");
      input.focus();
      return;
    }
    const allTags = tags();
    const selected = new Set([...choices.querySelectorAll("input:checked")].map((control) => control.value));
    const draft = [];
    let order = Math.max(0, ...allTags.map(({ value }) => value.sort_order));
    for (const raw of newTags.value.split(/\r?\n/)) {
      const label = normalizeTagName(raw);
      if (!label) continue;
      const match = allTags.find(({ value }) => value.name.toLowerCase() === label.toLowerCase());
      if (match) {
        selected.add(match.value.id);
        continue;
      }
      const problem = tagNameProblem(
        label,
        draft.map((tag) => tag.name),
      );
      if (problem || draft.length >= 50) {
        toneStatus(status, problem || "새 태그는 한 번에 최대 50개까지 만들 수 있습니다.");
        return;
      }
      draft.push({ id: crypto.randomUUID(), name: label, order: ++order });
    }
    pending ??= {
      opId: crypto.randomUUID(),
      date: sourceDate,
      editedAt: new Date().toISOString(),
      category: {
        name,
        color: "c" + ((existing.length % 8) + 1),
        order: Math.max(0, ...existing.map(({ value }) => value.sort_order)) + 1,
        tags: allTags
          .filter(({ value, target }) => target && selected.has(value.id))
          .map(({ target }) => target),
        newTags: draft,
      },
    };
    const again = event.submitter?.value === "again";
    busy = true;
    for (const control of [...form.elements, close]) control.disabled = true;
    status.textContent = "업무를 추가하는 중입니다.";
    try {
      const { categoryId } = await send(pending);
      const savedTags = pending.category.newTags;
      pending = undefined;
      if (!again) dialog.close();
      await reload();
      onDone(categoryId, name, again);
      if (again) {
        for (const { id } of savedTags) selected.add(id);
        buildChoices(selected);
        input.value = "";
        newTags.value = "";
        status.textContent = name + " 업무를 추가했습니다.";
      }
    } catch (error) {
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status === 409) {
        pending = undefined;
        await reload();
        buildChoices(selected);
      }
      toneStatus(
        status,
        error.status === 409
          ? "업무 또는 태그 목록이 바뀌었습니다. 내용을 확인해 주세요."
          : "업무를 추가하지 못했습니다. 다시 시도해 주세요.",
      );
    } finally {
      busy = false;
      for (const control of [...form.elements, close]) control.disabled = false;
      if (again && dialog.open) input.focus();
    }
  });
  return (workDate = date()) => {
    sourceDate = workDate;
    pending = undefined;
    input.value = "";
    newTags.value = "";
    status.textContent = "";
    dialog.querySelector("#add-work-date").textContent = workDate + " 기준 주";
    buildChoices(new Set(defaults()));
    dialog.showModal();
    input.focus();
  };
}
