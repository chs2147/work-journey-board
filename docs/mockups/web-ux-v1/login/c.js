/* global document */
// C안 DOM: 배경 패턴(공간 아이콘 스프라이트) + 브랜드
(() => {
  const ids = "briefcase folder calendar clipboard memo pencil notebook books bulb chartUp chartBar pin paperclip laptop envelope package tag lock key wrench search alarm hourglass cardIndex scissors ruler".split(" ");
  const pattern = document.createElement("div");
  pattern.className = "login-pattern";
  pattern.setAttribute("aria-hidden", "true");
  let html = "";
  for (let i = 0; i < 260; i++) html += `<span><svg><use href="/assets/workspace-icons.svg#${ids[(i * 7) % ids.length]}"/></svg></span>`;
  pattern.innerHTML = html;
  document.body.prepend(pattern);
  const brand = document.createElement("section");
  brand.className = "login-brand";
  brand.innerHTML = `<div class="mark"><img src="/assets/icon.svg" alt=""></div><div class="wordmark" role="img" aria-label="Work Journey Board"></div>`;
  document.querySelector("main.auth").before(brand);
})();
