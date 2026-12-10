import { randomUUID } from "node:crypto";
import { URL } from "node:url";
import { appendCopies } from "../src/domain/items.ts";
import { copyablePrevious } from "../src/domain/previousItems.ts";
import { activeOn, groupRange, ruleDate, rulesToCreate, ruleTiming } from "../src/domain/recurrence.ts";
import { addDays, weekIdOf, weekStart } from "../src/domain/week.ts";
import { parseTaskTemplate, validTaskTemplates } from "../src/domain/taskTemplate.ts";
import { nextColorKey } from "../src/shared/palette.ts";
import { hash } from "../poc/v2-sync/hash-core.mjs";

const keyOf = (table, ids) => hash([table, ids]);
const settingsKey = keyOf("app_meta", ["settings"]);
const trim = (value) => String(value ?? "").trim();
const lower = (value) => trim(value).toLocaleLowerCase();
const maxOrder = (rows) => Math.max(0, ...rows.map(({ value }) => Number(value.sort_order) || 0));
const hasDate = (date) =>
  typeof date === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  !Number.isNaN(Date.parse(date)) &&
  new Date(date).toISOString().slice(0, 10) === date;
const itemDraft = ({ value }) => ({
  id: value.id,
  depth: value.depth,
  text: value.text,
  flagged: Boolean(value.flagged),
  flagDoneAt: value.flag_done_at,
});

