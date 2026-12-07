/* global Blob, document, getSelection, localStorage, location, matchMedia, queueMicrotask, requestAnimationFrame, setTimeout, URL, window */
import { WEB_ICONS } from "../../../../web/web-icons.mjs";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const icons = {
  ...WEB_ICONS,
  settings: WEB_ICONS.gear,
  user: WEB_ICONS.account,
  download: WEB_ICONS.export,
  left: WEB_ICONS.back,
  right: '<path d="m6 3 5 5-5 5"/>',
  chevron: '<path d="m4 6 4 4 4-4"/>',
  briefcase: '<rect x="1.5" y="4.5" width="13" height="9" rx="1.5"/><path d="M5.5 4.5v-2h5v2M1.5 8h13"/>',
  more: '<circle cx="3" cy="8" r=".75"/><circle cx="8" cy="8" r=".75"/><circle cx="13" cy="8" r=".75"/>',
  shield: '<path d="M8 1.5 14 4v3.5c0 3.1-1.5 5.3-6 7-4.5-1.7-6-3.9-6-7V4zM5.4 8l1.7 1.7 3.5-3.6"/>',
  plus: '<path d="M2.5 8h11M8 2.5v11"/>',
  edit: '<path d="M2.5 10.5 10.8 2.2l3 3-8.3 8.3h-3zm6.4-6.4 3 3"/>',
  keyboard: '<rect x="1.4" y="2.5" width="13.2" height="8.5" rx="1.4"/><path d="M4.3 5.5h.1m2.3 0h.1m2.3 0h.1m2.3 0h.1M5 8h6m-5 5 2 1.8 2-1.8"/>',
  order: '<path d="M5 13V3m-3 3 3-3 3 3m3-3v10m-3-3 3 3 3-3"/>',
  trash: '<path d="M2.5 4h11M6 4V2h4v2m2 0-.75 10H4.75L4 4M7 7v4m2-4v4"/>',
  pause: '<path d="M6 5v6m4-6v6"/><circle cx="8" cy="8" r="6.25"/>',
  play: '<path d="m6.5 5 4 3-4 3z"/><circle cx="8" cy="8" r="6.25"/>',
};

function el(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function putIcon(icon) {
  const item = el("i");
  item.dataset.icon = icon;
  item.setAttribute("aria-hidden", "true");
  item.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">' + icons[icon] + "</svg>";
  return item;
}

for (const item of $$("i[data-icon]")) item.replaceWith(putIcon(item.dataset.icon));
for (const link of $$(".rail a")) link.setAttribute("aria-label", $("span", link).textContent);

function action(label, icon, run, { sole = false, disabled = false, className = "" } = {}) {
  const button = el("button", sole ? "" : label, sole ? "sole" : className);
  button.type = "button";
  if (icon) button.prepend(putIcon(icon));
  if (sole) button.setAttribute("aria-label", label);
  button.disabled = disabled;
  button.addEventListener("click", run);
  return button;
}

const route = () => location.hash.slice(1) || "day";
const isAdmin = () => $("#role-mode").value === "admin";

function showScene() {
  const target = route();
  const root = ["day", "week"].includes(target) ? "board" : target === "progress" ? "summary" : target;
  if (root === "admin" && !isAdmin()) {
    location.replace("#manage");
    return;
  }
  const active = $$(".scene").some((scene) => scene.id === root) ? root : "board";
  for (const scene of $$(".scene")) scene.hidden = scene.id !== active;
  for (const link of $$(".rail a, .tabs a")) {
    if (link.hash === "#" + target || (link.closest(".rail") && link.hash === "#cabinet" && target === "note") || (link.closest(".rail") && link.hash === "#summary" && target === "progress")) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
  for (const admin of $$("[data-admin]")) admin.hidden = !isAdmin();
  $("#weekly-summary").hidden = target === "progress";
  $("#progress-summary").hidden = target !== "progress";
  if (active === "board") renderBoard();
  window.scrollTo(0, 0);
}

$("#role-mode").addEventListener("change", showScene);
window.addEventListener("hashchange", showScene);

const handle = $(".rail-handle");
const frame = $(".frame");
const maxRail = () => Math.max(196, Math.min(320, window.innerWidth - 880));
let requestedRail = 224;
try { requestedRail = Number(localStorage.getItem("wj-preview-02-rail")) || 224; } catch { /* optional */ }

function setRail(value, persist = true) {
  if (persist) {
    requestedRail = value;
    try { localStorage.setItem("wj-preview-02-rail", String(value)); } catch { /* optional */ }
  }
  const width = Math.round(Math.max(196, Math.min(maxRail(), value)));
  frame.style.setProperty("--rail-width", width + "px");
  handle.setAttribute("aria-valuenow", String(width));
  handle.setAttribute("aria-valuemax", String(maxRail()));
  handle.setAttribute("aria-valuetext", width + " 픽셀");
}

function dragRail(event) {
  setRail(Math.round(Math.max(196, Math.min(maxRail(), event.clientX - frame.getBoundingClientRect().left))));
}
handle.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  handle.focus();
  handle.setPointerCapture(event.pointerId);
  dragRail(event);
});
handle.addEventListener("pointermove", (event) => {
  if (handle.hasPointerCapture(event.pointerId) && event.buttons) dragRail(event);
});
handle.addEventListener("keydown", (event) => {
  const value = Number(handle.getAttribute("aria-valuenow"));
  const next = { ArrowLeft: value - 8, ArrowRight: value + 8, Home: 196, End: maxRail() }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  setRail(Math.max(196, Math.min(maxRail(), next)));
});
window.addEventListener("resize", () => setRail(requestedRail, false));
setRail(requestedRail, false);

