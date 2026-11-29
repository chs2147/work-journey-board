export function mountDeleteConfirmation(panel, { send, complete, recover, account = false }) {
  const open = panel.querySelector("[aria-controls]");
  const form = panel.querySelector("form");
  const target = form.querySelector("#delete-target");
  const input = form.querySelector("input");
  const cancel = form.querySelector("#delete-cancel");
  const submit = form.querySelector('[type="submit"]');
  const status = form.querySelector('[role="status"]');
  const normalize = (value) => (account ? value.trim().toLowerCase() : value.trim());
  let expected = "";
  let busy = false;
  const matches = () => expected && normalize(input.value) === normalize(expected);

  function render() {
    open.disabled = busy;
    cancel.disabled = busy;
    input.readOnly = busy;
    submit.disabled = busy || !matches();
  }

  function close() {
    form.hidden = true;
    open.setAttribute("aria-expanded", "false");
    input.value = "";
    status.textContent = "";
    render();
  }

  open.addEventListener("click", () => {
    if (!form.hidden) return close();
    form.hidden = false;
    open.setAttribute("aria-expanded", "true");
    input.focus();
  });
  cancel.addEventListener("click", () => {
    close();
    open.focus();
  });
  input.addEventListener("input", () => {
    status.textContent = "";
    render();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || panel.hidden || form.hidden || !matches()) return;
    busy = true;
    render();
    status.textContent = "서버에 삭제를 요청하는 중입니다.";
    try {
      const result = await send({ confirmation: input.value });
      if (result.removed !== true) throw new Error();
      complete();
    } catch (error) {
      busy = false;
      render();
      if (error.status === 401 || error.status === 404) return recover(error);
      const code = error.code ?? error.message;
      input.value = "";
      render();
      status.textContent =
        code === "CONFIRMATION_REQUIRED"
          ? "현재 확인 정보가 달라졌습니다. 화면을 새로고침한 뒤 다시 입력해 주세요."
          : code === "ACCOUNT_DELETE_FORBIDDEN"
            ? "이 계정은 웹에서 삭제할 수 없습니다."
            : "삭제 결과를 확인하지 못했습니다. 화면을 새로고침해 현재 상태를 확인해 주세요.";
    }
  });

  return {
    update(value) {
      const next = value?.trim() ?? "";
      if (expected !== next) {
        expected = next;
        target.textContent = next;
        if (!busy) close();
      }
      panel.hidden = !expected;
    },
  };
}
