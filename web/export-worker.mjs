/* global self, TextEncoder, importScripts */
import { visibleCategories } from "../src/domain/categories";
import { isDayMarkKind } from "../src/domain/dayMark";
import { resolveHolidays } from "../src/domain/holidaysKr";
import { docFromDayMemos, noteToText } from "../src/domain/note";
import { addWeeks, today, weekIdOf, weekRange } from "../src/domain/week";
import { buildWorkbook } from "../src/export/excel";
import { exportFileName } from "../src/export/filename";
import { filterExportWeeks } from "../src/export/filterWeeks";
import { buildJournalMarkdown } from "../src/export/journalMarkdown";

function groupByWeek(rows, weekFor) {
  const byWeek = new Map();
  for (const row of rows) {
    const week = weekFor(row);
    if (!byWeek.has(week)) byWeek.set(week, []);
    byWeek.get(week).push(row);
  }
  return byWeek;
}

function rangeFor(choice, usedWeeks) {
  const selected = weekIdOf(choice.date);
  if (choice.range === "selected") return [selected, selected];
  if (choice.range === "recent") return [addWeeks(selected, -3), selected];
  if (choice.range === "custom") return [weekIdOf(choice.from), weekIdOf(choice.to)];
  const end = [selected, weekIdOf(today()), ...usedWeeks].sort().at(-1);
  const start = usedWeeks.sort()[0] ?? end;
  return [start, end];
}

function exportWeeks(rows, choice) {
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
  const holiday = settings?.holiday ?? { krEnabled: true, company: [], off: [] };
  const [from, to] = rangeFor(choice, [
    ...new Set([...items.keys(), ...marks.keys(), ...oldMemos.keys(), ...memos.keys(), ...summaries.keys()]),
  ]);
  const weekIds = [];
  for (let week = from; week <= to && weekIds.length <= 530; week = addWeeks(week, 1)) weekIds.push(week);
  if (weekIds.length > 530) return null;
  const colors = Object.fromEntries(categories.map(({ id, color }) => [id, color]));
  const weeks = weekIds.map((weekId, index) => {
    if (index % 20 === 0) self.postMessage({ progress: (0.75 * index) / weekIds.length });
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
    const dayMarks = new Map(
      Object.entries(resolveHolidays(start, end, holiday)).map(([date, { name }]) => [
        date,
        { date, kind: "holiday", label: name },
      ]),
    );
    for (const mark of marks.get(weekId) ?? []) dayMarks.set(mark.date, mark);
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
  });
  return {
    from,
    to,
    weeks: filterExportWeeks(weeks, choice.categories),
    includeMemo: settings?.includeMemo ?? true,
  };
}

self.onmessage = async ({ data: { rows, workspace, choice } }) => {
  try {
    const output = exportWeeks(rows, choice);
    if (!output) return self.postMessage({ error: "range" });
    const { from, to, weeks, includeMemo } = output;
    const exportedAt = new Date();
    const md = choice.format === "md";
    self.postMessage({ progress: null });
    if (!md) importScripts("/assets/export-excel.js");
    const bytes = md
      ? new TextEncoder().encode(
          buildJournalMarkdown(weeks, {
            from,
            to,
            ...choice.markdown,
            includeMemo,
            categoryLabel: choice.categoryLabel,
            exportedOn: today(exportedAt),
          }),
        )
      : await buildWorkbook(self.ExcelJS, weeks, {
          from,
          to,
          ...choice.excel,
          summary: choice.excel.summary ? { includeMemo } : undefined,
          appVersion: "웹",
          exportedAt,
        });
    const name = exportFileName(from, to, choice.range === "all", workspace, {
      ext: md ? "md" : "xlsx",
      categories: choice.categories ? choice.categoryLabel : undefined,
    });
    self.postMessage({ name, bytes }, [bytes.buffer]);
  } catch {
    self.postMessage({ error: "failed" });
  }
};