const base = new Date(2026, 11, 7, 12);
const formatDate = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long" });
const shortDate = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" });
const dayNames = ["월", "화", "수", "목", "금", "토", "일"];
const workItems = [
  { name: "웹 오픈베타", week: null, color: "", records: { 0: ["온보딩 안내문 초안 정리", "워크스페이스 목록 화면 검토"], 1: ["휴대폰에서 기록 추가 동선 검토"], 3: ["주간 요약 다운로드 확인"] } },
  { name: "고객 피드백", week: null, color: "green", records: { 0: ["11월 고객 문의를 유형별로 분류"], 2: ["계정 설정 개선 요청 정리"], 4: ["다음 주 인터뷰 질문 작성"] } },
];
let weekOffset = 0;
let selectedDay = 0;
const dateAt = (offset) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, 12);
const weekText = () => shortDate.format(dateAt(weekOffset * 7)) + " – " + shortDate.format(dateAt(weekOffset * 7 + 6));

function renderBoard(restoreDate = false) {
  const weekly = route() === "week";
  $("#board").classList.toggle("weekly", weekly);
  $("#board-title").textContent = weekly ? "주간" : "오늘";
  $("#date-range").textContent = weekText();
  $("#board-section-title").textContent = weekly ? "주간 기록" : formatDate.format(dateAt(weekOffset * 7 + selectedDay));
  const days = $("#days");
  days.replaceChildren();
  if (weekly) days.append(el("span", "업무", "weekly-label"));
  dayNames.forEach((name, index) => {
    const date = dateAt(weekOffset * 7 + index);
    const button = action("", null, () => {
      selectedDay = index;
      renderBoard(true);
    });
    button.dataset.day = String(index);
    button.setAttribute("aria-label", formatDate.format(date));
    button.setAttribute("aria-pressed", String(index === selectedDay));
    if (index === 0 && weekOffset === 0) button.setAttribute("aria-current", "date");
    button.append(el("small", name), el("strong", String(date.getDate())));
    days.append(button);
  });
  if (restoreDate) $(`[data-day="${selectedDay}"]`, days).focus({ preventScroll: true });
  const rows = $("#board-rows");
  rows.replaceChildren();
  for (const item of workItems.filter((entry) => entry.week === null || entry.week === weekOffset)) {
    const row = el("article", undefined, "board-row");
    if (weekly) {
      row.classList.add("weekly-row");
      const title = el("strong", item.name, "stripe " + item.color);
      row.append(title);
      dayNames.forEach((name, index) => {
        const list = el("ul");
        list.dataset.weekColumn = String(index);
        if (index === selectedDay) list.classList.add("selected-day");
        list.setAttribute("aria-label", name + "요일");
        const records = item.records[weekOffset * 7 + index] || [];
        list.append(...records.map((line) => el("li", line)));
        row.append(list);
      });
      rows.append(row);
      continue;
    }
    const records = item.records[weekOffset * 7 + selectedDay] || [];
    const list = el(records.length ? "ul" : "p");
    if (records.length) list.append(...records.map((line) => el("li", line)));
    else { list.textContent = "기록 없음"; list.className = "board-empty"; }
    row.append(el("strong", item.name, "stripe " + item.color), list);
    rows.append(row);
  }
}

