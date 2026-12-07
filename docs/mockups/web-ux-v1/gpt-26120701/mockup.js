/* global window, document, location, ResizeObserver, requestAnimationFrame, cancelAnimationFrame, matchMedia */
const { palette, iconOptions, workspaceSprite, icons } = window.mockupData;
const find = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const safe = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character],
  );
const icon = (key) =>
  `<svg class="line-icon" viewBox="0 0 16 16" aria-hidden="true">${icons[key] ?? icons.tune}</svg>`;
const glyph = (key) =>
  `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><use href="#${key}"></use></svg>`;
find("#workspace-symbols").innerHTML = workspaceSprite;
for (const node of all("[data-inline-icon]"))
  node.insertAdjacentHTML("afterbegin", icon(node.dataset.inlineIcon));
for (const node of all("[data-work-icon]")) node.innerHTML = glyph(node.dataset.workIcon);
for (const [key, colors] of Object.entries(palette)) {
  document.documentElement.style.setProperty(`--cat-${key}-light`, colors.light);
  document.documentElement.style.setProperty(`--cat-${key}-dark`, colors.dark);
}

const board = [
  { key: "launch", name: "출시 준비", color: "c1", tags: ["웹", "릴리스", "검토", "공유"] },
  { key: "quality", name: "품질 점검", color: "c3", tags: ["QA", "모바일"] },
  { key: "roadmap", name: "기획 및 정리", color: "c7", tags: ["기획"] },
];
const calendar = ["월", "화", "수", "목", "금", "토", "일"];
const records = {
  7: { launch: [{ text: "배포 일정 업데이트" }], quality: [{ text: "테스트 범위 확인" }] },
  8: { roadmap: [{ text: "다음 주 회의 의제 정리" }] },
  9: { launch: [{ text: "미리보기 빌드 검토" }] },
  10: {
    launch: [
      { text: "배포 체크리스트 업데이트" },
      { text: "Preview에서 로그인 화면 확인", depth: 1 },
      { text: "릴리스 노트 초안 정리" },
    ],
    quality: [{ text: "320px 화면에서 터치 영역 확인" }, { text: "가로 모드에서 요일 버튼 확인", depth: 1 }],
    roadmap: [{ text: "검토 의견 다음 주 계획에 반영" }],
  },
  11: { quality: [{ text: "웹·데스크탑 동기화 확인" }] },
};
const leaveMarks = new Map();
let date = 10;
let boardView = "day";
function dateLabel(number) {
  return `12월 ${number}일 ${calendar[number - 7]}요일`;
}
function dateButtons() {
  return calendar
    .map((name, index) => {
      const day = 7 + index;
      const mark = leaveMarks.get(day);
      return `<button type="button" class="day-tile" data-date="${day}" aria-pressed="${date === day}" aria-label="${dateLabel(day)}${mark ? " · " + safe(mark) : ""}"><span>${name}</span><strong>${day}</strong>${day === 7 ? "<small>오늘</small>" : mark ? `<small>${safe(mark)}</small>` : ""}</button>`;
    })
    .join("");
}
function tags(work) {
  return `<div class="tags"><span class="tag-items">${work.tags
    .slice(0, 2)
    .map((tag) => `<span class="tag">${safe(tag)}</span>`)
    .join(
      "",
    )}</span>${work.tags.length > 2 ? `<button type="button" class="tag-more" data-extra="${work.key}" aria-expanded="false" aria-label="${safe(work.name)} 태그 더 보기">+${work.tags.length - 2}</button>` : ""}</div>`;
}
function cards(items = []) {
  if (!items.length) return '<span class="muted">—</span>';
  return `<ul class="records">${items.map(({ text, depth }) => `<li class="${depth ? "subrecord" : ""}">${safe(text)}</li>`).join("")}</ul>`;
}
function renderBoard(focusDate) {
  for (const label of ["#date-title", "#entry-date", "#leave-date"])
    find(label).textContent = dateLabel(date);
  const weekly = boardView === "week";
  find("#board").dataset.view = boardView;
  find("#dates").innerHTML = dateButtons();
  find("#board-content").innerHTML = weekly
    ? `<div class="week-table-wrap"><table><thead><tr><th scope="col">업무</th><th colspan="7" scope="colgroup"><div class="week-date-tiles">${dateButtons()}</div></th></tr></thead><tbody>${board.map((work) => `<tr data-color="${work.color}"><th class="stripe" scope="row"><strong>${safe(work.name)}</strong>${tags(work)}</th>${calendar.map((_, index) => `<td${date === index + 7 ? ' class="picked-date"' : ""}>${cards(records[index + 7]?.[work.key])}</td>`).join("")}</tr>`).join("")}</tbody></table></div><div class="work-list compact-week">${dayCards()}</div>`
    : `<div class="work-list">${dayCards()}</div>`;
  if (focusDate)
    all(`[data-date="${date}"]`)
      .find((button) => button.getClientRects().length)
      ?.focus();
}
function dayCards() {
  return board
    .map(
      (work) =>
        `<section class="panel work-card stripe" data-color="${work.color}"><header><h3>${safe(work.name)}</h3>${tags(work)}</header>${cards(records[date]?.[work.key])}</section>`,
    )
    .join("");
}
find("#board").addEventListener("click", (event) => {
  const day = event.target.closest("[data-date]");
  const mode = event.target.closest("[data-board-view]");
  const extra = event.target.closest("[data-extra]");
  if (day || event.target.closest("#jump-today")) {
    date = day ? Number(day.dataset.date) : 7;
    renderBoard(Boolean(day));
  }
  if (mode) {
    boardView = mode.dataset.boardView;
    for (const button of all("[data-board-view]"))
      button.setAttribute("aria-pressed", String(button === mode));
    renderBoard();
  }
  if (extra) {
    const { tags: names, name } = board.find(({ key }) => key === extra.dataset.extra);
    const expanded = extra.getAttribute("aria-expanded") === "true";
    find(".tag-items", extra.parentElement).innerHTML = names
      .slice(0, expanded ? 2 : names.length)
      .map((tag) => `<span class="tag">${safe(tag)}</span>`)
      .join("");
    extra.textContent = expanded ? `+${names.length - 2}` : "접기";
    extra.setAttribute("aria-label", `${name} 태그 ${expanded ? "더 보기" : "접기"}`);
    extra.setAttribute("aria-expanded", String(!expanded));
  }
});

