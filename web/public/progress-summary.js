/* global document, URL, location, history, navigator */
import { progressData, progressStart, activityData } from "/assets/summary-data.js";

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
  start.value = progressStart(date);
  end.value = date;
  const address = new URL(location.href);
  let activity = address.searchParams.get("tab") === "activity",
    unit = address.searchParams.get("unit") === "week" ? "week" : "day",
    anchor = address.searchParams.get("period");
  if (!(unit === "day" ? /^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/ : /^\d{4}$/).test(anchor ?? "")) anchor = null;
  const chooser = el("nav");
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
      ["work", work.value],
      ["from", start.value],
      ["to", end.value],
    ]) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    history.replaceState(history.state, "", url);
  }
  start.value = address.searchParams.get("from") || start.value;
  end.value = address.searchParams.get("to") || end.value;
  let initialWork = address.searchParams.get("work");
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
  main.append(tabs, filters, footer, status, results);
  body.append(chooser, main);
  content.replaceChildren(body);

  function show() {
    for (const b of chooser.children) b.setAttribute("aria-pressed", String(b.dataset.work === work.value));
    timelineTab.setAttribute("aria-pressed", String(!activity));
    activityTab.setAttribute("aria-pressed", String(activity));
    start.parentElement.hidden = end.parentElement.hidden = footer.hidden = activity;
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
    reports = progressData(rows, { date: today, from, to, categoryId: work.value });
    copy.disabled = exportButton.disabled = !reports.length;
    status.textContent = reports.length ? "" : "표시할 업무 경과가 없습니다.";
    results.replaceChildren();
    for (const { name, timeline, counts, journey } of reports) {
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
        map.append(a);
      }
      section.append(map);
      for (const row of timeline) {
        if (row.kind === "month") {
          const month = el("h3", row.label);
          month.className = "insight-month";
          section.append(month);
          continue;
        }
        if (row.kind === "boundary") {
          section.append(
            el("p", row.date + " · " + { start: "시작", resume: "재개", end: "종료" }[row.type]),
          );
        } else if (row.kind === "gap" || row.kind === "rest") {
          section.append(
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
            value.append(link(item.text, "day", item.date, itemKeys.get(item.id)));
            if (item.doneAt) value.append(el("small", "　완료 " + item.doneAt.slice(0, 10)));
            if (item.depth) value.className = "progress-child";
            list.append(value);
          }
          week.append(list);
          section.append(week);
        }
      }
      results.append(section);
    }
  }

  function showActivity() {
    results.replaceChildren();
    status.textContent = "";
    const { range, columns, grid, names } = activityData(rows, today, unit, anchor, work.value);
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
    table.setAttribute("aria-label", "업무별 기록 밀도");
    const head = table.createTHead().insertRow();
    head.append(el("th", "업무"));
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
    for (const row of grid) {
      const tr = tbody.insertRow(),
        name = names.get(row.categoryId) ?? "전체 업무";
      tr.append(el("th", name));
      for (const [i, cell] of row.cells.entries()) {
        const col = columns[i],
          label = name + " · " + col.key + " · 본 항목 " + cell.mains + "개 · 세부 " + cell.subs + "개";
        const b = button(tr.insertCell(), "", () =>
          output.replaceChildren(link(label, unit === "day" ? "day" : "week", col.from)),
        );
        b.className = "heat-dot";
        b.dataset.level = cell.level;
        b.title = label;
        b.setAttribute("aria-label", label);
        if (cell.mains + cell.subs && row.categoryId) {
          alt.append(link(label, unit === "day" ? "day" : "week", col.from));
          count++;
        }
      }
    }
    if (!count) alt.append(el("p", "이 기간에 기록이 없습니다."));
    wrap.append(table);
    results.append(controls, wrap, output, alt);
  }
  for (const input of [start, end, work])
    input.addEventListener("change", () => {
      remember();
      show();
    });
  exportButton.addEventListener("click", () => {
    const markdown = reports.map((item) => item.markdown.trimEnd()).join("\n\n---\n\n") + "\n";
    download(markdown, `업무별-진행경과_${start.value}_${end.value}.md`);
  });
  return {
    update(records) {
      rows = records;
      const selected = initialWork ?? work.value;
      initialWork = null;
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
      }
      chooser.replaceChildren();
      for (const option of work.options) {
        const select = button(chooser, option.textContent, () => {
          work.value = option.value;
          remember();
          show();
        });
        select.dataset.work = option.value;
      }
      work.value = [...work.options].some(({ value }) => value === selected) ? selected : "";
      show();
    },
  };
}
