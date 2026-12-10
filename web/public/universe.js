/* global document */
import { originalLink, sourceStatus, universeKinds } from "/assets/universe-data.js";

const pageSize = 40;

function element(tag, text = "", style = "") {
  const node = document.createElement(tag);
  node.textContent = text;
  if (style) node.className = style;
  return node;
}

function typeLabel(node) {
  return node.kind === "cabinet"
    ? node.cabinetKind === "folder"
      ? "Cabi.NET 폴더"
      : "Cabi.NET 링크"
    : universeKinds[node.kind];
}

function context(node, categories, dated = true) {
  const work = node.kind !== "category" && categories.get(node.category)?.name;
  return [node.spaceName, typeLabel(node), work, dated && (node.week ?? node.date)]
    .filter(Boolean)
    .join(" · ");
}

function makeLink(text, href) {
  const link = element("a", text, "journal-tool-link");
  link.href = href;
  return link;
}

function button(text, action, style = "quiet") {
  const control = element("button", text, style);
  control.type = "button";
  control.addEventListener("click", action);
  return control;
}

function appendPages(host, entries, render, label, initial = pageSize, expanded) {
  let count = 0;
  const more = button(label, () => {
    const first = add();
    expanded?.(count);
    (first?.matches("button, summary") ? first : first?.querySelector("button, a, summary"))?.focus();
  });
  function add(size = pageSize) {
    const nodes = entries.slice(count, count + size).map(render);
    count += nodes.length;
    const remaining = entries.length - count;
    host.append(...nodes);
    if (remaining) {
      more.textContent = `${label} · ${remaining}개 남음`;
      host.append(more);
    } else more.remove();
    return nodes[0];
  }
  add(initial);
}

export function renderUniverseList(host, rows, selected, select, categories, window) {
  if (!rows.length) {
    host.append(element("p", "선택한 조건에 해당하는 연결 항목이 없습니다.", "week-empty"));
    return;
  }
  const list = element("section", "", "universe-list");
  list.setAttribute("aria-label", "Universe 연결 목록");
  const selectedIndex = rows.findIndex(({ key }) => key === selected);
  // Restore the selected row on Back, even when it was opened after loading more results.
  const initial = Math.max(window.size, Math.ceil((selectedIndex + 1) / pageSize) * pageSize);
  function row(node) {
    const control = button("", () => select(node.key), "material-row work-stripe");
    control.dataset.recordKey = node.key;
    control.setAttribute("aria-pressed", String(node.key === selected));
    const color = node.color ?? categories.get(node.category)?.color;
    if (color) control.dataset.workColor = color;
    const meta =
      node.members?.length > 1
        ? context(node, categories, false) + ` · 기록 ${node.members.length}개`
        : context(node, categories);
    control.append(element("span", node.title), element("small", meta, "record-meta"));
    return control;
  }
  appendPages(list, rows, row, "연결 항목 더 보기", initial, window.expanded);
  host.append(list);
}

function connectedList(node, graph, select, categories, editRelation) {
  const edges = (graph.links.get(node.key) ?? []).filter(({ node: other }) => other.parent !== node.key);
  if (!edges.length) return null;
  const details = element("details", "", "universe-fold");
  details.open = edges.length <= 5;
  details.append(element("summary", `연결 ${edges.length}개`));
  const body = element("div", "", "universe-edges");
  appendPages(
    body,
    edges,
    ({ node: other, label, direction, note, relationKey }) => {
      const row = element("article", "", "universe-edge");
      const suffix = { in: "이 항목으로", out: "이 항목에서", both: "양방향" }[direction];
      row.append(element("p", [label, suffix].filter(Boolean).join(" · "), "record-meta"));
      row.append(button(other.title, () => select(other.key), "universe-edge-link"));
      row.append(element("p", context(other, categories), "record-meta"));
      if (note) row.append(element("p", note, "summary-text"));
      if (relationKey && editRelation) {
        const edit = editRelation(relationKey);
        if (edit) row.append(edit);
      }
      return row;
    },
    "연결 더 보기",
  );
  details.append(body);
  return details;
}

