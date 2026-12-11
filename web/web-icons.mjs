// 웹 단추 아이콘 — 데스크탑 src/ui/common/icons.tsx(16px, currentColor, 선 1.5)의 웹 사본(D7과 같은 고정 사본 원칙).
// 데스크탑 아이콘을 바꿔도 웹은 그대로이며, 웹에 들일 때는 이 파일을 웹 작업으로 고친다.
// 데스크탑에 없는 별·도움말·휴가·태그·계정·설정·문서는 같은 선 굵기로 웹에서 그렸다. 마크업에 인라인 SVG로 넣는다(CSP img-src 'self').
export const WEB_ICONS = {
  close: '<path d="m4 4 8 8m0-8-8 8"/>',
  more: '<circle cx="3.5" cy="8" r="0.7"/><circle cx="8" cy="8" r="0.7"/><circle cx="12.5" cy="8" r="0.7"/>',
  up: '<path d="M8 12V4m-4 4 4-4 4 4"/>',
  down: '<path d="M8 4v8m-4-4 4 4 4-4"/>',
  logout: '<path d="M7 2H2v12h5m2-9 4 3-4 3m-3-3h7"/>',
  star: '<path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/>',
  summary: '<path d="M3 1.75h8l2 2V14H3Z"/><path d="M5.5 5h5M5.5 8h5M5.5 11h3"/>',
  note: '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M5 6h6M5 8.5h4"/>',
  week: '<rect x="1.75" y="2.75" width="12.5" height="11.5" rx="1.75"/><path d="M1.75 6.25h12.5M4.75 8.5v3.5M7 8.5v3.5M9.25 8.5v3.5M11.5 8.5v3.5"/>',
  day: '<rect x="2.75" y="2.75" width="10.5" height="11.5" rx="1.75"/><path d="M2.75 6.25h10.5M5.75 1.5v2.5M10.25 1.5v2.5M6 9.5h4"/>',
  help: '<circle cx="8" cy="8" r="6.25"/><path d="M6.2 6.2a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4M8 11.6v.1"/>',
  export: '<path d="M8 1.5v8M5 6.5l3 3 3-3M2 10v4h12v-4"/>',
  add: '<path d="M2.5 4h6.5M2.5 8h6.5M2.5 12h4M12 9v5M9.5 11.5h5"/>',
  tune: '<path d="M2 4h12M2 8h12M2 12h12M5 2v4M11 6v4M6 10v4"/>',
  leave:
    '<rect x="2.75" y="2.75" width="10.5" height="11.5" rx="1.75"/><path d="M2.75 6.25h10.5M5.75 1.5v2.5M10.25 1.5v2.5"/><circle cx="8" cy="10" r="1.6"/>',
  filter: '<path d="M2.5 3h11l-4.2 5v4.5l-2.6 1.2V8z"/>',
  tag: '<path d="M2 2.5h5.2l6.3 6.3-4.7 4.7-6.3-6.3z"/><circle cx="5.2" cy="5.7" r=".9"/>',
  section: '<path d="M2 2.5h3.5v11H2ZM7.25 2.5h3.5v6h-3.5ZM13.25 10v4.5M11 12.25h4.5"/>',
  complete: '<rect x="2" y="2" width="12" height="12" rx="2"/><path d="M4.5 8l2.5 2.5 4.5-5"/>',
  copy: '<path d="M4 10H2V2h8v2"/><rect x="6" y="6" width="8" height="8"/>',
  space: '<path d="M8 1.5l5.5 3v7L8 14.5l-5.5-3v-7zM2.5 4.5L8 8l5.5-3.5M8 8v6.5"/>',
  link: '<path d="m6.6 9.4 2.8-2.8m-2.6-.7 2.3-2.3a2.5 2.5 0 0 1 3.5 3.5l-2 2m-1.4 1-2.3 2.3a2.5 2.5 0 0 1-3.5-3.5l2-2"/>',
  plus: '<path d="M8 2.5v11m-5.5-5.5h11"/>',
  minus: '<path d="M3.5 8h9"/>',
  fit: '<path d="M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3"/>',
  actual:
    '<path d="M4 5.5l1.5-1v7M11 5.5l1.5-1v7"/><circle cx="8.5" cy="7" r=".35" fill="currentColor"/><circle cx="8.5" cy="10" r=".35" fill="currentColor"/>',
  check: '<path d="m3 8 3 3 7-7"/>',
  edit: '<path d="m2.5 10.5 8-8 3 3-8 8h-3zm5.5-5.5 3 3"/>',
  type: '<path d="m1.5 12 3.5-8 3.5 8M3 9h4m6-2a2 2 0 0 0-2 2v1a2 2 0 0 0 2 2h1V7z"/>',
  undo: '<path d="M5.5 3.5 2 7l3.5 3.5M2 7h8a3 3 0 0 1 0 6"/>',
  lock: '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 6 0v2m-3 3v1"/>',
  unlock: '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 5.8-1m-2.8 6v1"/>',
  trash: '<path d="M2.5 4.5h11m-7.5 0V2.5H10v2m-6 0 .7 9h6.6l.7-9M7 7v4m2-4v4"/>',
  table: '<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 7h12M2 10h12M8 3v10"/>',
  rule: '<path d="M2 8h12"/>',
  quote: '<path d="M6 4H2.5v4H6c0 2.5-1.3 3.5-2.8 4M13.5 4H10v4h3.5c0 2.5-1.3 3.5-2.8 4"/>',
  code: '<path d="m5 4-4 4 4 4m6-8 4 4-4 4M9.5 3l-3 10"/>',
  list: '<path d="M6 4h7M6 8h7M6 12h7M2.5 4H3M2.5 8H3M2.5 12H3"/>',
  folder:
    '<path d="M1.75 4.25a1 1 0 0 1 1-1h3l1.5 1.5h6a1 1 0 0 1 1 1v6.5a1 1 0 0 1-1 1H2.75a1 1 0 0 1-1-1z"/>',
  universe:
    '<circle cx="3.5" cy="4" r="1.5"/><circle cx="12.5" cy="4.5" r="1.5"/><circle cx="8" cy="12.5" r="1.5"/><path d="M5 4.2l6 .3M4.3 5.3l3 5.8M11.8 5.9 8.8 11"/>',
  order: '<path d="M5 13V3m-3 3 3-3 3 3m3-3v10m-3-3 3 3 3-3"/>',
  shield: '<path d="M8 1.5 14 4v3.5c0 3.1-1.5 5.3-6 7-4.5-1.7-6-3.9-6-7V4zM5.4 8l1.7 1.7 3.5-3.6"/>',
  move: '<path d="M8 1.75v12.5M1.75 8h12.5M6 3.75l2-2 2 2M6 12.25l2 2 2-2M3.75 6l-2 2 2 2M12.25 6l2 2-2 2"/>',
  back: '<path d="M10 3 5 8l5 5"/>',
  account: '<circle cx="8" cy="5.5" r="2.75"/><path d="M2.75 14c.6-2.9 2.7-4.5 5.25-4.5s4.65 1.6 5.25 4.5"/>',
  gear: '<circle cx="8" cy="8" r="2.25"/><path d="M8 1.75v1.75M8 12.5v1.75M1.75 8h1.75M12.5 8h1.75M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M3.6 12.4l1.2-1.2M11.2 4.8l1.2-1.2"/>',
  doc: '<path d="M3.5 1.75h6l3 3v9.5h-9Z"/><path d="M9.5 1.75v3h3M5.75 8h4.5M5.75 10.75h4.5"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3.5 3.5"/>',
  // WJB-26121101 R2: 데스크탑 IconTextBox·IconImage·IconExpand·IconRepeat·IconCamera·IconChevronDown 사본
  textbox: '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M5.5 5.5h5M8 5.5v5"/>',
  image:
    '<rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="5.75" cy="6.25" r="1"/><path d="M2.5 11.5l3.5-3.5 2.5 2.5 2-2 3 3"/>',
  expand: '<path d="M9.5 2.5h4v4M13.5 2.5L9 7M6.5 13.5h-4v-4M2.5 13.5L7 9"/>',
  repeat:
    '<path d="M12.5 6.5A4.75 4.75 0 0 0 3.6 5.2M3.5 9.5a4.75 4.75 0 0 0 8.9 1.3"/><path d="M3.25 2.75v2.75H6M12.75 13.25V10.5H10"/>',
  camera: '<path d="M2 5.25h2.5l1.2-2h4.6l1.2 2H14v7.5H2z"/><circle cx="8" cy="9" r="2.25"/>',
  chevron: '<path d="M4 6l4 4 4-4"/>',
  import: '<path d="M8 10.5v-9M5 7.5l3 3 3-3M2 10v4h12v-4"/>',
  rich: '<path d="M2.5 3.5h7M2.5 6.5h11M2.5 9.5h11M2.5 12.5h7"/>',
  calendar:
    '<rect x="2" y="2.75" width="12" height="11.5" rx="1.5"/><path d="M2 6h12M5.25 1.5v2.25M10.75 1.5v2.25M5 9h1M7.5 9h1M10 9h1M5 11.5h1M7.5 11.5h1"/>',
};

/** 이미 만든 단추를 아이콘 단추로: 이름은 화면 읽기·툴팁으로 남긴다(접근성 이름 그대로). */
export function iconize(node, key, label = node.textContent.trim()) {
  node.innerHTML = iconLabel(key, label);
  node.dataset.webIcon = key;
  node.title = label;
  node.classList.add("web-icon-tool");
  return node;
}

/** 단추 안쪽: 아이콘 + 이름(span.web-label). 좁은 화면에서 이름은 화면 읽기용으로 남는다. */
export function iconLabel(key, label) {
  return `${iconGlyph(key)}<span class="web-label">${label}</span>`;
}

export function iconGlyph(key) {
  return `<svg class="web-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${WEB_ICONS[key]}</svg>`;
}

/** 단추 속성: 아이콘 표식 + 툴팁 */
export function iconAttrs(key, label) {
  return `data-web-icon="${key}" title="${label}"`;
}
