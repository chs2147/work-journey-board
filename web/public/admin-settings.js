/* global document, location */
import { api, renderUsage } from "/assets/app.js";
import { toneStatus } from "/assets/status-tone.js";

const byId = (id) => document.getElementById(id);
const status = byId("admin-status");
const accounts = byId("admin-accounts");
const registration = byId("admin-register");
const dialog = byId("admin-dialog");
const form = dialog.querySelector("form");
const fields = byId("admin-fields");
const warning = byId("admin-warning");
const submit = byId("admin-save");
const close = byId("admin-close");
const unit = 1024 ** 2;
const limits = [
  ["images", "이미지 (MiB)", unit],
  ["spaces", "워크스페이스 (개)", 1],
  ["records", "기록 (MiB)", unit],
];
let current;
let busy = false;

function el(tag, text = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, run, danger = false, icon) {
  const node = el("button", label, danger ? "delete-action" : "quiet");
  node.type = "button";
  if (icon) node.prepend(el("span", icon, "admin-action-icon"));
  node.querySelector(".admin-action-icon")?.setAttribute("aria-hidden", "true");
  node.addEventListener("click", run);
  return node;
}

function handle(error) {
  if (error.status === 401 || error.code === "ADMIN_REQUIRED") {
    accounts.replaceChildren();
    location.replace(error.status === 401 ? "/login" : "/settings/account");
    return;
  }
  toneStatus(dialog.open ? warning : status, error.message);
}

function setBusy(value) {
  busy = value;
  for (const control of [
    ...registration.elements,
    ...form.elements,
    close,
    ...accounts.querySelectorAll("button"),
  ])
    control.disabled = value;
}

function showAccount(account, kind) {
  if (busy) return;
  current = { account, kind, warned: false };
  fields.replaceChildren(el("p", account.email ?? account.userId, "record-meta"));
  warning.textContent = "";
  const title = {
    limit: "한도 설정",
    delete: "계정 삭제",
    suspend: account.suspended ? "이용 재개" : "이용 정지",
  }[kind];
  byId("admin-title").textContent = title;
  submit.textContent = kind === "limit" ? "저장" : title;
  submit.className =
    kind === "delete" || (kind === "suspend" && !account.suspended) ? "delete-action" : "primary";
  submit.disabled = false;
  if (kind === "limit") {
    const policy = el("label", "한도 정책");
    const select = el("select");
    select.name = "policy";
    for (const [value, label] of [
      ["custom", "맞춤 한도"],
      ["unlimited", "무제한"],
      ["reset", "기본 한도"],
    ]) {
      const option = el("option", label);
      option.value = value;
      select.append(option);
    }
    policy.append(select);
    fields.append(policy);
    const controls = el("div", "", "admin-limit-fields");
    for (const [key, name, scale] of limits) {
      const label = el("label", name);
      const input = el("input");
      input.name = key;
      input.type = "number";
      input.min = "0";
      input.max = String(Math.floor(1e12 / scale));
      input.placeholder = "기본 한도";
      input.value = account.limits[key] === null ? "" : String(Math.round(account.limits[key] / scale));
      label.append(input);
      controls.append(label);
    }
    fields.append(controls);
    select.addEventListener("change", () => {
      controls.hidden = select.value !== "custom";
      for (const input of controls.querySelectorAll("input")) input.disabled = controls.hidden;
    });
  } else if (kind === "delete") {
    fields.append(el("p", "계정과 소유한 온라인 공간 및 기록이 삭제됩니다. 삭제하면 복구할 수 없습니다."));
    const label = el("label", account.email ? "확인용 이메일" : "확인용 계정 ID");
    const input = el("input");
    input.name = "confirmation";
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.placeholder = account.email ?? account.userId;
    label.append(input);
    fields.append(label);
    submit.disabled = true;
    input.addEventListener("input", () => {
      submit.disabled = input.value.trim() !== input.placeholder;
    });
  } else {
    fields.append(
      el(
        "p",
        account.suspended
          ? "이 계정의 저장 권한을 다시 허용합니다."
          : "이 계정의 온라인 공간 쓰기를 정지합니다.",
      ),
    );
  }
  dialog.showModal();
}

