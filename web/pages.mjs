import { iconAttrs, iconGlyph, iconLabel } from "./web-icons.mjs";

const teaser = "https://chs2147.github.io/work-journey-board/";

function serviceFooter() {
  return `<footer class="site-footer">
    <nav aria-label="서비스 정보">
      <a href="/help">웹 이용 가이드</a>
      <a href="/download">데스크톱 앱 다운로드</a>
      <a href="/terms">이용약관</a>
      <a href="/privacy">개인정보 처리방침</a>
    </nav>
    <div class="site-maker"><small>Powered by</small><a href="https://sanbonjini.vercel.app" aria-label="sanbonjini 브랜드 사이트">
      <img class="site-maker-light" src="/assets/sanbonjini-m1.svg" height="40" alt="sanbonjini">
      <img class="site-maker-dark" src="/assets/sanbonjini-m1-dark.svg" height="40" alt="sanbonjini">
    </a></div>
  </footer>`;
}

function renderLayout(
  title,
  content,
  {
    script = false,
    workspace = false,
    entry = false,
    openBeta = false,
    account = "",
    bodyClass = "",
    cabi = false,
  } = {},
) {
  // U4: 로그인 뒤 계정 화면(워크스페이스 목록·새 공간·계정 설정·웹 설정)은 앱 틀(머리줄 + 레일/하단 메뉴)로 감싼다.
  // 이용 가이드·약관·처리방침·로그인은 로그인하지 않아도 보므로 공개 틀을 쓴다.
  if (account) content = accountShell(account, content);
  return `<!doctype html>
<html lang="ko"${workspace || entry ? ' data-theme="signature"' : ""}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${title} · Work Journey Board</title>
  <link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
  ${workspace || entry ? '<script src="/assets/theme-early.js"></script>' : ""}
  <link rel="stylesheet" href="/assets/style.css">
  ${workspace || entry ? '<link rel="stylesheet" href="/assets/workspace-theme.css"><link rel="stylesheet" href="/assets/workspace-palette.css"><link rel="stylesheet" href="/assets/web-design.css"><link rel="stylesheet" href="/assets/workspace.css">' : ""}
  ${workspace ? '<link rel="stylesheet" href="/assets/workbench.css">' : ""}
  ${workspace && !cabi ? '<link rel="stylesheet" href="/assets/memo-document.css">' : ""}
  ${cabi ? '<link rel="stylesheet" href="/assets/cabi-document.css">' : ""}
  ${script ? '<script type="module" src="/assets/app.js"></script>' : ""}
  <script type="module" src="/assets/web-back.js"></script>
  ${workspace || entry ? '<script type="module" src="/assets/rail-width.js"></script>' : ""}
</head>
<body${entry || bodyClass ? ` class="${[entry ? "web-entry" : "", bodyClass].filter(Boolean).join(" ")}"` : ""}>
  ${
    workspace || account
      ? ""
      : `<header class="site-header">
    <a class="brand" href="/">
      <img src="/assets/icon.svg" alt="" width="32" height="32">
      <span class="brand-wordmark" role="img" aria-label="Work Journey Board"></span>
      <span class="channel">${openBeta ? "Open Beta" : "DEV"}</span>
    </a>
    <nav aria-label="안내">
      <a href="${teaser}">소개 사이트</a>
      <a href="/download">데스크톱 앱 다운로드</a>
    </nav>
  </header>`
  }
  ${content}
  ${workspace || account ? "" : serviceFooter()}
</body>
</html>`;
}

// [키, 주소, 아이콘, 이름, 레일에 보이는 짧은 이름(없으면 이름)]
// 뒤로가기: 모노그램 아이콘 버튼 하나로 통일(텍스트 없음, 이름은 화면 읽기·툴팁).
// web-back.js가 같은 사이트의 이전 화면이 있으면 그리로, 없으면 href(상위 화면)로 보낸다.
function backButton(href, attrs = "") {
  return `<a class="web-back" href="${href}" data-web-back aria-label="뒤로" title="뒤로"${attrs}>${iconGlyph("back")}</a>`;
}

function noteIcon(id, icon, label, attrs = "", className = "quiet") {
  return `<button type="button" id="cabi-note-${id}" class="${className} web-icon-button" aria-label="${label}" title="${label}" ${attrs}>${iconGlyph(icon)}</button>`;
}

// 기본 화면(하단 메뉴·레일 첫 묶음)이 아닌 화면의 상위 화면
const backTargets = {
  important: "week",
  insights: "week",
  summary: "week",
  notes: "week",
  export: "week",
  knowledge: "universe",
  search: "week",
  cabinet: "week",
  universe: "week",
};

// 로그인 화면(C안 모노그램 패턴, docs/mockups/web-ux-v1/login): 데스크탑 워크스페이스 아이콘을 옅게 깐 배경 + 큰 앱 아이콘·워드마크.
// 아이콘은 /assets/workspace-icons.svg(데스크탑 workspaceIcons 계승)의 기호를 쓴다.
const loginPatternIcons =
  "briefcase folder calendar clipboard memo pencil notebook books bulb chartUp chartBar pin paperclip laptop envelope package tag lock key wrench search alarm hourglass cardIndex scissors ruler".split(
    " ",
  );

function loginBackdrop() {
  const cells = Array.from(
    { length: 240 },
    (_, index) =>
      `<span><svg><use href="/assets/workspace-icons.svg#${loginPatternIcons[(index * 7) % loginPatternIcons.length]}"></use></svg></span>`,
  ).join("");
  return `<div class="login-pattern" aria-hidden="true">${cells}</div>
    <div class="login-brand"><span class="login-mark"><img src="/assets/icon.svg" alt="" width="52" height="52"></span><span class="brand-wordmark login-wordmark" role="img" aria-label="Work Journey Board"></span></div>`;
}

const accountViews = [
  ["spaces", "/spaces", "space", "워크스페이스 관리"],
  ["new", "/spaces/new", "add", "신규 워크스페이스"],
  ["account", "/settings/account", "account", "계정 설정", "계정"],
  ["web", "/settings/web", "gear", "웹 설정"],
  ["admin", "/settings/admin", "shield", "관리"],
];

function accountShell(current, content) {
  return `<div class="journal web-account-shell" data-view="account-${current}">
    <header class="journal-header">
      <a class="brand" href="/spaces" aria-label="Work Journey Board 워크스페이스">
        <img src="/assets/icon.svg" alt="" width="29" height="29">
        <span class="brand-wordmark journal-wordmark" aria-hidden="true"></span>
      </a>
    </header>
    <nav class="journal-nav" aria-label="계정 화면">${accountViews
      .map(
        ([key, href, icon, name, short = name]) =>
          `<a href="${href}" aria-label="${name}" title="${name}"${key === "admin" ? ` class="nav-admin" data-admin-link${current === "admin" ? "" : " hidden"}` : ""}${key === current ? ' aria-current="page"' : ""}>${iconGlyph(icon)}<span>${short}</span></a>`,
      )
      .join("")}</nav>
    <div class="journal-body web-account-body">
      ${content}
      ${serviceFooter()}
    </div>
  </div>`;
}

const trashIcon =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 10v7m4-7v7"/></svg>';

function deletePanel(account = false) {
  const heading = account ? "계정 삭제" : "워크스페이스 삭제";
  const action = account ? "계정 삭제" : "워크스페이스 삭제";
  const warning = account
    ? "계정의 모든 워크스페이스와 기록, 첨부 이미지, 로그인 정보가 삭제됩니다. 요청이 접수되면 모든 기기의 접근 권한이 회수됩니다."
    : "이 워크스페이스의 기록과 첨부 이미지가 삭제되며, 데스크탑의 워크스페이스 목록에서도 사라집니다.";
  const label = account ? "이메일 주소" : "워크스페이스 이름";
  return `<section class="delete-panel" aria-labelledby="delete-heading" hidden>
    <h2 id="delete-heading">${heading}</h2>
    <button class="delete-action" type="button" aria-controls="delete-form" aria-expanded="false">${trashIcon}${action}</button>
    <form id="delete-form" class="delete-form" hidden>
      <p>${warning} 삭제 후 복구할 수 없습니다.</p>
      <p>데스크탑에 내려받은 사본은 해당 기기에서 관리합니다.</p>
      <label for="delete-confirmation">${label}${account ? "를" : "을"} 입력해 주세요. <strong id="delete-target"></strong></label>
      <input id="delete-confirmation" type="text" ${account ? 'inputmode="email"' : ""} autocomplete="off" autocapitalize="off" spellcheck="false" required>
      <div class="actions">
        <button class="quiet" type="button" id="delete-cancel">취소</button>
        <button class="delete-action" type="submit" disabled>${trashIcon}${action}</button>
      </div>
      <p class="status" role="status"></p>
    </form>
  </section>`;
}

const views = {
  week: "업무 보드",
  kanban: "칸반",
  insights: "인사이트",
  universe: "Universe",
  important: "중요 업무",
  cabinet: "Cabi.NET",
};
const viewTitles = {
  insights: "인사이트",
  day: "데일리 보드",
  week: "주간 보드",
  kanban: "칸반 보드",
  important: "중요 업무",
  search: "통합 검색",
  summary: "주간 요약",
  notes: "주간 메모",
  knowledge: "지식 카드",
  universe: "Universe",
  cabinet: "Cabi.NET",
  export: "내보내기",
  settings: "워크스페이스 설정",
  more: "더 보기",
};
const viewIcons = {
  insights: '<path d="M3 3v17h18M6 15l5-6 4 3 6-8"/>',
  day: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v5m8-5v5m-8 8h8"/>',
  week: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11m6-11v11"/>',
  kanban:
    '<rect x="3" y="4" width="4" height="11"/><rect x="10" y="4" width="4" height="16"/><rect x="17" y="4" width="4" height="8"/>',
  important: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/>',
  summary: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8m-8 4h5"/>',
  cabinet:
    '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 10h18"/>',
  universe:
    '<circle cx="5" cy="6" r="2"/><circle cx="18" cy="7" r="2"/><circle cx="12" cy="18" r="2"/><path d="m7 6 9 1M6 8l5 8m6-7-4 7"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
};

function chipPicker(name, label, options, glyph = false) {
  return `<fieldset class="web-chip-picker">
    <legend>${label}</legend>
    <div class="web-chip-grid${glyph ? " web-glyph-grid" : ""}">
      ${options
        .map(
          ([key, label], index) => `<label class="web-chip" title="${label}">
        <input type="radio" name="${name}" value="${key}" aria-label="${label}" ${index === 0 ? "checked" : ""}>
        ${glyph ? `<svg class="web-glyph" viewBox="0 0 24 24" aria-hidden="true"><use href="/assets/workspace-icons.svg#${key}"/></svg>` : `<span class="web-swatch" data-work-color="${key}" aria-hidden="true"></span>`}
      </label>`,
        )
        .join("")}
    </div>
  </fieldset>`;
}

