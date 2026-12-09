/* global document, crypto, confirm, addEventListener, removeEventListener */
import { displaySpaceMark } from "/assets/space-display.js";
import { mountDeleteConfirmation } from "/assets/delete-confirm.js";
import { toneStatus } from "/assets/status-tone.js";
import { mountCalendarSettings } from "/assets/calendar-settings.js";

function warn(event) {
  event.preventDefault();
  event.returnValue = "";
}

export function mountWorkspaceSettings(container, { request, applyRecord, reload, recover, onDeleted }) {
  container.append(document.getElementById("workspace-settings-template").content.cloneNode(true));
  const form = container.querySelector("form");
  const fields = form.querySelector("fieldset");
  const name = form.elements.namedItem("name");
  const color = form.elements.namedItem("color");
  const icon = form.elements.namedItem("icon");
  const mark = form.querySelector("#appearance-mark");
  const preview = form.querySelector("#appearance-preview");
  const status = form.querySelector("#appearance-status");
  const save = form.querySelector('button[type="submit"]');
  const calendar = mountCalendarSettings(container.querySelector("#calendar-settings"), {
    request,
    reload,
    recover,
    applyRecord,
  });
  const deletion = mountDeleteConfirmation(container.querySelector(".delete-panel"), {
    send: (payload) => request("/delete", payload),
    complete: onDeleted,
    recover,
  });
  let base;
  let latest;
  let pending;
  let saving = false;
  let stopped = false;

  const value = () => ({ name: name.value, color: color.value, icon: icon.value });
  const dirty = () =>
    base &&
    (name.value !== base.look.name || color.value !== base.look.color || icon.value !== base.look.icon);
  const editable = () => base?.writable && latest?.writable;

  function render() {
    const look = value();
    displaySpaceMark(mark, look);
    preview.textContent = look.name.trim() || "워크스페이스";
    fields.disabled = saving || !editable();
    save.disabled = saving || !editable() || !dirty();
    if (dirty()) addEventListener("beforeunload", warn);
    else removeEventListener("beforeunload", warn);
  }

  function adopt(next) {
    base = next;
    pending = undefined;
    name.value = next.look.name;
    color.value = next.look.color;
    icon.value = next.look.icon;
    render();
  }

  function canLeave() {
    return (
      !saving && (!dirty() || confirm("저장하지 않은 워크스페이스 설정을 버릴까요?")) && calendar.canLeave()
    );
  }

  form.addEventListener("input", () => {
    pending = undefined;
    status.textContent = "";
    render();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (saving || !editable() || !dirty()) return;
    const nameValue = name.value.trim();
    if (!nameValue) {
      status.textContent = "워크스페이스 이름을 입력해 주세요.";
      name.focus();
      return;
    }
    pending ??= {
      ...value(),
      name: nameValue,
      edit: base.edit,
      editedAt: Date.now(),
      opId: crypto.randomUUID(),
    };
    saving = true;
    status.textContent = "워크스페이스 설정을 저장하는 중입니다.";
    render();
    try {
      const { record } = await request("/appearance", pending);
      if (stopped) return;
      applyRecord(record);
      adopt(latest);
      status.textContent = "워크스페이스 설정을 저장했습니다.";
    } catch (error) {
      if (stopped) return;
      if (error.status === 401 || error.status === 404) recover(error);
      else if (error.message === "APPEARANCE_CONFLICT") {
        pending = undefined;
        const refreshed = await reload();
        if (stopped) return;
        if (refreshed) base = latest;
        toneStatus(
          status,
          refreshed
            ? "다른 기기에서 설정을 변경했습니다. 최신 설정을 기준으로 입력을 확인한 뒤 다시 저장해 주세요."
            : "최신 설정을 불러오지 못했습니다. 연결을 확인해 주세요.",
          "warn",
        );
      } else {
        status.textContent =
          error.message === "READ_ONLY"
            ? "이 워크스페이스는 현재 설정을 저장할 수 없습니다."
            : "설정을 저장하지 못했습니다. 입력을 유지한 채 다시 시도할 수 있습니다.";
      }
    } finally {
      saving = false;
      if (!stopped) render();
    }
  });
  return {
    update(next) {
      calendar.update(next);
      latest = next;
      deletion.update(next.look.name);
      if (!base || (!saving && !dirty())) adopt(next);
      else render();
      if (!next.writable && !status.textContent)
        toneStatus(status, "이 워크스페이스는 현재 설정을 저장할 수 없습니다.", "warn");
    },
    canLeave,
    reset() {
      stopped = true;
      calendar.reset();
      removeEventListener("beforeunload", warn);
    },
  };
}
