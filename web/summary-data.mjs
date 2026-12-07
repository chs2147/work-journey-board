import { basisText, buildWeeklySummary, finalVersion } from "../src/domain/aggregate";
import { dayMarkLine } from "../src/domain/dayMark";
import { buildTimeline, timelineCounts, timelineMarkdown } from "../src/domain/insights";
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

export function progressData(rows, { date, from, to, categoryId }) {
  const table = (name) =>
    rows.filter(({ table, value }) => table === name && value).map(({ value }) => value);
  const categories = table("category").sort((a, b) => a.sort_order - b.sort_order);
  const span = { fromWeek: weekIdOf(from), toWeek: weekIdOf(to) };
  const items = table("entry_item")
    .filter((row) => row.date >= from && row.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
  const periods = table("category_period");
  const marks = Object.fromEntries(
    table("day_mark")
      .filter((row) => row.date >= from && row.date <= to)
      .map(({ date, kind }) => [date, kind]),
  );
  return categories
    .filter(({ id }) => !categoryId || categoryId === id)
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
      const meta = {
        name,
        span,
        startDate: categoryPeriods[0]?.startDate ?? null,
        endDate: categoryPeriods.at(-1)?.endDate ?? null,
      };
      return {
        id,
        name,
        timeline,
        counts: timelineCounts(timeline),
        markdown: timelineMarkdown(timeline, { ...meta, exportedOn: date }),
      };
    })
    .filter(({ timeline }) => categoryId || timeline.length);
}

export const progressStart = (date) => addDays(date, -27);
