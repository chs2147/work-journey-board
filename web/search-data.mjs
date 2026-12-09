/* global URLSearchParams */

import { searchTerms, snippet } from "../src/domain/search";
import { weekIdOf, weekRange } from "../src/domain/week";
import { noteAnchor } from "./public/note-anchor.js";

export { snippet };

export const searchTypes = {
  record: "업무 기록",
  memo: "메모",
  note: "업무노트",
  knowledge: "지식 카드",
};

export const cardTypes = {
  solution: "해결법",
  decision: "의사결정",
  learning: "배운 점",
  guide: "업무 길잡이",
};
export const cardStatuses = { draft: "초안", reviewed: "검토함", archived: "보관" };

export function validSearchDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function weekStart(week) {
  if (typeof week !== "string" || !/^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(week)) return null;
  const { start } = weekRange(week);
  return weekIdOf(start) === week ? start : null;
}

const dated = (timestamp) => {
  const date = typeof timestamp === "string" ? timestamp.slice(0, 10) : null;
  return validSearchDate(date) ? date : null;
};

const field = (name, text) => ({ name, text });

function groupLinks(rows, owner, target) {
  const groups = new Map();
  for (const row of rows) {
    const id = owner(row);
    const value = target(row);
    if (!id || !value) continue;
    if (!groups.has(id)) groups.set(id, new Set());
    groups.get(id).add(value);
  }
  return groups;
}

export function buildSearchIndex(workspace, rows) {
  const byTable = new Map();
  for (const row of rows) {
    if (!row.value) continue;
    if (!byTable.has(row.table)) byTable.set(row.table, []);
    byTable.get(row.table).push(row);
  }
  const table = (name) => byTable.get(name) ?? [];
  const categories = new Map(table("category").map(({ value }) => [value.id, value]));
  const tags = new Map(table("tag").map(({ value }) => [value.id, value.name]));
  const entries = new Map(table("entry_item").map(({ value }) => [value.id, value.category_id]));
  const categoryTags = groupLinks(
    table("category_tag"),
    ({ value }) => value.category_id,
    ({ value }) => tags.get(value.tag_id),
  );
  const memoCategories = groupLinks(
    table("note_entry_link"),
    ({ value }) => JSON.stringify([value.note_week_id, value.box_id]),
    ({ value }) => entries.get(value.entry_id),
  );
  const cardCategories = groupLinks(
    table("knowledge_card_category"),
    ({ value }) => value.card_id,
    ({ value }) => value.category_id,
  );
  const hits = [];
  const link = (view, date, params = {}, fragment) => {
    const query = new URLSearchParams({ ...(date ? { date } : {}), ...params, from: "search" });
    return `/app/${workspace}/${view}?${query}${fragment ? "#" + encodeURIComponent(fragment) : ""}`;
  };
  function add(kind, date, title, href, works, fields, recordKey, detailDate = date) {
    const workIds = [...works].filter((id) => categories.has(id));
    const names = workIds.map((id) => categories.get(id));
    const terms = [
      ...fields,
      ...names.map(({ name }) => field("업무", name)),
      ...[...new Set(workIds.flatMap((id) => [...(categoryTags.get(id) ?? [])]))].map((tag) =>
        field("태그", tag),
      ),
    ].filter(({ text }) => typeof text === "string" && text.trim());
    hits.push({
      kind,
      date,
      title,
      href,
      workIds,
      recordKey,
      detailDate,
      names: names.map(({ name }) => name),
      color: names[0]?.color,
      fields: terms,
      searchable: terms.map(({ text }) => text.toLowerCase()).join("\n"),
    });
  }

  for (const { key, value } of table("entry_item")) {
    if (!validSearchDate(value.date)) continue;
    add(
      "record",
      value.date,
      "",
      link("day", value.date, { record: key }),
      [value.category_id],
      [field("본문", value.text)],
      key,
    );
  }
  for (const { value } of table("week_note")) {
    const date = weekStart(value.week_id);
    if (!date) continue;
    for (const box of value.boxes ?? []) {
      if (!box.id) continue;
      const works = memoCategories.get(JSON.stringify([value.week_id, box.id])) ?? [];
      add(
        "memo",
        date,
        box.title || (box.caption ? "이미지 설명" : "주간 메모"),
        link("notes", date, {}, noteAnchor(box.id)),
        works,
        [
          field("제목", box.title),
          field("본문", box.body),
          field("설명", box.caption),
          field("주소", box.url),
        ],
        null,
        value.week_id,
      );
    }
    for (const edge of value.edges ?? []) {
      if (!edge.label) continue;
      const works = memoCategories.get(JSON.stringify([value.week_id, edge.from])) ?? [];
      add(
        "memo",
        date,
        "메모 연결",
        link("notes", date, {}, noteAnchor(edge.from)),
        works,
        [field("연결 이름", edge.label)],
        null,
        value.week_id,
      );
    }
  }
  for (const { value } of table("day_memo")) {
    if (!validSearchDate(value.date)) continue;
    add(
      "memo",
      value.date,
      "데일리 메모",
      link("day", value.date, {}, "day-memo"),
      [],
      [field("본문", value.text)],
    );
  }
  for (const { key, value } of table("cabi_note")) {
    const date = dated(value.updated_at);
    add(
      "note",
      date,
      value.title || "업무노트",
      link("cabinet", date, { material: key }),
      [value.category_id],
      [field("제목", value.title), field("본문", value.text)],
    );
  }
  for (const { key, value } of table("knowledge_card")) {
    const date = dated(value.updated_at) ?? dated(value.created_at);
    add(
      "knowledge",
      date,
      value.title || "지식 카드",
      link("knowledge", date, { card: key }),
      cardCategories.get(value.id) ?? [],
      [
        field("제목", value.title),
        field("요약", value.summary),
        field("적용 조건", value.conditions),
        field("본문", value.body),
      ],
    );
  }
  return hits.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

export function findSearchHits(index, query, { type, work, range }) {
  const terms = searchTerms(query);
  if (!terms.length && query.trim()) terms.push(query.trim().toLowerCase());
  const hits = terms.length
    ? index.filter(
        (hit) =>
          (!type || hit.kind === type) &&
          (!work || hit.workIds.includes(work)) &&
          (!range || (hit.date >= range[0] && hit.date <= range[1])) &&
          terms.every((term) => hit.searchable.includes(term)),
      )
    : [];
  const pattern = terms.length
    ? new RegExp(
        terms
          .toSorted((a, b) => b.length - a.length)
          .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("|"),
        "giu",
      )
    : null;
  return { hits, terms, pattern };
}

export function matchedSearchFields(hit, terms) {
  const lower = hit.fields.map(({ text }) => text.toLowerCase());
  const complete = lower.findIndex((text) => terms.every((term) => text.includes(term)));
  if (complete >= 0) return [hit.fields[complete]];
  const remaining = new Set(terms);
  return hit.fields.filter((_, index) => {
    const found = [...remaining].filter((term) => lower[index].includes(term));
    for (const term of found) remaining.delete(term);
    return found.length;
  });
}