function palettes(selected, group) {
  return Object.entries(palette)
    .map(
      ([key, color]) =>
        `<label class="color-chip" data-color="${key}" title="${color.name}"><input type="radio" name="${group}" value="${key}" aria-label="${color.name}" ${key === selected ? "checked" : ""}><span>${icon("check")}</span></label>`,
    )
    .join("");
}
const workDialog = find("#work-dialog");
find('[data-palette="work"]').innerHTML = palettes(board[0].color, "work-color");
workDialog.querySelector("form").addEventListener("submit", () => {
  board[0].name = find("#work-name").value.trim() || board[0].name;
  board[0].color = find('input[name="work-color"]:checked').value;
  find('#entry-work option[value="launch"]').textContent = board[0].name;
  renderBoard();
});
const leaveDialog = find("#leave-dialog");
leaveDialog.querySelector("form").addEventListener("submit", () => {
  const { value } = find("select", leaveDialog);
  if (value === "표시 없음") leaveMarks.delete(date);
  else leaveMarks.set(date, value);
  renderBoard();
});

let entryGroupCount = 0;
function addChild(group, value = "", focus = true) {
  const container = find(".children", group);
  const label = document.createElement("label");
  label.className = "field";
  label.innerHTML =
    '<span>세부 항목</span><textarea rows="1" maxlength="2000" placeholder="세부 항목"></textarea>';
  find("textarea", label).value = value;
  container.append(label);
  if (focus) find("textarea", label).focus();
}
function addParent(parentValue = "", childValue = "", focus = true) {
  const group = document.createElement("fieldset");
  const id = ++entryGroupCount;
  group.className = "entry-group";
  group.innerHTML = `<label class="field" for="parent-${id}"><span>본 항목 <small>1단계</small></span><textarea id="parent-${id}" rows="2" maxlength="2000" placeholder="본 항목" required></textarea></label><div class="children" aria-label="2단계 세부 항목"></div><button type="button" class="add-child">${icon("plus")} 세부 항목 추가</button>`;
  find("textarea", group).value = parentValue;
  find(".add-child", group).addEventListener("click", () => addChild(group));
  find("#entry-sections").append(group);
  if (childValue) addChild(group, childValue, false);
  if (focus) find("textarea", group).focus();
}
addParent("출시 검토 결과 정리", "검토 의견 공유", false);
find("#add-parent").addEventListener("click", () => addParent());
find("#entry-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const destination = find("#entry-work").value;
  const entries = all("textarea", event.target).flatMap((field) =>
    field.value
      .split("\n")
      .map((text) => ({ text: text.trim(), depth: field.closest(".children") ? 1 : 0 }))
      .filter(({ text }) => text),
  );
  records[date] ??= {};
  records[date][destination] ??= [];
  records[date][destination].push(...entries);
  renderBoard();
  find("#entry-dialog").close();
});
for (const button of all("[data-open]"))
  button.addEventListener("click", () => {
    const dialog = find(`#${button.dataset.open}-dialog`);
    if (dialog === leaveDialog) find("select", dialog).value = leaveMarks.get(date) || "표시 없음";
    dialog.showModal();
  });