$("#prev-week").addEventListener("click", () => { weekOffset -= 1; renderBoard(); });
$("#next-week").addEventListener("click", () => { weekOffset += 1; renderBoard(); });
$("#today").addEventListener("click", () => { weekOffset = 0; selectedDay = 0; renderBoard(); });

const workForm = $("#work-form");
workForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $("#work-name");
  const name = input.value.trim();
  if (!name) return;
  if (workItems.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
    $("#work-status").textContent = "같은 이름의 업무가 있습니다.";
    return;
  }
  workItems.push({ name, week: weekOffset, color: "", records: {} });
  const option = el("option", name);
  $("#entry-form select").append(option);
  $("#board-status").textContent = name + " 업무를 추가했습니다.";
  renderBoard();
  if (event.submitter?.value === "again") {
    $("#work-status").textContent = name + " 업무를 추가했습니다.";
    input.value = "";
    input.focus();
  } else {
    workForm.reset();
    $("#work-dialog").close();
  }
});

function grow(area) {
  area.style.height = "auto";
  area.style.height = area.scrollHeight + 2 + "px";
}
const entryRows = $("#entry-rows");

function entryArea(label, value) {
  const field = el("textarea");
  field.setAttribute("aria-label", label);
  field.rows = 2;
  field.maxLength = 2000;
  field.value = value;
  field.addEventListener("input", () => grow(field));
  return field;
}

function addEntry(parent = "", child = "", focus = false) {
  const number = entryRows.children.length + 1;
  const row = el("div", undefined, "entry-row");
  const cell = el("div", undefined, "entry-cell");
  const children = el("div", undefined, "entry-children");
  const field = entryArea("기록 " + number, parent);
  const addChild = (text = "", focusChild = false) => {
    const sub = entryArea("기록 " + number + "의 세부 내용 " + children.children.length, text);
    children.insertBefore(sub, children.lastElementChild);
    grow(sub);
    if (focusChild) sub.focus();
  };
  cell.append(field);
  children.append(action("하위 행 추가", "plus", () => addChild("", true)));
  row.append(cell, children);
  entryRows.append(row);
  if (child) addChild(child);
  grow(field);
  if (focus) field.focus();
}

$("#add-row").addEventListener("click", () => addEntry("", "", true));
$("#entry-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const work = workItems.find((item) => item.name === $("select", event.currentTarget).value);
  const lines = [];
  const split = (value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (const row of $$(".entry-row")) {
    const input = $(".entry-cell textarea", row);
    const parent = split(input.value);
    const children = $$(".entry-children textarea", row).flatMap((sub) => split(sub.value));
    if (!parent.length && !children.length) continue;
    if (parent.length !== 1 && children.length) {
      $("#entry-status").textContent = "세부 항목을 넣으려면 연결할 본 항목을 한 줄로 입력해 주세요.";
      input.focus();
      return;
    }
    lines.push(...parent, ...children.map((line) => "↳ " + line));
  }
  if (!lines.length || lines.length > 20) {
    $("#entry-status").textContent = "1~20개 항목을 입력해 주세요.";
    return;
  }
  $("#entry-status").textContent = "";
  const date = weekOffset * 7 + selectedDay;
  work.records[date] ??= [];
  work.records[date].push(...lines);
  renderBoard();
  $("#board-status").textContent = "입력한 기록을 추가했습니다.";
  $("#entry-dialog").close();
});

const spaces = ["제품 운영", "디자인 리서치", "팀 공유"];
let ordering = false;

function renderSpaces(restoreName, direction) {
  const list = $("#space-list");
  list.replaceChildren();
  spaces.forEach((name, index) => {
    const row = el("li", undefined, "item-row");
    const open = el("a", undefined, "item-name");
    open.href = "#day";
    const identity = el("div");
    identity.append(el("strong", name), el("p", "온라인 워크스페이스"));
    open.append(putIcon("briefcase"), identity);
    row.append(open);
    if (ordering) {
      const controls = el("div", undefined, "actions");
      for (const [delta, icon, label] of [[-1, "up", "위로 이동"], [1, "down", "아래로 이동"]]) {
        const to = index + delta;
        const button = action(name + " " + label, icon, () => {
          [spaces[index], spaces[to]] = [spaces[to], spaces[index]];
          renderSpaces(name, icon);
          $("#order-status").textContent = name + "을 " + (to + 1) + "번째로 이동했습니다.";
        }, { sole: true, disabled: to < 0 || to >= spaces.length });
        button.dataset.direction = icon;
        controls.append(button);
      }
      row.append(controls);
      if (name === restoreName) queueMicrotask(() => ($(`[data-direction="${direction}"]:enabled`, controls) || $("button:enabled", controls) || open).focus());
    } else {
      const manage = el("a", "관리", "button");
      manage.href = "#manage";
      row.append(manage);
    }
    list.append(row);
  });
}

