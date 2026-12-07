/* global AbortSignal, BroadcastChannel, addEventListener, document, fetch, location, navigator */
import { recentWorkspace, startView, storeStartView } from "/assets/web-preferences.js";

const pick = (name) => document.getElementById("web-" + name);
const startChoices = pick("start");
function selectStartView() {
  const choice = startView();
  for (const input of startChoices.querySelectorAll("input")) input.checked = input.value === choice;
}
selectStartView();
startChoices.disabled = false;
startChoices.addEventListener("change", ({ target }) => {
  const saved = storeStartView(target.value);
  if (!saved) selectStartView();
  pick("start-status").textContent =
    saved === "local"
      ? "시작 화면을 저장했습니다."
      : saved === "session"
        ? "이 탭에 시작 화면을 적용했습니다."
        : "브라우저에서 시작 화면을 저장할 수 없습니다.";
});

const inspect = pick("check");
const copy = pick("copy");
const status = pick("diagnostics-status");
const fallback = pick("diagnostics-text");
const sessions = typeof BroadcastChannel === "function" ? new BroadcastChannel("wj-web-session") : null;
let report = "";

async function check(path) {
  const response = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!response.ok) return { status: response.status };
  return { status: response.status, data: await response.json() };
}

async function diagnose() {
  inspect.disabled = true;
  copy.disabled = true;
  fallback.hidden = true;
  status.textContent = "연결을 확인하는 중입니다.";
  const [health, account] = await Promise.allSettled([check("/healthz"), check("/api/spaces")]);
  const app = health.status === "fulfilled" ? health.value.data : undefined;
  const session = account.status === "fulfilled" ? account.value : undefined;
  if ([401, 403].includes(session?.status)) return location.replace("/login");
  const serverOk = app?.status === "ok" && app.app === "work-journey-board-web";
  const accountOk = Array.isArray(session?.data?.spaces);
  const recent = accountOk ? recentWorkspace(session.data.orderScope) : null;
  const reachable = recent && session.data.spaces.some(({ id }) => id === recent.id);
  const syncStates = { ready: "동기화됨", error: "연결 확인 필요" };
  const sync = reachable && Object.hasOwn(syncStates, recent.state) ? syncStates[recent.state] : undefined;
  const time = reachable && Number.isFinite(recent.updatedAt) ? new Date(recent.updatedAt) : null;
  const formatted =
    time && Number.isFinite(time.valueOf())
      ? new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short" }).format(time)
      : null;

  const entries = [
    ["server", "웹 서비스", serverOk ? "연결됨" : "연결 확인 필요"],
    ["account", "워크스페이스 목록", accountOk ? "조회됨" : "조회 실패"],
    ["sync", "마지막 워크스페이스 동기화", formatted && sync ? `${sync} · ${formatted}` : "확인 기록 없음"],
  ];
  for (const [id, , value] of entries) pick(id).textContent = value;
  report = [
    "Work Journey Board 웹 연결 진단",
    `버전 ${pick("version").textContent}`,
    ...entries.map(([, label, value]) => `${label} ${value}`),
  ].join("\n");
  copy.disabled = false;
  inspect.disabled = false;
  status.textContent = "연결 확인을 마쳤습니다.";
}

inspect.disabled = false;
inspect.addEventListener("click", diagnose);
copy.addEventListener("click", async () => {
  if (!report) return;
  try {
    await navigator.clipboard.writeText(report);
    fallback.hidden = true;
    status.textContent = "연결 진단을 복사했습니다.";
  } catch {
    fallback.value = report;
    fallback.hidden = false;
    fallback.focus();
    fallback.select();
    status.textContent = "선택한 텍스트를 복사할 수 있습니다.";
  }
});

sessions?.addEventListener("message", (event) => {
  if (event.data === "logout") location.replace("/login");
});
addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