for (const button of all("[data-close]"))
  button.addEventListener("click", () => button.closest("dialog").close());

const otp = find("#otp");
otp.innerHTML = [0, 1]
  .map(
    (group) =>
      `<div class="otp-group">${Array.from({ length: 4 }, (_, index) => `<input type="text" inputmode="numeric" pattern="[0-9]" autocomplete="${group === 0 && index === 0 ? "one-time-code" : "off"}" aria-label="인증번호 ${group * 4 + index + 1}번째 자리" value="${"04281763"[group * 4 + index]}">`).join("")}</div>`,
  )
  .join("");
const digits = all("input", otp);
function fillOtp(value, start) {
  const numbers = value.replace(/\D/g, "").split("");
  if (numbers.length >= 8) start = 0;
  for (const [index, digit] of numbers.slice(0, 8 - start).entries()) digits[start + index].value = digit;
  digits[Math.min(7, start + numbers.length)].focus();
}
for (const [index, digit] of digits.entries()) {
  digit.addEventListener("input", () => {
    const value = digit.value;
    digit.value = "";
    if (value) fillOtp(value, index);
  });
  digit.addEventListener("focus", () => digit.select());
  digit.addEventListener("paste", (event) => {
    event.preventDefault();
    fillOtp(event.clipboardData.getData("text"), index);
  });
  digit.addEventListener("keydown", (event) => {
    if (index && event.key === "Backspace" && !digit.value) digits[index - 1].focus();
  });
}
find("#demo-login").addEventListener("submit", (event) => {
  event.preventDefault();
  find("#login-status").textContent = "시안에서는 인증번호를 전송하지 않습니다.";
});

