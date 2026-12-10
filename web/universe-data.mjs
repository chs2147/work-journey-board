/* global URLSearchParams */
import { addMonths, addYears } from "date-fns";
import { addDays, formatDate, parseDate, weekIdOf, weekRange, weekStart } from "../src/domain/week.ts";
import { fingerprint } from "../src/domain/knowledgeCard.ts";
import { hash } from "../poc/v2-sync/hash-core.mjs";

export { layoutGalaxy, layoutFocus, neighborhood, timeBuckets } from "../src/domain/universe.ts";
export { buildPack } from "../src/domain/contextPack.ts";
export { CARD_LIMITS } from "../src/domain/knowledgeCard.ts";
export { RELATION_KINDS, RELATION_NOTE_MAX } from "../src/domain/universe.ts";

export const universeKinds = {
  entry: "업무 기록",
  category: "업무",
  tag: "태그",
  note: "주간 메모",
  cabinet: "Cabi.NET",
  card: "지식 카드",
};

export const relationLabels = {
  related: "관련",
  "follow-up": "후속",
  supports: "근거",
  contradicts: "반대 근거",
  supersedes: "대체",
};
const dateKey = /^\d{4}-\d{2}-\d{2}$/;
const compareText = (a, b) => a.localeCompare(b, "ko");
const refKey = (kind, id, week) => JSON.stringify([kind, id, week ?? ""]);
const nodeTitle = (text) => text.trim().replace(/\s+/gu, " ").slice(0, 120) || "제목 없는 기록";

export const isUniversePeriod = (period) => ["all", "year", "month", "week", "day"].includes(period);

export function universeRange(anchor, period) {
  if (period === "year") {
    const year = anchor.slice(0, 4);
    return { start: year + "-01-01", end: year + "-12-31", label: year + "년" };
  }
  if (period === "month") {
    const start = anchor.slice(0, 7) + "-01";
    return {
      start,
      end: addDays(formatDate(addMonths(parseDate(start), 1)), -1),
      label: start.slice(0, 4) + "년 " + Number(start.slice(5, 7)) + "월",
    };
  }
  if (period === "week") {
    const week = weekIdOf(anchor);
    const range = weekRange(week);
    return { ...range, label: `${range.start} – ${range.end}` };
  }
  return period === "day" ? { start: anchor, end: anchor, label: anchor } : { label: "전체 기간" };
}

export function shiftUniverseDate(anchor, period, step) {
  if (period === "year") return formatDate(addYears(parseDate(anchor), step));
  if (period === "month") return formatDate(addMonths(parseDate(anchor), step));
  return addDays(anchor, step * (period === "week" ? 7 : 1));
}

