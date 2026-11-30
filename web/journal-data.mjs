import { visibleCategories } from "../src/domain/categories";
import { isDayMarkKind } from "../src/domain/dayMark";
import { calendarMarks } from "./calendar-data.mjs";
import { docFromDayMemos, noteToText } from "../src/domain/note";
import { weekIdOf, weekRange } from "../src/domain/week";

function groupByWeek(rows, weekFor) {
  const byWeek = new Map();
  for (const row of rows) {
    const week = weekFor(row);
    if (!byWeek.has(week)) byWeek.set(week, []);
    byWeek.get(week).push(row);
  }
  return byWeek;
}

export function journalData(rows) {
  const tables = new Map();
  for (const { table, value } of rows) {
    if (!tables.has(table)) tables.set(table, []);
    tables.get(table).push(value);
  }
  const table = (name) => tables.get(name) ?? [];
  const categories = table("category").map((row) => ({ ...row, sortOrder: row.sort_order }));
  const periods = table("category_period").map(({ category_id, start_date, end_date }) => ({
    categoryId: category_id,
    startDate: start_date,
    endDate: end_date ?? null,
  }));
  const entries = table("entry_item")
    .map((row) => ({
      date: row.date,
      categoryId: row.category_id,
      seq: row.seq,
      depth: row.depth,
      text: row.text,
      flagged: Boolean(row.flagged),
      flagDoneAt: row.flag_done_at,
      startTime: row.start_time,
      dueDate: row.due_date,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
  const items = groupByWeek(entries, ({ date }) => weekIdOf(date));
  const marks = groupByWeek(
    table("day_mark").filter(({ kind }) => isDayMarkKind(kind)),
    ({ date }) => weekIdOf(date),
  );
  const oldMemos = groupByWeek(table("day_memo"), ({ date }) => weekIdOf(date));
  const memos = new Map(table("week_note").map((row) => [row.week_id, row.memo]));
  const summaries = new Map(table("weekly_summary").map((row) => [row.week_id, row]));
  const settings = table("app_meta")[0];
  const colors = Object.fromEntries(categories.map(({ id, color }) => [id, color]));
  function week(weekId) {
    const { start, end } = weekRange(weekId);
    const records = items.get(weekId) ?? [];
    const visible = visibleCategories(
      categories,
      periods,
      start,
      end,
      new Set(records.map((row) => row.categoryId)),
    );
    const saved = summaries.get(weekId);
    const dayMarks = calendarMarks(start, end, settings?.holiday, marks.get(weekId) ?? []);
    const legacyMemos = Object.fromEntries(
      (oldMemos.get(weekId) ?? []).map(({ date, text }) => [date, text]),
    );
    return {
      input: {
        weekId,
        categories: visible.map(({ category }) => category),
        items: records,
        memo: memos.get(weekId) ?? noteToText(docFromDayMemos(weekId, legacyMemos, () => weekId)),
        dayMarks: [...dayMarks.values()],
      },
      colors,
      summary: { editedText: saved?.edited_text ?? null, aiText: saved?.ai_text ?? null },
    };
  }
  return {
    week,
    includeMemo: settings?.includeMemo ?? true,
    usedWeeks: [
      ...new Set([
        ...items.keys(),
        ...marks.keys(),
        ...oldMemos.keys(),
        ...memos.keys(),
        ...summaries.keys(),
      ]),
    ],
  };
}
