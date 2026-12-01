/* global addEventListener, document, history, location, sessionStorage, URL */
// 뒤로가기 아이콘 버튼([data-web-back]).
// 서버가 Referrer-Policy: no-referrer라 이전 주소를 알 수 없으므로, 이 탭에서 지나온 화면(경로)을 sessionStorage에 쌓아 두고
// 바로 앞 화면이 있으면 그리로, 없으면 href(상위 화면)로 간다. 같은 화면 안의 주소 변화(날짜·기록 열기)는 한 화면으로 친다.
const KEY = "wjb-web-trail";
const BACK = "wjb-web-back";
const LIMIT = 30;

function read() {
  try {
    const trail = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(trail) ? trail.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function write(trail) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(trail.slice(-LIMIT)));
  } catch {
    // 저장소를 쓸 수 없으면 상위 화면으로만 돌아간다
  }
}

const pathOf = (address) => new URL(address, location.origin).pathname;

function record() {
  const here = location.pathname + location.search;
  if (["/", "/login"].includes(location.pathname)) return write([]);
  const trail = read();
  let wentBack = false;
  try {
    wentBack = sessionStorage.getItem(BACK) === "1";
    sessionStorage.removeItem(BACK);
  } catch {
    // 무시
  }
  const top = trail.at(-1);
  const before = trail.at(-2);
  if (wentBack || (before && pathOf(before) === location.pathname)) trail.splice(-1, 1);
  if (trail.length && pathOf(trail.at(-1)) === location.pathname) trail[trail.length - 1] = here;
  else if (top === undefined || pathOf(top) !== location.pathname || wentBack) trail.push(here);
  else trail[trail.length - 1] = here;
  write(trail);
}

// 같은 화면 안에서 주소가 바뀌면(날짜 이동 등) 마지막 항목만 고친다
for (const method of ["pushState", "replaceState"]) {
  const original = history[method].bind(history);
  history[method] = (...args) => {
    original(...args);
    const trail = read();
    if (trail.length && pathOf(trail.at(-1)) === location.pathname) {
      trail[trail.length - 1] = location.pathname + location.search;
      write(trail);
    }
  };
}

addEventListener("pageshow", record);

document.addEventListener("click", (event) => {
  const link = event.target.closest?.("[data-web-back]");
  if (
    !link ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey
  )
    return;
  const trail = read();
  const previous = trail.at(-2);
  if (!previous || pathOf(previous) === location.pathname) return;
  event.preventDefault();
  try {
    sessionStorage.setItem(BACK, "1");
  } catch {
    // 무시
  }
  location.assign(previous);
});
