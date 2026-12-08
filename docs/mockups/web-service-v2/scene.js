/* global document, matchMedia, devicePixelRatio, location, requestAnimationFrame, window, getSelection, addEventListener, scenes */
// All records below belong to the fictional review workspace.
const tasks = ["서비스 개편", "파트너 운영", "고객 피드백", "정기 보고"];
const colors = ["#2a78d6", "#1baf7a", "#eb6834", "#6250d6"];
const days = ["월", "화", "수", "목", "금", "토", "일"];
const records = [
  [
    ["요구사항 검토"],
    ["로그인 흐름 점검", "초대 만료 문구 확인"],
    ["점검 결과 공유"],
    [],
    ["릴리스 검토"],
    [],
    [],
  ],
  [["파트너 일정 조율"], ["주간 파트너 미팅", "회신 일정 확정"], [], ["계약 검토"], [], [], []],
  [[], ["문의 유형 분류"], ["개선 요청 전달"], [], [], [], []],
  [["보고 범위 합의"], [], [], [], ["주간보고 발송"], [], []],
];
const sections = ["TODO", "모니터링", "파킹랏", "DONE"];
const symbols = {
  week: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
  kanban:
    '<rect x="3" y="4" width="4" height="12"/><rect x="10" y="4" width="4" height="16"/><rect x="17" y="4" width="4" height="8"/>',
  insights: '<path d="M3 19h18M6 16v-4m5 4V7m5 9v-6m-12-2 5-4 6 1 5-3"/>',
  universe:
    '<circle cx="6" cy="6" r="3"/><circle cx="18" cy="10" r="3"/><circle cx="8" cy="19" r="2.5"/><path d="m9 7 6 2m1 4-6 5M6 9l1 7"/>',
  important: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
  cabinet: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18M9 8h6m-6 8h6"/>',
  search: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/>',
  summary: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  export: '<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',
};
const app = document.querySelector("#app");
let day = 1,
  section = 0,
  category = 0,
  editing = false,
  emptyHidden = false,
  memoOpen = false,
  summaryEdit = false,
  graphMode = null,
  activeNode = 0,
  activityValue = "",
  range = "12주",
  showList = false,
  formStatus = "";
let id,
  selectedRecord = { task: 0, date: 1, text: "로그인 흐름 점검" },
  originView = "week",
  noteDraft = "",
  dragCard = null;