function closeButton(attributes) {
  return `<button type="button" class="quiet web-dialog-close" ${attributes} aria-label="닫기" title="닫기">${iconLabel("close", "닫기")}</button>`;
}

function preferenceCards(id, label, options) {
  return `<fieldset id="${id}" class="web-option-fieldset" disabled><legend>${label}</legend>
      <div class="web-option-grid">${options
        .map(
          ([key, label]) => `<label class="web-option-card">
        <input type="radio" name="${id}" value="${key}">
        <span class="web-option-preview" data-preview="${key}" aria-hidden="true"><i></i><b></b><span>${"<i></i>".repeat(6)}</span></span>
        <span>${label}</span>
      </label>`,
        )
        .join("")}</div></fieldset>`;
}

function appearanceFields(legend) {
  return `<fieldset class="workspace-appearance-fields">
    <legend class="visually-hidden">${legend}</legend>
    <label class="workspace-appearance-field">워크스페이스 이름<input name="name" type="text" required maxlength="${NAME_MAX}"></label>
    ${chipPicker("color", "색상", colorOptions)}
    ${chipPicker("icon", "아이콘", iconOptions, true)}
  </fieldset>`;
}

function cabiNoteDialog() {
  const tool = 'aria-expanded="false" aria-controls="cabi-note-choices"';
  return `<dialog id="cabi-note-editor" class="record-dialog cabi-note-dialog" aria-label="업무노트">
    <header class="record-panel-header">
      ${noteIcon("close", "back", "뒤로", "", "web-back")}
      <div class="actions">
        ${noteIcon("markdown", "export", "Markdown 내보내기", "hidden")}
        ${noteIcon("print", "doc", "인쇄 또는 PDF 저장", "hidden")}
        ${noteIcon("import", "folder", "Markdown 가져오기", "hidden")}
        <input id="cabi-note-file" type="file" accept=".md,.markdown,text/markdown" hidden>
        ${noteIcon("edit", "edit", "편집", "hidden")}
        ${noteIcon("cancel", "undo", "취소", "hidden")}
        ${noteIcon("save", "check", "저장", "hidden", "primary")}
      </div>
      <div id="cabi-note-tabs" class="cabi-note-tabs" role="group" aria-label="열린 업무노트" hidden></div>
      <select id="cabi-note-other" aria-label="다른 업무노트 열기" hidden></select>
      <label id="cabi-note-autosave-label" class="cabi-note-autosave" hidden><input id="cabi-note-autosave" type="checkbox"> 자동 저장</label>
    </header>
    <div id="cabi-note-tools" class="cabi-note-tools" role="group" aria-label="업무노트 편집 도구" hidden>
      ${noteIcon("add", "plus", "추가", tool)}
      ${noteIcon("format", "type", "서식", tool)}
      ${noteIcon("move", "order", "블록 작업", tool)}
      ${noteIcon("finish", "complete", "입력 완료")}
      <div class="cabi-note-choices" id="cabi-note-choices" role="group" aria-label="노트 편집 옵션" hidden></div>
    </div>
    <div class="cabi-note-scroll" id="cabi-note-scroll">
      <article id="cabi-note-page">
        <p class="status" id="cabi-note-status" role="status"></p>
        <div class="actions" id="cabi-note-conflict" hidden>
          <button type="button" class="quiet" id="cabi-note-copy">내 초안 복사</button>
          <button type="button" class="quiet" id="cabi-note-latest">최신본 열기</button>
        </div>
        <h1 id="cabi-note-print-title" hidden></h1>
        <input id="cabi-note-title" type="text" aria-label="노트 제목" readonly maxlength="200">
        <div id="cabi-note-body"></div>
      </article>
    </div>
  </dialog>`;
}

function addWorkDialog() {
  return `<dialog id="add-work" class="record-dialog" aria-labelledby="add-work-title">
    <header class="record-panel-header"><h2 id="add-work-title">업무 추가</h2>${closeButton('id="add-work-close"')}</header>
    <form class="record-editor">
      <p id="add-work-date" class="record-meta"></p>
      <label for="add-work-name">업무 이름</label>
      <input id="add-work-name" required maxlength="40" autocomplete="off">
      <fieldset id="add-work-tags"><legend>기존 태그</legend><div class="add-work-tag-list"></div></fieldset>
      <label for="add-work-new-tags">새 태그</label>
      <textarea id="add-work-new-tags" rows="2" placeholder="줄마다 태그 하나"></textarea>
      <p role="status" class="status"></p>
      <div class="actions"><button type="submit" value="again" class="quiet">추가하고 계속</button><button type="submit" class="primary">추가</button></div>
    </form>
  </dialog>`;
}

function quickEntryDialog() {
  return `<dialog id="quick-entry" class="record-dialog" aria-labelledby="quick-entry-title">
    <header class="record-panel-header"><h2 id="quick-entry-title">기록 추가</h2>${closeButton('id="quick-entry-cancel"')}</header>
    <form class="record-editor">
      <p id="quick-entry-date" class="record-meta"></p>
      <label for="quick-entry-work">업무</label>
      <select id="quick-entry-work" required></select>
      <div class="quick-entry-new-work" hidden>
        <label for="quick-entry-work-name">새 업무 이름</label>
        <input id="quick-entry-work-name" maxlength="40" autocomplete="off">
        ${chipPicker("quick-entry-color", "업무 색상", colorOptions)}
        <p id="quick-entry-tags" class="record-meta" hidden></p>
      </div>
      <div class="quick-entry-columns" aria-hidden="true"><span>본 항목</span><span>세부 항목</span></div>
      <div id="quick-entry-groups" class="quick-entry-groups"></div>
      <button type="button" class="quiet" id="quick-entry-add-parent">${iconLabel("add", "본 항목 추가")}</button>
      <template id="quick-entry-group-template">
        <fieldset class="quick-entry-group">
          <label><textarea aria-label="본 항목" data-entry-parent rows="2" required title="줄마다 본 항목 1개 · 한 번에 최대 20개"></textarea></label>
          <div class="quick-entry-children"></div>
          <button type="button" class="quiet" aria-label="세부 항목 추가" data-add-child>${iconLabel("add", "하위 행 추가")}</button>
          <button type="button" class="quiet" data-remove-parent hidden>본 항목 제거</button>
        </fieldset>
      </template>
      <p class="status" role="status"></p>
      <div class="actions">
        <button type="submit" class="primary">저장</button>
        <button type="button" class="quiet" id="quick-entry-refresh" hidden>업무 다시 불러오기</button>

      </div>
    </form>
  </dialog>`;
}

function entryTransferDialog() {
  return `<dialog id="entry-transfer" class="record-dialog" aria-labelledby="entry-transfer-title">
    <header class="record-panel-header"><h2 id="entry-transfer-title"></h2>${closeButton('id="entry-transfer-cancel"')}</header>
    <form class="record-editor">
      <p id="entry-transfer-source" class="record-meta"></p>
      <p id="entry-transfer-scope"></p>
      <label for="entry-transfer-date">대상 날짜</label>
      <input type="date" id="entry-transfer-date" min="0100-01-01" max="9999-12-31" required>
      <p class="status" role="status"></p>
      <div class="actions">
        <button type="submit" class="primary"></button>
        <button type="button" class="quiet" id="entry-transfer-refresh" hidden>최신 기록 불러오기</button>

      </div>
    </form>
  </dialog>`;
}

function entryStructureDialog() {
  return `<dialog id="entry-structure" class="record-dialog" aria-labelledby="entry-structure-title">
    <header class="record-panel-header">
      <h2 id="entry-structure-title" tabindex="-1">기록 정리</h2>
      ${closeButton('id="entry-structure-close"')}
    </header>
    <div class="record-editor">
      <p class="record-meta" id="entry-structure-cell"></p>
      <ol id="entry-structure-list" class="entry-structure-list" aria-label="현재 칸의 기록 순서"></ol>
      <div id="entry-structure-actions" class="actions" role="group" aria-label="선택한 기록의 조작">
        <button type="button" class="quiet" data-action="indent">들여쓰기</button>
        <button type="button" class="quiet" data-action="outdent">내어쓰기</button>
        <button type="button" class="quiet" data-action="up">위로</button>
        <button type="button" class="quiet" data-action="down">아래로</button>
        <button type="button" class="quiet" data-action="place">다른 칸으로 옮기기</button>
        <button type="button" class="delete-action" data-action="delete">${trashIcon}삭제</button>
      </div>
      <form id="entry-structure-confirm" hidden>
        <p id="entry-structure-scope"></p>
        <fieldset id="entry-structure-target" hidden>
          <legend class="visually-hidden">대상 칸</legend>
          <label for="entry-structure-date">대상 날짜</label><input id="entry-structure-date" type="date" min="0100-01-01" max="9999-12-31">
          <label for="entry-structure-category">대상 업무</label><select id="entry-structure-category"></select>
        </fieldset>
        <div class="actions">
          <button type="submit" class="primary"></button>
          <button type="button" class="quiet" id="entry-structure-cancel">취소</button>
        </div>
      </form>
      <p id="entry-structure-status" role="status" class="status"></p>
      <button type="button" class="quiet" id="entry-structure-refresh" hidden>최신 기록 불러오기</button>
      <button type="button" class="quiet" id="entry-structure-retry" hidden>같은 요청 다시 시도</button>
    </div>
  </dialog>`;
}

function entryBulkDialog(kanban = false) {
  return `<dialog id="entry-bulk" class="record-dialog" aria-labelledby="entry-bulk-title">
    <header class="record-panel-header">
      <h2 id="entry-bulk-title" tabindex="-1">일괄 상태 변경</h2>
      ${closeButton('id="entry-bulk-close"')}
    </header>
    <div class="record-editor">
      <p class="record-meta" id="entry-bulk-cell"></p>
      <label class="entry-bulk-all"><input type="checkbox" id="entry-bulk-select-all">${kanban ? "표시된 카드 전체 선택" : "이 칸 전체 선택"}</label>
      <fieldset id="entry-bulk-list" class="entry-bulk-list" aria-label="${kanban ? "표시된 카드와 세부 항목" : "이 칸의 기록"}"></fieldset>
      <div class="actions" role="group" aria-label="선택한 기록의 상태 변경">
        <button type="button" class="quiet" data-bulk-action="complete">선택 완료</button>
        <button type="button" class="quiet" data-bulk-action="reopen">선택 완료 취소</button>
      </div>
      <form id="entry-bulk-confirm" hidden>
        <p id="entry-bulk-scope"></p>
        <div class="actions">
          <button type="submit" class="primary">확인</button>
          <button type="button" class="quiet" id="entry-bulk-cancel">취소</button>
        </div>
      </form>
      <p id="entry-bulk-status" role="status" class="status"></p>
      <button type="button" class="quiet" id="entry-bulk-refresh" hidden>최신 기록 불러오기</button>
      <button type="button" class="quiet" id="entry-bulk-retry" hidden>같은 요청 다시 시도</button>
    </div>
  </dialog>`;
}