let ordering = false;
let spaces = [
  { id: "product", name: "제품 운영", icon: "briefcase", color: "c1" },
  { id: "plan", name: "기획 리서치", icon: "bulb", color: "c7" },
  { id: "personal", name: "개인 기록", icon: "notebook", color: "c3" },
];
let activeSpaceId = "product";
let activeAppearance = "appearance";
function renderSpaces() {
  const button = find("#toggle-order");
  button.setAttribute("aria-pressed", String(ordering));
  button.innerHTML = `${icon(ordering ? "check" : "tune")} ${ordering ? "순서 저장" : "목록 순서"}`;
  find("#space-list").innerHTML = spaces
    .map(
      (space, index) =>
        `<li data-color="${space.color}"><span class="workspace-mark">${glyph(space.icon)}</span><a class="space-name" href="#board">${safe(space.name)}</a><div class="space-tools">${
          ordering
            ? [
                [-1, "up", "위로"],
                [1, "down", "아래로"],
              ]
                .map(
                  ([offset, key, text]) =>
                    `<button type="button" class="icon-only" data-move="${offset}" data-item="${space.id}" aria-label="${safe(space.name)} ${text} 이동" ${index + offset < 0 || index + offset >= spaces.length ? "disabled" : ""}>${icon(key)}</button>`,
                )
                .join("")
            : `<a class="button quiet" href="#appearance" data-space="${space.id}" aria-label="${safe(space.name)} 워크스페이스 설정">${icon("tune")} 설정</a>`
        }</div></li>`,
    )
    .join("");
}
find("#toggle-order").addEventListener("click", () => {
  ordering = !ordering;
  renderSpaces();
});
find("#space-list").addEventListener("click", (event) => {
  const control = event.target.closest("[data-move]");
  const settings = event.target.closest("[data-space]");
  if (settings) activeSpaceId = settings.dataset.space;
  if (!control) return;
  const { item, move } = control.dataset;
  const index = spaces.findIndex(({ id }) => id === item);
  const next = index + Number(move);
  [spaces[index], spaces[next]] = [spaces[next], spaces[index]];
  renderSpaces();
  (
    find(`[data-item="${item}"][data-move="${move}"]:enabled`) || find(`[data-item="${item}"]:enabled`)
  ).focus();
  find("#order-status").textContent = `${spaces[next].name}, ${next + 1}번째로 이동했습니다.`;
});
function seedAppearance(isNew) {
  const space = isNew
    ? { name: "", color: "c1", icon: "briefcase" }
    : (spaces.find(({ id }) => id === activeSpaceId) ?? spaces[0]);
  find("#appearance-title").textContent = isNew ? "신규 워크스페이스" : "워크스페이스 설정";
  find("#appearance-submit").textContent = isNew ? "만들기" : "저장";
  find("#appearance-name").value = space.name;
  find("#appearance-status").textContent = "";
  find('[data-palette="workspace"]').innerHTML = palettes(space.color, "workspace-color");
  find("#glyph-grid").innerHTML = iconOptions
    .map(
      ([key, name]) =>
        `<label class="glyph-chip" title="${name}"><input type="radio" name="workspace-icon" value="${key}" aria-label="${name}" ${key === space.icon ? "checked" : ""}><span>${glyph(key)}</span></label>`,
    )
    .join("");
  updateAppearance();
}
function updateAppearance() {
  find("#appearance-name-preview").textContent = find("#appearance-name").value.trim() || "워크스페이스";
  const mark = find("#appearance-mark");
  mark.dataset.color = find('input[name="workspace-color"]:checked').value;
  mark.innerHTML = glyph(find('input[name="workspace-icon"]:checked').value);
}
find("#appearance-form").addEventListener("input", updateAppearance);
find("#appearance-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const look = {
    name: find("#appearance-name").value.trim(),
    color: find('input[name="workspace-color"]:checked').value,
    icon: find('input[name="workspace-icon"]:checked').value,
  };
  if (!look.name) return;
  if (activeAppearance === "new-space") {
    spaces.push({ id: `sample-${spaces.length}`, ...look });
    location.hash = "spaces";
  } else {
    spaces = spaces.map((space) => (space.id === activeSpaceId ? { ...space, ...look } : space));
    find("#appearance-status").textContent = "외형을 저장했습니다.";
  }
});
const thumbnail = (kind) =>
  `<span class="thumbnail thumb-${kind}" aria-hidden="true"><span class="thumb-top"></span><span class="thumb-main"><span class="thumb-rail"></span><span class="thumb-cells">${"<i></i>".repeat(6)}</span></span></span>`;
function optionCards(host, group, options, first) {
  find(host).innerHTML = options
    .map(
      ([key, text]) =>
        `<label class="option-card"><input type="radio" name="${group}" value="${key}" ${key === first ? "checked" : ""}>${thumbnail(key)}<strong>${text}</strong></label>`,
    )
    .join("");
}
optionCards(
  "#theme-options",
  "theme",
  [
    ["signature", "시그니처"],
    ["light", "라이트"],
    ["dark", "다크"],
    ["system", "시스템 설정"],
  ],
  "signature",
);
optionCards(
  "#start-options",
  "start",
  [
    ["day", "오늘"],
    ["week", "주간"],
    ["kanban", "칸반"],
  ],
  "day",
);
find("#theme-options").addEventListener("change", (event) => {
  const theme = event.target.value;
  document.documentElement.dataset.theme =
    theme === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme;
});

