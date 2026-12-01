/* global document, navigator, MutationObserver */
// U5(18): 브라우저 언어가 한국어가 아니면 날짜·시각 입력칸이 11/30/2026, 09:30 AM처럼 보인다.
// 이때만 입력칸 옆에 한국어 표기(2026. 11. 30. (월) · 오전 9:30)를 값 표시로 함께 둔다. 한국어 브라우저는 그대로 둔다.
const SKIP = "#journal-date, [data-no-echo]";
const weekdays = ["일", "월", "화", "수", "목", "금", "토"];

export function koreanDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return "";
  const [, y, m, d] = match.map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${y}. ${m}. ${d}. (${weekdays[day]})`;
}

export function koreanTime(value) {
  const match = /^(\d{2}):(\d{2})/.exec(value ?? "");
  if (!match) return "";
  const hour = Number(match[1]);
  const half = hour < 12 ? "오전" : "오후";
  return `${half} ${hour % 12 || 12}:${match[2]}`;
}

function echoFor(input) {
  // [입력칸][지우기]처럼 한 줄로 묶인 칸은 그 묶음 아래에 둔다
  const anchor = input.parentElement?.classList.contains("record-timing-input") ? input.parentElement : input;
  let echo = anchor.nextElementSibling;
  if (!echo?.classList.contains("web-date-echo")) {
    echo = document.createElement("span");
    echo.className = "web-date-echo";
    echo.setAttribute("aria-hidden", "true");
    anchor.after(echo);
  }
  return echo;
}

function refresh(input) {
  if (input.matches(SKIP)) return;
  const text = input.type === "time" ? koreanTime(input.value) : koreanDate(input.value);
  const echo = echoFor(input);
  echo.textContent = text;
  echo.hidden = !text;
}

export function mountDateEcho(root = document) {
  if (/^ko\b/i.test(navigator.language ?? "")) return;
  const all = (scope) => scope.querySelectorAll?.('input[type="date"], input[type="time"]') ?? [];
  for (const input of all(root)) refresh(input);
  const update = (event) => {
    if (event.target.matches?.('input[type="date"], input[type="time"]')) refresh(event.target);
  };
  root.addEventListener("input", update, true);
  root.addEventListener("change", update, true);
  // 화면이 값을 넣고 시트를 열면(open·hidden 변경) 그 안의 입력칸 표기를 다시 맞춘다
  new MutationObserver((changes) => {
    for (const { target, addedNodes } of changes) {
      for (const input of all(target)) refresh(input);
      for (const node of addedNodes) if (node.nodeType === 1) for (const input of all(node)) refresh(input);
    }
  }).observe(root === document ? document.body : root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["open", "hidden"],
  });
}
