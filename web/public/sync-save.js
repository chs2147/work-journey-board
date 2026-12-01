/* global crypto, confirm */
import { toneStatus } from "/assets/status-tone.js";
export function mountSyncSave(dialog, { send, reload, recover, lock, saved, conflict, close, errors = {} }) {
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
      toneStatus(
        status,
        stale
          ? loaded
            ? "다른 기기에서 변경했습니다. 갱신된 내용을 확인하고 다시 저장해 주세요."
            : "최신 내용을 불러오지 못했습니다. 연결을 확인해 주세요."
          : (errors[error.message] ??
              (error.message === "SPACE_LIMIT"
                ? "서버 저장 한도에 도달했습니다."
                : pending
                  ? "저장 결과를 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다."
                  : "입력한 내용을 확인해 주세요.")),
        stale && loaded ? "warn" : "error",
      );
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
