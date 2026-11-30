/* global document, crypto, confirm */

const labels = { complete: "선택 완료", reopen: "선택 완료 취소" };
const maxSelection = 500;

export function bulkCandidates(rows, selected, action) {
  const reopening = action === "reopen";
  const eligible = (row) => row.edit && Boolean(row.doneAt && !row.flagged) === reopening;
  const keys = rows.filter((row) => selected.has(row.key) && eligible(row)).map((row) => row.key);
  const explicit = new Set(keys);
  let includedParent;
  let previousCell;
  const affected = rows.filter((row) => {
    if (row.cell !== previousCell) includedParent = undefined;
    previousCell = row.cell;
    if (row.depth === 0) includedParent = explicit.has(row.key) ? row : undefined;
    return (
      eligible(row) &&
      (explicit.has(row.key) ||
        (row.depth === 1 && includedParent && (!reopening || row.doneAt === includedParent.doneAt)))
    );
  });
  return { keys, affected };
}

export function mountEntryBulk(dialog, { sourceFor, cellFor, send, reload, recover }) {
  const pick = (name) => dialog.querySelector("#entry-bulk-" + name);
  const title = pick("title");
  const label = pick("cell");
  const list = pick("list");
  const all = pick("select-all");
  const confirmBox = pick("confirm");
  const scope = pick("scope");
  const status = pick("status");
  const refresh = pick("refresh");
  const retry = pick("retry");
  const close = pick("close");
  const cancel = pick("cancel");
  const submit = confirmBox.querySelector('button[type="submit"]');
  const actionButtons = [...dialog.querySelectorAll("[data-bulk-action]")];
  let current;
  let selected = new Set();
  let staged;
  let pending;
  let busy = false;
  let stale = false;

  function controls() {
    const locked = busy || stale || Boolean(pending);
    list.disabled = locked || Boolean(staged);
    const editableCount = current?.rows.filter((row) => row.edit && row.selectable !== false).length ?? 0;
    all.checked = Boolean(editableCount && selected.size === editableCount);
    all.indeterminate = selected.size > 0 && !all.checked;
    all.disabled = !editableCount || locked || Boolean(staged);
    for (const button of actionButtons) {
      const { keys } = bulkCandidates(current?.rows ?? [], selected, button.dataset.bulkAction);
      button.disabled = !keys.length || selected.size > maxSelection || locked || Boolean(staged);
    }
    confirmBox.hidden = !staged;
    submit.disabled = locked;
    cancel.disabled = busy || Boolean(pending);
    close.disabled = busy;
    retry.hidden = !pending || busy;
    refresh.hidden = !stale;
    refresh.disabled = busy;
  }

  function draw() {
    label.textContent = current.date ? `${current.name} · ${current.date}` : current.name;
    list.replaceChildren(
      ...current.rows.map((row) => {
        const label = document.createElement("label");
        label.dataset.depth = String(row.depth);
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = row.key;
        input.checked = selected.has(row.key);
        input.disabled = !row.edit || row.selectable === false;
        const text = document.createElement("span");
        text.textContent = row.text;
        if (row.context) {
          const context = document.createElement("small");
          context.className = "entry-bulk-context";
          context.textContent = row.context;
          text.prepend(context);
        }
        const state = document.createElement("small");
        state.textContent = row.doneAt && !row.flagged ? "완료" : "미완료";
        label.append(input, text, state);
        return label;
      }),
    );
    controls();
  }

  function reset() {
    current = staged = pending = undefined;
    selected.clear();
    busy = stale = false;
    if (dialog.open) dialog.close();
  }

  function dismiss() {
    if (busy || (pending && !confirm("저장 결과를 확인하지 못했습니다. 이 화면을 닫을까요?"))) return;
    reset();
  }

  function selectUpdated() {
    status.textContent =
      selected.size > maxSelection ? `한 번에 최대 ${maxSelection}개를 선택해 주세요.` : "";
    controls();
  }

  async function reloadCurrent() {
    const previous = current;
    const loaded = await reload();
    if (!loaded || !dialog.open || current !== previous) return false;
    current = cellFor(previous.date, previous.categoryId);
    selected = new Set(
      current.rows.filter(({ key, edit }) => edit && selected.has(key)).map(({ key }) => key),
    );
    return true;
  }

  async function execute(payload) {
    if (busy) return;
    pending = payload;
    busy = true;
    controls();
    status.textContent = "서버에 상태를 저장하는 중입니다.";
    let result;
    try {
      result = await send(payload);
    } catch (error) {
      if (pending !== payload) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      stale = ["ENTRY_CONFLICT", "SPACE_CHANGED"].includes(error.message);
      busy = false;
      status.textContent = stale
        ? "다른 기기에서 기록이 바뀌었습니다. 최신 기록을 불러와 주세요."
        : error.message === "ENTRY_POSITION_UNAVAILABLE"
          ? "겹치는 기록 순서를 정리한 뒤 다시 시도해 주세요."
          : pending
            ? "저장을 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다."
            : "기록 상태를 바꿀 수 없습니다.";
      controls();
      (pending ? retry : stale ? refresh : title).focus();
      return;
    }
    if (pending !== payload) return;
    pending = staged = undefined;
    selected.clear();
    const loaded = await reloadCurrent();
    if (!dialog.open) return;
    busy = false;
    stale = !loaded;
    status.textContent = loaded
      ? `${result.count}개 기록을 ${payload.action === "complete" ? "완료" : "완료 취소"}했습니다.`
      : "서버에 저장했습니다. 최신 기록을 불러와 주세요.";
    draw();
    title.focus();
  }

  list.addEventListener("change", ({ target }) => {
    if (target.type !== "checkbox") return;
    if (target.checked) selected.add(target.value);
    else selected.delete(target.value);
    selectUpdated();
  });
  all.addEventListener("change", () => {
    selected = new Set(
      all.checked
        ? current.rows.filter((row) => row.edit && row.selectable !== false).map((row) => row.key)
        : [],
    );
    draw();
    selectUpdated();
  });
  for (const button of actionButtons) {
    button.addEventListener("click", () => {
      const action = button.dataset.bulkAction;
      const { keys, affected } = bulkCandidates(current.rows, selected, action);
      if (!keys.length || selected.size > maxSelection) return;
      staged = {
        action,
        keys,
        head: current.head,
        opId: crypto.randomUUID(),
        ...(current.scope ? { scope: current.scope } : {}),
      };
      const parents = affected.filter((row) => row.depth === 0).length;
      scope.textContent = `본 항목 ${parents}개와 세부 항목 ${affected.length - parents}개를 ${action === "complete" ? "완료" : "완료 취소"}합니다.`;
      submit.textContent = labels[action];
      controls();
      cancel.focus();
    });
  }
  confirmBox.addEventListener("submit", (event) => {
    event.preventDefault();
    if (staged && !stale && !pending) execute(staged);
  });
  cancel.addEventListener("click", () => {
    staged = undefined;
    controls();
    title.focus();
  });
  refresh.addEventListener("click", async () => {
    busy = true;
    controls();
    const loaded = await reloadCurrent();
    if (!dialog.open) return;
    if (loaded) staged = undefined;
    busy = false;
    stale = !loaded;
    status.textContent = loaded
      ? "최신 기록을 불러왔습니다. 대상을 다시 확인해 주세요."
      : "기록을 불러오지 못했습니다.";
    draw();
    if (loaded) title.focus();
  });
  retry.addEventListener("click", () => {
    if (pending) execute(pending);
  });
  close.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });

  return {
    open(key) {
      if (dialog.open) return;
      current = sourceFor(key);
      if (!current) return;
      if (key && current.rows.some((row) => row.key === key && row.edit && row.selectable !== false))
        selected.add(key);
      status.textContent = "";
      draw();
      dialog.showModal();
      title.focus();
    },
    reset,
  };
}