function dayMarkDialog() {
  return `<dialog id="day-mark-dialog" class="record-dialog" aria-labelledby="day-mark-title">
    <header class="record-panel-header">
      <h2 id="day-mark-title" tabindex="-1">휴가 설정</h2>
      ${closeButton('id="day-mark-close"')}
    </header>
    <form class="record-editor day-mark-editor">
      <p class="record-meta" id="day-mark-date"></p>
      <p class="record-meta" id="day-mark-current"></p>
      <label>날짜 표시<select id="day-mark-kind"></select></label>
      <label id="day-mark-reason-row" hidden>기타 휴가 사유<input id="day-mark-reason" autocomplete="off" placeholder="선택 입력"></label>
      <p class="record-meta" id="day-mark-holiday-note" hidden></p>
      <p class="status" role="status" id="day-mark-status"></p>
      <div class="actions">
        <button type="submit" class="primary">저장</button>
        <button type="button" class="quiet" id="day-mark-refresh" hidden>최신 표시 불러오기</button>
      </div>
    </form>
  </dialog>`;
}

function cabinetDialogs() {
  return `<dialog id="cabinet-note-manage" class="record-dialog" aria-labelledby="cabinet-note-manage-title">
    <header class="record-panel-header"><h2 id="cabinet-note-manage-title"></h2>${closeButton("data-close")}</header>
    <form class="record-editor">
      <div class="cabinet-link-fields" id="cabinet-note-create-fields">
        <label>연결할 업무<select name="category" required></select></label>
        <label>제목<input name="title" maxlength="200" placeholder="제목 없는 노트"></label>
      </div>
      <p id="cabinet-note-confirm-text" hidden></p>
      <p class="status" role="status"></p>
      <div class="actions">
        <button type="submit" class="primary"></button>
        <button type="button" class="quiet" data-retry hidden>다시 시도</button>
      </div>
    </form>
  </dialog>
  <dialog id="cabinet-link-dialog" class="record-dialog" aria-labelledby="cabinet-link-title">
    <header class="record-panel-header"><h2 id="cabinet-link-title">링크 등록</h2>${closeButton("data-close")}</header>
    <form class="record-editor">
      <div id="cabinet-link-fields" class="cabinet-link-fields">
        <label>링크 주소<input name="url" type="url" inputmode="url" autocomplete="url" placeholder="https://" maxlength="2048" required></label>
        <label>제목<input name="title" maxlength="200" title="비워 두면 사이트 이름"></label>
      </div>
      <fieldset class="cabinet-work">
        <legend>연결할 업무</legend><div id="cabinet-link-work"></div>
      </fieldset>
      <p class="status" role="status"></p>
      <div class="actions">
        <button type="submit" class="primary">저장</button>
        <button type="button" class="quiet" data-retry hidden>다시 시도</button>

      </div>
    </form>
  </dialog>
  <dialog id="cabinet-order-dialog" class="record-dialog" aria-labelledby="cabinet-order-title">
    <header class="record-panel-header"><h2 id="cabinet-order-title">링크 순서</h2>${closeButton("data-close")}</header>
    <div class="record-editor">
      <ol id="cabinet-order-list" title="손잡이를 끌거나 위·아래 단추로 순서 변경" class="workspace-settings-list category-order-list"></ol>
      <p class="status" role="status"></p>
      <div class="actions">
        <button type="button" class="quiet" data-retry hidden>다시 시도</button>

      </div>
    </div>
  </dialog>`;
}

function kanbanDialogs() {
  return `<dialog id="kanban-sections" class="record-dialog" aria-labelledby="kanban-sections-title">
    <header class="record-panel-header"><h2 id="kanban-sections-title" tabindex="-1">섹션 관리</h2>
      ${closeButton("data-close")}</header>
    <div class="record-editor">
      <ol id="kanban-section-list" class="entry-structure-list" aria-label="섹션 순서"></ol>
      <div id="kanban-section-actions" class="actions">
        <button type="button" class="quiet web-order-icon" data-section-action="up" aria-label="위로" title="위로">${iconLabel("up", "")}</button>
        <button type="button" class="quiet web-order-icon" data-section-action="down" aria-label="아래로" title="아래로">${iconLabel("down", "")}</button>
        <button type="button" class="quiet" data-section-action="edit">편집</button>
        <button type="button" class="delete-action" data-section-action="delete">${trashIcon}섹션 삭제</button>
        <button type="button" class="primary" data-section-action="create">섹션 추가</button>
      </div>
      <form id="kanban-section-form" class="kanban-editor" hidden>
        <p id="kanban-section-form-title" class="record-meta"></p>
        <label>섹션 이름<input name="name" maxlength="20" required></label>
        <label>색상<select name="color"></select></label>
        <label>아이콘<select name="icon"></select></label>
        <div id="kanban-icon-preview" class="kanban-section-label"></div>
        <div class="actions"><button type="submit" class="primary">저장</button>
          <button type="button" class="quiet" data-back>취소</button></div>
      </form>
      <form id="kanban-section-delete" class="kanban-editor" hidden>
        <p id="kanban-section-delete-note"></p>
        <div class="actions"><button type="submit" class="delete-action">${trashIcon}섹션 삭제 확인</button>
          <button type="button" class="quiet" data-back>취소</button></div>
      </form>
      <p class="status" role="status"></p>
      <button type="button" class="quiet" data-retry hidden>같은 요청 다시 시도</button>
    </div>
  </dialog>
  <dialog id="kanban-add-card" class="record-dialog" aria-labelledby="kanban-add-title">
    <header class="record-panel-header"><h2 id="kanban-add-title" tabindex="-1">카드 추가</h2>
      ${closeButton("data-close")}</header>
    <form class="record-editor kanban-editor">
      <p class="record-meta" id="kanban-add-section"></p>
      <label>날짜<input type="date" name="date" min="0100-01-01" max="9999-12-31" required></label>
      <label>업무<select name="category" required></select></label>
      <label>본문<input name="text" maxlength="2000" required></label>
      <p class="status" role="status"></p>
      <div class="actions"><button type="submit" class="primary">카드 저장</button>
        <button type="button" class="quiet" data-retry hidden>같은 요청 다시 시도</button></div>
    </form>
  </dialog>`;
}

function categoryDialog() {
  return `<dialog id="category-settings" class="record-dialog" aria-labelledby="category-settings-title">
    <header class="record-panel-header"><h2 id="category-settings-title">업무 설정</h2>${closeButton('id="category-cancel"')}</header>
    <form class="record-editor">
      <label for="category-choice">편집할 업무</label>
      <select id="category-choice" required></select>
      <fieldset hidden>
        <legend class="visually-hidden">이름과 색상</legend>
        <label for="category-name">업무 이름</label>
        <input id="category-name" maxlength="40" required>
        ${chipPicker("category-color", "업무 색상", colorOptions)}
        <fieldset class="category-tags">
          <legend>업무 태그</legend>
          <div class="tag-filter-options"></div>
          <p id="category-tags-empty" class="record-meta" hidden>이 워크스페이스에 등록된 태그가 없습니다.</p>
        </fieldset>
      </fieldset>
      <p class="status" role="status"></p>
      <div class="actions">
        <button type="submit" class="primary">저장</button>
        <button type="button" class="quiet" id="category-refresh" hidden>최신 업무 불러오기</button>

      </div>
    </form>
  </dialog>`;
}

function tagManagement() {
  return `<section id="tag-management" class="workspace-settings-section" aria-labelledby="tag-management-title" hidden>
    <template id="tag-trash-icon">${trashIcon}</template>
    <div class="workspace-settings-heading">
      <h2 id="tag-management-title">태그 관리</h2>
      <button type="button" class="quiet" id="tag-create">태그 추가</button>
    </div>
    <p class="status" id="tag-management-status" role="status"></p>
    <ul class="workspace-settings-list" id="tag-management-list"></ul>
    <button type="button" class="quiet" id="tag-retry" hidden>같은 요청 다시 시도</button>
    <dialog id="tag-management-dialog" class="record-dialog" aria-labelledby="tag-dialog-title">
      <header class="record-panel-header"><h2 id="tag-dialog-title"></h2>${closeButton('id="tag-cancel"')}</header>
      <form class="record-editor">
        <p id="tag-confirm-delete" hidden></p>
        <label for="tag-name">태그 이름</label>
        <input id="tag-name" type="text" maxlength="20" autocomplete="off">
        <p class="status" role="status"></p>
        <div class="actions">
          <button type="submit" class="primary">저장</button>
          <button type="button" class="quiet" id="tag-reload" hidden>최신 태그 불러오기</button>

        </div>
      </form>
    </dialog>
  </section>`;
}

function categoryLifecycle() {
  return `<section id="category-lifecycle" class="workspace-settings-section" aria-labelledby="category-lifecycle-title" hidden>
    <template>${trashIcon}</template>
    <div class="workspace-settings-heading"><h2 id="category-lifecycle-title" tabindex="-1">업무 관리</h2></div>
    <p class="status" role="status" id="category-lifecycle-status"></p>
    <ul class="workspace-settings-list category-order-list" id="category-lifecycle-list"></ul>
    <dialog class="record-dialog" aria-labelledby="category-lifecycle-confirm-title">
      <header class="record-panel-header"><h2 id="category-lifecycle-confirm-title"></h2>${closeButton('id="category-lifecycle-cancel"')}</header>
      <form class="record-editor">
        <p id="category-lifecycle-description"></p>
        <p class="status" role="status"></p>
        <div class="actions">
          <button type="submit" class="primary"></button>

        </div>
      </form>
    </dialog>
  </section>`;
}

