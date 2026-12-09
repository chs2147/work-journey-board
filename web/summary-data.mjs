import { basisText, buildWeeklySummary, finalVersion } from "../src/domain/aggregate";
import { dayMarkLine } from "../src/domain/dayMark";
import {
  buildTimeline,
  timelineCounts,
  timelineMarkdown,
  heatColumns,
  heatGrid,
  heatRange,
  journeyMap,
  journeySpan,
  defaultMapUnit,
} from "../src/domain/insights";
import { addDays, weekIdOf, weekTitle } from "../src/domain/week";
import { hash } from "../poc/v2-sync/hash-core.mjs";
import { journalData } from "./journal-data.mjs";

export function summaryData(rows, date, includeMemo) {
  const weekId = weekIdOf(date);
  const { week, includeMemo: preset } = journalData(rows.filter(({ value }) => value !== null));
  const { input, summary } = week(weekId);
  const row = rows.find(
    ({ key, table }) => table === "weekly_summary" && key === hash(["weekly_summary", [weekId]]),
  );
  const version = finalVersion(summary);
  return {
    weekId,
    label: weekId + " 주간 요약",
    title: weekTitle(weekId),
    input,
    markLine: dayMarkLine(input.dayMarks ?? []),
    includeMemo: includeMemo ?? preset,
    auto: buildWeeklySummary(input, { includeMemo: includeMemo ?? preset }),
    basis: hash(basisText(input)),
    version,
    edited: summary.editedText,
    ai: summary.aiText,
    savedBasis: row?.value?.edited_basis_hash ?? null,
    edit: row?.edit ?? null,
  };
}

export function progressData(rows, { date, from, to, categoryId, categoryIds, mapUnit, wholeWork = false }) {
  const table = (name) =>
    rows.filter(({ table, value }) => table === name && value).map(({ value }) => value);
  const categories = table("category").sort((a, b) => a.sort_order - b.sort_order);
  const span = { fromWeek: weekIdOf(from), toWeek: weekIdOf(to) };
  const allItems = table("entry_item");
  const items = allItems
    .filter((row) => row.date >= from && row.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
  const periods = table("category_period");
  const boxes = new Map();
  for (const { week_id, boxes: values } of table("week_note")) {
    if (Array.isArray(values)) boxes.set(week_id, new Map(values.map((value) => [value.id, value])));
  }
  const linked = new Map();
  for (const { note_week_id, box_id, entry_id } of table("note_entry_link")) {
    const box = boxes.get(note_week_id)?.get(box_id);
    if (!box?.text.trim()) continue;
    if (!linked.has(entry_id)) linked.set(entry_id, []);
    linked.get(entry_id).push(box);
  }
  for (const [id, values] of linked)
    linked.set(
      id,
      values.sort((a, b) => (Math.abs(a.y - b.y) <= 16 ? a.x - b.x : a.y - b.y)).map(({ text }) => text),
    );
  const marks = Object.fromEntries(
    table("day_mark")
      .filter((row) => row.date >= from && row.date <= to)
      .map(({ date, kind }) => [date, kind]),
  );
  return categories
    .filter(({ id }) => (categoryIds?.size ? categoryIds.has(id) : !categoryId || categoryId === id))
    .map((category) => {
      const { id, name } = category;
      const categoryPeriods = periods
        .filter(({ category_id }) => category_id === id)
        .map(({ start_date, end_date }) => ({
          categoryId: id,
          startDate: start_date,
          endDate: end_date ?? null,
        }))
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      const records = items
        .filter(({ category_id }) => category_id === id)
        .map((row) => ({
          id: row.id,
          date: row.date,
          categoryId: id,
          seq: row.seq,
          depth: row.depth,
          text: row.text,
          flagged: Boolean(row.flagged),
          flagDoneAt: row.flag_done_at,
          startTime: row.start_time,
        }));
      const timeline = buildTimeline({
        items: records,
        periods: categoryPeriods,
        span,
        today: date,
        dayMarks: marks,
      });
      for (const row of timeline)
        if (row.kind === "week") for (const item of row.items) item.memos = linked.get(item.id) ?? [];
      const meta = {
        name,
        span,
        startDate: categoryPeriods[0]?.startDate ?? null,
        endDate: categoryPeriods.at(-1)?.endDate ?? null,
      };
      const mapItems = wholeWork ? allItems.filter(({ category_id }) => category_id === id) : records;
      const mapDays = [
        ...mapItems.reduce((counts, { date }) => counts.set(date, (counts.get(date) ?? 0) + 1), new Map()),
      ].map(([date, items]) => ({ date, items }));
      const mapSpan = (wholeWork && journeySpan(categoryPeriods, mapDays, date)) || span;
      return {
        id,
        name,
        timeline,
        journey: journeyMap(mapDays, categoryPeriods, mapSpan, date, mapUnit || defaultMapUnit(mapSpan)),
        counts: timelineCounts(timeline),
        markdown: timelineMarkdown(timeline, { ...meta, exportedOn: date }),
      };
    })
    .filter(({ timeline }) => categoryId || categoryIds?.size || timeline.length);
}

export const progressStart = (date) => addDays(date, -27);

export function activityData(rows, today, unit, anchor, categoryId, categoryIds) {
  const activity = new Map(),
    periods = [],
    categories = [],
    marks = {};
  let first = null;
  for (const { table, value } of rows) {
    if (!value) continue;
    if (
      table === "category" &&
      (categoryIds?.size ? categoryIds.has(value.id) : !categoryId || value.id === categoryId)
    )
      categories.push(value);
    if (table === "day_mark") marks[value.date] = value.kind;
    if (table === "category_period")
      periods.push({ categoryId: value.category_id, startDate: value.start_date, endDate: value.end_date });
    if (table !== "entry_item") continue;
    const key = value.category_id + "|" + value.date;
    first = first && first < value.date ? first : value.date;
    const row = activity.get(key) ?? {
      categoryId: value.category_id,
      date: value.date,
      mains: 0,
      subs: 0,
      firstText: null,
    };
    if (value.depth) {
      row.subs++;
    } else {
      row.mains++;
      row.firstText ??= value.text;
    }
    activity.set(key, row);
  }
  categories.sort((a, b) => a.sort_order - b.sort_order);
  const range = heatRange(unit, anchor, today, first);
  const columns = heatColumns(range, today, marks);
  const grid = heatGrid(
    [...activity.values()],
    categories.map((c) => c.id),
    periods,
    columns,
    unit,
  );
  return { range, columns, grid, names: new Map(categories.map((c) => [c.id, c.name])) };
}
