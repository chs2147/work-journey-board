/* global document, URL, location, history, navigator */
import { progressData, progressStart, activityData } from "/assets/summary-data.js";
import { mountPanelResize } from "/assets/panel-resize.js";

function el(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function control(host, name, kind) {
  const label = el("label", name);
  const input = el(kind === "select" ? "select" : "input");
  if (kind !== "select") input.type = kind;
  label.append(input);
  host.append(label);
  return input;
}

export function mountProgressSummary(content, { download, date, today, space }) {
  const body = el("section");
  body.className = "progress-summary";
  const filters = el("div");
  filters.className = "progress-filters";
  const start = control(filters, "시작일", "date");
  const end = control(filters, "종료일", "date");
  const work = control(filters, "업무", "select");
  work.parentElement.className = "insight-single-work";
  const query = control(filters, "타임라인 검색", "search");
  query.maxLength = 100;
  query.autocomplete = "off";
  const multi = el("details");
  multi.className = "insight-multi";
  const multiLabel = el("summary", "업무 여러 개 선택");
  const workChecks = el("div");
  multi.append(multiLabel, workChecks);
  filters.append(multi);
  const footer = el("div");
  footer.className = "actions";
  const exportButton = el("button", "Markdown 다운로드");
  exportButton.type = "button";
  exportButton.className = "quiet";
  footer.append(exportButton);
  const results = el("div");
  results.className = "progress-results";
  const status = el("p");
  status.setAttribute("role", "status");
  let rows = [];
  let reports = [];
  let releaseActivityWidth;
  start.value = progressStart(date);
  end.value = date;
  const address = new URL(location.href);
  const selectedWorks = new Set(address.searchParams.getAll("work"));
  const collapsedMonths = new Map();
  const expandedMemos = new Set();
  const mapOptions = el("div");
  mapOptions.className = "insight-map-options";
  const mapUnit = control(mapOptions, "경과 지도 단위", "select");
  for (const [value, name] of [
    ["", "자동"],
    ["week", "주별"],
    ["month", "월별"],
  ]) {
    const option = el("option", name);
    option.value = value;
    mapUnit.append(option);
  }
  const wholeWork = control(mapOptions, "전체 업무 기간", "checkbox");
  wholeWork.checked = address.searchParams.get("map-range") === "whole";
  mapUnit.value = address.searchParams.get("map-unit") ?? "";
  let activity = address.searchParams.get("tab") === "activity",
    unit = address.searchParams.get("unit") === "week" ? "week" : "day",
    anchor = address.searchParams.get("period");
  if (!(unit === "day" ? /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/ : /^\d{4}$/).test(anchor ?? "")) anchor = null;
  const chooser = el("nav");
  chooser.id = "insight-work-list";
  chooser.className = "insight-work-list";
  chooser.setAttribute("aria-label", "인사이트 업무 선택");
  const main = el("div");
  main.className = "insight-main";
  const tabs = el("div");
  tabs.className = "insight-tabs";
  tabs.setAttribute("role", "group");
  tabs.setAttribute("aria-label", "인사이트 보기");
  const button = (parent, label, fn) => {
    const b = el("button", label);
    b.type = "button";
    b.className = "quiet";
    b.onclick = fn;
    parent.append(b);
    return b;
  };
  const timelineTab = button(tabs, "업무 타임라인", () => changeTab(false)),
    activityTab = button(tabs, "활동", () => changeTab(true));
  function changeTab(next) {
    activity = next;
    remember();
    show();
  }
  function remember() {
    const url = new URL(location.href);
    for (const [k, v] of [
      ["tab", activity ? "activity" : ""],
      ["unit", activity ? unit : ""],
      ["period", activity ? anchor : ""],
      ["from", start.value],
      ["to", end.value],
      ["map-unit", mapUnit.value],
      ["map-range", wholeWork.checked ? "whole" : ""],
    ]) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    url.searchParams.delete("work");
    for (const id of selectedWorks) url.searchParams.append("work", id);
    history.replaceState(history.state, "", url);
  }
  start.value = address.searchParams.get("from") || start.value;
  end.value = address.searchParams.get("to") || end.value;
  const link = (label, mode, day, key) => {
    const a = el("a", label);
    a.href = `/app/${space}/${mode}?date=${day}` + (key ? "&record=" + key : "");
    return a;
  };
  const copy = button(footer, "경과 복사", async () => {
    try {
      await navigator.clipboard.writeText(reports.map((r) => r.markdown).join("\n\n"));
      status.textContent = "복사했습니다.";
    } catch {
      status.textContent = "복사할 수 없습니다. Markdown 다운로드를 이용해 주세요.";
    }
  });
  main.append(tabs, filters, mapOptions, footer, status, results);
  body.append(chooser, main);
  content.replaceChildren(body);
  mountPanelResize(chooser, {
    key: "insight-work-list",
    label: "인사이트 업무 목록 너비 조절",
    property: "--insight-list-width",
    scope: body,
    direction: 1,
    minimum: 140,
    initial: 190,
    maximum: 360,
    media: "(min-width:1100px)",
    share: 0.4,
  });

  function show() {
    releaseActivityWidth?.();
    releaseActivityWidth = undefined;
    for (const b of chooser.querySelectorAll("button"))
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.work ? selectedWorks.has(b.dataset.work) : !selectedWorks.size),
      );
    for (const input of workChecks.querySelectorAll("input")) input.checked = selectedWorks.has(input.value);
    work.value = selectedWorks.size === 1 ? [...selectedWorks][0] : "";
    multiLabel.textContent =
      selectedWorks.size > 1 ? `업무 ${selectedWorks.size}개 선택` : "업무 여러 개 선택";
    timelineTab.setAttribute("aria-pressed", String(!activity));
    activityTab.setAttribute("aria-pressed", String(activity));
    start.parentElement.hidden =
      end.parentElement.hidden =
      query.parentElement.hidden =
      mapOptions.hidden =
      footer.hidden =
        activity;
    if (activity) return showActivity();
    const itemKeys = new Map(
      rows.filter((r) => r.table === "entry_item" && r.value).map((r) => [r.value.id, r.key]),
    );
    const from = start.value;
    const to = end.value;
    if (!from || !to || from > to || Number(to.slice(0, 4)) - Number(from.slice(0, 4)) > 10) {
      status.textContent = "시작일과 종료일을 10년 이내로 선택해 주세요.";
      results.replaceChildren();
      copy.disabled = exportButton.disabled = true;
      return;
    }
    reports = progressData(rows, {
      date: today,
      from,
      to,
      categoryIds: selectedWorks,
      wholeWork: wholeWork.checked,
      mapUnit: mapUnit.value,
    });
    copy.disabled = exportButton.disabled = !reports.length;
    status.textContent = reports.length ? "" : "표시할 업무 경과가 없습니다.";
    results.replaceChildren();
    const term = query.value.trim();
    const pattern = term ? new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi") : null;
    let matches = 0;
    for (const { id, name, timeline, counts, journey } of reports) {
      const relevantWeeks =
        pattern &&
        new Set(
          timeline
            .filter(
              ({ kind, items }) => kind === "week" && items.some(({ text }) => text.search(pattern) >= 0),
            )
            .map(({ weekId }) => weekId),
        );
      if (relevantWeeks && !relevantWeeks.size) continue;
      const section = el("section");
      const heading = el("h2", name);
      const stats = el(
        "p",
        `활성 ${counts.activeWeeks}주 · 기록 ${counts.recordedWeeks}주 · 항목 ${counts.items}개`,
      );
      stats.className = "record-meta";
      section.append(heading, stats);
      const map = el("nav");
      map.className = "insight-journey";
      map.setAttribute("aria-label", name + " 경과 지도");
      for (const cell of journey) {
        const a = link(cell.key, "week", cell.from);
        a.title = cell.days + "일 · " + cell.items + "개 기록";
        a.dataset.level = cell.level;
        if (cell.from <= to && cell.to >= from) a.dataset.insightRange = "";
        if (cell.current) a.setAttribute("aria-current", "date");
        map.append(a);
      }
      section.append(map);
      const mapTable = el("details");
      mapTable.append(el("summary", "경과 지도 표"));
      const values = el("table");
      values.setAttribute("aria-label", name + " 경과 지도 표");
      const headers = values.createTHead().insertRow();
      for (const text of ["기간", "기록 일수", "항목 수"]) headers.append(el("th", text));
      const mapRows = values.createTBody();
      for (const cell of journey) {
        const tr = mapRows.insertRow();
        tr.insertCell().append(link(cell.key, "week", cell.from));
        tr.insertCell().textContent = cell.days;
        tr.insertCell().textContent = cell.items;
      }
      mapTable.append(values);
      section.append(mapTable);
      const months = timeline.filter(({ kind }) => kind === "month").map(({ month }) => month);
      let group = section;
      for (const row of timeline) {
        if (row.kind === "month") {
          group = el("details");
          const key = id + ":" + row.month;
          group.className = "insight-month";
          group.append(el("summary", row.label));
          group.open = Boolean(pattern) || (collapsedMonths.get(key) ?? months.slice(-2).includes(row.month));
          group.addEventListener("toggle", () => {
            if (!pattern) collapsedMonths.set(key, group.open);
          });
          section.append(group);
          continue;
        }
        if (pattern && (row.kind !== "week" || !relevantWeeks.has(row.weekId))) continue;
        if (row.kind === "boundary") {
          group.append(el("p", row.date + " · " + { start: "시작", resume: "재개", end: "종료" }[row.type]));
        } else if (row.kind === "gap" || row.kind === "rest") {
          group.append(
            el("p", `${row.fromWeek} ~ ${row.toWeek} · ${row.kind === "rest" ? "쉬는 구간" : "기록 없음"}`),
          );
        } else {
          const week = el("details");
          week.open = true;
          week.append(el("summary", row.weekId + " · " + row.start + " ~ " + row.end));
          const list = el("ul");
          let lastDate;
          for (const item of row.items) {
            const value = el("li");
            if (lastDate !== item.date) {
              value.append(
                el(
                  "h4",
                  new Intl.DateTimeFormat("ko-KR", {
                    weekday: "short",
                    month: "numeric",
                    day: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(item.date + "T00:00:00Z")),
                ),
              );
              lastDate = item.date;
            }
            const original = link(item.text, "day", item.date, itemKeys.get(item.id));
            if (pattern && item.text.search(pattern) >= 0) {
              original.replaceChildren();
              let offset = 0;
              for (const match of item.text.matchAll(pattern)) {
                original.append(item.text.slice(offset, match.index), el("mark", match[0]));
                offset = match.index + match[0].length;
              }
              original.append(item.text.slice(offset));
              matches++;
            }
            value.append(original);
            if (item.doneAt) value.append(el("small", "　완료 " + item.doneAt.slice(0, 10)));
            if (item.memos.length) {
              const memo = el("details");
              memo.className = "insight-linked-memos";
              memo.open = expandedMemos.has(item.id);
              memo.append(el("summary", `연결된 메모 ${item.memos.length}개`));
              for (const text of item.memos) memo.append(el("p", text));
              memo.addEventListener("toggle", () => {
                if (!memo.isConnected) return;
                if (memo.open) expandedMemos.add(item.id);
                else expandedMemos.delete(item.id);
              });
              value.append(memo);
            }
            if (item.depth) value.className = "progress-child";
            list.append(value);
          }
          week.append(list);
          group.append(week);
        }
      }
      if (pattern)
        for (const month of section.querySelectorAll(".insight-month"))
          if (!month.querySelector("details")) month.remove();
      results.append(section);
    }
    if (pattern)
      status.textContent = matches ? `검색 결과 ${matches}건` : "타임라인에서 검색 결과를 찾지 못했습니다.";
  }

  function showActivity() {
    results.replaceChildren();
    status.textContent = "";
    const { range, columns, grid, names } = activityData(rows, today, unit, anchor, undefined, selectedWorks);
    const controls = el("div");
    controls.className = "insight-period";
    for (const [u, label] of [
      ["day", "12주 · 일별"],
      ["week", "연간 · 주별"],
    ]) {
      button(controls, label, () => {
        unit = u;
        anchor = null;
        remember();
        show();
      }).setAttribute("aria-pressed", String(unit === u));
    }
    button(controls, "이전 기간", () => {
      anchor = range.prev;
      remember();
      show();
    }).disabled = !range.prev;
    controls.append(el("span", range.label));
    button(controls, "다음 기간", () => {
      anchor = range.next;
      remember();
      show();
    }).disabled = !range.next;
    const wrap = el("div");
    wrap.className = "heat-scroll";
    const table = el("table");
    table.className = "heat-grid";
    table.style.setProperty("--heat-columns", columns.length);
    table.setAttribute("aria-label", "업무별 기록 밀도");
    const head = table.createTHead().insertRow();
    const labelColumn = el("th", "업무");
    labelColumn.id = "activity-name-column";
    head.append(labelColumn);
    let prev, group;
    for (const col of columns) {
      if (col.month !== prev) {
        group = el("th", col.month.slice(5) + "월");
        head.append(group);
        prev = col.month;
      } else group.colSpan++;
    }
    const tbody = table.createTBody(),
      output = el("p");
    output.setAttribute("role", "status");
    const alt = el("details");
    alt.className = "insight-fallback";
    alt.append(el("summary", "기록이 있는 날짜 목록"));
    let count = 0;
    let tabStop;
    const allCells = grid.map((row) => {
      const tr = tbody.insertRow(),
        name = names.get(row.categoryId) ?? "전체 업무";
      const rowName = el("th", name);
      rowName.scope = "row";
      rowName.append(el("small", "기록 " + row.recordedDays + "일"));
      tr.append(rowName);
      return row.cells.map((cell, i) => {
        const col = columns[i],
          leave = {
            leave: "연차",
            half_am: "오전 반차",
            half_pm: "오후 반차",
            holiday: "공휴일",
            other: "휴가",
          }[col.mark],
          state = cell.future ? "예정" : cell.outside ? "업무 기간 밖" : leave,
          label = [name, col.key, `본 항목 ${cell.mains}개 · 세부 ${cell.subs}개`, state]
            .filter(Boolean)
            .join(" · ");
        const b = button(tr.insertCell(), "", () =>
          output.replaceChildren(link(label, unit === "day" ? "day" : "week", col.from)),
        );
        b.className = "heat-dot";
        b.dataset.level = cell.level;
        if (cell.future || cell.outside) b.dataset.unavailable = "";
        if (leave) b.dataset.leave = "";
        if (col.current) b.setAttribute("aria-current", "date");
        b.title = label;
        b.setAttribute("aria-label", label);
        b.tabIndex = -1;
        tabStop ??= b;
        if (cell.mains + cell.subs && row.categoryId) {
          alt.append(link(label, unit === "day" ? "day" : "week", col.from));
          count++;
        }
        return b;
      });
    });
    if (tabStop) tabStop.tabIndex = 0;
    table.addEventListener("focusin", (event) => {
      if (!event.target.matches(".heat-dot")) return;
      if (tabStop) tabStop.tabIndex = -1;
      tabStop = event.target;
      tabStop.tabIndex = 0;
    });
    table.addEventListener("keydown", (event) => {
      if (!event.target.matches(".heat-dot") || event.altKey || event.ctrlKey || event.metaKey) return;
      const cell = event.target.parentElement;
      const row = cell.parentElement.sectionRowIndex;
      const col = cell.cellIndex - 1;
      const next = {
        ArrowLeft: [row, col - 1],
        ArrowRight: [row, col + 1],
        ArrowUp: [row - 1, col],
        ArrowDown: [row + 1, col],
        Home: [row, 0],
        End: [row, columns.length - 1],
      }[event.key];
      if (!next) return;
      event.preventDefault();
      allCells[next[0]]?.[next[1]]?.focus();
    });
    if (!count) alt.append(el("p", "이 기간에 기록이 없습니다."));
    wrap.append(table);
    results.append(controls, wrap, output, alt);
    releaseActivityWidth = mountPanelResize(labelColumn, {
      key: "activity-name-column",
      label: "활동 업무 이름 열 너비 조절",
      property: "--activity-name-width",
      scope: wrap,
      direction: 1,
      minimum: 84,
      initial: 136,
      maximum: 300,
      media: "(min-width:640px)",
      share: 0.45,
    });
  }
  for (const input of [start, end, work, mapUnit, wholeWork])
    input.addEventListener("change", () => {
      if (input === work) {
        selectedWorks.clear();
        if (work.value) selectedWorks.add(work.value);
      }
      remember();
      show();
    });
  query.addEventListener("input", (event) => {
    if (!event.isComposing) show();
  });
  query.addEventListener("compositionend", show);
  exportButton.addEventListener("click", () => {
    const markdown = reports.map((item) => item.markdown.trimEnd()).join("\n\n---\n\n") + "\n";
    download(markdown, `업무별-진행경과_${start.value}_${end.value}.md`);
  });
  return {
    update(records) {
      rows = records;
      workChecks.replaceChildren();
      work.replaceChildren();
      const all = el("option", "전체 업무");
      all.value = "";
      work.append(all);
      for (const { value } of records
        .filter(({ table, value }) => table === "category" && value)
        .sort((a, b) => a.value.sort_order - b.value.sort_order)) {
        if (!value) continue;
        const item = el("option", value.name);
        item.value = value.id;
        work.append(item);
        const toggle = control(workChecks, value.name, "checkbox");
        toggle.value = value.id;
        toggle.onchange = () => {
          if (toggle.checked) selectedWorks.add(toggle.value);
          else selectedWorks.delete(toggle.value);
          remember();
          show();
        };
      }
      for (const previous of chooser.querySelectorAll("button")) previous.remove();
      for (const option of work.options) {
        const select = button(chooser, option.textContent, () => {
          selectedWorks.clear();
          if (option.value) selectedWorks.add(option.value);
          remember();
          show();
        });
        select.dataset.work = option.value;
      }
      const available = new Set([...work.options].map(({ value }) => value).filter(Boolean));
      for (const id of selectedWorks) if (!available.has(id)) selectedWorks.delete(id);
      show();
    },
  };
}
