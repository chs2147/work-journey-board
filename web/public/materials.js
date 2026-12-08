/* global document */
function element(tag, text = "", className = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
}

function externalLink(url) {
  const link = element("a", "링크 열기", "journal-tool-link");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function noteImage(card, src, caption) {
  const fallback = element("div", "", "note-image-state");
  const message = element("p", "첨부 정보를 찾을 수 없습니다.", "record-meta");
  message.setAttribute("role", "status");
  fallback.append(message);
  card.append(fallback);
  if (!src) return;

  const retry = element("button", "이미지 다시 불러오기", "quiet");
  retry.type = "button";
  fallback.append(retry);
  fallback.hidden = true;

  function load(retrying) {
    const img = element("img", "", "note-image");
    img.alt = caption || "주간 메모 첨부 이미지";
    if (!retrying) img.loading = "lazy";
    if (retrying) {
      retry.disabled = true;
      message.textContent = "이미지를 다시 불러오는 중입니다.";
    }
    img.addEventListener(
      "load",
      () => {
        fallback.hidden = true;
        if (retrying) card.querySelector("h2")?.focus();
      },
      { once: true },
    );
    img.addEventListener(
      "error",
      () => {
        img.remove();
        message.textContent = "이미지를 불러올 수 없습니다.";
        retry.disabled = false;
        fallback.hidden = false;
        if (retrying) retry.focus();
      },
      { once: true },
    );
    img.src = src;
    card.insertBefore(img, fallback);
  }

  retry.addEventListener("click", () => load(true));
  load(false);
}

export function renderRelatedList(label, links) {
  if (!links.length) return null;
  const details = element("details", "", "related-list");
  details.open = links.length <= 3;
  const list = element("ul");
  for (const { title, href, detail } of links) {
    const item = element("li");
    const link = element("a", title, "journal-tool-link");
    link.href = href;
    item.append(link);
    if (detail) item.append(element("span", detail, "record-meta"));
    list.append(item);
  }
  details.append(element("summary", `${label} ${links.length}개`), list);
  return details;
}

export function noteAnchor(id) {
  return "memo-" + id;
}

function relatedMemos(edges, box, boxes) {
  const links = [];
  for (const edge of edges) {
    const outgoing = edge.from === box.id;
    if (!outgoing && edge.to !== box.id) continue;
    const target = boxes.get(outgoing ? edge.to : edge.from);
    if (!target) continue;
    const intro = target.title || target.caption || target.body?.split("\n")[0];
    const detail =
      edge.dir === "one"
        ? outgoing
          ? "이 메모에서 연결"
          : "이 메모로 연결"
        : edge.dir === "both"
          ? "양방향 연결"
          : "";
    links.push({
      href: "#" + encodeURIComponent(noteAnchor(target.id)),
      title: intro?.slice(0, 120) || "메모",
      detail: [edge.label, detail].filter(Boolean).join(" · "),
    });
  }
  return links;
}

function noteBoxes(note, memos) {
  return note
    ? (note.boxes ?? [])
    : memos.map(({ date, text }) => ({ kind: "text", title: date, body: text }));
}

export function noteMarkdown(week, note, memos) {
  const escape = (text) =>
    text
      .replace(/[\\`*_{}[\]<>#!|~&]/g, "\\$&")
      .replace(/^(\s*(?:\d+[.)]|[+-]))(?= )/gm, (prefix) => prefix.slice(0, -1) + "\\" + prefix.at(-1));
  const parts = noteBoxes(note, memos)
    .map(({ kind, title, body, caption, url }) => {
      const text = escape(body?.trim() || caption?.trim() || "");
      const link =
        kind === "link" && url ? `[링크 열기](<${url.replaceAll("<", "%3C").replaceAll(">", "%3E")}>)` : "";
      const heading = title?.trim().replace(/\s+/gu, " ");
      return [heading ? "## " + escape(heading) : "", text, link].filter(Boolean).join("\n\n");
    })
    .filter(Boolean);
  return parts.length ? `# ${week} 주간 메모\n\n${parts.join("\n\n")}\n` : "";
}

export function renderNotes(
  weekId,
  note,
  memos,
  images,
  related,
  { board = false, noteLinks, canvas = false } = {},
) {
  const host = element("section", "", "note-cards");
  host.setAttribute("aria-label", board ? "업무 메모보드" : weekId + " 주간 메모");
  if (note && note.boxes === null) {
    host.append(element("p", "이 형식의 메모는 데스크탑 앱에서 확인할 수 있습니다.", "week-empty"));
    return host;
  }
  const boxes = noteBoxes(note, memos);
  const boxesById = new Map(boxes.filter(({ id }) => id).map((box) => [box.id, box]));
  if (!boxes.length)
    host.append(
      element(
        "p",
        board ? "이 업무의 메모보드가 비어 있습니다." : "이번 주에 표시할 메모가 없습니다.",
        "week-empty",
      ),
    );
  const positioned = canvas && boxes.length && boxes.every((box) => box.position);
  if (positioned) {
    host.classList.add("memo-spatial");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("memo-connections");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", Math.ceil(Math.max(...boxes.map(({ position: p }) => p.x + p.w))));
    svg.setAttribute("height", Math.ceil(Math.max(...boxes.map(({ position: p }) => p.y + 40))));
    for (const { from, to } of note?.edges ?? []) {
      const a = boxesById.get(from)?.position;
      const b = boxesById.get(to)?.position;
      if (!a || !b) continue;
      const line = document.createElementNS(svg.namespaceURI, "line");
      line.setAttribute("x1", a.x + a.w / 2);
      line.setAttribute("y1", a.y + 20);
      line.setAttribute("x2", b.x + b.w / 2);
      line.setAttribute("y2", b.y + 20);
      svg.append(line);
    }
    if (svg.childElementCount) host.append(svg);
  }
  for (const box of boxes) {
    const card = element("article", "", "note-card");
    if (positioned) {
      card.style.setProperty("--memo-x", box.position.x + "px");
      card.style.setProperty("--memo-y", box.position.y + "px");
      card.style.setProperty("--memo-w", box.position.w + "px");
    }
    if (box.id) {
      card.id = noteAnchor(box.id);
      card.tabIndex = -1;
    }
    if (box.background) card.dataset.noteBackground = box.background;
    if (box.kind === "text") {
      if (box.title) card.append(element("h2", box.title));
      card.append(element("p", box.body, "summary-text"));
    } else if (box.kind === "link") {
      card.append(element("h2", box.title || "링크"));
      if (box.body) card.append(element("p", box.body, "summary-text"));
      if (box.url) card.append(externalLink(box.url));
      else card.append(element("p", "웹에서 열 수 있는 주소가 없습니다.", "record-meta"));
    } else if (box.kind === "image") {
      const title = element("h2", "이미지");
      title.tabIndex = -1;
      card.append(title);
      noteImage(card, images.get(box.imageId), box.caption);
      if (box.caption) card.append(element("p", box.caption, "summary-text"));
    } else if (noteLinks?.has(box.noteId)) {
      const source = noteLinks.get(box.noteId);
      const link = element("a", source.title || "업무노트 열기", "journal-tool-link");
      link.href = source.href;
      card.append(link);
    } else {
      if (box.body) card.append(element("p", box.body, "summary-text"));
      card.append(element("p", "이 메모 객체는 데스크탑 앱에서 볼 수 있습니다.", "record-meta"));
    }
    const linkedEntries = renderRelatedList("연결 기록", related.get(box.id) ?? []);
    const linkedMemos = renderRelatedList("연결 메모", relatedMemos(note?.edges ?? [], box, boxesById));
    if (linkedEntries) card.append(linkedEntries);
    if (linkedMemos) card.append(linkedMemos);
    host.append(card);
  }
  return host;
}

const kinds = { note: "업무노트", board: "업무 메모보드", folder: "폴더", link: "링크" };

export function cabinetEntries({ notes, boards = [], materials, bindings, categories }) {
  const noteItems = notes.map((row) => ({
    ...row,
    kind: "note",
    categories: [categories.get(row.value.category_id)].filter(Boolean),
  }));
  const linked = new Map();
  for (const { value } of bindings) {
    const category = categories.get(value.category_id);
    if (!category) continue;
    if (!linked.has(value.item_id)) linked.set(value.item_id, new Set());
    linked.get(value.item_id).add(category);
  }
  const resources = materials
    .filter(({ value }) => value.kind === "folder" || value.kind === "link")
    .map((row) => ({ ...row, kind: row.value.kind, categories: [...(linked.get(row.value.id) ?? [])] }));
  return [
    ...noteItems,
    ...boards.map((row) => ({
      ...row,
      kind: "board",
      categories: [categories.get(row.value.category_id)].filter(Boolean),
    })),
    ...resources,
  ];
}

export function renderCabinet(entries, key, select) {
  const list = element("div", "", "material-list");
  for (const [name, groupEntries] of [
    ["업무노트", entries.filter((item) => item.kind === "note")],
    ["업무 메모보드", entries.filter((item) => item.kind === "board")],
    ["폴더·링크", entries.filter((item) => item.kind === "folder" || item.kind === "link")],
  ]) {
    if (!groupEntries.length) continue;
    const group = element("section", "", "material-group");
    group.append(element("h2", name));
    for (const item of groupEntries) {
      const category = item.categories[0];
      const button = element("button", "", "material-row work-stripe");
      button.type = "button";
      button.dataset.recordKey = item.key;
      if (category?.color) button.dataset.workColor = category.color;
      button.setAttribute("aria-pressed", String(item.key === key));
      button.append(element("span", item.value.title || kinds[item.kind]));
      const names = item.categories.map((category) => category.name).filter(Boolean);
      const label = [kinds[item.kind], ...names, item.value.deleteLocked ? "삭제 잠김" : ""]
        .filter(Boolean)
        .join(" · ");
      button.append(element("small", label, "record-meta"));
      button.addEventListener("click", () => select(item.key));
      group.append(button);
    }
    list.append(group);
  }
  return list;
}

export function renderMaterial(
  { kind, value, categories },
  related = [],
  siblings = [],
  select = () => {},
  notePreview = null,
) {
  const detail = element("div", "", "material-detail");
  const context = [kinds[kind], ...categories.map(({ name }) => name)].filter(Boolean).join(" · ");
  detail.append(element("p", context, "record-meta"));
  if (!notePreview) detail.append(element("h3", value.title || kinds[kind]));
  // U4(11): 연결 업무를 업무 색 띠와 함께 보이고, 같은 업무의 다른 자료로 바로 옮겨 갈 수 있게 한다
  if (categories.length) {
    const works = element("ul", "", "material-works");
    works.setAttribute("aria-label", "연결 업무");
    for (const category of categories) {
      const item = element("li", category.name, "work-stripe");
      if (category.color) item.dataset.workColor = category.color;
      works.append(item);
    }
    detail.append(works);
  }
  if (kind === "note") {
    const date = value.updated_at?.slice(0, 10);
    if (date) detail.append(element("p", "최근 수정 · " + date, "record-meta"));
    detail.append(notePreview ?? element("p", value.text || "표시할 본문이 없습니다.", "summary-text"));
  } else if (kind === "board") {
    detail.append(notePreview);
  } else if (kind === "folder") {
    detail.append(element("p", "연결된 폴더는 해당 데스크탑 앱에서 열 수 있습니다.", "material-notice"));
  } else if (value.url) detail.append(externalLink(value.url));
  else detail.append(element("p", "웹에서 열 수 있는 주소가 없습니다."));
  const entries = renderRelatedList("연결 기록", related);
  if (entries) detail.append(entries);
  if (siblings.length) {
    const group = element("section", "", "material-siblings");
    group.append(element("h4", `같은 업무의 자료 ${siblings.length}개`));
    const list = element("ul");
    for (const item of siblings.slice(0, 8)) {
      const row = element("li");
      const button = element("button", item.value.title || kinds[item.kind], "journal-tool-link");
      button.type = "button";
      button.addEventListener("click", () => select(item.key));
      row.append(button, element("span", kinds[item.kind], "record-meta"));
      list.append(row);
    }
    group.append(list);
    detail.append(group);
  }
  return detail;
}
