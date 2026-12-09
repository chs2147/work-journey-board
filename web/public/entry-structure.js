/* global document, crypto, confirm */
import { enableCardReordering } from "/assets/kanban.js";
import { toneStatus } from "/assets/status-tone.js";

const messages = {
  ENTRY_CONFLICT: "다른 기기에서 기록이 바뀌었습니다. 최신 기록을 불러와 주세요.",
  SPACE_CHANGED: "다른 기기에서 기록이 바뀌었습니다. 최신 기록을 불러와 주세요.",
  ENTRY_TARGET_CHANGED: "대상 업무를 확인할 수 없습니다. 최신 기록을 불러와 주세요.",
  ENTRY_POSITION_UNAVAILABLE: "이 위치로 옮기거나 기록 구조를 바꿀 수 없습니다.",
  SPACE_LIMIT: "저장 한도에 도달했습니다.",
  READ_ONLY: "지금은 기록을 읽기만 할 수 있습니다.",
};

export function mountEntryStructure(
  dialog,
  { sourceFor, cellFor, categoriesFor, send, reload, moved, recover },
) {
  const pick = (id) => dialog.querySelector("#entry-structure-" + id);
  const list = pick("list");
  const title = pick("title");
  const label = pick("cell");
  const actions = pick("actions");
  const form = pick("confirm");
  const date = pick("date");
  const category = pick("category");
  const targetFields = pick("target");
  const status = pick("status");
  const refresh = pick("refresh");
  const retry = pick("retry");
  const close = pick("close");
  const submit = form.querySelector('[type="submit"]');
  const buttons = new Map(
    [...actions.querySelectorAll("button")].map((button) => [button.dataset.action, button]),
  );
  let current;
  let key;
  let staged;
  let pending;
  let busy = false;
  let stale = false;

  function enabled(action, selected) {
    const rows = current?.rows ?? [];
    const index = rows.findIndex((row) => row.key === selected);
    if (index < 0 || !rows[index].edit) return false;
    const child = rows[index].depth === 1;
    switch (action) {
      case "indent":
        return !child && index > 0;
      case "outdent":
        return child;
      case "up":
        return index > (child ? 1 : 0);
      case "down":
        return child ? index + 1 < rows.length : rows.slice(index + 1).some((row) => row.depth === 0);
      default:
        return true;
    }
  }

  function controls() {
    const locked = busy || stale || Boolean(pending);
    list.inert = locked || Boolean(staged);
    actions.hidden = Boolean(staged);
    for (const [action, button] of buttons) button.disabled = locked || !enabled(action, key);
    form.hidden = !staged;
    targetFields.hidden = staged !== "place";
    date.required = category.required = staged === "place";
    targetFields.disabled = locked;
    submit.disabled = locked || (staged === "place" && (!date.value || !category.value));
    submit.className = staged === "delete" ? "delete-action" : "primary";
    submit.textContent = staged === "delete" ? "기록 삭제" : "옮기기";
    pick("cancel").disabled = busy || Boolean(pending);
    close.disabled = busy;
    refresh.hidden = !stale;
    refresh.disabled = busy;
    retry.hidden = !pending || busy;
  }

  function drawRows(focus = false) {
    label.textContent = `${current.name} · ${current.date}`;
    list.replaceChildren(
      ...current.rows.map((row) => {
        const item = document.createElement("li");
        item.dataset.structureRow = row.key;
        item.dataset.depth = String(row.depth);
        const grip = document.createElement("button");
        grip.type = "button";
        grip.className = "quiet kanban-handle";
        grip.textContent = "⠿";
        grip.dataset.structureGrip = "";
        grip.disabled = !row.edit || current.rows.length < 2;
        grip.setAttribute("aria-label", row.text.slice(0, 70) + " 순서 이동");
        grip.setAttribute("aria-description", "드래그하거나 위·아래 화살표로 순서를 바꿉니다.");
        const choose = document.createElement("button");
        choose.type = "button";
        choose.className = "quiet";
        choose.dataset.structurePick = "";
        choose.textContent = row.text.length > 180 ? row.text.slice(0, 180) + "…" : row.text;
        choose.setAttribute("aria-pressed", String(row.key === key));
        choose.setAttribute("aria-description", row.depth === 0 ? "본 항목" : "세부 항목");
        choose.addEventListener("click", () => {
          key = row.key;
          status.textContent = "";
          drawRows(true);
        });
        item.append(grip, choose);
        return item;
      }),
    );
    controls();
    if (focus) (list.querySelector('[aria-pressed="true"]') ?? title).focus();
  }

  function fillCategories() {
    const previous = category.value || current.categoryKey;
    category.replaceChildren(
      ...categoriesFor(date.value).map(({ key, value }) => {
        const option = document.createElement("option");
        option.value = key;
        option.textContent = value.name;
        return option;
      }),
    );
    if ([...category.options].some((option) => option.value === previous)) category.value = previous;
    controls();
  }

  function stage(action) {
    staged = action;
    const index = current.rows.findIndex((row) => row.key === key);
    const row = current.rows[index];
    let count = 1;
    if (row.depth === 0) while (current.rows[index + count]?.depth === 1) count++;
    const range = count > 1 ? `선택한 본 항목과 세부 항목 ${count - 1}개` : "선택한 기록";
    pick("scope").textContent =
      action === "delete"
        ? `${range}를 삭제합니다. 연결된 메모와 자료는 남으며 이 기록으로 이어지는 연결이 해제됩니다.`
        : `${range}를 대상 칸 맨 아래로 옮깁니다.`;
    if (action === "place") {
      date.value = current.date;
      fillCategories();
    }
    controls();
    (action === "delete" ? pick("cancel") : date).focus();
  }

  function reset() {
    current = key = staged = pending = undefined;
    busy = stale = false;
    if (dialog.open) dialog.close();
  }

  function dismiss() {
    if (busy || (pending && !confirm("저장 결과를 확인하지 못했습니다. 이 화면을 닫을까요?"))) return;
    reset();
  }

  async function refreshCell() {
    const previous = current;
    const loaded = await reload();
    if (!dialog.open || current !== previous) return false;
    if (!loaded) return false;
    current = cellFor(previous.date, previous.categoryId);
    if (!current.rows.some((row) => row.key === key)) key = current.rows[0]?.key;
    return true;
  }

  async function execute(payload, selected) {
    pending = { payload, selected };
    busy = true;
    controls();
    status.textContent = "저장하는 중입니다.";
    const inFlight = pending;
    try {
      await send(payload);
    } catch (error) {
      if (pending !== inFlight) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      stale = ["ENTRY_CONFLICT", "SPACE_CHANGED", "ENTRY_TARGET_CHANGED"].includes(error.message);
      busy = false;
      status.textContent =
        messages[error.message] ?? "저장을 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다.";
      controls();
      (stale ? refresh : pending ? retry : title).focus();
      return;
    }
    if (pending !== inFlight) return;
    if (
      payload.target &&
      (payload.target.date !== current.date || payload.target.category !== current.categoryKey)
    ) {
      reset();
      moved(payload.target.date, selected);
      return;
    }
    pending = staged = undefined;
    key = selected;
    const loaded = await refreshCell();
    if (!dialog.open) return;
    busy = false;
    stale = !loaded;
    status.textContent = loaded
      ? payload.action === "delete"
        ? "선택한 기록을 삭제했습니다."
        : "기록 구조를 저장했습니다."
      : "저장했습니다. 최신 기록을 불러와 주세요.";
    drawRows(loaded);
  }

  function request(selected, action, target) {
    if (busy || stale || pending || !enabled(action, selected)) return;
    const source = current.rows.find((row) => row.key === selected);
    execute(
      {
        action,
        edit: source.edit,
        head: current.head,
        opId: crypto.randomUUID(),
        ...(target ? { target } : {}),
      },
      selected,
    );
  }

  enableCardReordering(
    list,
    (source, anchor, after) => {
      if (!staged)
        request(source, "place", { date: current.date, category: current.categoryKey, anchor, after });
    },
    "data-structure-row",
    "data-structure-grip",
    (source, direction) => {
      if (!staged) request(source, direction);
    },
  );
  for (const [action, button] of buttons) {
    button.addEventListener("click", () => {
      if (["place", "delete"].includes(action)) stage(action);
      else request(key, action);
    });
  }
  date.addEventListener("change", fillCategories);
  category.addEventListener("change", controls);
  close.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  pick("cancel").addEventListener("click", () => {
    const previous = staged;
    staged = undefined;
    controls();
    buttons.get(previous)?.focus();
  });
  retry.addEventListener("click", () => {
    if (pending && !busy) execute(pending.payload, pending.selected);
  });
  refresh.addEventListener("click", async () => {
    busy = true;
    controls();
    const loaded = await refreshCell();
    if (!dialog.open) return;
    busy = false;
    stale = !loaded;
    if (loaded) staged = undefined;
    if (loaded) status.textContent = "최신 기록을 불러왔습니다.";
    else toneStatus(status, "기록을 다시 불러오지 못했습니다.");
    drawRows(loaded);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (staged === "delete") request(key, staged);
    else if (staged === "place" && date.value && category.value) {
      if (date.value === current.date && category.value === current.categoryKey) {
        status.textContent = "다른 날짜나 업무를 선택해 주세요.";
        return;
      }
      request(key, staged, { date: date.value, category: category.value, anchor: null, after: false });
    }
  });

  return {
    open(selected, action) {
      if (dialog.open) return;
      current = sourceFor(selected);
      if (!current) return;
      key = selected;
      status.textContent = "";
      drawRows();
      dialog.showModal();
      list.querySelector('[aria-pressed="true"]')?.focus();
      if (buttons.has(action) && enabled(action, key)) {
        if (action === "delete" || action === "place") stage(action);
        else request(key, action);
      }
    },
    reset,
  };
}
