/* global document, crypto, confirm */

export function openUniverseEdit({
  host,
  title,
  fields,
  trigger,
  send,
  saved,
  recover,
  canDelete,
  description,
  submitAction = "edit",
}) {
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
  if (description) {
    const context = document.createElement("p");
    context.className = "record-meta";
    context.textContent = description;
    form.append(context);
  }
  const searchControls = [];
  const inputs = fields.map(({ name, label, value, max, singleLine, options, searchOptions }) => {
    const wrapper = document.createElement("label");
    wrapper.textContent = label;
    const control = document.createElement(
      options || searchOptions ? "select" : singleLine ? "input" : "textarea",
    );
    control.name = name;
    control.setAttribute("aria-label", label);
    const fillOptions = (items, selected) => {
      control.replaceChildren();
      for (const [key, text] of Object.entries(items)) {
        const item = document.createElement("option");
        item.value = key;
        item.textContent = text;
        item.defaultSelected = key === selected;
        control.append(item);
      }
    };
    if (searchOptions) {
      const searchLabel = document.createElement("label");
      searchLabel.textContent = "연결 대상 검색";
      const search = document.createElement("input");
      search.type = "search";
      search.maxLength = 120;
      search.autocomplete = "off";
      searchLabel.append(search);
      form.append(searchLabel);
      searchControls.push(search);
      const update = () => {
        const items = searchOptions(search.value);
        fillOptions(
          { "": Object.keys(items).length ? "연결할 항목 선택" : "조건에 맞는 항목이 없습니다", ...items },
          control.value,
        );
      };
      search.addEventListener("input", update);
      update();
      control.required = true;
    } else if (options) {
      fillOptions(options, value);
    } else {
      control.maxLength = max;
      control.defaultValue = value ?? "";
    }
    if (name === "title") control.required = true;
    if (!singleLine && !options && !searchOptions) control.rows = name === "body" ? 6 : 3;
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
    void submit(submitAction);
  };
  remove.onclick = () => {
    if (!busy && confirm("이 연결을 삭제할까요? 연결된 기록과 메모는 유지됩니다."))
      void submit("delete-relation");
  };
  async function submit(action) {
    if (busy) return;
    const values =
      action !== "delete-relation"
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
    const controls = [...searchControls, ...inputs, save, close, remove];
    for (const control of controls) control.disabled = true;
    status.textContent = action === "delete-relation" ? "연결을 삭제하는 중입니다." : "저장하는 중입니다.";
    try {
      const result = await send(pending);
      dialog.close();
      await saved(action, result);
    } catch (error) {
      if (error.status === 401 || error.status === 404) {
        dialog.close();
        recover(error);
      } else {
        status.textContent =
          error.message === "UNIVERSE_RELATION_DUPLICATE"
            ? "같은 연결이 이미 있습니다."
            : error.message === "UNIVERSE_RELATION_MISSING"
              ? "연결 대상이 삭제되었습니다. 새로고침 후 다시 선택해 주세요."
              : error.status === 409
                ? "다른 기기에서 내용을 변경했습니다. 편집 내용을 복사하고 화면을 새로고침해 주세요."
                : error.status === 400
                  ? "입력한 내용을 확인해 주세요."
                  : "저장 결과를 확인하지 못했습니다. 다시 시도해 주세요.";
        if (error.status < 500) pending = undefined;
      }
    } finally {
      busy = false;
      for (const control of controls) control.disabled = false;
    }
  }
  dialog.showModal();
  (searchControls[0] ?? inputs[0]).focus();
}
