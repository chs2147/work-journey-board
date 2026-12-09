/* global document, crypto */

export function mountEntryHistory(host, { sourceFor, send, reload, status, setBusy, allowed, recover }) {
  const undo = host.querySelector("[data-undo]");
  const redo = host.querySelector("[data-redo]");
  const revisions = new Map();
  const history = [];
  const reversed = [];
  let busy = false;
  let pending;
  let epoch = 0;

  function show() {
    host.hidden = !history.length && !reversed.length;
    undo.disabled = busy || !history.length || Boolean(pending?.redo);
    redo.disabled = busy || !reversed.length || Boolean(pending && !pending.redo);
    undo.textContent = pending && !pending.redo ? "실행 취소 재시도" : "실행 취소";
    redo.textContent = pending?.redo ? "다시 실행 재시도" : "다시 실행";
  }

  async function perform(redoing) {
    const from = redoing ? reversed : history;
    const target = from.at(-1);
    if (!target || busy || !allowed() || (pending && pending.redo !== redoing)) return;
    const edit = sourceFor(target.key);
    if (!pending && !edit) {
      status.textContent = "원본 기록이 변경되어 이 작업을 다시 적용할 수 없습니다.";
      return;
    }
    const started = epoch;
    pending ??= {
      redo: redoing,
      payload: {
        ticket: target.ticket,
        edit,
        expectedRev: revisions.get(target.key),
        opId: crypto.randomUUID(),
        editedAt: new Date().toISOString(),
      },
    };
    busy = true;
    setBusy(true);
    show();
    status.textContent = redoing ? "다시 실행하는 중입니다." : "실행을 취소하는 중입니다.";
    try {
      const result = await send(pending.payload);
      if (epoch !== started) return;
      from.pop();
      if (result.history) {
        revisions.set(target.key, result.history.rev);
        (redoing ? history : reversed).push(result.history);
      }
      pending = undefined;
      setBusy(false);
      await reload();
      if (epoch === started)
        status.textContent = redoing ? "변경을 다시 적용했습니다." : "변경을 되돌렸습니다.";
    } catch (error) {
      if (epoch !== started) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      if (error.status === 409) {
        const remove = (stack) =>
          stack.splice(0, stack.length, ...stack.filter(({ key }) => key !== target.key));
        remove(history);
        remove(reversed);
        revisions.delete(target.key);
        setBusy(false);
        await reload();
        if (epoch === started)
          status.textContent = "다른 기기에서 이 기록을 변경했습니다. 최신 기록을 확인해 주세요.";
      } else
        status.textContent = pending
          ? "적용을 확인하지 못했습니다. 같은 요청을 다시 시도할 수 있습니다."
          : "이 변경을 다시 적용할 수 없습니다.";
    } finally {
      if (epoch === started) {
        busy = false;
        setBusy(false);
        show();
      }
    }
  }

  undo.onclick = () => void perform(false);
  redo.onclick = () => void perform(true);
  document.addEventListener("keydown", (event) => {
    if (
      event.defaultPrevented ||
      event.altKey ||
      !(event.ctrlKey || event.metaKey) ||
      event.isComposing ||
      event.target.closest("input, textarea, select, [contenteditable]")
    )
      return;
    const key = event.key.toLowerCase();
    const action = key === "y" || (key === "z" && event.shiftKey) ? redo : key === "z" ? undo : null;
    if (!action || action.disabled || host.hidden || !allowed()) return;
    event.preventDefault();
    action.click();
  });
  return {
    remember(receipt) {
      if (!receipt) return;
      history.push(receipt);
      if (history.length > 50) history.shift();
      revisions.set(receipt.key, receipt.rev);
      reversed.length = 0;
      pending = undefined;
      show();
    },
    reset() {
      epoch++;
      history.length = reversed.length = 0;
      revisions.clear();
      pending = undefined;
      busy = false;
      show();
    },
  };
}