const graph = [
  {
    name: "출시 준비",
    kind: "업무",
    color: "#86b5fb",
    x: -0.17,
    y: -0.05,
    z: 0.08,
    detail: "배포 체크리스트 및 회의 기록과 연결되어 있습니다.",
  },
  {
    name: "배포 체크리스트",
    kind: "Cabi.NET",
    color: "#84d1b3",
    x: -0.52,
    y: -0.43,
    z: -0.38,
    detail: "출시 준비에서 참조한 배포 자료입니다.",
  },
  {
    name: "릴리스 노트",
    kind: "기록",
    color: "#d4b0fb",
    x: -0.61,
    y: 0.31,
    z: 0.26,
    detail: "출시 준비에 포함된 업무 기록입니다.",
  },
  {
    name: "검토 회의",
    kind: "기록",
    color: "#e7bb87",
    x: 0.2,
    y: -0.46,
    z: 0.2,
    detail: "출시 검토 의견을 남긴 업무 기록입니다.",
  },
  {
    name: "품질 점검",
    kind: "업무",
    color: "#84d1b3",
    x: 0.51,
    y: 0.01,
    z: -0.16,
    detail: "모바일 터치 점검과 연결된 업무입니다.",
  },
  {
    name: "모바일 점검",
    kind: "기록",
    color: "#e7bb87",
    x: 0.61,
    y: 0.5,
    z: 0.28,
    detail: "작은 화면의 조작을 점검한 기록입니다.",
  },
  {
    name: "다음 주 계획",
    kind: "업무",
    color: "#d4b0fb",
    x: 0.11,
    y: 0.53,
    z: -0.3,
    detail: "릴리스 피드백을 반영한 업무입니다.",
  },
];
const edges = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [2, 6],
  [3, 4],
  [4, 5],
  [5, 6],
];
const map = find("#universe-map");
const canvas = find("#stars");
const ctx = canvas.getContext("2d");
const rotation = find("#rotate");
const motionStyle = find("#motion-style");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let mode = "galaxy";
let dim = "2d";
let selected = 0;
let rotating = false;
let angle = 0.15;
let rotationPhase = 0;
let frame = 0;
let dragging;
const starPattern = Array.from({ length: 175 }, (_, i) => [
  ((i * 137) % 751) / 751,
  ((i * 293 + 17) % 797) / 797,
  i % 13 === 0 ? 1.35 : 0.65,
]);
find("#nodes").innerHTML = graph
  .map(
    (node, i) =>
      `<button type="button" class="graph-node" data-node="${i}"><i></i><span>${node.name}</span></button>`,
  )
  .join("");
find("#universe-list").innerHTML = graph
  .map(
    (node, i) =>
      `<li><button type="button" data-node="${i}"><strong>${node.name}</strong><small>${node.kind}</small></button></li>`,
  )
  .join("");