export function buildUniverse(rows) {
  const tables = new Map();
  for (const row of rows) {
    if (!row.value) continue;
    if (!tables.has(row.table)) tables.set(row.table, []);
    tables.get(row.table).push(row);
  }
  const table = (name) => tables.get(name) ?? [];
  const nodes = new Map();
  const refs = new Map();
  const links = new Map();
  const sources = new Map();
  const children = new Map();
  const noteRefs = new Map();
  function add(kind, key, id, data, week) {
    const node = { kind, key, id, week, ...data };
    nodes.set(key, node);
    refs.set(refKey(kind, id, week), node);
    return node;
  }
  const find = (kind, id, week) =>
    id ? refs.get(refKey(kind, id, kind === "note" ? week : undefined)) : undefined;
  function connect(from, to, label, direction = "none", note = "", relationKey) {
    if (!from || !to || from.key === to.key) return;
    for (const [here, other, side] of [
      [from, to, "out"],
      [to, from, "in"],
    ]) {
      if (!links.has(here.key)) links.set(here.key, []);
      links
        .get(here.key)
        .push({ node: other, label, direction: direction === "one" ? side : direction, note, relationKey });
    }
  }
  const workOf = (node) => find("category", node.category);
  for (const { key, value: c } of table("category"))
    add("category", key, c.id, { title: c.name, text: c.name, color: c.color, category: c.id });
  for (const { key, value: t } of table("tag"))
    add("tag", key, t.id, { title: "#" + t.name, text: "#" + t.name, comparison: t.name });

  const entries = [...table("entry_item")].filter(
    ({ value }) => dateKey.test(value.date) && typeof value.text === "string",
  );
  entries.sort(
    (a, b) =>
      a.value.date.localeCompare(b.value.date) ||
      a.value.category_id.localeCompare(b.value.category_id) ||
      a.value.seq - b.value.seq ||
      a.key.localeCompare(b.key),
  );
  let cell;
  let parent;
  let parentText = "";
  for (const { key, value: e } of entries) {
    const location = `${e.date}|${e.category_id}`;
    if (location !== cell) {
      parent = undefined;
      parentText = "";
      cell = location;
    }
    const depth = Number(e.depth) > 0 ? 1 : 0;
    const node = add("entry", key, e.id, {
      title: nodeTitle(e.text),
      text: e.text,
      date: e.date,
      category: e.category_id,
      depth,
      parent: depth ? parent?.key : undefined,
      comparison: `${depth}|${e.text}|${depth ? parentText : ""}`,
      groupKey:
        !depth && e.text.trim()
          ? hash(["universe-title", [e.category_id, e.text.normalize("NFC").trim().replace(/\s+/gu, " ")]])
          : null,
      location,
    });
    if (depth && parent) {
      if (!children.has(parent.key)) children.set(parent.key, []);
      children.get(parent.key).push(node);
      connect(node, parent, "본 항목");
    } else connect(node, workOf(node), "소속 업무");
    if (!depth) {
      parent = node;
      parentText = e.text;
    }
  }

  for (const { value } of table("week_note")) {
    const week = value.week_id;
    if (!/^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(week)) continue;
    const date = weekStart(week);
    for (const box of value.boxes) {
      add(
        "note",
        hash(["note-box", [week, box.id]]),
        box.id,
        {
          title: box.title,
          text: box.body,
          comparison: box.comparison,
          location: week,
          date,
          until: addDays(date, 6),
        },
        week,
      );
    }
    for (const edge of value.edges)
      connect(find("note", edge.from, week), find("note", edge.to, week), "메모 관계", edge.dir, edge.label);
  }
  for (const { key, value: item } of table("cabinet_item"))
    add("cabinet", key, item.id, {
      title: item.title,
      text: item.title,
      cabinetKind: item.kind,
      contentFp: item.content_fp,
    });
  for (const { key, value: card } of table("knowledge_card"))
    add("card", key, card.id, {
      title: card.title,
      text: card.summary,
      date: card.updated_at?.slice(0, 10),
    });

  for (const { value: t } of table("category_tag"))
    connect(find("category", t.category_id), find("tag", t.tag_id), "업무 태그");
  for (const { value: c } of table("cabinet_link")) {
    connect(find("cabinet", c.item_id), find("category", c.category_id), "자료에 연결된 업무");
    connect(find("cabinet", c.item_id), find("entry", c.entry_id), "자료에 연결된 기록");
  }
  for (const { value: l } of table("note_entry_link")) {
    const note = find("note", l.box_id, l.note_week_id);
    if (!note) continue;
    if (!noteRefs.has(note.key)) noteRefs.set(note.key, []);
    noteRefs.get(note.key).push(l);
    connect(note, find("entry", l.entry_id), "메모에 연결된 기록");
  }
  for (const { key, value: r } of table("universe_relation")) {
    const label = relationLabels[r.relation_type];
    if (label)
      connect(
        find(r.from_kind, r.from_id, r.from_week),
        find(r.to_kind, r.to_id, r.to_week),
        label,
        r.relation_type === "related" ? "none" : "one",
        r.note,
        key,
      );
  }
  for (const { value: c } of table("knowledge_card_category"))
    connect(find("card", c.card_id), find("category", c.category_id), "카드 관련 업무");
  for (const { value: source } of table("knowledge_card_source")) {
    const card = find("card", source.card_id);
    const original = find(source.source_kind, source.source_id, source.source_week);
    if (!card) continue;
    if (!sources.has(card.key)) sources.set(card.key, []);
    sources.get(card.key).push({ source, original });
    connect(card, original, "지식 카드 출처", "one");
  }
  return { nodes, links, children, sources, noteRefs };
}

