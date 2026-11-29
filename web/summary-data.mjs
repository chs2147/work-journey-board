import { basisText, buildWeeklySummary, finalVersion } from "../src/domain/aggregate";
import { dayMarkLine } from "../src/domain/dayMark";
import { weekIdOf, weekTitle } from "../src/domain/week";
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
