/* global document */
// B안 DOM: 카드 위 브랜드(아이콘 + 오늘 날짜 + 한 줄)
(() => {
  const d = new Date();
  const w = "일월화수목금토"[d.getDay()];
  const brand = document.createElement("section");
  brand.className = "login-brand";
  brand.innerHTML = `<img src="/assets/icon.svg" alt=""><span class="login-date">${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. (${w})</span><p class="login-tagline">오늘의 기록을 이어서 적어 볼까요?</p>`;
  document.querySelector("main.auth").before(brand);
})();
