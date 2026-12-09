/* global document, crypto, confirm, addEventListener, removeEventListener */
import { toneStatus } from "/assets/status-tone.js";

function warn(event) {
  event.preventDefault();
  event.returnValue = "";
}

function categoryOption(id, label) {
  const option = document.createElement("option");
  option.value = id;
  option.textContent = label;
  return option;
}

export function mountCategorySettings(dialog, { categories, tagsFor, send, reload, saved, recover }) {
  const form = dialog.querySelector("form");
  const choose = form.querySelector("#category-choice");
  const fields = form.querySelector("fieldset");
  const name = form.querySelector("#category-name");
  const color = form.elements.namedItem("category-color");
  const tags = form.querySelector(".category-tags .tag-filter-options");
  const tagsEmpty = form.querySelector("#category-tags-empty");
  const status = form.querySelector('[role="status"]');
  const save = form.querySelector('[type="submit"]');
  const refresh = form.querySelector("#category-refresh");
  const cancel = dialog.querySelector("#category-cancel");
  let base;
  let pending;
  let busy = false;
  let stale = false;
  let tagChoices = [];

  const options = () => categories().filter(({ target }) => target);
  const tagEdits = () => tagChoices.filter(({ input, linked }) => input.checked !== linked);
  const dirty = () =>
    base && (name.value !== base.value.name || color.value !== base.value.color || tagEdits().length > 0);

  function showTags(categoryId, preserved = new Map()) {
    tagChoices = categoryId
      ? tagsFor(categoryId).map(({ name, tag, link, linked, id }) => {
          const label = document.createElement("label");
          const input = document.createElement("input");
          input.type = "checkbox";
          input.checked = preserved.get(id) ?? linked;
          label.append(input, name);
          return { id, tag, link, linked, label, input };
        })
      : [];
    tags.replaceChildren(...tagChoices.map(({ label }) => label));
    tagsEmpty.hidden = tagChoices.length > 0;
  }

  function render() {
    choose.disabled = busy || Boolean(pending);
    fields.hidden = !base;
    fields.disabled = !base || busy || Boolean(pending);
    save.disabled = busy || stale || !dirty();
    save.textContent = pending && !busy ? "같은 요청 다시 시도" : "저장";
    refresh.hidden = !stale;
    refresh.disabled = busy;
    cancel.disabled = busy;
    if (dirty()) addEventListener("beforeunload", warn);
    else removeEventListener("beforeunload", warn);
  }

  function populate(rows) {
    const prompt = categoryOption("", "업무 선택");
    prompt.disabled = true;
    choose.replaceChildren(prompt, ...rows.map(({ value }) => categoryOption(value.id, value.name)));
  }

  function select(row) {
    base = row;
    pending = undefined;
    stale = false;
    choose.value = row?.value.id ?? "";
    name.value = row?.value.name ?? "";
    color.value = row?.value.color ?? "";
    showTags(row?.value.id);
    status.textContent = "";
    render();
  }

  function reset() {
    busy = false;
    select(undefined);
    if (dialog.open) dialog.close();
  }

  function dismiss() {
    if (busy || (dirty() && !confirm("편집한 업무 설정을 닫을까요?"))) return;
    reset();
  }

  choose.addEventListener("change", () => {
    if (dirty() && !confirm("현재 편집을 닫고 다른 업무를 선택할까요?")) {
      choose.value = base.value.id;
      return;
    }
    select(options().find(({ value }) => value.id === choose.value));
  });
  form.addEventListener("input", render);
  cancel.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  refresh.addEventListener("click", async () => {
    const previous = base;
    const preserveName = name.value !== previous.value.name;
    const preserveColor = color.value !== previous.value.color;
    const preservedTags = new Map(tagEdits().map(({ id, input }) => [id, input.checked]));
    busy = true;
    render();
    const loaded = await reload();
    if (!dialog.open || base !== previous) return;
    if (loaded) {
      const rows = options();
      const latest = rows.find(({ value }) => value.id === previous.value.id);
      populate(rows);
      if (latest) {
        base = latest;
        choose.value = latest.value.id;
        if (!preserveName) name.value = latest.value.name;
        if (!preserveColor) color.value = latest.value.color;
        showTags(latest.value.id, preservedTags);
        stale = false;
        status.textContent = `최신 업무 이름은 ‘${latest.value.name}’입니다. 입력을 확인해 주세요.`;
      } else {
        select(undefined);
        toneStatus(status, "선택한 업무를 찾을 수 없습니다.");
      }
    } else toneStatus(status, "업무를 다시 불러오지 못했습니다.");
    busy = false;
    render();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || stale || !dirty()) return;
    if (!name.value.trim()) {
      status.textContent = "업무 이름을 입력해 주세요.";
      name.focus();
      return;
    }
    pending ??= {
      edit: base.target,
      name: name.value,
      color: color.value,
      opId: crypto.randomUUID(),
      editedAt: new Date().toISOString(),
      tags: tagEdits().map(({ tag, link, input }) => ({ tag, link, on: input.checked })),
    };
    const sent = pending;
    busy = true;
    render();
    status.textContent = "업무를 저장하는 중입니다.";
    try {
      await send(sent);
      if (pending !== sent) return;
      reset();
      await saved();
    } catch (error) {
      if (pending !== sent) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      stale = ["CATEGORY_CONFLICT", "SPACE_CHANGED"].includes(error.message);
      status.textContent = stale
        ? "다른 기기에서 업무가 바뀌었습니다. 최신 업무를 확인해 주세요."
        : error.message === "READ_ONLY"
          ? "지금은 업무를 읽기만 할 수 있습니다."
          : error.message === "SPACE_LIMIT"
            ? "저장 한도에 도달했습니다."
            : error.status === 400
              ? "업무 이름, 색상과 선택한 태그를 확인해 주세요."
              : "저장을 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다.";
      busy = false;
      render();
    }
  });
  return {
    open(category) {
      if (dialog.open) return;
      const rows = options();
      populate(rows);
      select(rows.find(({ value }) => value.id === category) ?? (rows.length === 1 ? rows[0] : null));
      dialog.showModal();
      (base ? name : choose).focus();
    },
    reset,
  };
}