$("#space-order").addEventListener("click", (event) => {
  ordering = !ordering;
  event.currentTarget.setAttribute("aria-pressed", String(ordering));
  renderSpaces();
});
$("#space-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = $("input", event.currentTarget).value.trim();
  if (!name) return;
  spaces.push(name);
  renderSpaces();
  event.currentTarget.reset();
  $("#space-dialog").close();
});
$("#manage-space").addEventListener("submit", (event) => {
  event.preventDefault();
  $("#manage-status").textContent = "시안에 저장했습니다.";
});

const accounts = [
  { email: "minseo@example.com", suspended: false, limits: ["250", "3", "100"], used: [82, 2, 18] },
  { email: "jiyun@example.com", suspended: true, limits: ["250", "3", "100"], used: [16, 1, 5] },
  { email: "admin@example.com", admin: true, suspended: false, limits: ["", "", ""], used: [32, 1, 12] },
];
const accountLabels = ["이미지 (MB)", "공간 (개)", "기록 (MB)"];
let accountEdit;

function renderAccounts() {
  const list = $("#account-list");
  list.replaceChildren();
  for (const account of accounts) {
    const row = el("li", undefined, "item-row");
    const identity = el("div", undefined, "item-name");
    const info = el("div");
    const state = account.admin ? "관리자" : account.suspended ? "이용 정지" : account.unlimited ? "무제한" : account.custom ? "맞춤 한도" : "기본 한도";
    info.append(el("strong", account.email), el("p", state));
    identity.append(putIcon(account.admin ? "shield" : "user"), info);
    row.append(identity);
    if (!account.admin) {
      const controls = el("div", undefined, "actions");
      controls.append(
        action("한도 설정", "settings", () => openAccount(account, "limit")),
        action(account.suspended ? "재개" : "정지", account.suspended ? "play" : "pause", () => openAccount(account, "suspend"), { className: account.suspended ? "" : "danger" }),
        action("계정 삭제", "trash", () => openAccount(account, "delete"), { className: "danger" }),
      );
      row.append(controls);
    }
    const details = el("details", undefined, "account-more");
    const gauges = el("div", undefined, "gauges");
    accountLabels.forEach((label, i) => {
      const gauge = el("div", undefined, "gauge");
      const limit = account.unlimited ? "" : account.limits[i];
      gauge.append(el("span", label), el("strong", account.used[i] + " / " + (limit || "무제한")));
      if (limit && Number(limit) > 0) {
        const progress = el("progress");
        progress.max = Number(limit);
        progress.value = account.used[i];
        progress.setAttribute("aria-label", label);
        gauge.append(progress);
      }
      gauges.append(gauge);
    });
    details.append(el("summary", "계정 사용량"), gauges);
    row.append(details);
    list.append(row);
  }
}

