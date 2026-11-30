/* global self, TextEncoder, importScripts */
import { addWeeks, today, weekIdOf } from "../src/domain/week";
import { journalData } from "./journal-data.mjs";
import { buildWorkbook } from "../src/export/excel";
import { exportFileName } from "../src/export/filename";
import { filterExportWeeks } from "../src/export/filterWeeks";
import { buildJournalMarkdown } from "../src/export/journalMarkdown";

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
  const { week, includeMemo, usedWeeks } = journalData(rows);
  const [from, to] = rangeFor(choice, usedWeeks);
  const weekIds = [];
  for (let week = from; week <= to && weekIds.length <= 530; week = addWeeks(week, 1)) weekIds.push(week);
  if (weekIds.length > 530) return null;
  const weeks = weekIds.map((weekId, index) => {
    if (index % 20 === 0) self.postMessage({ progress: (0.75 * index) / weekIds.length });
    return week(weekId);
  });
  return {
    from,
    to,
    weeks: filterExportWeeks(weeks, choice.categories),
    includeMemo,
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
            includeMarkOnlyDays: true,
            categoryLabel: choice.categoryLabel,
            exportedOn: today(exportedAt),
          }),
        )
      : await buildWorkbook(self.ExcelJS, weeks, {
          from,
          to,
          ...choice.excel,
          includeMarkOnlyDays: true,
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
