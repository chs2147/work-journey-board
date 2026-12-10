import { randomUUID } from "node:crypto";
import { URL } from "node:url";
import { CARD_LIMITS, cardProblem, fingerprint } from "../src/domain/knowledgeCard.ts";
import { boxName, boxText, parseNoteDoc } from "../src/domain/note.ts";
import { hash } from "../poc/v2-sync/hash-core.mjs";

const ref = (kind, id, week = null) => hash([kind, [id, week]]);
const kinds = { entry: "기록", note: "주간 메모", cabinet: "Cabi.NET", category: "업무", tag: "태그" };
const clip = (text, size) => [...text].slice(0, size).join("");
const trim = (value) => (typeof value === "string" ? value.trim() : "");
const publicNote = (text) =>
  text.replace(/https?:\/\/[^\s]+/gi, (address) => {
    try {
      const parsed = new URL(address);
      if (!parsed.username && !parsed.password) return address;
    } catch {
      // The original is still kept in the source record.
    }
    return "[웹에서 숨긴 주소]";
  });

export function knowledgePlan(rows, request) {
  const records = (table) =>
    rows.filter((row) => row.table === table && row.value && row.value.deleted_at == null);
  const sourceInfo = new Map();
  const categories = records("category");
  const names = new Map(categories.map(({ value }) => [value.id, value.name]));
  const remember = (kind, id, week, text, content, location, locator) => {
    sourceInfo.set(ref(kind, id, week), { kind, id, week, text, content, location, locator });
  };
  for (const { value } of categories)
    remember("category", value.id, null, value.name, value.name, "", "업무");
  for (const { value } of records("tag"))
    remember("tag", value.id, null, "# " + value.name, value.name, "", "태그");
  for (const { value } of records("cabinet_item"))
    remember("cabinet", value.id, null, value.title, value.title + "|" + value.target, "", "Cabi.NET");
  const entries = records("entry_item").sort(
    (a, b) =>
      a.value.date.localeCompare(b.value.date) ||
      a.value.category_id.localeCompare(b.value.category_id) ||
      a.value.seq - b.value.seq,
  );
  let cell;
  let parent = "";
  for (const { value } of entries) {
    const location = value.date + "|" + value.category_id;
    if (location !== cell) {
      cell = location;
      parent = "";
    }
    remember(
      "entry",
      value.id,
      null,
      value.text,
      value.depth + "|" + value.text + "|" + (value.depth ? parent : ""),
      location,
      (names.get(value.category_id) ?? "") + " · " + value.date,
    );
    if (!value.depth) parent = value.text;
  }
  const memoLinks = records("note_entry_link").sort(
    (a, b) =>
      (a.value.created_at ?? "").localeCompare(b.value.created_at ?? "") ||
      a.value.entry_id.localeCompare(b.value.entry_id),
  );
  for (const { value } of records("week_note")) {
    for (const box of parseNoteDoc(value.doc).boxes) {
      const text = boxText(box).trim() || boxName(box);
      const refs = memoLinks
        .filter((link) => link.value.note_week_id === value.week_id && link.value.box_id === box.id)
        .map((link) => link.value.entry_id)
        .join(",");
      remember(
        "note",
        box.id,
        value.week_id,
        publicNote(text),
        box.kind + "|" + text + "|" + (box.kind === "link" ? box.url + "|" + box.note : "") + "|" + refs,
        value.week_id,
        "주간 메모 " + value.week_id,
      );
    }
  }
  const card = request.card ? records("knowledge_card").find(({ key }) => key === request.card) : null;
  if (request.card && !card) return null;
  const oldSources = records("knowledge_card_source")
    .filter(({ value }) => value.card_id === card?.value.id)
    .sort((a, b) => a.value.sort_order - b.value.sort_order);
  const oldCategory = records("knowledge_card_category").filter(
    ({ value }) => value.card_id === card?.value.id,
  );
  const oldKey = ({ value }) => ref(value.source_kind, value.source_id, value.source_week);
  const label = (source) =>
    clip(source.text.replace(/\s+/g, " "), 90) + " · " + kinds[source.kind] + " · " + source.locator;
  if (request.action === "knowledge-options") {
    const query = trim(request.query).slice(0, 120).toLocaleLowerCase();
    const candidates = [];
    for (const [key, source] of [...sourceInfo].reverse()) {
      const text = label(source);
      if (text.toLocaleLowerCase().includes(query)) candidates.push({ key, label: text });
      if (candidates.length === 80) break;
    }
    return {
      card:
        card &&
        Object.fromEntries(
          ["title", "summary", "body", "conditions", "status", "card_type"].map((name) => [
            name,
            card.value[name],
          ]),
        ),
      selected: oldSources.map((row) => ({
        key: oldKey(row),
        label: sourceInfo.has(oldKey(row))
          ? label(sourceInfo.get(oldKey(row)))
          : clip(row.value.excerpt ?? "원본 없음", 90) + " · 원본 없음",
      })),
      categories: [...names].map(([id, name]) => ({
        id,
        name,
        selected: oldCategory.some(({ value }) => value.category_id === id),
      })),
      candidates,
    };
  }
  if (request.action !== "knowledge-save") return null;
  const { fields, selected, categories: categoryIds, refresh } = request;
  if (
    !fields ||
    !Array.isArray(selected) ||
    !Array.isArray(categoryIds) ||
    !Array.isArray(refresh) ||
    selected.length > CARD_LIMITS.maxSources ||
    refresh.length > CARD_LIMITS.maxSources ||
    categoryIds.length > 500 ||
    categoryIds.some((id) => !names.has(id))
  )
    return null;
  const previous = new Map(oldSources.map((row) => [oldKey(row), row]));
  const lookup = selected.map(
    (key) =>
      sourceInfo.get(key) ??
      (previous.has(key)
        ? {
            kind: previous.get(key).value.source_kind,
            id: previous.get(key).value.source_id,
            week: previous.get(key).value.source_week,
          }
        : null),
  );
  if (lookup.some((source) => !source)) return null;
  const draft = {
    type: fields.type,
    status: fields.status,
    title: trim(fields.title),
    summary: trim(fields.summary),
    conditions: trim(fields.conditions),
    body: trim(fields.body),
    sources: lookup.map(({ kind, id, week }) => ({ kind, sourceId: id, week })),
  };
  if (
    cardProblem(draft) ||
    ["title", "summary", "conditions", "body"].some((name) => draft[name].includes("\0"))
  )
    return null;
  const id = card?.value.id ?? randomUUID();
  const now = new Date().toISOString();
  const indexed = new Map(rows.map((row) => [row.table + ":" + row.key, row]));
  function patch(table, ids, value) {
    const key = hash([table, ids]);
    return { table, key, value, baseRev: indexed.get(table + ":" + key)?.rev ?? null };
  }
  const changes = [
    patch("knowledge_card", [id], {
      ...card?.value,
      id,
      card_type: draft.type,
      title: draft.title,
      body: draft.body,
      conditions: draft.conditions,
      summary: draft.summary,
      status: draft.status,
      revision: (card?.value.revision ?? 0) + 1,
      created_at: card?.value.created_at ?? now,
      updated_at: now,
      deleted_at: null,
      reviewed_at:
        draft.status === "reviewed"
          ? card?.value.status === "reviewed"
            ? card.value.reviewed_at
            : now
          : draft.status === "draft"
            ? null
            : (card?.value.reviewed_at ?? null),
    }),
  ];
  const keepCategories = new Set(categoryIds);
  for (const { value } of oldCategory) {
    if (keepCategories.delete(value.category_id)) continue;
    changes.push(patch("knowledge_card_category", [id, value.category_id], null));
  }
  for (const category of keepCategories)
    changes.push(patch("knowledge_card_category", [id, category], { card_id: id, category_id: category }));
  for (const row of oldSources)
    if (!selected.includes(oldKey(row))) changes.push(patch("knowledge_card_source", [row.value.id], null));
  for (const [index, key] of selected.entries()) {
    const old = previous.get(key)?.value;
    if (old && !refresh.includes(key)) {
      if (old.sort_order !== index + 1)
        changes.push(patch("knowledge_card_source", [old.id], { ...old, sort_order: index + 1 }));
      continue;
    }
    const source = sourceInfo.get(key);
    if (!source) return null;
    const sourceId = old?.id ?? randomUUID();
    changes.push(
      patch("knowledge_card_source", [sourceId], {
        id: sourceId,
        card_id: id,
        source_kind: source.kind,
        source_id: source.id,
        source_week: source.week,
        excerpt: clip(source.text, CARD_LIMITS.excerpt),
        content_fp: fingerprint(source.content),
        location_fp: fingerprint(source.location),
        locator_json: JSON.stringify({ label: source.locator }),
        sort_order: index + 1,
        captured_at: now,
      }),
    );
  }
  return { changes, preview: [], cardKey: changes[0].key, summary: "지식 카드와 출처를 저장합니다." };
}
