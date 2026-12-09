/* global document, crypto, confirm */

export function openUniverseEdit({ host, title, fields, trigger, send, saved, recover, canDelete }) {
  const dialog = document.createElement("dialog");
  dialog.className = "record-dialog universe-edit-dialog";
  dialog.setAttribute("aria-label", title);
  const form = document.createElement("form");
  form.className = "record-editor";
  const heading = document.createElement("h2");
  heading.textContent = title;
  const status = document.createElement("p");
  status.className = "status";
  status.setAttribute("role", "status");
  const actions = document.createElement("div");
  actions.className = "actions";
  const save = document.createElement("button");
  save.type = "submit";
  save.className = "primary";
  save.textContent = "저장";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "quiet";
  close.textContent = "닫기";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "quiet danger-action";
  remove.textContent = "연결 삭제";
  let pending;
  let busy = false;
  form.append(heading);
  const inputs = fields.map(({ name, label, value, max, singleLine, options }) => {
    const wrapper = document.createElement("label");
    wrapper.textContent = label;
    const control = document.createElement(options ? "select" : singleLine ? "input" : "textarea");
    control.name = name;
    control.setAttribute("aria-label", label);
    if (options) {
      for (const [key, text] of Object.entries(options)) {
        const item = document.createElement("option");
        item.value = key;
        item.textContent = text;
        item.defaultSelected = key === value;
        control.append(item);
      }
    } else {
      control.maxLength = max;
      control.defaultValue = value ?? "";
    }
    if (name === "title") control.required = true;
    if (!singleLine && !options) control.rows = name === "body" ? 6 : 3;
    wrapper.append(control);
    form.append(wrapper);
    return control;
  });
  const initial = inputs.map(({ value }) => value);
  actions.append(save, close);
  if (canDelete) actions.append(remove);
  form.append(actions, status);
  dialog.append(form);
  host.append(dialog);
  const dismiss = () => {
    if (
      !busy &&
      (!inputs.some((control, index) => control.value !== initial[index]) ||
        confirm("편집한 내용을 닫을까요?"))
    )
      dialog.close();
  };
  close.onclick = dismiss;
  dialog.oncancel = (event) => {
    event.preventDefault();
    dismiss();
  };
  dialog.onclose = () => {
    dialog.remove();
    if (trigger.isConnected) trigger.focus();
  };
  form.oninput = () => {
    pending = undefined;
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    void submit("edit");
  };
  remove.onclick = () => {
    if (!busy && confirm("이 연결을 삭제할까요? 연결된 기록과 메모는 유지됩니다."))
      void submit("delete-relation");
  };
  async function submit(action) {
    if (busy) return;
    const values =
      action === "edit"
        ? Object.fromEntries(inputs.map((control) => [control.name, control.value.trim()]))
        : {};
    if ("title" in values && !values.title) {
      status.textContent = "제목을 입력해 주세요.";
      inputs[0].focus();
      return;
    }
    if (pending?.action !== action)
      pending = { action, values, opId: crypto.randomUUID(), editedAt: new Date().toISOString() };
    busy = true;
    for (const control of [...inputs, save, close, remove]) control.disabled = true;
    status.textContent = action === "edit" ? "저장하는 중입니다." : "연결을 삭제하는 중입니다.";
    try {
      await send(pending);
      dialog.close();
      await saved(action);
    } catch (error) {
      if (error.status === 401 || error.status === 404) {
        dialog.close();
        recover(error);
      } else {
        status.textContent =
          error.status === 409
            ? "다른 기기에서 내용을 변경했습니다. 편집 내용을 복사하고 화면을 새로고침해 주세요."
            : error.status === 400
              ? "입력한 내용을 확인해 주세요."
              : "저장 결과를 확인하지 못했습니다. 다시 시도해 주세요.";
        if (error.status < 500) pending = undefined;
      }
    } finally {
      busy = false;
      for (const control of [...inputs, save, close, remove]) control.disabled = false;
    }
  }
  dialog.showModal();
  inputs[0].focus();
}
