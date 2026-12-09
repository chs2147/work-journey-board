/* global document, crypto, ResizeObserver, requestAnimationFrame */
import { routeEdge } from "/assets/note-edge.js";
import { noteAnchor } from "/assets/note-anchor.js";
import { enableCardReordering } from "/assets/kanban.js";
import { mountBoardMenu } from "/assets/board-menu.js";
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

function noteImage(card, src, caption, week, index, mime) {
  const fallback = element("div", "", "note-image-state");
  const message = element("p", "첨부 정보를 찾을 수 없습니다.", "record-meta");
  message.setAttribute("role", "status");
  fallback.append(message);
  card.append(fallback);
  if (!src) return null;

  const opener = element("button", "", "memo-image-opener");
  opener.type = "button";
  opener.setAttribute("aria-label", "이미지 크게 보기");
  opener.setAttribute("aria-haspopup", "dialog");
  const open = async (saveOnOpen = false) => {
    if (opener.disabled) return;
    opener.disabled = true;
    try {
      const { openNoteImage } = await import("/assets/note-image-view.js");
      if (opener.isConnected) openNoteImage({ src, caption, anchor: opener, week, index, saveOnOpen, mime });
    } catch {
      fallback.hidden = false;
      message.textContent = "이미지 뷰어를 열지 못했습니다.";
    } finally {
      opener.disabled = false;
    }
  };
  opener.onclick = () => void open();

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
        opener.hidden = false;
        if (retrying) opener.focus();
      },
      { once: true },
    );
    img.addEventListener(
      "error",
      () => {
        img.remove();
        opener.hidden = true;
        message.textContent = "이미지를 불러올 수 없습니다.";
        retry.disabled = false;
        fallback.hidden = false;
        if (retrying) retry.focus();
      },
      { once: true },
    );
    img.src = src;
    opener.replaceChildren(img);
    card.insertBefore(opener, fallback);
  }

  retry.addEventListener("click", () => load(true));
  load(false);
  return open;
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

