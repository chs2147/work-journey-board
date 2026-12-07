/* global document, location, crypto, sessionStorage, BroadcastChannel, addEventListener, removeEventListener */
import { api } from "/assets/app.js";
import { spaceStart } from "/assets/web-preferences.js";
import { displaySpaceMark } from "/assets/space-display.js";
import { toneStatus } from "/assets/status-tone.js";

const form = document.querySelector("#new-space form");
const fields = form.querySelector("fieldset");
const submit = form.querySelector('button[type="submit"]');
const name = form.elements.namedItem("name");
const color = form.elements.namedItem("color");
const icon = form.elements.namedItem("icon");
const mark = form.querySelector("#creation-mark");
const preview = form.querySelector("#creation-preview");
const status = form.querySelector("#creation-status");
const progress = form.querySelector("#creation-progress");
let storageKey;
let pending;
let busy = false;
let ended = false;

function warn(event) {
  event.preventDefault();
  event.returnValue = "";
}

function remember() {
  if (!storageKey) return;
  try {
    if (pending) sessionStorage.setItem(storageKey, JSON.stringify(pending));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // The current page can still retry the same request without storage.
  }
}

function render() {
  displaySpaceMark(mark, { color: color.value, icon: icon.value });
  preview.textContent = name.value.trim() || "워크스페이스";
  fields.disabled = !storageKey || busy || Boolean(pending);
  submit.disabled = !storageKey || busy;
  submit.textContent = pending && !busy ? "다시 시도" : "워크스페이스 만들기";
  progress.hidden = !busy;
}

function goToLogin() {
  ended = true;
  removeEventListener("beforeunload", warn);
  location.replace("/login");
}

form.addEventListener("input", render);
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || !storageKey) return;
  const text = name.value.trim();
  if (!text) {
    name.focus();
    status.textContent = "워크스페이스 이름을 입력해 주세요.";
    return;
  }
  pending ??= {
    name: text,
    color: color.value,
    icon: icon.value,
    requestId: crypto.randomUUID(),
    createdAt: Date.now(),
  };
  remember();
  busy = true;
  addEventListener("beforeunload", warn);
  status.textContent = "워크스페이스를 만드는 중입니다.";
  render();
  try {
    const space = await api("/api/spaces/create", pending);
    if (ended) return;
    pending = undefined;
    remember();
    removeEventListener("beforeunload", warn);
    location.assign(spaceStart(space.id));
  } catch (error) {
    if (ended) return;
    if (error.status === 401) return goToLogin();
    const messages = {
      SPACE_LIMIT: "사용량 한도에 도달했습니다. 계정 사용량을 확인해 주세요.",
      READ_ONLY: "현재 이 계정은 워크스페이스를 만들 수 없습니다.",
      SPACE_CREATION_PENDING: "워크스페이스 생성 요청을 처리 중입니다. 잠시 뒤 다시 시도해 주세요.",
      SPACE_REQUEST_CHANGED: "생성 요청이 변경됐습니다. 워크스페이스 목록을 확인한 뒤 새로 시작해 주세요.",
      SPACE_CREATION_CLOSED: "이전 생성 요청이 종료됐습니다. 새로 시작할 수 있습니다.",
      INVALID_REQUEST: "이름·색상·아이콘을 확인해 주세요.",
    };
    status.textContent =
      messages[error.code] ??
      "워크스페이스 생성 결과를 확인하지 못했습니다. 같은 요청으로 다시 시도할 수 있습니다.";
    if (["SPACE_REQUEST_CHANGED", "SPACE_CREATION_CLOSED", "INVALID_REQUEST"].includes(error.code)) {
      pending = undefined;
      remember();
    }
  } finally {
    removeEventListener("beforeunload", warn);
    busy = false;
    if (!ended) render();
  }
});

const sessions = typeof BroadcastChannel === "function" ? new BroadcastChannel("wj-web-session") : null;
sessions?.addEventListener("message", (event) => {
  if (event.data === "logout") goToLogin();
});
addEventListener("pagehide", () => {
  ended = true;
  form.hidden = true;
});
addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});

render();
try {
  const { orderScope } = await api("/api/spaces");
  if (!/^[a-f0-9]{64}$/.test(orderScope)) throw new Error("SPACE_SCOPE_REQUIRED");
  storageKey = "wj-web-create-space:" + orderScope;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (saved?.requestId && typeof saved.name === "string") {
      pending = saved;
      name.value = saved.name;
      color.value = saved.color;
      icon.value = saved.icon;
      status.textContent = "이 브라우저에서 시작한 워크스페이스 생성 요청을 이어갈 수 있습니다.";
    }
  } catch {
    // Unavailable or stale session storage need not block creation.
  }
} catch (error) {
  if (error.status === 401) goToLogin();
  else toneStatus(status, "계정 정보를 불러오지 못했습니다. 이 화면을 새로고침해 주세요.");
}
render();
