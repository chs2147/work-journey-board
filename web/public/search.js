/* global document, URL, location, sessionStorage */
import { cardStatuses, cardTypes, searchTypes, snippet } from "/assets/search-data.js";
export { cardStatuses };
import { iconGlyph } from "/assets/web-icons.js";

export const searchResultLimit = 100;

function element(tag, text, style) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (style) node.className = style;
  return node;
}

export function openSearchNavigation(workspace, scope) {
  const prefix = `/app/${workspace}/`;
  const storage = "wj-web:search:" + scope;
  function read(part) {
    try {
      return JSON.parse(sessionStorage.getItem(storage + part));
    } catch {
      return null;
    }
  }
  function write(part, value) {
    try {
      if (value === null) sessionStorage.removeItem(storage + part);
      else sessionStorage.setItem(storage + part, JSON.stringify(value));
    } catch {
      // Original items can still be opened when browser storage is unavailable.
    }
  }
  function originLink(raw) {
    if (typeof raw !== "string" || !raw.startsWith(prefix)) return null;
    const url = new URL(raw, location.origin);
    if (
      url.origin !== location.origin ||
      !url.pathname.startsWith(prefix) ||
      !["day", "notes", "cabinet", "knowledge"].includes(url.pathname.slice(prefix.length)) ||
      url.searchParams.get("from") !== "search"
    )
      return null;
    if (url.pathname === prefix + "cabinet") url.searchParams.delete("window");
    return url.pathname + url.search + url.hash;
  }

  return {
    filters: () => read(":filters"),
    rememberFilters: (filters) => write(":filters", filters),
    copyTo(target) {
      try {
        for (const part of [":filters", ":trail"]) {
          const value = sessionStorage.getItem(storage + part);
          if (value === null) target.sessionStorage.removeItem(storage + part);
          else target.sessionStorage.setItem(storage + part, value);
        }
      } catch {
        // A blocked storage API does not prevent opening the requested document.
      }
    },
    clear() {
      write(":filters", null);
      write(":trail", null);
    },
    rememberTrail(date, hits) {
      write(":trail", { date, links: [...new Set(hits.map((hit) => originLink(hit.href)).filter(Boolean))] });
    },
    renderTrail(host) {
      if (!host) return;
      const current = originLink(location.pathname + location.search + location.hash);
      const trail = read(":trail");
      const links =
        current && Array.isArray(trail?.links)
          ? trail.links.slice(0, searchResultLimit).map(originLink).filter(Boolean)
          : [];
      const index = links.indexOf(current);
      host.hidden = index < 0;
      host.replaceChildren();
      if (index < 0) return;
      // U2: 한 줄 탐색 막대 — 검색으로 돌아가기, 결과 위치, 이전·다음 결과
      const icon = (path) =>
        `<svg class="web-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
      const labelled = (node, path, title) => {
        node.dataset.webIcon = "trail";
        node.title = title;
        const label = element("span", title, "web-label");
        node.replaceChildren();
        node.insertAdjacentHTML("afterbegin", icon(path));
        node.append(label);
        return node;
      };
      const back = element("a", "", "web-back trail-back");
      back.title = "검색으로 돌아가기";
      back.setAttribute("aria-label", back.title);
      back.innerHTML = iconGlyph("back");
      const date =
        typeof trail.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(trail.date) ? "?date=" + trail.date : "";
      back.href = prefix + "search" + date;
      const counter = element("span", "", "record-meta trail-count");
      counter.append(element("span", "검색 결과 ", "web-label"), `${index + 1} / ${links.length}`);
      function step(title, href, path, direction) {
        if (!href) {
          const disabled = labelled(element("button", "", "quiet trail-step"), path, title);
          disabled.type = "button";
          disabled.disabled = true;
          return disabled;
        }
        const link = labelled(element("a", "", "journal-tool-link trail-step"), path, title);
        link.href = href;
        link.dataset.trailDirection = direction;
        link.setAttribute(
          "aria-keyshortcuts",
          "Alt+Shift+" + (direction === "previous" ? "ArrowLeft" : "ArrowRight"),
        );
        return link;
      }
      host.append(
        back,
        counter,
        step("이전 결과", links[index - 1], "M10 3.5 5.5 8l4.5 4.5", "previous"),
        step("다음 결과", links[index + 1], "M6 3.5l4.5 4.5L6 12.5", "next"),
      );
    },
  };
}

export function renderSearchResults(
  host,
  { hits, terms, pattern, findContext, renderRecord, highlight, onOrigin },
) {
  const count = element("p", `검색 결과 ${hits.length}건`, "record-meta");
  count.setAttribute("role", "status");
  host.append(count);
  if (!hits.length) {
    host.append(element("p", "검색어 또는 필터를 바꿔 보세요.", "week-empty"));
    return;
  }
  const list = element("ul", "", "record-list search-results");
  const visible = hits.slice(0, searchResultLimit);
  for (const hit of visible) {
    const result = element("li", "", "search-result work-stripe");
    result.dataset.searchKind = hit.kind;
    if (hit.color) result.dataset.workColor = hit.color;
    const label = [searchTypes[hit.kind], ...hit.names, hit.detailDate].filter(Boolean).join(" · ");
    const meta = element("p", label, "record-meta");
    result.append(meta);
    const matches = findContext(hit, terms);
    if (hit.kind === "record") {
      for (const { name, text } of matches) {
        if (name !== "본문") meta.append(" · " + name + " ", highlight(snippet(text, terms), pattern));
      }
      result.append(renderRecord(hit.recordKey, pattern));
    } else {
      const open = element("a", "", "search-result-title");
      open.append(highlight(hit.title, pattern));
      open.href = hit.href;
      open.addEventListener("click", () => onOrigin(visible));
      result.append(open);
      for (const { name, text } of matches) {
        if (name === "제목" && text === hit.title) continue;
        const line = element("p", "", "search-context");
        line.append(element("small", name, "record-meta"), highlight(snippet(text, terms), pattern));
        result.append(line);
      }
    }
    list.append(result);
  }
  list.addEventListener("keydown", (event) => {
    if (!["ArrowUp", "ArrowDown"].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey)
      return;
    const row = event.target.closest(".search-result");
    const target = (
      event.key === "ArrowUp" ? row?.previousElementSibling : row?.nextElementSibling
    )?.querySelector("button, a");
    if (target) {
      event.preventDefault();
      target.focus();
    }
  });
  host.append(list);
  if (visible.length < hits.length)
    host.append(element("p", "검색어를 좁혀 추가 결과를 확인해 주세요.", "week-empty"));
}

export function renderKnowledgeCard(host, row, works) {
  if (!row) {
    host.append(element("p", "이 워크스페이스에서 지식 카드를 찾을 수 없습니다.", "week-empty"));
    return;
  }
  const value = row.value;
  const article = element("article", "", "knowledge-original");
  const title = element("h2", value.title || "지식 카드");
  title.tabIndex = -1;
  const meta = [cardTypes[value.card_type], cardStatuses[value.status], ...works].filter(Boolean).join(" · ");
  article.append(title, element("p", meta, "record-meta"));
  for (const [label, text] of [
    ["요약", value.summary],
    ["적용 조건", value.conditions],
    ["본문", value.body],
  ]) {
    if (!text?.trim()) continue;
    const section = element("section");
    section.append(element("h3", label), element("p", text, "summary-text"));
    article.append(section);
  }
  host.append(article);
  return title;
}