function memoConnections(host, edges) {
  const ns = "http://www.w3.org/2000/svg";
  const create = (tag) => document.createElementNS(ns, tag);
  const svg = create("svg");
  svg.classList.add("memo-connections");
  svg.setAttribute("aria-hidden", "true");
  const arrowId = "memo-arrow-" + crypto.randomUUID();
  const defs = create("defs");
  const marker = create("marker");
  for (const [name, value] of Object.entries({
    id: arrowId,
    viewBox: "0 0 10 10",
    refX: 9,
    refY: 5,
    markerWidth: 8,
    markerHeight: 8,
    markerUnits: "userSpaceOnUse",
    orient: "auto-start-reverse",
  }))
    marker.setAttribute(name, value);
  const tip = create("path");
  tip.classList.add("memo-connection-arrow");
  tip.setAttribute("d", "M0 0 L10 5 L0 10 z");
  marker.append(tip);
  defs.append(marker);
  host.append(svg);
  const arrow = `url(#${arrowId})`;
  const cards = new Map();
  let frame;
  const observer = new ResizeObserver(queue);
  function queue() {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (!host.isConnected) return observer.disconnect();
      const rects = new Map();
      let width = host.clientWidth;
      let height = host.clientHeight;
      for (const [id, card] of cards) {
        const rect = { x: card.offsetLeft, y: card.offsetTop, w: card.offsetWidth, h: card.offsetHeight };
        rects.set(id, rect);
        width = Math.max(width, rect.x + rect.w);
        height = Math.max(height, rect.y + rect.h);
      }
      svg.setAttribute("width", width);
      svg.setAttribute("height", height);
      svg.replaceChildren(defs);
      for (const { from, to, dash, label, dir } of edges) {
        const a = rects.get(from);
        const b = rects.get(to);
        const route = a && b && routeEdge(a, b);
        if (!route) continue;
        const path = create("path");
        path.classList.add("memo-connection");
        path.setAttribute("d", route.d);
        path.setAttribute("fill", "none");
        if (dash) path.setAttribute("stroke-dasharray", "6 4");
        if (dir !== "none") path.setAttribute("marker-end", arrow);
        if (dir === "both") path.setAttribute("marker-start", arrow);
        svg.append(path);
        if (label) {
          const name = create("text");
          name.setAttribute("x", route.mid.x);
          name.setAttribute("y", route.mid.y - 6);
          name.classList.add("memo-connection-label");
          name.textContent = label;
          svg.append(name);
        }
      }
    });
  }
  return {
    register(id, card) {
      cards.set(id, card);
      observer.observe(card);
    },
    queue,
  };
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
  { board = false, noteLinks, canvas = false, editing, imageFormats } = {},
) {
  const host = element("section", "", "note-cards");
  host.setAttribute("aria-label", board ? "업무 메모보드" : weekId + " 주간 메모");
  if (note && note.boxes === null) {
    host.append(element("p", "이 형식의 메모는 데스크탑 앱에서 확인할 수 있습니다.", "week-empty"));
    return host;
  }
  editing?.bindImport(host);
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
  if (positioned) host.classList.add("memo-spatial");
  const connections = positioned && note?.edges?.length ? memoConnections(host, note.edges) : null;
  const menu = mountBoardMenu(host);
  let imageIndex = 0;
  for (const box of boxes) {
    const card = element("article", "", "note-card");
    let openImage;
    if (positioned) {
      card.style.setProperty("--memo-x", box.position.x + "px");
      card.style.setProperty("--memo-y", box.position.y + "px");
      card.style.setProperty("--memo-w", box.position.w + "px");
      if (box.position.h) card.style.setProperty("--memo-h", box.position.h + "px");
      card.style.zIndex = String(Math.max(1, Math.min(100000, box.position.z ?? 1)));
    }
    if (box.id) {
      card.id = noteAnchor(box.id);
      card.tabIndex = -1;
    }
    if (box.background) card.dataset.noteBackground = box.background;
    if (box.kind === "text") {
      if (box.title) card.append(element("h2", box.title));
      const text = element(
        box.richContent ? "div" : "p",
        box.body,
        box.richContent ? "memo-rich-content ProseMirror" : "summary-text",
      );
      card.append(text);
      if (box.richContent)
        void import("/assets/memo-document.js")
          .then(({ renderMemoDocument }) => {
            if (text.isConnected) renderMemoDocument(text, box.richContent);
          })
          .catch(() => {});
    } else if (box.kind === "link") {
      card.append(element("h2", box.title || "링크"));
      if (box.body) card.append(element("p", box.body, "summary-text"));
      if (box.url) card.append(externalLink(box.url));
      else card.append(element("p", "웹에서 열 수 있는 주소가 없습니다.", "record-meta"));
    } else if (box.kind === "image") {
      const title = element("h2", "이미지");
      title.tabIndex = -1;
      card.append(title);
      openImage = noteImage(
        card,
        images.get(box.imageId),
        box.caption,
        weekId,
        ++imageIndex,
        imageFormats?.get(box.imageId),
      );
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
    if ((editing && box.id) || openImage) {
      const actions = element("div", "", "memo-object-actions");
      if (editing && positioned) {
        const select = editing.select(box, card);
        if (select) actions.append(select);
      }
      if (editing && box.editableText !== undefined) {
        const edit = element("button", "글 편집", "quiet");
        edit.type = "button";
        edit.onclick = () => editing.edit(box, edit);
        actions.append(edit);
      }
      if (editing && (box.editableText !== undefined || box.richContent)) {
        const format = element("button", "서식 편집", "quiet");
        format.type = "button";
        format.onclick = () => editing.rich(box, format);
        actions.append(format);
      }
      if (editing && positioned) {
        for (const [type, label] of [
          ["move", "위치 이동"],
          ["width", "너비 조절"],
          ["height", "높이 조절"],
        ]) {
          const grip = element(
            "button",
            { move: "⠿", width: "↔", height: "↕" }[type],
            "quiet memo-object-grip",
          );
          grip.type = "button";
          grip.title = label;
          grip.setAttribute("aria-label", label);
          editing.place(grip, card, box, type, connections?.queue);
          actions.append(grip);
        }
      }
      const trigger = menu.trigger(
        "메모 객체 작업",
        () => [
          ...(openImage
            ? [
                ["이미지 크게 보기", () => openImage()],
                ["이미지로 저장", () => openImage(true)],
              ]
            : []),
          ...(editing && box.id ? editing.options(box, trigger) : []),
        ],
        card,
      );
      actions.append(trigger);
      card.prepend(actions);
    }
    host.append(card);
    if (box.id) connections?.register(box.id, card);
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

export function renderCabinet(entries, key, select, layout, ordering) {
  const list = element("div", "", "material-list");
  list.dataset.layout = layout;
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
      if (ordering && item.kind === "note") {
        const row = element("div", "", "cabi-note-order-row");
        row.dataset.noteOrder = item.value.id;
        const tools = element("div", "", "actions");
        const grip = element("button", "⠿", "quiet kanban-handle");
        grip.type = "button";
        grip.dataset.noteOrderGrip = "";
        grip.setAttribute("aria-label", item.value.title + " 순서 끌기");
        tools.append(grip);
        const index = groupEntries.indexOf(item);
        for (const [offset, label] of [
          [-1, "위로"],
          [1, "아래로"],
        ]) {
          const move = element("button", label, "quiet");
          move.type = "button";
          move.setAttribute("aria-label", item.value.title + " " + label);
          const target = groupEntries[index + offset];
          move.disabled = ordering.busy || !target;
          move.onclick = () => ordering.move(item.value.id, target.value.id, offset > 0);
          tools.append(move);
        }
        grip.disabled = ordering.busy;
        row.append(button, tools);
        group.append(row);
      } else group.append(button);
    }
    if (ordering && name === "업무노트")
      enableCardReordering(
        group,
        ordering.move,
        "data-note-order",
        "data-note-order-grip",
        (id, direction) => {
          const index = groupEntries.findIndex(({ value }) => value.id === id);
          const offset = direction === "down" ? 1 : -1;
          const target = groupEntries[index + offset];
          if (target) ordering.move(id, target.value.id, offset > 0);
        },
      );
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
