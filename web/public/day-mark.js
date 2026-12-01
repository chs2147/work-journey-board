/* global crypto, confirm, document */

import { DAY_MARK_LABEL, LABEL_MAX, leaveKinds, markText } from "/assets/calendar-data.js";

const sourceNames = { builtin: "대한민국 공휴일", company: "회사 휴일", user: "등록된 공휴일" };

export function dayMarkDisplay(mark) {
  if (!mark) return "";
  const label = markText(mark.kind, mark.label);
  return mark.kind === "holiday" ? `${label} · ${sourceNames[mark.source]}` : label;
}

export function mountDayMark(dialog, { sourceFor, send, reload, recover, saved }) {
  const find = (name) => dialog.querySelector("#day-mark-" + name);
  const form = dialog.querySelector("form");
  const title = find("title");
  const kind = find("kind");
  const reason = find("reason");
  const close = find("close");
  const refresh = find("refresh");
  const status = find("status");
  const submit = form.querySelector('[type="submit"]');
  const holidayNote = find("holiday-note");
  let state;
  let pending;
  let busy = false;
  let stale = false;
  let composing = false;

  reason.maxLength = LABEL_MAX;
  for (const [value, label] of [
    ["", "휴가 표시 없음"],
    ...leaveKinds.map((kind) => [kind, kind === "other" ? "기타 휴가" : DAY_MARK_LABEL[kind]]),
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    kind.append(option);
  }

  const input = () => ({
    kind: kind.value || null,
    label: kind.value === "other" ? reason.value.trim() || null : null,
  });
  function render() {
    const blocked = busy || Boolean(pending) || stale || !state?.editable;
    const { kind: next, label } = input();
    const changed = next !== (state?.manual?.kind ?? null) || label !== (state?.manual?.label ?? null);
    find("reason-row").hidden = next !== "other";
    reason.disabled = kind.disabled = blocked;
    submit.disabled = busy || stale || !state?.editable || (!changed && !pending);
    submit.textContent = pending && !busy ? "같은 요청 다시 시도" : "저장";
    close.disabled = busy;
    refresh.disabled = busy;
    refresh.hidden = !stale;
    holidayNote.hidden = !(state?.holiday && state?.editable && !next);
  }

  function describe() {
    find("date").textContent = state.date;
    find("current").textContent = "현재 표시 " + (dayMarkDisplay(state.mark) || "휴가 표시 없음");
    holidayNote.textContent = state.holiday ? `${dayMarkDisplay(state.holiday)} 표시가 적용됩니다.` : "";
  }

  function reset() {
    state = pending = undefined;
    busy = stale = composing = false;
    form.reset();
    status.textContent = "";
    if (dialog.open) dialog.close();
  }

  function dismiss() {
    if (busy || (pending && !confirm("저장 결과를 확인하지 못했습니다. 이 화면을 닫을까요?"))) return;
    reset();
  }
  close.addEventListener("click", dismiss);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });

  form.addEventListener("input", () => {
    if (!stale) status.textContent = "";
    render();
  });
  reason.addEventListener("compositionstart", () => {
    composing = true;
  });
  reason.addEventListener("compositionend", () => {
    composing = false;
  });

  refresh.addEventListener("click", async () => {
    const started = state;
    busy = true;
    render();
    const loaded = await reload();
    if (state !== started || !dialog.open) return;
    if (loaded) {
      state = sourceFor(started.date);
      describe();
    }
    busy = false;
    stale = !loaded;
    status.textContent = loaded
      ? state.editable
        ? "최신 표시를 불러왔습니다. 입력을 다시 확인해 주세요."
        : "등록된 공휴일을 표시합니다."
      : "최신 표시를 불러오지 못했습니다.";
    render();
    if (loaded) (state.editable ? kind : title).focus();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled || composing) return;
    const started = state;
    pending ??= {
      opId: crypto.randomUUID(),
      editedAt: new Date().toISOString(),
      date: state.date,
      edit: state.edit,
      ...input(),
    };
    busy = true;
    render();
    status.textContent = "휴가 표시를 저장하는 중입니다.";
    try {
      await send(pending);
      if (started !== state) return;
      pending = undefined;
      const loaded = await reload();
      if (started !== state) return;
      reset();
      saved(loaded);
    } catch (error) {
      if (started !== state) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      busy = false;
      stale = ["DAY_MARK_CONFLICT", "SPACE_CHANGED"].includes(error.message);
      status.textContent = stale
        ? "다른 기기에서 이 날짜를 바꿨습니다. 최신 표시를 불러와 주세요."
        : error.message === "SPACE_LIMIT"
          ? "온라인 저장 한도에 도달했습니다."
          : error.message === "READ_ONLY"
            ? "지금은 휴가를 읽기만 할 수 있습니다."
            : pending
              ? "저장을 확인하지 못했습니다. 같은 요청을 다시 시도할 수 있습니다."
              : "휴가를 저장하지 못했습니다. 입력을 확인해 주세요.";
      render();
      (stale ? refresh : submit).focus();
    }
  });

  return {
    open(date) {
      if (dialog.open) return;
      state = sourceFor(date);
      if (!state.editable) return;
      form.reset();
      kind.value = state.manual?.kind ?? "";
      reason.value = state.manual?.label ?? "";
      describe();
      render();
      dialog.showModal();
      kind.focus();
    },
    reset,
  };
}