export function journalPlan(rows, request) {
  const active = (table) => rows.filter((row) => row.table === table && row.value != null);
  const indexed = new Map(rows.map((row) => [row.table + ":" + row.key, row]));
  const stamp = new Date().toISOString();
  const changes = new Map();
  const write = (table, ids, value) => {
    const key = keyOf(table, ids);
    const scope = table + ":" + key;
    changes.set(scope, { table, key, baseRev: indexed.get(scope)?.rev ?? null, value });
  };
  const update = (row, patch) =>
    changes.set(row.table + ":" + row.key, {
      table: row.table,
      key: row.key,
      baseRev: row.rev,
      value: { ...row.value, ...patch },
    });
  const categories = active("category");
  const entries = active("entry_item");
  const entriesFor = (date, category) =>
    entries
      .filter(({ value }) => value.category_id === category && value.date === date)
      .sort((a, b) => a.value.seq - b.value.seq || a.key.localeCompare(b.key));
  const periods = active("category_period");
  const periodsByCategory = new Map(
    categories.map(({ value }) => [
      value.id,
      periods
        .filter((row) => row.value.category_id === value.id)
        .map(({ value }) => ({ startDate: value.start_date, endDate: value.end_date })),
    ]),
  );
  const ruleRows = active("recurrence");
  const lines = active("recurrence_line");
  const rules = ruleRows.map(({ value }) => ({
    id: value.id,
    categoryId: value.category_id,
    weekday: value.weekday,
    startWeek: value.start_week,
    endWeek: value.end_week,
    flagOnCreate: Boolean(value.flag_on_create),
    lines: lines
      .filter((row) => row.value.recurrence_id === value.id)
      .sort((a, b) => a.value.seq - b.value.seq)
      .map(({ value }) => ({ depth: value.depth, text: value.text })),
  }));
  const settings = indexed.get("app_meta:" + settingsKey)?.value;
  let config;
  try {
    config = JSON.parse(settings?.value ?? "{}");
  } catch {
    config = {};
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) config = {};
  const templates = validTaskTemplates(config.ui?.taskTemplates);
  const action = request.action;
  const date = request.date;
  const preview = [];
  let summary = "";
  const result = () => ({ changes: [...changes.values()], summary, preview: preview.slice(0, 60) });
  const addEntry = (category, day, item, seq, rule = null) => {
    const id = item.id ?? randomUUID();
    write("entry_item", [id], {
      id,
      category_id: category,
      date: day,
      seq,
      depth: item.depth,
      text: item.text,
      flagged: item.flagged || item.dueDate ? 1 : 0,
      flag_done_at: null,
      completion_was_flagged: 1,
      recurrence_id: rule,
      due_date: item.dueDate ?? null,
      start_time: null,
      kanban_section_id: null,
      import_id: null,
      created_at: stamp,
      updated_at: stamp,
    });
    preview.push({ date: day, text: item.text, depth: item.depth });
  };
  const nextSequence = (day, category) => (entriesFor(day, category).at(-1)?.value.seq ?? 0) + 1;

  if (action === "options") {
    if (!hasDate(date)) return null;
    return {
      templates,
      groups: entries
        .filter(({ value }) => value.date === date && value.depth === 0 && trim(value.text))
        .map(({ key, value }) => ({
          key,
          text: value.text,
          category: categories.find((c) => c.value.id === value.category_id)?.value.name,
        })),
      categories: categories
        .filter(({ value }) => activeOn(periodsByCategory.get(value.id), date))
        .map(({ value }) => ({ id: value.id, name: value.name })),
      rules: rules
        .filter((rule) => rule.lines.length)
        .map((rule) => ({
          id: rule.id,
          text: rule.lines[0].text,
          start: rule.startWeek,
          endDate: rule.endWeek ? weekStart(rule.endWeek) : "",
          day: rule.weekday,
          important: rule.flagOnCreate,
        })),
    };
  }
  if (!hasDate(date)) return null;

  if (action === "repeat-create") {
    const source = indexed.get("entry_item:" + request.source)?.value;
    if (!source || source.depth !== 0 || source.recurrence_id || !trim(source.text)) return null;
    const cell = entriesFor(source.date, source.category_id);
    const { start, end } = groupRange(
      cell.map(itemDraft),
      cell.findIndex(({ value }) => value.id === source.id),
    );
    const group = cell.slice(start, end + 1).filter(({ value }) => trim(value.text));
    if (!group.length || group.length > 100 || group.some(({ value }) => value.recurrence_id)) return null;
    const id = randomUUID();
    const timing = ruleTiming(source.date);
    write("recurrence", [id], {
      id,
      category_id: source.category_id,
      weekday: timing.weekday,
      start_week: timing.startWeek,
      end_week: null,
      flag_on_create: request.important === true ? 1 : 0,
      created_at: stamp,
      updated_at: stamp,
    });
    group.forEach((row, index) => {
      write("recurrence_line", [id, index + 1], {
        recurrence_id: id,
        seq: index + 1,
        depth: row.value.depth,
        text: row.value.text,
      });
      update(row, { recurrence_id: id, updated_at: stamp });
      preview.push(itemDraft(row));
    });
    summary = timing.startWeek + "부터 매주 반복합니다.";
    return result();
  }
  if (action === "repeat-update") {
    const row = ruleRows.find(({ value }) => value.id === request.rule);
    const first = lines.find(({ value }) => value.recurrence_id === request.rule && value.seq === 1);
    const text = trim(request.text);
    if (
      !row ||
      !first ||
      !text ||
      [...text].length > 2000 ||
      text.includes("\0") ||
      typeof request.important !== "boolean" ||
      !Number.isInteger(request.day) ||
      request.day < 1 ||
      request.day > 7 ||
      (request.end !== "" && (!hasDate(request.end) || weekIdOf(request.end) < row.value.start_week))
    )
      return null;
    update(row, {
      weekday: request.day,
      flag_on_create: request.important ? 1 : 0,
      end_week: request.end ? weekIdOf(request.end) : null,
      updated_at: stamp,
    });
    if (first.value.text !== text) update(first, { text });
    return { ...result(), summary: "앞으로 생성할 반복 기록의 문구·요일·종료 주·중요 표시를 변경합니다." };
  }
  if (action === "repeat-delete") {
    if (!ruleRows.some(({ value }) => value.id === request.rule)) return null;
    for (const row of entries.filter(({ value }) => value.recurrence_id === request.rule))
      update(row, { recurrence_id: null });
    for (const { value } of lines.filter(({ value }) => value.recurrence_id === request.rule))
      write("recurrence_line", [value.recurrence_id, value.seq], null);
    for (const { value } of active("recurrence_week").filter(
      ({ value }) => value.recurrence_id === request.rule,
    ))
      write("recurrence_week", [value.recurrence_id, value.week_id], null);
    write("recurrence", [request.rule], null);
    return { ...result(), summary: "반복 규칙을 삭제합니다. 이미 생성한 업무 기록은 유지됩니다." };
  }
  if (action === "repeat-apply") {
    const week = weekIdOf(date);
    const made = new Set(
      active("recurrence_week")
        .filter(({ value }) => value.week_id === week)
        .map(({ value }) => value.recurrence_id),
    );
    const next = new Map();
    for (const rule of rulesToCreate(rules, week, made, periodsByCategory).filter(
      ({ lines }) => lines.length,
    )) {
      const day = ruleDate(rule, week);
      const cell = day + ":" + rule.categoryId;
      let seq = next.get(cell) ?? nextSequence(day, rule.categoryId);
      rule.lines.forEach((line, index) =>
        addEntry(
          rule.categoryId,
          day,
          { ...line, flagged: index === 0 && rule.flagOnCreate },
          seq++,
          rule.id,
        ),
      );
      next.set(cell, seq);
      write("recurrence_week", [rule.id, week], { recurrence_id: rule.id, week_id: week, created_at: stamp });
    }
    return {
      ...result(),
      summary: preview.length
        ? week + " 반복 기록 " + preview.length + "개를 추가합니다."
        : "추가할 반복 기록이 없습니다.",
    };
  }
  if (action === "carry") {
    const selected = new Set(
      categories
        .filter(
          ({ value }) =>
            (!request.category || request.category === value.id) &&
            activeOn(periodsByCategory.get(value.id), date),
        )
        .map(({ value }) => value.id),
    );
    const excluded = new Set(
      active("day_mark")
        .filter(({ value }) => ["leave", "holiday", "other"].includes(value.kind))
        .map(({ value }) => value.date),
    );
    if (request.source && (!hasDate(request.source) || request.source >= date)) return null;
    const prior =
      request.source ||
      entries
        .map(({ value }) => value)
        .filter(
          (value) =>
            selected.has(value.category_id) &&
            !excluded.has(value.date) &&
            value.date >= addDays(date, -28) &&
            value.date < date &&
            trim(value.text),
        )
        .map(({ date }) => date)
        .sort()
        .at(-1);
    if (!prior) return { ...result(), summary: "가져올 직전 기록이 없습니다." };
    for (const category of selected) {
      const existing = entriesFor(date, category);
      const byId = new Map(existing.map((row) => [row.value.id, row]));
      const copyable = copyablePrevious(entriesFor(prior, category).map(itemDraft));
      const copied = appendCopies(existing.map(itemDraft), copyable.items, randomUUID);
      const added = new Map(copied.mapping.map(({ source, target }) => [target, source]));
      if (!added.size) continue;
      copied.items.forEach((item, index) => {
        const old = byId.get(item.id);
        if (old) {
          if (old.value.seq !== index + 1) update(old, { seq: index + 1 });
        } else {
          addEntry(category, date, item, index + 1);
          const source = added.get(item.id);
          for (const { value } of active("note_entry_link").filter(({ value }) => value.entry_id === source))
            write("note_entry_link", [value.note_week_id, value.box_id, item.id], {
              ...value,
              entry_id: item.id,
              created_at: stamp,
            });
          for (const { value } of active("cabi_entry_link").filter(({ value }) => value.entry_id === source))
            write("cabi_entry_link", [value.board_id, value.box_id, item.id], {
              ...value,
              entry_id: item.id,
            });
          for (const { value } of active("cabinet_link").filter(({ value }) => value.entry_id === source)) {
            const id = randomUUID();
            write("cabinet_link", [id], { ...value, id, entry_id: item.id, created_at: stamp });
          }
        }
      });
    }
    return { ...result(), summary: prior + " 기록 중 새로 추가할 항목은 " + preview.length + "개입니다." };
  }

  if (action === "template-save" || action === "template-delete") {
    const name = trim(request.name);
    if (
      action === "template-save" &&
      (!name ||
        name.length > 30 ||
        typeof request.text !== "string" ||
        !trim(request.text) ||
        request.text.length > 20000 ||
        templates.length >= 20)
    )
      return null;
    if (action === "template-delete" && !templates.some(({ id }) => id === request.template)) return null;
    const list =
      action === "template-save"
        ? [...templates, { id: randomUUID(), name, body: request.text }]
        : templates.filter(({ id }) => id !== request.template);
    write("app_meta", ["settings"], {
      key: "settings",
      value: JSON.stringify({ ...config, ui: { ...config.ui, taskTemplates: list } }),
    });
    return {
      ...result(),
      summary:
        action === "template-save" ? "이 공간에 템플릿을 저장합니다." : "이 공간에서 템플릿을 삭제합니다.",
    };
  }

  if (action !== "template-import" || typeof request.text !== "string" || request.text.length > 50000)
    return null;
  const parsed = parseTaskTemplate(request.text, date);
  const task = parsed.plan;
  if (parsed.kind !== "template" || !task || parsed.problem) return null;
  const names = new Set(categories.map(({ value }) => lower(value.name)));
  const existing =
    request.existing === true &&
    categories.find(
      ({ value }) =>
        lower(value.name) === lower(task.name) &&
        periodsByCategory.get(value.id).some((p) => p.endDate === null),
    );
  const category = existing?.value?.id ?? randomUUID();
  const start = weekStart(weekIdOf(task.startDate));
  let categoryName = task.name;
  if (existing) {
    const first = periods
      .filter(({ value }) => value.category_id === category)
      .sort((a, b) => a.value.start_date.localeCompare(b.value.start_date))[0];
    if (first.value.start_date > start) update(first, { start_date: start });
  } else {
    for (let i = 2; names.has(lower(categoryName)); i++)
      categoryName = task.name.slice(0, 35) + " (" + i + ")";
    const period = randomUUID();
    write("category", [category], {
      id: category,
      name: categoryName,
      color: nextColorKey(categories.length),
      sort_order: maxOrder(categories) + 1,
      nudge_snoozed_until: null,
      created_at: stamp,
      updated_at: stamp,
    });
    write("category_period", [period], {
      id: period,
      category_id: category,
      start_date: start,
      end_date: null,
    });
  }
  const tags = active("tag");
  let order = maxOrder(tags);
  const categoryTags = new Set(
    active("category_tag")
      .filter(({ value }) => value.category_id === category)
      .map(({ value }) => value.tag_id),
  );
  const createdTags = new Map();
  for (const name of task.tags) {
    let tag =
      tags.find(({ value }) => lower(value.name) === lower(name))?.value.id ?? createdTags.get(lower(name));
    if (!tag) {
      tag = randomUUID();
      createdTags.set(lower(name), tag);
      write("tag", [tag], { id: tag, name, sort_order: ++order, created_at: stamp });
    }
    if (categoryTags.has(tag)) continue;
    categoryTags.add(tag);
    write("category_tag", [category, tag], { category_id: category, tag_id: tag });
  }
  const seq = nextSequence(task.startDate, category);
  task.items.forEach((item, i) => addEntry(category, task.startDate, item, seq + i));
  const cabinet = active("cabinet_item");
  const linked = new Set(
    active("cabinet_link")
      .filter(({ value }) => value.category_id === category)
      .map(({ value }) => value.item_id),
  );
  const targets = new Map(
    cabinet.filter(({ value }) => value.kind === "link").map(({ value }) => [value.target, value.id]),
  );
  let cabinetOrder = maxOrder(cabinet);
  for (const link of task.links) {
    const url = new URL(link.url);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) continue;
    const target = url.href;
    let item = targets.get(target);
    if (!item) {
      item = randomUUID();
      targets.set(target, item);
      write("cabinet_item", [item], {
        id: item,
        kind: "link",
        title: (trim(link.title) || target).slice(0, 200),
        target,
        sort_order: ++cabinetOrder,
        created_at: stamp,
        updated_at: stamp,
      });
    }
    if (linked.has(item)) continue;
    linked.add(item);
    const id = randomUUID();
    write("cabinet_link", [id], {
      id,
      item_id: item,
      category_id: category,
      entry_id: null,
      created_at: stamp,
    });
  }
  if (task.original.trim()) {
    const id = randomUUID();
    const content = {
      type: "doc",
      content: task.original.split(/\r?\n/).map((line) => ({
        type: "paragraph",
        ...(line && { content: [{ type: "text", text: line }] }),
      })),
    };
    write("cabi_note", [id], {
      id,
      title: categoryName + " 원문",
      category_id: category,
      content: JSON.stringify(content),
      plain_text: task.original,
      revision: 1,
      format_version: 1,
      delete_locked: 0,
      created_at: stamp,
      updated_at: stamp,
    });
  }
  summary =
    categoryName +
    " · " +
    task.startDate +
    "에 할 일 " +
    preview.length +
    "개, 자료 링크 " +
    linked.size +
    "개를 반영합니다.";
  return { ...result(), warnings: parsed.warnings };
}