function visibleNodes() {
  return mode === "galaxy"
    ? new Set(graph.keys())
    : new Set([selected, ...edges.filter((edge) => edge.includes(selected)).flat()]);
}
function drawMap() {
  const { width, height } = map.getBoundingClientRect();
  if (!width || !height) return;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  for (const [x, y, radius] of starPattern) {
    ctx.fillStyle = radius > 1 ? "#b2bfeb6a" : "#c1cfeb38";
    ctx.beginPath();
    ctx.arc(width * x, height * y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  const active = visibleNodes();
  const points = graph.map((node, i) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = dim === "3d" ? node.x * cos + node.z * sin : node.x;
    const z = dim === "3d" ? 1 + (node.z * cos - node.x * sin) * 0.24 : 1;
    const point = [width / 2 + width * 0.54 * x * z, height / 2 + height * 0.69 * node.y * z];
    const button = find(`.graph-node[data-node="${i}"]`);
    button.hidden = !active.has(i);
    button.setAttribute("aria-pressed", String(selected === i));
    button.style.setProperty("--node-color", node.color);
    button.style.left = point[0] + "px";
    button.style.top = point[1] + "px";
    button.style.setProperty("--dot-scale", z.toFixed(2));
    return point;
  });
  for (const [start, end] of edges) {
    if (!active.has(start) || !active.has(end)) continue;
    ctx.strokeStyle = [start, end].includes(selected) ? "#a2bdf3a6" : "#7084b26e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(...points[start]);
    ctx.lineTo(...points[end]);
    ctx.stroke();
  }
}
function updateMap() {
  cancelAnimationFrame(frame);
  const ticking =
    dim === "3d" && rotating && !reduced.matches && !map.hidden && location.hash === "#universe";
  rotation.disabled = dim === "2d" || reduced.matches || map.hidden;
  motionStyle.disabled = rotation.disabled;
  rotation.setAttribute("aria-pressed", String(ticking));
  rotation.textContent = ticking ? "회전 중지" : "자동 회전";
  function tick() {
    rotationPhase += 0.012;
    angle = motionStyle.value === "orbit" ? angle + 0.006 : 0.15 + Math.sin(rotationPhase) * 0.31;
    drawMap();
    frame = requestAnimationFrame(tick);
  }
  if (ticking) frame = requestAnimationFrame(tick);
  else drawMap();
}
for (const group of ["mode", "dim"])
  find(`#u-${group}`).addEventListener("click", (event) => {
    const control = event.target.closest("button");
    if (!control) return;
    if (group === "mode") mode = control.dataset.mode;
    else {
      dim = control.dataset.dim;
      rotating = false;
    }
    for (const button of all("button", event.currentTarget))
      button.setAttribute("aria-pressed", String(control === button));
    updateMap();
  });
find("#universe").addEventListener("click", (event) => {
  const node = event.target.closest("[data-node]");
  if (!node) return;
  selected = Number(node.dataset.node);
  find("#universe-title").textContent = graph[selected].name;
  find("#universe-kind").textContent = graph[selected].kind;
  find("#universe-detail").textContent = graph[selected].detail;
  find("#universe-dialog-title").textContent = graph[selected].name;
  find("#universe-dialog-kind").textContent = graph[selected].kind;
  find("#universe-dialog-detail").textContent = graph[selected].detail;
  for (const button of all("#universe-list button"))
    button.setAttribute("aria-pressed", String(Number(button.dataset.node) === selected));
  drawMap();
});
rotation.addEventListener("click", () => {
  rotating = !rotating;
  updateMap();
});
motionStyle.addEventListener("change", updateMap);
const universeDialog = find("#universe-detail-dialog");
universeDialog.addEventListener("close", updateMap);
find("#open-universe-detail").addEventListener("click", () => {
  rotating = false;
  updateMap();
});
find("#universe-original").addEventListener("click", () => universeDialog.close());
find("#list-view").addEventListener("click", (event) => {
  map.hidden = !map.hidden;
  find("#universe-list").hidden = !map.hidden;
  rotating = false;
  event.target.textContent = map.hidden ? "지도" : "목록";
  event.target.setAttribute("aria-pressed", String(map.hidden));
  updateMap();
});
map.addEventListener("pointerdown", (event) => {
  if (dim !== "3d" || event.target.closest("[data-node]")) return;
  dragging = { x: event.clientX, angle };
  map.setPointerCapture(event.pointerId);
  rotating = false;
  updateMap();
});
map.addEventListener("pointermove", (event) => {
  if (dragging) {
    angle = dragging.angle + (event.clientX - dragging.x) * 0.01;
    drawMap();
  }
});
for (const type of ["pointerup", "pointercancel"])
  map.addEventListener(type, () => {
    dragging = undefined;
  });
new ResizeObserver(drawMap).observe(map);
reduced.addEventListener("change", updateMap);

function renderScene() {
  const name = location.hash.slice(1) || "board";
  const key = name === "new-space" ? "appearance" : name;
  const scene = find(
    '.scene[id="' +
      (["board", "login", "spaces", "appearance", "preferences", "universe", "cabinet"].includes(key)
        ? key
        : "board") +
      '"]',
  );
  for (const section of all(".scene")) section.hidden = section !== scene;
  for (const link of all(".review-nav a")) {
    if (link.hash === "#" + scene.id) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (scene.id === "appearance") {
    activeAppearance = name;
    seedAppearance(name === "new-space");
  }
  if (scene.id === "spaces") renderSpaces();
  if (scene.id === "login") {
    digits[3].focus({ preventScroll: true });
    digits[3].setSelectionRange(1, 1);
  }
  window.scrollTo(0, 0);
  updateMap();
}
window.addEventListener("hashchange", renderScene);
renderBoard();
renderScene();
