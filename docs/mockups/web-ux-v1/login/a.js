/* global document */
// A안 DOM: 왼쪽 브랜드 영역 + 축소 주간 보드(가상 업무 색만, 글자 없음)
(() => {
  const days = ["월", "화", "수", "목", "금", "토", "일"];
  const works = [["c1", [1, 1, 0, 1, 1, 0, 0]], ["c3", [0, 1, 1, 0, 1, 0, 0]], ["c5", [1, 0, 1, 1, 0, 0, 0]], ["c7", [0, 0, 1, 0, 1, 1, 0]]];
  const hero = document.createElement("section");
  hero.className = "login-hero";
  let cells = '<div class="mb-head"></div>' + days.map((d, i) => `<div class="mb-head${i === 1 ? " mb-today" : ""}">${d}</div>`).join("");
  works.forEach(([c, row], r) => {
    cells += `<div class="mb-work" data-work-color="${c}">업무 ${r + 1}</div>`;
    row.forEach((on, i) => { cells += `<div class="${i === 1 ? "mb-today" : ""}" data-work-color="${c}">${on ? `<span class="mb-line"></span>${(i + r) % 2 ? '<span class="mb-line short"></span>' : ""}` : ""}</div>`; });
  });
  hero.innerHTML = `<h2>요일마다 남긴 기록이<br>한 주의 흐름이 됩니다</h2><div class="mini-board" aria-hidden="true">${cells}</div><p class="login-tagline">데스크탑에서 쓰던 온라인 워크스페이스를 웹에서 이어서 엽니다.</p>`;
  document.querySelector("main.auth").before(hero);
})();