function escapeText(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
const phone = () => matchMedia("(max-width:639px)").matches;
const go = (to, label, cls = "") => `<button class="${cls}" data-go="${to}">${label}</button>`;
const action = (key, label, cls = "") => `<button class="${cls}" data-action="${key}">${label}</button>`;
const icon = (key, active = false) =>
  `<button aria-label="${scenes[key][0]}" title="${scenes[key][0]}" class="icon ${active ? "active" : ""}" data-go="${key}"><svg viewBox="0 0 24 24" aria-hidden="true">${symbols[key]}</svg></button>`;
const chip = (label) => `<span class="chip">${label}</span>`;
const deadline = (label = "오늘 마감") =>
  `<span class="due ${label.includes("지남") ? "late" : label === "D-2" ? "soon" : ""}">${label}</span>`;
const stripe = (idx) => `style="--c:${colors[idx]}"`;
const bar = (s, buttons = "") => `<div class="bar"><h1>${s}</h1><span class="push"></span>${buttons}</div>`;
function chrome(body) {
  const foot =
    '<span>웹 이용 가이드&emsp; 이용약관&emsp; 개인정보 처리방침</span><span class="push">Powered by</span><img src="../../../src/shared/brand/sanbonjini/m1-en-color.svg" alt="sanbonjini">';
  const active =
    {
      galaxy: "universe",
      day: "week",
      entry: "week",
      conflict: "week",
      noteedit: "cabinet",
      card: "kanban",
      activity: "insights",
      knowledge: "universe",
      note: "cabinet",
      boardnote: "cabinet",
      memo: "week",
      search: "week",
      summary: "week",
      export: "week",
    }[id] || id;
  return `<header class="head"><span class="brand"><img src="../../../src/shared/brand/icon.svg" alt=""><img src="../../../src/shared/brand/wordmark.svg" alt="Work Journey Board"></span><span class="key space"><i>▣</i> 서비스 운영팀 ▾</span><span class="push sync">✓ 동기화됨</span><span class="optional">워크스페이스 설정</span></header><div class="workspace"><nav aria-label="핵심 기능" class="rail">${["week", "kanban", "insights", "universe", "important", "cabinet"].map((x) => icon(x, x === active)).join("")}</nav><main>${body}<footer class="mobilefoot">${foot}</footer></main></div><footer>${foot}</footer>`;
}
function boardTools() {
  return `<div class="bar"><div class="segment">${go("day", "데일리", id === "day" ? "on" : "")}${go("week", "주간", id !== "day" ? "on" : "")}</div><span class="weekperiod"><span aria-hidden="true">◂&emsp;</span>2026-W50 · 12/7–13<span aria-hidden="true">&emsp;▸</span></span>${go("day", "오늘", "noPhone")}<span class="push"></span>${icon("search")}${icon("summary")}${icon("export")}<span class="key optional">태그 · 전체</span><span class="key optional">＋ 업무 추가</span></div>`;
}
function record(text, index = 0) {
  return go(
    "entry",
    `${index ? "◦ " : text === "로그인 흐름 점검" ? "★ " : "• "}${text}`,
    `record ${index ? "subitem" : ""} ${text === "로그인 흐름 점검" ? "star" : ""}`,
  );
}
function cards() {
  return `<div class="cards">${tasks.map((t, i) => (emptyHidden && !records[i][day].length ? "" : `<div class="taskcard" ${stripe(i)}><h3>${t} ${chip(["제품", "협력", "운영", "보고"][i])}</h3>${records[i][day].map(record).join("") || go("entry", "＋ 항목 입력", "record muted")}${i === 0 ? deadline() : ""}${i < 2 ? `<div class="previous">지난 기록&emsp;${records[i][0][0]}</div>` : ""}</div>`)).join("")}</div>`;
}
function weekday() {
  return `<div class="datepick">${days.map((d, i) => action("day" + i, `${d} ${7 + i}`, day === i ? "on" : "")).join("")}</div>`;
}
function memoCards(board = false) {
  return `<div class="memocanvas"><div class="memocard"><small>${board ? "업무 메모보드" : "주간 메모"} · 결정</small><h3>초대 만료 안내</h3><p>다시 초대를 요청할 수 있는 경로를 안내한다.</p>${go("entry", "↗ 로그인 흐름 점검", "quiet")}</div><div class="memocard"><small>연결된 자료</small><h3>초대 정책 검토 노트</h3><p>유효 기간과 회신 담당자를 확인했다.</p>${go("note", "↗ 업무노트 열기", "quiet")}</div></div>`;
}
function week() {
  return `<div class="weekview">${boardTools()}<div class="boardscroll"><div class="weekgrid"><div class="corner">업무</div>${days.map((d, i) => `<div class="dayhead ${i === 1 ? "todayhead" : ""} ${day === i ? "selectedday" : ""}">${d} 12/${7 + i} ${i === 1 ? chip("오늘") : ""}</div>`).join("")}${tasks.map((t, i) => `<div class="cat flat" ${stripe(i)}>${t}<br>${chip(["제품", "협력", "운영", "보고"][i])}</div>${records[i].map((items, j) => `<div data-cell="${i}-${j}" class="entrybox ${day === j ? "selectedday" : ""} ${i === 0 && j === day ? "activecell" : ""}">${items.map(record).join("")}${i === 0 && j === 1 ? deadline() : ""}</div>`).join("")}`).join("")}</div></div><div class="phoneboard">${weekday()}${cards()}</div><div class="weekmemo"><div class="sectionhead"><h3>주간 메모</h3>${go("memo", "크게 보기 ↗", "quiet")}</div>${memoCards()}</div></div>`;
}
function daily() {
  return `${boardTools()}<div class="daylayout"><aside class="daymemo">${bar("주간 메모", go("memo", "크게 보기 ↗", "quiet"))}${memoCards()}</aside><section class="grow">${action("memoBand", (memoOpen ? "▾" : "▸") + " 주간 메모", "touchmemo")}${memoOpen ? '<div class="foldonly">' + memoCards() + "</div>" : ""}<div class="toolbar"><h2>12월 ${7 + day}일 ${days[day]}요일</h2>${chip("근무")}<span class="push"></span>${action("hide", "기록 있는 업무만", emptyHidden ? "on" : "")}</div>${cards()}</section></div>`;
}
function important() {
  return `<div class="boardpanes"><aside class="panel"><h2>★ 중요 업무</h2><h3>마감일이 있는 업무</h3>${deadline()}&emsp;12/8${go("entry", "● 로그인 흐름 점검", "line")}<br>${deadline("D-2")}&emsp;12/10${go("entry", "● 계약 검토", "line")}<h3>오늘 · 12/8</h3>${go("entry", "10:00&emsp;주간 파트너 미팅", "line")}<h3>이 주 완료</h3>${go("entry", "✓ 보고 범위 합의", "line")}</aside><div class="base">${week()}</div></div>`;
}
const laneCards = [
  [
    [0, "로그인 흐름 점검", "오늘 마감"],
    [1, "계약 검토", "D-2"],
  ],
  [[2, "문의 유형 분류", ""]],
  [[0, "구버전 문구 재검토", "2일 지남"]],
  [[3, "보고 범위 합의", ""]],
];
function kanban() {
  return `${bar("칸반 보드", `${go("card", "＋ 카드 추가")}`)}<div class="toolbar">${chip("업무 · 전체")}${chip("기간 · 이번 주")}<span class="push"></span>${icon("search")} ${chip("태그 · 전체")}</div><div class="mobileonly"><div class="lanepick">${sections.map((s, i) => action("lane" + i, s, section === i ? "on" : "")).join("")}</div></div><div class="kanban">${sections.map((s, i) => `<section class="lane ${i === section ? "chosen" : ""}"><h3>${["▤", "◉", "▧", "☑"][i]}&emsp;${s}&emsp;<small>${laneCards[i].length}</small></h3>${i === 1 || i === 2 ? chip("기간 고정 · 전체") : chip("이번 주")}${laneCards[i].map(([t, title, d]) => `<button class="kcard" ${stripe(t)} data-go="entry"><small>${tasks[t]}</small>${title}<small>12/${i === 3 ? "7" : "8"} ${d ? deadline(d) : "&emsp;"}</small></button>`).join("")}${go("card", "＋ 카드 추가", "quiet")}</section>`).join("")}</div>`;
}
function picker() {
  return `<aside class="side"><h2>업무</h2><div class="desktoplist">${tasks.map((t, i) => action("cat" + i, t, `line ${category === i ? "picked" : ""}`)).join("")}</div><select class="mobileonly" aria-label="업무 선택" data-choice="cat">${tasks.map((t, i) => `<option value="${i}" ${i === category ? "selected" : ""}>${t}</option>`).join("")}</select></aside>`;
}
function insightTabs() {
  return `<div class="segment">${go("insights", "업무 타임라인", id === "insights" ? "on" : "")}${go("activity", "활동", id === "activity" ? "on" : "")}</div>`;
}
function insights() {
  const events = records[category]
    .flatMap((items, i) =>
      items.length
        ? [
            `<div class="event"><span>${days[i]} 12/${7 + i}</span><div>${items.map(record).join("")}</div><small>${i === 0 ? "✓ 완료" : ""}</small></div>`,
          ]
        : [],
    )
    .join("");
  return `${bar("인사이트", insightTabs())}<div class="dual">${picker()}<div class="grow pad stack"><div class="sheet"><small>경과 지도</small><h2>${tasks[category]}</h2><div class="journey">${["11월 2주", "11월 3주", "11월 4주", "12월 1주", "12월 2주"].map((t) => `<span><i></i>${t}</span>`).join("")}</div></div><section class="panelwide sheet"><div class="sectionhead"><h2>업무 타임라인</h2>${chip("기간 · 최근 12주")}</div><div class="timeline"><h3>2026년 12월</h3><h3>12/7 – 12/13&emsp;${chip("이번 주")}</h3>${events}<h3>11/30 – 12/6</h3><div class="event"><span>금 12/4</span><span>검토 범위와 담당자 합의</span></div></div></section></div></div>`;
}
function activity() {
  const count = range === "연간" ? 52 : 84;
  const start = new Date("2026-09-21T12:00:00Z");
  function period(j) {
    if (range === "연간") return j + 1 + "주";
    let d = new Date(start);
    d.setUTCDate(d.getUTCDate() + j);
    return d.getUTCMonth() + 1 + "/" + d.getUTCDate();
  }
  return `${bar("인사이트", insightTabs())}<div class="pad"><section class="sheet stack"><div class="sectionhead"><h2>활동</h2><div class="segment">${["12주", "연간"].map((r, i) => action("range" + i, r, range === r ? "on" : "")).join("")}</div></div><p>${range === "연간" ? "2026년 · 주별 기록" : "9/21 – 12/13 · 일별 기록"}</p><div class="heat-head"><span>업무</span>${(range === "연간" ? ["1월", "4월", "7월", "10월"] : ["9월", "10월", "11월", "12월"]).map((t) => "<span>" + t + "</span>").join("")}</div><div class="heat" style="--columns:${count}">${tasks
    .map(
      (t, i) =>
        `<span>${t}</span>${Array.from({ length: count }, (_, j) => {
          const n = (i * 7 + j * 3 + i * j) % 4;
          return `<button class="l${n}" aria-label="${t} ${period(j)} ${n}건" data-count="${t} · ${period(j)} · ${n}건"></button>`;
        }).join("")}`,
    )
    .join("")}</div><small>${activityValue || "기록 밀도&emsp;낮음 ▫ ▪ 높음"}</small></section></div>`;
}
function cabContent() {
  const r = (iconText, title, sub, to) =>
    `<div class="sectionhead"><div><h3>${iconText}&emsp;${title}</h3><small>${sub}</small></div>${to ? go(to, "열기 ↗", "quiet") : chip("조회 전용")}</div>`;
  return `${bar("Cabi.NET", go("week", "× 닫기", "quiet"))}<div class="dual">${picker()}<div class="pad grow stack"><div class="sheet"><div class="sectionhead"><h2>${tasks[category]}</h2><div class="wrap"><span class="key">＋ 새 노트</span><span class="key">＋ 링크</span></div></div><label class="row">자료 종류 <select id="resourceFilter"><option>전체</option><option>업무노트</option><option>업무 메모보드</option><option>폴더</option><option>링크</option></select></label></div><div class="listbox" id="resources">${category === 0 ? `${r("▤", "초대 정책 검토 노트", "업무노트 · 12/8 수정", "note")}${r("▦", "서비스 개편 메모보드", "업무 메모보드", "boardnote")}${r("▱", "운영 자료", "폴더 · 이 기기의 데스크톱 앱에서 열기", "")}<div class="sectionhead"><div><h3>↗&emsp;운영 가이드</h3><small>온라인 링크 · guide.example.com</small></div>${chip("외부 링크")}</div>` : `<p class="emptybox">이 업무에 연결된 자료가 없습니다.</p>`}</div></div></div>`;
}
const nodes = [
  "로그인 흐름 점검",
  "서비스 개편",
  "초대 정책 검토 노트",
  "초대 만료 문구 확인",
  "검토 결과 공유",
];
function cab() {
  return (
    '<div class="cabstage"><div class="cabunder" inert>' +
    week() +
    '</div><div class="cabwindow">' +
    cabContent() +
    "</div></div>"
  );
}
function universe() {
  const space = id === "galaxy";
  const graph = space || (graphMode ?? !phone());
  return `${bar("Universe", `<div class="segment">${action("map", "지도", graph ? "on" : "")}${action("list", "목록", !graph ? "on" : "")}</div>`)}<div class="toolbar">${chip("은하")}${chip("초점")}${go("universe", "2D", space ? "" : "on")}${go("galaxy", "3D", space ? "on" : "")}<span class="push"></span>${chip("업무 · 서비스 개편")}</div><div class="dual"><div class="grow">${graph ? `<div class="mapwrap"><canvas aria-label="로그인 흐름 점검과 연결된 업무·기록·자료"></canvas><div class="maplegend">● 업무&emsp;● 본 항목&emsp;● 자료</div></div>` : `<div class="sheet"><h2>연결 목록</h2>${nodes.map((n, i) => action("node" + i, n, `line ${activeNode === i ? "picked" : ""}`)).join("")}</div>`}<div class="toolbar">기간&emsp;2026&emsp;›&emsp;12월&emsp;›&emsp;이번 주</div></div><aside class="panel rightpanel"><small>선택한 별</small><h2>${nodes[activeNode]}</h2><h3>왜 이어졌나</h3><p>${["같은 업무의 동명 본 항목을 묶었습니다.", "기록이 속한 업무입니다.", "검토 시 참고한 자료입니다.", "본 항목에 속한 세부 항목입니다.", "이 기록의 후속 업무입니다."][activeNode]}</p><h3>원본</h3>${go(activeNode === 2 ? "note" : activeNode === 1 ? "insights" : "entry", "12/8&emsp;원본 열기 ↗", "line")}${activeNode === 0 ? go("entry", "12/1&emsp;기록 보기 ↗", "line") : ""}${go("knowledge", "관련 지식 카드 ↗", "line")}</aside></div>`;
}
function knowledge() {
  return `${bar("지식 카드", go("universe", "← Universe"))}<div class="docwrap"><article class="document"><small>업무 길잡이 · 서비스 개편</small><h1>초대가 만료된 경우</h1><p>계정 등록 전에 링크가 만료되면 담당자에게 새 초대를 요청한다.</p><hr><h2>출처 2개</h2><details open><summary>로그인 흐름 점검&emsp;·&emsp;12/8</summary><blockquote>당시 발췌&emsp;“안내 문구를 확인한다.”</blockquote><p>현재 원문&emsp;“초대 만료 문구 확인”</p>${go("entry", "기록 원본 열기 ↗")}</details><details><summary>초대 정책 검토 노트</summary>${go("note", "업무노트 열기 ↗")}</details></article></div>`;
}
function note() {
  editing = id === "noteedit";
  const body = `<article class="document ${editing ? "noteedit" : ""}" ${editing ? 'contenteditable="true" aria-label="업무노트 편집"' : ""}>${noteDraft || `<small>서비스 개편&emsp;/&emsp;업무노트</small><h1>초대 정책 검토 노트</h1><p>초대 링크의 <strong>만료 안내</strong>와 <em>재발급 절차</em>를 확인했다.</p><hr><h2>결정 사항</h2><blockquote>사용자가 다음에 해야 할 행동을 한 문장으로 안내한다.</blockquote><table><thead><tr><th>상태</th><th>담당</th><th>조치</th></tr></thead><tbody><tr><td>만료</td><td>운영팀</td><td>재발급 안내</td></tr><tr><td>등록 완료</td><td>지원팀</td><td>공간 확인</td></tr></tbody></table><p>다음 확인일&emsp;2026. 12. 10.</p>`}</article>`;
  const tools = '<div class="format"><span>＋</span>&emsp;Aa&emsp; <b>B</b>&emsp; <i>I</i>&emsp; ≡&emsp; ▦&emsp; ↶</div>';
  return `${bar("업무노트", `${go("cabinet", "← 자료")}${go(editing ? "note" : "noteedit", editing ? "편집 마치기" : "✎ 편집")}`)}${editing ? '<div class="noPhone">' + tools + "</div>" : ""}<div class="docwrap">${body}</div>${editing ? '<div class="mobileonly mobiletools">' + tools + "</div>" : ""}`;
}
function memo(board = false) {
  const list = showList || phone();
  return `${bar(board ? "업무 메모보드" : "주간 메모", go(board ? "cabinet" : "week", "← 돌아가기"))}<div class="toolbar">${chip(board ? "서비스 개편" : "12/7 – 12/13")}${chip("조회 전용")}<span class="push"></span>${!phone() ? action("togglelist", list ? "배치 보기" : "목록 보기") : ""}</div>${list ? `<div class="pad stack"><div class="sheet"><small>결정 · 글 상자</small><h2>초대 만료 안내</h2><p>다시 초대를 요청할 수 있는 경로를 안내한다.</p>${go("entry", "연결된 기록 ↗")}</div><div class="sheet"><small>연결된 업무노트</small><h2>초대 정책 검토 노트</h2>${go("note", "업무노트 열기 ↗")}</div></div>` : memoCards(board)}`;
}
function panes(content) {
  return `<div class="boardpanes"><div class="base">${week()}</div><aside class="panel rightpanel">${content}</aside></div>`;
}
function search() {
  return panes(
    `<h2>통합 검색</h2><label>검색어 <input value="초대" id="query" type="search"></label><h3>검색 결과</h3><div id="results">${go("entry", "기록&emsp;초대 만료 문구 확인", "line")}${go("note", "업무노트&emsp;초대 정책 검토 노트", "line")}${go("knowledge", "지식 카드&emsp;초대가 만료된 경우", "line")}</div><p id="nothing" hidden>일치하는 결과가 없습니다.</p>`,
  );
}
function summary() {
  return panes(
    `<h2>주간 요약</h2><small>2026. 12/7 – 12/13</small><div class="segment">${action("auto", "자동 집계", !summaryEdit ? "on" : "")}${action("manual", "수정본", summaryEdit ? "on" : "")}</div><h3>${summaryEdit ? "수정본" : "서비스 개편"}</h3>${summaryEdit ? '<textarea aria-label="요약 수정본">초대 정책을 점검하고 후속 검토 일정을 정했다.</textarea>' : '<p>월&emsp;요구사항 검토</p><p>화&emsp;★ 로그인 흐름 점검</p><p class="subitem">◦ 초대 만료 문구 확인</p><h3>파트너 운영</h3><p>화&emsp;주간 파트너 미팅</p>'}<hr>${go("export", "내보내기 ↗")}`,
  );
}
function modal(title, fields, from) {
  return `<div class="modalbg"><div class="underlay" inert>${from === "kanban" ? kanban() : week()}</div><div class="overlay"><section class="dialog"><h2>${title}</h2><div class="form">${fields}<div class="row">${go(from, "닫기")} ${action("demo", id === "export" ? "다운로드" : id === "card" ? "카드 추가" : "편집 마치기", "major")}</div><output aria-live="polite">${formStatus}</output></div></section></div></div>`;
}
function entry() {
  const { task, date, text } = selectedRecord;
  const children = records[task][date].slice(1);
  const edit = `<div class="taskcard" ${stripe(task)}><small>${tasks[task]}&emsp;·&emsp;12/${date + 7} ${days[date]}</small><h3>본 항목과 세부 항목</h3><div contenteditable="true" aria-label="기록 편집" class="sheet">${text === "로그인 흐름 점검" ? "★ " : "• "}${escapeText(text)}${children
    .filter((sub) => sub !== text)
    .map((sub) => "<br>&emsp;◦ " + sub)
    .join(
      "",
    )}</div><div class="wrap"><span class="key">↳ 들여쓰기</span><span class="key">＋ 항목</span></div></div><div class="wrap">${text === "로그인 흐름 점검" ? chip("★ 중요") + deadline() + "&emsp;10:00" : chip(tasks[task])}</div>`;
  return phone()
    ? modal("기록 편집", edit, originView)
    : `${boardTools()}<div class="pad stack"><div class="sectionhead"><h2>12/${date + 7} ${days[date]} · 선택한 칸</h2>${go(originView, "← 돌아가기")}</div>${edit}<div>${go("universe", "Universe에서 연결 보기 ↗")}</div></div>`;
}
function card() {
  return modal(
    "카드 추가",
    `<label>업무<select>${tasks.map((t) => `<option>${t}</option>`).join("")}</select></label><label>섹션<select>${sections.map((s) => `<option>${s}</option>`).join("")}</select></label><label>날짜<input type="date" value="2026-12-08"></label><label>시작 시각<input type="time" value="10:00"></label><label>마감일<input type="date" value="2026-12-10"></label><label>본 항목 · 세부 항목<textarea>초대 만료 문구 최종 검토</textarea></label>`,
    "kanban",
  );
}
function exportView() {
  return modal(
    "업무일지 내보내기",
    `<label>형식<select id="exportFormat"><option>엑셀</option><option>마크다운</option></select></label><label>기간<select><option>이번 주 · 12/7 – 12/13</option><option>최근 4주</option><option>기간 지정</option></select></label><label>업무<select><option>전체 업무</option>${tasks.map((t) => `<option>${t}</option>`).join("")}</select></label><fieldset><legend>포함</legend><div id="include"></div></fieldset>`,
    "week",
  );
}
function updateFormat() {
  const host = document.querySelector("#include");
  if (host)
    host.innerHTML = (
      document.querySelector("#exportFormat").value === "엑셀"
        ? ["주간보고", "원장", "주간 요약"]
        : ["업무 기록", "주간 요약", "주간 메모"]
    )
      .map(
        (t) =>
          `<label style="display:block"><input style="width:auto;min-height:0" type="checkbox" checked> ${t}</label>`,
      )
      .join("");
}
const flatPlot = [
  [0.46, 0.45],
  [0.19, 0.22],
  [0.77, 0.22],
  [0.19, 0.76],
  [0.76, 0.75],
];
function drawMap() {
  const c = app.querySelector("canvas");
  if (!c) return;
  const space = id === "galaxy",
    plot = space
      ? [
          [0.51, 0.48],
          [0.13, 0.3],
          [0.68, 0.22],
          [0.24, 0.68],
          [0.84, 0.76],
        ]
      : flatPlot;
  const w = c.clientWidth,
    h = c.clientHeight,
    dpr = devicePixelRatio || 1;
  c.width = w * dpr;
  c.height = h * dpr;
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  if (space) {
    for (let i = 0; i < 120; i++) {
      const x = (((i * 271) % 701) / 701) * w,
        y = (((i * i * 31) % 733) / 733) * h;
      ctx.fillStyle = i % 8 ? "#586279" : "#a7adb9";
      ctx.fillRect(x, y, i % 8 ? 1 : 2, i % 8 ? 1 : 2);
    }
  }
  ctx.strokeStyle = "#899caf";
  for (let i = 1; i < plot.length; i++) {
    ctx.beginPath();
    ctx.moveTo(plot[0][0] * w, plot[0][1] * h);
    ctx.lineTo(plot[i][0] * w, plot[i][1] * h);
    ctx.stroke();
  }
  plot.forEach(([x, y], i) => {
    ctx.fillStyle = ["#eca677", "#89b7e0", "#9dcca9", "#d7b787", "#a6a9da"][i];
    ctx.beginPath();
    ctx.arc(
      x * w,
      y * h,
      (i === activeNode ? 10 : 6) * (space ? [1.25, 0.6, 0.82, 1, 1.35][i] : 1),
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.font = '14px "Gowun Dodum",sans-serif';
    ctx.textAlign = "center";
    ctx.fillStyle = "#f1f0ec";
    ctx.fillText(nodes[i], x * w, y * h + 26);
  });
  c.onclick = (e) => {
    const b = c.getBoundingClientRect();
    let nearest = plot.findIndex(
      ([x, y]) => Math.hypot(x * w - (e.clientX - b.left), y * h - (e.clientY - b.top)) < 36,
    );
    if (nearest >= 0) {
      activeNode = nearest;
      render();
    }
  };
}
function conflict() {
  return panes(
    '<h2>저장 상태</h2><div class="errorbox"><h3>다른 기기에서 수정했습니다</h3><p>내가 입력한 내용과 서버의 최신 내용을 확인하세요.</p></div><h3>내 입력</h3><p>초대 만료 안내를 검토했다.</p><h3>서버의 최신 기록</h3><p>초대 만료 문구를 확정했다.</p><div class="stack pad">' +
      go("entry", "내 입력으로 다시 편집") +
      go("week", "최신 기록 보기") +
      "</div>",
  );
}
function render() {
  id = location.hash.slice(1);
  if (!Object.hasOwn(scenes, id)) id = "week";
  const views = {
    week,
    day: daily,
    entry: () => (phone() ? entry() : week()),
    important,
    kanban,
    card,
    insights,
    activity,
    universe,
    galaxy: universe,
    knowledge,
    cabinet: cab,
    note,
    noteedit: note,
    conflict,
    boardnote: () => memo(true),
    memo,
    search,
    summary,
    export: exportView,
  };
  app.innerHTML = chrome(views[id]());
  document.title = scenes[id][0];
  if (id === "entry" && !phone()) {
    const cell = app.querySelector('[data-cell="' + selectedRecord.task + "-" + selectedRecord.date + '"]');
    const data = records[selectedRecord.task][selectedRecord.date];
    cell.classList.add("editingcell");
    cell.innerHTML =
      '<div class="cellinput" contenteditable="true" aria-label="기록 편집">• ' +
      escapeText(selectedRecord.text) +
      data
        .slice(1)
        .filter((x) => x !== selectedRecord.text)
        .map((x) => "<br>&emsp;◦ " + escapeText(x))
        .join("") +
      '</div><div class="celltools">' +
      chip("편집 중") +
      go(originView, "완료", "quiet") +
      "</div>";
  }

  app.querySelectorAll(".lane").forEach((lane, i) => {
    lane.dataset.lane = i;
    lane.querySelectorAll(".kcard").forEach((card, j) => {
      card.draggable = true;
      card.dataset.card = j;
    });
  });
  updateFormat();
  requestAnimationFrame(drawMap);
}
app.onclick = (e) => {
  const target = e.target.closest("button");
  if (!target) return;
  if (target.dataset.go) {
    formStatus = "";
    let next = target.dataset.go;
    if (id === "noteedit" && next === "note") {
      const article = document.querySelector(".document");
      noteDraft = article.innerHTML;
    }
    if (next === "entry") {
      originView = id;
      let line = target.textContent;
      let found = false;
      records.forEach((row, i) =>
        row.forEach((items, j) =>
          items.forEach((t) => {
            if (line.includes(t)) {
              selectedRecord = { task: i, date: j, text: t };
              found = true;
            }
          }),
        ),
      );
      if (!found) {
        selectedRecord = { task: 0, date: 1, text: "로그인 흐름 점검" };
      }
    }
    if (id === "galaxy" && next === "universe") graphMode = true;
    if (id === "entry" && next === originView) {
      day = selectedRecord.date;
    }
    if (window.parent !== window) window.parent.postMessage({ scene: next }, "*");
    else location.hash = next;
    return;
  }
  if (target.dataset.count) {
    activityValue = target.dataset.count;
    render();
    return;
  }
  const key = target.dataset.action;
  if (!key) return;
  if (/^day\d$/.test(key)) day = +key.slice(3);
  if (/^cat\d$/.test(key)) category = +key.slice(3);
  if (/^lane\d$/.test(key)) section = +key.slice(4);
  if (/^node\d$/.test(key)) activeNode = +key.slice(4);
  if (key === "memoBand") memoOpen = !memoOpen;
  if (key === "hide") emptyHidden = !emptyHidden;
  if (key === "map" || key === "list") graphMode = key === "map";
  if (key === "editnote") editing = !editing;
  if (key === "togglelist") showList = !showList;
  if (key === "auto" || key === "manual") summaryEdit = key === "manual";
  if (key.startsWith("range")) range = key === "range0" ? "12주" : "연간";
  if (key === "demo") {
    target.closest(".form").querySelector("output").textContent =
      "검토용 시안입니다. 입력한 내용은 이 화면에서만 확인합니다.";
    return;
  }
  render();
};
app.ondragstart = (e) => {
  const card = e.target.closest("[data-card]");
  if (!card) return;
  dragCard = [+card.closest(".lane").dataset.lane, +card.dataset.card];
  e.dataTransfer.setData("text/plain", dragCard.join("/"));
};
app.ondragover = (e) => {
  if (dragCard && e.target.closest("[data-lane]")) e.preventDefault();
};
app.ondrop = (e) => {
  const lane = e.target.closest("[data-lane]");
  if (!lane || !dragCard) return;
  e.preventDefault();
  const [from, idx] = dragCard;
  const dest = +lane.dataset.lane;
  const before = e.target.closest("[data-card]");
  const at = before ? +before.dataset.card : laneCards[dest].length;
  const item = laneCards[from].splice(idx, 1)[0];
  laneCards[dest].splice(from === dest && idx < at ? at - 1 : at, 0, item);
  dragCard = null;
  render();
};
app.ondragend = () => {
  dragCard = null;
};
app.onchange = (e) => {
  if (e.target.id === "resourceFilter") {
    for (const row of app.querySelectorAll("#resources>.sectionhead"))
      row.hidden = e.target.value !== "전체" && !row.innerText.includes(e.target.value);
  }
  if (e.target.dataset.choice === "heat") {
    activityValue = e.target.value;
    render();
  }
  if (e.target.dataset.choice === "cat") {
    category = +e.target.value;
    render();
  }
  if (e.target.id === "exportFormat") updateFormat();
};
app.onpaste = (e) => {
  if (e.target.isContentEditable) {
    e.preventDefault();
    const sel = getSelection();
    if (sel.rangeCount) {
      const r = sel.getRangeAt(0);
      r.deleteContents();
      const n = document.createTextNode(e.clipboardData.getData("text/plain"));
      r.insertNode(n);
      sel.collapse(n, n.length);
    }
  }
};
app.oninput = (e) => {
  if (e.target.id !== "query") return;
  const rows = [...app.querySelectorAll("#results button")];
  rows.forEach((b) => (b.hidden = !b.textContent.includes(e.target.value.trim())));
  app.querySelector("#nothing").hidden = rows.some((b) => !b.hidden);
};
addEventListener("hashchange", render);
window.matchMedia("(max-width:639px)").addEventListener("change", render);
window.addEventListener("resize", drawMap);
render();