function openAccount(account, kind) {
  if (!isAdmin()) return;
  accountEdit = { account, kind, warn: false };
  const dialog = $("#account-dialog");
  const body = $("#account-dialog-body");
  const confirm = $("#account-confirm");
  const heading = kind === "limit" ? "한도 설정" : kind === "delete" ? "계정 삭제" : account.suspended ? "이용 재개" : "이용 정지";
  $("#account-heading").textContent = heading;
  confirm.textContent = kind === "limit" ? "저장" : heading;
  confirm.disabled = kind === "delete";
  confirm.className = kind === "delete" || (kind === "suspend" && !account.suspended) ? "danger" : "primary";
  body.replaceChildren(el("strong", account.email));
  if (kind === "limit") {
    const strategy = el("select");
    strategy.id = "limit-mode";
    for (const option of ["맞춤 한도", "무제한", "기본 한도"]) strategy.append(el("option", option));
    strategy.value = account.unlimited ? "무제한" : account.custom ? "맞춤 한도" : "기본 한도";
    const label = el("label", "한도 정책");
    label.append(strategy);
    body.append(label);
    const fields = el("div", undefined, "gauges");
    fields.id = "limit-fields";
    for (const [i, field] of accountLabels.entries()) {
      const label = el("label", field);
      const input = el("input");
      input.type = "number";
      input.min = "0";
      input.max = "1000000";
      input.value = account.limits[i];
      label.append(input);
      fields.append(label);
    }
    fields.hidden = strategy.value !== "맞춤 한도";
    strategy.addEventListener("change", () => { fields.hidden = strategy.value !== "맞춤 한도"; });
    body.append(fields);
    const status = el("p", "", "admin-tone");
    status.id = "limit-warning";
    status.setAttribute("role", "alert");
    body.append(status);
    body.oninput = () => { accountEdit.warn = false; status.textContent = ""; confirm.textContent = "저장"; };
  } else {
    body.oninput = null;
    body.append(el("p", kind === "delete" ? "계정과 소유한 온라인 공간 및 기록을 삭제합니다. 삭제하면 복구할 수 없습니다." : account.suspended ? "이 계정의 로그인을 다시 허용합니다." : "이 계정의 서비스 이용을 정지합니다."));
  }
  if (kind === "delete") {
    const label = el("label", "확인용 이메일");
    const input = el("input");
    input.id = "delete-email";
    input.autocapitalize = "off";
    input.autocomplete = "off";
    input.placeholder = account.email;
    input.addEventListener("input", () => { confirm.disabled = input.value.trim() !== account.email; });
    label.append(input);
    body.append(label);
  }
  dialog.showModal();
}

$("#account-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!isAdmin() || !accountEdit) return;
  const { account, kind } = accountEdit;
  if (kind === "limit") {
    const mode = $("#limit-mode").value;
    const defaults = ["250", "3", "100"];
    const limits = $$("#limit-fields input").map((input, i) => input.value || defaults[i]);
    if (mode === "맞춤 한도" && limits.some((limit, i) => Number(limit) < account.used[i]) && !accountEdit.warn) {
      accountEdit.warn = true;
      $("#limit-warning").textContent = "현재 사용량보다 낮은 한도입니다. 기존 자료는 보존되며 추가 사용이 제한됩니다.";
      $("#account-confirm").textContent = "이대로 저장";
      return;
    }
    account.custom = mode === "맞춤 한도";
    account.unlimited = mode === "무제한";
    account.limits = account.custom ? limits : defaults;
  } else if (kind === "suspend") {
    account.suspended = !account.suspended;
  } else {
    if ($("#delete-email").value.trim() !== account.email) return;
    accounts.splice(accounts.indexOf(account), 1);
  }
  $("#account-dialog").close();
  renderAccounts();
  $("#admin-status").textContent = "시안 계정 변경을 저장했습니다.";
});
$("#register").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!isAdmin()) return;
  const input = $("input", event.currentTarget);
  const email = input.value.trim().toLowerCase();
  if (accounts.some((account) => account.email === email)) {
    input.setCustomValidity("이미 등록된 이메일입니다.");
    input.reportValidity();
    return;
  }
  accounts.push({ email, suspended: false, limits: ["250", "3", "100"], used: [0, 0, 0] });
  input.value = "";
  renderAccounts();
  $("#admin-status").textContent = email + "을 시안에 등록했습니다.";
});
$("#register input").addEventListener("input", (event) => event.currentTarget.setCustomValidity(""));

