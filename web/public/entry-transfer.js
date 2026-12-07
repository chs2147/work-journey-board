/* global crypto, confirm, location */
import { toneStatus } from "/assets/status-tone.js";

const actions = { move: "옮기기", copy: "복제하기" };

export function mountEntryTransfer(dialog, { sourceFor, send, reload, recover, targetUrl }) {
  const form = dialog.querySelector("form");
  const title = dialog.querySelector("h2");
  const sourceLabel = form.querySelector("#entry-transfer-source");
  const scope = form.querySelector("#entry-transfer-scope");
  const date = form.querySelector("input");
  const status = form.querySelector('[role="status"]');
  const submit = form.querySelector('[type="submit"]');
  const refresh = form.querySelector("#entry-transfer-refresh");
  const cancel = dialog.querySelector("#entry-transfer-cancel");
  let source;
  let mode;
  let payload;
  let busy = false;
  let stale = false;

  function describe() {
    sourceLabel.textContent = `${source.category} · ${source.date} · ${source.text}`;
    const count = source.count > 1 ? `본 항목과 세부 항목 ${source.count - 1}개를 함께 ` : "선택한 기록을 ";
    scope.textContent =
      mode === "move"
        ? count + "같은 업무의 대상 날짜 맨 아래로 옮깁니다."
        : count + "같은 업무의 대상 날짜 맨 아래에 복제합니다. 새 기록에 연결 자료도 복사합니다.";
  }

  function render() {
    date.disabled = busy || Boolean(payload);
    submit.disabled = busy || stale || !source;
    submit.textContent = payload && !busy ? "같은 요청 다시 시도" : actions[mode];
    refresh.hidden = !stale || !source;
    refresh.disabled = busy;
    cancel.disabled = busy;
  }

  function reset() {
    source = payload = undefined;
    busy = stale = false;
    if (dialog.open) dialog.close();
    form.reset();
  }

  function dismiss() {
    if (busy || (payload && !confirm("저장 결과를 확인하지 못했습니다. 이 화면을 닫을까요?"))) return;
    reset();
  }

  date.addEventListener("input", () => {
    if (!stale) status.textContent = "";
  });
  cancel.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  refresh.addEventListener("click", async () => {
    const previous = source;
    busy = true;
    render();
    if (await reload()) {
      if (source !== previous || !dialog.open) return;
      source = sourceFor(previous.key);
      stale = !source;
      if (source) describe();
      status.textContent = source
        ? "최신 기록을 불러왔습니다. 범위와 날짜를 확인해 주세요."
        : "선택한 기록을 찾을 수 없습니다.";
    } else if (dialog.open) toneStatus(status, "기록을 다시 불러오지 못했습니다.");
    busy = false;
    render();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || stale || !source) return;
    if (!payload) {
      if (!date.value || (mode === "move" && date.value === source.date)) {
        status.textContent = "다른 날짜를 선택해 주세요.";
        date.focus();
        return;
      }
      payload = { mode, date: date.value, opId: crypto.randomUUID(), edit: source.edit, head: source.head };
    }
    const sent = payload;
    busy = true;
    render();
    status.textContent = "저장하는 중입니다.";
    try {
      const result = await send(sent);
      if (payload !== sent) return;
      const target = targetUrl(sent.date, result.key);
      reset();
      location.assign(target);
    } catch (error) {
      if (payload !== sent) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) payload = undefined;
      stale = ["ENTRY_CONFLICT", "SPACE_CHANGED"].includes(error.message);
      status.textContent = stale
        ? "다른 기기에서 워크스페이스의 기록이 바뀌었습니다. 최신 기록을 확인해 주세요."
        : ({
            TRANSFER_CATEGORY: "대상 주에 이 업무가 표시되지 않습니다. 다른 날짜를 선택해 주세요.",
            TRANSFER_NOTE_LIMIT: "연결된 주간 메모가 연결 한도에 도달했습니다.",
            TRANSFER_ORDER: "원본의 기록 순서가 겹칩니다. 원본 보드에서 순서를 정리해 주세요.",
            SPACE_LIMIT: "저장 한도에 도달했거나 한 번에 옮길 수 있는 기록 수를 초과했습니다.",
            READ_ONLY: "이 워크스페이스는 현재 기록을 읽기만 할 수 있습니다.",
            TRANSFER_UNAVAILABLE: "이 워크스페이스에서는 날짜 이동과 복제를 사용할 수 없습니다.",
            INVALID_REQUEST: "대상 날짜를 확인해 주세요.",
          }[error.message] ?? "저장을 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다.");
      busy = false;
      render();
    }
  });

  return {
    open(key, action) {
      if (dialog.open) return;
      source = sourceFor(key);
      if (!source) return;
      mode = action;
      title.textContent = mode === "move" ? "다른 날짜로 옮기기" : "날짜 지정 복제";
      describe();
      date.value = mode === "copy" ? source.date : "";
      status.textContent = "";
      render();
      dialog.showModal();
      date.focus();
    },
    reset,
  };
}
