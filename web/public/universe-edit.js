/* global document, crypto, confirm */

export function openUniverseEdit({ host, title, fields, trigger, send, saved, recover }) {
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
  let pending;
  let busy = false;
  form.append(heading);
  const inputs = fields.map(({ name, label, value, max, singleLine }) => {
    const wrapper = document.createElement("label");
    wrapper.textContent = label;
    const control = document.createElement(singleLine ? "input" : "textarea");
    control.name = name;
    control.setAttribute("aria-label", label);
    control.maxLength = max;
    control.defaultValue = value ?? "";
    if (name === "title") control.required = true;
    if (!singleLine) control.rows = name === "body" ? 6 : 3;
    wrapper.append(control);
    form.append(wrapper);
    return control;
  });
  actions.append(save, close);
  form.append(actions, status);
  dialog.append(form);
  host.append(dialog);
  const dismiss = () => {
    if (
      !busy &&
      (!inputs.some((control) => control.value !== control.defaultValue) ||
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
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(inputs.map((control) => [control.name, control.value.trim()]));
    if ("title" in values && !values.title) {
      status.textContent = "제목을 입력해 주세요.";
      inputs[0].focus();
      return;
    }
    pending ??= { values, opId: crypto.randomUUID(), editedAt: new Date().toISOString() };
    busy = true;
    for (const control of [...inputs, save, close]) control.disabled = true;
    status.textContent = "저장하는 중입니다.";
    try {
      await send(pending);
      dialog.close();
      await saved();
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
      for (const control of [...inputs, save, close]) control.disabled = false;
    }
  };
  dialog.showModal();
  inputs[0].focus();
}
