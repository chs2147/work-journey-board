/* global document, MutationObserver */
// U1 시안 전용: 부메뉴·도구 버튼 앞에 데스크탑 아이콘(16px, currentColor, 선 1.5)을 붙이고 이름을 span.web-label로 감싼다.
// 구현 때는 web/pages.mjs가 같은 SVG를 마크업에 넣는다(웹 사본 web/public/web-icons.mjs — 데스크탑 src/ui/common/icons.tsx에서 가져옴).
(() => {
  const d16 = {
    star: '<path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/>',
    summary: '<path d="M3 1.75h8l2 2V14H3Z"/><path d="M5.5 5h5M5.5 8h5M5.5 11h3"/>',
    note: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5 6h6M5 8.5h4"/>',
    week: '<rect x="1.75" y="2.75" width="12.5" height="11.5" rx="1.75"/><path d="M1.75 6.25h12.5M4.75 8.5v3.5M7 8.5v3.5M9.25 8.5v3.5M11.5 8.5v3.5"/>',
    day: '<rect x="2.75" y="2.75" width="10.5" height="11.5" rx="1.75"/><path d="M2.75 6.25h10.5M5.75 1.5v2.5M10.25 1.5v2.5M6 9.5h4"/>',
    help: '<circle cx="8" cy="8" r="6.25"/><path d="M6.2 6.2a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4M8 11.6v.1"/>',
    export: '<path d="M8 1.5v8M5 6.5l3 3 3-3M2 10v4h12v-4"/>',
    add: '<path d="M2.5 4h6.5M2.5 8h6.5M2.5 12h4M12 9v5M9.5 11.5h5"/>',
    tune: '<path d="M2 4h12M2 8h12M2 12h12M5 2v4M11 6v4M6 10v4"/>',
    leave: '<rect x="2.75" y="2.75" width="10.5" height="11.5" rx="1.75"/><path d="M2.75 6.25h10.5M5.75 1.5v2.5M10.25 1.5v2.5"/><circle cx="8" cy="10" r="1.6"/>',
    filter: '<path d="M2.5 3h11l-4.2 5v4.5l-2.6 1.2V8z"/>',
    tag: '<path d="M2 2.5h5.2l6.3 6.3-4.7 4.7-6.3-6.3z"/><circle cx="5.2" cy="5.7" r=".9"/>',
    section: '<path d="M2 2.5h3.5v11H2ZM7.25 2.5h3.5v6h-3.5ZM13.25 10v4.5M11 12.25h4.5"/>',
    complete: '<rect x="2" y="2" width="12" height="12" rx="2"/><path d="M4.5 8l2.5 2.5 4.5-5"/>',
    copy: '<path d="M4 10H2V2h8v2"/><rect x="6" y="6" width="8" height="8"/>',
    space: '<path d="M8 1.5l5.5 3v7L8 14.5l-5.5-3v-7zM2.5 4.5L8 8l5.5-3.5M8 8v6.5"/>',
    link: '<path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1"/>',
    list: '<path d="M6 4h7M6 8h7M6 12h7M2.5 4H3M2.5 8H3M2.5 12H3"/>',
    folder: '<path d="M1.75 4.25a1 1 0 0 1 1-1h3l1.5 1.5h6a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z"/>',
    universe: '<circle cx="3.5" cy="4" r="1.5"/><circle cx="12.5" cy="4.5" r="1.5"/><circle cx="8" cy="12.5" r="1.5"/><path d="M5 4.2l6 .3M4.3 5.3l3 5.8M11.8 5.9 8.8 11"/>',
    search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3.5 3.5"/>',
  };
  const map = [
    ['.journal-title [data-view-link="important"]', "star"],
    ['.journal-title [data-view-link="summary"]', "summary"],
    ['.journal-title [data-view-link="notes"]', "note"],
    ['.journal-title [data-view-link="week"]', "week"],
    ['.journal-title [data-view-link="day"]', "day"],
    ['.journal-title [data-view-link="cabinet"]', "folder"],
    ['.journal-title [data-view-link="universe"]', "universe"],
    ['.journal-title [data-view-link="search"]', "search"],
    ['.journal-title a[href^="/help"]', "help"],
    ['.journal-title [data-view-link="export"]', "export"],
    [".journal-settings-link", "space"],
    ["#journal-add-entry", "add"],
    ["#journal-category-settings", "tune"],
    ["#journal-edit-day-mark", "leave"],
    ["#journal-recorded-only", "filter"],
    ["#journal-tag-filter > summary", "tag"],
    ["#kanban-filters > summary", "filter"],
    ["#kanban-manage", "section"],
    ["#kanban-bulk", "complete"],
    ["#journal-copy", "copy"],
    ["#journal-download", "export"],
    ["#notes-markdown", "export"],
    ["#cabinet-add-link", "link"],
    ["#cabinet-order-links", "list"],
  ];
  const decorate = () => {
    for (const [selector, key] of map) {
      for (const el of document.querySelectorAll(selector)) {
        if (el.querySelector(":scope > .web-icon")) continue;
        const label = document.createElement("span");
        label.className = "web-label";
        for (const node of [...el.childNodes]) if (node.nodeType === 3 && node.textContent.trim()) label.append(node);
        if (!label.textContent.trim()) continue;
        el.dataset.webIcon = key;
        if (!el.title) el.title = label.textContent.trim();
        el.prepend(label);
        el.insertAdjacentHTML(
          "afterbegin",
          `<svg class="web-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${d16[key]}</svg>`,
        );
      }
    }
    // 펼침 내용(선택지·해제 버튼)을 떠 있는 상자 하나로 묶음(구현 때 마크업에서 div.web-popover로)
    for (const details of document.querySelectorAll(".journal-tools .journal-tag-filter")) {
      if (details.querySelector(":scope > .web-popover")) continue;
      const panel = document.createElement("div");
      panel.className = "web-popover";
      for (const child of [...details.children]) if (child.tagName !== "SUMMARY") panel.append(child);
      details.append(panel);
    }
    // 시안: 칸반 필터는 접힌 채 시작(구현 때 open 속성 제거)
    const kanban = document.getElementById("kanban-filters");
    if (kanban && !kanban.dataset.mockClosed) {
      kanban.dataset.mockClosed = "1";
      kanban.removeAttribute("open");
    }
  };
  const start = () => {
    decorate();
    new MutationObserver(decorate).observe(document.body, { subtree: true, childList: true });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
