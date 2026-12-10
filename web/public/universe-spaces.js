/* global document, URLSearchParams, matchMedia */
import { browseUniverse, mergeUniverseSpaces } from "/assets/universe-data.js";
import { renderUniverseDetail, renderUniverseList } from "/assets/universe.js";
import { mountUniverseMap } from "/assets/universe-map.js";

function node(tag, value, style) {
  const item = document.createElement(tag);
  if (value) item.textContent = value;
  if (style) item.className = style;
  return item;
}
const button = (text) => Object.assign(node("button", text, "quiet"), { type: "button" });

async function readSpace(space, fetchJson) {
  const base = "/api/spaces/" + space.id;
  const header = await fetchJson(base + "/header");
  const rows = new Map();
  let next;
  let count = 0;
  const apply = (records) => {
    for (const row of records) rows.set(row.table + ":" + row.key, row);
  };
  do {
    const query = new URLSearchParams({ view: "universe", manifest: header.manifest });
    if (next) {
      query.set("table", next[0]);
      query.set("key", next[1]);
    }
    const page = await fetchJson(base + "/records?" + query);
    apply(page.records);
    next = page.next;
    if (++count > 256) throw new Error("SPACE_SCAN");
  } while (next);
  let after = "0";
  let page;
  do {
    page = await fetchJson(base + "/changes?" + new URLSearchParams({ view: "universe", after }));
    apply(page.records);
    after = page.next;
    if (++count > 512) throw new Error("SPACE_SCAN");
  } while (page.more);
  return { ...space, records: rows.values() };
}

export async function openUniverseSpaces(trigger, { id, date, fetchJson, recover }) {
  if (trigger.disabled) return;
  trigger.disabled = true;
  let spaces;
  try {
    ({ spaces } = await fetchJson("/api/spaces"));
  } catch (error) {
    recover(error);
    return;
  } finally {
    trigger.disabled = false;
  }
  const dialog = node("dialog", "", "record-dialog universe-spaces-dialog");
  dialog.setAttribute("aria-label", "여러 공간 지도");
  const body = node("section", "", "record-editor");
  const heading = node("header", "", "record-panel-header");
  const close = button("닫기");
  heading.append(node("h2", "여러 공간 지도"), close);
  const chooser = node("fieldset");
  chooser.append(node("legend", "표시할 워크스페이스"));
  const boxes = spaces.map((space) => {
    const label = node("label");
    const input = Object.assign(node("input"), { type: "checkbox", checked: space.id === id });
    label.append(input, document.createTextNode(" " + space.name));
    chooser.append(label);
    return { input, space };
  });
  const controls = node("div", "", "actions");
  const open = button("선택한 공간 보기");
  const toggle = button("목록");
  const dimension = button("3D");
  toggle.hidden = dimension.hidden = true;
  controls.append(open, toggle, dimension);
  const status = node("p", "", "status");
  status.setAttribute("role", "status");
  const layout = node("div", "", "universe-spaces-layout");
  const list = node("div");
  const canvas = node("div", "", "universe-map-view");
  const detail = node("div");
  layout.append(list, canvas, detail);
  body.append(heading, chooser, controls, status, layout);
  dialog.append(body);
  document.body.append(dialog);

  const preferences = { mode: "galaxy", dimension: "2d", list: matchMedia("(max-width:639px)").matches };
  let mapped;
  let graph;
  let selected;
  let opened = false;
  let load = 0;
  const emptyCategories = new Map();
  function visit(key) {
    selected = key;
    draw();
    if (preferences.list) detail.querySelector("h3")?.scrollIntoView({ block: "nearest" });
  }
  function draw() {
    if (!graph) return;
    const { sorted, groups } = browseUniverse(graph, { range: {}, query: "" });
    toggle.hidden = false;
    dimension.hidden = preferences.list;
    toggle.textContent = preferences.list ? "지도" : "목록";
    dimension.textContent = preferences.dimension === "2d" ? "3D" : "2D";
    list.hidden = !preferences.list;
    canvas.hidden = preferences.list;
    list.replaceChildren();
    if (preferences.list) renderUniverseList(list, sorted, selected, visit, emptyCategories, { size: 40 });
    else {
      mapped ??= mountUniverseMap(canvas, preferences, visit, () => {
        preferences.dimension = "2d";
        draw();
      });
      mapped.update(sorted, graph, selected);
    }
    mapped?.refresh();
    const row = groups.get(selected) ?? graph.nodes.get(selected);
    if (!row) return detail.replaceChildren();
    detail.replaceChildren(
      renderUniverseDetail(row, graph, {
        workspace: row.spaceId,
        anchor: date,
        select: visit,
        categories: emptyCategories,
      }),
    );
  }
  toggle.onclick = () => {
    preferences.list = !preferences.list;
    draw();
  };
  dimension.onclick = () => {
    preferences.dimension = preferences.dimension === "2d" ? "3d" : "2d";
    draw();
  };
  close.onclick = () => dialog.close();
  dialog.onclose = () => {
    opened = false;
    load++;
    mapped?.destroy();
    dialog.remove();
    trigger.focus();
  };
  open.onclick = async () => {
    const selectedSpaces = boxes.filter(({ input }) => input.checked).map(({ space }) => space);
    if (!selectedSpaces.length) {
      status.textContent = "워크스페이스를 한 곳 이상 선택해 주세요.";
      return;
    }
    const serial = ++load;
    open.disabled = true;
    status.textContent = "선택한 공간을 불러오는 중입니다.";
    try {
      const loaded = [];
      for (const space of selectedSpaces) {
        loaded.push(await readSpace(space, fetchJson));
        if (!opened || serial !== load) return;
      }
      graph = mergeUniverseSpaces(loaded);
      selected = undefined;
      draw();
      status.textContent = loaded.length + "개 공간 · 연결 항목 " + graph.nodes.size + "개";
    } catch (error) {
      if (!opened) return;
      if (error.status === 401) {
        dialog.close();
        recover(error);
      } else
        status.textContent = "선택한 공간의 자료를 모두 읽지 못했습니다. 공간 목록과 연결을 확인해 주세요.";
    } finally {
      open.disabled = false;
    }
  };
  opened = true;
  dialog.showModal();
}
