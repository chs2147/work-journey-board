/* global BroadcastChannel, addEventListener, confirm, document, fetch, FormData, location, setTimeout, URLSearchParams */
import {
  displaySpaceMark,
  hiddenSpaces,
  orderSpaces,
  rememberSpaceOrder,
  rememberHiddenSpaces,
  spaceSettingsLink,
} from "/assets/space-display.js";
import { recentWorkspace, showFirstHelp, spaceStart } from "/assets/web-preferences.js";
import { mountDeleteConfirmation } from "/assets/delete-confirm.js";
import { toneStatus } from "/assets/status-tone.js";
import { mountOtp } from "/assets/otp-input.js";
import { enableCardReordering, reorderVisibleCards } from "/assets/kanban.js";

const messages = {
  CODE_REJECTED: "인증번호를 확인해 주세요. 만료되었다면 다시 받아 주세요.",
  CONSENT_REQUIRED: "이용약관 및 개인정보 처리방침 동의가 필요합니다.",
  ADMIN_REQUIRED: "관리 권한이 필요합니다.",
  ACCOUNT_DELETE_FORBIDDEN: "관리자 계정은 변경하거나 삭제할 수 없습니다.",
  ACCOUNT_NOT_FOUND: "등록된 계정을 찾을 수 없습니다.",
  CONFIRMATION_REQUIRED: "확인용 이메일을 다시 입력해 주세요.",
  INVALID_REQUEST: "입력한 값을 확인해 주세요.",
  INVALID_EMAIL: "이메일 주소를 확인해 주세요.",
  SIGN_OUT_FIRST: "이미 로그인되어 있습니다. 워크스페이스 목록을 열어 주세요.",
  DEVICE_LIMIT: "등록 가능한 기기 수에 도달했습니다. 운영자에게 문의해 주세요.",
  DEVICE_REVOKED: "이 브라우저의 이용 권한이 회수되었습니다. 운영자에게 문의해 주세요.",
  TRY_LATER: "요청이 많습니다. 잠시 뒤 다시 시도해 주세요.",
};
const fallback = "연결을 확인한 뒤 다시 시도해 주세요.";
const notice = new URLSearchParams(location.search).get("notice");

export async function api(path, payload) {
  const options = payload
    ? {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }
    : {};
  const response = await fetch(path, options);
  const data = await response.json();
  if (response.ok) return data;
  const error = new Error(messages[data.error] ?? fallback);
  error.status = response.status;
  error.code = data.error;
  throw error;
}

const emailForm = document.querySelector("#email-form");
if (emailForm) {
  const codeForm = document.querySelector("#code-form");
  const emailInput = document.querySelector("#email");
  const codeInput = document.querySelector("#code");
  const otp = mountOtp([...codeForm.querySelectorAll(".otp-digit")], codeInput);
  const resend = document.querySelector("#resend-code");
  const status = document.querySelector("#login-status");
  if (notice === "account-removed") status.textContent = "계정 삭제 요청이 접수되었습니다.";
  const description = document.querySelector("#login-description");
  const startDescription = description.textContent;
  let resendAfter = 0;

  async function sendCode() {
    const fields = new FormData(emailForm);
    await api("/api/auth/code", {
      email: fields.get("email"),
      agreed: fields.has("agree"),
      version: emailForm.dataset.version,
    });
    emailForm.hidden = true;
    codeForm.hidden = false;
    description.textContent = "등록된 이메일이라면 인증번호가 도착합니다. 메일함을 확인해 주세요.";
    otp.clear();
    otp.focus();
    resendAfter = Date.now() + 60000;
    resend.disabled = true;
    setTimeout(() => {
      if (Date.now() >= resendAfter && codeForm.getAttribute("aria-busy") !== "true") resend.disabled = false;
    }, 60100);
  }

  function bind(control, type, form, action, pending) {
    control.addEventListener(type, async (event) => {
      event.preventDefault();
      if (form.getAttribute("aria-busy") === "true") return;
      form.setAttribute("aria-busy", "true");
      form.querySelectorAll("button").forEach((button) => {
        button.disabled = true;
      });
      status.textContent = pending;
      try {
        await action();
        status.textContent = "";
      } catch (error) {
        if (error.code === "SIGN_OUT_FIRST") return location.assign("/spaces");
        toneStatus(status, error.status ? error.message : fallback);
      } finally {
        form.removeAttribute("aria-busy");
        form.querySelectorAll("button").forEach((button) => {
          button.disabled = false;
        });
        resend.disabled = Date.now() < resendAfter;
      }
    });
  }

  bind(emailForm, "submit", emailForm, sendCode, "인증번호 요청 중입니다.");
  bind(resend, "click", codeForm, sendCode, "인증번호 요청 중입니다.");
  bind(
    codeForm,
    "submit",
    codeForm,
    async () => {
      if (!/^\d{8}$/.test(codeInput.value)) {
        otp.focus();
        throw Object.assign(new Error("8자리 인증번호를 입력해 주세요."), { status: 400 });
      }
      await api("/api/auth/verify", { code: codeInput.value });
      location.assign("/spaces");
    },
    "인증번호 확인 중입니다.",
  );

  document.querySelector("#change-email").addEventListener("click", () => {
    if (codeForm.getAttribute("aria-busy") === "true") return;
    codeForm.hidden = true;
    emailForm.hidden = false;
    description.textContent = startDescription;
    status.textContent = "";
    emailInput.focus();
  });
}