export function renderUniverseDetail(
  node,
  graph,
  { workspace, anchor, select, categories, collect, editRelation, createRelation },
) {
  const detail = element("article", "", "material-detail universe-detail");
  detail.append(
    element("p", context(node, categories, !node.members), "record-meta"),
    element("h3", node.title),
  );
  function occurrence(row, showText) {
    const item = element("section", "", "universe-occurrence");
    if (showText && row.text) item.append(element("p", row.text, "summary-text"));
    if (row.kind !== "category" && row.kind !== "tag")
      item.append(makeLink("원본 열기", originalLink(workspace, row, anchor)));
    if (collect) item.append(button("근거 묶음에 담기", () => collect(row.key)));
    const create = createRelation?.(row);
    if (create) item.append(create);
    const children = graph.children.get(row.key) ?? [];
    if (children.length) {
      const sublist = element("details", "", "universe-fold");
      sublist.append(element("summary", `세부 항목 ${children.length}개`));
      const body = element("div", "", "universe-edges");
      appendPages(
        body,
        children,
        (child) => {
          const line = element("article", "", "universe-edge");
          line.append(button(child.title, () => select(child.key), "universe-edge-link"));
          line.append(makeLink("세부 항목 원본 열기", originalLink(workspace, child, anchor)));
          return line;
        },
        "세부 항목 더 보기",
      );
      sublist.append(body);
      item.append(sublist);
    }
    const connections = connectedList(row, graph, select, categories, editRelation);
    if (connections) item.append(connections);
    return item;
  }
  const members = node.members ?? [node];
  if (members.length === 1) detail.append(occurrence(members[0], true));
  else {
    const dates = element("section", "", "universe-occurrences");
    dates.append(element("h4", `날짜별 기록 ${members.length}개`));
    appendPages(
      dates,
      members,
      (row) => {
        const fold = element("details", "", "universe-fold");
        fold.append(element("summary", row.date), occurrence(row, false));
        return fold;
      },
      "기록 더 보기",
    );
    detail.append(dates);
  }
  return detail;
}

export function renderCardSources(host, graph, card, workspace, anchor, categories) {
  const items = [...(graph.sources.get(card) ?? [])].sort(
    (a, b) => a.source.sort_order - b.source.sort_order,
  );
  const sources = element("section", "", "knowledge-sources");
  sources.append(element("h3", `출처 ${items.length}개`));
  if (!items.length) sources.append(element("p", "저장된 출처가 없습니다.", "record-meta"));
  appendPages(
    sources,
    items,
    (item) => {
      const { original, source } = item;
      const state = sourceStatus(graph, item);
      const details = element("details", "", "universe-fold");
      const summary = element("summary");
      summary.append(
        element("span", original?.title || universeKinds[source.source_kind] || "출처"),
        element("span", state, "record-meta source-state"),
      );
      details.append(summary);
      if (original) {
        details.append(element("p", context(original, categories), "record-meta"));
        details.append(makeLink("원본 열기", originalLink(workspace, original, anchor)));
      }
      const comparison = element("div", "", "source-comparison");
      for (const [label, text] of [
        ["당시 발췌", source.excerpt],
        ["현재 원문", original?.text],
      ]) {
        const section = element("section");
        section.append(
          element("h4", label),
          element(
            "p",
            text ||
              (original || label === "당시 발췌" ? "표시할 글이 없습니다." : "원문을 찾을 수 없습니다."),
            "summary-text",
          ),
        );
        comparison.append(section);
      }
      details.append(comparison);
      const captured = source.captured_at?.slice(0, 10);
      if (captured) details.append(element("p", "발췌한 날짜 " + captured, "record-meta"));
      if (state === "비교 제한")
        details.append(element("p", "이 출처의 일부 정보는 데스크탑에서 확인할 수 있습니다.", "record-meta"));
      return details;
    },
    "출처 더 보기",
  );
  host.append(sources);
}