export function pageFor(path, version, workspace, release) {
  const layout = (title, content, options) =>
    renderLayout(title, content, { ...options, openBeta: release.openBeta });
  if (path === "/download") {
    const releases = "https://github.com/chs2147/work-journey-board/releases";
    const desktop = release.desktopVersion;
    const files = desktop ? `${releases}/download/v${desktop}` : null;
    return layout(
      "데스크톱 앱 다운로드",
      `
      <main class="spaces card web-help">
        <section class="web-settings-section">
          <h1>데스크톱 앱 다운로드</h1>
          ${
            files
              ? `
            <p>데스크톱 v${desktop}</p>
            <div class="actions">
              <a class="journal-tool-link" href="${files}/WorkJourneyBoard_${desktop}_setup.exe">Windows 설치 파일 (.exe)</a>
              <a class="journal-tool-link" href="${files}/WorkJourneyBoard_${desktop}_mac.dmg">macOS 설치 파일 (.dmg)</a>
            </div>
            <p><a href="${files}/SHA256SUMS.txt">설치 파일 체크섬</a> · <a href="${releases}/tag/v${desktop}">릴리스 노트</a></p>
          `
              : `<p><a href="${releases}/latest">공식 Windows·macOS 설치 파일</a></p>`
          }
          <p><a href="${teaser}guide/#s01">설치 안내</a> · <a href="/login">웹 로그인</a></p>
        </section>
      </main>`,
      { entry: true },
    );
  }
  if (workspace) {
    const [, id, view] = workspace;
    return layout(
      viewTitles[view],
      `
      <main class="journal workbench" id="journal" data-id="${id}" data-view="${view}">
        <header class="journal-header">
          <a class="brand" href="/spaces" aria-label="Work Journey Board 워크스페이스">
            <img src="/assets/icon.svg" alt="" width="29" height="29">
            <span class="brand-wordmark journal-wordmark" aria-hidden="true"></span>
          </a>
          <a class="journal-space" id="journal-spaces" href="/spaces" aria-haspopup="dialog"><span id="journal-space-mark" hidden></span><span id="journal-name">워크스페이스</span><span aria-hidden="true">▾</span></a>
          <output class="journal-sync" id="journal-sync" aria-live="off">연결 중</output>
          ${view === "settings" ? "" : `<a class="journal-tool-link journal-settings-link" href="/app/${id}/settings" ${iconAttrs("gear", "워크스페이스 설정")}>${iconLabel("gear", "워크스페이스 설정")}</a>`}
          <button type="button" class="quiet journal-refresh" id="journal-refresh" aria-label="새로고침" title="새로고침">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5m5 0a8 8 0 1 0-1.6 5"/></svg>
          </button>
        </header>
        <nav class="journal-nav workspace-nav" aria-label="워크스페이스 화면">${Object.entries(views)
          .map(
            ([key, name]) =>
              `<a href="/app/${id}/${key}" data-view-link="${key}"${key === "cabinet" && view !== "cabinet" ? ' target="_blank" rel="noopener"' : ""} aria-label="${name}" title="${name}"${key === view || (key === "week" && ["day", "notes", "summary", "search", "export"].includes(view)) || (key === "universe" && view === "knowledge") ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${viewIcons[key]}</svg><span>${name}</span>${key === "important" && ["day", "week"].includes(view) ? '<small id="important-count" class="important-count" hidden></small>' : ""}</a>`,
          )
          .join("")}</nav>
        <section class="journal-body" aria-labelledby="journal-title">
        ${["important", "search", "summary", "export"].includes(view) ? '<aside id="board-context" aria-label="원본 보드"></aside>' : ""}
        <div class="workbench-surface">

        ${
          view === "summary"
            ? `<nav class="summary-tabs" aria-label="요약 종류">
          <a class="journal-tool-link" href="/app/${id}/summary" data-summary-tab="weekly" data-view-link="summary">주간 요약</a>
          <a class="journal-tool-link" href="/app/${id}/insights" data-summary-tab="progress" data-view-link="insights">업무별 진행경과</a>
        </nav>`
            : ""
        }
        <div class="journal-toolbar">
          ${
            ["day", "week"].includes(view)
              ? `<nav class="board-switch" aria-label="보드 보기"><span class="board-view-toggle">${[
                  ["day", "데일리", "데일리 보드 (보기 전환)"],
                  ["week", "주간", "주간 보드 (보기 전환)"],
                ]
                  .map(
                    ([key, label, tip]) =>
                      `<a data-view-link="${key}" data-web-icon="${key}" title="${tip}" href="/app/${id}/${key}"${view === key ? ' aria-current="page"' : ""}>${iconLabel(key, label)}</a>`,
                  )
                  .join(
                    "",
                  )}</span><a class="board-search" data-view-link="search" href="/app/${id}/search">${iconLabel("search", "검색")}</a><a class="board-more" data-view-link="more" href="/app/${id}/more">${iconLabel("list", "더 보기")}</a></nav>`
              : ""
          }
          <div class="journal-title">${view === "settings" ? backButton("/spaces") : backTargets[view] ? backButton(`/app/${id}/${backTargets[view]}`, ` data-view-link="${backTargets[view]}"`) : ""}<h1 id="journal-title" tabindex="-1">${viewTitles[view]}</h1> ${view === "cabinet" ? '<button type="button" id="cabinet-window-close" class="quiet" hidden>Cabi.NET 창 닫기</button>' : ""}
            ${!["day", "week", "more"].includes(view) ? `<a class="journal-tool-link" data-view-link="more" href="/app/${id}/more" ${iconAttrs("list", "더 보기")}>${iconLabel("list", "더 보기")}</a>` : ""}
            ${["day", "week", "notes"].includes(view) ? `<a class="journal-tool-link" href="/app/${id}/summary" data-view-link="summary" ${iconAttrs("summary", "주간 요약")}>${iconLabel("summary", "주간 요약")}</a>` : ""}
            ${["week", "summary", "cabinet"].includes(view) ? `<a class="journal-tool-link" href="/app/${id}/notes" data-view-link="notes" ${iconAttrs("note", "주간 메모")}>${iconLabel("note", "주간 메모")}</a>` : ""}
            ${["notes", "summary"].includes(view) ? `<a class="journal-tool-link" href="/app/${id}/week" data-view-link="week" ${iconAttrs("week", "주간 보드")}>${iconLabel("week", "주간 보드")}</a>` : ""}
            ${view === "notes" ? `<a class="journal-tool-link" href="/app/${id}/cabinet" data-view-link="cabinet" target="_blank" rel="noopener" ${iconAttrs("folder", "Cabi.NET")}>${iconLabel("folder", "Cabi.NET")}</a>` : ""}
            ${view === "knowledge" ? `<a class="journal-tool-link" href="/app/${id}/universe" data-view-link="universe" ${iconAttrs("universe", "Universe")}>${iconLabel("universe", "Universe")}</a><a class="journal-tool-link" href="/app/${id}/search" data-view-link="search" ${iconAttrs("search", "통합 검색")}>${iconLabel("search", "통합 검색")}</a>` : ""}
            ${["day", "week", "kanban"].includes(view) ? `<a class="journal-tool-link" href="/help#${view === "kanban" ? "kanban" : "records"}" ${iconAttrs("help", view === "kanban" ? "칸반 도움말" : "기록 도움말")}>${iconLabel("help", view === "kanban" ? "칸반 도움말" : "기록 도움말")}</a>` : ""}
            ${["day", "week", "summary"].includes(view) ? `<a class="journal-tool-link" href="/app/${id}/export" data-view-link="export" ${iconAttrs("export", "내보내기")}>${iconLabel("export", "내보내기")}</a>` : ""}
          </div>
          <div class="journal-tools" id="journal-tools" hidden>
          ${["day", "week"].includes(view) ? `<button type="button" class="quiet journal-tool-link" id="journal-planning" ${iconAttrs("repeat", "반복·가져오기")} hidden>${iconLabel("repeat", "반복·가져오기")}</button>` : ""}
          ${["universe", "knowledge"].includes(view) ? '<button type="button" class="quiet journal-tool-link" id="knowledge-create" hidden>지식 카드 만들기</button>' : ""}
          ${view === "universe" ? '<button type="button" class="quiet journal-tool-link" id="universe-spaces">여러 공간 지도</button>' : ""}
          ${
            ["more", "export", "settings", "knowledge", "insights"].includes(view)
              ? ""
              : view === "search"
                ? `<div class="secondary-filters unified-search-filters">
                <label class="visually-hidden" for="journal-search">통합 검색</label><input type="search" id="journal-search" maxlength="100" autocomplete="off" placeholder="기록, 메모, 업무노트, 지식 카드">
                <select id="search-type" aria-label="결과 유형"><option value="">전체 유형</option><option value="record">업무 기록</option><option value="memo">메모</option><option value="note">업무노트</option><option value="knowledge">지식 카드</option></select>
                <select id="secondary-work" aria-label="업무"><option value="">전체 업무</option></select>
                <select id="search-period" aria-label="검색 기간"><option value="all">전체 기간</option><option value="week">선택한 주</option></select>
                <button id="search-reset" type="button" class="quiet">검색 초기화</button></div>`
                : view === "universe"
                  ? `<button id="universe-filter-dock-toggle" type="button" class="quiet" aria-controls="universe-filters" hidden>기간·검색 필터</button><details id="universe-filters" class="journal-tag-filter universe-filters" open>
                    <summary class="journal-tool-link">기간·검색 필터</summary>
                    <div class="universe-filter-fields">
                      <label>표시 기간<select id="universe-period" aria-label="표시 기간"><option value="all">전체 기간</option><option value="year">년</option><option value="month">월</option><option value="week" selected>주</option><option value="day">일</option></select></label>
                      <div id="universe-calendar" class="journal-period">
                        <button type="button" class="quiet period-step" id="period-prev" aria-label="이전 기간">‹</button>
                        <label class="period-picker"><span id="period-range" aria-hidden="true"></span><input type="date" id="journal-date" aria-label="기준일" min="0100-01-01" max="9999-12-31"></label>
                        <button type="button" class="quiet period-step" id="period-next" aria-label="다음 기간">›</button>
                        <button type="button" class="quiet" id="journal-today">오늘</button>
                      </div>
                      <label>자료 유형<select id="universe-kind" aria-label="자료 유형"><option value="">전체 유형</option></select></label>
                      <label>업무<select id="secondary-work" aria-label="업무"><option value="">전체 업무</option></select></label>
                      <label>태그<select id="universe-tag" aria-label="태그"><option value="">전체 태그</option></select></label>
                      <label>연결 검색<input type="search" id="universe-query" maxlength="100" autocomplete="off"></label>
                      <button type="button" class="quiet" id="universe-reset">필터 초기화</button>
                    </div>
                  </details><p id="universe-range-status" class="record-meta universe-range-status" aria-live="polite"></p>
                  <div id="universe-map-tools" class="universe-map-tools">
                    <div class="universe-segment" role="group" aria-label="탐색 모드"><button type="button" data-universe-mode="galaxy" aria-pressed="true">은하</button><button type="button" data-universe-mode="focus" aria-pressed="false">포커스</button></div>
                    <div class="universe-segment" role="group" aria-label="지도 표현"><button type="button" data-universe-dimension="2d" aria-pressed="true">2D</button><button type="button" data-universe-dimension="3d" aria-pressed="false">3D</button></div>
                    <label class="visually-hidden" for="universe-motion">자동 회전 스타일</label>
                    <select id="universe-motion" disabled><option value="drift">미세 궤도</option><option value="orbit">느린 순환</option></select>
                    <button class="quiet" type="button" id="universe-rotate" aria-pressed="false" disabled>자동 회전</button>
                    <button class="quiet" type="button" id="universe-list-toggle" aria-pressed="false">목록</button>
                    <button class="quiet" type="button" id="universe-evidence">근거 묶음</button>
                    <button class="quiet" type="button" id="universe-restore-relation" hidden>연결 삭제 취소</button>
                    <span id="universe-relation-history" class="actions" hidden><button class="quiet" type="button" id="universe-relation-undo">연결 변경 실행 취소</button><button class="quiet" type="button" id="universe-relation-redo" hidden>연결 변경 다시 실행</button></span>
                  </div><p id="universe-map-status" class="record-meta" role="status" hidden></p>`
                  : view === "cabinet"
                    ? '<div class="secondary-filters"><label class="visually-hidden" for="cabinet-search">자료 검색</label><input type="search" id="cabinet-search" maxlength="100" autocomplete="off" placeholder="자료 제목 또는 본문"><select id="secondary-work" aria-label="업무"><option value="">전체 업무</option></select><select id="cabinet-kind" aria-label="자료 유형"><option value="">전체 유형</option><option value="note">업무노트</option><option value="board">업무 메모보드</option><option value="folder">폴더</option><option value="link">링크</option></select></div>'
                    : '<div class="journal-period"><button type="button" class="quiet period-step" id="period-prev" aria-label="이전 기간">‹</button><div class="period-picker"><span id="period-range" aria-hidden="true"></span><input type="date" id="journal-date" aria-label="기준일"></div><button type="button" class="quiet period-step" id="period-next" aria-label="다음 기간">›</button><button type="button" class="quiet" id="journal-today">오늘</button></div>'
          }
          ${
            view === "kanban"
              ? `<details class="journal-tag-filter" id="kanban-filters">
            <summary class="journal-tool-link" ${iconAttrs("filter", "필터·정렬")}>${iconLabel("filter", "필터·정렬")}</summary>
            <div class="web-popover"><div class="kanban-filters">
              <label>표시 기간<select id="board-period"><option value="week">선택한 주</option><option value="all">전체 기간</option></select></label>
              <label>업무<select id="secondary-work"><option value="">전체 업무</option></select></label>
              <label>정렬<select id="kanban-sort"><option value="">기존 순서</option><option value="new">최신 기록</option><option value="old">오래된 기록</option><option value="due">마감 임박</option></select></label>
            </div></div></details>
            <button type="button" class="quiet" id="kanban-manage" ${iconAttrs("section", "섹션 관리")} hidden>${iconLabel("section", "섹션 관리")}</button>
            <button type="button" class="quiet" id="kanban-bulk" ${iconAttrs("complete", "일괄 상태 변경")} hidden>${iconLabel("complete", "일괄 상태 변경")}</button>`
              : ""
          }
          ${["day", "week"].includes(view) ? `<button type="button" id="year-map-open" class="quiet" aria-haspopup="dialog" ${iconAttrs("calendar", "연간 기록")}>${iconLabel("calendar", "연간 기록")}</button>` : ""}
          ${view === "important" ? '<div class="important-views" role="group" aria-label="표시 항목"><button type="button" class="quiet" id="important-pending" aria-pressed="true">진행 중</button><button type="button" class="quiet" id="important-done" aria-pressed="false">이 주 완료</button></div>' : ""}
          ${view === "notes" ? `<button type="button" class="quiet" id="notes-markdown" ${iconAttrs("export", "Markdown 다운로드")} disabled>${iconLabel("export", "Markdown 다운로드")}</button>` : ""}
          ${view === "cabinet" ? `<div class="cabinet-primary-actions"><select id="cabinet-scope" aria-label="업무 상태"><option value="all">모든 업무 자료</option><option value="ongoing">진행 중 업무 자료</option></select><select id="cabinet-layout" aria-label="자료 보기 방식"><option value="list">목록 보기</option><option value="cards">카드 보기</option></select><button type="button" class="primary" id="cabinet-add-note" hidden>${iconLabel("plus", "신규 업무노트")}</button><button type="button" class="quiet" id="cabinet-add-link" hidden>${iconLabel("link", "링크 등록")}</button><button type="button" class="quiet" id="cabinet-note-order" aria-pressed="false" hidden>업무노트 순서</button><button type="button" class="quiet" id="cabinet-order-links" ${iconAttrs("list", "링크 순서")} hidden>${iconLabel("list", "링크 순서")}</button></div>` : ""}
          ${view === "summary" ? `<div class="actions summary-actions"><button type="button" class="quiet" id="journal-copy" ${iconAttrs("copy", "요약 복사")}>${iconLabel("copy", "요약 복사")}</button><button type="button" class="quiet" id="journal-download" ${iconAttrs("export", "Markdown 다운로드")}>${iconLabel("export", "Markdown 다운로드")}</button></div>` : ""}
          ${
            ["day", "week"].includes(view)
              ? `<button type="button" class="quiet" id="journal-add-work" ${iconAttrs("add", "업무 추가")} hidden>${iconLabel("add", "업무 추가")}</button>
          <button type="button" class="primary" id="journal-add-entry" ${iconAttrs("add", "기록 추가")} hidden>${iconLabel("add", "기록 추가")}</button>
          <button type="button" class="quiet" id="journal-category-settings" ${iconAttrs("tune", "업무 설정")} hidden>${iconLabel("tune", "업무 설정")}</button>
          <div class="day-mark-tools" id="journal-day-mark-tools" hidden>
            <span id="journal-day-mark" class="day-mark-label" hidden></span>
            <button type="button" class="quiet" id="journal-edit-day-mark" ${iconAttrs("leave", "휴가 설정")} hidden>${iconLabel("leave", "휴가 설정")}</button>
          </div>
          <button type="button" class="quiet" id="journal-move-mode" aria-pressed="false" ${iconAttrs("move", "기록 옮기기")} hidden>${iconLabel("move", "기록 옮기기")}</button>
          ${view === "day" ? `<button type="button" class="quiet" id="journal-recorded-only" aria-pressed="false" ${iconAttrs("filter", "기록 있는 업무만")} hidden>${iconLabel("filter", "기록 있는 업무만")}</button>` : ""}
          <details id="journal-tag-filter" class="journal-tag-filter">
            <summary class="journal-tool-link" ${iconAttrs("tag", "태그 필터")}>${iconLabel("tag", "태그 필터")}</summary>
            <div class="web-popover">
              <div class="tag-filter-options" role="group" aria-label="태그 필터"></div>
              <button type="button" class="quiet tag-filter-clear" hidden>태그 필터 해제</button>
            </div>
          </details>`
              : ""
          }
          </div>
        </div>
        <p class="status" id="journal-status" role="status">불러오는 중…</p>
        ${["day", "week", "kanban", "important", "search"].includes(view) ? '<div class="actions entry-history-actions" id="entry-history" role="group" aria-label="기록 변경 이력" hidden><button type="button" class="quiet" data-undo aria-keyshortcuts="Control+Z Meta+Z">실행 취소</button><button type="button" class="quiet" data-redo aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z">다시 실행</button></div>' : ""}
        ${["day", "week", "notes", "cabinet", "knowledge"].includes(view) ? '<nav id="search-trail" class="search-trail" aria-label="검색 결과 이동" hidden></nav>' : ""}
        ${view === "kanban" ? '<button type="button" class="quiet" id="kanban-move-retry" hidden>같은 이동 다시 시도</button>' : ""}
        ${view === "kanban" ? '<button type="button" class="quiet" id="kanban-section-order-retry" hidden>섹션 순서 저장 재시도</button>' : ""}
        ${["day", "week"].includes(view) ? '<button type="button" class="quiet" id="journal-board-retry" hidden>같은 이동 다시 시도</button>' : ""}
        ${["day", "week"].includes(view) ? '<button type="button" class="quiet" id="journal-category-order-retry" hidden>업무 순서 저장 재시도</button>' : ""}
        ${view === "cabinet" ? '<button type="button" class="quiet" id="cabinet-note-order-retry" hidden>업무노트 순서 저장 재시도</button>' : ""}
        <div class="journal-columns">
        <div id="journal-content" aria-busy="true"></div>
        ${
          view === "settings"
            ? `<template id="workspace-settings-template">
          <form class="workspace-appearance">
            <div class="workspace-appearance-heading">
              <span id="appearance-mark"></span>
              <div><h2>워크스페이스 외형</h2><p id="appearance-preview"></p></div>
            </div>
            ${appearanceFields("워크스페이스 외형 설정")}
            <div class="actions">
              <button type="submit" class="primary">저장</button>
            </div>
            <p id="appearance-status" class="status" role="status"></p>
          </form>
          <form id="calendar-settings" class="workspace-settings-section" aria-labelledby="calendar-settings-title">
            <div class="workspace-settings-heading"><h2 id="calendar-settings-title">달력과 공휴일</h2></div>
            <label><input name="krEnabled" type="checkbox"> 대한민국 공휴일 표시</label>
            <div class="calendar-setting-lists">
              <fieldset><legend>회사 휴일</legend><ul id="company-holidays" class="calendar-settings-list"></ul><button type="button" class="quiet" data-add="company">회사 휴일 추가</button></fieldset>
              <fieldset><legend>공휴일 표시 제외</legend><ul id="excluded-holidays" class="calendar-settings-list"></ul><button type="button" class="quiet" data-add="off">제외 날짜 추가</button></fieldset>
            </div>
            <div class="actions"><button type="submit" class="primary" disabled>달력 설정 저장</button><button type="button" class="quiet" data-reset hidden>최신 설정 열기</button></div>
            <p class="status" role="status"></p>
          </form>
          <section id="category-order" class="workspace-settings-section" aria-labelledby="category-order-title" hidden>
            <div class="workspace-settings-heading"><h2 id="category-order-title" tabindex="-1">업무 순서</h2></div>
            <p class="status" role="status" id="category-order-status"></p>
            <ol class="workspace-settings-list category-order-list" id="category-order-list"></ol>
            <button type="button" class="quiet" id="category-order-retry" hidden>같은 요청 다시 시도</button>
          </section>
          ${categoryLifecycle()}
          ${tagManagement()}
          ${deletePanel()}
        </template>`
            : ""
        }
        <dialog id="record-dialog" class="record-dialog" aria-labelledby="record-heading">
        <div class="record-panel">
        <header class="record-panel-header"><h2 id="record-heading" tabindex="-1">기록 상세</h2>${closeButton('id="record-close"')}</header>
        <div id="record-preview" class="record-preview" hidden></div>
        <form id="record-editor" class="record-editor" hidden>
          <label for="record-text">본문</label>
          <p id="record-context" class="record-context" hidden></p>
          <textarea id="record-text" rows="5" required></textarea>
          <div class="record-timing">
            <div>
              <label for="record-start-time">시작 시각</label>
              <div class="record-timing-input"><input id="record-start-time" type="time" step="900"><button type="button" class="quiet" data-clear-field="record-start-time" aria-label="시작 시각 지우기">지우기</button></div>
            </div>
            <div>
              <label for="record-due-date">마감일</label>
              <div class="record-timing-input"><input id="record-due-date" type="date" min="0100-01-01" max="9999-12-31"><button type="button" class="quiet" data-clear-field="record-due-date" aria-label="마감일 지우기">지우기</button></div>
            </div>
          </div>
          <p id="record-status" role="status"></p>
          <div class="actions">
            <button class="primary" type="submit">저장</button>
            <button class="quiet" type="button" id="record-cancel">편집 취소</button>
          </div>
        </form>
        </div>
        </dialog>
        </div>
        ${view === "universe" ? '<section id="universe-timebar" class="universe-timebar" aria-label="Universe 시간 막대" hidden></section>' : ""}
        <noscript>기록을 보려면 자바스크립트를 켜 주세요.</noscript>
        </div>
        ${serviceFooter()}
        </section>
        ${
          ["day", "week"].includes(view)
            ? `<dialog id="year-map" class="record-dialog" aria-labelledby="year-map-title">
          <header class="record-panel-header"><h2 id="year-map-title">연간 기록</h2>${closeButton('id="year-map-close"')}</header>
          <div id="year-map-body"></div>
        </dialog>`
            : ""
        }
        ${["day", "week"].includes(view) ? quickEntryDialog() + addWorkDialog() + categoryDialog() + entryStructureDialog() + entryBulkDialog() + dayMarkDialog() : ""}
        ${view === "cabinet" ? cabinetDialogs() + cabiNoteDialog() : ""}
        ${
          view === "universe"
            ? `<dialog id="evidence-dialog" class="record-dialog evidence-dialog" aria-labelledby="evidence-title">
          <header class="record-panel-header"><h2 id="evidence-title">근거 묶음</h2>${closeButton('id="evidence-close"')}</header>
          <div class="record-editor">
            <label>질문<input id="evidence-question" maxlength="1000"></label>
            <label>목적<input id="evidence-purpose" maxlength="1000"></label>
            <ol id="evidence-items"></ol><p id="evidence-count" class="record-meta"></p>
            <label>미리보기<textarea id="evidence-preview" rows="8" readonly></textarea></label>
            <div class="actions"><button id="evidence-copy" type="button" class="quiet">복사</button><button id="evidence-save" type="button" class="primary">Markdown 다운로드</button></div>
            <p id="evidence-status" class="status" role="status"></p>
          </div></dialog>`
            : ""
        }
        ${["day", "week", "kanban", "important", "search"].includes(view) ? entryTransferDialog() : ""}
        <dialog id="space-picker" class="record-dialog space-picker" aria-labelledby="space-picker-title">
          <header class="record-panel-header"><h2 id="space-picker-title">워크스페이스</h2>${closeButton('id="space-picker-close"')}</header>
          <div class="space-picker-body">
            <p id="space-picker-status" role="status" class="status"></p>
            <ul id="space-picker-list" class="space-list"></ul>
            <a class="journal-tool-link primary new-workspace-action" href="/spaces/new">신규 워크스페이스</a>
            <a class="journal-tool-link" href="/spaces">워크스페이스 관리</a>
          </div>
        </dialog>
        ${
          view === "kanban"
            ? kanbanDialogs() +
              entryBulkDialog(true) +
              `<dialog id="section-period-dialog" class="record-dialog section-period-dialog" aria-labelledby="section-period-title">
          <header class="record-panel-header"><h2 id="section-period-title">섹션 기간</h2>${closeButton('id="section-period-cancel"')}</header>
          <form id="section-period-form">
            <label for="section-period-choice">표시 기간</label><select id="section-period-choice"></select>
            <div id="section-period-dates" class="record-timing" hidden>
              <label>시작일<input type="date" id="section-period-from"></label>
              <label>종료일<input type="date" id="section-period-to"></label>
            </div>
            <div class="actions"><button type="submit" class="primary">적용</button></div>
          </form>
        </dialog>`
            : ""
        }
      </main><script src="/assets/workspace.js" type="module"></script>`,
      { workspace: true, cabi: view === "cabinet" },
    );
  }
  if (path === "/login")
    return layout(
      "웹 로그인",
      `
    ${loginBackdrop()}
    <main class="auth card">
      <h1 id="login-title" tabindex="-1">웹 로그인</h1>
      <p id="login-description">등록된 이메일로 워크스페이스에 로그인하세요.</p>
      <form id="email-form" data-version="${version}">
        <label for="email">이메일</label>
        <input id="email" name="email" type="email" autocomplete="email" maxlength="254" required>
        <div class="consent">
          <input id="agree" name="agree" type="checkbox" required>
          <div>
            <label for="agree">이용약관 및 개인정보 처리방침에 동의합니다.</label>
            <div class="policy-links">
              <a href="/terms" target="_blank" rel="noopener">이용약관</a>
              <a href="/privacy" target="_blank" rel="noopener">개인정보 처리방침</a>
            </div>
          </div>
        </div>
        <button class="primary" type="submit">인증번호 받기</button>
      </form>
      <form id="code-form" hidden>
        <fieldset class="otp" aria-describedby="login-description">
          <legend>인증번호</legend>
          <div class="otp-boxes"><div class="otp-group">
            <input class="otp-digit" type="text" inputmode="numeric" pattern="[0-9]*" aria-label="인증번호 1번째 자리" autocomplete="one-time-code">
            <input class="otp-digit" type="text" inputmode="numeric" pattern="[0-9]*" aria-label="인증번호 2번째 자리" autocomplete="off">
            <input class="otp-digit" type="text" inputmode="numeric" pattern="[0-9]*" aria-label="인증번호 3번째 자리" autocomplete="off">
            <input class="otp-digit" type="text" inputmode="numeric" pattern="[0-9]*" aria-label="인증번호 4번째 자리" autocomplete="off">
            </div><div class="otp-group"><input class="otp-digit" type="text" inputmode="numeric" pattern="[0-9]*" aria-label="인증번호 5번째 자리" autocomplete="off">
            <input class="otp-digit" type="text" inputmode="numeric" pattern="[0-9]*" aria-label="인증번호 6번째 자리" autocomplete="off">
            <input class="otp-digit" type="text" inputmode="numeric" pattern="[0-9]*" aria-label="인증번호 7번째 자리" autocomplete="off">
            <input class="otp-digit" type="text" inputmode="numeric" pattern="[0-9]*" aria-label="인증번호 8번째 자리" autocomplete="off">
          </div></div>
        </fieldset>
        <input id="code" name="code" type="hidden">
        <button class="primary" type="submit">로그인</button>
        <div class="actions">
          <button class="quiet" type="button" id="change-email">이메일 수정</button>
          <button class="quiet" type="button" id="resend-code">다시 보내기</button>
        </div>
      </form>
      <p id="login-status" class="status" role="status"></p>
      <noscript>로그인하려면 자바스크립트를 켜 주세요.</noscript>
    </main>`,
      { script: true, entry: true, bodyClass: "web-login" },
    );

  if (path === "/spaces")
    return layout(
      "워크스페이스 관리",
      `
    <main class="spaces card">
      <div class="space-heading">
        <div>
          <h1>워크스페이스 관리</h1>
          <p id="account-email"></p>
        </div>
        <div class="actions">
          <a href="/spaces/new" class="journal-tool-link primary new-workspace-action">${iconLabel("add", "신규 워크스페이스")}</a>
          <button id="logout" class="quiet" type="button">${iconLabel("logout", "로그아웃")}</button>
        </div>
      </div>
      <p id="space-status" class="status" role="status">워크스페이스를 불러오는 중입니다.</p>
      <div id="space-welcome" class="web-welcome" hidden>
        <p>워크스페이스 선택부터 첫 기록과 칸반 이동까지 둘러볼 수 있습니다.</p>
        <div class="actions">
          <a class="journal-tool-link" href="/help#spaces">웹 둘러보기</a>
          <button id="close-space-welcome" class="quiet" type="button">안내 닫기</button>
        </div>
      </div>
      <a id="recent-space" class="journal-tool-link" hidden href="/spaces"></a>
      <div class="space-list-heading"><h2>워크스페이스 목록</h2><button id="edit-space-order" class="quiet" type="button" aria-pressed="false" hidden>${iconLabel("order", "목록 순서")}</button></div>
      <ul id="space-list" class="space-list"></ul>
      <details id="hidden-spaces" hidden><summary>숨긴 워크스페이스</summary><ul class="space-list"></ul></details>
      <details id="archived-spaces" hidden><summary>보관한 워크스페이스</summary><ul class="space-list"></ul></details>
      <template id="space-order-up">${iconLabel("up", "")}</template>
      <template id="space-order-down">${iconLabel("down", "")}</template>
      <div id="empty-spaces" hidden>
        <h2>워크스페이스가 없습니다</h2>
        <p>신규 워크스페이스를 만들거나 데스크탑에서 만든 워크스페이스를 열 수 있습니다.</p>
      </div>
      <button id="reload-spaces" class="quiet" type="button" hidden>다시 불러오기</button>
      <noscript>워크스페이스를 확인하려면 자바스크립트를 켜 주세요.</noscript>
    </main>`,
      { script: true, entry: true, account: "spaces" },
    );

  if (path === "/spaces/new")
    return layout(
      "신규 워크스페이스",
      `
    <main class="spaces card new-space" id="new-space">
      <div class="space-heading">
        <div class="web-title-row">${backButton("/spaces")}<h1>신규 워크스페이스</h1></div>
      </div>
      <form class="workspace-appearance">
        <div class="workspace-appearance-heading">
          <span id="creation-mark"></span>
          <div><h2>워크스페이스 미리 보기</h2><p id="creation-preview">워크스페이스</p></div>
        </div>
        ${appearanceFields("새 워크스페이스 기본 설정")}
        <div class="actions">
          <button type="submit" class="primary" disabled>워크스페이스 만들기</button>
          <a class="journal-tool-link" href="/settings/account">계정 사용량</a>
        </div>
        <progress id="creation-progress" aria-label="워크스페이스 생성 진행 중" hidden></progress>
        <p id="creation-status" class="status" role="status"></p>
      </form>
      <script type="module" src="/assets/new-space.js"></script>
    </main>`,
      { entry: true, account: "new" },
    );

  if (path === "/settings/account")
    return layout(
      "계정 설정",
      `
    <main class="spaces card account-settings">
      <div class="space-heading">
        <div><div class="web-title-row">${backButton("/spaces")}<h1>계정 설정</h1></div><p id="account-email"></p></div>
        <div class="actions">
          <button id="logout" class="quiet" type="button">로그아웃</button>
        </div>
      </div>
      <section aria-labelledby="usage-title">
        <h2 id="usage-title">사용량</h2>
        <p id="space-status" class="status" role="status">사용량을 불러오는 중입니다.</p>
        <p id="account-suspended" class="account-suspended" hidden>현재 이 계정의 저장이 중지되었습니다.</p>
        <ul id="account-usage" class="account-usage"></ul>
        <button id="reload-spaces" class="quiet" type="button" hidden>다시 불러오기</button>
      </section>
      ${deletePanel(true)}
      <noscript>사용량을 확인하려면 자바스크립트를 켜 주세요.</noscript>
    </main>`,
      { script: true, entry: true, account: "account" },
    );

  if (path === "/settings/admin")
    return layout(
      "관리",
      `
    <main class="spaces card account-settings admin-settings" id="admin-settings">
      <div class="space-heading">
        <div class="web-title-row">${backButton("/settings/account")}<h1>관리</h1></div>
      </div>
      <p id="admin-status" class="status" role="status"></p>
      <section class="web-settings-section">
        <h2>프로젝트 사용량</h2>
        <ul id="admin-project" class="account-usage"></ul>
      </section>
      <section class="web-settings-section">
        <h2>사용자 등록</h2>
        <form id="admin-register">
          <label for="admin-email">등록할 이메일</label>
          <div class="admin-input"><input id="admin-email" type="email" maxlength="254" required autocomplete="off">
          <button type="submit" class="primary">사용자 등록</button></div>
          <p class="record-meta">등록한 주소로 로그인할 수 있습니다. 등록 시 이메일은 발송되지 않습니다.</p>
        </form>
      </section>
      <section class="web-settings-section">
        <h2>등록된 사용자</h2>
        <ul id="admin-accounts" class="admin-accounts"></ul>
      </section>
      <dialog class="record-dialog" id="admin-dialog" aria-labelledby="admin-title">
        <header class="record-panel-header"><h2 id="admin-title"></h2>${closeButton('id="admin-close"')}</header>
        <form class="record-editor"><div id="admin-fields"></div><p id="admin-warning" class="status" role="status"></p>
          <div class="actions"><button type="submit" id="admin-save" class="primary">저장</button></div>
        </form>
      </dialog>
      <script type="module" src="/assets/admin-settings.js"></script>
    </main>`,
      { entry: true, account: "admin" },
    );

  if (path === "/settings/web") return webSettingsPage(layout, release);
  if (path === "/help") return helpPage(layout);

  if (path === "/terms")
    return policyPage(
      layout,
      release.openBeta,
      "이용약관",
      version,
      `
    <h2>서비스와 이용 대상</h2>
    <p>sanbonjini는 Work Journey Board 웹 서비스에서 등록된 사용자가 같은 DEV 계정의 워크스페이스를 확인할 수 있도록 제공합니다. 운영자가 미리 등록한 이메일로 로그인할 수 있습니다.</p>
    <h2>계정과 이용 제한</h2>
    <p>인증번호는 본인만 사용하세요. 이용 권한이 중지되거나 회수되면 웹 접근도 제한될 수 있습니다. DEV 검증 중에는 운영 업무 자료를 입력하지 마세요.</p>
    <h2>계정 삭제와 문의</h2>
    <p>웹과 데스크탑의 계정 설정에서 본인 계정 삭제를 요청할 수 있습니다. 삭제를 요청하면 계정의 워크스페이스, 기록, 첨부 이미지와 로그인 정보가 삭제됩니다. 검증과 계정 관련 문의는 운영자에게 전달해 주세요.</p>`,
    );

  if (path === "/privacy")
    return policyPage(
      layout,
      release.openBeta,
      "개인정보 처리방침",
      version,
      `
    <h2>처리 항목과 목적</h2>
    <p>등록 이메일과 계정 식별자는 로그인 및 접근 권한 확인에 사용됩니다. 약관 동의 판과 시각은 동의 내역 확인을 위해 계정에 연결됩니다. 워크스페이스 목록은 로그인한 사용자의 권한에 따라 요청합니다.</p>
    <h2>쿠키와 보유 기간</h2>
    <p>인증 요청 쿠키는 최대 60분, 로그인 쿠키는 최대 12시간 유지됩니다. 같은 브라우저 기기를 재사용하기 위한 식별 쿠키는 최대 365일 유지됩니다. 인증 토큰은 암호화하여 보관합니다. DEV 동의 이력은 최대 365일 보관합니다.</p>
    <h2>서비스 제공과 이용자 권리</h2>
    <p>Supabase의 DEV 인증 및 게이트웨이를 사용합니다. 웹 화면과 API는 Vercel에서 제공하며 웹 세션은 Supabase에 저장합니다. 계정 삭제를 요청하면 로그인 접근 권한이 회수되고 데이터 정리가 진행됩니다. 계정과 개인정보 관련 문의는 운영자에게 전달해 주세요.</p>`,
    );

  return null;
}

function webSettingsPage(layout, { version, revision, openBeta }) {
  const published = /^[a-f0-9]{40}$/.test(revision);
  const source =
    "https://github.com/chs2147/work-journey-board/" +
    (published ? "commit/" + revision : "commits/web-service-v1/");
  const shownVersion = `v${version}${published ? " · " + revision.slice(0, 7) : ""}`;
  return layout(
    "웹 설정",
    `
    <main class="spaces card web-settings">
      <div class="space-heading">
        <div class="web-title-row">${backButton("/spaces")}<h1>웹 설정</h1></div>
      </div>
      <section aria-labelledby="web-display-title" class="web-settings-section">
        <h2 id="web-display-title">표시</h2>
        ${preferenceCards("web-theme", "테마", [
          ["signature", "시그니처"],
          ["light", "라이트"],
          ["dark", "다크"],
          ["system", "시스템 설정"],
        ])}
        <p class="status" role="status" id="web-theme-status"></p>
        ${preferenceCards("web-start", "워크스페이스 시작 화면", [
          ["day", "오늘"],
          ["week", "주간"],
          ["kanban", "칸반"],
          ["last-board", "마지막 업무 보드"],
        ])}
        <p class="status" role="status" id="web-start-status"></p>
      </section>
      <section aria-labelledby="web-diagnostics-title" class="web-settings-section">
        <h2 id="web-diagnostics-title">연결 진단</h2>
        <dl class="web-diagnostic-results">
          <div><dt>웹 서비스</dt><dd id="web-server">확인 전</dd></div>
          <div><dt>워크스페이스 목록</dt><dd id="web-account">확인 전</dd></div>
          <div><dt>마지막 워크스페이스 동기화</dt><dd id="web-sync">확인 전</dd></div>
        </dl>
        <div class="actions">
          <button id="web-check" class="quiet" type="button" disabled>연결 확인</button>
          <button id="web-copy" class="quiet" type="button" disabled>진단 복사</button>
        </div>
        <textarea id="web-diagnostics-text" aria-label="복사용 진단 결과" readonly rows="5" hidden></textarea>
        <p id="web-diagnostics-status" class="status" role="status"></p>
      </section>
      <section aria-labelledby="web-about-title" class="web-settings-section">
        <h2 id="web-about-title">웹 정보</h2>
        <p id="web-version">${shownVersion}</p>
        ${openBeta ? '<p class="record-meta">Open Beta</p>' : ""}
        <div class="actions">
          <a class="journal-tool-link" href="${source}">변경 내역</a>
        </div>
        <details class="web-help-example">
          <summary>오픈소스 라이선스</summary>
          <ul>
            <li><a href="/assets/gowun-dodum-license.txt">고운돋움 · SIL OFL 1.1</a></li>
            <li><a href="/assets/fluent-emoji-license.txt">Fluent Emoji · MIT</a></li>
            <li><a href="/assets/pretendard-license.txt">Pretendard · SIL OFL 1.1</a></li>
            <li><a href="/assets/tiptap-license.txt">TipTap · MIT</a></li>
            <li><a href="/assets/prosemirror-license.txt">ProseMirror · MIT</a></li>
            <li><a href="/assets/exceljs-license.txt">ExcelJS · MIT</a></li>
            <li><a href="/assets/sqljs-license.txt">SQL.js · MIT</a></li>
            <li><a href="/assets/date-fns-license.txt">date-fns · MIT</a></li>
            <li><a href="https://github.com/porsager/postgres/blob/master/UNLICENSE">Postgres.js · Unlicense</a></li>
          </ul>
        </details>
      </section>
      <noscript>웹 설정과 연결 진단을 사용하려면 자바스크립트를 켜 주세요.</noscript>
    </main>
    <script type="module" src="/assets/web-settings.js"></script>
  `,
    { entry: true, account: "web" },
  );
}

function helpPage(layout) {
  return layout(
    "웹 이용 가이드",
    `
    <main class="spaces card web-help">
      <div class="space-heading">
        <div class="web-title-row">${backButton("/spaces")}<h1>웹 이용 가이드</h1></div>
      </div>
      <nav class="actions web-help-topics" aria-label="웹 가이드 목차">
        <a href="#spaces">워크스페이스</a><a href="#records">업무 기록</a><a href="#kanban">칸반</a>
        <a href="#materials">자료와 연결</a><a href="#settings">웹 설정</a>
      </nav>
      <section class="web-settings-section" id="spaces">
        <h2>워크스페이스 열기</h2>
        <ol>
          <li>등록된 이메일로 인증번호를 받은 뒤 로그인합니다.</li>
          <li>워크스페이스를 선택합니다. 다른 워크스페이스를 열려면 상단 워크스페이스 이름을 누릅니다.</li>
        </ol>
        <p><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>W</kbd>로 공간 선택을 엽니다. 관리 목록에서 공간을 숨겼다면 <strong>숨긴 워크스페이스</strong>에서 다시 표시합니다.</p>
        <details class="web-help-example">
          <summary>워크스페이스 선택 예시</summary>
          <p>워크스페이스 목록에서 예시 공간인 ‘운영팀’을 누릅니다. 열린 화면 상단에 ‘운영팀’이 표시됩니다.</p>
        </details>
      </section>
      <section class="web-settings-section" id="records">
        <h2>업무 기록 추가</h2>
        <ol>
          <li><strong>업무 보드</strong>에서 보기 전환 아이콘(데일리·주간)으로 보드를 고르고, 날짜를 선택한 뒤 <strong>기록 추가</strong>를 누릅니다. 넓은 화면에서는 데스크톱처럼 보드 위 도구가 한 줄에 놓이고, 이름이 없는 아이콘은 마우스를 올리면 이름이 보입니다.</li>
          <li>휴대폰의 주간 보드 위에는 업무×요일 표가 있습니다. 칸의 숫자는 그 날 기록 수이며, 칸을 누르면 그 날의 기록이 아래에 열립니다.</li>
          <li>업무와 내용을 입력한 뒤 저장합니다. 본문을 여러 줄로 쓰면 줄마다 본 항목으로 추가되며, 한 번에 20개까지 저장할 수 있습니다.</li>
          <li><strong>기록 추가</strong>에서 본 항목을 입력하고 필요하면 <strong>하위 행 추가</strong>를 누릅니다. 업무 이름 아래에서 연결 태그를 확인할 수 있습니다.</li>
          <li>기록 없이 새 업무부터 만들려면 <strong>업무 추가</strong>에서 이름과 태그를 입력합니다. 바로 옆 반복 아이콘(<strong>반복·가져오기</strong>)에서 매주 반복·템플릿·과거 기록 가져오기를 엽니다.</li>
          <li>기록을 누르면 상세에서 [기록 편집]·[완료]·중요 표시를 하고, [옮기기·정리]에서 기록 정리·일괄 상태 변경·다른 날짜로 옮기기·날짜 지정 복제를 엽니다.</li>
        </ol>
        <p>요일·업무·기록의 더 보기 버튼으로 해당 작업을 엽니다. 마우스 화면에서는 데스크톱처럼 마우스를 올리거나 초점이 갈 때 버튼이 보입니다. 기록에서는 우클릭이나 <kbd>Shift</kbd>+<kbd>F10</kbd>도 사용할 수 있습니다. 터치 화면에서 기록 순서를 바꾸려면 <strong>기록 옮기기</strong>를 켠 뒤 손잡이를 끕니다.</p>
        <p>마감이 있는 기록에는 데스크톱과 같은 꼬리표(⏳ 12/12(토) D-1, ⏳ 오늘 마감, ⏳ 12/9(수) · 2일 지남)가 붙습니다.</p>
        <details class="web-help-example">
          <summary>기록 입력 예시</summary>
          <p>오늘의 ‘운영’ 업무를 선택하고 ‘주간 점검 결과를 확인했습니다’를 입력합니다. 저장 후 선택한 업무의 오늘 기록에서 확인합니다.</p>
        </details>
      </section>
      <section class="web-settings-section" id="summary">
        <h2>요약 내보내기</h2>
        <p><strong>주간 요약</strong>에서 자동 집계와 수정본을 비교하거나 내려받습니다. 넓은 화면에서는 요약과 검색이 원본 보드 오른쪽에 열립니다.</p>
        <p><strong>인사이트 → 업무 타임라인</strong>에서 기간과 업무를 고른 뒤 경과를 복사하거나 Markdown으로 내려받습니다. <strong>활동</strong>에서는 최근 12주의 날짜별 기록과 연간 주별 기록을 확인하고 원본을 열 수 있습니다.</p>
        <p>타임라인에서 업무를 여러 개 고르고 기록 본문을 검색할 수 있습니다. 경과 지도는 주별·월별 전환과 표 보기를 제공합니다.</p>
      </section>
      <section class="web-settings-section" id="kanban">
        <h2>칸반 카드 이동</h2>
        <ol>
          <li>휴대폰에서는 보드 위 상태 탭을 눌러 섹션을 전환합니다.</li>
          <li>카드 상세에서 이동할 섹션을 누릅니다. 마우스로는 카드 본문을 끌고, 터치 화면에서는 손잡이를 끌어 순서를 조정합니다. 손잡이에 포커스를 두고 방향키를 사용해도 됩니다.</li>
        </ol>
        <details class="web-help-example">
          <summary>카드 이동 예시</summary>
          <p>TODO의 ‘운영 점검’ 카드 상세에서 DONE으로 이동합니다. DONE 탭에서 옮긴 카드를 확인합니다.</p>
        </details>
      </section>
      <section class="web-settings-section" id="materials">
        <h2>메모·Cabi.NET·연결 찾기</h2>
        <p><strong>Cabi.NET</strong>은 업무 보드에서 별도 창으로 엽니다. 브라우저에 따라 새 탭으로 열립니다. 자료는 목록 또는 카드로 보거나, 진행 중 업무의 자료로 좁힐 수 있습니다.</p>
        <p>Cabi.NET에서 업무노트를 고르면 글자 서식, 표, 구분선, 이미지가 미리보기에 표시됩니다. <strong>업무노트 열기</strong>를 누르면 바로 편집할 수 있습니다. 휴대폰과 폴드에서는 키보드 위의 추가·서식 아이콘을 사용합니다. 데스크탑의 블록 작업 아이콘으로 선택한 문단을 옮길 수 있습니다.</p>
        <p>업무노트에서 <strong>Markdown 가져오기</strong>로 파일 본문을 현재 위치에 추가할 수 있습니다. <strong>Markdown 내보내기</strong>는 첨부 이미지가 있으면 함께 ZIP으로 저장합니다. <strong>인쇄 또는 PDF 저장</strong>은 브라우저의 인쇄 창을 엽니다.</p>
        <p><strong>다른 업무노트 열기</strong>를 사용해 초안을 유지하면서 문서를 전환합니다. 편집 화면에서 <strong>자동 저장</strong>을 켤 수 있습니다. 자료 상세의 <strong>다른 업무로 옮기기</strong>에서 업무 연결을 바꿉니다.</p>
        <p><strong>신규 업무노트</strong>에서 연결할 업무를 골라 노트를 만듭니다. 미리보기의 자물쇠 아이콘으로 삭제를 잠그거나 해제할 수 있습니다. 잠금을 해제한 뒤 휴지통 아이콘으로 노트를 삭제합니다.</p>
        <p><strong>업무 보드</strong>에서 주간 메모를 펼치거나 크게 열 수 있습니다. 메모 도구(크게 보기·글 상자·서식 메모·링크 카드·이미지·Markdown 가져오기·PNG 저장·복사)는 데스크톱과 같은 아이콘이며, 마우스를 올리면 이름이 보입니다. 넓은 창에서는 데일리 보드 왼쪽과 주간 보드 아래에 같은 주의 메모가 표시됩니다. <strong>Cabi.NET</strong>과 <strong>Universe</strong>는 왼쪽 레일 또는 휴대폰 하단 메뉴에서 엽니다. 통합 검색으로 기록과 지식 카드를 찾고 연결 상세에서 원본으로 이동할 수 있습니다.</p>
        <p>메모보드에 <strong>이미지 추가</strong>가 있으면 최대 여덟 장의 파일을 고르거나 보드에 끌어 놓을 수 있습니다. 보드에 초점을 두고 클립보드의 이미지도 붙여넣을 수 있습니다.</p>
        <p>Universe에서 은하 또는 포커스를 고르고 2D와 3D를 전환합니다. 3D에서는 지도를 드래그하거나 자동 회전을 켤 수 있습니다. 같은 항목을 목록에서도 열 수 있습니다.</p>
        <p><strong>직접 연결 추가</strong>가 보이면 업무·태그·기록·메모·Cabi.NET 자료를 검색해 연결할 수 있습니다. <strong>관계 편집</strong>에서 유형과 방향을 바꾸고, 방금 지운 연결은 <strong>연결 삭제 취소</strong>로 되살립니다.</p>
        <p>기록·메모·지식 카드에 있는 <strong>근거 묶음에 담기</strong>를 누릅니다. Universe의 <strong>근거 묶음</strong>에서 질문과 목적을 입력하고 원본을 다시 확인한 뒤 복사하거나 내려받습니다.</p>
        <p>Cabi.NET에서 링크를 등록할 때 제목을 비워 두면 사이트 이름을 씁니다. [링크 순서]에서는 손잡이를 끌거나 위·아래 단추로 순서를 바꿉니다.</p>
      </section>
      <section class="web-settings-section" id="settings">
        <h2>웹 설정과 도움 받기</h2>
        <p><a href="/settings/web">웹 설정</a>에서 테마와 워크스페이스 시작 화면을 선택합니다. 연결 문제가 있으면 <strong>연결 확인</strong>을 눌러 상태를 보고, 필요하면 진단을 복사해 운영 문의에 첨부할 수 있습니다.</p>
        <p>워크스페이스 설정의 <strong>달력과 공휴일</strong>에서 회사 휴일과 제외 날짜를 관리합니다. 회사 휴일에 <code>MM-DD</code>를 입력하면 매년 같은 날짜에 적용됩니다.</p>
        <div class="actions"><a class="journal-tool-link" href="${teaser}guide/">데스크탑 이용 가이드</a><a class="journal-tool-link" href="mailto:chs2147@gmail.com">운영 문의</a></div>
      </section>
    </main>
  `,
    { entry: true },
  );
}

function policyPage(layout, openBeta, title, version, content) {
  return layout(
    title,
    `
    <main class="policy card">
      <div class="web-title-row">${backButton("/login")}<h1>${title}</h1></div>
      <p>${openBeta ? "Open Beta" : "DEV 검토 문안"} · ${version}</p>
      ${content}
    </main>`,
    { entry: true },
  );
}
import { colorOptions, iconOptions, NAME_MAX } from "./.vercel/generated/workspace-look.mjs";