const list = document.querySelector("#space-list");
const usageList = document.querySelector("#account-usage");

export function renderUsage({ used, limits }, project = false) {
  const count = new Intl.NumberFormat("ko-KR");
  const size = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });
  function bytes(value) {
    const units = ["B", "KiB", "MiB", "GiB", "TiB"];
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit++;
    }
    return size.format(value) + " " + units[unit];
  }
  const metrics = project
    ? [
        ["images", "이미지 저장량", bytes],
        ["db", "DB 사용량", bytes],
      ]
    : [
        ["images", "이미지 용량", bytes],
        ["spaces", "워크스페이스", (n) => count.format(n) + "개"],
        ["records", "기록 용량", bytes],
      ];
  return metrics.map(([key, label, format]) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const value = document.createElement("span");
    const max = limits[key];
    const amount = used[key];
    name.textContent = label;
    value.textContent = max === null ? format(amount) + " · 한도 없음" : format(amount) + " / " + format(max);
    value.className = "account-usage-value";
    if (max !== null && amount >= max * 0.8 && (max > 0 || amount > 0)) {
      const badge = document.createElement("span");
      const over = amount >= max;
      badge.className = "account-usage-badge";
      badge.textContent = over ? "한도 도달" : "한도 임박";
      item.dataset.level = over ? "over" : "near";
      name.append(" ", badge);
    }
    const meter = document.createElement(max === null ? "span" : "meter");
    meter.className = "account-usage-meter";
    if (max === null) {
      meter.setAttribute("aria-hidden", "true");
    } else {
      meter.max = max || 1;
      meter.value = max === 0 ? Number(amount > 0) : Math.min(amount, max);
      meter.setAttribute("aria-label", label);
      meter.setAttribute("aria-valuetext", value.textContent);
    }
    item.append(name, value, meter);
    return item;
  });
}