const progressData = [
  ["2026-12-02", "웹 오픈베타", "신규 워크스페이스 진입 검토", "진행"],
  ["2026-12-04", "웹 오픈베타", "온보딩 안내문 초안 정리", "완료"],
  ["2026-12-07", "웹 오픈베타", "모바일 기록 입력 화면 점검", "진행"],
  ["2026-12-07", "고객 피드백", "고객 문의 유형 분류", "완료"],
];
function progressFilters() {
  return [$("#progress-start").value, $("#progress-end").value, $("#progress-task").value];
}
function progressRows() {
  const [start, end, work] = progressFilters();
  return progressData.filter(([date, category]) => (!start || date >= start) && (!end || date <= end) && (!work || category === work));
}
function renderProgress() {
  const list = $("#progress-list");
  list.replaceChildren();
  const rows = progressRows();
  const [start, end] = progressFilters();
  if (!rows.length) list.append(el("p", start && end && start > end ? "종료일은 시작일 이후를 선택해 주세요." : "선택한 기간에 표시할 기록이 없습니다."));
  for (const label of new Set(rows.map((row) => row[1]))) {
    const records = rows.filter((row) => row[1] === label);
    const article = el("article", undefined, "progress-item");
    const heading = el("h3", label);
    const items = el("ul");
    items.append(...records.map(([date, , title, state]) => el("li", date.slice(5) + " · " + state + " · " + title)));
    article.append(heading, el("p", "기록 " + records.length + "건 · 완료 " + records.filter((row) => row[3] === "완료").length + "건", "muted"), items);
    list.append(article);
  }
  $("[data-download=progress]").disabled = Boolean(start && end && start > end);
}
for (const input of $$(".filter-row :is(input, select)")) input.addEventListener("change", renderProgress);
for (const button of $$("[data-download]")) button.addEventListener("click", () => {
  const weekly = button.dataset.download === "weekly";
  const [start, end] = progressFilters();
  const filename = weekly ? "2026-W50-summary.md" : (start || "처음") + "_" + (end || "현재") + "-progress.md";
  const markdown = weekly
    ? "# 주간 요약\n\n## 완료한 일\n- 온보딩 안내문 초안을 정리했습니다.\n- 11월 고객 문의를 4개 유형으로 분류했습니다.\n\n## 진행 중인 일\n- 신규 워크스페이스 만들기 화면을 모바일에서 검토하고 있습니다.\n"
    : "# 업무별 진행경과\n\n" + progressRows().map(([date, category, title, state]) => "- " + date + " · " + category + " · " + state + " · " + title).join("\n") + "\n";
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const download = el("a");
  download.href = url;
  download.download = filename;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

const noteScene = $("#note");
const noteTitleField = $("#note-title");
const noteBody = $("#note-blocks");
const noteTools = $("#note-tools");
const noteChoices = $("#note-choices");
const noteDesktop = matchMedia("(min-width: 1024px) and (pointer: fine)");
const noteViewport = window.visualViewport;
const noteTypes = { p: "문단", heading: "제목", list: "글머리표", check: "체크 목록" };

let editingNote = false;
let noteSaved = false;
let noteTitle = "웹 오픈베타 운영 메모";
let noteBlocks = [
  { type: "p", text: "첫 공개 주간에 확인한 내용과 다음 배포에서 점검할 항목을 정리합니다." },
  { type: "heading", text: "이번 주 확인 사항" },
  { type: "p", text: "데스크탑과 웹에서 같은 공간을 열어 업무 기록과 주간 요약이 일치하는지 확인했습니다." },
  { type: "p", text: "휴대폰에서 업무노트를 열고, 운영 회의 중에도 내용을 바로 고칠 수 있는 흐름을 확인합니다." },
  { type: "heading", text: "배포 전 체크리스트" },
  { type: "check", text: "모바일에서 신규 워크스페이스 목록 확인", checked: true },
  { type: "check", text: "펼친 폴드에서 업무노트 저장 후 동기화 확인" },
  { type: "list", text: "금요일 운영 회의에서 점검 결과 공유" },
];
let noteDraft;
let noteTitleDraft;
let selectedBlock = 0;
let noteTrigger = null;

function syncNoteToolbar() {
  const active = document.activeElement;
  const typing = active?.isContentEditable && noteScene.contains(active);
  const visible = editingNote && (noteDesktop.matches || typing || noteTools.contains(active));
  noteTools.hidden = !visible;
  noteScene.toggleAttribute("data-editor-active", visible);
  $("#note-format").disabled = selectedBlock < 0;
  $("#note-block-actions").disabled = selectedBlock < 0;
  if (!visible) closeNoteChoices();
}

function syncNoteViewport() {
  const inset = !noteDesktop.matches && noteViewport?.scale === 1
    ? Math.max(0, window.innerHeight - noteViewport.height - noteViewport.offsetTop)
    : 0;
  noteScene.style.setProperty("--note-viewport-inset", inset + "px");
  noteScene.style.setProperty("--note-safe-bottom", inset > 0 ? "0px" : "env(safe-area-inset-bottom, 0px)");
  const active = document.activeElement;
  if (!inset || !active?.isContentEditable || !noteScene.contains(active)) return;
  const selection = getSelection();
  const caret = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null;
  const bottom = caret?.bottom || active.getBoundingClientRect().bottom;
  const safeBottom = noteViewport.offsetTop + noteViewport.height - noteTools.offsetHeight - 10;
  if (bottom > safeBottom) window.scrollBy(0, bottom - safeBottom);
}

function syncNoteDevice() {
  noteScene.classList.toggle("note-touch", !noteDesktop.matches);
  $("#note-block-actions").hidden = !noteDesktop.matches;
  $("#note-finish-input").hidden = noteDesktop.matches;
  if (!noteDesktop.matches && noteTrigger?.id === "note-block-actions") closeNoteChoices();
  syncNoteToolbar();
  syncNoteViewport();
}

function closeNoteChoices() {
  noteTrigger?.setAttribute("aria-expanded", "false");
  noteTrigger = null;
  noteChoices.hidden = true;
}

function focusNoteBlock(index, atEnd = true) {
  const field = $(`[data-note-block="${index}"]`, noteBody);
  if (!field) return;
  field.focus({ preventScroll: true });
  const selection = getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(!atEnd);
  selection.removeAllRanges();
  selection.addRange(range);
  syncNoteViewport();
}

function insertNoteBlock(type, after) {
  const index = Math.min(after + 1, noteDraft.length);
  noteDraft.splice(index, 0, { type, text: "" });
  renderNote(index);
}

function toggleNoteChoices(kind, trigger, keyboard) {
  if (noteTrigger === trigger) {
    closeNoteChoices();
    return;
  }
  closeNoteChoices();
  noteTrigger = trigger;
  noteChoices.replaceChildren();
  const current = noteDraft[selectedBlock];
  if (kind === "block") {
    for (const [delta, icon, label] of [[-1, "up", "위로 이동"], [1, "down", "아래로 이동"]]) {
      const index = selectedBlock;
      const next = index + delta;
      noteChoices.append(action(label, icon, () => {
        [noteDraft[index], noteDraft[next]] = [noteDraft[next], noteDraft[index]];
        renderNote(next);
      }, { disabled: next < 0 || next >= noteDraft.length }));
    }
  } else {
    for (const [type, label] of Object.entries(noteTypes)) {
      const button = action(label, null, () => {
        if (kind === "add") {
          insertNoteBlock(type, selectedBlock);
        } else {
          current.type = type;
          renderNote(selectedBlock);
        }
      });
      if (kind === "format") button.setAttribute("aria-pressed", String(type === current.type));
      noteChoices.append(button);
    }
  }
  trigger.setAttribute("aria-expanded", "true");
  noteChoices.style.setProperty("--note-tool-anchor", trigger.offsetLeft + "px");
  noteChoices.hidden = false;
  if (keyboard) $("button:enabled", noteChoices)?.focus();
}

function renderNote(focusIndex) {
  closeNoteChoices();
  noteScene.toggleAttribute("data-editing", editingNote);
  noteTitleField.textContent = editingNote ? noteTitleDraft : noteTitle;
  noteTitleField.contentEditable = editingNote ? "plaintext-only" : "false";
  noteTitleField.dataset.placeholder = "노트 제목";
  if (editingNote) {
    noteTitleField.setAttribute("aria-label", "노트 제목");
    noteTitleField.setAttribute("role", "textbox");
  } else {
    noteTitleField.removeAttribute("aria-label");
    noteTitleField.removeAttribute("role");
  }
  $("#note-cancel").hidden = !editingNote;
  $("#note-edit span").textContent = editingNote ? "저장" : "편집";
  $("#note-state").textContent = editingNote ? "편집 중" : noteSaved ? "시안에 저장됨" : "12월 7일 수정";
  noteBody.replaceChildren();
  const blocks = editingNote ? noteDraft : noteBlocks;
  blocks.forEach((block, index) => {
    const editor = el(block.type === "heading" ? "h2" : "p", block.text, "note-block");
    if (editingNote) {
      editor.contentEditable = "plaintext-only";
      editor.setAttribute("role", "textbox");
      editor.setAttribute("aria-multiline", "true");
      editor.setAttribute("aria-label", noteTypes[block.type] + " " + (index + 1));
      editor.dataset.placeholder = noteTypes[block.type] + " 입력";
      editor.dataset.noteBlock = String(index);
      editor.addEventListener("focus", () => { selectedBlock = index; });
      editor.addEventListener("input", () => { block.text = editor.innerText; });
      editor.addEventListener("keydown", (event) => {
        if (event.isComposing || event.keyCode === 229 || event.shiftKey || event.key !== "Enter") return;
        event.preventDefault();
        insertNoteBlock(block.type === "heading" ? "p" : block.type, index);
      });
    }
    if (block.type === "check") {
      const item = el("div", undefined, "note-item note-check");
      const label = el("label", undefined, "note-checkbox");
      const checkbox = el("input");
      checkbox.type = "checkbox";
      checkbox.checked = block.checked === true;
      checkbox.disabled = !editingNote;
      checkbox.setAttribute("aria-label", block.text || "체크 목록 항목");
      checkbox.addEventListener("change", () => { block.checked = checkbox.checked; });
      if (editingNote) editor.addEventListener("input", () => checkbox.setAttribute("aria-label", block.text || "체크 목록 항목"));
      label.append(checkbox);
      item.append(label, editor);
      noteBody.append(item);
    } else if (block.type === "list") {
      const item = el("div", undefined, "note-item");
      const bullet = el("span", "•", "note-bullet");
      bullet.setAttribute("aria-hidden", "true");
      item.append(bullet, editor);
      noteBody.append(item);
    } else {
      noteBody.append(editor);
    }
  });
  if (focusIndex !== undefined) focusNoteBlock(focusIndex);
  syncNoteToolbar();
}

noteTitleField.addEventListener("focus", () => { selectedBlock = -1; });
noteTitleField.addEventListener("input", () => { noteTitleDraft = noteTitleField.innerText; });
noteTitleField.addEventListener("keydown", (event) => {
  if (event.isComposing || event.keyCode === 229 || event.key !== "Enter") return;
  event.preventDefault();
  focusNoteBlock(0, false);
});
noteScene.addEventListener("focusin", (event) => {
  if (event.target.isContentEditable) closeNoteChoices();
  syncNoteToolbar();
});
noteScene.addEventListener("focusout", () => requestAnimationFrame(syncNoteToolbar));
noteTools.addEventListener("mousedown", (event) => {
  if (document.activeElement?.isContentEditable) event.preventDefault();
});
noteTools.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !noteTrigger) return;
  const trigger = noteTrigger;
  closeNoteChoices();
  trigger.focus();
});

