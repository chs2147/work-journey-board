/* global document, crypto, confirm, addEventListener, removeEventListener */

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

export function mountCategorySettings(dialog, { categories, send, reload, saved, recover }) {
  const form = dialog.querySelector("form");
  const choose = form.querySelector("#category-choice");
  const fields = form.querySelector("fieldset");
  const name = form.querySelector("#category-name");
  const color = form.querySelector("#category-color");
  const status = form.querySelector('[role="status"]');
  const save = form.querySelector('[type="submit"]');
  const refresh = form.querySelector("#category-refresh");
  const cancel = form.querySelector("#category-cancel");
  let base;
  let pending;
  let busy = false;
  let stale = false;

  const options = () => categories().filter(({ target }) => target);
  const dirty = () => base && (name.value.trim() !== base.value.name || color.value !== base.value.color);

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
        stale = false;
        status.textContent = `서버의 최신 업무 이름은 ‘${latest.value.name}’입니다. 입력을 확인해 주세요.`;
      } else {
        select(undefined);
        status.textContent = "선택한 업무를 찾을 수 없습니다.";
      }
    } else status.textContent = "업무를 다시 불러오지 못했습니다.";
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
      name: name.value.trim(),
      color: color.value,
      opId: crypto.randomUUID(),
      editedAt: new Date().toISOString(),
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
            ? "서버 저장 한도에 도달했습니다."
            : error.status === 400
              ? "업무 이름과 색상을 확인해 주세요."
              : "저장을 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다.";
      busy = false;
      render();
    }
  });
  return {
    open() {
      if (dialog.open) return;
      const rows = options();
      populate(rows);
      select(rows.length === 1 ? rows[0] : null);
      dialog.showModal();
      (base ? name : choose).focus();
    },
    reset,
  };
}
