/* global document, crypto, confirm, addEventListener, removeEventListener */
import { LABEL_MAX } from "/assets/calendar-data.js";
import { toneStatus } from "/assets/status-tone.js";

export function mountCalendarSettings(form, { request, reload, recover, applyRecord }) {
  const automatic = form.elements.namedItem("krEnabled");
  const companyList = form.querySelector("#company-holidays");
  const exclusionList = form.querySelector("#excluded-holidays");
  const status = form.querySelector(".status");
  const save = form.querySelector('[type="submit"]');
  const reset = form.querySelector("[data-reset]");
  let base;
  let latest;
  let pending;
  let busy = false;
  let stopped = false;

  const companyRows = () => [...companyList.children];
  const exceptionDates = () => [...exclusionList.querySelectorAll("input")].map(({ value }) => value);
  const value = () => ({
    krEnabled: automatic.checked,
    company: companyRows().map((row) => ({
      date: row.querySelector("[data-date]").value,
      name: row.querySelector("[data-name]").value.trim(),
    })),
    off: exceptionDates(),
  });
  const dirty = () => Boolean(base && JSON.stringify(base.holiday) !== JSON.stringify(value()));
  const warn = (event) => {
    event.preventDefault();
    event.returnValue = "";
  };

  function sync() {
    const blocked = busy || !latest?.writable;
    for (const control of form.elements) control.disabled = blocked;
    const conflict = dirty() && latest !== base && latest.rev !== base.rev;
    save.disabled = blocked || !dirty() || conflict;
    reset.hidden = !conflict;
    if (dirty() && !stopped) addEventListener("beforeunload", warn);
    else removeEventListener("beforeunload", warn);
  }

  function addRow(list, date = "", name = "") {
    const company = list === companyList;
    const row = document.createElement("li");
    const field = document.createElement("input");
    field.dataset.date = "";
    field.required = true;
    field.setAttribute("aria-label", company ? "회사 휴일 날짜" : "제외 날짜");
    if (company) {
      field.pattern = "(?:[0-9]{4}-)?[0-9]{2}-[0-9]{2}";
      field.maxLength = 10;
      field.placeholder = "YYYY-MM-DD 또는 MM-DD";
      field.title = "매년 적용하려면 MM-DD를 입력하세요.";
    } else field.type = "date";
    field.value = date;
    row.append(field);
    if (company) {
      const input = document.createElement("input");
      input.dataset.name = "";
      input.maxLength = LABEL_MAX;
      input.placeholder = "휴일 이름";
      input.setAttribute("aria-label", "회사 휴일 이름");
      input.value = name;
      row.append(input);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "quiet";
    remove.textContent = "삭제";
    remove.setAttribute("aria-label", company ? "회사 휴일 행 삭제" : "제외 날짜 행 삭제");
    remove.onclick = () => {
      const next = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      change();
      (next?.querySelector("input") ?? list.nextElementSibling).focus();
    };
    row.append(remove);
    list.append(row);
    return field;
  }

  function adopt(next) {
    base = next;
    pending = undefined;
    automatic.checked = next.holiday.krEnabled;
    companyList.replaceChildren();
    exclusionList.replaceChildren();
    for (const { date, name } of next.holiday.company) addRow(companyList, date, name);
    for (const date of next.holiday.off) addRow(exclusionList, date);
    sync();
  }

  function change() {
    pending = undefined;
    status.textContent = "";
    sync();
  }

  form.addEventListener("input", change);
  for (const button of form.querySelectorAll("[data-add]")) {
    button.onclick = () => {
      addRow(button.dataset.add === "company" ? companyList : exclusionList).focus();
      change();
    };
  }
  reset.onclick = () => {
    if (!dirty() || confirm("편집한 달력 설정을 버리고 최신 설정을 열까요?")) {
      adopt(latest);
      status.textContent = "최신 달력 설정을 불러왔습니다.";
      automatic.focus();
    }
  };
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    pending ??= { ...value(), edit: base.edit, opId: crypto.randomUUID() };
    busy = true;
    sync();
    status.textContent = "달력 설정을 저장하는 중입니다.";
    try {
      const { record } = await request("/calendar", pending);
      if (stopped) return;
      applyRecord(record);
      adopt(latest);
      status.textContent = "달력 설정을 저장했습니다.";
    } catch (error) {
      if (stopped) return;
      if (error.status === 401 || error.status === 404) return recover(error);
      if (error.status < 500) pending = undefined;
      if (error.message === "CALENDAR_CONFLICT") {
        await reload();
        if (!stopped)
          toneStatus(status, "다른 기기에서 설정이 바뀌었습니다. 최신 설정을 먼저 확인해 주세요.");
      } else
        toneStatus(
          status,
          error.status === 400
            ? "날짜 형식이나 중복 날짜를 확인해 주세요."
            : "저장 결과를 확인하지 못했습니다. 다시 시도해 주세요.",
        );
    } finally {
      busy = false;
      if (!stopped) sync();
    }
  });
  return {
    update(next) {
      latest = next;
      if (!base || (!busy && !dirty() && base.rev !== next.rev)) adopt(next);
      else sync();
    },
    canLeave: () => !busy && (!dirty() || confirm("저장하지 않은 달력 설정을 버릴까요?")),
    reset() {
      stopped = true;
      removeEventListener("beforeunload", warn);
    },
  };
}