$("#note-edit").addEventListener("click", () => {
  if (editingNote) {
    noteTitle = noteTitleDraft.trim() || "제목 없는 노트";
    noteBlocks = noteDraft.filter(({ text }) => text.trim());
    if (!noteBlocks.length) noteBlocks.push({ type: "p", text: "" });
    $("#note-preview-title").textContent = noteTitle;
    $("#note-list-title").textContent = noteTitle;
    noteSaved = true;
    editingNote = false;
    renderNote();
  } else {
    noteTitleDraft = noteTitle;
    noteDraft = noteBlocks.map((block) => ({ ...block }));
    editingNote = true;
    renderNote(0);
  }
});
$("#note-cancel").addEventListener("click", () => {
  editingNote = false;
  renderNote();
  $("#note-edit").focus();
});
for (const [id, kind] of [["note-add", "add"], ["note-format", "format"], ["note-block-actions", "block"]]) {
  $("#" + id).addEventListener("click", (event) => toggleNoteChoices(kind, event.currentTarget, event.detail === 0));
}
$("#note-finish-input").addEventListener("click", () => $("#note-edit").focus({ preventScroll: true }));
noteDesktop.addEventListener("change", syncNoteDevice);
noteViewport?.addEventListener("resize", syncNoteViewport);
noteViewport?.addEventListener("scroll", syncNoteViewport);
syncNoteDevice();

for (const button of $$("[data-dialog]")) button.addEventListener("click", () => {
  const name = button.dataset.dialog;
  if (name === "work-dialog") {
    $("#work-context").textContent = "제품 운영 · " + weekText();
    $("#work-status").textContent = "";
  }
  $("#" + name).showModal();
  if (name === "entry-dialog") {
    if (!entryRows.children.length) {
      addEntry("오픈베타 사용성 검토에서 나온 기록 입력과 워크스페이스 이동 흐름을 정리합니다.", "휴대폰에서 긴 문장이 입력란 밖으로 잘리지 않는지 확인합니다.");
      addEntry("금요일 운영 회의 준비");
    }
    for (const area of $$("textarea", entryRows)) grow(area);
  }
});
for (const button of $$("[data-close]")) button.addEventListener("click", () => button.closest("dialog").close());

renderSpaces();
renderAccounts();
renderProgress();
renderNote();
showScene();