export function browseUniverse(graph, { range, kind, work, tag, query }) {
  const groups = new Map();
  const others = [];
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const matchesText = (node) =>
    terms.every((term) => (node.title + " " + node.text).toLocaleLowerCase().includes(term));
  const tagged = tag && [...graph.nodes.values()].find((node) => node.kind === "tag" && node.id === tag);
  const taggedWorks = new Set(
    (graph.links.get(tagged?.key) ?? [])
      .filter(({ node, label }) => node.kind === "category" && label === "업무 태그")
      .map(({ node }) => node.id),
  );
  for (const node of graph.nodes.values()) {
    if (kind && kind !== node.kind) continue;
    if (node.date && range.start && (node.date > range.end || (node.until ?? node.date) < range.start))
      continue;
    if (
      work &&
      node.category !== work &&
      !graph.links.get(node.key)?.some(({ node: other }) => other.category === work)
    )
      continue;
    if (node.parent) continue;
    if (
      tag &&
      node !== tagged &&
      !taggedWorks.has(node.category) &&
      !graph.links.get(node.key)?.some(({ node: other }) => taggedWorks.has(other.category))
    )
      continue;
    const children = graph.children.get(node.key) ?? [];
    if (node.kind === "entry" && !node.text.trim() && !children.some(({ text }) => text.trim())) continue;
    if (!matchesText(node) && !children.some(matchesText)) continue;
    const key = node.groupKey;
    if (!key) {
      others.push(node);
      continue;
    }
    if (!groups.has(key)) groups.set(key, { ...node, key, members: [] });
    groups.get(key).members.push(node);
  }
  for (const group of groups.values()) {
    group.members.sort((a, b) => b.date.localeCompare(a.date));
    group.date = group.members[0].date;
  }
  const sorted = [...groups.values(), ...others].sort(
    (a, b) =>
      (b.date ?? "").localeCompare(a.date ?? "") ||
      compareText(a.title, b.title) ||
      a.key.localeCompare(b.key),
  );
  return { sorted, groups };
}

export function sourceStatus(graph, { source, original }) {
  if (!original) return "원문 없음";
  let contentFp = original.contentFp;
  if (original.kind === "note" && original.comparison !== undefined) {
    const refs = [...(graph.noteRefs.get(original.key) ?? [])].sort(
      (a, b) =>
        (a.created_at ?? "").localeCompare(b.created_at ?? "") || a.entry_id.localeCompare(b.entry_id),
    );
    contentFp = fingerprint(original.comparison + refs.map(({ entry_id }) => entry_id).join(","));
  }
  if (["entry", "tag", "category"].includes(original.kind))
    contentFp = fingerprint(original.comparison ?? original.text);
  if (!contentFp || !source.content_fp || !source.location_fp) return "비교 제한";
  if (contentFp !== source.content_fp) return "내용 변경";
  if (fingerprint(original.location ?? "") !== source.location_fp) return "위치 변경";
  return "일치";
}

export function originalLink(workspace, node, anchor) {
  const params = new URLSearchParams({ date: node.date || anchor });
  const route =
    { entry: "day", note: "notes", cabinet: "cabinet", card: "knowledge" }[node.kind] ?? "universe";
  const field = { entry: "record", cabinet: "material", card: "card" }[node.kind];
  if (field) params.set(field, node.originalKey ?? node.key);
  if (node.kind === "entry") params.set("from", "universe");
  if (route === "universe") params.set("node", node.originalKey ?? node.key);
  const fragment = node.kind === "note" ? "#memo-" + encodeURIComponent(node.id) : "";
  return `/app/${workspace}/${route}?${params}${fragment}`;
}

export function mergeUniverseSpaces(spaces) {
  const merged = { nodes: new Map(), links: new Map(), children: new Map() };
  for (const { id, name, records } of spaces) {
    const graph = buildUniverse(records);
    const scope = (key) => key && hash(["space-node", [id, key]]);
    const nodes = new Map();
    for (const node of graph.nodes.values()) {
      const scoped = {
        ...node,
        key: scope(node.key),
        originalKey: node.key,
        spaceId: id,
        spaceName: name,
        groupKey: scope(node.groupKey),
        parent: scope(node.parent),
      };
      nodes.set(node.key, scoped);
      merged.nodes.set(scoped.key, scoped);
    }
    for (const [key, links] of graph.links)
      merged.links.set(
        scope(key),
        links.map((link) => ({ ...link, node: nodes.get(link.node.key) })),
      );
    for (const [key, children] of graph.children)
      merged.children.set(
        scope(key),
        children.map((node) => nodes.get(node.key)),
      );
  }
  return merged;
}