if (list || usageList) {
  const status = document.querySelector("#space-status");
  const reload = document.querySelector("#reload-spaces");
  const logout = document.querySelector("#logout");
  const empty = document.querySelector("#empty-spaces");
  const suspended = document.querySelector("#account-suspended");
  const orderButton = document.querySelector("#edit-space-order");
  const recentLink = document.querySelector("#recent-space");
  const hiddenPanel = document.querySelector("#hidden-spaces");
  const archivePanel = document.querySelector("#archived-spaces");
  const welcome = document.querySelector("#space-welcome");
  if (welcome) {
    document.querySelector("#close-space-welcome").addEventListener("click", () => {
      welcome.hidden = true;
      orderButton.focus();
      if (orderButton.hidden) document.querySelector('.space-heading a[href="/spaces/new"]')?.focus();
    });
  }
  const sessionEvents =
    typeof BroadcastChannel === "function" ? new BroadcastChannel("wj-web-session") : null;
  const deletion =
    usageList &&
    mountDeleteConfirmation(document.querySelector(".delete-panel"), {
      account: true,
      send: (payload) => api("/api/account/delete", payload),
      complete: () => {
        sessionEvents?.postMessage("logout");
        returnToLogin("/login?notice=account-removed");
      },
      recover: () => returnToLogin(),
    });
  let requestNumber = 0;
  let shown = [];
  let spaces = [];
  let archivedSpaces;
  let hidden = new Set();
  let orderScope;
  let ordering = false;
  const account = document.querySelector("#account-email");
  function clearPage() {
    (list ?? usageList).replaceChildren();
    for (const link of document.querySelectorAll("[data-admin-link]")) link.hidden = true;
    account.textContent = "";
    if (empty) empty.hidden = true;
    if (suspended) suspended.hidden = true;
    if (orderButton) orderButton.hidden = true;
    if (recentLink) {
      recentLink.hidden = true;
      recentLink.href = "/spaces";
      recentLink.textContent = "";
    }
    if (welcome) welcome.hidden = true;
    if (hiddenPanel) {
      hiddenPanel.hidden = true;
      hiddenPanel.querySelector("ul").replaceChildren();
    }
    if (archivePanel) {
      archivePanel.hidden = true;
      archivePanel.querySelector("ul").replaceChildren();
    }
    deletion?.update("");
    shown = [];
    spaces = [];
    archivedSpaces = undefined;
    hidden.clear();
    orderScope = undefined;
    ordering = false;
  }
  function returnToLogin(path = "/login") {
    requestNumber++;
    clearPage();
    location.replace(path);
  }
  function setHidden(space, hide) {
    if (hide) hidden.add(space.id);
    else hidden.delete(space.id);
    const saved = rememberHiddenSpaces(orderScope, hidden);
    renderSpaces();
    status.textContent = hide
      ? "워크스페이스를 목록에서 숨겼습니다."
      : "워크스페이스를 목록에 다시 표시했습니다.";
    if (!saved) status.textContent += " 현재 화면에만 적용했습니다.";
    if (hide) {
      hiddenPanel.open = true;
      hiddenPanel.querySelector(`[data-id="${space.id}"] button`)?.focus();
    } else list.querySelector(`[data-space-row="${space.id}"] a`)?.focus();
  }
  function reorder(source, target, after, direction) {
    const previous = spaces.map(({ id }) => id);
    const order = reorderVisibleCards(
      previous,
      shown.map(({ id }) => id),
      source,
      target,
      after,
    );
    if (!order) return;
    const lookup = new Map(spaces.map((space) => [space.id, space]));
    spaces = order.map((id) => lookup.get(id));
    const remembered = rememberSpaceOrder(spaces, orderScope);
    renderSpaces();
    const row = list.querySelector(`[data-space-row="${source}"]`);
    (
      row?.querySelector(`[data-direction="${direction}"]:not(:disabled)`) ??
      row?.querySelector("[data-space-grip]")
    )?.focus();
    status.textContent = remembered
      ? "이 브라우저의 워크스페이스 순서를 저장했습니다."
      : "현재 화면에 워크스페이스 순서를 적용했습니다.";
  }
  function renderSpaces() {
    shown = spaces.filter((space) => !hidden.has(space.id));
    orderButton.hidden = shown.length < 2;
    orderButton.querySelector(".web-label").textContent = ordering ? "순서 편집 닫기" : "목록 순서";
    orderButton.setAttribute("aria-pressed", String(ordering));
    const recentId = recentWorkspace(orderScope)?.id;
    const recent = shown.find(({ id }) => id === recentId);
    recentLink.hidden = !recent;
    recentLink.href = recent ? spaceStart(recent.id, orderScope) : "/spaces";
    recentLink.textContent = recent ? "최근 워크스페이스 열기 · " + recent.name : "";
    list.replaceChildren(
      ...shown.map((space, index) => {
        const item = document.createElement("li");
        item.className = "space-list-row";
        item.dataset.spaceRow = space.id;
        const title = document.createElement("a");
        title.href = spaceStart(space.id, orderScope);
        const mark = document.createElement("span");
        displaySpaceMark(mark, space);
        const name = document.createElement("span");
        name.textContent = space.name;
        title.append(mark, name);
        item.append(title);
        if (ordering) {
          const actions = document.createElement("div");
          actions.className = "space-order-actions";
          const grip = document.createElement("button");
          grip.className = "quiet kanban-handle";
          grip.type = "button";
          grip.textContent = "⠿";
          grip.dataset.spaceGrip = "";
          grip.setAttribute("aria-label", space.name + " 순서 끌기");
          actions.append(grip);
          for (const [label, direction] of [
            ["위로", -1],
            ["아래로", 1],
          ]) {
            const move = document.createElement("button");
            const next = index + direction;
            move.type = "button";
            move.className = "quiet web-order-icon";
            move.append(
              document
                .querySelector(direction < 0 ? "#space-order-up" : "#space-order-down")
                .content.cloneNode(true),
            );
            move.title = label;
            move.setAttribute("aria-label", space.name + " " + label);
            move.dataset.direction = String(direction);
            move.disabled = next < 0 || next >= shown.length;
            move.addEventListener("click", () => {
              reorder(space.id, shown[next].id, direction > 0, direction);
            });
            actions.append(move);
          }
          item.append(actions);
        } else {
          const actions = document.createElement("div");
          actions.className = "space-order-actions";
          const hide = document.createElement("button");
          hide.type = "button";
          hide.className = "quiet";
          hide.textContent = "숨기기";
          hide.setAttribute("aria-label", space.name + " 목록에서 숨기기");
          hide.onclick = () => setHidden(space, true);
          actions.append(spaceSettingsLink(space), hide);
          if (archivedSpaces) actions.append(archiveAction(space, true));
          item.append(actions);
        }
        return item;
      }),
    );
    const hiddenRows = spaces.filter((space) => hidden.has(space.id));
    hiddenPanel.hidden = hiddenRows.length === 0;
    hiddenPanel.querySelector("ul").replaceChildren(
      ...hiddenRows.map((space) => {
        const row = document.createElement("li");
        row.className = "space-list-row";
        row.dataset.id = space.id;
        const name = document.createElement("span");
        name.textContent = space.name;
        const restore = document.createElement("button");
        restore.type = "button";
        restore.className = "quiet";
        restore.textContent = "다시 표시";
        restore.setAttribute("aria-label", space.name + " 목록에 다시 표시");
        restore.onclick = () => setHidden(space, false);
        row.append(name, restore);
        return row;
      }),
    );
    archivePanel.hidden = !archivedSpaces?.length;
    archivePanel.querySelector("ul").replaceChildren(
      ...(archivedSpaces ?? []).map((space) => {
        const item = document.createElement("li");
        item.className = "space-list-row";
        const name = document.createElement("span");
        name.textContent = space.name;
        item.append(name, archiveAction(space, false));
        return item;
      }),
    );
    empty.hidden = spaces.length + (archivedSpaces?.length ?? 0) > 0;
  }
  function archiveAction(space, archive) {
    const control = document.createElement("button");
    control.className = "quiet";
    control.type = "button";
    control.textContent = archive ? "보관" : "보관 해제";
    control.setAttribute("aria-label", space.name + (archive ? " 보관" : " 보관 해제"));
    control.onclick = async () => {
      if (archive && !confirm(space.name + " 워크스페이스를 웹 목록에서 보관할까요?")) return;
      control.disabled = true;
      try {
        await api("/api/spaces/" + space.id + (archive ? "/archive" : "/restore"), {});
        await loadPage();
        archivePanel.open = archive;
        status.textContent = archive ? "워크스페이스를 보관했습니다." : "워크스페이스를 복구했습니다.";
      } catch (error) {
        if (error.status === 401) returnToLogin();
        else toneStatus(status, error.status ? error.message : fallback);
      } finally {
        control.disabled = false;
      }
    };
    return control;
  }
  if (list)
    enableCardReordering(list, reorder, "data-space-row", "data-space-grip", (key, direction) => {
      const index = shown.findIndex(({ id }) => id === key);
      const offset = direction === "down" ? 1 : -1;
      if (shown[index + offset]) reorder(key, shown[index + offset].id, offset > 0, offset);
    });
  orderButton?.addEventListener("click", () => {
    ordering = !ordering;
    status.textContent = "";
    renderSpaces();
  });
  async function loadPage() {
    const current = ++requestNumber;
    reload.hidden = true;
    reload.disabled = true;
    status.textContent = list ? "워크스페이스를 불러오는 중입니다." : "사용량을 불러오는 중입니다.";
    try {
      const data = await api(list ? "/api/spaces" : "/api/account");
      if (current !== requestNumber) return;
      account.textContent = data.email;
      if (usageList) {
        for (const link of document.querySelectorAll("[data-admin-link]"))
          link.hidden = data.usage.admin !== true;
        usageList.replaceChildren(...renderUsage(data.usage));
        suspended.hidden = !data.usage.suspended;
        deletion.update(data.usage.canDeleteAccount ? data.email : "");
        status.textContent = "";
        return;
      }
      orderScope = data.orderScope;
      spaces = orderSpaces(data.spaces, orderScope);
      archivedSpaces = data.archivedSpaces;
      hidden = hiddenSpaces(orderScope);
      renderSpaces();
      if (showFirstHelp()) welcome.hidden = false;
      status.textContent =
        notice === "space-removed"
          ? "워크스페이스를 삭제했습니다."
          : notice === "space-archived"
            ? "보관한 워크스페이스입니다. 이 목록에서 복구할 수 있습니다."
            : "";
      if (notice === "space-archived" && archivePanel) archivePanel.open = true;
    } catch (error) {
      if (current !== requestNumber) return;
      if (error.status === 401 || error.status === 403) return returnToLogin();
      clearPage();
      toneStatus(status, error.status ? error.message : fallback);
      reload.hidden = false;
    } finally {
      reload.disabled = false;
    }
  }
  reload.addEventListener("click", loadPage);
  logout.addEventListener("click", async () => {
    logout.disabled = true;
    requestNumber++;
    try {
      await api("/api/auth/logout", {});
      sessionEvents?.postMessage("logout");
      returnToLogin();
    } catch (error) {
      toneStatus(status, error.status ? error.message : fallback);
      reload.hidden = false;
    } finally {
      logout.disabled = false;
    }
  });
  sessionEvents?.addEventListener("message", (event) => {
    if (event.data === "logout") returnToLogin();
    if (list && event.data?.type === "space-removed") loadPage();
  });
  addEventListener("pagehide", () => {
    requestNumber++;
    clearPage();
  });
  addEventListener("pageshow", (event) => {
    if (event.persisted && !logout.disabled) loadPage();
  });
  loadPage();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !logout.disabled) loadPage();
  });
}