function renderAccount(account) {
  const row = el("li", "", "admin-account");
  const heading = el("div");
  heading.append(el("strong", account.email ?? account.userId));
  heading.append(
    el(
      "p",
      account.admin
        ? "관리자"
        : account.suspended
          ? "이용 정지"
          : account.unlimited
            ? "무제한"
            : account.custom
              ? "맞춤 한도"
              : "기본 한도",
      "record-meta",
    ),
  );
  row.append(heading);
  if (!account.admin) {
    const actions = el("div", "", "actions");
    actions.append(
      button("한도 설정", () => showAccount(account, "limit")),
      button(
        account.suspended ? "재개" : "정지",
        () => showAccount(account, "suspend"),
        !account.suspended,
        account.suspended ? "▷" : "⏸",
      ),
      button("계정 삭제", () => showAccount(account, "delete"), true, "⌫"),
    );
    row.append(actions);
  }
  const details = el("details");
  const gauges = el("ul", "", "account-usage");
  gauges.append(...renderUsage(account));
  details.append(el("summary", "계정 사용량"), gauges);
  row.append(details);
  return row;
}

async function load() {
  const { project, accounts: rows } = await api("/api/admin");
  byId("admin-project").replaceChildren(
    ...renderUsage(
      {
        used: { images: project.images, db: project.db },
        limits: { images: project.imagesLimit, db: project.dbLimit },
      },
      true,
    ),
  );
  accounts.replaceChildren(...rows.map(renderAccount));
}

registration.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const input = byId("admin-email");
  setBusy(true);
  try {
    const result = await api("/api/admin/register", { email: input.value.trim() });
    input.value = "";
    await load();
    status.textContent = result.created ? "사용자를 등록했습니다." : "이미 등록된 사용자입니다.";
  } catch (error) {
    handle(error);
  } finally {
    setBusy(false);
  }
});

form.addEventListener("input", () => {
  if (!current) return;
  current.warned = false;
  warning.textContent = "";
  if (current.kind === "limit") submit.textContent = "저장";
});
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || !current) return;
  const { account, kind } = current;
  const payload = { userId: account.userId };
  if (kind === "limit") {
    const policy = form.elements.policy.value;
    if (policy === "reset") payload.reset = true;
    else if (policy === "unlimited") payload.unlimited = true;
    else {
      payload.unlimited = false;
      for (const [key, , scale] of limits) {
        const value = form.elements[key].value;
        payload[key] = value === "" ? null : Number(value) * scale;
      }
      if (
        !current.warned &&
        limits.some(([key]) => payload[key] !== null && payload[key] < account.used[key])
      ) {
        current.warned = true;
        toneStatus(warning, "현재 사용량보다 한도가 낮습니다. 기존 자료는 보존되며 추가 저장이 제한됩니다.");
        submit.textContent = "이대로 저장";
        return;
      }
    }
  } else if (kind === "delete") {
    payload.confirmation = form.elements.confirmation.value;
    if (payload.confirmation.trim() !== (account.email ?? account.userId)) return;
  } else payload.suspended = !account.suspended;
  setBusy(true);
  try {
    await api(kind === "delete" ? "/api/admin/delete" : "/api/admin/update", payload);
    dialog.close();
    await load();
    status.textContent = kind === "delete" ? "계정 삭제를 요청했습니다." : "변경 내용을 저장했습니다.";
  } catch (error) {
    handle(error);
  } finally {
    setBusy(false);
  }
});
close.addEventListener("click", () => {
  if (!busy) dialog.close();
});
dialog.addEventListener("cancel", (event) => {
  if (busy) event.preventDefault();
});
setBusy(true);
load()
  .catch(handle)
  .finally(() => setBusy(false));
