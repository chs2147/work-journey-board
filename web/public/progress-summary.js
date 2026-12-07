/* global document */
import { progressData, progressStart } from "/assets/summary-data.js";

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

export function mountProgressSummary(content, { download, date, today }) {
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
  body.append(filters, footer, status, results);
  content.replaceChildren(body);

  function show() {
    const from = start.value;
    const to = end.value;
    if (!from || !to || from > to) {
      status.textContent = "시작일과 종료일을 확인해 주세요.";
      results.replaceChildren();
      exportButton.disabled = true;
      return;
    }
    reports = progressData(rows, { date: today, from, to, categoryId: work.value });
    exportButton.disabled = !reports.length;
    status.textContent = reports.length ? "" : "표시할 업무 경과가 없습니다.";
    results.replaceChildren();
    for (const { name, timeline, counts } of reports) {
      const section = el("section");
      const heading = el("h2", name);
      const stats = el(
        "p",
        `활성 ${counts.activeWeeks}주 · 기록 ${counts.recordedWeeks}주 · 항목 ${counts.items}개`,
      );
      stats.className = "record-meta";
      section.append(heading, stats);
      for (const row of timeline) {
        if (row.kind === "month") continue;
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
          for (const item of row.items) {
            const value = el("li", item.date + " · " + item.text + (item.doneAt ? " ✓" : ""));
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

  for (const input of [start, end, work]) input.addEventListener("change", show);
  exportButton.addEventListener("click", () => {
    const markdown = reports.map((item) => item.markdown.trimEnd()).join("\n\n---\n\n") + "\n";
    download(markdown, `업무별-진행경과_${start.value}_${end.value}.md`);
  });
  return {
    update(records) {
      rows = records;
      const selected = work.value;
      work.replaceChildren();
      const all = el("option", "전체 업무");
      all.value = "";
      work.append(all);
      for (const { value } of records
        .filter(({ table }) => table === "category")
        .sort((a, b) => a.value.sort_order - b.value.sort_order)) {
        const item = el("option", value.name);
        item.value = value.id;
        work.append(item);
      }
      work.value = [...work.options].some(({ value }) => value === selected) ? selected : "";
      show();
    },
  };
}
